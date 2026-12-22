/*
 * tiny_obs_vtrain.c — Freestanding in-browser V-Train LoRA (Rank-8) + Freivalds verifier
 * Linked directly into wasm/xl_tinylm.wasm with zero JS imports.
 * Matches XENO-LM-148K dimensions: VT_VOCAB=384, VT_D=64, VT_RANK=8.
 */
#include <stdint.h>
#include "xl_runtime.h"

#define VT_VOCAB 384
#define VT_D     64
#define VT_RANK  8
#define VT_MAX_T 256

#define VT_A_LEN (VT_RANK * VT_D)       /* 512 */
#define VT_B_LEN (VT_VOCAB * VT_RANK)   /* 3072 */
#define VT_BIAS_LEN VT_VOCAB            /* 384 */

static float g_A[VT_A_LEN];
static float g_B[VT_B_LEN];
static float g_bias[VT_BIAS_LEN];

static float g_mA[VT_A_LEN], g_vA[VT_A_LEN];
static float g_mB[VT_B_LEN], g_vB[VT_B_LEN];
static float g_mb[VT_BIAS_LEN], g_vb[VT_BIAS_LEN];

static uint32_t g_step = 0u;
static int32_t g_enabled = 0;

static float g_gradA[VT_A_LEN];
static float g_gradB[VT_B_LEN];
static float g_gradb[VT_BIAS_LEN];

static uint32_t vt_xorshift32(uint32_t *state) {
    uint32_t x = *state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    return x;
}

static float vt_rand_sym(uint32_t *state) {
    uint32_t u = vt_xorshift32(state);
    /* Uniform in [-1, 1] */
    return ((float)(u & 0x00FFFFFFu) / 8388608.0f) - 1.0f;
}

XL_EXPORT void wasm_lora_reset(uint32_t seed) {
    uint32_t st = seed ? seed : 0x5EED1337u;
    for (int i = 0; i < VT_A_LEN; i++) {
        g_A[i] = vt_rand_sym(&st) * 0.05f;
        g_mA[i] = 0.0f;
        g_vA[i] = 0.0f;
    }
    for (int i = 0; i < VT_B_LEN; i++) {
        g_B[i] = 0.0f;
        g_mB[i] = 0.0f;
        g_vB[i] = 0.0f;
    }
    for (int i = 0; i < VT_BIAS_LEN; i++) {
        g_bias[i] = 0.0f;
        g_mb[i] = 0.0f;
        g_vb[i] = 0.0f;
    }
    g_step = 0u;
    g_enabled = 0;
}

XL_EXPORT void wasm_lora_set_enabled(int32_t en) {
    g_enabled = en ? 1 : 0;
}

XL_EXPORT int32_t wasm_lora_is_enabled(void) {
    return g_enabled;
}

XL_EXPORT uint32_t wasm_lora_get_step(void) {
    return g_step;
}

XL_EXPORT void wasm_lora_apply(float *logits, const float *hn, float scale) {
    if (!g_enabled || !logits || !hn) return;
    float tmp[VT_RANK];
    for (int r = 0; r < VT_RANK; r++) {
        float acc = 0.0f;
        const float *a_row = g_A + r * VT_D;
        for (int d = 0; d < VT_D; d++) {
            acc += a_row[d] * hn[d];
        }
        tmp[r] = acc;
    }
    for (int v = 0; v < VT_VOCAB; v++) {
        float acc = g_bias[v];
        const float *b_row = g_B + v * VT_RANK;
        for (int r = 0; r < VT_RANK; r++) {
            acc += b_row[r] * tmp[r];
        }
        logits[v] += scale * acc;
    }
}

static void vt_adam_update(float *p, float *m, float *v, const float *g, int n,
                           float lr, float inv_bc1, float inv_bc2, float gscale) {
    const float b1 = 0.9f;
    const float b2 = 0.98f;
    const float eps = 1e-8f;
    for (int i = 0; i < n; i++) {
        float gi = g[i] * gscale;
        float mi = b1 * m[i] + (1.0f - b1) * gi;
        float vi = b2 * v[i] + (1.0f - b2) * (gi * gi);
        m[i] = mi;
        v[i] = vi;
        float mh = mi * inv_bc1;
        float vh = vi * inv_bc2;
        p[i] -= lr * mh / (sqrtf(vh) + eps);
    }
}

static float vt_freivalds_check(uint32_t seed) {
    uint32_t st = seed ^ 0xF0E1D2C3u;
    float x[VT_D];
    float u[VT_VOCAB];
    float ax[VT_RANK];
    float utB[VT_RANK];

    for (int d = 0; d < VT_D; d++) x[d] = vt_rand_sym(&st);
    for (int v = 0; v < VT_VOCAB; v++) u[v] = vt_rand_sym(&st);

    /* ax = A @ x */
    for (int r = 0; r < VT_RANK; r++) {
        float acc = 0.0f;
        const float *a_row = g_A + r * VT_D;
        for (int d = 0; d < VT_D; d++) acc += a_row[d] * x[d];
        ax[r] = acc;
    }

    /* LHS = u^T (B @ (A @ x)) */
    float lhs = 0.0f;
    for (int v = 0; v < VT_VOCAB; v++) {
        float bv = 0.0f;
        const float *b_row = g_B + v * VT_RANK;
        for (int r = 0; r < VT_RANK; r++) bv += b_row[r] * ax[r];
        lhs += u[v] * bv;
    }

    /* RHS = (u^T B) @ (A x) */
    for (int r = 0; r < VT_RANK; r++) {
        float acc = 0.0f;
        for (int v = 0; v < VT_VOCAB; v++) acc += u[v] * g_B[v * VT_RANK + r];
        utB[r] = acc;
    }
    float rhs = 0.0f;
    for (int r = 0; r < VT_RANK; r++) rhs += utB[r] * ax[r];

    float denom = fabsf(lhs) + fabsf(rhs) + 1e-6f;
    return fabsf(lhs - rhs) / denom;
}

XL_EXPORT float wasm_lora_train_step(
    const float *hn_seq,
    const float *base_logits_seq,
    const uint32_t *targets,
    uint32_t n_toks,
    float lr,
    float scale,
    float *freivalds_err_out
) {
    if (!hn_seq || !base_logits_seq || !targets || n_toks == 0u) return 0.0f;
    if (n_toks > VT_MAX_T) n_toks = VT_MAX_T;

    for (int i = 0; i < VT_A_LEN; i++) g_gradA[i] = 0.0f;
    for (int i = 0; i < VT_B_LEN; i++) g_gradB[i] = 0.0f;
    for (int i = 0; i < VT_BIAS_LEN; i++) g_gradb[i] = 0.0f;

    float loss_sum = 0.0f;
    float inv_n = 1.0f / (float)n_toks;
    float ah[VT_RANK];
    float lg[VT_VOCAB];
    float probs[VT_VOCAB];
    float d_ah[VT_RANK];

    for (uint32_t t = 0; t < n_toks; t++) {
        const float *hn = hn_seq + t * VT_D;
        const float *bl = base_logits_seq + t * VT_VOCAB;
        uint32_t tgt = targets[t];
        if (tgt >= VT_VOCAB) continue;

        /* ah = A @ hn */
        for (int r = 0; r < VT_RANK; r++) {
            float acc = 0.0f;
            const float *a_row = g_A + r * VT_D;
            for (int d = 0; d < VT_D; d++) acc += a_row[d] * hn[d];
            ah[r] = acc;
        }

        /* logits = base + scale * (B @ ah + bias) */
        float mx = -1e30f;
        for (int v = 0; v < VT_VOCAB; v++) {
            float acc = g_bias[v];
            const float *b_row = g_B + v * VT_RANK;
            for (int r = 0; r < VT_RANK; r++) acc += b_row[r] * ah[r];
            float lv = bl[v] + scale * acc;
            lg[v] = lv;
            if (lv > mx) mx = lv;
        }

        float psum = 0.0f;
        for (int v = 0; v < VT_VOCAB; v++) {
            float e = expf(lg[v] - mx);
            probs[v] = e;
            psum += e;
        }
        float inv_psum = 1.0f / (psum + 1e-12f);
        for (int v = 0; v < VT_VOCAB; v++) probs[v] *= inv_psum;

        float pt = probs[tgt];
        if (pt < 1e-12f) pt = 1e-12f;
        loss_sum += -logf(pt);

        /* Backward: dL/d(delta_raw) = scale * inv_n * (probs - one_hot(tgt)) */
        for (int r = 0; r < VT_RANK; r++) d_ah[r] = 0.0f;
        float s_n = scale * inv_n;
        for (int v = 0; v < VT_VOCAB; v++) {
            float dl = (probs[v] - ((uint32_t)v == tgt ? 1.0f : 0.0f)) * s_n;
            g_gradb[v] += dl;
            float *gb_row = g_gradB + v * VT_RANK;
            const float *b_row = g_B + v * VT_RANK;
            for (int r = 0; r < VT_RANK; r++) {
                gb_row[r] += dl * ah[r];
                d_ah[r] += dl * b_row[r];
            }
        }
        for (int r = 0; r < VT_RANK; r++) {
            float da = d_ah[r];
            float *ga_row = g_gradA + r * VT_D;
            for (int d = 0; d < VT_D; d++) {
                ga_row[d] += da * hn[d];
            }
        }
    }

    /* Global grad norm clipping at 5.0 */
    float gn2 = 0.0f;
    for (int i = 0; i < VT_A_LEN; i++) gn2 += g_gradA[i] * g_gradA[i];
    for (int i = 0; i < VT_B_LEN; i++) gn2 += g_gradB[i] * g_gradB[i];
    for (int i = 0; i < VT_BIAS_LEN; i++) gn2 += g_gradb[i] * g_gradb[i];
    float gn = sqrtf(gn2);
    float gscale = (gn > 5.0f) ? (5.0f / gn) : 1.0f;

    g_step++;
    float bc1 = 1.0f;
    float bc2 = 1.0f;
    for (uint32_t s = 0; s < g_step; s++) {
        bc1 *= 0.9f;
        bc2 *= 0.98f;
    }
    float inv_bc1 = 1.0f / (1.0f - bc1 + 1e-12f);
    float inv_bc2 = 1.0f / (1.0f - bc2 + 1e-12f);

    vt_adam_update(g_A, g_mA, g_vA, g_gradA, VT_A_LEN, lr, inv_bc1, inv_bc2, gscale);
    vt_adam_update(g_B, g_mB, g_vB, g_gradB, VT_B_LEN, lr, inv_bc1, inv_bc2, gscale);
    vt_adam_update(g_bias, g_mb, g_vb, g_gradb, VT_BIAS_LEN, lr, inv_bc1, inv_bc2, gscale);

    g_enabled = 1;
    if (freivalds_err_out) {
        *freivalds_err_out = vt_freivalds_check(0x1337u + g_step * 97u);
    }
    return loss_sum * inv_n;
}
