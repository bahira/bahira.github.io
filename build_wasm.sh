#!/usr/bin/env bash
# build_wasm.sh — Reproducibly compile all freestanding wasm32 modules for bahira.github.io
# Requires: python3 (with xeno-lang/xlc.py), clang 18+, lld (wasm-ld).
set -euo pipefail
cd "$(dirname "$0")"

REPOS_ROOT="${REPOS_ROOT:-..}"
XLC="$REPOS_ROOT/xeno-lang/xlc.py"
XENO_OSFS_CORE="$REPOS_ROOT/xeno-osfs/core"
XENO_VIDEO_DIR="$REPOS_ROOT/xeno-video/video"
XENO_DB_DIR="$REPOS_ROOT/xeno-db/suite"
XENO_KERNEL_DIR="$REPOS_ROOT/xeno-kernel"

mkdir -p wasm src_wasm/stubs

# Tiny empty omp.h & stdlib stubs so real xeno_core.h / xenodb_omega.h compile cleanly freestanding on wasm32
cat > src_wasm/stubs/omp.h <<'EOF'
#ifndef OMP_STUB_H
#define OMP_STUB_H
static inline int omp_get_max_threads(void) { return 1; }
static inline int omp_get_thread_num(void) { return 0; }
#endif
EOF

cat > src_wasm/stubs/stdlib.h <<'EOF'
#ifndef STDLIB_STUB_H
#define STDLIB_STUB_H
#include <stddef.h>
void *malloc(size_t n);
void free(void *p);
void qsort(void *base, size_t nmemb, size_t size, int (*compar)(const void *, const void *));
static inline int abs(int x) { return x < 0 ? -x : x; }
#endif
EOF

cat > src_wasm/stubs/string.h <<'EOF'
#ifndef STRING_STUB_H
#define STRING_STUB_H
#include <stddef.h>
void *memcpy(void *d, const void *s, size_t n);
void *memset(void *d, int c, size_t n);
void *memmove(void *d, const void *s, size_t n);
int memcmp(const void *a, const void *b, size_t n);
#endif
EOF

cat > src_wasm/stubs/stdio.h <<'EOF'
#ifndef STDIO_STUB_H
#define STDIO_STUB_H
#include <stddef.h>
#endif
EOF

cat > src_wasm/stubs/math.h <<'EOF'
#ifndef MATH_STUB_H
#define MATH_STUB_H
float fmaf(float a, float b, float c);
long long llround(double x);
float fabsf(float x);
double fabs(double x);
double log2(double x);
#define isfinite(x) __builtin_isfinite(x)
#endif
EOF

cat > src_wasm/stubs/time.h <<'EOF'
#ifndef TIME_STUB_H
#define TIME_STUB_H
#define CLOCK_MONOTONIC 1
struct timespec { long long tv_sec; long tv_nsec; };
static inline int clock_gettime(int clk, struct timespec *ts) { (void)clk; ts->tv_sec = 0; ts->tv_nsec = 0; return 0; }
#endif
EOF

WASM_FLAGS=(
  --target=wasm32 -O3 -ffreestanding -fno-builtin -nostdlib
  -Wl,--no-entry -Wl,--export-all -Wl,--export-memory
  -Wl,--initial-memory=4194304
)

WASM_SIMD_FLAGS=("${WASM_FLAGS[@]}" -msimd128)
WASM_XVM_FLAGS=(
  --target=wasm32 -O3 -ffreestanding -fno-builtin -nostdlib
  -Wl,--no-entry -Wl,--export-all -Wl,--export-memory
  -Wl,--initial-memory=8388608
)

echo "=== 1. Compiling tiny_obs.xl -> C99 + tiny_obs_vtrain.c -> wasm/xl_tinylm.wasm (-msimd128) ==="
python3 "$XLC" src_wasm/tiny_obs.xl -o src_wasm/tiny_obs_xl.c
clang "${WASM_SIMD_FLAGS[@]}" -I src_wasm -I src_wasm/stubs -o wasm/xl_tinylm.wasm src_wasm/tiny_obs_xl.c src_wasm/tiny_obs_vtrain.c src_wasm/wasm_libc.c

echo "=== 2. Compiling xl_kernels_obs.xl -> C99 -> wasm/xl_kernels.wasm ==="
python3 "$XLC" src_wasm/xl_kernels_obs.xl -o src_wasm/xl_kernels_xl.c
clang "${WASM_FLAGS[@]}" -I src_wasm -I src_wasm/stubs -o wasm/xl_kernels.wasm src_wasm/xl_kernels_xl.c src_wasm/wasm_libc.c

echo "=== 3. Compiling xeno_xvm_wasm.c (XBT1 + xeno_core.h XN27 + xeno_video_lazarus.h) -> wasm/xeno_xvm.wasm ==="
clang "${WASM_XVM_FLAGS[@]}" -I src_wasm/stubs -I "$XENO_OSFS_CORE" -I "$XENO_VIDEO_DIR" \
  -o wasm/xeno_xvm.wasm src_wasm/xeno_xvm_wasm.c

echo "=== 4. Compiling xpv4_olap_wasm.c (XPv4 ABI + xenodb_omega.h) -> wasm/xpv4_olap.wasm ==="
clang "${WASM_FLAGS[@]}" -I src_wasm/stubs -I "$XENO_DB_DIR" \
  -o wasm/xpv4_olap.wasm src_wasm/xpv4_olap_wasm.c

echo "=== 5. Copying real xeno-kernel payload.xn27 (120 B) & payload.txt (1 780 B) ==="
cp "$XENO_KERNEL_DIR/payload.xn27" wasm/payload.xn27
cp "$XENO_KERNEL_DIR/payload.txt"  wasm/payload.txt

echo "=== BUILT ARTIFACTS ==="
ls -lh wasm/
du -sh wasm/
