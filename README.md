<div align="center">

# `bahira.github.io` — XENO Live WebAssembly Silicon Observatory

**Nine Zero-Import Freestanding `wasm32` Modules (108.9 KB WASM / 326.3 KB Total with Assets) Running Live in the Browser**

[![Live Lab](https://img.shields.io/badge/Live%20WASM%20Lab-bahira.github.io-22c55e?logo=github)](https://bahira.github.io/)
[![Shift-Left](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml/badge.svg)](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml)

**[Open Live Silicon Observatory (`https://bahira.github.io/`)](https://bahira.github.io/)**

</div>

## Live Browser Workbenches

| # | Module | Source | Size | What runs live in your browser |
| :--- | :--- | :--- | ---: | :--- |
| **01** | `xl_tinylm.wasm` + `tinylm_bf16.xeno` | `src_wasm/tiny_obs.xl` + `tiny_obs_vtrain.c` → `xlc.py` → `clang wasm32 -msimd128` | `31.3 KB` + `217.3 KB` | Real 147,904-param Byte-BPE (`VOCAB=384`) RoPE + `O(1)-KV` (4 sinks + 124 ring) 3-layer Transformer (`loss 0.0010`, parity `9.5e-6`, `2,525–3,012 tok/s` native WASM) over 19 lossless `XBT1` BF16 tiles (`75.22%`) + live `TCQ8`/`T-MAC`, `SuffixSpec`, `Logit-Lens` JSD early-exit, `HandbookFsm` strict RFC 8259 JSON grammar, `Loop-Breaker`, `omega_proof` certs, Lazarus 4B chaos healing & in-browser `V-Train` LoRA-8 (`Freivalds 1.7e-6`) |
| **02** | `xl_kernels.wasm` | `src_wasm/xl_kernels_obs.xl` → `xlc.py` → `clang wasm32` | `2.0 KB` | Interactive `ternlog_u32` (`256/256 imm8` bit-exact) + live keystroke `xl_html_shield_scan_mask` |
| **03** | `xpv4_olap.wasm` + `omega_proof.wasm` | `xenodb_omega.h` (`ABI 0x00040101u`) + unmodified `omega-inference/demo/proof.wasm` | `5.2 KB` + `640 B` | Live 2D super-page pruning race (`99.2%` pruned, `0 drift`) + exact 64-bit integer `cdf_cert` |
| **04** | `xeno_xvm.wasm` | `xeno_core.h` + `xeno_video_lazarus.h` + `XBT1` 19-tile pager | `22.6 KB` | Real `xeno-kernel/payload.xn27` (`120 B → 1 780 B` bit-exact) + interactive 4-byte GF(2) CRC32C self-healer (`PSNR = ∞`) |
| **05** | `vaektor.wasm` | Unmodified `Vaektor/release/vaektor.wasm` | `8.6 KB` | Interactive 3D SE(3) rigid frame, `exp`/`log` (`rt 2.2e-16`), 6×6 Jacobian (`‖J·J⁻¹ − I‖ = 2.2e-16`) & 16,384-pose batch bench |
| **06** | `KILO-PDF` JS/Canvas VM | ISO 32000-1 `/ShadingType 1` + `/FunctionType 4` | built-in | 256×256 live PostScript calculator shader + downloadable valid `.pdf` (`0 /JS`, `0 /Image`) |
| **07** | `xl_v15_bench.wasm` | `xeno-arch/native/xl_v15_bench.xl` → `xlc.py` v1.6.0 | `4.9 KB` | Single-source XL v1.6 kernels: `ternlog_circuit`, `@spear_fast` `gelu_spear`, `sgemm_128x128`, `photon_dual_bounds`, `so3_batch` |
| **08** | `xeno_soma_quant.wasm` | `xeno-arch/native/xeno_soma_quant.c` (Apache-2.0) | `21.9 KB` | `TCQ8` (`2.297 bpp` Had128+Viterbi), `T-MAC` (`0` FP muls), 50% sparse `SwiGLU`, and live keystroke zero-FLOP `SuffixSpec` |
| **09** | `xeno_soma_mem.wasm` | `xeno-arch/native/xeno_soma_mem.c` (Apache-2.0) | `11.7 KB` | Constant `O(1)-KV` hybrid (`51,468 B`), Tropical `L∞` `AABB` pruning (`0` `exp`/`vmul`), and zero-BLAS `f64` Jacobi SVD `Procrustes` |

## Rebuild Reproducibly

```bash
bash build_wasm.sh    # requires clang 18+, lld (wasm-ld), and sibling xeno-lang/xeno-osfs/xeno-video/xeno-db/xeno-kernel
```

## Honest Limits

- `xl_tinylm.wasm` is a real 147,904-param Byte-BPE RoPE `O(1)-KV` Transformer trained on 6 multi-line technical documents (2,650 chars / 1,757 tokens) to demonstrate end-to-end XL → XBT1 → XVM → WASM + SOMA + Lazarus + LoRA-8 — not a general-purpose LLM.
- Browser `xl_tinylm.wasm` uses `wasm32 -msimd128` (no AVX-512 / CUDA). Native hardware benchmarks are documented in each linked repository.
- Zero external CDN dependencies. Strict clean-room (zero `MITNC-1.0` code copied). `bahira/Vaektor` remains `UNLICENSED`.
