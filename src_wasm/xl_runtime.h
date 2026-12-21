/* Minimal freestanding xl_runtime.h for clang --target=wasm32 (zero imports). */
#ifndef XL_RUNTIME_WASM_H
#define XL_RUNTIME_WASM_H

#include <stdint.h>
#include <stddef.h>

#define XL_EXPORT __attribute__((visibility("default")))

/* Minimal bump-free memory helpers required by Clang codegen */
static inline void *xl_wasm_memcpy(void *d, const void *s, size_t n) {
    unsigned char *dd = (unsigned char *)d;
    const unsigned char *ss = (const unsigned char *)s;
    while (n--) *dd++ = *ss++;
    return d;
}

static inline float xl_wasm_sqrtf(float x) {
    return __builtin_sqrtf(x > 0.0f ? x : 0.0f);
}
#define sqrtf xl_wasm_sqrtf
#define sqrt(x) __builtin_sqrt((double)(x))

static inline float xl_wasm_fabsf(float x) { return x < 0.0f ? -x : x; }
#define fabsf xl_wasm_fabsf

/* Accurate expf(x) using Cody-Waite range reduction + degree-6 polynomial (max err < 2e-6 on [-20, 20]) */
static inline float xl_wasm_expf(float x) {
    if (x > 88.0f) return 3.4028234e38f;
    if (x < -88.0f) return 0.0f;
    const float LOG2E = 1.4426950408889634f;
    const float LN2   = 0.6931471805599453f;
    float kf = x * LOG2E;
    int k = (int)(kf >= 0.0f ? kf + 0.5f : kf - 0.5f);
    float r = x - (float)k * LN2;
    /* Horner degree-6 for exp(r), |r| <= 0.347 */
    float p = 1.0f + r * (1.0f + r * (0.5f + r * (0.16666667f +
              r * (0.041666668f + r * (0.008333334f + r * 0.001388889f)))));
    /* Scale by 2^k via IEEE-754 exponent bits */
    if (k < -126) return 0.0f;
    if (k > 127) return 3.4028234e38f;
    union { uint32_t u; float f; } sc;
    sc.u = (uint32_t)(k + 127) << 23;
    return p * sc.f;
}

static inline float xl_exp_fast(float x) { return xl_wasm_expf(x); }
static inline float exp_fast(float x) { return xl_wasm_expf(x); }
#define expf xl_wasm_expf
#define exp(x) ((double)xl_wasm_expf((float)(x)))

/* Intel vpternlogd / PTX lop3.b32 bit-exact 3-input Boolean LUT helper (imm8 0..255) */
static inline uint32_t xl_ternlog_u32(uint32_t a, uint32_t b, uint32_t c, uint32_t imm8) {
    uint32_t r = 0u;
    if (imm8 & (1u << 0)) r |= (~a & ~b & ~c);
    if (imm8 & (1u << 1)) r |= (~a & ~b &  c);
    if (imm8 & (1u << 2)) r |= (~a &  b & ~c);
    if (imm8 & (1u << 3)) r |= (~a &  b &  c);
    if (imm8 & (1u << 4)) r |= ( a & ~b & ~c);
    if (imm8 & (1u << 5)) r |= ( a & ~b &  c);
    if (imm8 & (1u << 6)) r |= ( a &  b & ~c);
    if (imm8 & (1u << 7)) r |= ( a &  b &  c);
    return r;
}

#endif
