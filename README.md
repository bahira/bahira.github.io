<div align="center">

# `bahira.github.io` — XENO Silicon Studio

**Fourteen Zero-Import Freestanding `wasm32` Modules (196.2 KB WASM / 413.6 KB Total Payload) Running Live in the Browser**

[![Live Lab](https://img.shields.io/badge/Live%20WASM%20Lab-bahira.github.io-22c55e?logo=github)](https://bahira.github.io/)
[![Shift-Left](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml/badge.svg)](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml)

**[Open XENO Silicon Studio (`https://bahira.github.io/`)](https://bahira.github.io/)**

</div>

## Studio Shell & Controls

- **Focus / Scroll modes** — Default **Focus** mode lands directly in the active workbench with a sticky left instrument rail (`.rail`, mobile slide-over drawer below `1120px`); **Scroll** shows all 10 workbenches + Ecosystem Ledger vertically. Persisted in `localStorage`.
- **Command Palette (`⌘K` / `Ctrl+K` / `/`)** — Instant searchable jumps to WB `01`–`10` + Ledger, 8 live WASM actions, and all 14 `bahira` repositories/sites (`1`–`9` → WB `01`–`09`, `0` → WB `10`, `m` → Focus/Scroll, `t` → Obsidian/Blueprint theme).
- **1-Click Self-Test** — Sequentially executes checks across all 10 live workbenches and populates per-workbench latency badges in the left rail.
- **Zero-import verification** — All 14 binaries in `wasm/` have `WebAssembly.Module.imports(mod).length === 0` (`200,930 B` / `196.2 KB` total WASM; `423,566 B` / `413.6 KB` total payload including `tinylm_bf16.xeno` `222,516 B` and `payload.xn27` `120 B`, or `429.0 KB` including `tinylm_vocab.json` `15.3 KB`).

## Live Browser Workbenches (10 Workbenches · 14 Zero-Import WASMs)

| WB | Module(s) | Source | Size | Imports | What runs live in your browser |
| :--- | :--- | :--- | ---: | ---: | :--- |
| **01** | `xl_tinylm.wasm` + `tinylm_bf16.xeno` | `src_wasm/tiny_obs.xl` + `tiny_obs_vtrain.c` → `xlc.py` → `clang wasm32 -msimd128` | `31.3 KB` + `217.3 KB` | `0` | Real 147,904-param Byte-BPE (`VOCAB=384`) RoPE + `O(1)-KV` (4 sinks + 124 ring) 3-layer Transformer (`loss 0.0010`, parity `9.5e-6`, `2,525–3,012 tok/s` native WASM) over 19 lossless `XBT1` BF16 tiles (`75.22%`) + live `TCQ8`/`T-MAC`, `SuffixSpec`, `Logit-Lens` JSD early-exit, `HandbookFsm` strict RFC 8259 JSON grammar, `Loop-Breaker`, `omega_proof` certs, Lazarus 4B chaos healing & in-browser `V-Train` LoRA-8 (`Freivalds 1.7e-6`). Features collapsible Sampling & Pager drawer + 3-tab Inspector (`Inspector` / `XVM + Lazarus` / `LoRA-8`). |
| **02** | `xl_kernels.wasm` | `src_wasm/xl_kernels_obs.xl` → `xlc.py` → `clang wasm32` | `2.0 KB` | `0` | Interactive `ternlog_u32` (`256/256 imm8` bit-exact) + live keystroke `xl_html_shield_scan_mask` |
| **03** | `xpv4_olap.wasm` + `omega_proof.wasm` | `xenodb_omega.h` (`ABI 0x00040101u`) + unmodified `omega-inference/demo/proof.wasm` | `5.2 KB` + `640 B` | `0` | Live 2D super-page pruning race (`99.2%` pruned, `0 drift`) + exact 64-bit integer `cdf_cert` |
| **04** | `xeno_xvm.wasm` | `xeno_core.h` + `xeno_video_lazarus.h` + `XBT1` 19-tile pager | `22.6 KB` | `0` | Real `xeno-kernel/payload.xn27` (`120 B → 1,780 B` bit-exact) + interactive 4-byte GF(2) CRC32C self-healer (`PSNR = ∞`) |
| **05** | `vaektor.wasm` | Unmodified `Vaektor/release/vaektor.wasm` | `8.6 KB` | `0` | Interactive 3D SE(3) rigid frame, `exp`/`log` (`rt 2.2e-16`), 6×6 Jacobian (`‖J·J⁻¹ − I‖ = 2.2e-16`) & 16,384-pose batch bench |
| **06** | `KILO-PDF` JS/Canvas VM | ISO 32000-1 `/ShadingType 1` + `/FunctionType 4` | built-in | — | 256×256 live PostScript calculator shader + downloadable valid `.pdf` (`0 /JS`, `0 /Image`) |
| **07** | `xl_v15_bench.wasm` | `xeno-arch/native/xl_v15_bench.xl` → `xlc.py` v1.6.0 | `4.9 KB` | `0` | Single-source XL v1.6 kernels: `ternlog_circuit`, `@spear_fast` `gelu_spear`, `sgemm_128x128`, `photon_dual_bounds`, `so3_batch` |
| **08** | `xeno_soma_quant.wasm` | `xeno-arch/native/xeno_soma_quant.c` (Apache-2.0) | `21.9 KB` | `0` | `TCQ8` (`2.297 bpp` Had128+Viterbi), `T-MAC` (`0` FP muls), 50% sparse `SwiGLU`, and live keystroke zero-FLOP `SuffixSpec` |
| **09** | `xeno_soma_mem.wasm` | `xeno-arch/native/xeno_soma_mem.c` (Apache-2.0) | `11.7 KB` | `0` | Constant `O(1)-KV` hybrid (`51,468 B`), Tropical `L∞` `AABB` pruning (`0` `exp`/`vmul`), and zero-BLAS `f64` Jacobi SVD `Procrustes` |
| **10** | `xib4_fused_quant.wasm`<br>`xib4_attn_spec.wasm`<br>`xib4_lazarus_proof.wasm`<br>`xib4_geom_lora.wasm`<br>`xib4_xl_simd128.wasm` | `xeno-arch/native/xib4_*.c` + `xib4_unified.xl` (`XIB-v4` B1–B9) | `17.9 KB`<br>`15.7 KB`<br>`25.6 KB`<br>`22.4 KB`<br>`5.6 KB` | `0` | 2×2 **XIB-v4 Breakthrough Suite** (`87.3 KB` WASM):<br>• **Sub-lab A (B1/B5):** Fused `XBT1` GEMV (`0 B` unpacked scratch) + `Had128` `TCQ8` direct GEMV<br>• **Sub-lab B (B2):** Tropical-exact softmax pruning (`clustered` / `zipfian` / `uniform`, live canvas)<br>• **Sub-lab C (B4/B6):** Dual CRC32C+IEEE Lazarus 4B heal (`memcmp=0`) + 5B reject (`-2`) + SHA-256 Merkle & Freivalds `F_{2^61-1}`<br>• **Sub-lab D (B7/B8/B9):** 250-step `SE(3)` rollout vs Euclidean drift, Rank-8 `Procrustes O(8)` merge, and `xib4_xl_simd128.wasm` parity |

## Exact WASM Payload Inventory

| File | Bytes | KB | Imports | Exports |
| :--- | ---: | ---: | ---: | ---: |
| `omega_proof.wasm` | `640` | `0.6 KB` | `0` | `2` |
| `xl_kernels.wasm` | `2,024` | `2.0 KB` | `0` | `16` |
| `xl_v15_bench.wasm` | `5,055` | `4.9 KB` | `0` | `6` |
| `xpv4_olap.wasm` | `5,302` | `5.2 KB` | `0` | `22` |
| `xib4_xl_simd128.wasm` | `5,764` | `5.6 KB` | `0` | `16` |
| `vaektor.wasm` | `8,798` | `8.6 KB` | `0` | `22` |
| `xeno_soma_mem.wasm` | `12,015` | `11.7 KB` | `0` | `8` |
| `xib4_attn_spec.wasm` | `16,108` | `15.7 KB` | `0` | `27` |
| `xib4_fused_quant.wasm` | `18,366` | `17.9 KB` | `0` | `34` |
| `xeno_soma_quant.wasm` | `22,416` | `21.9 KB` | `0` | `14` |
| `xib4_geom_lora.wasm` | `22,943` | `22.4 KB` | `0` | `26` |
| `xeno_xvm.wasm` | `23,160` | `22.6 KB` | `0` | `37` |
| `xib4_lazarus_proof.wasm` | `26,251` | `25.6 KB` | `0` | `29` |
| `xl_tinylm.wasm` | `32,088` | `31.3 KB` | `0` | `20` |
| **Total (14 `.wasm`)** | **`200,930`** | **`196.2 KB`** | **`0`** | **`279`** |

Data assets: `tinylm_bf16.xeno` (`222,516 B` / `217.3 KB`), `payload.xn27` (`120 B`), `tinylm_vocab.json` (`15,688 B` / `15.3 KB`).

## Rebuild Reproducibly

```bash
bash build_wasm.sh    # requires clang 18+, lld (wasm-ld), and sibling xeno-lang/xeno-osfs/xeno-video/xeno-db/xeno-kernel
```

## 2026-12-22 Ecosystem Updates

- **`bahira/xeno`** (`d1fb295`, CI `50974683457` `9/9 PASS` incl. `macos-arm64`): `SimpleLoop` C99/Python runtime (`19076` checks, `LoopKV` XOR-delta+`v7` `0.5574`), `DS41-Fast` lossless jewels (`51545` checks, `39/39` pytest), DFlash2, `XenoPrefixKVCache`, and `XNF8` `UE8M0`/`O_DIRECT`.
- **`bahira/xeno-lang`** (`7b77e49`): `@persistent(deadline_s)` Persistent Mode XL v2.0 + `XVM v5`, State-Gated Model Specializer (`c63975a`, `17/17` persona blocks), and `SimpleLoop` XL runtime/autotuner/PDL profiler (`38/38` pytest).
- **`bahira/SpearVM`** (`5c5c8ba`): `LoopedMiniLM` zero-init retrofit (`max_abs_diff = 0.0`), exact split-resume, DFlash2 tree decode (`1ecfd46`), and lossless 2-stage LFlash (`76/76` pytest).
- **`bahira/superspear`** ([PULSE v2 Observatory](https://bahira.github.io/superspear/dashboard.html)), **`bahira/xeno-audit-cli`** (`f315a5b`, receipt-grounding hard-veto CLI, `7/7` pytest), and **`bahira/brainlab`** (`038fc42`, `acceptance_gate`, `data_hygiene_gate`, `loop_retrofit_gate`, `29/29` pytest).

## Honest Limits

- `xl_tinylm.wasm` is a real 147,904-param Byte-BPE RoPE `O(1)-KV` Transformer trained on 6 multi-line technical documents (2,650 chars / 1,757 tokens) to demonstrate end-to-end XL → XBT1 → XVM → WASM + SOMA + Lazarus + LoRA-8 — not a general-purpose LLM.
- WB 10 executes B1, B2, B4, B5, B6, B7, B8, and B9 directly in browser `wasm32`; native AVX-512F / OpenMP / Lean 4 proofs live in `bahira/xeno-arch`.
- Browser modules use `wasm32 -msimd128` (no AVX-512 / CUDA). Native hardware benchmarks are documented in each linked repository.
- Lazarus GF(2) (`xvl_heal_at()` / `xib4_lazarus_heal_at_dual()`) requires known byte offsets and uniquely repairs up to 4 corrupted bytes per page; 5+ byte faults return `-2`.
- Zero external CDN dependencies. Strict clean-room (zero `MITNC-1.0` code copied). `bahira/Vaektor`, `bahira/xpv4-quantum-d128`, and `bahira/xeno-arch` use `AGPL-3.0-only` (dual-licensed Commercial where noted).
