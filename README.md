<div align="center">

# `bahira.github.io` — XENO Live WebAssembly Silicon Observatory

**Six Zero-Import Freestanding `wasm32` Modules (120 KB Total) Running Live in the Browser**

[![Live Lab](https://img.shields.io/badge/Live%20WASM%20Lab-bahira.github.io-22c55e?logo=github)](https://bahira.github.io/)
[![Shift-Left](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml/badge.svg)](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml)

**[Open Live Silicon Observatory (`https://bahira.github.io/`)](https://bahira.github.io/)**

</div>

## Live Browser Workbenches

| # | Module | Source | Size | What runs live in your browser |
| :--- | :--- | :--- | ---: | :--- |
| **01** | `xl_tinylm.wasm` + `tinylm_bf16.xeno` | `src_wasm/tiny_obs.xl` → `xlc.py` → `clang wasm32` | `9.9 KB` + `40.4 KB` | Real 26,784-param decoder-only Transformer (`loss 4.50 → 0.0205`, parity `5.7e-6`) over lossless `XBT1` BF16 tiles (`75.44%`, `CRC32C = 0x048f7958`, `memcmp == 0`) |
| **02** | `xl_kernels.wasm` | `src_wasm/xl_kernels_obs.xl` → `xlc.py` → `clang wasm32` | `2.0 KB` | Interactive `ternlog_u32` (`256/256 imm8` bit-exact) + live keystroke `xl_html_shield_scan_mask` |
| **03** | `xpv4_olap.wasm` + `omega_proof.wasm` | `xenodb_omega.h` (`ABI 0x00040101u`) + unmodified `omega-inference/demo/proof.wasm` | `5.2 KB` + `640 B` | Live 2D super-page pruning race (`99.2%` pruned, `0 drift`) + exact 64-bit integer `cdf_cert` |
| **04** | `xeno_xvm.wasm` | `xeno_core.h` + `xeno_video_lazarus.h` + `XBT1` pager | `22.5 KB` | Real `xeno-kernel/payload.xn27` (`120 B → 1 780 B` bit-exact) + interactive 4-byte GF(2) CRC32C self-healer (`PSNR = ∞`) |
| **05** | `vaektor.wasm` | Unmodified `Vaektor/release/vaektor.wasm` | `8.6 KB` | Interactive 3D SE(3) rigid frame, `exp`/`log` (`rt 2.2e-16`), 6×6 Jacobian (`‖J·J⁻¹ − I‖ = 2.2e-16`) & 16,384-pose batch bench |
| **06** | `KILO-PDF` JS/Canvas VM | ISO 32000-1 `/ShadingType 1` + `/FunctionType 4` | built-in | 256×256 live PostScript calculator shader + downloadable valid `.pdf` (`0 /JS`, `0 /Image`) |

## Rebuild Reproducibly

```bash
bash build_wasm.sh    # requires clang 18+, lld (wasm-ld), and sibling xeno-lang/xeno-osfs/xeno-video/xeno-db/xeno-kernel
```

## Honest Limits

- `xl_tinylm.wasm` is a real 26,784-param character Transformer trained on 14 technical sentences (~750 B) to prove end-to-end XL → XBT1 → XVM → WASM inference — not a general-purpose LLM.
- Browser `wasm32` executes scalar instructions (no AVX-512 / CUDA). Native hardware benchmarks are documented in each linked repository.
- Zero external CDN dependencies. Strict clean-room (zero `MITNC-1.0` code copied). `bahira/Vaektor` remains `UNLICENSED`.
