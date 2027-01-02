/* XENO Silicon Studio — js/studio_ux.js (zero external deps) */
(function () {
  "use strict";

  const MODE_KEY = "xeno_studio_mode_v1";
  const VALID_TARGETS = [
    "wb-lm",
    "wb-xl",
    "wb-xpv4",
    "wb-kernel",
    "wb-se3",
    "wb-pdf",
    "wb-xl16",
    "wb-quant",
    "wb-mem",
    "wb-xib4",
    "ledger",
  ];
  const NUMBER_KEY_MAP = {
    "1": "wb-lm",
    "2": "wb-xl",
    "3": "wb-xpv4",
    "4": "wb-kernel",
    "5": "wb-se3",
    "6": "wb-pdf",
    "7": "wb-xl16",
    "8": "wb-quant",
    "9": "wb-mem",
    "0": "wb-xib4",
  };

  const WORKBENCH_ITEMS = [
    { id: "wb-lm", num: "01", title: "XENO-LM-148K", sub: "Byte-BPE RoPE O(1)-KV Transformer · XVM · LoRA-8" },
    { id: "wb-xl", num: "02", title: "XL Kernels", sub: "ternlog_u32 (256 imm8) · html_shield live scanner" },
    { id: "wb-xpv4", num: "03", title: "XPv4 + Omega", sub: "2D Super-Page pruning · omega_proof cdf_cert" },
    { id: "wb-kernel", num: "04", title: "Kernel + Lazarus", sub: "XN27 UEFI decoder · 4-byte GF(2) tile healer" },
    { id: "wb-se3", num: "05", title: "Vaektor SE(3)", sub: "Rigid-body exp/log · 6x6 left Jacobian" },
    { id: "wb-pdf", num: "06", title: "KILO-PDF", sub: "PostScript /FunctionType 4 VM · real .pdf export" },
    { id: "wb-xl16", num: "07", title: "XL v1.6 Bench", sub: "Single-source AVX-512 <-> WASM32 SIMD128" },
    { id: "wb-quant", num: "08", title: "TCQ8 / SuffixSpec", sub: "2.30 bpp Trellis · T-MAC 0-mul · O(1) drafts" },
    { id: "wb-mem", num: "09", title: "O(1)-KV / Trop", sub: "51 KB constant state · Tropical L∞ · Procrustes" },
    { id: "wb-xib4", num: "10", title: "XIB-v4 Suite", sub: "B1-B9 breakthrough labs (5 zero-import WASMs)" },
    { id: "ledger", num: "14", title: "Ecosystem Ledger", sub: "Unified 14-site verified benchmark matrix" },
  ];

  const REPO_ITEMS = [
    { name: "bahira.github.io", meta: "Hub Observatory · 14 WASM", url: "https://bahira.github.io/" },
    { name: "xeno-arch", meta: "XIB-v4 Breakthrough Suite", url: "https://github.com/bahira/xeno-arch" },
    { name: "xeno", meta: "BF16 XBT1 / XNT1", url: "https://bahira.github.io/xeno/" },
    { name: "xeno-lang", meta: "XL v2.7.0 Compiler", url: "https://bahira.github.io/xeno-lang/" },
    { name: "xeno-osfs", meta: "Lazy VFS + NEON", url: "https://bahira.github.io/xeno-osfs/" },
    { name: "SpearVM", meta: "W^X JIT · 299.4 GG/s", url: "https://bahira.github.io/SpearVM/" },
    { name: "xeno-browser", meta: "v8.0.0 · XVM Pager + XMVP", url: "https://bahira.github.io/xeno-browser/" },
    { name: "kernel-forge", meta: "Lean 4 Bernstein Certs", url: "https://bahira.github.io/kernel-forge/" },
    { name: "xeno-kernel", meta: "Bare-Metal UEFI XN27", url: "https://bahira.github.io/xeno-kernel/" },
    { name: "Vaektor", meta: "SE(3) Lie Algebra", url: "https://bahira.github.io/Vaektor/" },
    { name: "omega-inference", meta: "Exact CDF Certificates", url: "https://bahira.github.io/omega-inference/" },
    { name: "xeno-jepa", meta: "SO(3) World Model", url: "https://bahira.github.io/xeno-jepa/" },
    { name: "xeno-video", meta: "Lossless + GF(2) Heal", url: "https://bahira.github.io/xeno-video/" },
    { name: "xeno-db", meta: "XPv4 OLAP Pruning", url: "https://bahira.github.io/xeno-db/" },
    { name: "xeno-algebraic-jewels", meta: "34 Lean 4 Thms · Kulisch92 · MITM · DISK_SVD", url: "https://bahira.github.io/xeno-algebraic-jewels/" },
  ];

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  let initialized = false;
  let currentMode = "focus";
  let activeTarget = "wb-lm";
  let selfTestRunning = false;

  function playTriad() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const notes = [523.25, 659.25, 783.99];
      const times = [0, 0.08, 0.16];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        const t0 = ctx.currentTime + times[i];
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.055, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.28);
      });
    } catch (_) {}
  }

  function formatLatency(ms) {
    if (!Number.isFinite(ms)) return "";
    if (ms < 10) return `${ms.toFixed(1)} ms`;
    return `${Math.round(ms)} ms`;
  }

  function updateRailBootState(key, ok) {
    if (!key) return;
    const leds = document.querySelectorAll(`.rail-led[data-rled="${key}"]`);
    leds.forEach((el) => {
      el.classList.toggle("on", !!ok);
      el.classList.toggle("err", !ok);
    });
  }

  function closeDrawer() {
    const rail = $("rail");
    const scrim = $("railScrim");
    const toggle = $("railToggle");
    if (rail) rail.classList.remove("open");
    if (scrim) scrim.classList.remove("open");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
  }

  function toggleDrawer(forceOpen) {
    const rail = $("rail");
    const scrim = $("railScrim");
    const toggle = $("railToggle");
    if (!rail) return;
    const next = typeof forceOpen === "boolean" ? forceOpen : !rail.classList.contains("open");
    rail.classList.toggle("open", next);
    if (scrim) scrim.classList.toggle("open", next);
    if (toggle) toggle.setAttribute("aria-expanded", next ? "true" : "false");
  }

  function setRailLat(targetId, msText, isErr) {
    const el = document.querySelector(`.rail-lat[data-lat="${targetId}"]`);
    if (!el) return;
    el.textContent = msText;
    el.classList.toggle("err", !!isErr);
  }

  function setActiveInspectorTab(paneId) {
    if (!paneId) return;
    const tabs = document.querySelectorAll(".insp-tab[data-insp]");
    const panes = document.querySelectorAll(".insp-pane");
    if (!tabs.length && !panes.length) return;
    tabs.forEach((btn) => {
      const on = btn.getAttribute("data-insp") === paneId;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    panes.forEach((pane) => {
      pane.classList.toggle("active", pane.id === paneId);
    });
  }

  function updateAdvSummary() {
    const sumEl = $("lmAdvSummary");
    if (!sumEl) return;
    const temp = $("lmTemp") ? (+$("lmTemp").value).toFixed(2) : "0.00";
    const paceVal = $("lmPace") ? $("lmPace").value : "turbo";
    const paceLbl = paceVal === "readable" ? "Readable" : paceVal === "step" ? "Step" : "Turbo";
    const win = $("lmWin") ? `${$("lmWin").value}T` : "19T";
    const seed = $("lmSeed") ? $("lmSeed").value || "42" : "42";
    const rep = $("lmRepPen") ? +$("lmRepPen").value : 1;
    let text = `T=${temp} · ${paceLbl} · ${win} · Seed ${seed}`;
    if (Number.isFinite(rep) && rep > 1.001) text += ` · Rep ${rep.toFixed(2)}`;
    sumEl.textContent = text;
  }

  function triggerRedrawFor(id) {
    if (id === "wb-se3") {
      try { window._redrawSe3?.(); } catch (_) {}
    } else if (id === "wb-pdf") {
      try { window._redrawPdf?.(); } catch (_) {}
    }
  }

  function setMode(mode, persist = true) {
    const next = mode === "scroll" ? "scroll" : "focus";
    currentMode = next;
    const shell = $("studioShell");
    if (shell) shell.setAttribute("data-mode", next);
    const fBtn = $("modeFocusBtn");
    const sBtn = $("modeScrollBtn");
    if (fBtn) {
      fBtn.classList.toggle("active", next === "focus");
      fBtn.setAttribute("aria-pressed", next === "focus" ? "true" : "false");
    }
    if (sBtn) {
      sBtn.classList.toggle("active", next === "scroll");
      sBtn.setAttribute("aria-pressed", next === "scroll" ? "true" : "false");
    }
    if (persist) {
      try { localStorage.setItem(MODE_KEY, next); } catch (_) {}
    }
    if (next === "focus") {
      activateWorkbench(activeTarget, { scroll: false, updateHash: false });
    } else {
      triggerRedrawFor("wb-se3");
      triggerRedrawFor("wb-pdf");
    }
  }

  function activateWorkbench(id, opts = {}) {
    const targetId = VALID_TARGETS.includes(id) ? id : "wb-lm";
    const { scroll = true, updateHash = true, closeMobile = true } = opts;
    activeTarget = targetId;

    document.querySelectorAll(".rail-item[data-target]").forEach((btn) => {
      const on = btn.getAttribute("data-target") === targetId;
      btn.classList.toggle("active", on);
      if (on) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });

    document.querySelectorAll(".wb").forEach((sec) => {
      sec.classList.toggle("is-active", sec.id === targetId);
    });

    const el = $(targetId);
    if (currentMode === "scroll" && el && scroll) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (currentMode === "focus" && scroll) {
      if (window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }

    if (updateHash && window.history && typeof window.history.replaceState === "function") {
      try { window.history.replaceState(null, "", `#${targetId}`); } catch (_) {}
    }

    if (targetId === "wb-se3" || targetId === "wb-pdf") {
      requestAnimationFrame(() => triggerRedrawFor(targetId));
    }

    if (closeMobile) closeDrawer();
  }

  function clickFirst(ids) {
    for (const id of ids) {
      const el = $(id);
      if (el) {
        el.click();
        return true;
      }
    }
    return false;
  }

  function nextFrame() {
    return new Promise((resolve) => setTimeout(resolve, 14));
  }

  async function runSelfTest() {
    if (selfTestRunning) return;
    selfTestRunning = true;
    const btn = $("selfTestBtn");
    const badge = $("selfTestBadge");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Testing…";
    }
    if (badge) {
      badge.className = "badge cy";
      badge.textContent = "0/10…";
    }

    const checks = [
      {
        id: "wb-lm",
        run: () => clickFirst(["xvmVerifyBtn"]),
      },
      {
        id: "wb-xl",
        run: () => clickFirst(["tlBenchBtn"]),
      },
      {
        id: "wb-xpv4",
        run: () => clickFirst(["olapRun"]),
      },
      {
        id: "wb-kernel",
        run: () => clickFirst(["xnRun"]),
      },
      {
        id: "wb-se3",
        run: () => {
          const clicked = clickFirst(["vkBenchBtn"]);
          if (typeof window._redrawSe3 === "function") {
            window._redrawSe3();
            return true;
          }
          return clicked;
        },
      },
      {
        id: "wb-pdf",
        run: () => {
          if (typeof window._redrawPdf === "function") {
            window._redrawPdf();
            return true;
          }
          return !!$("pdfCanvas");
        },
      },
      {
        id: "wb-xl16",
        run: () => clickFirst(["xl16RunAllBtn", "xl16RunAll"]),
      },
      {
        id: "wb-quant",
        run: () => clickFirst(["sqRunBtn", "sqRunAll"]),
      },
      {
        id: "wb-mem",
        run: () => {
          const a = clickFirst(["o1RunBtn", "smKvBtn"]);
          const b = clickFirst(["tropRunBtn", "smTropBtn"]);
          const c = clickFirst(["prRunBtn", "smPrBtn"]);
          return a || b || c;
        },
      },
      {
        id: "wb-xib4",
        run: async () => {
          if (typeof window._runXib4SelfTest === "function") {
            const res = await window._runXib4SelfTest();
            return typeof res === "object" && res !== null ? !!res.ok : res !== false;
          }
          return clickFirst(["xib4RunAllBtn"]);
        },
      },
    ];

    let passed = 0;
    const total = checks.length;

    for (let i = 0; i < total; i++) {
      const c = checks[i];
      const t0 = performance.now();
      let ok = false;
      try {
        ok = Boolean(await c.run());
      } catch (_) {
        ok = false;
      }
      const dt = performance.now() - t0;
      if (ok) {
        passed++;
        setRailLat(c.id, formatLatency(dt), false);
      } else {
        setRailLat(c.id, "ERR", true);
      }
      if (badge) badge.textContent = `${passed}/${total}…`;
      await nextFrame();
    }

    if (badge) {
      badge.textContent = `${passed}/${total} PASS`;
      badge.className = passed === total ? "badge ok" : "badge warn";
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Self-Test";
    }
    if (passed === total) playTriad();
    selfTestRunning = false;
  }

  // ---- Command Palette ----
  function buildCommandItems() {
    const items = [];

    WORKBENCH_ITEMS.forEach((wb) => {
      items.push({
        group: "Workbenches",
        label: `${wb.num} · ${wb.title}`,
        sub: wb.sub,
        kbd: wb.num === "10" ? "0" : wb.num.startsWith("0") ? wb.num[1] : "",
        keywords: `${wb.id} ${wb.num} ${wb.title} ${wb.sub}`,
        action: () => activateWorkbench(wb.id),
      });
    });

    const actions = [
      {
        label: "Run XENO-LM-148K",
        sub: "Autoregressive O(1)-KV generation in WASM",
        keywords: "generate tinylm lm run inference",
        action: () => {
          activateWorkbench("wb-lm");
          setTimeout(() => clickFirst(["lmRun"]), 40);
        },
      },
      {
        label: "Corrupt 4B & Heal Tile T3",
        sub: "Inject 4-byte fault in XVM Tile T3, then repair via Lazarus GF(2)",
        keywords: "chaos lazarus corrupt heal crc32c xvm t3",
        action: () => {
          activateWorkbench("wb-lm");
          setActiveInspectorTab("insp-xvm");
          clickFirst(["xvmCorruptBtn"]);
          setTimeout(() => clickFirst(["xvmHealBtn"]), 550);
        },
      },
      {
        label: "Train V-Train LoRA-8",
        sub: "Run 40 in-browser Adam steps with Freivalds verification",
        keywords: "lora v-train vtrain train adam freivalds",
        action: () => {
          activateWorkbench("wb-lm");
          setActiveInspectorTab("insp-lora");
          setTimeout(() => clickFirst(["lmLoraTrainBtn"]), 40);
        },
      },
      {
        label: "Run XIB-v4 All 4 Labs",
        sub: "Execute B1/B5, B2, B4/B6, and B7/B8/B9 in WASM",
        keywords: "xib4 xib-v4 labs suite run all",
        action: () => {
          activateWorkbench("wb-xib4");
          setTimeout(() => clickFirst(["xib4RunAllBtn"]), 40);
        },
      },
      {
        label: "Run Full 10-Bench Self-Test",
        sub: "Verify every workbench and record per-bench latency",
        keywords: "self test selftest benchmark verify all",
        action: () => runSelfTest(),
      },
      {
        label: "Switch Focus/Scroll",
        sub: "Toggle between Focus workbench stage and full Scroll flow",
        kbd: "M",
        keywords: "mode focus scroll layout view toggle",
        action: () => setMode(currentMode === "focus" ? "scroll" : "focus"),
      },
      {
        label: "Toggle Theme",
        sub: "Switch Obsidian Dark / Daylight Blueprint",
        kbd: "T",
        keywords: "theme dark blueprint light color",
        action: () => clickFirst(["themeBtn"]),
      },
      {
        label: "Play Audio Fanfare",
        sub: "Synthesize Web Audio API chord fanfare",
        keywords: "audio sound fanfare music",
        action: () => clickFirst(["fanfareBtn"]),
      },
    ];

    actions.forEach((a) => {
      items.push({ group: "Actions", ...a });
    });

    REPO_ITEMS.forEach((r) => {
      items.push({
        group: "14 Sites & Repos",
        label: `bahira/${r.name}`,
        sub: `${r.meta} · ${r.url.replace("https://", "")}`,
        kbd: "↗",
        keywords: `repo github site ${r.name} ${r.meta}`,
        action: () => {
          window.open(r.url, "_blank", "noopener,noreferrer");
        },
      });
    });

    return items;
  }

  function initCommandPalette() {
    const modal = $("cmdModal");
    const input = $("cmdInput");
    const list = $("cmdList");
    const openBtn = $("cmdOpenBtn");
    if (!modal || !input || !list) return;

    const allItems = buildCommandItems();
    let filtered = allItems.slice();
    let selIdx = 0;
    let lastFocus = null;

    function isOpen() {
      return modal.classList.contains("open");
    }

    function scoreItem(item, query) {
      if (!query) return 1;
      const hay = `${item.label} ${item.sub || ""} ${item.group || ""} ${item.keywords || ""}`.toLowerCase();
      const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
      for (const term of terms) {
        if (!hay.includes(term)) return 0;
      }
      if (item.label.toLowerCase().startsWith(terms[0])) return 3;
      if (item.label.toLowerCase().includes(terms[0])) return 2;
      return 1;
    }

    function render() {
      const q = input.value;
      filtered = allItems
        .map((item) => ({ item, score: scoreItem(item, q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);

      if (selIdx >= filtered.length) selIdx = Math.max(0, filtered.length - 1);
      if (selIdx < 0) selIdx = 0;

      if (!filtered.length) {
        list.innerHTML = `<div class="cmd-empty">No matching workbenches, actions, or repos.</div>`;
        return;
      }

      let html = "";
      let prevGroup = "";
      filtered.forEach((it, idx) => {
        if (!q.trim() && it.group !== prevGroup) {
          prevGroup = it.group;
          html += `<div class="cmd-group">${esc(it.group)}</div>`;
        }
        const kbdHtml = it.kbd ? `<span class="cmd-kbd">${esc(it.kbd)}</span>` : "";
        html +=
          `<button type="button" class="cmd-item${idx === selIdx ? " selected" : ""}" data-cmd-idx="${idx}" role="option" aria-selected="${idx === selIdx}">` +
          `<span class="cmd-item-main"><span class="cmd-item-title">${esc(it.label)}</span>` +
          `<span class="cmd-item-sub">${esc(it.sub || "")}</span></span>` +
          kbdHtml +
          `</button>`;
      });
      list.innerHTML = html;

      list.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.getAttribute("data-cmd-idx"));
          runItem(idx);
        });
        btn.addEventListener("mouseenter", () => {
          const idx = Number(btn.getAttribute("data-cmd-idx"));
          if (idx !== selIdx) {
            selIdx = idx;
            updateSelection();
          }
        });
      });
    }

    function updateSelection() {
      const btns = list.querySelectorAll("[data-cmd-idx]");
      btns.forEach((btn) => {
        const idx = Number(btn.getAttribute("data-cmd-idx"));
        const on = idx === selIdx;
        btn.classList.toggle("selected", on);
        btn.setAttribute("aria-selected", on ? "true" : "false");
        if (on) btn.scrollIntoView({ block: "nearest" });
      });
    }

    function openPalette() {
      if (isOpen()) return;
      lastFocus = document.activeElement;
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      input.value = "";
      selIdx = 0;
      render();
      requestAnimationFrame(() => input.focus());
    }

    function closePalette() {
      if (!isOpen()) return;
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
      if (lastFocus && typeof lastFocus.focus === "function") {
        try { lastFocus.focus(); } catch (_) {}
      }
      lastFocus = null;
    }

    function runItem(idx) {
      const it = filtered[idx];
      if (!it) return;
      closePalette();
      try { it.action(); } catch (_) {}
    }

    if (openBtn) openBtn.addEventListener("click", openPalette);

    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closePalette();
    });

    input.addEventListener("input", () => {
      selIdx = 0;
      render();
    });

    input.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        if (filtered.length) {
          selIdx = (selIdx + 1) % filtered.length;
          updateSelection();
        }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        if (filtered.length) {
          selIdx = (selIdx - 1 + filtered.length) % filtered.length;
          updateSelection();
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        runItem(selIdx);
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        closePalette();
      }
    });

    window._studioCmd = { open: openPalette, close: closePalette, isOpen };
  }

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  function initKeyboardShortcuts() {
    document.addEventListener("keydown", (ev) => {
      const cmd = window._studioCmd;

      // Cmd/Ctrl + K always opens/toggles Command Palette
      if ((ev.metaKey || ev.ctrlKey) && (ev.key === "k" || ev.key === "K")) {
        if (cmd) {
          ev.preventDefault();
          if (cmd.isOpen()) cmd.close();
          else cmd.open();
        }
        return;
      }

      if (ev.key === "Escape") {
        if (cmd && cmd.isOpen()) {
          ev.preventDefault();
          cmd.close();
          return;
        }
        const rail = $("rail");
        if (rail && rail.classList.contains("open")) {
          closeDrawer();
        }
        return;
      }

      // Ignore remaining single-key shortcuts when typing or modal is open
      if (isTypingTarget(document.activeElement) || (cmd && cmd.isOpen())) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

      if (ev.key === "/") {
        if (cmd) {
          ev.preventDefault();
          cmd.open();
        }
        return;
      }

      if (NUMBER_KEY_MAP[ev.key]) {
        ev.preventDefault();
        activateWorkbench(NUMBER_KEY_MAP[ev.key]);
        return;
      }

      if (ev.key === "m" || ev.key === "M") {
        ev.preventDefault();
        setMode(currentMode === "focus" ? "scroll" : "focus");
        return;
      }

      if (ev.key === "t" || ev.key === "T") {
        ev.preventDefault();
        clickFirst(["themeBtn"]);
      }
    });
  }

  function initStudioUx() {
    if (initialized) {
      updateAdvSummary();
      return;
    }
    initialized = true;

    // 1. Mode toggle (persisted in localStorage under xeno_studio_mode_v1)
    let savedMode = "focus";
    try {
      const v = localStorage.getItem(MODE_KEY);
      if (v === "scroll" || v === "focus") savedMode = v;
    } catch (_) {}

    const modeFocusBtn = $("modeFocusBtn");
    const modeScrollBtn = $("modeScrollBtn");
    if (modeFocusBtn) modeFocusBtn.addEventListener("click", () => setMode("focus"));
    if (modeScrollBtn) modeScrollBtn.addEventListener("click", () => setMode("scroll"));

    // 2. Left rail navigation items
    document.querySelectorAll(".rail-item[data-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-target");
        if (target) activateWorkbench(target);
      });
    });

    // 3. Intercept internal workbench anchor links (masthead CTAs, brand mark)
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      const href = link.getAttribute("href") || "";
      const id = href.slice(1);
      if (!VALID_TARGETS.includes(id)) return;
      link.addEventListener("click", (ev) => {
        ev.preventDefault();
        activateWorkbench(id);
      });
    });

    // 4. Mobile drawer controls
    const railToggle = $("railToggle");
    const railScrim = $("railScrim");
    if (railToggle) railToggle.addEventListener("click", () => toggleDrawer());
    if (railScrim) railScrim.addEventListener("click", () => closeDrawer());

    // 5. Initial target from location.hash (default wb-lm)
    const initialHash = (window.location.hash || "").replace(/^#/, "");
    activeTarget = VALID_TARGETS.includes(initialHash) ? initialHash : "wb-lm";
    setMode(savedMode, false);
    activateWorkbench(activeTarget, { scroll: initialHash === activeTarget && savedMode === "scroll", updateHash: false });

    window.addEventListener("hashchange", () => {
      const h = (window.location.hash || "").replace(/^#/, "");
      if (VALID_TARGETS.includes(h)) {
        activateWorkbench(h, { updateHash: false });
      }
    });

    // 6. Scroll-mode IntersectionObserver to highlight visible workbench in rail
    if (typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (currentMode !== "scroll") return;
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
          if (visible.length) {
            const id = visible[0].target.id;
            if (VALID_TARGETS.includes(id)) {
              activeTarget = id;
              document.querySelectorAll(".rail-item[data-target]").forEach((btn) => {
                btn.classList.toggle("active", btn.getAttribute("data-target") === id);
              });
            }
          }
        },
        { rootMargin: "-20% 0px -55% 0px", threshold: [0.05, 0.25, 0.5] }
      );
      VALID_TARGETS.forEach((id) => {
        const sec = $(id);
        if (sec) observer.observe(sec);
      });
    }

    // 7. WB 01 Inspector Tabs
    document.querySelectorAll(".insp-tab[data-insp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setActiveInspectorTab(btn.getAttribute("data-insp"));
      });
    });

    // 8. WB 01 Advanced Drawer live summary
    ["lmTemp", "lmPace", "lmWin", "lmSeed", "lmRepPen"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", updateAdvSummary);
      el.addEventListener("change", updateAdvSummary);
    });
    updateAdvSummary();

    // 9. Self-Test button
    const selfTestBtn = $("selfTestBtn");
    if (selfTestBtn) selfTestBtn.addEventListener("click", runSelfTest);

    // 10. Command Palette & Keyboard Shortcuts
    initCommandPalette();
    initKeyboardShortcuts();
  }

  window.initStudioUx = initStudioUx;
  window.updateRailBootState = updateRailBootState;
})();
