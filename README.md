<div align="center">

# `bahira.github.io` — XENO Ecosystem Observatory

**Central Hub for All 8 Exact-First Inference, VFS, SIMD & Security Repositories**

[![Live Hub](https://img.shields.io/badge/GitHub%20Pages-Live%20Hub-22d3ee?logo=github)](https://bahira.github.io/)
[![PRs Merged](https://img.shields.io/badge/Ecosystem%20PRs-7%2F7%20Merged-3fb950.svg)](#ecosystem-status-2026-12-21)
[![Milestones](https://img.shields.io/badge/Top%2010-M1--M10%20Shipped-a78bfa.svg)](#ecosystem-status-2026-12-21)
[![Clean-Room](https://img.shields.io/badge/Clean--Room-Zero%20MITNC--1.0%20Code-fbbf24.svg)](#honest-limits)

**[Open Live Observatory (`bahira.github.io`)](https://bahira.github.io/)**

</div>

## Ecosystem Status (`2026-12-21`)

All 7 implementation PRs are squash-merged with green CI, plus 8 unified zero-CDN GitHub Pages under the **Dark Silicon Observatory** design system:

| Repo | Merged PR | Headline Metric |
| :--- | :--- | :--- |
| `bahira/xeno` | `#92` (`b63ba1b`) | Lossless BF16 `-33.7%`, `XENO-PTE 9.6×–15.7×`, `XENO-LAZARUS 2.98 ms MITM`, `asm v7 4.7 GB/s` |
| `bahira/xeno-osfs` | `#1` (`6eb5b9d`) | `28/28` lazy + `17/17` v2 tests, `11/11` MD5 parity, `RA_UNITS=4` `979.8 MB/s` |
| `bahira/xeno-lang` | `#48` (`f58e013`) | `133/133` pytest, `XL-TERNLOG 116.43 GS/s`, fair bench `1.36×` geomean |
| `bahira/SpearVM` | `#11` (`4fd6ec3`) | `SPUR-TERNLOG 299.38 GG/s (11.57×)`, `SPUR-64 JIT 309 Mips`, `SPUR-KAN 285.9 Mpts/s` |
| `bahira/xeno-browser` | `#4` (`eb34f54`) | `46/46` pytest, live `PDF-SHIELD`, `GSUB-SHIELD 920 B .otf`, `XMVP 4.80 kbps` |
| `bahira/kernel-forge` | `#1` (`7327ea9`) | `20/20` pytest, `KILO-PDF 1 134 B`, `2D PSNR = ∞ dB` |
| `bahira/xeno-kernel` | `#1` (`83d6ed9`) | Freestanding `0` warnings, `sti`/`bench` race fix, `59.4 MiB/s` host decode |

## XENO Ecosystem

| Repository | Role | Live GitHub Pages |
| :--- | :--- | :--- |
| **[`bahira/bahira.github.io`](https://github.com/bahira/bahira.github.io)** | Ecosystem Observatory Hub & Top 10 `M1`–`M10` Portal | **[bahira.github.io](https://bahira.github.io/)** |
| **[`bahira/xeno`](https://github.com/bahira/xeno)** | Lossless `BF16` codec, `XPv4-ADAPTIVE`, `XENO-PTE`, `XENO-LAZARUS`, CUDA `sm_75+`, Lean 4 | **[bahira.github.io/xeno](https://bahira.github.io/xeno/)** |
| **[`bahira/xeno-lang`](https://github.com/bahira/xeno-lang)** | `XL` v1.4.2 AI-native language → C99 / AVX-512 `vpternlogd` / CUDA `lop3` / WGSL | **[bahira.github.io/xeno-lang](https://bahira.github.io/xeno-lang/)** |
| **[`bahira/xeno-osfs`](https://github.com/bahira/xeno-osfs)** | Transparent compressed VFS (`LD_PRELOAD` / Win32 IAT), `XENO-PTE`, `XENO-LAZARUS`, `XVM` | **[bahira.github.io/xeno-osfs](https://bahira.github.io/xeno-osfs/)** |
| **[`bahira/SpearVM`](https://github.com/bahira/SpearVM)** | CPU SIMD math, `SPUR-64` & `SPUR-TERNLOG` W^X JIT, `SPUR-KAN`, `XPv4` | **[bahira.github.io/SpearVM](https://bahira.github.io/SpearVM/)** |
| **[`bahira/xeno-browser`](https://github.com/bahira/xeno-browser)** | Auto-hybrid browser, `PDF-SHIELD`, `GSUB-SHIELD`, `XMVP`, `H264-BIPRED-CNN` | **[bahira.github.io/xeno-browser](https://bahira.github.io/xeno-browser/)** |
| **[`bahira/kernel-forge`](https://github.com/bahira/kernel-forge)** | Certified minimax kernels (Bernstein + exact rational) & `KILO-PDF` `/FunctionType 4` | **[bahira.github.io/kernel-forge](https://bahira.github.io/kernel-forge/)** |
| **[`bahira/xeno-kernel`](https://github.com/bahira/xeno-kernel)** | Bare-metal UEFI x86-64 microkernel decoding `XENO` containers (`xeno_core.h`) | **[bahira.github.io/xeno-kernel](https://bahira.github.io/xeno-kernel/)** |


## Honest Limits

- Every negative measurement is published transparently alongside wins (e.g. `xeno-lang` fair `silu 0.89×`, `xeno-osfs` `NT=1 -42.4%` & synthetic `145.4%` expansion, `SpearVM` `lse2=fmax` `-43%` checksum delta, `xeno-kernel` QEMU-only boot).
- Strict clean-room engineering: zero code, tables, or binaries copied from `MITNC-1.0` sources.
- Zero external CDN dependencies in any of the 8 GitHub Pages.
