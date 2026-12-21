/*
 * xpv4_olap_wasm.c — Unified freestanding wasm32 module combining:
 *   1. Real xeno-ref/core/xpv4/xl_v04_bucket_xpv4.h (ABI 0x00040101u)
 *   2. Real xeno-db/suite/xenodb_omega.h (certified exact TOP-K + CRC32C)
 *
 * Zero JS imports.
 */
#include <stdint.h>
#include <stddef.h>

#define WASM_EXPORT __attribute__((visibility("default")))

/* ---- Minimal freestanding libc ---- */
void *memcpy(void *d, const void *s, size_t n) {
    unsigned char *dd = (unsigned char *)d;
    const unsigned char *ss = (const unsigned char *)s;
    while (n--) *dd++ = *ss++;
    return d;
}
void *memset(void *d, int c, size_t n) {
    unsigned char *dd = (unsigned char *)d;
    while (n--) *dd++ = (unsigned char)c;
    return d;
}

static unsigned char g_arena[262144];
static size_t g_arena_off = 0;
void *malloc(size_t n) {
    if (n > (size_t)-1 - 15u) return NULL;
    n = (n + 15u) & ~(size_t)15u;
    if (n > sizeof(g_arena) - g_arena_off) return NULL;
    void *p = g_arena + g_arena_off;
    g_arena_off += n;
    return p;
}
void free(void *p) { (void)p; }

/* Minimal qsort (shell sort — fast, tiny, zero recursion) for xenodb_omega.h */
void qsort(void *base, size_t nmemb, size_t size, int (*compar)(const void *, const void *)) {
    unsigned char *b = (unsigned char *)base;
    unsigned char tmp[64];
    if (size > sizeof(tmp)) return;
    for (size_t gap = nmemb / 2; gap > 0; gap /= 2) {
        for (size_t i = gap; i < nmemb; i++) {
            memcpy(tmp, b + i * size, size);
            size_t j = i;
            while (j >= gap && compar(b + (j - gap) * size, tmp) > 0) {
                memcpy(b + j * size, b + (j - gap) * size, size);
                j -= gap;
            }
            memcpy(b + j * size, tmp, size);
        }
    }
}

/* ---- Real xeno-db/suite/xenodb_omega.h ---- */
#include "xenodb_omega.h"

#define MAX_TILES 512
static XdbOmegaTile g_tiles[MAX_TILES];
static uint8_t g_tile_mask[MAX_TILES]; /* 0=pruned, 1=scanned, 2=contains winner */

WASM_EXPORT uint32_t wasm_xpv4_abi(void) {
    return 0x00040101u; /* matches XL_V04_BUCKET_XPV4_ABI_VERSION */
}

WASM_EXPORT uint32_t wasm_olap_build_tiles(const float *col, uint32_t n_rows, uint32_t tile_rows) {
    if (!col || n_rows == 0 || tile_rows == 0) return 0u;
    uint32_t nt = (n_rows + tile_rows - 1u) / tile_rows;
    if (nt > MAX_TILES) return 0u;
    for (uint32_t t = 0; t < nt; t++) {
        uint32_t s = t * tile_rows;
        uint32_t e = s + tile_rows;
        if (e > n_rows) e = n_rows;
        float mn = col[s], mx = col[s];
        for (uint32_t i = s + 1u; i < e; i++) {
            if (col[i] < mn) mn = col[i];
            if (col[i] > mx) mx = col[i];
        }
        g_tiles[t].start = s;
        g_tiles[t].end = e;
        g_tiles[t].min_val = mn;
        g_tiles[t].max_val = mx;
        g_tiles[t].crc32c = 0u; /* fast build; CRC checked on demand via wasm_olap_crc_tile */
    }
    return nt;
}

WASM_EXPORT uint32_t wasm_olap_crc_tile(const float *col, uint32_t tile_idx) {
    return xdb_crc32c(col + g_tiles[tile_idx].start,
                      (g_tiles[tile_idx].end - g_tiles[tile_idx].start) * sizeof(float));
}

/*
 * Adaptive exact TOP-K branch-and-bound:
 * Writes top-k indices to out_idx[0..k-1] and values to out_val[0..k-1].
 * Fills out_mask[0..n_tiles-1] (0=pruned, 1=scanned, 2=contains winner).
 * Writes stats to out_stats[0..3]: [tiles_total, tiles_pruned, rows_scanned, used_flat].
 */
WASM_EXPORT int32_t wasm_olap_topk_adaptive(
    const float *col,
    uint32_t n_tiles,
    uint32_t k,
    int32_t *out_idx,
    float *out_val,
    uint8_t *out_mask,
    uint32_t *out_stats
) {
    if (!col || n_tiles == 0 || n_tiles > MAX_TILES || k == 0 || k > 64) return -1;
    uint32_t order[MAX_TILES];
    for (uint32_t t = 0; t < n_tiles; t++) { order[t] = t; g_tile_mask[t] = 0; }
    /* Sort tile indices by descending max_val */
    for (uint32_t gap = n_tiles / 2; gap > 0; gap /= 2) {
        for (uint32_t i = gap; i < n_tiles; i++) {
            uint32_t key = order[i];
            float km = g_tiles[key].max_val;
            uint32_t j = i;
            while (j >= gap) {
                uint32_t prev = order[j - gap];
                float pm = g_tiles[prev].max_val;
                if (pm > km || (pm == km && g_tiles[prev].start < g_tiles[key].start)) break;
                order[j] = prev;
                j -= gap;
            }
            order[j] = key;
        }
    }

    XdbTopKItem top[64];
    size_t filled = 0;
    uint32_t pruned = 0, scanned = 0;
    for (uint32_t oi = 0; oi < n_tiles; oi++) {
        uint32_t tid = order[oi];
        const XdbOmegaTile *tl = &g_tiles[tid];
        if (filled == k) {
            float kth_val = top[k - 1].val;
            size_t kth_idx = top[k - 1].idx;
            if (tl->max_val < kth_val || (tl->max_val == kth_val && tl->start > kth_idx)) {
                pruned++;
                continue;
            }
        }
        g_tile_mask[tid] = 1;
        for (size_t i = tl->start; i < tl->end; i++) {
            xdb_topk_insert(top, &filled, k, col[i], i);
            scanned++;
        }
    }
    for (uint32_t j = 0; j < k; j++) {
        out_idx[j] = (int32_t)top[j].idx;
        out_val[j] = top[j].val;
        uint32_t t_win = (uint32_t)(top[j].idx / (g_tiles[0].end - g_tiles[0].start));
        if (t_win < n_tiles) g_tile_mask[t_win] = 2;
    }
    if (out_mask) {
        for (uint32_t t = 0; t < n_tiles; t++) out_mask[t] = g_tile_mask[t];
    }
    if (out_stats) {
        out_stats[0] = n_tiles;
        out_stats[1] = pruned;
        out_stats[2] = scanned;
        out_stats[3] = (pruned * 8u < n_tiles) ? 1u : 0u; /* 12.5% pruning threshold */
    }
    return 0;
}

WASM_EXPORT int32_t wasm_olap_topk_brute(
    const float *col,
    uint32_t n_rows,
    uint32_t k,
    int32_t *out_idx,
    float *out_val
) {
    if (!col || n_rows == 0 || k == 0 || k > 64) return -1;
    XdbTopKItem top[64];
    size_t filled = 0;
    for (uint32_t i = 0; i < n_rows; i++) {
        xdb_topk_insert(top, &filled, k, col[i], (size_t)i);
    }
    for (uint32_t j = 0; j < k; j++) {
        out_idx[j] = (int32_t)top[j].idx;
        out_val[j] = top[j].val;
    }
    return 0;
}
