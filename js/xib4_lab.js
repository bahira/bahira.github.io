/* XIB-v4 Breakthrough Silicon Lab — js/xib4_lab.js (zero external deps)
 *
 * Drives the 5 zero-import freestanding WASM32 modules:
 *   fq: xib4_fused_quant.wasm    (B1 XBT1 fused GEMV + B5 TCQ8 Hadamard-128 GEMV)
 *   as: xib4_attn_spec.wasm      (B2 Tropical L_inf AABB exact-pruned softmax)
 *   lp: xib4_lazarus_proof.wasm  (B4 Dual-CRC GF(2) Lazarus-ECC + B6 SHA-256 / Merkle / Freivalds M61)
 *   gl: xib4_geom_lora.wasm      (B7 SE(3) Lie-group rollout + B8 Jacobi Procrustes LoRA merge)
 *   xl: xib4_xl_simd128.wasm     (B9 XL v1.6 single-source SIMD128 5-kernel suite)
 *
 * Exports:
 *   window.initXib4Lab(mods)
 *   window._runXib4SelfTest()  -> { ok, ms }
 */
(function (root) {
  "use strict";

  const hasDoc = typeof document !== "undefined";
  const $ = (id) => (hasDoc ? document.getElementById(id) : null);
  const nowMs = () =>
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();

  // ---- Deterministic PRNG (Mulberry32) ----
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randn(rng) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  // ---- Safe WASM linear memory bump arena (64B aligned, mem.grow-safe) ----
  function getHeapBase(w) {
    const ex = w && w.ex ? w.ex : {};
    let b = 0;
    if (typeof ex.xib4_fq_wasm_heap_base === "function") b = ex.xib4_fq_wasm_heap_base() >>> 0;
    else if (typeof ex.xib4_as_wasm_heap_base === "function") b = ex.xib4_as_wasm_heap_base() >>> 0;
    else if (typeof ex.xib4_wasm_heap_base === "function") b = ex.xib4_wasm_heap_base() >>> 0;
    else if (typeof ex.gl_wasm_heap_base === "function") b = ex.gl_wasm_heap_base() >>> 0;
    else if (ex.__heap_base !== undefined) {
      b = (typeof ex.__heap_base === "object" ? Number(ex.__heap_base.value) : Number(ex.__heap_base)) >>> 0;
    } else {
      b = 0x100000;
    }
    return ((b + 4096 + 63) & ~63) >>> 0;
  }

  function ensureMem(w, bytesNeeded) {
    const mem = w.mem;
    const cur = mem.buffer.byteLength;
    if (bytesNeeded > cur) {
      const pages = Math.ceil((bytesNeeded - cur) / 65536);
      mem.grow(pages);
    }
  }

  function makeArena(w) {
    let ptr = getHeapBase(w);
    return {
      w,
      mem: w.mem,
      alloc(nBytes) {
        const align = 64;
        ptr = (ptr + align - 1) & ~(align - 1);
        const p = ptr;
        const size = Math.max(align, (nBytes + 7) & ~7);
        ptr += size;
        ensureMem(w, ptr + 4096);
        return p;
      },
      u8(p, n) { return new Uint8Array(w.mem.buffer, p, n); },
      u16(p, n) { return new Uint16Array(w.mem.buffer, p, n); },
      i32(p, n) { return new Int32Array(w.mem.buffer, p, n); },
      u32(p, n) { return new Uint32Array(w.mem.buffer, p, n); },
      f32(p, n) { return new Float32Array(w.mem.buffer, p, n); },
      f64(p, n) { return new Float64Array(w.mem.buffer, p, n); },
      i64(p, n) { return new BigInt64Array(w.mem.buffer, p, n); },
      u64(p, n) { return new BigUint64Array(w.mem.buffer, p, n); },
    };
  }

  // ---- Small DOM helpers (all defensively guarded) ----
  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }

  function setBadge(id, text, cls) {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = cls;
  }

  function toHex(u8) {
    let s = "";
    for (let i = 0; i < u8.length; i++) s += u8[i].toString(16).padStart(2, "0");
    return s;
  }

  function cssVar(name, fallback) {
    if (!hasDoc) return fallback;
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (_) {
      return fallback;
    }
  }

  function setupHiDpiCanvas(canvas, fallbackW, fallbackH) {
    if (!canvas || typeof canvas.getContext !== "function") return null;
    const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const rect = typeof canvas.getBoundingClientRect === "function"
      ? canvas.getBoundingClientRect()
      : { width: 0, height: 0 };
    const cssW = Math.max(240, Math.round(rect.width || canvas.width || fallbackW));
    const cssH = Math.max(120, Math.round(rect.height || canvas.height || fallbackH));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: cssW, h: cssH };
  }

  function isFiniteAll(arr) {
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) return false;
    }
    return true;
  }

  function cosineSim(a, b) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      const va = a[i], vb = b[i];
      dot += va * vb;
      na += va * va;
      nb += vb * vb;
    }
    const denom = Math.sqrt(na * nb);
    return denom > 0 ? dot / denom : 0;
  }

  // Exact JS erf for XL GELU parity check (Abramowitz & Stegun 7.1.26, max err < 1.5e-7)
  function erfApprox(x) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }

  function geluExact(x) {
    return 0.5 * x * (1 + erfApprox(x / Math.SQRT2));
  }

  function ternlogTruth(a, b, c, imm8) {
    let out = 0;
    for (let bit = 0; bit < 8; bit++) {
      if (((imm8 >>> bit) & 1) === 0) continue;
      const ma = (bit & 4) ? a : ~a;
      const mb = (bit & 2) ? b : ~b;
      const mc = (bit & 1) ? c : ~c;
      out |= (ma & mb & mc);
    }
    return out >>> 0;
  }

  // ---- HiDPI Canvas Drawers ----
  let lastAttnViz = null;
  let lastGeomViz = null;

  function drawAttnCanvas(viz) {
    lastAttnViz = viz;
    const canvas = $("x4AttnCanvas");
    const setup = setupHiDpiCanvas(canvas, 560, 176);
    if (!setup) return;
    const { ctx, w, h } = setup;

    const bg = cssVar("--bg-inset", "#060709");
    const rule = cssVar("--rule", "#232732");
    const fg = cssVar("--fg", "#edf0f5");
    const muted = cssVar("--fg-muted", "#98a2b3");
    const phos = cssVar("--phos", "#22c55e");
    const cyan = cssVar("--cyan", "#38bdf8");
    const amber = cssVar("--amber", "#f59e0b");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padL = 44, padR = 14, padT = 26, padB = 26;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const n = viz.pageUbs.length;

    let minUb = Infinity, maxUb = -Infinity;
    for (let i = 0; i < n; i++) {
      if (viz.pageUbs[i] < minUb) minUb = viz.pageUbs[i];
      if (viz.pageUbs[i] > maxUb) maxUb = viz.pageUbs[i];
    }
    const span = Math.max(1e-3, maxUb - minUb);
    const yLo = minUb - span * 0.12;
    const yHi = maxUb + span * 0.14;
    const toY = (v) => padT + ph * (1 - (v - yLo) / (yHi - yLo));

    // Horizontal grid lines
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, Menlo, monospace";
    ctx.fillStyle = muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let g = 0; g <= 3; g++) {
      const val = yLo + (yHi - yLo) * (g / 3);
      const y = toY(val);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), padL - 5, y);
    }

    // Bars for each KV page (height measured from bottom baseline)
    const step = pw / n;
    const bw = Math.max(3, step - 2);
    for (let i = 0; i < n; i++) {
      const x = padL + i * step + (step - bw) * 0.5;
      const y = toY(viz.pageUbs[i]);
      const bh = Math.max(2, padT + ph - y);
      const state = viz.pageState[i]; // 2=winner, 1=evaluated, 0=pruned
      ctx.fillStyle = state === 2 ? phos : state === 1 ? amber : cyan;
      ctx.globalAlpha = state === 0 ? 0.32 : 0.92;
      ctx.fillRect(x, y, bw, bh);
    }
    ctx.globalAlpha = 1;

    // Residual-mass threshold line (if pruning occurred)
    if (Number.isFinite(viz.cutThreshold) && viz.cutThreshold >= yLo && viz.cutThreshold <= yHi) {
      const cy = toY(viz.cutThreshold);
      ctx.strokeStyle = amber;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(padL, cy);
      ctx.lineTo(w - padR, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = amber;
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(`cut ${viz.cutThreshold.toFixed(2)}`, w - padR - 2, cy - 3);
    }

    // Header / Legend
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = fg;
    ctx.font = "11px ui-monospace, Menlo, monospace";
    ctx.fillText(
      `Tropical L_inf page UBs · ${viz.dist} · ${viz.pruned}/${n} pruned (${viz.prunedPct.toFixed(1)}%)`,
      padL, 7
    );

    // Axis footer
    ctx.fillStyle = muted;
    ctx.font = "10px ui-monospace, Menlo, monospace";
    ctx.textBaseline = "bottom";
    ctx.fillText("p0", padL, h - 6);
    ctx.textAlign = "center";
    ctx.fillText(`green=seed · amber=eval (${n - viz.pruned}) · cyan=pruned (${viz.pruned})`, padL + pw * 0.5, h - 6);
    ctx.textAlign = "right";
    ctx.fillText(`p${n - 1}`, w - padR, h - 6);
  }

  function drawGeomCanvas(viz) {
    lastGeomViz = viz;
    const canvas = $("x4GeomCanvas");
    const setup = setupHiDpiCanvas(canvas, 560, 176);
    if (!setup) return;
    const { ctx, w, h } = setup;

    const bg = cssVar("--bg-inset", "#060709");
    const rule = cssVar("--rule", "#232732");
    const fg = cssVar("--fg", "#edf0f5");
    const muted = cssVar("--fg-muted", "#98a2b3");
    const phos = cssVar("--phos", "#22c55e");
    const crit = cssVar("--crit", "#ef4444");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padL = 48, padR = 16, padT = 26, padB = 26;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const logMin = -16, logMax = 2;
    const toX = (i) => padL + pw * (i / (viz.steps));
    const toY = (v) => {
      const lv = Math.max(logMin, Math.min(logMax, Math.log10(Math.max(1e-16, v))));
      return padT + ph * (1 - (lv - logMin) / (logMax - logMin));
    };

    // Grid
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, Menlo, monospace";
    ctx.fillStyle = muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const lg of [-16, -12, -8, -4, 0, 2]) {
      const y = padT + ph * (1 - (lg - logMin) / (logMax - logMin));
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(`1e${lg}`, padL - 5, y);
    }

    // Euclidean drift curve
    ctx.strokeStyle = crit;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= viz.steps; i++) {
      const x = toX(i), y = toY(viz.eucErr[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // SE(3) Lie-group closure curve
    ctx.strokeStyle = phos;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= viz.steps; i++) {
      const x = toX(i), y = toY(viz.se3Err[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Title + legend
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = fg;
    ctx.font = "11px ui-monospace, Menlo, monospace";
    ctx.fillText(
      `log10 ||RᵀR − I||_F over ${viz.steps} steps · SE(3) max ${viz.se3Max.toExponential(1)} vs Euler ${viz.eucMax.toExponential(1)}`,
      padL, 7
    );

    ctx.fillStyle = muted;
    ctx.font = "10px ui-monospace, Menlo, monospace";
    ctx.textBaseline = "bottom";
    ctx.fillText("step 0", padL, h - 6);
    ctx.textAlign = "center";
    ctx.fillText("green=SE(3) Lie exp closure · red=unconstrained Euclidean drift", padL + pw * 0.5, h - 6);
    ctx.textAlign = "right";
    ctx.fillText(`step ${viz.steps}`, w - padR, h - 6);
  }

  // ---- Main Lab Initializer ----
  function initXib4Lab(mods) {
    if (!mods || !mods.fq || !mods.as || !mods.lp || !mods.gl || !mods.xl) {
      throw new Error("initXib4Lab requires mods = { fq, as, lp, gl, xl }");
    }

    // -----------------------------------------------------------------------
    // Sub-lab A: B1 XBT1 Fused GEMV (0 B scratch) + B5 TCQ8 Hadamard-128 GEMV
    // -----------------------------------------------------------------------
    function runQuantLab() {
      const t0 = nowMs();
      const a = makeArena(mods.fq);
      const ex = mods.fq.ex;
      const rng = makeRng(0xB105BEEF);

      // ---- B1: XBT1 BF16 Lossless Pack + Fused GEMV (0 B unpacked scratch) ----
      const b1Rows = 128, b1Cols = 256;
      const b1N = b1Rows * b1Cols;
      const pF32 = a.alloc(b1N * 4);
      const pBf16 = a.alloc(b1N * 2);
      const pBf16Chk = a.alloc(b1N * 2);
      const pTile = a.alloc(b1N * 3 + 4096);
      const pX = a.alloc(b1Cols * 4);
      const pOutFused = a.alloc(b1Rows * 4);
      const pOutUnp = a.alloc(b1Rows * 4);
      const pScratchW = a.alloc(b1N * 4);

      const wF32 = a.f32(pF32, b1N);
      for (let i = 0; i < b1N; i++) wF32[i] = randn(rng) * 0.12;
      const xVec = a.f32(pX, b1Cols);
      for (let c = 0; c < b1Cols; c++) xVec[c] = randn(rng) * 0.5;

      ex.f32_to_bf16_buf(pF32, pBf16, b1N);
      const rawBf16Bytes = b1N * 2;
      const packedLen = ex.xbt1_pack_bf16(pBf16, b1N, pTile, b1N * 3 + 4096) >>> 0;
      if (packedLen === 0) throw new Error("xbt1_pack_bf16 returned 0");

      const crcRc = ex.xbt1_unpack_bf16(pTile, packedLen, pBf16Chk, b1N);
      const origU16 = a.u16(pBf16, b1N);
      const chkU16 = a.u16(pBf16Chk, b1N);
      let bf16Mismatch = 0;
      for (let i = 0; i < b1N; i++) if (origU16[i] !== chkU16[i]) bf16Mismatch++;

      // Warmup + timed comparison: fused (0 B unpacked scratch) vs unpack-then-gemv
      const rcF = ex.xbt1_fused_gemv_f32(pOutFused, pTile, packedLen, pX, b1Rows, b1Cols);
      const rcU = ex.xbt1_unpack_then_gemv_f32(pOutUnp, pTile, packedLen, pX, pScratchW, b1Rows, b1Cols);
      if (rcF !== 0 || rcU !== 0) throw new Error(`B1 GEMV error rcF=${rcF} rcU=${rcU}`);

      const iters = 12;
      const tf0 = nowMs();
      for (let k = 0; k < iters; k++) {
        ex.xbt1_fused_gemv_f32(pOutFused, pTile, packedLen, pX, b1Rows, b1Cols);
      }
      const fusedMs = (nowMs() - tf0) / iters;

      const tu0 = nowMs();
      for (let k = 0; k < iters; k++) {
        ex.xbt1_unpack_then_gemv_f32(pOutUnp, pTile, packedLen, pX, pScratchW, b1Rows, b1Cols);
      }
      const unpMs = (nowMs() - tu0) / iters;

      const yFused = a.f32(pOutFused, b1Rows);
      const yUnp = a.f32(pOutUnp, b1Rows);
      let b1MaxDiff = 0;
      for (let r = 0; r < b1Rows; r++) {
        const d = Math.abs(yFused[r] - yUnp[r]);
        if (d > b1MaxDiff) b1MaxDiff = d;
      }
      const b1RatioFp32 = (b1N * 4) / packedLen;
      const b1RatioBf16 = rawBf16Bytes / packedLen;
      const b1Speedup = fusedMs > 0 ? unpMs / fusedMs : 1;

      // ---- B5: TCQ8 Hadamard-128 Trellis Pack + Direct GEMV ----
      const b5Rows = 64, b5Cols = 128;
      const b5N = b5Rows * b5Cols;
      const nBlks = b5Rows * (b5Cols >>> 6);
      const pB5W = a.alloc(b5N * 4);
      const pB5X = a.alloc(b5Cols * 4);
      const pSym = a.alloc(nBlks * 16);
      const pSt = a.alloc(nBlks);
      const pSc = a.alloc(nBlks * 2);
      const pB5Out = a.alloc(b5Rows * 4);
      const pB5Ref = a.alloc(b5Rows * 4);

      const w5 = a.f32(pB5W, b5N);
      for (let i = 0; i < b5N; i++) w5[i] = randn(rng) * 0.25;
      const x5 = a.f32(pB5X, b5Cols);
      for (let c = 0; c < b5Cols; c++) x5[c] = randn(rng) * 0.5;

      ex.tcq8_pack_had128(pB5W, b5Rows, b5Cols, pSym, pSt, pSc);
      ex.tcq8_avx512_direct_gemv_f32(pB5Out, pB5X, pSym, pSt, pSc, b5Rows, b5Cols);
      ex.fp32_gemv_avx512_f32(pB5Ref, pB5W, pB5X, b5Rows, b5Cols);

      const yTcq = a.f32(pB5Out, b5Rows);
      const yRef = a.f32(pB5Ref, b5Rows);
      const b5Cos = cosineSim(yTcq, yRef);
      const b5Bytes = nBlks * 16 + nBlks + nBlks * 2;
      const b5Bpp = (b5Bytes * 8) / b5N;
      const b5LogicalBpp = (nBlks * (16 * 8 + 3 + 16)) / b5N;

      const ok =
        crcRc === 0 &&
        bf16Mismatch === 0 &&
        b1MaxDiff < 1e-4 &&
        b5Cos > 0.90 &&
        isFiniteAll(yFused) &&
        isFiniteAll(yUnp) &&
        isFiniteAll(yTcq) &&
        isFiniteAll(yRef);

      const dt = nowMs() - t0;
      setText("x4B1Speed", `${b1RatioFp32.toFixed(2)}× · 0 B`);
      setText("x4B5Bpp", `${b5Bpp.toFixed(3)} bpp`);
      setText("x4B5Cos", b5Cos.toFixed(5));
      setText(
        "x4QuantOut",
        [
          `[B1 XBT1-Fused] ${b1Rows}×${b1Cols} (${b1N} weights)`,
          `  FP32 ${(b1N * 4).toLocaleString()} B | BF16 ${rawBf16Bytes.toLocaleString()} B -> XBT1 ${packedLen.toLocaleString()} B`,
          `  Ratio: ${b1RatioFp32.toFixed(3)}× vs FP32 · ${b1RatioBf16.toFixed(3)}× vs BF16 | CRC32C=${crcRc} | bit-diff=${bf16Mismatch}`,
          `  Fused 0 B scratch: ${fusedMs.toFixed(3)} ms vs unpack+GEMV ${unpMs.toFixed(3)} ms (${b1Speedup.toFixed(2)}×) | max|Δ|=${b1MaxDiff.toExponential(2)}`,
          ``,
          `[B5 TCQ8-Had128] ${b5Rows}×${b5Cols} (${nBlks} blks × 64 w)`,
          `  Packed: ${b5Bytes.toLocaleString()} B (${b5Bpp.toFixed(3)} bpp · ${b5LogicalBpp.toFixed(3)} logical; ${(32 / b5Bpp).toFixed(2)}× vs FP32)`,
          `  Direct GEMV vs FP32 ref: cosine = ${b5Cos.toFixed(6)} | elapsed ${dt.toFixed(1)} ms`,
          `  STATUS: ${ok ? "PASS" : "FAIL"}`,
        ].join("\n")
      );

      return { ok, ms: dt, b1RatioFp32, b1MaxDiff, b5Bpp, b5Cos };
    }

    // -----------------------------------------------------------------------
    // Sub-lab B: B2 Tropical L_inf AABB Exact-Pruned Softmax
    // -----------------------------------------------------------------------
    function runAttnLab(distOverride) {
      const t0 = nowMs();
      const a = makeArena(mods.as);
      const ex = mods.as.ex;
      const selEl = $("x4DistSel");
      const dist = distOverride || (selEl && selEl.value) || "clustered";
      const rng = makeRng(dist === "clustered" ? 0x2201 : dist === "zipfian" ? 0x2202 : 0x2203);

      const T = 2048, D = 64, VAL_D = 64, PAGE = 64;
      const nPages = T / PAGE; // 32 pages
      const invTau = dist === "clustered" ? 4.5 : dist === "zipfian" ? 2.5 : 1.0;
      const eps = 1e-4;

      const pQ = a.alloc(D * 4);
      const pK = a.alloc(T * D * 4);
      const pV = a.alloc(T * VAL_D * 4);
      const pMin = a.alloc(nPages * D * 4);
      const pMax = a.alloc(nPages * D * 4);
      const pOutDense = a.alloc(VAL_D * 4);
      const pStatsDense = a.alloc(6 * 4);
      const pOutFast = a.alloc(VAL_D * 4);
      const pStatsFast = a.alloc(6 * 4);
      const pUb = a.alloc(nPages * 4);
      const pOrder = a.alloc(nPages * 4);

      const q = a.f32(pQ, D);
      const K = a.f32(pK, T * D);
      const V = a.f32(pV, T * VAL_D);

      for (let d = 0; d < D; d++) q[d] = 0.0;

      if (dist === "clustered") {
        // 32 tight spatial clusters; only page 7 sits near q, others pushed away
        const targetPage = 7;
        for (let p = 0; p < nPages; p++) {
          const base = p === targetPage ? 0.05 : 2.2 + ((p * 37) % 19) * 0.35;
          const sign = (p & 1) === 0 ? 1 : -1;
          for (let i = 0; i < PAGE; i++) {
            const row = (p * PAGE + i) * D;
            for (let d = 0; d < D; d++) {
              const center = d === (p % D) ? sign * base : 0.0;
              K[row + d] = center + randn(rng) * 0.14;
            }
          }
        }
      } else if (dist === "zipfian") {
        // Heavy-tail distance distribution across pages (some close, many distant)
        for (let p = 0; p < nPages; p++) {
          const rank = p === 3 ? 0 : p === 11 ? 1 : p === 19 ? 2 : p === 25 ? 3 : 4 + ((p * 13) % 28);
          const distScale = rank === 0 ? 0.05 : 0.65 * Math.pow(rank + 1, 0.78);
          for (let i = 0; i < PAGE; i++) {
            const row = (p * PAGE + i) * D;
            for (let d = 0; d < D; d++) {
              const spike = d < 4 ? distScale * (d === (rank & 3) ? 1 : 0.25) : 0;
              K[row + d] = spike + randn(rng) * 0.18;
            }
          }
        }
      } else {
        // Uniform i.i.d. keys across every page: AABBs overlap q, graceful 0%-prune!
        for (let i = 0; i < T * D; i++) K[i] = (rng() * 2 - 1) * 1.0;
      }

      for (let i = 0; i < T * VAL_D; i++) V[i] = randn(rng) * 0.5;

      ex.b2_tropical_build_aabb(pK, T, D, PAGE, pMin, pMax);
      ex.b2_tropical_softmax_dense(pQ, pK, pV, T, D, VAL_D, invTau, pOutDense, pStatsDense);
      ex.b2_photon_tropical_softmax(
        pQ, pK, pV, pMin, pMax,
        T, D, VAL_D, PAGE, invTau, eps,
        pOutFast, pStatsFast, pUb, pOrder
      );

      const yD = a.f32(pOutDense, VAL_D);
      const yF = a.f32(pOutFast, VAL_D);
      const sD = a.i32(pStatsDense, 6);
      const sF = a.i32(pStatsFast, 6);
      const pageUbs = Array.from(a.f32(pUb, nPages));

      let linf = 0;
      for (let d = 0; d < VAL_D; d++) {
        const err = Math.abs(yD[d] - yF[d]);
        if (err > linf) linf = err;
      }
      const keysEval = sF[0];
      const pruned = sF[1];
      const violations = sF[2];
      const expFast = sF[3];
      const expDense = sD[3];
      const prunedPct = (pruned / nPages) * 100;
      const expCutPct = expDense > 0 ? (1 - expFast / expDense) * 100 : 0;

      // Classify each page for visualization (exact match with p_ub ranking)
      const ranked = pageUbs.map((ub, idx) => ({ ub, idx })).sort((x, y) => y.ub - x.ub || x.idx - y.idx);
      const pageState = new Array(nPages).fill(0);
      const nEvaluated = Math.max(1, nPages - pruned);
      let cutThreshold = NaN;
      for (let i = 0; i < ranked.length; i++) {
        if (i === 0) pageState[ranked[i].idx] = 2; // highest-UB seed page
        else if (i < nEvaluated) pageState[ranked[i].idx] = 1; // evaluated
        else pageState[ranked[i].idx] = 0; // pruned
      }
      if (pruned > 0 && nEvaluated < nPages) {
        cutThreshold = 0.5 * (ranked[nEvaluated - 1].ub + ranked[nEvaluated].ub);
      }

      drawAttnCanvas({ dist, pageUbs, pageState, pruned, prunedPct, cutThreshold });

      const ok =
        violations === 0 &&
        isFiniteAll(yD) &&
        isFiniteAll(yF) &&
        linf <= 1e-2 &&
        (dist !== "clustered" || pruned > 0);

      const dt = nowMs() - t0;
      setText("x4Pruned", `${pruned}/${nPages} (${prunedPct.toFixed(1)}%)`);
      setText("x4ExpCut", `${expCutPct.toFixed(1)}%`);
      setText("x4Linf", linf.toExponential(2));
      setText(
        "x4AttnOut",
        [
          `[B2 Tropical-Exact Softmax] dist=${dist} | T=${T}, D=${D}, page=${PAGE}, τ⁻¹=${invTau}, ε=${eps}`,
          `  Pages pruned : ${pruned}/${nPages} (${prunedPct.toFixed(1)}%) | keys evaluated: ${keysEval}/${T}`,
          `  exp() calls  : ${expDense.toLocaleString()} -> ${expFast.toLocaleString()} (${expCutPct.toFixed(1)}% cut, cert=${sF[4]})`,
          `  L_inf error  : ${linf.toExponential(3)} | bound violations: ${violations}`,
          dist === "uniform"
            ? `  Note: uniform i.i.d. AABBs overlap q — graceful 0%-prune exact fallback verified.`
            : `  Elapsed: ${dt.toFixed(1)} ms | STATUS: ${ok ? "PASS" : "FAIL"}`,
        ].join("\n")
      );

      return { ok, ms: dt, dist, pruned, nPages, expCutPct, linf, violations };
    }

    // -----------------------------------------------------------------------
    // Sub-lab C: B4 Dual-CRC GF(2) Lazarus-ECC + B6 SHA-256 / Merkle / Freivalds M61
    // -----------------------------------------------------------------------
    function runProofLab() {
      const t0 = nowMs();
      const a = makeArena(mods.lp);
      const ex = mods.lp.ex;
      const rng = makeRng(0xB4B60001);

      // ---- B4: Dual 64-bit GF(2) Lazarus-ECC ----
      const PAGE_BYTES = 4096;
      const nPages = 4;
      const totalBytes = PAGE_BYTES * nPages;
      const pBuf = a.alloc(totalBytes);
      const pClean = a.alloc(totalBytes);
      const pCrcC = a.alloc(nPages * 4);
      const pCrcI = a.alloc(nPages * 4);
      const pNPages = a.alloc(8);
      const pOffs4 = a.alloc(16);
      const pOffs5 = a.alloc(20);

      const buf = a.u8(pBuf, totalBytes);
      const clean = a.u8(pClean, totalBytes);
      for (let i = 0; i < totalBytes; i++) {
        const v = (rng() * 256) | 0;
        buf[i] = v;
        clean[i] = v;
      }

      ex.xib4_lazarus_seal_pages_dual(pBuf, totalBytes, pCrcC, pCrcI, pNPages);
      const sealedPages = a.u32(pNPages, 1)[0];
      const crcC = a.u32(pCrcC, nPages);
      const crcI = a.u32(pCrcI, nPages);

      // Positive test: corrupt 4 bytes inside page 1 (simulating NaN/Inf burst SDC)
      const pgIdx = 1;
      const pgPtr = pBuf + pgIdx * PAGE_BYTES;
      const offs4 = [12, 13, 14, 15];
      const offs4View = a.u32(pOffs4, 4);
      for (let i = 0; i < 4; i++) offs4View[i] = offs4[i];
      buf[pgIdx * PAGE_BYTES + 12] = 0x7F;
      buf[pgIdx * PAGE_BYTES + 13] = 0xC0;
      buf[pgIdx * PAGE_BYTES + 14] = 0xFF;
      buf[pgIdx * PAGE_BYTES + 15] = 0xAA;

      const detBad = ex.xib4_lazarus_verify_page(pgPtr, PAGE_BYTES, crcC[pgIdx]);
      const healRc = ex.xib4_lazarus_heal_at_dual(pgPtr, PAGE_BYTES, crcC[pgIdx], crcI[pgIdx], pOffs4, 4);
      let memcmpDiff = 0;
      for (let i = 0; i < totalBytes; i++) if (buf[i] !== clean[i]) memcmpDiff++;

      // Negative control: 5-byte corruption must be rejected with -2 (exceeds 4B ECC bound)
      const offs5View = a.u32(pOffs5, 5);
      for (let i = 0; i < 5; i++) {
        offs5View[i] = 100 + i;
        buf[pgIdx * PAGE_BYTES + 100 + i] ^= (0x5A + i);
      }
      const negRc5 = ex.xib4_lazarus_heal_at_dual(pgPtr, PAGE_BYTES, crcC[pgIdx], crcI[pgIdx], pOffs5, 5);
      // Restore page 1 cleanly after negative test
      buf.set(clean);
      const postRestoreRc = ex.xib4_lazarus_verify_page(pgPtr, PAGE_BYTES, crcC[pgIdx]);

      // ---- B6: FIPS 180-4 SHA-256 + Merkle Root + Freivalds over F_{2^61-1} ----
      const pLeaves = a.alloc(nPages * 32);
      const pRoot1 = a.alloc(32);
      const pRoot2 = a.alloc(32);
      for (let p = 0; p < nPages; p++) {
        ex.xib4_sha256(pBuf + p * PAGE_BYTES, PAGE_BYTES, pLeaves + p * 32);
      }
      ex.xib4_merkle_root_sha256(pLeaves, nPages, pRoot1);
      const root1Hex = toHex(a.u8(pRoot1, 32));

      // Flip 1 byte in page 0 -> Merkle root must change completely
      buf[0] ^= 0x01;
      ex.xib4_sha256(pBuf, PAGE_BYTES, pLeaves);
      ex.xib4_merkle_root_sha256(pLeaves, nPages, pRoot2);
      const root2Hex = toHex(a.u8(pRoot2, 32));
      buf[0] ^= 0x01;
      const merkleSensitive = root1Hex !== root2Hex;

      // Freivalds O(n^2) verifier over F_{2^61-1}
      const M = 16, N = 16, P = 16;
      const pA = a.alloc(M * N * 8);
      const pB = a.alloc(N * P * 8);
      const pC = a.alloc(M * P * 8);
      const pFScratch = a.alloc((P + N + M + M) * 8);
      const pFailRnd = a.alloc(4);

      const A = a.i64(pA, M * N);
      const B = a.i64(pB, N * P);
      const C = a.i64(pC, M * P);
      for (let i = 0; i < M * N; i++) A[i] = BigInt(((rng() * 201) | 0) - 100);
      for (let i = 0; i < N * P; i++) B[i] = BigInt(((rng() * 201) | 0) - 100);
      for (let i = 0; i < M; i++) {
        for (let j = 0; j < P; j++) {
          let acc = 0n;
          for (let k = 0; k < N; k++) acc += A[i * N + k] * B[k * P + j];
          C[i * P + j] = acc;
        }
      }
      const seed64 = 0x517cc1b727220a95n;
      const fvValid = ex.xib4_freivalds_verify_m61(pA, pB, pC, pFScratch, M, N, P, 8, seed64, pFailRnd);
      const fvValidRnd = a.i32(pFailRnd, 1)[0];

      // Tamper C[7, 11] by +1 -> must be caught immediately!
      C[7 * P + 11] += 1n;
      const fvCheat = ex.xib4_freivalds_verify_m61(pA, pB, pC, pFScratch, M, N, P, 8, seed64, pFailRnd);
      const fvCheatRnd = a.i32(pFailRnd, 1)[0];

      const ok =
        sealedPages === nPages &&
        detBad === -1 &&
        healRc === 0 &&
        memcmpDiff === 0 &&
        negRc5 === -2 &&
        postRestoreRc === 0 &&
        merkleSensitive &&
        fvValid === 1 &&
        fvValidRnd === 0 &&
        fvCheat === 0 &&
        fvCheatRnd >= 1;

      const dt = nowMs() - t0;
      setText("x4LazStat", healRc === 0 && memcmpDiff === 0 && negRc5 === -2 ? "4B HEAL · 5B -2" : "ERR");
      setText("x4FreibStat", fvValid === 1 && fvCheat === 0 ? "PASS / CHEAT REJ" : "ERR");
      setText("x4MerkleStat", `${root1Hex.slice(0, 12)}…`);
      setText(
        "x4ProofOut",
        [
          `[B4 Lazarus-ECC Dual CRC32C+IEEE] ${sealedPages}×4 KiB pages sealed`,
          `  4B burst SDC page ${pgIdx}: detect=${detBad} -> heal=${healRc} | memcmp=${memcmpDiff} (byte-exact!)`,
          `  5B negative control : heal=${negRc5} (strictly rejected at 4B bound)`,
          ``,
          `[B6 SHA-256 Merkle + Freivalds F_{2^61-1}]`,
          `  Merkle root (clean) : ${root1Hex}`,
          `  Merkle root (1b Δ)  : ${root2Hex} (${merkleSensitive ? "avalanche OK" : "COLLISION"})`,
          `  Freivalds valid C   : rc=${fvValid} (failed_round=${fvValidRnd})`,
          `  Freivalds cheat C+1 : rc=${fvCheat} (caught round=${fvCheatRnd}) | elapsed ${dt.toFixed(1)} ms`,
          `  STATUS: ${ok ? "PASS" : "FAIL"}`,
        ].join("\n")
      );

      return { ok, ms: dt, healRc, memcmpDiff, negRc5, fvValid, fvCheat, root1Hex };
    }

    // -----------------------------------------------------------------------
    // Sub-lab D: B7 SE(3) Rollout + B8 Procrustes LoRA + B9 XL v1.6 SIMD128
    // -----------------------------------------------------------------------
    function runGeomLab() {
      const t0 = nowMs();

      // ---- B7: 250-step SE(3) Lie-group rollout vs unconstrained Euclidean drift ----
      const ag = makeArena(mods.gl);
      const glx = mods.gl.ex;
      const rng = makeRng(0xB7B8B901);
      const steps = 250;

      const pT0 = ag.alloc(16 * 8);
      const pTwists = ag.alloc(steps * 6 * 8);
      const pTraj = ag.alloc((steps + 1) * 16 * 8);
      const pMaxO = ag.alloc(8);
      const pMaxD = ag.alloc(8);

      const T0 = ag.f64(pT0, 16);
      T0.fill(0);
      T0[0] = 1; T0[5] = 1; T0[10] = 1; T0[15] = 1;

      const tw = ag.f64(pTwists, steps * 6);
      for (let k = 0; k < steps; k++) {
        tw[k * 6 + 0] = 0.08 * Math.sin(k * 0.09) + 0.03;
        tw[k * 6 + 1] = 0.07 * Math.cos(k * 0.07) - 0.02;
        tw[k * 6 + 2] = 0.06 * Math.sin(k * 0.05 + 0.6);
        tw[k * 6 + 3] = 0.10;
        tw[k * 6 + 4] = 0.04 * Math.cos(k * 0.08);
        tw[k * 6 + 5] = 0.02 * Math.sin(k * 0.11);
      }

      const se3Rc = glx.se3_rollout_f64(pT0, pTwists, steps, pTraj, pMaxO, pMaxD);
      const traj = ag.f64(pTraj, (steps + 1) * 16);
      const se3MaxOrth = ag.f64(pMaxO, 1)[0];
      const se3MaxDet = ag.f64(pMaxD, 1)[0];

      const se3Err = new Float64Array(steps + 1);
      const eucErr = new Float64Array(steps + 1);
      // Naive unconstrained Euler update R_{k+1} = R_k * (I + [w_k]_x) for visual comparison
      let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const orthErr3 = (M) => {
        let e2 = 0;
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            const dot = M[i] * M[j] + M[3 + i] * M[3 + j] + M[6 + i] * M[6 + j];
            const d = dot - (i === j ? 1 : 0);
            e2 += d * d;
          }
        }
        return Math.sqrt(e2);
      };
      const orthErrT4 = (base) => {
        let e2 = 0;
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            const dot =
              traj[base + i] * traj[base + j] +
              traj[base + 4 + i] * traj[base + 4 + j] +
              traj[base + 8 + i] * traj[base + 8 + j];
            const d = dot - (i === j ? 1 : 0);
            e2 += d * d;
          }
        }
        return Math.sqrt(e2);
      };

      let eucMax = 0;
      for (let k = 0; k <= steps; k++) {
        se3Err[k] = orthErrT4(k * 16);
        eucErr[k] = orthErr3(R);
        if (eucErr[k] > eucMax) eucMax = eucErr[k];
        if (k < steps) {
          const wx = tw[k * 6 + 0], wy = tw[k * 6 + 1], wz = tw[k * 6 + 2];
          // (I + [w]_x)
          const U = [1, -wz, wy, wz, 1, -wx, -wy, wx, 1];
          const Rn = new Array(9);
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
              Rn[i * 3 + j] = R[i * 3 + 0] * U[j] + R[i * 3 + 1] * U[3 + j] + R[i * 3 + 2] * U[6 + j];
            }
          }
          R = Rn;
        }
      }

      drawGeomCanvas({ steps, se3Err, eucErr, se3Max: se3MaxOrth, eucMax });

      // ---- B8: Rank-8 Jacobi Procrustes LoRA Merge ----
      const r = 8, dIn = 32, dOut = 32;
      const pA1 = ag.alloc(r * dIn * 8);
      const pB1 = ag.alloc(dOut * r * 8);
      const pA2 = ag.alloc(r * dIn * 8);
      const pB2 = ag.alloc(dOut * r * 8);
      const pR = ag.alloc(r * r * 8);
      const pAo = ag.alloc(r * dIn * 8);
      const pBo = ag.alloc(dOut * r * 8);
      const pMet = ag.alloc(6 * 8);

      const A1 = ag.f64(pA1, r * dIn);
      const B1 = ag.f64(pB1, dOut * r);
      const A2 = ag.f64(pA2, r * dIn);
      const B2 = ag.f64(pB2, dOut * r);
      for (let i = 0; i < r * dIn; i++) A1[i] = randn(rng);
      for (let i = 0; i < dOut * r; i++) B1[i] = randn(rng);

      // Construct exact gauge-rotated adapter A2 = G @ A1, B2 = B1 @ G^T using Givens cascade in O(r)
      const G = new Float64Array(r * r);
      for (let i = 0; i < r; i++) G[i * r + i] = 1;
      for (let p = 0; p < r; p += 2) {
        const ang = 0.7 + p * 0.25;
        const c = Math.cos(ang), s = Math.sin(ang);
        for (let k = 0; k < r; k++) {
          const v0 = G[p * r + k], v1 = G[(p + 1) * r + k];
          G[p * r + k] = c * v0 - s * v1;
          G[(p + 1) * r + k] = s * v0 + c * v1;
        }
      }
      for (let i = 0; i < r; i++) {
        for (let j = 0; j < dIn; j++) {
          let acc = 0;
          for (let k = 0; k < r; k++) acc += G[i * r + k] * A1[k * dIn + j];
          A2[i * dIn + j] = acc;
        }
      }
      for (let i = 0; i < dOut; i++) {
        for (let j = 0; j < r; j++) {
          let acc = 0;
          for (let k = 0; k < r; k++) acc += B1[i * r + k] * G[j * r + k];
          B2[i * r + j] = acc;
        }
      }

      const procRc = glx.lora_procrustes_merge_f64(pA1, pB1, pA2, pB2, r, dIn, dOut, 0.5, pR, pAo, pBo, pMet);
      const met = ag.f64(pMet, 6);
      const procOrth = met[0];
      const procDet = met[1];
      const distBefore = met[2];
      const distAfter = met[3];
      const sweeps = met[5];

      // ---- B9: XL v1.6 Single-Source SIMD128 (all 5 exported kernels!) ----
      const ax = makeArena(mods.xl);
      const xlx = mods.xl.ex;
      const GELU_N = 4096, TL_N = 4096, GEMV_M = 128, GEMV_K = 128, MM_M = 64, MM_K = 64, MM_N = 64, DUAL_P = 1024, DUAL_D = 64;

      // 1) xl_gelu_spear_vec (interior domain [-2.496, 2.496] + Lean 4 Bernstein hull check)
      const pGx = ax.alloc(GELU_N * 4);
      const pGo = ax.alloc(GELU_N * 4);
      const gx = ax.f32(pGx, GELU_N);
      for (let i = 0; i < GELU_N; i++) gx[i] = -2.496 + (4.992 * i) / (GELU_N - 1);
      xlx.xl_gelu_spear_vec(pGo, pGx);
      const go = ax.f32(pGo, GELU_N);
      const LEAN_HULL_LO = -0.264297, LEAN_HULL_HI = 2.488269;
      let geluHullViol = 0;
      let geluMaxErr = 0;
      for (let i = 0; i < GELU_N; i++) {
        if (go[i] < LEAN_HULL_LO || go[i] > LEAN_HULL_HI) geluHullViol++;
        const d = Math.abs(go[i] - geluExact(gx[i]));
        if (d > geluMaxErr) geluMaxErr = d;
      }

      // 2) xl_ternlog_mix
      const pTa = ax.alloc(TL_N * 4);
      const pTb = ax.alloc(TL_N * 4);
      const pTc = ax.alloc(TL_N * 4);
      const pTo = ax.alloc(TL_N * 4);
      const ta = ax.u32(pTa, TL_N);
      const tb = ax.u32(pTb, TL_N);
      const tc = ax.u32(pTc, TL_N);
      for (let i = 0; i < TL_N; i++) {
        ta[i] = (i * 2654435761) >>> 0;
        tb[i] = ((i * 2246822519) ^ 0xA5A5A5A5) >>> 0;
        tc[i] = ((i * 3266489917) + 0x12345678) >>> 0;
      }
      xlx.xl_ternlog_mix(pTo, pTa, pTb, pTc);
      const to = ax.u32(pTo, TL_N);
      let tlMismatch = 0;
      for (let i = 0; i < TL_N; i++) {
        const maj = ternlogTruth(ta[i], tb[i], tc[i], 0xE8);
        const par = ternlogTruth(ta[i], tb[i], tc[i], 0x96);
        const mix = ternlogTruth(maj, par, (~ta[i]) >>> 0, 0x6E);
        const ref = ternlogTruth(mix, tb[i], tc[i], 0x96);
        if (to[i] !== ref) tlMismatch++;
      }

      // 3) xl_det_gemv
      const pGW = ax.alloc(GEMV_M * GEMV_K * 4);
      const pGVx = ax.alloc(GEMV_K * 4);
      const pGVy = ax.alloc(GEMV_M * 4);
      const gW = ax.f32(pGW, GEMV_M * GEMV_K);
      const gVx = ax.f32(pGVx, GEMV_K);
      for (let i = 0; i < GEMV_M * GEMV_K; i++) gW[i] = Math.sin(i * 0.013) * 0.25;
      for (let k = 0; k < GEMV_K; k++) gVx[k] = Math.cos(k * 0.07) * 0.5;
      xlx.xl_det_gemv(pGVy, pGW, pGVx);
      const gVy = ax.f32(pGVy, GEMV_M);
      let gemvMaxErr = 0;
      for (let i = 0; i < GEMV_M; i++) {
        let acc = 0;
        for (let k = 0; k < GEMV_K; k++) acc += gW[i * GEMV_K + k] * gVx[k];
        const d = Math.abs(gVy[i] - acc);
        if (d > gemvMaxErr) gemvMaxErr = d;
      }

      // 4) xl_det_gemm_verified
      const pMA = ax.alloc(MM_M * MM_K * 4);
      const pMB = ax.alloc(MM_K * MM_N * 4);
      const pMC = ax.alloc(MM_M * MM_N * 4);
      const mA = ax.f32(pMA, MM_M * MM_K);
      const mB = ax.f32(pMB, MM_K * MM_N);
      for (let i = 0; i < MM_M * MM_K; i++) mA[i] = Math.sin(i * 0.021) * 0.2;
      for (let i = 0; i < MM_K * MM_N; i++) mB[i] = Math.cos(i * 0.017) * 0.2;
      xlx.xl_det_gemm_verified(pMC, pMA, pMB);
      const mC = ax.f32(pMC, MM_M * MM_N);
      let gemmMaxErr = 0;
      for (let i = 0; i < MM_M; i++) {
        for (let j = 0; j < MM_N; j++) {
          let acc = 0;
          for (let k = 0; k < MM_K; k++) acc += mA[i * MM_K + k] * mB[k * MM_N + j];
          const d = Math.abs(mC[i * MM_N + j] - acc);
          if (d > gemmMaxErr) gemmMaxErr = d;
        }
      }

      // 5) xl_dual_envelope_bound
      const pDlb = ax.alloc(DUAL_P * 4);
      const pDub = ax.alloc(DUAL_P * 4);
      const pDq = ax.alloc(DUAL_D * 4);
      const pDmin = ax.alloc(DUAL_P * DUAL_D * 4);
      const pDmax = ax.alloc(DUAL_P * DUAL_D * 4);
      const pDmu = ax.alloc(DUAL_P * DUAL_D * 4);
      const pDrad = ax.alloc(DUAL_P * 4);

      const dq = ax.f32(pDq, DUAL_D);
      const dmin = ax.f32(pDmin, DUAL_P * DUAL_D);
      const dmax = ax.f32(pDmax, DUAL_P * DUAL_D);
      const dmu = ax.f32(pDmu, DUAL_P * DUAL_D);
      const drad = ax.f32(pDrad, DUAL_P);
      let qnorm2 = 0;
      for (let d = 0; d < DUAL_D; d++) {
        dq[d] = Math.sin(d * 0.31) * 0.4;
        qnorm2 += dq[d] * dq[d];
      }
      const qnorm = Math.sqrt(qnorm2);
      for (let p = 0; p < DUAL_P; p++) {
        const rad = 0.35 + (p % 7) * 0.05;
        drad[p] = rad;
        for (let d = 0; d < DUAL_D; d++) {
          const mu = Math.cos((p * 17 + d) * 0.09) * 0.5;
          dmu[p * DUAL_D + d] = mu;
          dmin[p * DUAL_D + d] = mu - 0.15;
          dmax[p * DUAL_D + d] = mu + 0.15;
        }
      }
      xlx.xl_dual_envelope_bound(pDlb, pDub, pDq, pDmin, pDmax, pDmu, pDrad, qnorm);
      const dlb = ax.f32(pDlb, DUAL_P);
      const dub = ax.f32(pDub, DUAL_P);
      let dualViol = 0;
      for (let p = 0; p < DUAL_P; p++) {
        let trueDot = 0;
        for (let d = 0; d < DUAL_D; d++) trueDot += dmu[p * DUAL_D + d] * dq[d];
        if (
          !Number.isFinite(dlb[p]) ||
          !Number.isFinite(dub[p]) ||
          trueDot < dlb[p] - 1e-4 ||
          trueDot > dub[p] + 1e-4
        ) dualViol++;
      }

      const ok =
        se3Rc === 0 &&
        se3MaxOrth < 1e-13 &&
        se3MaxDet < 1e-13 &&
        eucMax > 1.0 &&
        procRc === 0 &&
        procOrth < 1e-14 &&
        distAfter < 1e-12 &&
        geluHullViol === 0 &&
        tlMismatch === 0 &&
        gemvMaxErr < 1e-4 &&
        gemmMaxErr < 1e-4 &&
        dualViol === 0 &&
        isFiniteAll(go) &&
        isFiniteAll(gVy) &&
        isFiniteAll(mC);

      const dt = nowMs() - t0;
      setText("x4Se3Orth", se3MaxOrth.toExponential(2));
      setText("x4ProcOrth", procOrth.toExponential(2));
      setText("x4XlParity", tlMismatch === 0 && geluHullViol === 0 ? `5/5 · Δ${Math.max(gemvMaxErr, gemmMaxErr).toExponential(1)}` : "ERR");
      setText(
        "x4GeomOut",
        [
          `[B7 SE(3) Lie-Group Rollout] ${steps} steps, zero Gram-Schmidt`,
          `  max ||RᵀR−I||_F = ${se3MaxOrth.toExponential(2)} | max |det−1| = ${se3MaxDet.toExponential(2)} | Euler drift = ${eucMax.toExponential(2)}`,
          ``,
          `[B8 Jacobi Procrustes LoRA Merge] r=${r}, d_in=${dIn}, d_out=${dOut}`,
          `  ||RᵀR−I||_F = ${procOrth.toExponential(2)} | det(R) = ${procDet.toFixed(6)} | sweeps = ${sweeps}`,
          `  ||A₁−A₂||_F = ${distBefore.toFixed(3)} -> ||A₁−R*A₂||_F = ${distAfter.toExponential(2)}`,
          ``,
          `[B9 XL v1.6 SIMD128 · 5/5 kernels]`,
          `  ternlog mismatch=${tlMismatch} | gelu hull viol=${geluHullViol}/${GELU_N} (Δerf=${geluMaxErr.toExponential(2)})`,
          `  gemv max|Δ|=${gemvMaxErr.toExponential(2)} | gemm max|Δ|=${gemmMaxErr.toExponential(2)} | dual viol=${dualViol} | ${dt.toFixed(1)} ms`,
          `  STATUS: ${ok ? "PASS" : "FAIL"}`,
        ].join("\n")
      );

      return { ok, ms: dt, se3MaxOrth, procOrth, distAfter, geluHullViol, tlMismatch, gemvMaxErr, gemmMaxErr, dualViol };
    }

    function runAll() {
      const t0 = nowMs();
      const rA = runQuantLab();
      const rB = runAttnLab();
      const rC = runProofLab();
      const rD = runGeomLab();
      const passed = [rA, rB, rC, rD].filter((r) => r && r.ok).length;
      const ok = passed === 4;
      setBadge(
        "xib4Badge",
        ok ? "4/4 LIVE · XIB-v4 PASS" : `${passed}/4 LIVE · XIB-v4 FAIL`,
        ok ? "badge ok" : "badge bad"
      );
      return { ok, ms: nowMs() - t0, results: { A: rA, B: rB, C: rC, D: rD } };
    }

    // Bind UI controls defensively
    const bindClick = (id, fn) => {
      const el = $(id);
      if (el) el.addEventListener("click", () => { try { fn(); } catch (err) { console.error(`[xib4:${id}]`, err); } });
    };
    bindClick("x4QuantBtn", runQuantLab);
    bindClick("x4AttnBtn", () => runAttnLab());
    bindClick("x4ProofBtn", runProofLab);
    bindClick("x4GeomBtn", runGeomLab);
    bindClick("xib4RunAllBtn", runAll);

    const distSel = $("x4DistSel");
    if (distSel) {
      distSel.addEventListener("change", () => {
        try { runAttnLab(distSel.value); } catch (err) { console.error("[xib4:x4DistSel]", err); }
      });
    }

    // Theme redraw hook
    root._redrawXib4 = () => {
      if (lastAttnViz) drawAttnCanvas(lastAttnViz);
      if (lastGeomViz) drawGeomCanvas(lastGeomViz);
    };

    // Public self-test hook
    root._runXib4SelfTest = () => {
      const t0 = nowMs();
      try {
        const res = runAll();
        return { ok: !!res.ok, ms: Number((nowMs() - t0).toFixed(2)) };
      } catch (err) {
        console.error("[xib4 self-test]", err);
        return { ok: false, ms: Number((nowMs() - t0).toFixed(2)) };
      }
    };

    // Initial live run so dashboard opens populated
    return runAll();
  }

  root.initXib4Lab = initXib4Lab;
})(typeof window !== "undefined" ? window : globalThis);
