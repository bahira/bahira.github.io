<div align="center">

# `bahira.github.io` — XENO Silicon Studio

**Fourteen Zero-Import Freestanding `wasm32 -msimd128` Modules (`198.4 KB` WASM / `415.8 KB` Payload) Running Live in the Browser**

[![Shift-Left](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml/badge.svg)](https://github.com/bahira/bahira.github.io/actions/workflows/shift-left.yml)
[![Live Lab](https://img.shields.io/badge/GitHub%20Pages-Live%20Studio-22c55e?logo=github)](https://bahira.github.io/)
[![WASM32](https://img.shields.io/badge/WASM32-14%20Modules%20%C2%B7%200%20Imports-6fe7d2)](https://bahira.github.io/)
[![Observatory](https://img.shields.io/badge/Observatory-22--Site%20Parity-58a6ff?logo=github)](https://github.com/bahira/.github)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Ko-fi](https://img.shields.io/badge/Support-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/bahira)

**[Open Studio (`bahira.github.io`)](https://bahira.github.io/)** · **[Architecture](#architecture)** · **[Workbenches (`01`–`10`)](#live-browser-workbenches-10-workbenches--14-zero-import-wasms)** · **[WASM Inventory](#exact-wasm-payload-inventory)** · **[Rebuild](#rebuild-reproducibly)** · **[Honest Limits](#honest-limits)**

</div>

---

Central interactive hub for the **XENO 22-Site Ecosystem Observatory**. Every module in `wasm/` is compiled freestanding (`WebAssembly.Module.imports(mod).length === 0`) and executes directly in your browser with zero CDN dependencies.

## Architecture

```mermaid
flowchart LR
    SRC["Single-Source Kernels<br/>xeno-lang (XL v1.6.0) · xeno-arch · Vaektor<br/>xeno-video · xeno-db · omega-inference"]
    CC["clang wasm32 -msimd128<br/>(build_wasm.sh · freestanding)"]
    WASM["14 Zero-Import .wasm<br/>203,186 B (198.4 KB) · 278 exports"]
    DATA["Compressed Assets<br/>tinylm_bf16.xeno (217.3 KB)<br/>payload.xn27 (120 B)"]
    UI["Silicon Studio Shell<br/>Focus/Scroll · ⌘K Palette · 1-Click Self-Test"]
    SRC --> CC --> WASM --> UI
    DATA --> UI
```

## Studio Shell & Controls

- **Focus / Scroll modes** — Default **Focus** mode lands directly in the active workbench with a sticky left instrument rail (`.rail`, mobile slide-over drawer below `1120px`); **Scroll** shows all 10 workbenches + Ecosystem Ledger vertically. Persisted in `localStorage`.
- **Command Palette (`⌘K` / `Ctrl+K` / `/`)** — Instant searchable jumps to WB `01`–`10` + Ledger, 8 live WASM actions, and all `bahira` repositories/sites (`1`–`9` → WB `01`–`09`, `0` → WB `10`, `m` → Focus/Scroll, `t` → Obsidian/Blueprint theme).
- **1-Click Self-Test** — Sequentially executes checks across all 10 live workbenches and populates per-workbench latency badges in the left rail.
- **Zero-import verification** — All 14 binaries in `wasm/` have `WebAssembly.Module.imports(mod).length === 0` (`203,186 B` / `198.4 KB` total WASM; `425,822 B` / `415.8 KB` total payload including `tinylm_bf16.xeno` `222,516 B` and `payload.xn27` `120 B`, or `431.2 KB` including `tinylm_vocab.json` `15.3 KB`).

## Live Browser Workbenches (10 Workbenches · 14 Zero-Import WASMs)

| WB | Module(s) | Source | Size | Imports | What runs live in your browser |
| :--- | :--- | :--- | ---: | ---: | :--- |
| **01** | `xl_tinylm.wasm` + `tinylm_bf16.xeno` | `src_wasm/tiny_obs.xl` + `tiny_obs_vtrain.c` → `xlc.py` → `clang wasm32 -msimd128` | `31.3 KB` + `217.3 KB` | `0` | Real 147,904-param Byte-BPE (`VOCAB=384`) RoPE + `O(1)-KV` (4 sinks + 124 ring) 3-layer Transformer (`loss 0.0010`, parity `9.5e-6`, `2,525–3,012 tok/s` native WASM) over 19 lossless `XBT1` BF16 tiles (`75.22%`) + live `TCQ8`/`T-MAC`, `SuffixSpec`, `Logit-Lens` JSD early-exit, `HandbookFsm` strict RFC 8259 JSON grammar, `Loop-Breaker`, `omega_proof` certs, Lazarus 4B chaos healing & in-browser `V-Train` LoRA-8 (`Freivalds 1.7e-6`). Features collapsible Sampling & Pager drawer + 3-tab Inspector (`Inspector` / `XVM + Lazarus` / `LoRA-8`). |
| **02** | `xl_kernels.wasm` | `src_wasm/xl_kernels_obs.xl` → `xlc.py` → `clang wasm32` | `2.0 KB` | `0` | Interactive `ternlog_u32` (`256/256 imm8` bit-exact) + live keystroke `xl_html_shield_scan_mask` |
| **03** | `xpv4_olap.wasm` + `omega_proof.wasm` | `xenodb_omega.h` (`ABI 0x00040101u`) + unmodified `omega-inference/demo/proof.wasm` | `5.2 KB` + `640 B` | `0` | Live 2D super-page pruning race (`99.2%` pruned, `0 drift`) + exact 64-bit integer `cdf_cert` |
| **04** | `xeno_xvm.wasm` | `xeno_core.h` + `xeno_video_lazarus.h` + `XBT1` 19-tile pager | `22.6 KB` | `0` | Real `xeno-kernel/payload.xn27` (`120 B → 1,780 B` bit-exact) + interactive 4-byte GF(2) CRC32C self-healer (`PSNR = ∞`) |
| **05** | `vaektor.wasm` | Unmodified `Vaektor/release/vaektor.wasm` | `10.8 KB` | `0` | Interactive 3D SE(3) rigid frame, `exp`/`log` (`rt 2.2e-16`), 6×6 Jacobian (`‖J·J⁻¹ − I‖ = 2.2e-16`) & 16,384-pose batch bench |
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
| `vaektor.wasm` | `11,054` | `10.8 KB` | `0` | `21` |
| `xeno_soma_mem.wasm` | `12,015` | `11.7 KB` | `0` | `8` |
| `xib4_attn_spec.wasm` | `16,108` | `15.7 KB` | `0` | `27` |
| `xib4_fused_quant.wasm` | `18,366` | `17.9 KB` | `0` | `34` |
| `xeno_soma_quant.wasm` | `22,416` | `21.9 KB` | `0` | `14` |
| `xib4_geom_lora.wasm` | `22,943` | `22.4 KB` | `0` | `26` |
| `xeno_xvm.wasm` | `23,160` | `22.6 KB` | `0` | `37` |
| `xib4_lazarus_proof.wasm` | `26,251` | `25.6 KB` | `0` | `29` |
| `xl_tinylm.wasm` | `32,088` | `31.3 KB` | `0` | `20` |
| **Total (14 `.wasm`)** | **`203,186`** | **`198.4 KB`** | **`0`** | **`278`** |

Data assets: `tinylm_bf16.xeno` (`222,516 B` / `217.3 KB`), `payload.xn27` (`120 B`), `tinylm_vocab.json` (`15,688 B` / `15.3 KB`).

## Rebuild Reproducibly

```bash
bash build_wasm.sh    # requires clang 18+, lld (wasm-ld), and sibling xeno-lang/xeno-osfs/xeno-video/xeno-db/xeno-kernel
```

## Recent Ecosystem Updates

- **2027-01-02 (v2.7.0 / v8.0.0):** `bahira/xeno-lang` `v2.7.0` (`346e841`/`50fd3dc`, `12-tool` `xl-mind-mcp` incl. `xl_mind_check_xl`, `111` Lean 4.16.0 theorems `0 sorry/0 axiom`, TS/C++17 bindings, `xlc init/doctor/check --json`, zero-malloc `tANS-11`, LSP v3.1); `bahira/xeno-browser` `v8.0.0` (`8e703cc`/`18c813f`); `bahira/superspear` (`491232f`, `spear-kernels` `1.12.2`, `143` tasks / `79` fast slots / `18` MCP tools).
- **2027-01-02:** `bahira/xeno` (`d7c6fe0`, CI `53285699238` green: DICE Gumbel-Max PRNG, Bole DeltaNet tree verify/commit, AnchorKV planner/vault, FragPack fused attention, `XenoAsyncLengthRing` & `AsyncL4StorePipeline`); `bahira/xeno-lang` (`ba3f1f7`, `v2.6.1`, `97` Lean 4.16.0 theorems `0 sorry/0 axiom`, clean-room `lib/dice_bole.xl` + `lib/anchorkv_dp.xl`, CI `53285697005` green); `bahira/xeno-llamacpp` (`60aa8b4`, zero-patch `ggml v1.0.0` dynamic backend plugin `B2/B243/T3`, CI `53286332602` green).
- **2026-12-31:** `bahira/xeno-lang` `v2.6.0` (PyPI [`xl-lang`](https://pypi.org/project/xl-lang/), GitHub Release `v2.6.0`, zero-dep 11-tool stdio `xl-mind-mcp` `2025-06-18` incl. `xl_mind_plan_se3` + `smithery.yaml`, `xeno_qubo_bnb.wasm` `10,058 B` 0-import `SIMD128` → [QUBO](https://bahira.github.io/xeno-lang/xeno_qubo_solver.html), certified `SE(3)+QUBO` 3D planner `runtime/xl_se3_planner.h` / `xeno_se3_planner.wasm` 0-import WASM32 SIMD128 `12/12` certified `K=500` `ortho=6.84e-15` → [SE(3)](https://bahira.github.io/xeno-lang/xeno_se3_planner.html), `proofs/XenoMind.lean` `Lean 4.16.0` `65` theorems `0 sorry / 0 axiom / 0 Mathlib`, offline pure-JS Ed25519 receipt verifier → [Verifier](https://bahira.github.io/xeno-lang/xeno_receipt_verifier.html), Swiss Carbon/Copper zero-CDN Pages → [xeno_mind_demo.html](https://bahira.github.io/xeno-lang/xeno_mind_demo.html)).
- **2026-12-28:** `bahira/xeno` (PR #118 `34cae22`: BITBUCKET/GIGA-1B entropy auto-tuners & cross-platform OS CSPRNG; `ef02828`: 34 Lean 4 theorems `0 sorry`; `98af292`: `Kulisch92`, `BF16->M61` Freivalds, `core/xeno_algebraic_jewels.h`; PRs #116/#117 `51d0be2`/`f1fc9ee`: zero-SDK ProjFS & `xeno_win_boost.ps1`); `bahira/xeno-lang` (PR #60 `e00793b`: `xlc --facts` signed receipts, `@no_alloc`/`@no_io`/`@prop` static capabilities + shrinking); `bahira/Vaektor` (PR #17 `92f165b`: core ESM `SE(3)` MITM `q ~ -q` + MCP tool #35 `vaektor_se3_mitm_search`, `72/72` pass, `301/301` checksums); `bahira/xeno-db` (PR #3 `0862d96`: `DISK_SVD` general-rank quadratic Dinkelbach `96.09%` pruned & exact MMR diversity); `bahira/xeno-algebraic-jewels` added to Observatory (`https://bahira.github.io/xeno-algebraic-jewels/`).
- **2026-12-26:** `bahira/xeno` (`1b242b1`, GB10 `sm_121` ULTRA-SPEED v2 `GO=25` `1,412.92 GB/s` Q4 / `304.669 us` `lm_head` / `CSA2 448+64` `368 B/tok` `-37.0%` UMA, T4 `sm_75` `335.45 tok/s` `9.421×`, 5-repo synergies `S1–S4` `3953/3953`, `Q2-H8` CUDA `unverified_no_gpu` + 2× DGX Spark `DeepSeek-V4.1` runbook); `bahira/superspear` (`a84f217`, CI `51885379747` `7/7 PASS`: `40.06×` 4T Rust `evolve`, `6.62×–14.32×` IEEE C99 / BF16 RNE, Top 10 C99/WASM headers, 24-kernel 0-import WASM32 SIMD128 Pro pack, 15 MCP tools, [Master Infographic](https://bahira.github.io/superspear/#infographic)).
- **2026-12-25 (afternoon):** `bahira/xeno` (`4439995`, **FITQ 2.0** C99/AVX2 + GB10 `dp4a`), `bahira/xeno-serve-bench` (`2145466`, live GB10 `XPv4` `13.40×` + real EXL3 shootout `TCQ8` `0.33×–0.83×` `NO-GO`), `bahira/xeno-lang` (`928045e`, `@pure`/`@soa`/`@certified` + BMC/zero-alloc), `bahira/xeno-osfs` (`3dc5217`, XVM v6 zero-alloc inspector), `bahira/experiments` (`212ccd5`, `10/10 TOP10-VAGUE2`).
- **2026-12-25:** `bahira/xeno-lang` (`3d2946e`, `@packed`/`@warp_reduce`/`@kulisch`/`--cuda-graph`/0-import `wasm32 -msimd128`), `bahira/xeno-video` (`a8b8851`, `.xv v2` `51.53/139.58 MiB/s`), `bahira/xeno-osfs` (`a3feb39`, `v0.2.0`, `XVM v6`), `bahira/xeno` (`ccc6b80`), and `bahira/.github` (`a076a82`, 20-site parity).
- **2026-12-22:** `bahira/xeno` (`d1fb295`, CI `50974683457` `9/9 PASS` incl. `macos-arm64`, `SimpleLoop`, `DS41-Fast`), `bahira/xeno-lang` (`7b77e49`, Persistent Mode v2.0 + `XVM v5`), `bahira/SpearVM` (`5c5c8ba`, `LoopedMiniLM`, DFlash2, LFlash), `bahira/superspear` ([PULSE v2 Observatory](https://bahira.github.io/superspear/dashboard.html)), `bahira/xeno-audit-cli` (`f315a5b`, `7/7` pytest), and `bahira/brainlab` (`038fc42`, `29/29` pytest).

## Honest Limits

- `xl_tinylm.wasm` is a real 147,904-param Byte-BPE RoPE `O(1)-KV` Transformer trained on 6 multi-line technical documents (`2,650` chars / `1,757` tokens) to demonstrate end-to-end XL → XBT1 → XVM → WASM + SOMA + Lazarus + LoRA-8 — not a general-purpose LLM.
- WB 10 executes B1, B2, B4, B5, B6, B7, B8, and B9 directly in browser `wasm32`; native AVX-512F / OpenMP / Lean 4 proofs live in `bahira/xeno-arch`.
- Browser modules use `wasm32 -msimd128` (no AVX-512 / CUDA). Native hardware benchmarks are documented in each linked repository.
- Lazarus GF(2) (`xvl_heal_at()` / `xib4_lazarus_heal_at_dual()`) requires known byte offsets and uniquely repairs up to 4 corrupted bytes per page; 5+ byte faults return `-2`.
- Zero external CDN dependencies. Strict clean-room (zero `MITNC-1.0` code copied). All XENO ecosystem repos use `MIT` (`omega-inference` uses `Apache-2.0`; Linux kernel `xeno-zcomp/zram/*` uses `GPL-2.0-or-later`; zero AGPL).

## XENO 22-Site Ecosystem Observatory

| Repository | Layer | Live GitHub Pages |
| :--- | :--- | :--- |
| **[`bahira/bahira.github.io`](https://github.com/bahira/bahira.github.io)** | Central Silicon Studio Hub (14 zero-import WASMs) | **[bahira.github.io](https://bahira.github.io/)** |
| **[`bahira/xeno`](https://github.com/bahira/xeno)** | Lossless `BF16`, `FITQ 2.0`, `ULTRA-SPEED v2` (GB10), `CSA2`, `S1–S4`, 34 Lean 4 thms, DICE/Bole, AnchorKV, FragPack & Async L4 | **[bahira.github.io/xeno](https://bahira.github.io/xeno/)** |
| **[`bahira/xeno-lang`](https://github.com/bahira/xeno-lang)** | `XL v2.7.0` · `XENO-MIND` (12-tool `xl-mind-mcp` incl. `xl_mind_plan_se3`, `xl_mind_check_xl` + `smithery.yaml`, `xeno_qubo_bnb.wasm` `10,058 B` 0-import `SIMD128`, `xeno_se3_planner.wasm` `12/12` certified `K=500` `ortho=6.84e-15`, `111` Lean 4.16.0 thms `0 sorry/0 axiom`, `dice_bole.xl` + `anchorkv_dp.xl`, Ed25519 verifier) | **[bahira.github.io/xeno-lang](https://bahira.github.io/xeno-lang/)** · **[QUBO](https://bahira.github.io/xeno-lang/xeno_qubo_solver.html)** · **[SE(3)](https://bahira.github.io/xeno-lang/xeno_se3_planner.html)** · **[XENO-MIND](https://bahira.github.io/xeno-lang/xeno_mind_demo.html)** · **[Verifier](https://bahira.github.io/xeno-lang/xeno_receipt_verifier.html)** |
| **[`bahira/xeno-osfs`](https://github.com/bahira/xeno-osfs)** | Transparent VFS (`LD_PRELOAD` / Win32 IAT) & `XVM v1`–`v6` zero-alloc | **[bahira.github.io/xeno-osfs](https://bahira.github.io/xeno-osfs/)** |
| **[`bahira/SpearVM`](https://github.com/bahira/SpearVM)** | CPU SIMD math, `SPUR-TERNLOG` W^X JIT, DFlash2 & LFlash | **[bahira.github.io/SpearVM](https://bahira.github.io/SpearVM/)** |
| **[`bahira/xeno-browser`](https://github.com/bahira/xeno-browser)** | `v8.0.0` auto-hybrid browser, `PDF-SHIELD`, `GSUB-SHIELD`, `XMVP` | **[bahira.github.io/xeno-browser](https://bahira.github.io/xeno-browser/)** |
| **[`bahira/kernel-forge`](https://github.com/bahira/kernel-forge)** | Exact Bernstein minimax proofs, `KILO-PDF`, `S1` | **[bahira.github.io/kernel-forge](https://bahira.github.io/kernel-forge/)** |
| **[`bahira/xeno-kernel`](https://github.com/bahira/xeno-kernel)** | Bare-metal UEFI x86-64 microkernel (QEMU/OVMF) | **[bahira.github.io/xeno-kernel](https://bahira.github.io/xeno-kernel/)** |
| **[`bahira/Vaektor`](https://github.com/bahira/Vaektor)** | SE(3) `exp`/`log`/6×6 Jacobian, `SE(3)` MITM, 60 MCP tools, 17 resources, 10 prompts (`MIT`) | **[bahira.github.io/Vaektor](https://bahira.github.io/Vaektor/)** |
| **[`bahira/omega-inference`](https://github.com/bahira/omega-inference)** | Exact integer decision certs + `S3` router (`Apache-2.0`) | **[bahira.github.io/omega-inference](https://bahira.github.io/omega-inference/)** |
| **[`bahira/xeno-jepa`](https://github.com/bahira/xeno-jepa)** | BF16 JEPA + `S4` block-SO(3) + `S5` certified rollouts | **[bahira.github.io/xeno-jepa](https://bahira.github.io/xeno-jepa/)** |
| **[`bahira/xeno-video`](https://github.com/bahira/xeno-video)** | `.xv v2` (`I-LZ`/`P-LZ`), `XSV1 v2`, `S6` GF(2) self-healing | **[bahira.github.io/xeno-video](https://bahira.github.io/xeno-video/)** |
| **[`bahira/xeno-db`](https://github.com/bahira/xeno-db)** | Columnar OLAP + `S7` exact `TOP-K` + `S8 PLATO-DB` + `DISK_SVD` & MMR | **[bahira.github.io/xeno-db](https://bahira.github.io/xeno-db/)** |
| **[`bahira/superspear`](https://github.com/bahira/superspear)** | Symbolic regression (`spear-kernels` `1.12.2`, `143` tasks/kernels / `79` fast slots, `18` MCP tools, `40.06×` 4T, 24 WASM SIMD128) + PULSE v2 | **[bahira.github.io/superspear](https://bahira.github.io/superspear/)** |
| **[`bahira/experiments`](https://github.com/bahira/experiments)** | Open lab, `10/10 TOP10-VAGUE2` & Paper 1 track (`TMLR`/`ICML 2027`) | **[bahira.github.io/experiments](https://bahira.github.io/experiments/)** |
| **[`bahira/xeno-showcase`](https://github.com/bahira/xeno-showcase)** | Public showcase — every claim with raw command/stdout | **[bahira.github.io/xeno-showcase](https://bahira.github.io/xeno-showcase/)** |
| **[`bahira/xeno-audit-cli`](https://github.com/bahira/xeno-audit-cli)** | Readiness audit & receipt-grounding hard-veto CLI | **[bahira.github.io/xeno-audit-cli](https://bahira.github.io/xeno-audit-cli/)** |
| **[`bahira/xeno-arch`](https://github.com/bahira/xeno-arch)** | `XIB-v4` breakthroughs B1–B9 (`MIT`) | **[bahira.github.io/xeno-arch](https://bahira.github.io/xeno-arch/)** |
| **[`bahira/xeno-olap-wasm`](https://github.com/bahira/xeno-olap-wasm)** | Browser-native compressed columnar OLAP WASM | **[bahira.github.io/xeno-olap-wasm](https://bahira.github.io/xeno-olap-wasm/)** |
| **[`bahira/xpv4-quantum-d128`](https://github.com/bahira/xpv4-quantum-d128)** | Exact Pauli-Z ground state & Gibbs (`MIT`) | **[bahira.github.io/xpv4-quantum-d128](https://bahira.github.io/xpv4-quantum-d128/)** |
| **[`bahira/xeno-serve-bench`](https://github.com/bahira/xeno-serve-bench)** | `<256 MiB` GB10 dry-run: `XPv4` `13.40×`, EXL3 shootout, `TP=2` bridge (`MIT`) | **[bahira.github.io/xeno-serve-bench](https://bahira.github.io/xeno-serve-bench/)** |
| **[`bahira/xeno-algebraic-jewels`](https://github.com/bahira/xeno-algebraic-jewels)** | 34 Lean 4 theorems (`0 sorry`), `Kulisch92`, `SE(3)` MITM, `DISK_SVD`, 0-mul RBF (`MIT`) | **[bahira.github.io/xeno-algebraic-jewels](https://bahira.github.io/xeno-algebraic-jewels/)** |
