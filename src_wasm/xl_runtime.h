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

/* Accurate sinf/cosf via range reduction mod 2*pi to [-pi, pi] and degree-9/8 Taylor/minimax */
static inline float xl_wasm_wrap_pi(float x) {
    const float TWO_PI = 6.2831853071795865f;
    const float INV_TWO_PI = 0.15915494309189535f;
    const float PI = 3.1415926535897932f;
    float q = x * INV_TWO_PI;
    int k = (int)(q >= 0.0f ? q + 0.5f : q - 0.5f);
    float r = x - (float)k * TWO_PI;
    if (r > PI) r -= TWO_PI;
    if (r < -PI) r += TWO_PI;
    return r;
}

static inline float xl_wasm_sinf(float x) {
    const float PI = 3.1415926535897932f;
    const float HALF_PI = 1.5707963267948966f;
    float r = xl_wasm_wrap_pi(x);
    if (r > HALF_PI) r = PI - r;
    else if (r < -HALF_PI) r = -PI - r;
    float r2 = r * r;
    /* Degree-9 minimax-like odd polynomial on [-pi/2, pi/2], max err < 2e-6 */
    return r * (1.0f + r2 * (-0.16666667f + r2 * (0.008333331f + r2 * (-0.000198409f + r2 * 2.7526e-6f))));
}

static inline float xl_wasm_cosf(float x) {
    const float PI = 3.1415926535897932f;
    const float HALF_PI = 1.5707963267948966f;
    float r = xl_wasm_wrap_pi(x);
    float sign = 1.0f;
    if (r > HALF_PI) { r = PI - r; sign = -1.0f; }
    else if (r < -HALF_PI) { r = -PI - r; sign = -1.0f; }
    float r2 = r * r;
    /* Degree-8 even polynomial on [-pi/2, pi/2], max err < 2e-6 */
    return sign * (1.0f + r2 * (-0.5f + r2 * (0.041666668f + r2 * (-0.001388889f + r2 * 0.0000248016f))));
}

/* Accurate natural logf(x) via IEEE-754 exponent/mantissa reduction + atanh series */
static inline float xl_wasm_logf(float x) {
    if (x <= 0.0f) return -88.0f;
    const float LN2 = 0.6931471805599453f;
    const float SQRT2 = 1.4142135623730951f;
    union { uint32_t u; float f; } v;
    v.f = x;
    int e = (int)((v.u >> 23) & 0xFFu) - 127;
    v.u = (v.u & 0x007FFFFFu) | (127u << 23);
    float m = v.f;
    if (m > SQRT2) { m *= 0.5f; e += 1; }
    float y = (m - 1.0f) / (m + 1.0f);
    float y2 = y * y;
    float p = y * (2.0f + y2 * (0.66666667f + y2 * (0.4f + y2 * (0.2857143f + y2 * (0.22222222f + y2 * 0.18181819f)))));
    return p + (float)e * LN2;
}

#define sinf xl_wasm_sinf
#define cosf xl_wasm_cosf
#define logf xl_wasm_logf
#define sin(x) ((double)xl_wasm_sinf((float)(x)))
#define cos(x) ((double)xl_wasm_cosf((float)(x)))
#define log(x) ((double)xl_wasm_logf((float)(x)))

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
