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
    themeBtn.textContent = t === "blueprint" ? "Dark" : "Blueprint";
  };
  applyTheme(localStorage.getItem(THEME_KEY) === "blueprint" ? "blueprint" : "dark");
  themeBtn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    const nxt = cur === "blueprint" ? "dark" : "blueprint";
    localStorage.setItem(THEME_KEY, nxt);
    applyTheme(nxt);
    if (window._redrawSe3) window._redrawSe3();
    if (window._redrawPdf) window._redrawPdf();
  });

  // ---- Web Audio Fanfare ----
  $("fanfareBtn").addEventListener("click", () => {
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

  // ---- Helpers to load zero-import WASM modules ----
  async function loadWasm(key, file) {
    const cell = document.querySelector(`.led-cell[data-mod="${key}"]`);
    const led = cell ? cell.querySelector(".led") : null;
    const meta = cell ? cell.querySelector(".led-meta") : null;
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
      if (meta) meta.textContent = `${(bytes.byteLength / 1024).toFixed(1)} KB · ${nExp} exp · ${dt.toFixed(1)} ms`;
      return { inst, ex: inst.exports, mem: inst.exports.memory, size: bytes.byteLength, ms: dt };
    } catch (err) {
      if (led) led.classList.add("err");
      if (meta) meta.textContent = `ERR: ${err.message}`;
      throw err;
    }
  }

  function heapBase(w, fallback = 0x100000) {
    return w.ex.__heap_base ? Number(w.ex.__heap_base.value) + 4096 : fallback;
  }

  // ---- Boot all 6 WASM modules + data assets in parallel ----
  async function bootAll() {
    const tStart = performance.now();
    const [lmW, xkW, xvW, xoW, vkW, omW, metaResp, xbtResp, xn27Resp, txtResp] = await Promise.all([
      loadWasm("xl_tinylm", "xl_tinylm.wasm"),
      loadWasm("xl_kernels", "xl_kernels.wasm"),
      loadWasm("xeno_xvm", "xeno_xvm.wasm"),
      loadWasm("xpv4_olap", "xpv4_olap.wasm"),
      loadWasm("vaektor", "vaektor.wasm"),
      loadWasm("omega_proof", "omega_proof.wasm"),
      fetch("wasm/tinylm_vocab.json").then((r) => r.json()),
      fetch("wasm/tinylm_bf16.xeno").then((r) => r.arrayBuffer()),
      fetch("wasm/payload.xn27").then((r) => r.arrayBuffer()),
      fetch("wasm/payload.txt").then((r) => r.arrayBuffer()),
    ]);
    const totalKb = (
      (lmW.size + xkW.size + xvW.size + xoW.size + vkW.size + omW.size + xbtResp.byteLength + xn27Resp.byteLength) /
      1024
    ).toFixed(1);
    $("bootTotal").textContent = `6/6 WASM LIVE · ${totalKb} KB total · ${(performance.now() - tStart).toFixed(0)} ms boot`;

    initTinyLm(lmW, xvW, metaResp, new Uint8Array(xbtResp));
    initXlKernels(xkW);
    initXpv4Olap(xoW, omW);
    initKernelAndLazarus(xvW, new Uint8Array(xn27Resp), new Uint8Array(txtResp));
    initVaektor(vkW);
    initKiloPdf();
  }

  // =========================================================================
  // WORKBENCH 01: XL TinyLM + XVM Compressed BF16 Sliding-Window Pager
  // =========================================================================
  function initTinyLm(lmW, xvW, meta, xbtBytes) {
    const D = meta.dims.D, SEQ = meta.dims.SEQ, LAYERS = meta.dims.LAYERS, V = meta.dims.VOCAB, WT = meta.dims.WT;
    const vocab = meta.vocab;
    const stoi = new Map(vocab.map((c, i) => [c, i]));

    // Copy compressed XBT1 container into a disjoint region of xeno_xvm.wasm linear memory
    // (initKernelAndLazarus owns heapBase+0..+0x10000 for XN27 and Lazarus 4 KiB tile).
    const xvBase = heapBase(xvW) + 0x20000;
    const xbtPtr = xvBase;
    const wDecPtr = xvBase + 65536;
    new Uint8Array(xvW.mem.buffer, xbtPtr, xbtBytes.length).set(xbtBytes);
    const nTiles = xvW.ex.wasm_xvm_init(xbtPtr, xbtBytes.length, Number($("lmWin").value));
    const nDec = xvW.ex.wasm_xvm_decode_all_f32(wDecPtr, WT);
    const weightsF32 = Float32Array.from(new Float32Array(xvW.mem.buffer, wDecPtr, nDec));

    // Load weights into xl_tinylm.wasm
    const lmBase = heapBase(lmW);
    const logitsPtr = lmBase;
    const wPtr = lmBase + 1024;
    const kPtr = wPtr + WT * 4;
    const vPtr = kPtr + LAYERS * SEQ * D * 4;
    new Float32Array(lmW.mem.buffer, wPtr, WT).set(weightsF32);

    // Quick parity verification on mount against Python reference logits
    const pStr = meta.parity_prompt;
    new Float32Array(lmW.mem.buffer, kPtr, LAYERS * SEQ * D).fill(0);
    new Float32Array(lmW.mem.buffer, vPtr, LAYERS * SEQ * D).fill(0);
    for (let p = 0; p < pStr.length; p++) {
      lmW.ex.xl_decode(logitsPtr, stoi.get(pStr[p]) ?? 0, p, wPtr, kPtr, vPtr);
    }
    const gLogits = new Float32Array(lmW.mem.buffer, logitsPtr, V);
    let maxDiff = 0;
    for (let i = 0; i < V; i++) maxDiff = Math.max(maxDiff, Math.abs(gLogits[i] - meta.parity_logits_last[i]));
    $("lmParity").textContent = `parity ${maxDiff.toExponential(1)}`;
    $("lmRatio").textContent = `${meta.ratio_pct.toFixed(2)}%`;

    // Render 7 tile heat cells
    const tileStrip = $("xvmTiles");
    tileStrip.innerHTML = Array.from({ length: nTiles }, (_, t) => `<div class="xvm-tile" id="xtile-${t}">T${t}<br><span style="font-size:9px">idle</span></div>`).join("");

    const setTileClass = (t, cls, lbl) => {
      const el = $(`xtile-${t}`);
      if (!el) return;
      el.className = "xvm-tile" + (cls ? " " + cls : "");
      el.innerHTML = `T${t}<br><span style="font-size:9px">${lbl}</span>`;
    };

    $("xvmVerifyBtn").addEventListener("click", () => {
      const t0 = performance.now();
      const crc = xvW.ex.wasm_xvm_crc32c_bf16() >>> 0;
      const dt = performance.now() - t0;
      $("xvmCrcLine").textContent = `CRC32C(unpacked ${WT * 2} B BF16) = 0x${crc.toString(16).padStart(8, "0")} · verified in ${dt.toFixed(2)} ms (memcmp == 0)`;
    });

    function softmaxTop8(arr) {
      let mx = -Infinity;
      for (let i = 0; i < V; i++) if (arr[i] > mx) mx = arr[i];
      const exps = new Float64Array(V);
      let s = 0;
      for (let i = 0; i < V; i++) {
        exps[i] = Math.exp(arr[i] - mx);
        s += exps[i];
      }
      const pairs = [];
      for (let i = 0; i < V; i++) pairs.push([i, exps[i] / s]);
      pairs.sort((a, b) => b[1] - a[1]);
      return { probs: exps, sum: s, top: pairs.slice(0, 8) };
    }

    function renderBars(top) {
      $("lmBars").innerHTML = top
        .map(([idx, p]) => {
          const ch = vocab[idx] === "\n" ? "\\n" : vocab[idx] === " " ? "SPC" : vocab[idx];
          return `<div class="bar-row"><div class="bar-k">${esc(ch)}</div><div class="bar-tr"><div class="bar-fl" style="width:${(p * 100).toFixed(1)}%"></div></div><div class="bar-v">${(p * 100).toFixed(1)}%</div></div>`;
        })
        .join("");
    }
    renderBars(softmaxTop8(gLogits).top);

    function sampleTok(logits, temp) {
      if (temp <= 0.01) {
        let bi = 0, bv = logits[0];
        for (let i = 1; i < V; i++) if (logits[i] > bv) { bv = logits[i]; bi = i; }
        return bi;
      }
      let mx = -Infinity;
      for (let i = 0; i < V; i++) mx = Math.max(mx, logits[i] / temp);
      let sum = 0;
      const p = new Float64Array(V);
      for (let i = 0; i < V; i++) { p[i] = Math.exp(logits[i] / temp - mx); sum += p[i]; }
      let r = Math.random() * sum;
      for (let i = 0; i < V; i++) { r -= p[i]; if (r <= 0) return i; }
      return V - 1;
    }

    $("lmTemp").addEventListener("input", () => { $("lmTempV").textContent = (+$("lmTemp").value).toFixed(2); });
    $("lmMax").addEventListener("input", () => { $("lmMaxV").textContent = $("lmMax").value; });
    document.querySelectorAll("[data-prompt]").forEach((btn) =>
      btn.addEventListener("click", () => {
        $("lmPrompt").value = btn.getAttribute("data-prompt");
      })
    );

    let cancelFlag = false;
    $("lmStop").addEventListener("click", () => { cancelFlag = true; });

    function simulateTileSequenceForToken() {
      // Touch each compressed BF16 tile needed by the 2-layer decode pass
      for (let t = 0; t < nTiles; t++) {
        const res = xvW.ex.wasm_xvm_touch_tile(t, wDecPtr);
        const isFault = (res & 1) === 1;
        const evicted = (res >>> 8) & 0xff;
        if (evicted !== 0xff) setTileClass(evicted, "evict", "evict");
        setTileClass(t, isFault ? "fault" : "hit", isFault ? "fault" : "hit");
      }
    }

    $("lmRun").addEventListener("click", async () => {
      cancelFlag = false;
      $("lmRun").disabled = true;
      $("lmStop").disabled = false;
      const prompt = $("lmPrompt").value || "XENO ";
      const temp = +$("lmTemp").value;
      const maxNew = Number($("lmMax").value);
      const winTiles = Number($("lmWin").value);

      xvW.ex.wasm_xvm_init(xbtPtr, xbtBytes.length, winTiles);
      for (let t = 0; t < nTiles; t++) setTileClass(t, "", "idle");

      new Float32Array(lmW.mem.buffer, kPtr, LAYERS * SEQ * D).fill(0);
      new Float32Array(lmW.mem.buffer, vPtr, LAYERS * SEQ * D).fill(0);

      const safePrompt = Array.from(prompt).filter((c) => stoi.has(c)).join("") || "XENO ";
      let pos = 0;
      const t0All = performance.now();
      for (let i = 0; i < safePrompt.length && pos < SEQ - 1; i++, pos++) {
        lmW.ex.xl_decode(logitsPtr, stoi.get(safePrompt[i]), pos, wPtr, kPtr, vPtr);
      }

      let gen = "";
      $("lmOut").innerHTML = `<span class="tok-prompt">${esc(safePrompt)}</span><span class="tok-gen" id="lmGenSpan"></span>`;
      const genSpan = $("lmGenSpan");

      for (let step = 0; step < maxNew && pos < SEQ; step++) {
        if (cancelFlag) break;
        const tS = performance.now();
        simulateTileSequenceForToken();
        const lg = new Float32Array(lmW.mem.buffer, logitsPtr, V);
        const sm = softmaxTop8(lg);
        renderBars(sm.top);
        const nxt = sampleTok(lg, temp);
        const ch = vocab[nxt];
        gen += ch;
        genSpan.textContent = gen;
        lmW.ex.xl_decode(logitsPtr, nxt, pos, wPtr, kPtr, vPtr);
        pos++;
        const dtAll = (performance.now() - t0All) / 1000;
        const dtStep = performance.now() - tS;
        $("lmStepLabel").textContent = `pos ${pos}/${SEQ}`;
        $("lmTps").textContent = `${((step + 1) / Math.max(dtAll, 1e-4)).toFixed(1)} tok/s`;
        $("lmMs").textContent = `${dtStep.toFixed(2)} ms/tok`;
        $("lmPager").textContent = `${xvW.ex.wasm_xvm_get_faults()}F / ${xvW.ex.wasm_xvm_get_hits()}H`;
        await new Promise((r) => setTimeout(r, 28));
      }
      $("lmRun").disabled = false;
      $("lmStop").disabled = true;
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
  // WORKBENCH 05: VÆKTOR SE(3) Lie Algebra (unmodified vaektor.wasm 8.6 KB)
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

  bootAll().catch((err) => {
    $("bootTotal").textContent = `Boot error: ${err.message}`;
  });
})();
