/*
 * xeno_xvm_wasm.c — Unified freestanding wasm32 module combining:
 *   1. XBT1 Lossless BF16 Tiled Decoder + Bounded Sliding-Window XVM Pager
 *   2. Real xeno_core.h XN27 (mode 4) decoder for xeno-kernel/payload.xn27
 *   3. Real xeno-video/video/xeno_video_lazarus.h GF(2) CRC32C 1..4 B self-healer
 *
 * Zero JS imports. Built with:
 *   clang --target=wasm32 -O3 -ffreestanding -fno-builtin -nostdlib ...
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
void *memmove(void *d, const void *s, size_t n) {
    unsigned char *dd = (unsigned char *)d;
    const unsigned char *ss = (const unsigned char *)s;
    if (dd < ss) { while (n--) *dd++ = *ss++; }
    else { dd += n; ss += n; while (n--) *--dd = *--ss; }
    return d;
}
int memcmp(const void *a, const void *b, size_t n) {
    const unsigned char *pa = (const unsigned char *)a;
    const unsigned char *pb = (const unsigned char *)b;
    for (size_t i = 0; i < n; i++) {
        if (pa[i] != pb[i]) return (int)pa[i] - (int)pb[i];
    }
    return 0;
}

static unsigned char g_arena[1048576]; /* 1 MiB bump arena (matches xeno_k.c) */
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
WASM_EXPORT void wasm_arena_reset(void) { g_arena_off = 0; }

/* Math stubs pulled in only by unused XN27 mode-5 router */
float fmaf(float a, float b, float c) { return a * b + c; }
long long llround(double x) { return (long long)(x + (x >= 0.0 ? 0.5 : -0.5)); }
float fabsf(float x) { return x < 0.0f ? -x : x; }
double fabs(double x) { return x < 0.0 ? -x : x; }
double log2(double x) { (void)x; return 0.0; }

/* ---- Real xeno_core.h (XN27 decoder) ---- */
#include "xeno_core.h"

WASM_EXPORT uint32_t wasm_xn27_decode(const uint8_t *in, uint32_t clen, uint8_t *out, uint32_t out_cap) {
    if (!in || !out || clen < 13) return 0u;
    /* Check declared size <= out_cap before calling xeno_decompress_auto */
    uint32_t ext = in[4] & 0x80u;
    uint64_t declared = 0;
    if (ext) {
        memcpy(&declared, in + 5, 8);
    } else {
        uint32_t o32 = 0;
        memcpy(&o32, in + 5, 4);
        declared = o32;
    }
    if (declared > (uint64_t)out_cap) return 0u;
    size_t saved = g_arena_off;
    size_t got = xeno_decompress_auto(in, (size_t)clen, out);
    g_arena_off = saved;
    return (uint32_t)got;
}

/* ---- Real xeno_video_lazarus.h (CRC32C GF(2) 1..4 B self-healing) ---- */
#include "xeno_video_lazarus.h"

WASM_EXPORT uint32_t wasm_crc32c(const uint8_t *data, uint32_t len) {
    return xvl_crc32c(data, (size_t)len);
}

WASM_EXPORT uint32_t wasm_lazarus_seal(const uint8_t *tile, uint32_t len) {
    xvl_header_t hdr;
    xvl_seal_tile(tile, len, &hdr);
    return hdr.crc32c;
}

WASM_EXPORT int32_t wasm_lazarus_heal(
    uint8_t *tile,
    uint32_t tile_len,
    uint32_t expected_crc,
    const uint32_t *offsets_u32,
    uint32_t k
) {
    if (k == 0 || k > 4) return -1;
    xvl_header_t hdr;
    hdr.magic = XVL_MAGIC;
    hdr.tile_len = tile_len;
    hdr.crc32c = expected_crc;
    size_t offs[4] = {0, 0, 0, 0};
    for (uint32_t i = 0; i < k; i++) offs[i] = (size_t)offsets_u32[i];
    return (int32_t)xvl_heal_at(tile, &hdr, offs, (size_t)k);
}

/* ---- XBT1 Lossless BF16 Tiled Decoder + Bounded Sliding-Window XVM Pager ---- */
#define XVM_MAX_TILES 64
#define XVM_MAX_WIN   32

static const uint8_t *g_xbt = NULL;
static uint32_t g_xbt_len = 0;
static uint32_t g_n_params = 0;
static uint32_t g_tile_elems = 0;
static uint32_t g_n_tiles = 0;
static uint32_t g_win_cap = 4;

/* FIFO/LRU ring tracking resident tile slots */
static int32_t g_win_slot[XVM_MAX_WIN];
static uint32_t g_win_head = 0;
static uint32_t g_hits = 0;
static uint32_t g_faults = 0;
static uint32_t g_evictions = 0;

static inline uint32_t rd_u32(const uint8_t *p) {
    uint32_t v;
    memcpy(&v, p, 4);
    return v;
}
static inline uint16_t rd_u16(const uint8_t *p) {
    uint16_t v;
    memcpy(&v, p, 2);
    return v;
}

static int decode_xbt1_tile_bf16(uint32_t tile_idx, uint16_t *out_bf16) {
    if (!g_xbt || tile_idx >= g_n_tiles) return -1;
    uint32_t toff = 16u + tile_idx * 12u;
    if (toff + 12u > g_xbt_len) return -1;
    uint32_t off = rd_u32(g_xbt + toff);
    uint32_t blen = rd_u32(g_xbt + toff + 4u);
    uint32_t m = rd_u32(g_xbt + toff + 8u);
    if (m > 8192u || off + blen > g_xbt_len || blen < 17u) return -1;

    const uint8_t *lut = g_xbt + off;
    uint16_t n_exc = rd_u16(g_xbt + off + 15u);
    const uint8_t *packed = g_xbt + off + 17u;
    uint32_t packed_len = (m + 1u) >> 1;
    const uint8_t *excs = packed + packed_len;
    const uint8_t *sm = excs + (uint32_t)n_exc * 3u;
    if ((size_t)(sm - g_xbt) + m > g_xbt_len) return -1;

    /* Cursor walks sorted exception indices linearly in O(m + n_exc) */
    uint32_t exc_cur = 0;
    uint16_t next_exc_idx = n_exc ? rd_u16(excs) : 0xFFFFu;
    for (uint32_t i = 0; i < m; i++) {
        uint8_t code = (uint8_t)((packed[i >> 1] >> ((i & 1u) ? 4u : 0u)) & 0xFu);
        uint8_t ev;
        if (code == 15u) {
            if (exc_cur < n_exc && next_exc_idx == i) {
                ev = excs[exc_cur * 3u + 2u];
                exc_cur++;
                next_exc_idx = (exc_cur < n_exc) ? rd_u16(excs + exc_cur * 3u) : 0xFFFFu;
            } else {
                ev = 0u;
            }
        } else {
            ev = lut[code];
        }
        uint8_t b = sm[i];
        uint16_t sign = (uint16_t)((b >> 7) & 1u);
        uint16_t mant = (uint16_t)(b & 0x7Fu);
        out_bf16[i] = (uint16_t)((sign << 15) | ((uint16_t)ev << 7) | mant);
    }
    return (int)m;
}

WASM_EXPORT int32_t wasm_xvm_init(const uint8_t *xbt_ptr, uint32_t xbt_len, uint32_t win_tiles) {
    if (!xbt_ptr || xbt_len < 16u) return -1;
    if (xbt_ptr[0] != 'X' || xbt_ptr[1] != 'B' || xbt_ptr[2] != 'T' || xbt_ptr[3] != '1') return -2;
    g_xbt = xbt_ptr;
    g_xbt_len = xbt_len;
    g_n_params = rd_u32(xbt_ptr + 4u);
    g_tile_elems = rd_u32(xbt_ptr + 8u);
    g_n_tiles = rd_u32(xbt_ptr + 12u);
    if (g_n_tiles == 0 || g_n_tiles > XVM_MAX_TILES) return -3;
    if (win_tiles < 1) win_tiles = 1;
    if (win_tiles > XVM_MAX_WIN) win_tiles = XVM_MAX_WIN;
    g_win_cap = win_tiles;
    for (uint32_t i = 0; i < XVM_MAX_WIN; i++) g_win_slot[i] = -1;
    g_win_head = 0;
    g_hits = 0;
    g_faults = 0;
    g_evictions = 0;
    return (int32_t)g_n_tiles;
}

/* Returns: bit0 = 1 if FAULT (0=HIT), bits 8..15 = evicted tile (0xFF if none) */
WASM_EXPORT int32_t wasm_xvm_touch_tile(uint32_t tile_idx, float *out_all_f32) {
    if (tile_idx >= g_n_tiles) return -1;
    for (uint32_t s = 0; s < g_win_cap; s++) {
        if (g_win_slot[s] == (int32_t)tile_idx) {
            g_hits++;
            return 0xFF00; /* HIT, no eviction */
        }
    }
    /* Page fault: decode tile from XBT1 container into f32 destination */
    int32_t evicted = g_win_slot[g_win_head];
    if (evicted >= 0) g_evictions++;
    g_win_slot[g_win_head] = (int32_t)tile_idx;
    g_win_head = (g_win_head + 1u) % g_win_cap;
    g_faults++;

    if (out_all_f32) {
        static uint16_t tmp_bf16[8192];
        int got = decode_xbt1_tile_bf16(tile_idx, tmp_bf16);
        if (got < 0) return -2;
        uint32_t base = tile_idx * g_tile_elems;
        for (int i = 0; i < got; i++) {
            uint32_t bits = ((uint32_t)tmp_bf16[i]) << 16;
            float f;
            memcpy(&f, &bits, 4);
            out_all_f32[base + (uint32_t)i] = f;
        }
    }
    uint32_t ev_byte = (evicted >= 0) ? (uint32_t)evicted : 0xFFu;
    return (int32_t)((ev_byte << 8) | 1u);
}

WASM_EXPORT int32_t wasm_xvm_decode_tile_bf16(uint32_t tile_idx, uint16_t *out_bf16) {
    if (!out_bf16) return -1;
    return decode_xbt1_tile_bf16(tile_idx, out_bf16);
}

WASM_EXPORT uint32_t wasm_xvm_decode_all_f32(float *out_f32, uint32_t max_elems) {
    if (!out_f32 || max_elems < g_n_params) return 0u;
    static uint16_t tmp_bf16[8192];
    uint32_t written = 0;
    for (uint32_t t = 0; t < g_n_tiles; t++) {
        int got = decode_xbt1_tile_bf16(t, tmp_bf16);
        if (got < 0) return 0u;
        for (int i = 0; i < got; i++) {
            uint32_t bits = ((uint32_t)tmp_bf16[i]) << 16;
            float f;
            memcpy(&f, &bits, 4);
            out_f32[written++] = f;
        }
    }
    return written;
}

WASM_EXPORT uint32_t wasm_xvm_crc32c_bf16(void) {
    static uint16_t tmp_bf16[8192];
    uint32_t crc = 0xFFFFFFFFu;
    for (uint32_t t = 0; t < g_n_tiles; t++) {
        int got = decode_xbt1_tile_bf16(t, tmp_bf16);
        if (got < 0) return 0u;
        const uint8_t *p = (const uint8_t *)tmp_bf16;
        size_t len = (size_t)got * 2u;
        for (size_t i = 0; i < len; i++) {
            crc ^= (uint32_t)p[i];
            for (int b = 0; b < 8; b++) {
                uint32_t mask = -(crc & 1u);
                crc = (crc >> 1) ^ (0x82F63B78u & mask);
            }
        }
    }
    return ~crc;
}

WASM_EXPORT uint32_t wasm_xvm_get_hits(void) { return g_hits; }
WASM_EXPORT uint32_t wasm_xvm_get_faults(void) { return g_faults; }
WASM_EXPORT uint32_t wasm_xvm_get_evictions(void) { return g_evictions; }
WASM_EXPORT uint32_t wasm_xvm_get_n_params(void) { return g_n_params; }
WASM_EXPORT uint32_t wasm_xvm_get_n_tiles(void) { return g_n_tiles; }
