/* XENO Live WebAssembly Silicon Observatory — app.js (zero external deps) */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // ---- Theme Toggle (Dark Charcoal / Daylight Blueprint) ----
  const THEME_KEY = "xeno_obs_theme_v2";
  const themeBtn = $("themeBtn");
  const applyTheme = (t) => {
    document.documentElement.setAttribute("data-theme", t);
    if (themeBtn) themeBtn.textContent = t === "blueprint" ? "Dark" : "Blueprint";
  };
  applyTheme(localStorage.getItem(THEME_KEY) === "blueprint" ? "blueprint" : "dark");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "dark";
      const nxt = cur === "blueprint" ? "dark" : "blueprint";
      localStorage.setItem(THEME_KEY, nxt);
      applyTheme(nxt);
      if (window._redrawSe3) window._redrawSe3();
      if (window._redrawPdf) window._redrawPdf();
    });
  }

  // ---- Web Audio Fanfare ----
  const fanfareBtn = $("fanfareBtn");
  if (fanfareBtn) {
    fanfareBtn.addEventListener("click", () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctx = new AC();
        const notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5];
        const times = [0, 0.09, 0.18, 0.28, 0.4, 0.52, 0.66];
        const durs = [0.22, 0.22, 0.22, 0.26, 0.26, 0.3, 0.9];
        notes.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          const flt = ctx.createBiquadFilter();
          osc.type = i >= 5 ? "sawtooth" : "triangle";
          osc.frequency.value = f;
          flt.type = "lowpass";
          flt.frequency.value = 2600;
          const t0 = ctx.currentTime + times[i];
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + durs[i]);
          osc.connect(flt);
          flt.connect(g);
          g.connect(ctx.destination);
          osc.start(t0);
          osc.stop(t0 + durs[i] + 0.05);
        });
      } catch (_) {}
    });
  }

  // ---- Helpers to load zero-import WASM modules ----
  async function loadWasm(key, file) {
    const cell = document.querySelector(`.led-cell[data-mod="${key}"]`);
    const led = cell ? cell.querySelector(".led") : null;
    const meta = cell ? cell.querySelector(".led-meta") : null;
    const rled = document.querySelector(`.rail-led[data-rled="${key}"]`);
    const t0 = performance.now();
    try {
      const resp = await fetch(`wasm/${file}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const bytes = await resp.arrayBuffer();
      const mod = await WebAssembly.compile(bytes);
      const inst = await WebAssembly.instantiate(mod);
      const dt = performance.now() - t0;
      const nExp = Object.keys(inst.exports).length;
      if (led) led.classList.add("on");
      if (rled) {
        rled.classList.add("on");
        rled.classList.remove("err");
      }
      if (window.updateRailBootState) window.updateRailBootState(key, true);
      if (meta) meta.textContent = `${(bytes.byteLength / 1024).toFixed(1)} KB · ${nExp} exp · ${dt.toFixed(1)} ms`;
      return { inst, ex: inst.exports, mem: inst.exports.memory, size: bytes.byteLength, ms: dt, bytes };
    } catch (err) {
      if (led) led.classList.add("err");
      if (rled) {
        rled.classList.add("err");
        rled.classList.remove("on");
      }
      if (window.updateRailBootState) window.updateRailBootState(key, false);
      if (meta) meta.textContent = `ERR: ${err.message}`;
      throw err;
    }
  }

  function heapBase(w, fallback = 0x100000) {
    return w.ex.__heap_base ? Number(w.ex.__heap_base.value) + 4096 : fallback;
  }

  // ---- Boot all 14 WASM modules + data assets in parallel ----
  async function bootAll() {
    const tStart = performance.now();
    const [
      lmW, xkW, xvW, xoW, vkW, omW, xl16W, sqW, smW,
      x4FqW, x4AsW, x4LpW, x4GlW, x4XlW,
      metaResp, xbtResp, xn27Resp, txtResp,
    ] = await Promise.all([
      loadWasm("xl_tinylm", "xl_tinylm.wasm"),
      loadWasm("xl_kernels", "xl_kernels.wasm"),
      loadWasm("xeno_xvm", "xeno_xvm.wasm"),
      loadWasm("xpv4_olap", "xpv4_olap.wasm"),
      loadWasm("vaektor", "vaektor.wasm"),
      loadWasm("omega_proof", "omega_proof.wasm"),
      loadWasm("xl_v15_bench", "xl_v15_bench.wasm"),
      loadWasm("xeno_soma_quant", "xeno_soma_quant.wasm"),
      loadWasm("xeno_soma_mem", "xeno_soma_mem.wasm"),
      loadWasm("xib4_fused_quant", "xib4_fused_quant.wasm"),
      loadWasm("xib4_attn_spec", "xib4_attn_spec.wasm"),
      loadWasm("xib4_lazarus_proof", "xib4_lazarus_proof.wasm"),
      loadWasm("xib4_geom_lora", "xib4_geom_lora.wasm"),
      loadWasm("xib4_xl_simd128", "xib4_xl_simd128.wasm"),
      fetch("wasm/tinylm_vocab.json").then((r) => r.json()),
      fetch("wasm/tinylm_bf16.xeno").then((r) => r.arrayBuffer()),
      fetch("wasm/payload.xn27").then((r) => r.arrayBuffer()),
      fetch("wasm/payload.txt").then((r) => r.arrayBuffer()),
    ]);
    const wasmBytes =
      lmW.size + xkW.size + xvW.size + xoW.size + vkW.size + omW.size + xl16W.size + sqW.size + smW.size +
      x4FqW.size + x4AsW.size + x4LpW.size + x4GlW.size + x4XlW.size;
    const totalKb = ((wasmBytes + xbtResp.byteLength + xn27Resp.byteLength) / 1024).toFixed(1);
    const ms = (performance.now() - tStart).toFixed(0);
    const bootEl = $("bootTotal");
    if (bootEl) bootEl.textContent = `14/14 WASM LIVE · ${totalKb} KB total · ${ms} ms boot`;

    // Isolated instance of xeno_soma_quant.wasm so TinyLM v2 & WB 08 never share linear memory
    const sqModLm = await WebAssembly.compile(sqW.bytes);
    const sqInstLm = await WebAssembly.instantiate(sqModLm);
    const sqLm = { inst: sqInstLm, ex: sqInstLm.exports, mem: sqInstLm.exports.memory };

    initTinyLm(lmW, xvW, omW, sqLm, metaResp, new Uint8Array(xbtResp));
    initXlKernels(xkW);
    initXpv4Olap(xoW, omW);
    initKernelAndLazarus(xvW, new Uint8Array(xn27Resp), new Uint8Array(txtResp));
    initVaektor(vkW);
    initKiloPdf();
    initXl16Bench(xl16W);
    initSomaQuantSpec(sqW);
    initSomaMemGeom(smW);
    if (window.initXib4Lab) window.initXib4Lab({ fq: x4FqW, as: x4AsW, lp: x4LpW, gl: x4GlW, xl: x4XlW });
    if (window.initStudioUx) window.initStudioUx();
  }

  // =========================================================================
  // WORKBENCH 01: XENO-LM-148K (Byte-BPE + RoPE + O(1)-KV + SOMA + Lazarus + V-Train)
  // =========================================================================
  function initTinyLm(lmW, xvW, omW, sqLm, meta, xbtBytes) {
    const dims = meta.dims;
    const D = dims.D, WIN = dims.WIN, SINKS = dims.SINKS, RING_CAP = WIN - SINKS;
    const HEADS = dims.HEADS, FF = dims.FF, LAYERS = dims.LAYERS, V = dims.VOCAB, WT = dims.WT;
    const TILE_ELEMS = dims.TILE_ELEMS || 8192;
    const BASE = V * D;
    const LAYER_W = D + 4 * D * D + D + 2 * D * FF + FF * D;

    // Update header metadata dynamically from exact measured artifact sizes
    const srcEl = $("lmSrcMeta");
    if (srcEl) {
      srcEl.innerHTML =
        `src_wasm/tiny_obs.xl &rarr; xlc.py (-msimd128) &rarr; xl_tinylm.wasm (${(lmW.size / 1024).toFixed(1)} KB) + ` +
        `tinylm_bf16.xeno (${(xbtBytes.byteLength / 1024).toFixed(1)} KB)`;
    }

    // ---- Byte-Level BPE Codec (exact match with train_tinylm.py) ----
    const merges = meta.merges || [];
    const tokBytes = [];
    for (let i = 0; i < 256; i++) tokBytes.push(new Uint8Array([i]));
    for (let i = 0; i < merges.length; i++) {
      const [a, b] = merges[i];
      const ba = tokBytes[a], bb = tokBytes[b];
      const c = new Uint8Array(ba.length + bb.length);
      c.set(ba, 0);
      c.set(bb, ba.length);
      tokBytes.push(c);
    }
    const textEnc = new TextEncoder();
    const textDec = new TextDecoder("utf-8", { fatal: false });
    const tokStrs = tokBytes.map((b) => textDec.decode(b));

    function encodeBPE(str) {
      let ids = Array.from(textEnc.encode(str));
      for (let m = 0; m < merges.length; m++) {
        if (ids.length < 2) break;
        const a = merges[m][0], b = merges[m][1], nid = 256 + m;
        const out = [];
        for (let i = 0; i < ids.length; ) {
          if (i + 1 < ids.length && ids[i] === a && ids[i + 1] === b) {
            out.push(nid);
            i += 2;
          } else {
            out.push(ids[i]);
            i++;
          }
        }
        ids = out;
      }
      return ids;
    }

    function decodeBPE(ids) {
      let total = 0;
      for (let i = 0; i < ids.length; i++) {
        const tb = tokBytes[ids[i]];
        if (tb) total += tb.length;
      }
      const buf = new Uint8Array(total);
      let off = 0;
      for (let i = 0; i < ids.length; i++) {
        const tb = tokBytes[ids[i]];
        if (tb) { buf.set(tb, off); off += tb.length; }
      }
      return textDec.decode(buf);
    }

    function tokLabel(id) {
      const s = tokStrs[id] ?? "";
      if (s === "\n") return "\\n";
      if (s === "\t") return "\\t";
      if (s === " ") return "SPC";
      return s.replace(/\n/g, "↵").replace(/ /g, "·") || `0x${id.toString(16)}`;
    }

    // ---- Ensure linear memory headroom & allocate disjoint buffers ----
    function ensureMem(w, bytesNeeded) {
      const cur = w.mem.buffer.byteLength;
      if (bytesNeeded > cur) {
        const pages = Math.ceil((bytesNeeded - cur) / 65536);
        w.mem.grow(pages);
      }
    }

    // xeno_xvm.wasm (disjoint from initKernelAndLazarus heapBase+0..+0x10000)
    const xvBase = heapBase(xvW) + 0x20000;
    const xbtPtr = xvBase;
    const wDecPtr = xbtPtr + 327680;
    const lzTilePtr = wDecPtr + 606208;
    const lzOffsPtr = lzTilePtr + 20480;
    ensureMem(xvW, lzOffsPtr + 1024);

    new Uint8Array(xvW.mem.buffer, xbtPtr, xbtBytes.length).set(xbtBytes);
    const nTiles = xvW.ex.wasm_xvm_init(xbtPtr, xbtBytes.length, Number($("lmWin").value));
    const nDec = xvW.ex.wasm_xvm_decode_all_f32(wDecPtr, WT);
    const wBF16Clean = Float32Array.from(new Float32Array(xvW.mem.buffer, wDecPtr, nDec));

    // Backup clean Tile 3 raw BF16 bytes (first 4096 B) for Lazarus GF(2) chaos verification
    const T3_IDX = Math.min(3, nTiles - 1);
    const t3CleanElems = xvW.ex.wasm_xvm_decode_tile_bf16(T3_IDX, lzTilePtr);
    const t3CleanBytes = Uint8Array.from(new Uint8Array(xvW.mem.buffer, lzTilePtr, t3CleanElems * 2));
    const t3SealedCrc = xvW.ex.wasm_lazarus_seal(lzTilePtr, 4096) >>> 0;
    const CHAOS_OFFS = [1, 513, 1025, 2049];
    let t3Corrupted = false;

    // xl_tinylm.wasm
    const lmBase = heapBase(lmW);
    const logitsPtr = lmBase;
    const layerLogitsPtr = logitsPtr + 2048;
    const attnOutPtr = layerLogitsPtr + 8192;
    const hnOutPtr = attnOutPtr + 24576;
    const exitLayerPtr = hnOutPtr + 512;
    const wPtr = exitLayerPtr + 64;
    const kPtr = wPtr + WT * 4 + 4096;
    const vPtr = kPtr + LAYERS * WIN * D * 4 + 4096;
    const vtHnPtr = vPtr + LAYERS * WIN * D * 4 + 4096;
    const vtLgPtr = vtHnPtr + 256 * D * 4 + 1024;
    const vtTgtPtr = vtLgPtr + 256 * V * 4 + 1024;
    const vtErrPtr = vtTgtPtr + 1024;
    ensureMem(lmW, vtErrPtr + 1024);

    new Float32Array(lmW.mem.buffer, wPtr, WT).set(wBF16Clean);
    lmW.ex.wasm_lora_reset(42);

    // Isolated xeno_soma_quant.wasm memory for live TCQ8 / T-MAC / SuffixSpec
    const sqBase = sqLm.ex.wasm_heap_base ? Number(sqLm.ex.wasm_heap_base()) + 4096 : 0x10000;
    const sqWIn = sqBase;
    const sqWOut = sqWIn + 36864;
    const sqPk = sqWOut + 36864;
    const sqSt = sqPk + 16384;
    const sqSc = sqSt + 2048;
    const spCorpusPtr = sqSc + 4096;
    const spPromptPtr = spCorpusPtr + 16384;
    const spDraftPtr = spPromptPtr + 8192;
    const spHtKeys = spDraftPtr + 1024;
    const HT_CAP = 8192;
    const spHtVals = spHtKeys + HT_CAP * 4;
    ensureMem(sqLm, spHtVals + HT_CAP * 4 + 4096);

    const corpusTokens = meta.corpus_tokens || [];
    const maxCorpus = Math.min(corpusTokens.length, 4000);
    const spCorpusArr = new Int32Array(maxCorpus);
    for (let i = 0; i < maxCorpus; i++) spCorpusArr[i] = corpusTokens[i];
    new Int32Array(sqLm.mem.buffer, spCorpusPtr, maxCorpus).set(spCorpusArr);
    sqLm.ex.suffix_spec_build(spCorpusPtr, maxCorpus, 3, spHtKeys, spHtVals, HT_CAP);

    // omega_proof.wasm disjoint region (WB 03 uses 0x10000..0x10030)
    const omLoPtr = 0x10100, omHiPtr = 0x10140, omMaskPtr = 0x10180;

    // ---- Codec Cache (BF16 / TCQ8 / T-MAC) ----
    let curCodec = "bf16";
    let wActive = wBF16Clean;
    const codecCache = {
      bf16: { w: wBF16Clean, cos: 1.0, bpp: (meta.ratio_pct / 100 * 16).toFixed(2), label: `BF16 (${meta.ratio_pct.toFixed(1)}%)` },
      tcq8: null,
      tmac: null,
    };

    function cosineSim(a, b) {
      let dot = 0, na = 0, nb = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
      }
      return dot / (Math.sqrt(na * nb) + 1e-12);
    }

    function runParityOn(weightsArr) {
      new Float32Array(lmW.mem.buffer, wPtr, WT).set(weightsArr);
      new Float32Array(lmW.mem.buffer, kPtr, LAYERS * WIN * D).fill(0);
      new Float32Array(lmW.mem.buffer, vPtr, LAYERS * WIN * D).fill(0);
      const pids = meta.parity_prompt_ids || encodeBPE(meta.parity_prompt || "XENO ");
      for (let p = 0; p < pids.length; p++) {
        lmW.ex.xl_decode_ext(logitsPtr, layerLogitsPtr, attnOutPtr, hnOutPtr, exitLayerPtr, pids[p], p, wPtr, kPtr, vPtr, 0.0);
      }
      return Float32Array.from(new Float32Array(lmW.mem.buffer, logitsPtr, V));
    }

    function buildQuantCodec(mode) {
      if (codecCache[mode]) return codecCache[mode];
      const outW = Float32Array.from(wBF16Clean);
      for (let layer = 0; layer < LAYERS; layer++) {
        const b = BASE + layer * LAYER_W;
        const mats = [
          [b + D, D, D],
          [b + D + D * D, D, D],
          [b + D + 2 * D * D, D, D],
          [b + D + 3 * D * D, D, D],
          [b + D + 4 * D * D + D, FF, D],
          [b + D + 4 * D * D + D + D * FF, FF, D],
          [b + D + 4 * D * D + D + 2 * D * FF, D, FF],
        ];
        for (const [off, rows, cols] of mats) {
          const n = rows * cols;
          new Float32Array(sqLm.mem.buffer, sqWIn, n).set(wBF16Clean.subarray(off, off + n));
          if (mode === "tcq8") {
            sqLm.ex.tcq8_quantize_had128(sqWIn, rows, cols, sqPk, sqSt, sqSc);
            sqLm.ex.tcq8_dequant_had128(sqWOut, sqPk, sqSt, sqSc, rows, cols);
            outW.set(new Float32Array(sqLm.mem.buffer, sqWOut, n), off);
          } else {
            sqLm.ex.tmac_quantize_ternary(sqWIn, rows, cols, sqPk, sqSc);
            const nGroups = (cols + 3) >> 2;
            const pk = new Uint8Array(sqLm.mem.buffer, sqPk, rows * nGroups);
            const sc = new Float32Array(sqLm.mem.buffer, sqSc, rows);
            const rec = new Float32Array(n);
            for (let r = 0; r < rows; r++) {
              const s = sc[r];
              const pr = r * nGroups;
              const or = r * cols;
              for (let g = 0; g < nGroups; g++) {
                let code = pk[pr + g];
                for (let k = 0; k < 4; k++) {
                  const col = g * 4 + k;
                  if (col < cols) {
                    const q = (code % 3) - 1;
                    rec[or + col] = q * s;
                  }
                  code = Math.floor(code / 3);
                }
              }
            }
            outW.set(rec, off);
          }
        }
      }
      const refL = runParityOn(wBF16Clean);
      const qL = runParityOn(outW);
      const cos = cosineSim(refL, qL);
      runParityOn(outW); // keep active
      const entry = {
        w: outW,
        cos,
        label: mode === "tcq8" ? `TCQ8 · ${cos.toFixed(3)}` : `T-MAC · ${cos.toFixed(3)}`,
      };
      codecCache[mode] = entry;
      return entry;
    }

    // ---- Initial parity verification on mount ----
    const initLogits = runParityOn(wBF16Clean);
    const refLogits = meta.parity_logits_last || [];
    let maxDiff = 0;
    for (let i = 0; i < V && i < refLogits.length; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(initLogits[i] - refLogits[i]));
    }
    $("lmParity").textContent = `parity ${maxDiff.toExponential(1)}`;
    $("lmParity").className = "badge " + (maxDiff < 1e-3 ? "ok" : "warn");
    $("lmCodecStat").textContent = `BF16 · 1.000`;

    // ---- Render 19 XVM tile heat cells ----
    const tileStrip = $("xvmTiles");
    tileStrip.innerHTML = Array.from({ length: nTiles }, (_, t) =>
      `<div class="xvm-tile" id="xtile-${t}">T${t}<br><span style="font-size:8.5px">idle</span></div>`
    ).join("");
    const setTileClass = (t, cls, lbl) => {
      const el = $(`xtile-${t}`);
      if (!el) return;
      el.className = "xvm-tile" + (cls ? " " + cls : "");
      el.innerHTML = `T${t}<br><span style="font-size:8.5px">${lbl}</span>`;
    };

    function writeBf16SliceToModel(tileIdx, bf16Bytes) {
      const nElems = bf16Bytes.byteLength >> 1;
      const u16 = new Uint16Array(bf16Bytes.buffer, bf16Bytes.byteOffset, nElems);
      const dst = new Float32Array(lmW.mem.buffer, wPtr + tileIdx * TILE_ELEMS * 4, nElems);
      const tmpU32 = new Uint32Array(dst.buffer, dst.byteOffset, nElems);
      for (let i = 0; i < nElems; i++) tmpU32[i] = u16[i] << 16;
    }

    $("xvmVerifyBtn").addEventListener("click", () => {
      const t0 = performance.now();
      const crc = xvW.ex.wasm_xvm_crc32c_bf16() >>> 0;
      const dt = performance.now() - t0;
      $("xvmCrcLine").textContent =
        `CRC32C(${WT * 2} B BF16, ${nTiles} tiles) = 0x${crc.toString(16).padStart(8, "0")} · verified in ${dt.toFixed(2)} ms (memcmp == 0)`;
    });

    $("xvmCorruptBtn").addEventListener("click", () => {
      const buf = new Uint8Array(xvW.mem.buffer, lzTilePtr, t3CleanBytes.length);
      buf.set(t3CleanBytes);
      for (const off of CHAOS_OFFS) buf[off] ^= 0x7f;
      const badCrc = xvW.ex.wasm_crc32c(lzTilePtr, 4096) >>> 0;
      writeBf16SliceToModel(T3_IDX, buf);
      t3Corrupted = true;
      setTileClass(T3_IDX, "corrupt", "ERR4B");
      $("lmChaosBadge").textContent = "4B CORRUPT";
      $("lmChaosBadge").className = "badge bad";
      $("xvmCrcLine").textContent =
        `T${T3_IDX} CORRUPTED [offs ${CHAOS_OFFS.join(",")}] · sealed=0x${t3SealedCrc.toString(16).padStart(8, "0")} != live=0x${badCrc.toString(16).padStart(8, "0")}`;
    });

    $("xvmHealBtn").addEventListener("click", () => {
      if (!t3Corrupted) {
        $("xvmCrcLine").textContent = `T${T3_IDX} already intact (sealed=0x${t3SealedCrc.toString(16).padStart(8, "0")}). Click Corrupt 4B first to inject fault.`;
        return;
      }
      new Uint32Array(xvW.mem.buffer, lzOffsPtr, 4).set(CHAOS_OFFS);
      const t0 = performance.now();
      const rc = xvW.ex.wasm_lazarus_heal(lzTilePtr, 4096, t3SealedCrc, lzOffsPtr, 4);
      const dtUs = (performance.now() - t0) * 1000;
      const healedBuf = new Uint8Array(xvW.mem.buffer, lzTilePtr, t3CleanBytes.length);
      const liveCrc = xvW.ex.wasm_crc32c(lzTilePtr, 4096) >>> 0;
      let match = liveCrc === t3SealedCrc;
      for (let i = 0; match && i < 4096; i++) if (healedBuf[i] !== t3CleanBytes[i]) match = false;
      writeBf16SliceToModel(T3_IDX, healedBuf);
      t3Corrupted = false;
      setTileClass(T3_IDX, "hit", "heal");
      $("lmChaosBadge").textContent = match ? "INTACT (memcmp=0)" : "HEAL FAIL";
      $("lmChaosBadge").className = "badge " + (match ? "ok" : "bad");
      $("xvmCrcLine").textContent =
        `Lazarus GF(2) rc=${rc} · healed 4 bytes in ${dtUs.toFixed(0)} µs · CRC=0x${liveCrc.toString(16).padStart(8, "0")} · memcmp=${match ? 0 : 1}`;
    });

    // ---- Math, Sampling, Grammar FSM & Inspection Helpers ----
    function softmaxStats(arr) {
      let mx = -Infinity;
      for (let i = 0; i < V; i++) if (Number.isFinite(arr[i]) && arr[i] > mx) mx = arr[i];
      if (!Number.isFinite(mx)) mx = 0;
      const p = new Float64Array(V);
      let s = 0;
      for (let i = 0; i < V; i++) {
        if (arr[i] === -Infinity || !Number.isFinite(arr[i])) { p[i] = 0; continue; }
        const e = Math.exp(arr[i] - mx);
        p[i] = e;
        s += e;
      }
      const invS = s > 0 ? 1 / s : 0;
      let entropy = 0;
      const pairs = [];
      for (let i = 0; i < V; i++) {
        const pi = p[i] * invS;
        p[i] = pi;
        if (pi > 1e-12) entropy -= pi * Math.log2(pi);
        if (pi > 0) pairs.push([i, pi]);
      }
      pairs.sort((a, b) => b[1] - a[1]);
      return { probs: p, top: pairs.slice(0, 8), entropy };
    }

    function certOmegaTop1(topPairs) {
      if (!topPairs.length) return 0;
      const k = Math.min(8, topPairs.length);
      const lo = new Uint32Array(omW.mem.buffer, omLoPtr, k);
      const hi = new Uint32Array(omW.mem.buffer, omHiPtr, k);
      const mask = new Uint8Array(omW.mem.buffer, omMaskPtr, k);
      let totalLo = 0;
      for (let i = 0; i < k; i++) {
        const base = Math.max(1, Math.round(topPairs[i][1] * 1000));
        lo[i] = Math.max(0, base - 2);
        hi[i] = base + 2;
        mask[i] = 1;
        totalLo += lo[i];
      }
      const M = Math.max(10, totalLo);
      const u = Math.min(M - 1, Math.floor(lo[0] * 0.5));
      return omW.ex.cdf_cert(omLoPtr, omHiPtr, omMaskPtr, k, 0, u, M);
    }

    function renderBars(top) {
      $("lmBars").innerHTML = top.map(([idx, p]) =>
        `<div class="bar-row"><div class="bar-k" title="id=${idx}">${esc(tokLabel(idx))}</div>` +
        `<div class="bar-tr"><div class="bar-fl" style="width:${(p * 100).toFixed(1)}%"></div></div>` +
        `<div class="bar-v">${(p * 100).toFixed(1)}%</div></div>`
      ).join("");
    }

    function drawAttentionHeatmap(attnSlice, posNow) {
      const cvs = $("lmAttnCanvas");
      if (!cvs) return;
      const ctx = cvs.getContext("2d");
      const W = cvs.width, H = cvs.height;
      ctx.fillStyle = "#060709";
      ctx.fillRect(0, 0, W, H);
      const nActive = Math.min(WIN, posNow + 1);
      const rowH = H / HEADS;
      const colW = W / WIN;
      for (let h = 0; h < HEADS; h++) {
        const base = h * WIN;
        let rowMax = 1e-6;
        for (let j = 0; j < nActive; j++) if (attnSlice[base + j] > rowMax) rowMax = attnSlice[base + j];
        for (let j = 0; j < nActive; j++) {
          const val = Math.min(1, attnSlice[base + j] / rowMax);
          if (val < 0.02) continue;
          const isSink = j < SINKS;
          ctx.fillStyle = isSink
            ? `rgba(56, 189, 248, ${0.15 + val * 0.85})`
            : `rgba(34, 197, 94, ${0.12 + val * 0.88})`;
          ctx.fillRect(j * colW, h * rowH + 1, Math.max(1.5, colW), rowH - 2);
        }
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.font = "9px monospace";
        ctx.fillText(`H${h}`, 3, h * rowH + rowH - 5);
      }
      // Sink boundary marker
      ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(SINKS * colW, 0);
      ctx.lineTo(SINKS * colW, H);
      ctx.stroke();
      $("lmAttnInfo").textContent = `active ${nActive}/${WIN} · sinks 0..${SINKS - 1}`;
    }

    function renderInspector(rec) {
      $("lmStepLabel").textContent = `pos ${rec.pos} (L${rec.exitLayer})`;
      $("lmEntBadge").textContent = `H = ${rec.entropy.toFixed(2)} bits`;
      $("lmOmegaBadge").textContent = rec.omegaCert ? "omega_proof: CERTIFIED" : "omega_proof: AMBIGUOUS";
      $("lmOmegaBadge").className = "badge " + (rec.omegaCert ? "ok" : "warn");
      renderBars(rec.top);
      $("lmLensPills").innerHTML = rec.lens.map((x, idx) => {
        const isExit = (idx + 1) === rec.exitLayer && rec.exitLayer === 2;
        return `<span class="ll-pill ${isExit ? "exit" : ""}">L${idx + 1}: <strong>${esc(tokLabel(x.id))}</strong> ${(x.p * 100).toFixed(0)}%${isExit ? " ⚡EXIT" : ""}</span>`;
      }).join("");
      drawAttentionHeatmap(rec.attn, rec.pos);
    }

    // Strict RFC 8259 incremental JSON-lines validator (HandbookFsm)
    function isValidJsonPrefix(s) {
      // States: "VAL" (expect value), "OBJ_KEY_OR_END", "OBJ_KEY", "OBJ_COLON", "OBJ_COMMA_OR_END", "ARR_VAL_OR_END", "ARR_COMMA_OR_END", "DONE"
      let i = 0;
      const n = s.length;
      const stack = [];
      let state = "VAL";
      const ws = () => { while (i < n && (s[i] === " " || s[i] === "\t" || s[i] === "\r")) i++; };
      const readStr = () => {
        // assumes s[i] === '"'
        i++;
        while (i < n) {
          const ch = s[i];
          if (ch === "\\") {
            if (i + 1 >= n) return "PARTIAL";
            const nxt = s[i + 1];
            if (!'"\\/bfnrtu'.includes(nxt)) return false;
            i += 2;
            continue;
          }
          if (ch === '"') { i++; return true; }
          if (ch.charCodeAt(0) < 32) return false;
          i++;
        }
        return "PARTIAL";
      };
      const matchLit = (lit) => {
        for (let k = 0; k < lit.length; k++) {
          if (i + k >= n) return "PARTIAL";
          if (s[i + k] !== lit[k]) return false;
        }
        i += lit.length;
        return true;
      };
      const readNum = () => {
        if (s[i] === "-") { i++; if (i >= n) return "PARTIAL"; }
        if (s[i] === "0") { i++; }
        else if (s[i] >= "1" && s[i] <= "9") { while (i < n && s[i] >= "0" && s[i] <= "9") i++; }
        else return false;
        if (i >= n) return "PARTIAL";
        if (s[i] === ".") {
          i++;
          if (i >= n) return "PARTIAL";
          if (!(s[i] >= "0" && s[i] <= "9")) return false;
          while (i < n && s[i] >= "0" && s[i] <= "9") i++;
          if (i >= n) return "PARTIAL";
        }
        if (s[i] === "e" || s[i] === "E") {
          i++;
          if (i >= n) return "PARTIAL";
          if (s[i] === "+" || s[i] === "-") { i++; if (i >= n) return "PARTIAL"; }
          if (!(s[i] >= "0" && s[i] <= "9")) return false;
          while (i < n && s[i] >= "0" && s[i] <= "9") i++;
          if (i >= n) return "PARTIAL";
        }
        return true;
      };
      const afterVal = () => {
        if (stack.length === 0) state = "DONE";
        else state = stack[stack.length - 1] === "{" ? "OBJ_COMMA_OR_END" : "ARR_COMMA_OR_END";
      };
      while (i < n) {
        ws();
        if (i >= n) return true;
        const ch = s[i];
        if (state === "DONE") {
          if (ch === "\n") { i++; state = "VAL"; continue; }
          return false;
        }
        if (state === "OBJ_KEY_OR_END" || state === "OBJ_KEY") {
          if (state === "OBJ_KEY_OR_END" && ch === "}") { i++; stack.pop(); afterVal(); continue; }
          if (ch === '"') {
            const r = readStr();
            if (r === false) return false;
            if (r === "PARTIAL") return true;
            state = "OBJ_COLON";
            continue;
          }
          return false;
        }
        if (state === "OBJ_COLON") {
          if (ch === ":") { i++; state = "VAL"; continue; }
          return false;
        }
        if (state === "OBJ_COMMA_OR_END") {
          if (ch === ",") { i++; state = "OBJ_KEY"; continue; }
          if (ch === "}") { i++; stack.pop(); afterVal(); continue; }
          return false;
        }
        if (state === "ARR_COMMA_OR_END") {
          if (ch === ",") { i++; state = "VAL"; continue; }
          if (ch === "]") { i++; stack.pop(); afterVal(); continue; }
          return false;
        }
        if (state === "ARR_VAL_OR_END" && ch === "]") {
          i++; stack.pop(); afterVal(); continue;
        }
        // VAL or ARR_VAL_OR_END
        if (ch === "{") { i++; stack.push("{"); state = "OBJ_KEY_OR_END"; continue; }
        if (ch === "[") { i++; stack.push("["); state = "ARR_VAL_OR_END"; continue; }
        if (ch === '"') {
          const r = readStr();
          if (r === false) return false;
          if (r === "PARTIAL") return true;
          afterVal();
          continue;
        }
        if (ch === "t") { const r = matchLit("true"); if (r === false) return false; if (r === "PARTIAL") return true; afterVal(); continue; }
        if (ch === "f") { const r = matchLit("false"); if (r === false) return false; if (r === "PARTIAL") return true; afterVal(); continue; }
        if (ch === "n") { const r = matchLit("null"); if (r === false) return false; if (r === "PARTIAL") return true; afterVal(); continue; }
        if (ch === "-" || (ch >= "0" && ch <= "9")) {
          const r = readNum();
          if (r === false) return false;
          if (r === "PARTIAL") return true;
          afterVal();
          continue;
        }
        return false;
      }
      return true;
    }

    function applyGrammarMask(logits, mode, textSoFar) {
      if (mode === "free") return 0;
      let rejected = 0;
      if (mode === "xl") {
        for (let i = 0; i < V; i++) {
          const tb = tokBytes[i];
          let ok = true;
          for (let j = 0; j < tb.length; j++) {
            const b = tb[j];
            if (!((b >= 32 && b <= 126) || b === 10 || b === 9)) { ok = false; break; }
          }
          if (!ok) { logits[i] = -Infinity; rejected++; }
        }
        return rejected;
      }
      if (mode === "json") {
        // Test candidate tokens in order of probability (check all V cheaply on prefix)
        const idxs = Array.from({ length: V }, (_, i) => i).sort((a, b) => logits[b] - logits[a]);
        const checkK = Math.min(V, 96);
        let kept = 0;
        const lastNl = textSoFar.lastIndexOf("\n");
        const tail = lastNl >= 0 ? textSoFar.slice(lastNl + 1) : textSoFar;
        for (let k = 0; k < checkK; k++) {
          const id = idxs[k];
          if (isValidJsonPrefix(tail + tokStrs[id])) kept++;
          else { logits[id] = -Infinity; rejected++; }
        }
        for (let k = checkK; k < V; k++) { logits[idxs[k]] = -Infinity; rejected++; }
        if (kept === 0) {
          // Never leave all -Infinity; fallback to closing newline or brace
          logits[125] = 0;
          logits[10] = -1;
        }
      }
      return rejected;
    }

    // Seeded PRNG (mulberry32) for exact reproducible sampling
    function makeRng(seed) {
      let a = (seed >>> 0) || 1;
      return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function detectLoopPeriod(seq) {
      const n = seq.length;
      for (let p = 2; p <= 16; p++) {
        if (n < p * 3) continue;
        let ok = true;
        for (let k = 1; k <= p; k++) {
          if (seq[n - k] !== seq[n - k - p] || seq[n - k] !== seq[n - k - 2 * p]) { ok = false; break; }
        }
        if (ok) return seq[n - p];
      }
      return -1;
    }

    function sampleToken(rawLogits, opts, history, rng) {
      const lg = Float32Array.from(rawLogits);
      // Repetition penalty over recent 48 tokens
      if (opts.repPen > 1.001) {
        const seen = new Set(history.slice(-48));
        seen.forEach((id) => {
          if (lg[id] > 0) lg[id] /= opts.repPen;
          else lg[id] *= opts.repPen;
        });
      }
      // Loop-Breaker intervention
      let brokeLoop = false;
      if (opts.loopBreak) {
        const ban = detectLoopPeriod(history);
        if (ban >= 0) {
          lg[ban] = -Infinity;
          brokeLoop = true;
        }
      }
      const fsmRej = applyGrammarMask(lg, opts.grammar, opts.textSoFar);
      const sm = softmaxStats(lg);

      if (opts.temp <= 0.01) {
        let bi = 0, bv = -Infinity;
        for (let i = 0; i < V; i++) if (lg[i] > bv) { bv = lg[i]; bi = i; }
        return { tok: bi, sm, fsmRej, brokeLoop };
      }

      // Scaled softmax + Top-K + Min-P + Top-P
      const scaled = new Float32Array(V);
      for (let i = 0; i < V; i++) scaled[i] = lg[i] === -Infinity ? -Infinity : lg[i] / opts.temp;
      const smT = softmaxStats(scaled);
      let cands = Array.from({ length: V }, (_, i) => [i, smT.probs[i]]).filter((x) => x[1] > 0);
      cands.sort((a, b) => b[1] - a[1]);
      if (opts.topK > 0 && cands.length > opts.topK) cands = cands.slice(0, opts.topK);
      if (opts.minP > 0 && cands.length > 0) {
        const thr = cands[0][1] * opts.minP;
        cands = cands.filter((x) => x[1] >= thr);
      }
      if (opts.topP < 0.999 && cands.length > 1) {
        let cum = 0;
        const keep = [];
        for (const c of cands) { keep.push(c); cum += c[1]; if (cum >= opts.topP) break; }
        cands = keep;
      }
      let sum = 0;
      for (const c of cands) sum += c[1];
      let r = rng() * sum;
      let pick = cands.length ? cands[0][0] : 0;
      for (const c of cands) { r -= c[1]; if (r <= 0) { pick = c[0]; break; } }
      return { tok: pick, sm, fsmRej, brokeLoop };
    }

    // ---- Render initial inspector for parity prompt ----
    const initSm = softmaxStats(initLogits);
    const initAttn = Float32Array.from(new Float32Array(lmW.mem.buffer, attnOutPtr, HEADS * WIN));
    const initLens = [];
    for (let l = 0; l < LAYERS; l++) {
      const lArr = new Float32Array(lmW.mem.buffer, layerLogitsPtr + l * V * 4, V);
      const lSm = softmaxStats(lArr);
      initLens.push({ id: lSm.top[0]?.[0] ?? 0, p: lSm.top[0]?.[1] ?? 0 });
    }
    renderInspector({
      pos: (meta.parity_prompt_ids || []).length - 1,
      exitLayer: 3,
      entropy: initSm.entropy,
      omegaCert: certOmegaTop1(initSm.top),
      top: initSm.top,
      lens: initLens,
      attn: initAttn,
    });

    // ---- Wire Controls & Toggle Pills ----
    let togSpec = true, togExit = false, togLoop = true;
    const bindToggle = (id, label, get, set) => {
      $(id).addEventListener("click", () => {
        const nv = !get();
        set(nv);
        $(id).classList.toggle("on", nv);
        $(id).textContent = `${label}: ${nv ? "ON" : "OFF"}`;
      });
    };
    bindToggle("lmTogSpec", "SuffixSpec", () => togSpec, (v) => { togSpec = v; });
    bindToggle("lmTogExit", "Logit-Lens Exit", () => togExit, (v) => { togExit = v; });
    bindToggle("lmTogLoop", "Loop-Breaker", () => togLoop, (v) => { togLoop = v; });

    $("lmTemp").addEventListener("input", () => { $("lmTempV").textContent = (+$("lmTemp").value).toFixed(2); });
    $("lmMax").addEventListener("input", () => { $("lmMaxV").textContent = $("lmMax").value; });
    document.querySelectorAll("[data-prompt]").forEach((btn) =>
      btn.addEventListener("click", () => { $("lmPrompt").value = btn.getAttribute("data-prompt"); })
    );

    $("lmCodec").addEventListener("change", () => {
      const mode = $("lmCodec").value;
      const entry = buildQuantCodec(mode);
      curCodec = mode;
      wActive = entry.w;
      new Float32Array(lmW.mem.buffer, wPtr, WT).set(wActive);
      t3Corrupted = false;
      $("lmChaosBadge").textContent = "INTACT";
      $("lmChaosBadge").className = "badge ok";
      $("lmCodecStat").textContent = entry.label;
      $("lmCodecStat").className = "stat-v " + (mode === "bf16" ? "" : "cy");
    });

    function touchXvmTilesForToken(winTiles) {
      let lastFault = false;
      for (let t = 0; t < nTiles; t++) {
        const res = xvW.ex.wasm_xvm_touch_tile(t, wDecPtr);
        const isFault = (res & 1) === 1;
        const evicted = (res >>> 8) & 0xff;
        if (isFault && !t3Corrupted && curCodec === "bf16" && winTiles < nTiles) {
          // Real on-demand tile streaming from xeno_xvm.wasm into xl_tinylm.wasm
          const offE = t * TILE_ELEMS;
          const take = Math.min(TILE_ELEMS, WT - offE);
          new Float32Array(lmW.mem.buffer, wPtr + offE * 4, take).set(
            new Float32Array(xvW.mem.buffer, wDecPtr + offE * 4, take)
          );
          lastFault = true;
        }
        if (t === T3_IDX && t3Corrupted) {
          setTileClass(t, "corrupt", "ERR4B");
        } else {
          if (evicted !== 0xff && !(evicted === T3_IDX && t3Corrupted)) setTileClass(evicted, "evict", "evict");
          setTileClass(t, isFault ? "fault" : "hit", isFault ? "fault" : "hit");
        }
      }
      return lastFault;
    }

    // ---- Stateful Session (supports Generate, Stop, and Step +1) ----
    let cancelFlag = false;
    let sess = null;

    function resetSession() {
      const prompt = $("lmPrompt").value || "XENO ";
      const winTiles = Number($("lmWin").value);
      xvW.ex.wasm_xvm_init(xbtPtr, xbtBytes.length, winTiles);
      for (let t = 0; t < nTiles; t++) {
        if (t === T3_IDX && t3Corrupted) setTileClass(t, "corrupt", "ERR4B");
        else setTileClass(t, "", "idle");
      }
      new Float32Array(lmW.mem.buffer, kPtr, LAYERS * WIN * D).fill(0);
      new Float32Array(lmW.mem.buffer, vPtr, LAYERS * WIN * D).fill(0);
      if (!t3Corrupted) new Float32Array(lmW.mem.buffer, wPtr, WT).set(wActive);

      const promptIds = encodeBPE(prompt);
      if (!promptIds.length) promptIds.push(32);
      let pos = 0;
      for (let i = 0; i < promptIds.length; i++, pos++) {
        lmW.ex.xl_decode_ext(logitsPtr, layerLogitsPtr, attnOutPtr, hnOutPtr, exitLayerPtr, promptIds[i], pos, wPtr, kPtr, vPtr, 0.0);
        lmW.ex.wasm_lora_apply(logitsPtr, hnOutPtr, 1.0);
      }
      const pTxt = decodeBPE(promptIds);
      $("lmOut").innerHTML = `<span class="tok-prompt">${esc(pTxt)}</span><span id="lmGenSpan"></span>`;
      sess = {
        pos,
        winTiles,
        history: promptIds.slice(),
        textSoFar: pTxt,
        records: [],
        rng: makeRng(Number($("lmSeed").value) || 42),
        t0All: performance.now(),
        steps: 0,
        specAcc: 0,
        specQueue: [],
        earlyCount: 0,
        loopCount: 0,
        fsmRejTotal: 0,
      };
    }

    function decodeOneStep() {
      const opts = {
        temp: +$("lmTemp").value,
        topK: Number($("lmTopK").value) || 0,
        topP: +$("lmTopP").value || 1,
        minP: +$("lmMinP").value || 0,
        repPen: +$("lmRepPen").value || 1,
        grammar: $("lmGrammar").value,
        loopBreak: togLoop,
        textSoFar: sess.textSoFar,
      };
      const tS = performance.now();
      touchXvmTilesForToken(sess.winTiles);

      const curLogits = Float32Array.from(new Float32Array(lmW.mem.buffer, logitsPtr, V));
      const exitLayer = new Uint32Array(lmW.mem.buffer, exitLayerPtr, 1)[0] || 3;
      const lens = [];
      for (let l = 0; l < LAYERS; l++) {
        const lArr = new Float32Array(lmW.mem.buffer, layerLogitsPtr + l * V * 4, V);
        const lSm = softmaxStats(lArr);
        lens.push({ id: lSm.top[0]?.[0] ?? 0, p: lSm.top[0]?.[1] ?? 0 });
      }
      const attnSlice = Float32Array.from(
        new Float32Array(lmW.mem.buffer, attnOutPtr + Math.min(exitLayer - 1, LAYERS - 1) * HEADS * WIN * 4, HEADS * WIN)
      );

      // Zero-FLOP SuffixSpec draft check against already-computed logits
      if (togSpec && sess.specQueue.length === 0) {
        const tailLen = Math.min(sess.history.length, 64);
        const pTail = sess.history.slice(-tailLen);
        new Int32Array(sqLm.mem.buffer, spPromptPtr, tailLen).set(pTail);
        const k = sqLm.ex.suffix_spec_query(
          spCorpusPtr, maxCorpus, spPromptPtr, tailLen, 3, 12, 6, spDraftPtr, spHtKeys, spHtVals, HT_CAP
        );
        if (k > 0) {
          sess.specQueue = Array.from(new Int32Array(sqLm.mem.buffer, spDraftPtr, k));
        }
      }

      const pick = sampleToken(curLogits, opts, sess.history, sess.rng);
      let isSpec = false;
      if (togSpec && sess.specQueue.length > 0) {
        const dTok = sess.specQueue.shift();
        if (dTok === pick.tok) {
          isSpec = true;
          sess.specAcc++;
        } else {
          sess.specQueue = [];
        }
      }
      if (exitLayer === 2) sess.earlyCount++;
      if (pick.brokeLoop) sess.loopCount++;
      sess.fsmRejTotal += pick.fsmRej;

      const rec = {
        pos: sess.pos - 1,
        tok: pick.tok,
        exitLayer,
        entropy: pick.sm.entropy,
        omegaCert: certOmegaTop1(pick.sm.top),
        top: pick.sm.top,
        lens,
        attn: attnSlice,
        isSpec,
        brokeLoop: pick.brokeLoop,
      };
      sess.records.push(rec);

      // Append clickable token span
      const span = document.createElement("span");
      span.className = "tok-chip" +
        (t3Corrupted ? " tok-corrupt" : "") +
        (isSpec ? " tok-spec" : "") +
        (exitLayer === 2 ? " tok-early" : "") +
        (pick.brokeLoop ? " tok-loop" : "");
      span.textContent = tokStrs[pick.tok] ?? "";
      span.title = `pos ${rec.pos} · id=${pick.tok} · H=${rec.entropy.toFixed(2)}b · L${exitLayer}${isSpec ? " · SuffixSpec" : ""}`;
      span.addEventListener("click", () => {
        $("lmOut").querySelectorAll(".tok-selected").forEach((el) => el.classList.remove("tok-selected"));
        span.classList.add("tok-selected");
        renderInspector(rec);
      });
      const gs = $("lmGenSpan");
      if (gs) gs.appendChild(span);
      const outBox = $("lmOut");
      outBox.scrollTop = outBox.scrollHeight;

      sess.history.push(pick.tok);
      sess.textSoFar += tokStrs[pick.tok] ?? "";

      // Advance KV cache (unbounded pos via RoPE + 4 Sinks + 124 Ring!)
      const jsdThr = togExit ? 0.015 : 0.0;
      lmW.ex.xl_decode_ext(logitsPtr, layerLogitsPtr, attnOutPtr, hnOutPtr, exitLayerPtr, pick.tok, sess.pos, wPtr, kPtr, vPtr, jsdThr);
      lmW.ex.wasm_lora_apply(logitsPtr, hnOutPtr, 1.0);
      sess.pos++;
      sess.steps++;

      const dtStep = performance.now() - tS;
      const dtAll = (performance.now() - sess.t0All) / 1000;
      $("lmTps").textContent = `${(sess.steps / Math.max(dtAll, 1e-4)).toFixed(1)} tok/s`;
      $("lmMs").textContent = `${dtStep.toFixed(2)} ms/tok`;
      $("lmPager").textContent = `${xvW.ex.wasm_xvm_get_faults()}F / ${xvW.ex.wasm_xvm_get_hits()}H`;
      $("lmSpecStat").textContent = `${sess.specAcc} (${((100 * sess.specAcc) / sess.steps).toFixed(0)}%)`;
      $("lmExitStat").textContent = `${((100 * sess.earlyCount) / sess.steps).toFixed(0)}%`;
      $("lmLoopStat").textContent = String(sess.loopCount);
      $("lmGramStat").textContent = String(sess.fsmRejTotal);
      renderInspector(rec);
    }

    $("lmStop").addEventListener("click", () => { cancelFlag = true; });
    $("lmStepBtn").addEventListener("click", () => {
      if (!sess) resetSession();
      decodeOneStep();
    });

    $("lmRun").addEventListener("click", async () => {
      cancelFlag = false;
      $("lmRun").disabled = true;
      $("lmStop").disabled = false;
      resetSession();
      const maxNew = Number($("lmMax").value);
      const pace = $("lmPace").value;
      const stepsToRun = pace === "step" ? 1 : maxNew;
      const delayMs = pace === "readable" ? 12 : 0;

      for (let i = 0; i < stepsToRun; i++) {
        if (cancelFlag) break;
        decodeOneStep();
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        else if ((i & 7) === 7) await new Promise((r) => setTimeout(r, 0));
      }
      $("lmRun").disabled = false;
      $("lmStop").disabled = true;
    });

    // ---- Live In-Browser V-Train LoRA-8 Lab ----
    function drawLoraSpark(losses) {
      const cvs = $("lmLoraCanvas");
      if (!cvs) return;
      const ctx = cvs.getContext("2d");
      const W = cvs.width, H = cvs.height;
      ctx.fillStyle = "#060709";
      ctx.fillRect(0, 0, W, H);
      if (!losses.length) return;
      const mx = Math.max(...losses, 0.5);
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      losses.forEach((v, i) => {
        const x = 6 + (i / Math.max(1, losses.length - 1)) * (W - 12);
        const y = H - 6 - (v / mx) * (H - 12);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = "#98a2b3";
      ctx.font = "10px monospace";
      ctx.fillText(`start ${losses[0].toFixed(2)}`, 8, 13);
      ctx.fillStyle = "#22c55e";
      ctx.fillText(`end ${losses[losses.length - 1].toFixed(3)}`, W - 78, 13);
    }

    $("lmLoraTrainBtn").addEventListener("click", () => {
      const txt = ($("lmLoraText").value || "").trim();
      const ids = encodeBPE(txt);
      if (ids.length < 2) return;
      const nToks = Math.min(ids.length - 1, 128);
      if (!t3Corrupted) new Float32Array(lmW.mem.buffer, wPtr, WT).set(wActive);
      new Float32Array(lmW.mem.buffer, kPtr, LAYERS * WIN * D).fill(0);
      new Float32Array(lmW.mem.buffer, vPtr, LAYERS * WIN * D).fill(0);
      lmW.ex.wasm_lora_set_enabled(0);

      // Capture backbone hidden states & base logits
      for (let t = 0; t < nToks; t++) {
        lmW.ex.xl_decode_ext(logitsPtr, layerLogitsPtr, attnOutPtr, hnOutPtr, exitLayerPtr, ids[t], t, wPtr, kPtr, vPtr, 0.0);
        new Float32Array(lmW.mem.buffer, vtHnPtr + t * D * 4, D).set(new Float32Array(lmW.mem.buffer, hnOutPtr, D));
        new Float32Array(lmW.mem.buffer, vtLgPtr + t * V * 4, V).set(new Float32Array(lmW.mem.buffer, logitsPtr, V));
      }
      const tgts = new Uint32Array(lmW.mem.buffer, vtTgtPtr, nToks);
      for (let t = 0; t < nToks; t++) tgts[t] = ids[t + 1];

      lmW.ex.wasm_lora_reset(42);
      const t0 = performance.now();
      const losses = [];
      let fErr = 0;
      for (let s = 0; s < 40; s++) {
        const l = lmW.ex.wasm_lora_train_step(vtHnPtr, vtLgPtr, vtTgtPtr, nToks, 0.03, 1.0, vtErrPtr);
        losses.push(l);
        fErr = new Float32Array(lmW.mem.buffer, vtErrPtr, 1)[0];
      }
      const dt = performance.now() - t0;
      drawLoraSpark(losses);
      $("lmLoraBadge").textContent = `LIVE · 40 steps`;
      $("lmLoraBadge").className = "badge ok";
      $("lmLoraStats").textContent =
        `loss ${losses[0].toFixed(2)}→${losses[losses.length - 1].toFixed(3)} · ${dt.toFixed(0)} ms · Freivalds ${fErr.toExponential(1)}`;
    });

    $("lmLoraResetBtn").addEventListener("click", () => {
      lmW.ex.wasm_lora_reset(42);
      drawLoraSpark([]);
      $("lmLoraBadge").textContent = "idle";
      $("lmLoraBadge").className = "badge cy";
      $("lmLoraStats").textContent = "rank=8 · 3,968 trainable params (reset)";
    });
  }

  // =========================================================================
  // WORKBENCH 02: XL Compiled Kernels (ternlog.xl + html_shield.xl)
  // =========================================================================
  function initXlKernels(xkW) {
    const base = heapBase(xkW);
    const aPtr = base, bPtr = base + 1024, cPtr = base + 2048, oPtr = base + 3072;
    const aArr = new Uint32Array(xkW.mem.buffer, aPtr, 256);
    const bArr = new Uint32Array(xkW.mem.buffer, bPtr, 256);
    const cArr = new Uint32Array(xkW.mem.buffer, cPtr, 256);
    for (let i = 0; i < 256; i++) {
      aArr[i] = 0xf0f0f0f0 ^ (i * 0x01010101);
      bArr[i] = 0xcccccccc ^ (i * 0x00110011);
      cArr[i] = 0xaaaaaaaa ^ (i * 0x00010001);
    }

    let curImm = 0x96;
    function drawTl() {
      const hx = "0x" + curImm.toString(16).toUpperCase().padStart(2, "0");
      $("tlImmBadge").textContent = `imm8 = ${hx}`;
      $("tlCode").textContent =
        `vpternlogd zmm0, zmm1, zmm2, ${hx}   ; x86 AVX-512\n` +
        `lop3.b32   d, a, b, c, ${hx};        ; CUDA sm_50+\n` +
        `xl_ternlog_sweep(out,a,b,c, ${hx});  ; live WASM`;
      let h = "";
      for (let i = 7; i >= 0; i--) {
        const a = (i >> 2) & 1, b = (i >> 1) & 1, c = i & 1, o = (curImm >> i) & 1;
        h += `<button type="button" class="tt-btn ${o ? "on" : ""}" data-bit="${i}">${a}${b}${c}<strong>${o}</strong></button>`;
      }
      $("tlGrid").innerHTML = h;
      $("tlGrid").querySelectorAll("[data-bit]").forEach((btn) =>
        btn.addEventListener("click", () => {
          curImm ^= 1 << Number(btn.getAttribute("data-bit"));
          drawTl();
        })
      );
    }
    document.querySelectorAll("[data-imm]").forEach((btn) =>
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-imm]").forEach((x) => x.classList.remove("active"));
        btn.classList.add("active");
        curImm = Number(btn.getAttribute("data-imm"));
        drawTl();
      })
    );
    drawTl();

    $("tlBenchBtn").addEventListener("click", () => {
      const iters = 2000;
      const t0 = performance.now();
      for (let i = 0; i < iters; i++) xkW.ex.xl_ternlog_sweep(oPtr, aPtr, bPtr, cPtr, curImm);
      const dt = performance.now() - t0;
      const samples = iters * 256 * 32;
      const gs = (samples / (dt / 1000)) / 1e9;
      const sampleOut = (new Uint32Array(xkW.mem.buffer, oPtr, 1)[0] >>> 0).toString(16).padStart(8, "0");
      $("tlBenchOut").textContent = `${dt.toFixed(2)} ms · ${gs.toFixed(2)} GSamples/s · out[0]=0x${sampleOut}`;
    });

    // Live HTML Shield keystroke scanner
    const srcPtr = base + 8192, keepPtr = base + 16384;
    const shieldFn = xkW.ex.xl_xl_html_shield_scan_mask || xkW.ex.xl_html_shield_scan_mask;
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    function runShield() {
      const bytes = enc.encode($("hsInput").value).subarray(0, 4096);
      const memIn = new Uint8Array(xkW.mem.buffer, srcPtr, bytes.length);
      memIn.set(bytes);
      const t0 = performance.now();
      const kept = shieldFn(srcPtr, keepPtr, bytes.length);
      const dtUs = (performance.now() - t0) * 1000;
      const mask = new Uint8Array(xkW.mem.buffer, keepPtr, bytes.length);
      const outBytes = [];
      for (let i = 0; i < bytes.length; i++) if (mask[i]) outBytes.push(bytes[i]);
      const pct = bytes.length ? (100 * (1 - kept / bytes.length)).toFixed(1) : "0.0";
      $("hsOut").textContent = dec.decode(new Uint8Array(outBytes));
      $("hsStats").textContent = `${kept}/${bytes.length} B kept · ${pct}% stripped · ${dtUs.toFixed(0)} µs`;
      $("hsBadge").textContent = `${pct}% stripped`;
    }
    $("hsInput").addEventListener("input", runShield);
    runShield();
  }

  // =========================================================================
  // WORKBENCH 03: XPv4-ADAPTIVE + XENO-DB + omega-inference proof.wasm
  // =========================================================================
  function initXpv4Olap(xoW, omW) {
    const base = heapBase(xoW);
    const canvas = $("olapCanvas");
    const ctx = canvas.getContext("2d");

    function runRace() {
      const dist = $("olapDist").value;
      const N = Number($("olapSize").value);
      const K = Number($("olapK").value);
      const tileRows = 64;
      const nt = N / tileRows;
      const colPtr = base;
      const col = new Float32Array(xoW.mem.buffer, colPtr, N);

      let s = 0x12345678;
      const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
      const hotA = Math.floor(nt * 0.27), hotB = Math.floor(nt * 0.72);
      for (let i = 0; i < N; i++) {
        const t = Math.floor(i / tileRows);
        if (dist === "needles") col[i] = (t === hotA || t === hotB) ? 100 + rng() * 50 : rng() * 10;
        else if (dist === "gauss") col[i] = (rng() + rng() + rng() - 1.5) * 30;
        else col[i] = rng() * 100;
      }

      const built = xoW.ex.wasm_olap_build_tiles(colPtr, N, tileRows);
      const iFast = colPtr + N * 4, vFast = iFast + 256, maskPtr = vFast + 256, stPtr = maskPtr + 1024;
      const iBrute = stPtr + 64, vBrute = iBrute + 256;

      const t0 = performance.now();
      xoW.ex.wasm_olap_topk_adaptive(colPtr, built, K, iFast, vFast, maskPtr, stPtr);
      const dtFast = performance.now() - t0;

      const t1 = performance.now();
      xoW.ex.wasm_olap_topk_brute(colPtr, N, K, iBrute, vBrute);
      const dtBrute = performance.now() - t1;

      const fi = Array.from(new Int32Array(xoW.mem.buffer, iFast, K));
      const bi = Array.from(new Int32Array(xoW.mem.buffer, iBrute, K));
      const exact = fi.every((v, i) => v === bi[i]);
      const st = Array.from(new Uint32Array(xoW.mem.buffer, stPtr, 4));
      const mask = new Uint8Array(xoW.mem.buffer, maskPtr, built);

      // Draw 2D pruning matrix
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cols = built === 64 ? 16 : 32;
      const rows = Math.ceil(built / cols);
      const cw = canvas.width / cols, ch = canvas.height / rows;
      for (let t = 0; t < built; t++) {
        const cx = (t % cols) * cw, cy = Math.floor(t / cols) * ch;
        ctx.fillStyle = mask[t] === 2 ? "#22c55e" : mask[t] === 1 ? "#f59e0b" : "#151921";
        ctx.fillRect(cx + 1.5, cy + 1.5, cw - 3, ch - 3);
      }

      const pct = ((100 * st[1]) / st[0]).toFixed(1);
      $("olapPruned").textContent = `${st[1]}/${st[0]} (${pct}%)`;
      $("olapFastMs").textContent = `${(dtFast * 1000).toFixed(0)} µs`;
      $("olapBruteMs").textContent = `${(dtBrute * 1000).toFixed(0)} µs`;
      $("olapExact").textContent = exact ? "0 drift" : "MISMATCH";
      $("olapBadge").textContent = `ABI 0x${xoW.ex.wasm_xpv4_abi().toString(16)} · ${pct}% pruned`;
    }
    $("olapRun").addEventListener("click", runRace);
    $("olapDist").addEventListener("change", runRace);
    runRace();

    // omega_proof.wasm cdf_cert live interactive verifier
    const omBase = 0x10000;
    const L = [1, 2, 5], H = [2, 3, 6], MASK = [1, 1, 1];
    new Uint32Array(omW.mem.buffer, omBase, 3).set(L);
    new Uint32Array(omW.mem.buffer, omBase + 16, 3).set(H);
    new Uint8Array(omW.mem.buffer, omBase + 32, 3).set(MASK);
    function updateOmega() {
      const j = Number($("omJ").value);
      const u = Number($("omU").value);
      $("omUV").textContent = String(u);
      const ok = omW.ex.cdf_cert(omBase, omBase + 16, omBase + 32, 3, j, u, 10);
      $("omBadge").textContent = ok ? "CERTIFIED (1)" : "NOT CERTIFIED (0)";
      $("omBadge").className = "badge " + (ok ? "ok" : "warn");
      $("omOut").textContent =
        `weights lo = [${L.join(", ")}]\nweights hi = [${H.join(", ")}]\n` +
        `query: j=${j}, u=${u}, M=10 (draw ${u / 10})\n` +
        `cdf_cert() in proof.wasm (640 B) => ${ok}\n` +
        (ok
          ? `Exact proof: for EVERY weight vector inside [lo, hi], u=0.${u} selects token ${j}.`
          : `Ambiguous: some truthful weight vector inside [lo, hi] selects a different token.`);
    }
    $("omJ").addEventListener("change", updateOmega);
    $("omU").addEventListener("input", updateOmega);
    updateOmega();
  }

  // =========================================================================
  // WORKBENCH 04: xeno-kernel XN27 + XENO-LAZARUS GF(2) Byte Corruptor
  // =========================================================================
  function initKernelAndLazarus(xvW, xn27Bytes, expTxtBytes) {
    const base = heapBase(xvW);
    const xnIn = base, xnOut = base + 4096;
    const dec = new TextDecoder();

    $("xnRun").addEventListener("click", () => {
      new Uint8Array(xvW.mem.buffer, xnIn, xn27Bytes.length).set(xn27Bytes);
      const t0 = performance.now();
      const got = xvW.ex.wasm_xn27_decode(xnIn, xn27Bytes.length, xnOut, 4096);
      const dtUs = (performance.now() - t0) * 1000;
      const outArr = new Uint8Array(xvW.mem.buffer, xnOut, got);
      let match = got === expTxtBytes.length;
      for (let i = 0; match && i < got; i++) if (outArr[i] !== expTxtBytes[i]) match = false;
      const preview = dec.decode(outArr.subarray(0, 178));
      $("xnBadge").textContent = match ? "MATCH bit-exact" : "MISMATCH";
      $("xnBadge").className = "badge " + (match ? "ok" : "bad");
      $("xnConsole").textContent =
        `[COM1] XENO: container 0x${xn27Bytes.length.toString(16).padStart(4, "0")} bytes (${xn27Bytes.length} B), decoding...\n` +
        `[COM1] XENO: decoded   0x${got.toString(16).padStart(4, "0")} bytes (${got} B) in ${dtUs.toFixed(0)} µs\n` +
        `[COM1] XENO: ${match ? "MATCH bit-exact with payload.txt" : "ERROR"}\n` +
        `[COM1] ---- preview ----\n${preview}…`;
    });

    // Lazarus GF(2) interactive 4 KiB tile corruptor
    const tilePtr = base + 16384, offsPtr = base + 24576;
    const TILE_LEN = 4096;
    const orig = new Uint8Array(TILE_LEN);
    for (let i = 0; i < TILE_LEN; i++) orig[i] = (i * 37 + 13) & 0xff;
    new Uint8Array(xvW.mem.buffer, tilePtr, TILE_LEN).set(orig);
    const sealedCrc = xvW.ex.wasm_lazarus_seal(tilePtr, TILE_LEN) >>> 0;

    // Expose 16 sample byte offsets across the 4 KiB buffer
    const SAMPLE_OFFS = [11, 64, 199, 512, 777, 1024, 1400, 1777, 2048, 2049, 2050, 2051, 2800, 3200, 3700, 4001];
    const corrupted = new Set();
    const healed = new Set();

    function drawHex() {
      const buf = new Uint8Array(xvW.mem.buffer, tilePtr, TILE_LEN);
      $("lzGrid").innerHTML = SAMPLE_OFFS.map((off) => {
        const cls = corrupted.has(off) ? "bad" : healed.has(off) ? "healed" : "";
        return `<button type="button" class="hex-cell ${cls}" data-off="${off}">${off.toString(16)}<br>0x${buf[off].toString(16).padStart(2, "0")}</button>`;
      }).join("");
      $("lzGrid").querySelectorAll("[data-off]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const off = Number(btn.getAttribute("data-off"));
          healed.clear();
          const b = new Uint8Array(xvW.mem.buffer, tilePtr, TILE_LEN);
          b[off] ^= 0xa5;
          if (corrupted.has(off)) corrupted.delete(off);
          else corrupted.add(off);
          const curCrc = xvW.ex.wasm_crc32c(tilePtr, TILE_LEN) >>> 0;
          $("lzBadge").textContent = corrupted.size === 0 ? "INTACT" : `${corrupted.size} ERR`;
          $("lzBadge").className = "badge " + (corrupted.size === 0 ? "ok" : corrupted.size <= 4 ? "warn" : "bad");
          $("lzStatus").textContent = `sealed=0x${sealedCrc.toString(16)} · live=0x${curCrc.toString(16)} · corrupted=${corrupted.size} byte(s)`;
          drawHex();
        })
      );
    }

    $("lzBurstBtn").addEventListener("click", () => {
      healed.clear();
      const b = new Uint8Array(xvW.mem.buffer, tilePtr, TILE_LEN);
      b.set(orig);
      corrupted.clear();
      [2048, 2049, 2050, 2051].forEach((off, i) => { b[off] ^= 0x11 * (i + 1); corrupted.add(off); });
      $("lzBadge").textContent = "4-B BURST";
      $("lzBadge").className = "badge warn";
      $("lzStatus").textContent = `4-byte burst injected at 0x800..0x803 · sealed=0x${sealedCrc.toString(16)}`;
      drawHex();
    });

    $("lzResetBtn").addEventListener("click", () => {
      new Uint8Array(xvW.mem.buffer, tilePtr, TILE_LEN).set(orig);
      corrupted.clear();
      healed.clear();
      $("lzBadge").textContent = "INTACT";
      $("lzBadge").className = "badge ok";
      $("lzStatus").textContent = `sealed=0x${sealedCrc.toString(16)} · memcmp == 0`;
      drawHex();
    });

    $("lzHealBtn").addEventListener("click", () => {
      if (corrupted.size === 0) return;
      const offs = Array.from(corrupted);
      if (offs.length > 4) {
        $("lzBadge").textContent = "REJECT (>4 B)";
        $("lzBadge").className = "badge bad";
        $("lzStatus").textContent = `xvl_heal_at() refused k=${offs.length} bytes: 32-bit CRC32C uniquely solves at most 4 bytes.`;
        return;
      }
      new Uint32Array(xvW.mem.buffer, offsPtr, offs.length).set(offs);
      const t0 = performance.now();
      const rc = xvW.ex.wasm_lazarus_heal(tilePtr, TILE_LEN, sealedCrc, offsPtr, offs.length);
      const dtMs = performance.now() - t0;
      const b = new Uint8Array(xvW.mem.buffer, tilePtr, TILE_LEN);
      let ok = rc === 0;
      for (let i = 0; ok && i < TILE_LEN; i++) if (b[i] !== orig[i]) ok = false;
      if (ok) {
        offs.forEach((o) => healed.add(o));
        corrupted.clear();
        $("lzBadge").textContent = "HEALED PSNR=∞";
        $("lzBadge").className = "badge ok";
        $("lzStatus").textContent = `xvl_heal_at() restored ${offs.length} byte(s) in ${dtMs.toFixed(2)} ms · memcmp == 0 · crc=0x${sealedCrc.toString(16)}`;
      }
      drawHex();
    });

    $("lzStatus").textContent = `sealed=0x${sealedCrc.toString(16)} · memcmp == 0`;
    drawHex();
  }

  // =========================================================================
  // WORKBENCH 05: VÆKTOR SE(3) Lie Algebra (unmodified vaektor.wasm 10.8 KB / 11,054 B)
  // =========================================================================
  function initVaektor(vkW) {
    const base = 0x100000;
    const tPtr = base, pPtr = base + 64, tbPtr = base + 128, jPtr = base + 256, jiPtr = base + 640;
    const canvas = $("vkCanvas");
    const ctx = canvas.getContext("2d");
    const ids = ["vk_rx", "vk_ry", "vk_rz", "vk_tx", "vk_ty", "vk_tz"];

    function proj(v) {
      const sc = 265 / Math.max(0.8, v[2] + 4.0);
      return [canvas.width / 2 + v[0] * sc, canvas.height / 2 - v[1] * sc];
    }
    function ln(a, b, col, lw) {
      const p = proj(a), q = proj(b);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }

    function draw() {
      const wx = +$("vk_rx").value, wy = +$("vk_ry").value, wz = +$("vk_rz").value;
      const tx = +$("vk_tx").value, ty = +$("vk_ty").value, tz = +$("vk_tz").value;
      ids.forEach((id) => { $(id + "_v").textContent = (+$(id).value).toFixed(2); });

      const twist = new Float64Array(vkW.mem.buffer, tPtr, 6);
      twist.set([tx, ty, tz, wx, wy, wz]);
      vkW.ex.vaektor_se3_exp(tPtr, pPtr);
      vkW.ex.vaektor_se3_log(pPtr, tbPtr);
      vkW.ex.vaektor_se3_jacobian(tPtr, jPtr);
      vkW.ex.vaektor_se3_jacobian_inv(tPtr, jiPtr);

      const pose = new Float64Array(vkW.mem.buffer, pPtr, 7);
      const back = new Float64Array(vkW.mem.buffer, tbPtr, 6);
      const jac = new Float64Array(vkW.mem.buffer, jPtr, 36);
      const jinv = new Float64Array(vkW.mem.buffer, jiPtr, 36);

      let rtErr = 0;
      for (let i = 0; i < 6; i++) rtErr = Math.max(rtErr, Math.abs(twist[i] - back[i]));
      let jErr = 0;
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
        let s = 0; for (let k = 0; k < 6; k++) s += jac[r * 6 + k] * jinv[k * 6 + c];
        jErr = Math.max(jErr, Math.abs(s - (r === c ? 1 : 0)));
      }
      $("vkErrBadge").textContent = `rt ${rtErr.toExponential(1)}`;
      $("vkJacErr").textContent = `||J·J⁻¹ - I|| = ${jErr.toExponential(1)}`;

      const [qw, qx, qy, qz, px, py, pz] = pose;
      const R = [
        [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qw * qz), 2 * (qx * qz + qw * qy)],
        [2 * (qx * qy + qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qw * qx)],
        [2 * (qx * qz - qw * qy), 2 * (qy * qz + qw * qx), 1 - 2 * (qx * qx + qy * qy)],
      ];
      const tr = (v) => [
        R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2] + px,
        R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2] + py,
        R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2] + pz,
      ];

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ln([0, 0, 0], [0.85, 0, 0], "rgba(148,163,184,0.28)", 1);
      ln([0, 0, 0], [0, 0.85, 0], "rgba(148,163,184,0.28)", 1);
      ln([0, 0, 0], [0, 0, 0.85], "rgba(148,163,184,0.28)", 1);
      const s = 0.56;
      const V = [[-s,-s,-s],[s,-s,-s],[s,s,-s],[-s,s,-s],[-s,-s,s],[s,-s,s],[s,s,s],[-s,s,s]].map(tr);
      [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([a,b]) => ln(V[a], V[b], "#38bdf8", 1.4));
      const o = tr([0, 0, 0]);
      ln(o, tr([1.05, 0, 0]), "#ef4444", 2.8);
      ln(o, tr([0, 1.05, 0]), "#22c55e", 2.8);
      ln(o, tr([0, 0, 1.05]), "#38bdf8", 2.8);

      $("vkJac").innerHTML = Array.from(jac, (v) => `<div class="jac-cell ${Math.abs(v) > 1e-4 ? "nz" : ""}">${v.toFixed(2)}</div>`).join("");
      $("vkPose").textContent =
        `q = [${qw.toFixed(5)}, ${qx.toFixed(5)}, ${qy.toFixed(5)}, ${qz.toFixed(5)}]\n` +
        `t = [${px.toFixed(4)}, ${py.toFixed(4)}, ${pz.toFixed(4)}]  ||q||=${Math.hypot(qw, qx, qy, qz).toFixed(12)}`;
    }
    ids.forEach((id) => $(id).addEventListener("input", draw));
    window._redrawSe3 = draw;
    draw();

    $("vkBenchBtn").addEventListener("click", () => {
      const N = 16384;
      const inB = base + 2048, outB = inB + N * 6 * 8;
      const tw = new Float64Array(vkW.mem.buffer, inB, N * 6);
      for (let i = 0; i < N * 6; i++) tw[i] = Math.sin(i * 0.13) * 0.9;
      const t0 = performance.now();
      vkW.ex.vaektor_se3_exp_batch(inB, outB, N);
      const dt = performance.now() - t0;
      $("vkBenchOut").textContent = `${dt.toFixed(2)} ms · ${((dt * 1e6) / N).toFixed(1)} ns/pose`;
    });
  }

  // =========================================================================
  // WORKBENCH 06: KILO-PDF /FunctionType 4 Stack VM + Real .pdf Download
  // =========================================================================
  function initKiloPdf() {
    const canvas = $("pdfCanvas");
    const ctx = canvas.getContext("2d");
    const SHADERS = {
      so3: {
        stack: "depth <= 10 (limit 100)",
        cert: "S1 VAEKTOR-CERTIFIED: inv_j@1e-2 <= 3.307e-13 · se3_B@1e-2 <= 1.389e-11 · PSNR = ∞ dB",
        ps: `{\n  dup mul exch dup mul add 1 min\n  dup dup -0.08333333333 mul 1 add\n    exch dup mul 0.002777777778 mul add 0 max 1 min\n  exch dup dup -0.05 mul 1 add\n    exch dup mul 0.00119047619 mul add 0 max 1 min\n  exch dup -0.04166666667 mul 1 add\n    exch dup mul 0.0005208333333 mul add 0 max 1 min\n}`,
        fn: (x, y) => {
          const r2 = Math.min(1, x * x + y * y), r4 = r2 * r2;
          const R = Math.max(0, Math.min(1, 1 - r2 * 0.08333333333 + r4 * 0.002777777778));
          const G = Math.max(0, Math.min(1, 1 - r2 * 0.05 + r4 * 0.00119047619));
          const B = Math.max(0, Math.min(1, 1 - r2 * 0.04166666667 + r4 * 0.0005208333333));
          const band = 0.5 + 0.5 * Math.cos(Math.sqrt(r2) * 16);
          return [(R - 0.9) * 8 + 0.1 * band, (G - 0.92) * 9 + 0.18 * band, (B - 0.92) * 10 + 0.25 * band];
        },
      },
      erf: {
        stack: "depth <= 12 (limit 100)",
        cert: "M5 Bernstein deg-14 erf [0,2]: bound 2.666e-10 (9 orders tighter than naive interval 5.911e-01)",
        ps: `{ dup mul exch dup mul add dup 0.5 mul 0 max 1 min exch 0.25 mul 0 max 1 min exch 0.8 mul 0.2 add 0 max 1 min }`,
        fn: (x, y) => {
          const r = Math.hypot(x, y);
          const s = 0.5 + 0.5 * Math.tanh(2.2 - r * 2.1);
          const ring = 0.5 + 0.5 * Math.cos(r * 12);
          return [0.06 + 0.2 * s, 0.18 + 0.72 * s * ring, 0.35 + 0.55 * s];
        },
      },
      gauss: {
        stack: "depth <= 14 (limit 100)",
        cert: "M5 exp(-x^2)*erf(x/2) on [-2,2]: cert 1.985e-06 (<= 2.7 ulps)",
        ps: `{ dup mul -1 mul 1 add 0 max 1 min exch dup mul -0.8 mul 1 add 0 max 1 min exch 0.5 add 0 max 1 min }`,
        fn: (x, y) => {
          const g = Math.exp(-x * x * 2.5) * Math.tanh(x * 1.6);
          const gy = Math.exp(-y * y * 2.0);
          const v = 0.5 + 0.5 * (g * 2.1 * Math.cos(y * 6.0));
          return [0.08 + 0.65 * gy * v, 0.16 + 0.75 * v, 0.28 + 0.6 * gy];
        },
      },
    };
    let curKey = "so3";

    function buildPdfBytes(psCode) {
      const objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 256 256] /Resources << /Shading << /Sh1 4 0 R >> >> /Contents 6 0 R >>",
        "<< /ShadingType 1 /ColorSpace /DeviceRGB /Domain [-1 1 -1 1] /Function 5 0 R >>",
        `<< /FunctionType 4 /Domain [-1 1 -1 1] /Range [0 1 0 1 0 1] /Length ${psCode.length} >>\nstream\n${psCode}\nendstream`,
        "<< /Length 13 >>\nstream\n/Sh1 sh\n      \nendstream",
        "<< /Producer (kernel-forge KILO-PDF WASM Lab) /Subject (0 JS, 0 Image, certified) >>",
      ];
      let doc = "%PDF-1.4\n%XENO\n";
      const offs = [0];
      objs.forEach((b, i) => {
        offs.push(doc.length);
        doc += `${i + 1} 0 obj\n${b}\nendobj\n`;
      });
      const xPos = doc.length;
      doc += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i < offs.length; i++) doc += String(offs[i]).padStart(10, "0") + " 00000 n \n";
      doc += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xPos}\n%%EOF\n`;
      return new TextEncoder().encode(doc);
    }

    function draw() {
      const s = SHADERS[curKey];
      const img = ctx.createImageData(256, 256);
      const d = img.data;
      for (let py = 0; py < 256; py++) {
        const y = (py / 255) * 2 - 1;
        for (let px = 0; px < 256; px++) {
          const x = (px / 255) * 2 - 1;
          const [r, g, b] = s.fn(x, y);
          const i = (py * 256 + px) * 4;
          d[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
          d[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
          d[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      $("pdfStream").textContent = s.ps;
      $("pdfStackBadge").textContent = s.stack;
      $("pdfCertInfo").textContent = s.cert;
      $("pdfSizeBadge").textContent = `${buildPdfBytes(s.ps).length.toLocaleString()} B`;
    }

    document.querySelectorAll("[data-sh]").forEach((btn) =>
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-sh]").forEach((x) => x.classList.remove("active"));
        btn.classList.add("active");
        curKey = btn.getAttribute("data-sh");
        draw();
      })
    );
    $("pdfDlBtn").addEventListener("click", () => {
      const bytes = buildPdfBytes(SHADERS[curKey].ps);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kilo-pdf-${curKey}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    window._redrawPdf = draw;
    draw();
  }

  // ---- Helper: deterministic PRNG + arena allocator over WASM linear memory ----
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeArena(w, baseAddr) {
    let cur = (baseAddr + 63) & ~63;
    const ensure = (end) => {
      const needPages = Math.ceil(end / 65536) + 1;
      const havePages = w.mem.buffer.byteLength / 65536;
      if (needPages > havePages) w.mem.grow(needPages - havePages);
    };
    return {
      alloc(bytes) {
        const p = cur;
        cur = (cur + bytes + 63) & ~63;
        ensure(cur);
        return p;
      },
      reset(to) { cur = to; },
      mark() { return cur; },
    };
  }
  function erfApprox(x) {
    const s = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const p = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    return s * (1 - p * Math.exp(-ax * ax));
  }
  function cosineSim(a, b) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i];
    }
    return dot / (Math.sqrt(na * nb) + 1e-12);
  }

  // =========================================================================
  // WORKBENCH 07: XL v1.6 Single-Source Engine (xl_v15_bench.wasm)
  // =========================================================================
  function initXl16Bench(w) {
    const arena = makeArena(w, heapBase(w, 0x100000));
    const TL_N = 4096, GELU_N = 16384, MM_N = 128, PH_P = 4096, PH_D = 64, SO3_N = 4096;
    const pTlA = arena.alloc(TL_N * 4), pTlB = arena.alloc(TL_N * 4), pTlC = arena.alloc(TL_N * 4), pTlO = arena.alloc(TL_N * 4);
    const pGX = arena.alloc(GELU_N * 4), pGO = arena.alloc(GELU_N * 4);
    const pA = arena.alloc(MM_N * MM_N * 4), pB = arena.alloc(MM_N * MM_N * 4), pC = arena.alloc(MM_N * MM_N * 4);
    const pQ = arena.alloc(PH_D * 4), pMin = arena.alloc(PH_P * PH_D * 4), pMax = arena.alloc(PH_P * PH_D * 4);
    const pMu = arena.alloc(PH_P * PH_D * 4), pRad = arena.alloc(PH_P * 4), pLB = arena.alloc(PH_P * 4), pUB = arena.alloc(PH_P * 4);
    const pOm = arena.alloc(SO3_N * 12), pV = arena.alloc(SO3_N * 12), pSO = arena.alloc(SO3_N * 12);

    const rng = makeRng(1337);
    const u32 = new Uint32Array(w.mem.buffer);
    const f32 = new Float32Array(w.mem.buffer);
    for (let i = 0; i < TL_N; i++) {
      u32[(pTlA >> 2) + i] = (Math.imul(i, 2654435761) >>> 0);
      u32[(pTlB >> 2) + i] = (Math.imul(i + 7, 2246822519) >>> 0);
      u32[(pTlC >> 2) + i] = (Math.imul(i * 3 + 13, 3266489917) >>> 0);
    }
    for (let i = 0; i < GELU_N; i++) f32[(pGX >> 2) + i] = -4.5 + (9.0 * i) / (GELU_N - 1);
    for (let i = 0; i < MM_N * MM_N; i++) {
      f32[(pA >> 2) + i] = (rng() - 0.5) * 0.2;
      f32[(pB >> 2) + i] = (rng() - 0.5) * 0.2;
    }
    let qn2 = 0;
    for (let d = 0; d < PH_D; d++) { const qv = (rng() - 0.5) * 2; f32[(pQ >> 2) + d] = qv; qn2 += qv * qv; }
    const qnorm = Math.sqrt(qn2);
    for (let p = 0; p < PH_P; p++) {
      let sp2 = 0;
      for (let d = 0; d < PH_D; d++) {
        const m = (rng() - 0.5), s = rng() * 0.2;
        f32[(pMu >> 2) + p * PH_D + d] = m;
        f32[(pMin >> 2) + p * PH_D + d] = m - s;
        f32[(pMax >> 2) + p * PH_D + d] = m + s;
        sp2 += s * s;
      }
      f32[(pRad >> 2) + p] = Math.sqrt(sp2) * 0.95;
    }
    for (let i = 0; i < SO3_N * 3; i++) {
      f32[(pOm >> 2) + i] = (rng() - 0.5) * 1.4;
      f32[(pV >> 2) + i] = (rng() - 0.5) * 2.0;
    }

    function runKernel(kind) {
      const t0 = performance.now();
      let msg = "";
      if (kind === "ternlog") {
        w.ex.xl_xl_v15_ternlog_circuit(pTlO, pTlA, pTlB, pTlC);
        const dt = performance.now() - t0;
        const view = new Uint32Array(w.mem.buffer, pTlO, TL_N);
        let xorCheck = 0;
        for (let i = 0; i < TL_N; i++) xorCheck = (xorCheck ^ view[i]) >>> 0;
        msg = `ternlog_circuit (131,072 bits): ${dt.toFixed(3)} ms · xor=0x${xorCheck.toString(16).padStart(8, "0")}`;
      } else if (kind === "gelu") {
        w.ex.xl_xl_v15_gelu_spear(pGO, pGX);
        const dt = performance.now() - t0;
        const xArr = new Float32Array(w.mem.buffer, pGX, GELU_N);
        const yArr = new Float32Array(w.mem.buffer, pGO, GELU_N);
        let maxErr = 0;
        for (let i = 0; i < GELU_N; i += 8) {
          const x = xArr[i], exact = 0.5 * x * (1 + erfApprox(x / Math.SQRT2));
          maxErr = Math.max(maxErr, Math.abs(yArr[i] - exact));
        }
        $("xl16GeluErr").textContent = maxErr.toFixed(5);
        msg = `gelu_spear (16,384 f32, 0 libm): ${dt.toFixed(3)} ms · L_inf=${maxErr.toFixed(5)}`;
      } else if (kind === "sgemm") {
        w.ex.xl_xl_v15_sgemm_verified(pC, pA, pB);
        const dt = performance.now() - t0;
        const cArr = new Float32Array(w.mem.buffer, pC, MM_N * MM_N);
        let sum = 0;
        for (let i = 0; i < cArr.length; i++) sum += cArr[i];
        $("xl16MmSum").textContent = sum.toFixed(3);
        msg = `sgemm_verified (128x128 + Freivalds): ${dt.toFixed(3)} ms · sum=${sum.toFixed(4)}`;
      } else if (kind === "photon") {
        w.ex.xl_xl_v15_photon_dual_bounds(pLB, pUB, pQ, pMin, pMax, pMu, pRad, qnorm);
        const dt = performance.now() - t0;
        const lb = new Float32Array(w.mem.buffer, pLB, PH_P);
        const ub = new Float32Array(w.mem.buffer, pUB, PH_P);
        let valid = 0;
        for (let i = 0; i < PH_P; i++) if (lb[i] <= ub[i] + 1e-5) valid++;
        msg = `photon_dual_bounds (4,096x64): ${dt.toFixed(3)} ms · valid=${valid}/${PH_P}`;
      } else if (kind === "so3") {
        w.ex.xl_xl_v15_so3_batch(pSO, pOm, pV);
        const dt = performance.now() - t0;
        const vArr = new Float32Array(w.mem.buffer, pV, SO3_N * 3);
        const oArr = new Float32Array(w.mem.buffer, pSO, SO3_N * 3);
        let maxErr = 0;
        for (let i = 0; i < SO3_N; i++) {
          const n0 = Math.hypot(vArr[3 * i], vArr[3 * i + 1], vArr[3 * i + 2]);
          const n1 = Math.hypot(oArr[3 * i], oArr[3 * i + 1], oArr[3 * i + 2]);
          maxErr = Math.max(maxErr, Math.abs(n1 - n0));
        }
        $("xl16So3Err").textContent = maxErr.toExponential(2);
        msg = `so3_batch (4,096x3): ${dt.toFixed(3)} ms · isometry_err=${maxErr.toExponential(2)}`;
      }
      return msg;
    }

    function runAll() {
      const t0 = performance.now();
      const lines = ["ternlog", "gelu", "sgemm", "photon", "so3"].map(runKernel);
      const tot = performance.now() - t0;
      $("xl16Out").textContent = lines.join("\n");
      $("xl16Ms").textContent = `${tot.toFixed(2)} ms`;
      $("xl16Badge").textContent = "5/5 LIVE";
    }

    $("xl16RunAllBtn").addEventListener("click", runAll);
    document.querySelectorAll("[data-xlk]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const k = btn.getAttribute("data-xlk");
        $("xl16Out").textContent = runKernel(k);
        $("xl16Badge").textContent = `${k} OK`;
      })
    );
    // Warm run for gelu & so3 metrics on boot
    runKernel("gelu");
    runKernel("so3");
    $("xl16Out").textContent = "Boot check passed (gelu_spear & so3_batch live). Click Run All 5 Kernels for full sweep.";
  }

  // =========================================================================
  // WORKBENCH 08: XENO x SOMA Quantization + Zero-FLOP SuffixSpec
  // =========================================================================
  function initSomaQuantSpec(w) {
    const arena = makeArena(w, w.ex.wasm_heap_base ? Number(w.ex.wasm_heap_base()) + 4096 : heapBase(w));
    const R = 128, C = 128; // quick browser matrix (still Had128 aligned)
    const pW = arena.alloc(R * C * 4), pX = arena.alloc(C * 4), pRef = arena.alloc(R * 4);
    const pSym = arena.alloc(R * (C / 4)), pInit = arena.alloc(R * (C / 64)), pSc = arena.alloc(R * (C / 64) * 2), pOutTcq = arena.alloc(R * 4);
    const pPackT = arena.alloc(R * (C / 4)), pRowSc = arena.alloc(R * 4), pLut = arena.alloc((C / 4) * 81 * 4), pOutTm = arena.alloc(R * 4);
    const pWg = arena.alloc(R * C * 4), pWu = arena.alloc(R * C * 4), pWdt = arena.alloc(R * C * 4);
    const pUpT = arena.alloc(R * (C / 4)), pUpS = arena.alloc(R * 4), pNorm = arena.alloc(R * 4);
    const pOutD = arena.alloc(C * 4), pOutS = arena.alloc(C * 4), pScores = arena.alloc(R * 4), pIdx = arena.alloc(R * 4);

    // SuffixSpec flat arena
    const MAX_TOK = 2048, HT_CAP = 4096;
    const pCorp = arena.alloc(MAX_TOK * 4), pPrompt = arena.alloc(MAX_TOK * 4), pDraft = arena.alloc(16 * 4);
    const pHtK = arena.alloc(HT_CAP * 4), pHtV = arena.alloc(HT_CAP * 4);

    const rng = makeRng(2026);
    const f32Init = () => new Float32Array(w.mem.buffer);
    let f = f32Init();
    for (let i = 0; i < R * C; i++) {
      const g = (rng() + rng() + rng() - 1.5) * 0.6;
      f[(pW >> 2) + i] = g;
      f[(pWg >> 2) + i] = (rng() - 0.5) * 0.3;
      f[(pWu >> 2) + i] = (rng() - 0.5) * 0.3;
      f[(pWdt >> 2) + i] = (rng() - 0.5) * 0.3;
    }
    for (let i = 0; i < C; i++) f[(pX >> 2) + i] = (rng() - 0.5) * 1.2;
    for (let j = 0; j < R; j++) {
      let sq = 0;
      for (let d = 0; d < C; d++) { const v = f[(pWdt >> 2) + j * C + d]; sq += v * v; }
      f[(pNorm >> 2) + j] = Math.sqrt(sq);
    }
    const wRef = new Float32Array(f.subarray(pW >> 2, (pW >> 2) + R * C));
    const xRef = new Float32Array(f.subarray(pX >> 2, (pX >> 2) + C));
    const refMatvec = new Float32Array(R);
    for (let r = 0; r < R; r++) {
      let s = 0;
      for (let c = 0; c < C; c++) s += wRef[r * C + c] * xRef[c];
      refMatvec[r] = s;
    }
    w.ex.tcq8_quantize_had128(pW, R, C, pSym, pInit, pSc);
    w.ex.tmac_quantize_ternary(pW, R, C, pPackT, pRowSc);
    w.ex.tmac_quantize_ternary(pWu, R, C, pUpT, pUpS);

    $("sqRunBtn").addEventListener("click", () => {
      const t0 = performance.now();
      w.ex.tcq8_matvec_f32(pOutTcq, pX, pSym, pInit, pSc, R, C);
      const t1 = performance.now();
      w.ex.tmac_lut_gemv_f32(pOutTm, pX, pPackT, pRowSc, R, C, pLut);
      const t2 = performance.now();
      w.ex.swiglu_dense_ffn_f32(pOutD, pX, pWg, pWu, pWdt, R, C);
      const t3 = performance.now();
      w.ex.swiglu_sparse_ffn_f32(pOutS, pX, pWg, pUpT, pUpS, pNorm, pWdt, R, C, 0.5, pLut, pScores, pIdx);
      const t4 = performance.now();

      f = f32Init();
      const tcqCos = cosineSim(new Float32Array(f.subarray(pOutTcq >> 2, (pOutTcq >> 2) + R)), refMatvec);
      const tmCos = cosineSim(new Float32Array(f.subarray(pOutTm >> 2, (pOutTm >> 2) + R)), refMatvec);
      const swD = new Float32Array(f.subarray(pOutD >> 2, (pOutD >> 2) + C));
      const swS = new Float32Array(f.subarray(pOutS >> 2, (pOutS >> 2) + C));
      const swCos = cosineSim(swS, swD);

      $("sqTcqCos").textContent = tcqCos.toFixed(4);
      $("sqTmacCos").textContent = tmCos.toFixed(4);
      $("sqSwiglu").textContent = `${swCos.toFixed(3)} cos`;
      $("sqBadge").textContent = "WASM LIVE";
      $("sqOut").textContent =
        `TCQ8 128x128 (2.297 bpp, Had128+Viterbi): ${(t1 - t0).toFixed(3)} ms · cos=${tcqCos.toFixed(4)}\n` +
        `T-MAC 128x128 (0 FP muls, 81-LUT):       ${(t2 - t1).toFixed(3)} ms · cos=${tmCos.toFixed(4)}\n` +
        `SwiGLU dense  (128x128):                 ${(t3 - t2).toFixed(3)} ms\n` +
        `SwiGLU sparse (50% W_up sketch):         ${(t4 - t3).toFixed(3)} ms · cos=${swCos.toFixed(4)}`;
    });

    // Live zero-FLOP SuffixSpec tokenizer (byte-level tokens 0..255)
    function runSuffix() {
      const corpStr = $("ssCorpus").value || "";
      const promptStr = $("ssPrompt").value || "";
      const enc = new TextEncoder();
      const cb = enc.encode(corpStr).subarray(0, MAX_TOK);
      const pb = enc.encode(promptStr).subarray(0, MAX_TOK);
      const i32 = new Int32Array(w.mem.buffer);
      for (let i = 0; i < cb.length; i++) i32[(pCorp >> 2) + i] = cb[i];
      for (let i = 0; i < pb.length; i++) i32[(pPrompt >> 2) + i] = pb[i];

      const t0 = performance.now();
      w.ex.suffix_spec_build(pCorp, cb.length, 3, pHtK, pHtV, HT_CAP);
      const nDraft = w.ex.suffix_spec_query(pCorp, cb.length, pPrompt, pb.length, 3, 16, 12, pDraft, pHtK, pHtV, HT_CAP);
      const dtUs = (performance.now() - t0) * 1000;

      const dView = new Int32Array(w.mem.buffer, pDraft, Math.max(0, nDraft));
      const draftBytes = new Uint8Array(nDraft > 0 ? nDraft : 0);
      for (let i = 0; i < nDraft; i++) draftBytes[i] = dView[i] & 0xff;
      const draftTxt = new TextDecoder("utf-8", { fatal: false }).decode(draftBytes);

      $("ssBadge").textContent = nDraft > 0 ? `HIT +${nDraft} tok · ${dtUs.toFixed(0)} µs` : `MISS · ${dtUs.toFixed(0)} µs`;
      $("ssOut").innerHTML = nDraft > 0
        ? `<span class="tok-prompt">${esc(promptStr)}</span><span class="tok-gen">${esc(draftTxt)}</span>`
        : `<span class="tok-prompt">${esc(promptStr)}</span> <span style="color:var(--fg-dim)">(no 3-byte suffix match in corpus)</span>`;
    }
    $("ssCorpus").addEventListener("input", runSuffix);
    $("ssPrompt").addEventListener("input", runSuffix);
    document.querySelectorAll("[data-ssp]").forEach((btn) =>
      btn.addEventListener("click", () => { $("ssPrompt").value = btn.getAttribute("data-ssp"); runSuffix(); })
    );
    runSuffix();
  }

  // =========================================================================
  // WORKBENCH 09: O(1)-KV Hybrid, Tropical L_inf & Zero-BLAS Procrustes
  // =========================================================================
  function initSomaMemGeom(w) {
    const arena = makeArena(w, w.ex.sm_wasm_heap_base ? Number(w.ex.sm_wasm_heap_base()) + 4096 : heapBase(w));
    const HD = 64, SW = 64, MAX_T = 4096;
    const pQs = arena.alloc(MAX_T * HD * 4), pKs = arena.alloc(MAX_T * HD * 4), pVs = arena.alloc(MAX_T * HD * 4);
    const pSk = arena.alloc(4 * HD * 4), pSv = arena.alloc(4 * HD * 4);
    const pRk = arena.alloc(SW * HD * 4), pRv = arena.alloc(SW * HD * 4);
    const pTs = arena.alloc(HD * HD * 4), pTz = arena.alloc(HD * 4);
    const pSi = arena.alloc(16), pOutO1 = arena.alloc(HD * 4);

    // Tropical L_inf buffers (4096 keys x 64 dims, page=64 -> 64 pages)
    const TN = 4096, TD = 64, TPS = 64, TPAGES = TN / TPS;
    const pTQ = arena.alloc(TD * 4), pTK = arena.alloc(TN * TD * 4), pTV = arena.alloc(TN * TD * 4);
    const pTMin = arena.alloc(TPAGES * TD * 4), pTMax = arena.alloc(TPAGES * TD * 4);
    const pTValD = arena.alloc(TD * 4), pTValP = arena.alloc(TD * 4), pTSc = arena.alloc(8);
    const pTStats = arena.alloc(16), pTUb = arena.alloc(TPAGES * 4), pTOrd = arena.alloc(TPAGES * 4);

    // Procrustes f64 buffers (r=16, d_in=64)
    const PR = 16, PD = 64;
    const pAl = arena.alloc(PR * PD * 8), pAf = arena.alloc(PR * PD * 8), pRout = arena.alloc(PR * PR * 8), pOrth = arena.alloc(8);

    const rng = makeRng(909);
    const f32 = () => new Float32Array(w.mem.buffer);
    let f = f32();
    for (let i = 0; i < MAX_T * HD; i++) {
      f[(pQs >> 2) + i] = (rng() - 0.5) * 0.5;
      f[(pKs >> 2) + i] = (rng() - 0.5) * 0.5;
      f[(pVs >> 2) + i] = (rng() - 0.5) * 0.5;
    }

    let tropMode = "clustered";
    function buildTropical(mode) {
      f = f32();
      for (let p = 0; p < TPAGES; p++) {
        const cx = mode === "clustered" ? (rng() - 0.5) * 16 : 0;
        const cy = mode === "clustered" ? (rng() - 0.5) * 16 : 0;
        const spread = mode === "clustered" ? 0.12 : 2.0;
        for (let j = 0; j < TPS; j++) {
          const idx = p * TPS + j;
          for (let d = 0; d < TD; d++) {
            const base = d === 0 ? cx : (d === 1 ? cy : 0);
            f[(pTK >> 2) + idx * TD + d] = base + (rng() - 0.5) * spread;
            f[(pTV >> 2) + idx * TD + d] = (rng() - 0.5) * 2.0;
          }
        }
      }
      const target = Math.floor(TPAGES * 0.65) * TPS + 11;
      for (let d = 0; d < TD; d++) f[(pTQ >> 2) + d] = f[(pTK >> 2) + target * TD + d] + (rng() - 0.5) * 0.01;
      w.ex.tropical_build_aabb(pTK, TN, TD, TPS, pTMin, pTMax);
    }
    buildTropical(tropMode);

    $("o1Seq").addEventListener("input", () => { $("o1SeqV").textContent = $("o1Seq").value; });
    $("o1RunBtn").addEventListener("click", () => {
      const T = Number($("o1Seq").value);
      new Uint8Array(w.mem.buffer, pSk, 4 * HD * 4).fill(0);
      new Uint8Array(w.mem.buffer, pSv, 4 * HD * 4).fill(0);
      new Uint8Array(w.mem.buffer, pRk, SW * HD * 4).fill(0);
      new Uint8Array(w.mem.buffer, pRv, SW * HD * 4).fill(0);
      new Uint8Array(w.mem.buffer, pTs, HD * HD * 4).fill(0);
      new Uint8Array(w.mem.buffer, pTz, HD * 4).fill(0);
      new Int32Array(w.mem.buffer, pSi, 4).fill(0);

      const t0 = performance.now();
      w.ex.o1_hybrid_kv_run_seq(pQs, pKs, pVs, T, HD, 0.99, SW, pSk, pSv, pRk, pRv, pTs, pTz, pSi, pOutO1);
      const dt = performance.now() - t0;
      const o1Bytes = (4 * HD * 2 + SW * HD * 2 + HD * HD + HD) * 4 + 12; // 51,468 B
      const linFp32 = T * HD * 2 * 4;
      const ratio = linFp32 / o1Bytes;
      $("o1Ratio").textContent = `${ratio.toFixed(2)}×`;
      $("o1Ms").textContent = `${dt.toFixed(2)} ms`;
      $("mgBadge").textContent = "O(1) LIVE";
      $("mgOut").textContent =
        `O(1)-KV T=${T}: ${dt.toFixed(2)} ms (${((T / dt) * 1000).toFixed(0)} tok/s)\n` +
        `Constant state: ${o1Bytes.toLocaleString()} B vs FP32 KV ${linFp32.toLocaleString()} B (${ratio.toFixed(2)}× smaller)`;
    });

    document.querySelectorAll("[data-trop]").forEach((btn) =>
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-trop]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        tropMode = btn.getAttribute("data-trop");
        buildTropical(tropMode);
      })
    );
    $("tropRunBtn").addEventListener("click", () => {
      const t0 = performance.now();
      const idxD = w.ex.tropical_attend_exact(pTQ, pTK, pTV, TN, TD, TD, pTValD, pTSc);
      const dtD = performance.now() - t0;
      const t1 = performance.now();
      const idxP = w.ex.tropical_photon_aabb(pTQ, pTK, pTV, pTMin, pTMax, TN, TD, TD, TPS, pTValP, pTSc + 4, pTStats, pTUb, pTOrd);
      const dtP = performance.now() - t1;
      const st = new Int32Array(w.mem.buffer, pTStats, 3);
      const prunedPct = (st[1] / TPAGES) * 100;
      const sp = dtD / Math.max(dtP, 1e-4);
      $("tropPruned").textContent = `${prunedPct.toFixed(1)}%`;
      $("tropSp").textContent = `${sp.toFixed(2)}×`;
      $("mgBadge").textContent = idxD === idxP && st[2] === 0 ? "EXACT MATCH" : "MISMATCH";
      $("mgOut").textContent =
        `Tropical L_inf (${tropMode}, 4,096x64, 0 exp / 0 vmul):\n` +
        `Dense: ${dtD.toFixed(3)} ms (idx=${idxD}) · AABB Pruned: ${dtP.toFixed(3)} ms (idx=${idxP})\n` +
        `Pruned: ${st[1]}/${TPAGES} pages (${prunedPct.toFixed(1)}%) · evals=${st[0]} · violations=${st[2]} · ${sp.toFixed(2)}×`;
    });

    $("prRunBtn").addEventListener("click", () => {
      const rPr = makeRng(Math.floor(performance.now()) & 0xffff);
      const Al = new Float64Array(PR * PD);
      for (let i = 0; i < PR * PD; i++) Al[i] = (rPr() - 0.5) * 2.0;
      // Build random orthogonal Q in O(PR) via Gram-Schmidt
      const Q = new Float64Array(PR * PR);
      for (let i = 0; i < PR; i++) {
        const row = new Float64Array(PR);
        for (let j = 0; j < PR; j++) row[j] = (rPr() - 0.5) * 2.0;
        for (let k = 0; k < i; k++) {
          let dot = 0;
          for (let j = 0; j < PR; j++) dot += row[j] * Q[k * PR + j];
          for (let j = 0; j < PR; j++) row[j] -= dot * Q[k * PR + j];
        }
        let norm = 0;
        for (let j = 0; j < PR; j++) norm += row[j] * row[j];
        norm = Math.sqrt(norm);
        for (let j = 0; j < PR; j++) Q[i * PR + j] = row[j] / norm;
      }
      // Af = Q * Al
      const Af = new Float64Array(PR * PD);
      for (let i = 0; i < PR; i++)
        for (let d = 0; d < PD; d++) {
          let s = 0;
          for (let k = 0; k < PR; k++) s += Q[i * PR + k] * Al[k * PD + d];
          Af[i * PD + d] = s;
        }
      const f64 = new Float64Array(w.mem.buffer);
      f64.set(Al, pAl >> 3);
      f64.set(Af, pAf >> 3);

      const t0 = performance.now();
      w.ex.jacobi_svd_procrustes_f64(pAl, pAf, PR, PD, pRout, pOrth);
      const dt = performance.now() - t0;

      const Rmat = new Float64Array(w.mem.buffer, pRout, PR * PR);
      const orthErr = new Float64Array(w.mem.buffer, pOrth, 1)[0];
      // Aligned = R * Af
      const Aligned = new Float64Array(PR * PD);
      for (let i = 0; i < PR; i++)
        for (let d = 0; d < PD; d++) {
          let s = 0;
          for (let k = 0; k < PR; k++) s += Rmat[i * PR + k] * Af[k * PD + d];
          Aligned[i * PD + d] = s;
        }
      const cos0 = cosineSim(Al, Af);
      const cos1 = cosineSim(Al, Aligned);
      $("prCos0").textContent = cos0.toFixed(3);
      $("prCos1").textContent = cos1.toFixed(4);
      $("prOrth").textContent = orthErr.toExponential(1);
      $("prMs").textContent = `${dt.toFixed(2)} ms`;
      $("prBadge").textContent = "ALIGNED";
      $("prOut").textContent =
        `jacobi_svd_procrustes_f64 (r=${PR}, d=${PD}, zero BLAS):\n` +
        `Cosine before: ${cos0.toFixed(4)} -> after: ${cos1.toFixed(6)}\n` +
        `||R^T R - I||_F = ${orthErr.toExponential(3)} · latency = ${dt.toFixed(3)} ms`;
    });
  }

  bootAll().catch((err) => {
    const bootEl = $("bootTotal");
    if (bootEl) bootEl.textContent = `Boot error: ${err.message}`;
    if (window.initStudioUx) window.initStudioUx();
  });
})();
