#!/usr/bin/env python3
"""Train XENO-LM-148K (Byte-Level BPE, RoPE, 3-layer tied-embedding Transformer)
in NumPy (AdamW + exact backprop) matching src_wasm/tiny_obs.xl bit-for-bit, and
pack trained BF16 weights losslessly into XBT1 container:
  wasm/tinylm_bf16.xeno  (magic "XBT1", 19 tiles x 8192 BF16 values)
  wasm/tinylm_vocab.json (merges, dims, presets, corpus_tokens, loss stats, parity logits)

Exact dimensions matching src_wasm/tiny_obs.xl:
  VOCAB=384 (256 raw UTF-8 bytes + 128 BPE merges)
  D=64, HEADS=4, HD=16, FF=128, LAYERS=3, SINKS=4, WIN=128
  Tied embeddings: W_lm == W_emb (no learned POS table; RoPE theta=10000.0)
  Total params: 147,904 BF16 values (295,808 B raw)
"""
from __future__ import annotations

import json
import struct
import time
from collections import Counter
from pathlib import Path

import numpy as np

# Exact match with src_wasm/tiny_obs.xl
VOCAB = 384
N_MERGES = VOCAB - 256  # 128 BPE merges
D = 64
HEADS = 4
HD = D // HEADS         # 16
HALF_HD = HD // 2       # 8
FF = 128
LAYERS = 3
SINKS = 4
WIN = 128
TILE_ELEMS = 8192

EMB = VOCAB * D                                          # 24,576
BASE = EMB                                               # 24,576 (no POS table)
LAYER_W = D + 4 * D * D + D + 2 * D * FF + FF * D        # 41,088
NORM = BASE + LAYERS * LAYER_W                           # 147,840
WT = NORM + D                                            # 147,904

INV_FREQ = np.array([(10.0 ** -0.5) ** i for i in range(HALF_HD)], dtype=np.float32)

# Multi-document corpus aligned with all 6 UI presets (coherent multi-line docs)
CORPUS_DOCS = [
    (
        "XENO Ecosystem Architecture Specification v1.6\n"
        "XENO BF16 lossless codec guarantees memcmp == 0 on every shard.\n"
        "XBT1 tiles pack Top-15 exponent nibbles with exact sign+mantissa.\n"
        "XVM pages BF16 tiles on demand through a bounded sliding window.\n"
        "CRC32C GF(2) self-healing repairs up to 4 corrupted bytes per 4 KiB tile.\n"
        "XENO-OS serves model.gguf zero-copy via LD_PRELOAD, 29 MB mapped.\n"
        "All 9 WASM modules ship with zero JS imports inside 160 KB of code.\n"
    ),
    (
        "fn matvec<M: usize, N: usize>(out: f32[M], w: f32[WT], x: f32[N]) -> void {\n"
        "  @spear_fast @parallel_det @verify_freivalds\n"
        "  for i in 0..M {\n"
        "    let acc: f32 = 0.0\n"
        "    for k in 0..N { acc += w[i * N + k] * x[k] }\n"
        "    out[i] = acc\n"
        "  }\n"
        "}\n"
        "// xlc v1.6.0 emits AVX-512F vpternlogd + deterministic wasm32 -msimd128.\n"
        "// Single source compiles native (582 %zmm) and freestanding browser WASM.\n"
    ),
    (
        "UEFI kernel: [COM1] boot sequence started on x86_64 long mode.\n"
        "[COM1] CR3 paging OK: identity map + 4 MiB arena verified.\n"
        "[COM1] XN27 container: 120 B compressed -> 1,780 B decoded.\n"
        "[COM1] XENO: MATCH bit-exact with payload.txt (memcmp == 0).\n"
        "[COM1] Lazarus GF(2) sealed tile T3 (4096 B) with CRC32C check.\n"
        "[COM1] omega-inference cdf_cert exact 64-bit bounds: CERTIFIED.\n"
        "[COM1] handover complete, exit=0, zero traps.\n"
    ),
    (
        "SE(3) exp(twist) maps 6D lie algebra vectors to rigid poses in R^4x4.\n"
        "Vaektor computes the 6x6 left Jacobian with zero dynamic allocation.\n"
        "KILO-PDF emits a 1,152 B SO(3) shader achieving PSNR = inf without JS.\n"
        "One-Sided Jacobi SVD Procrustes in f64 reaches orthogonality 7.5e-15.\n"
        "Isometry drift stays below 4.0e-6 across batched wasm32 rotations.\n"
        "Deterministic multi-sum reductions keep 1T and 4T SHA-256 identical.\n"
    ),
    (
        "SOMA XIB-v3: Apache-2.0 inference synergies compiled to zero-import WASM.\n"
        "TCQ8 Hadamard-128 trellis codec packs weights at 2.297 bpp (cos=0.955).\n"
        "T-MAC ternary LUT GEMV runs at 1.648 bpp with zero FP multiplications.\n"
        "SuffixSpec drafts lossless token continuations at zero FLOP cost.\n"
        "O(1)-KV Attention Sinks + ring buffer decode unbounded context length.\n"
        "Tropical L_inf AABB prunes 98.4% pages with zero exact-match violations.\n"
        "LeJEPA SIGReg prevents collapse with -50% params; Loop-Breaker halts loops.\n"
    ),
    (
        '{"module":"xeno-lm-148k","version":"1.6.0","vocab":384,"params":147904,"layers":3,"heads":4,"rope":true,"kv_mode":"O1-sinks-ring","win":128,"imports":0}\n'
        '{"module":"xeno-soma-quant","tcq8_bpp":2.297,"tmac_bpp":1.648,"fp_muls":0,"suffix_spec":true,"status":"ok"}\n'
        '{"module":"xeno-soma-mem","o1_kv_bytes":51468,"tropical_pruned_pct":98.4,"procrustes_orth":7.47e-15,"status":"exact"}\n'
        '{"module":"xeno-xvm","codec":"XBT1","tiles":19,"lazarus_gf2_bytes":4,"memcmp":0,"status":"verified"}\n'
    ),
]

PRESETS = [
    "XENO ",
    "fn matvec",
    "UEFI kernel:",
    "SE(3) exp",
    "SOMA XIB-v3:",
    '{"module":',
]


NO_MERGE_BYTES = set(b':",{}()[]<>=\n\r\t')


def train_bpe(docs: list[str], n_merges: int = N_MERGES) -> tuple[list[list[int]], list[list[int]]]:
    """Deterministic byte-level BPE (0..255 raw bytes, 256..256+n_merges-1 merges).
    Structural punctuation bytes stay standalone so code/JSON presets and FSM grammar stay exact."""
    seqs = [list(d.encode("utf-8")) for d in docs]
    tok_is_punct = [i in NO_MERGE_BYTES for i in range(256)]
    merges: list[list[int]] = []
    for m_idx in range(n_merges):
        counts: Counter[tuple[int, int]] = Counter()
        for seq in seqs:
            for i in range(len(seq) - 1):
                a, b = seq[i], seq[i + 1]
                if tok_is_punct[a] or tok_is_punct[b]:
                    continue
                counts[(a, b)] += 1
        if not counts:
            break
        # Deterministic tie-breaking: highest count, then lexicographically smallest pair
        best_pair, best_cnt = min(counts.items(), key=lambda kv: (-kv[1], kv[0][0], kv[0][1]))
        if best_cnt < 2:
            break
        new_id = 256 + m_idx
        a, b = best_pair
        merges.append([a, b])
        tok_is_punct.append(False)
        new_seqs = []
        for seq in seqs:
            out = []
            i = 0
            n = len(seq)
            while i < n:
                if i + 1 < n and seq[i] == a and seq[i + 1] == b:
                    out.append(new_id)
                    i += 2
                else:
                    out.append(seq[i])
                    i += 1
            new_seqs.append(out)
        seqs = new_seqs
    return merges, seqs


def build_token_bytes(merges: list[list[int]]) -> list[bytes]:
    tok_bytes = [bytes([i]) for i in range(256)]
    for a, b in merges:
        tok_bytes.append(tok_bytes[a] + tok_bytes[b])
    return tok_bytes


def encode_bpe(text: str, merges: list[list[int]]) -> list[int]:
    ids = list(text.encode("utf-8"))
    for idx, (a, b) in enumerate(merges):
        new_id = 256 + idx
        if len(ids) < 2:
            break
        out = []
        i = 0
        n = len(ids)
        while i < n:
            if i + 1 < n and ids[i] == a and ids[i + 1] == b:
                out.append(new_id)
                i += 2
            else:
                out.append(ids[i])
                i += 1
        ids = out
    return ids


def decode_bpe(ids: list[int], tok_bytes: list[bytes]) -> str:
    return b"".join(tok_bytes[i] for i in ids if 0 <= i < len(tok_bytes)).decode("utf-8", errors="replace")


def f32_to_bf16_u16(arr: np.ndarray) -> np.ndarray:
    u32 = np.asarray(arr, dtype=np.float32).view(np.uint32)
    bias = ((u32 >> 16) & 1) + 0x7FFF
    return ((u32 + bias) >> 16).astype(np.uint16)


def bf16_u16_to_f32(u16: np.ndarray) -> np.ndarray:
    return (np.asarray(u16, dtype=np.uint16).astype(np.uint32) << 16).view(np.float32)


def pack_xbt1(u16_weights: np.ndarray, tile_elems: int = TILE_ELEMS) -> bytes:
    n = int(u16_weights.size)
    n_tiles = (n + tile_elems - 1) // tile_elems
    chunks = []
    table = []
    cur = 16 + n_tiles * 12

    for t in range(n_tiles):
        s = t * tile_elems
        e = min(n, s + tile_elems)
        sub = u16_weights[s:e]
        m = sub.size
        exps = ((sub >> 7) & 0xFF).astype(np.uint8)
        sign_mant = (((sub >> 15) << 7) | (sub & 0x7F)).astype(np.uint8)

        cnt = Counter(exps.tolist())
        top15 = sorted(k for k, _ in cnt.most_common(15))
        while len(top15) < 15:
            top15.append(0)
        code_map = {val: idx for idx, val in enumerate(top15)}

        nibbles = np.empty(m, dtype=np.uint8)
        excs = []
        for i, ev in enumerate(exps.tolist()):
            c = code_map.get(ev, 15)
            nibbles[i] = c
            if c == 15:
                excs.append((i, ev))

        packed_len = (m + 1) // 2
        packed = np.zeros(packed_len, dtype=np.uint8)
        packed[: m // 2] = nibbles[0 : 2 * (m // 2) : 2] | (nibbles[1 : 2 * (m // 2) : 2] << 4)
        if m & 1:
            packed[-1] = nibbles[-1]

        buf = bytearray()
        buf.extend(bytes(top15))
        buf.extend(struct.pack("<H", len(excs)))
        buf.extend(packed.tobytes())
        for idx, ev in excs:
            buf.extend(struct.pack("<HB", idx, ev))
        buf.extend(sign_mant.tobytes())

        chunks.append(bytes(buf))
        table.append((cur, len(buf), m))
        cur += len(buf)

    header = bytearray(struct.pack("<4sIII", b"XBT1", n, tile_elems, n_tiles))
    for off, blen, m in table:
        header.extend(struct.pack("<III", off, blen, m))
    return bytes(header) + b"".join(chunks)


def unpack_xbt1(blob: bytes) -> np.ndarray:
    magic, n, tile_elems, n_tiles = struct.unpack_from("<4sIII", blob, 0)
    assert magic == b"XBT1"
    out = np.empty(n, dtype=np.uint16)
    pos = 0
    for t in range(n_tiles):
        off, blen, m = struct.unpack_from("<III", blob, 16 + t * 12)
        lut = blob[off : off + 15]
        (n_exc,) = struct.unpack_from("<H", blob, off + 15)
        p_off = off + 17
        p_len = (m + 1) // 2
        packed = np.frombuffer(blob, dtype=np.uint8, count=p_len, offset=p_off)
        e_off = p_off + p_len
        exc_map = {}
        for k in range(n_exc):
            idx, ev = struct.unpack_from("<HB", blob, e_off + k * 3)
            exc_map[idx] = ev
        sm_off = e_off + n_exc * 3
        sm = np.frombuffer(blob, dtype=np.uint8, count=m, offset=sm_off)
        nib = np.empty(m, dtype=np.uint8)
        nib[0 : 2 * (m // 2) : 2] = packed[: m // 2] & 0x0F
        nib[1 : 2 * (m // 2) : 2] = (packed[: m // 2] >> 4) & 0x0F
        if m & 1:
            nib[-1] = packed[-1] & 0x0F
        exps = np.array([exc_map[i] if nib[i] == 15 else lut[nib[i]] for i in range(m)], dtype=np.uint16)
        sign = ((sm >> 7) & 1).astype(np.uint16)
        mant = (sm & 0x7F).astype(np.uint16)
        out[pos : pos + m] = (sign << 15) | (exps << 7) | mant
        pos += m
    return out


def init_params(seed: int = 2026) -> np.ndarray:
    rng = np.random.default_rng(seed)
    w = np.zeros(WT, dtype=np.float32)
    # Tied embedding (scaled slightly so logits start well-conditioned)
    w[:EMB] = rng.normal(0.0, 0.08, EMB).astype(np.float32)
    for layer in range(LAYERS):
        b = BASE + layer * LAYER_W
        w[b : b + D] = 1.0  # rmsnorm1 gamma
        qoff = b + D
        koff = qoff + D * D
        voff = koff + D * D
        ooff = voff + D * D
        r2 = ooff + D * D
        goff = r2 + D
        uoff = goff + D * FF
        doff = uoff + D * FF
        sc_a = np.float32(0.5 / np.sqrt(D))
        w[qoff:koff] = rng.normal(0.0, sc_a, D * D).astype(np.float32)
        w[koff:voff] = rng.normal(0.0, sc_a, D * D).astype(np.float32)
        w[voff:ooff] = rng.normal(0.0, sc_a, D * D).astype(np.float32)
        w[ooff:r2] = rng.normal(0.0, sc_a * 0.5, D * D).astype(np.float32)
        w[r2 : r2 + D] = 1.0  # rmsnorm2 gamma
        sc_f = np.float32(0.5 / np.sqrt(D))
        sc_d = np.float32(0.35 / np.sqrt(FF))
        w[goff:uoff] = rng.normal(0.0, sc_f, D * FF).astype(np.float32)
        w[uoff:doff] = rng.normal(0.0, sc_f, D * FF).astype(np.float32)
        w[doff : doff + FF * D] = rng.normal(0.0, sc_d, FF * D).astype(np.float32)
    w[NORM : NORM + D] = 1.0
    return w


def rmsnorm_fwd(x: np.ndarray, gamma: np.ndarray):
    ms = np.mean(x * x, axis=-1, keepdims=True)
    rs = np.sqrt(ms + 1e-6).astype(np.float32)
    xhat = x / rs
    return xhat * gamma, (x, rs, xhat, gamma)


def rmsnorm_bwd(dout: np.ndarray, cache):
    x, rs, xhat, gamma = cache
    dgamma = np.sum(dout * xhat, axis=(0, 1))
    dxhat = dout * gamma
    dot_mean = np.mean(dxhat * xhat, axis=-1, keepdims=True)
    dx = (dxhat - xhat * dot_mean) / rs
    return dx, dgamma


def rope_cos_sin(T: int) -> tuple[np.ndarray, np.ndarray]:
    pos = np.arange(T, dtype=np.float32)[:, None]
    ang = pos * INV_FREQ[None, :]  # (T, HALF_HD)
    return np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)


def rope_fwd(x: np.ndarray, c: np.ndarray, s: np.ndarray) -> np.ndarray:
    # x: (B, HEADS, T, HD), c/s: (T, HALF_HD)
    x0 = x[..., 0::2]
    x1 = x[..., 1::2]
    c_ = c[None, None, :, :]
    s_ = s[None, None, :, :]
    out = np.empty_like(x)
    out[..., 0::2] = x0 * c_ - x1 * s_
    out[..., 1::2] = x0 * s_ + x1 * c_
    return out


def rope_bwd(dout: np.ndarray, c: np.ndarray, s: np.ndarray) -> np.ndarray:
    # Inverse rotation (-angle)
    d0 = dout[..., 0::2]
    d1 = dout[..., 1::2]
    c_ = c[None, None, :, :]
    s_ = s[None, None, :, :]
    out = np.empty_like(dout)
    out[..., 0::2] = d0 * c_ + d1 * s_
    out[..., 1::2] = -d0 * s_ + d1 * c_
    return out


def forward_and_loss(w: np.ndarray, tokens_batch: np.ndarray, targets_batch: np.ndarray, return_grad: bool = True):
    B, T = tokens_batch.shape
    grad = np.zeros_like(w) if return_grad else None

    Wemb = w[:EMB].reshape(VOCAB, D)
    h = Wemb[tokens_batch]  # (B, T, D)

    scale = np.float32(1.0 / np.sqrt(HD))
    ti_m = np.arange(T)[:, None]
    tj_m = np.arange(T)[None, :]
    # Exact O(1)-KV Sinks+Ring causal mask matching tiny_obs.xl bit-for-bit
    mask = (tj_m > ti_m) | ((tj_m >= SINKS) & ((ti_m - tj_m) >= (WIN - SINKS)))
    rc, rs_rope = rope_cos_sin(T)

    caches = []
    for layer in range(LAYERS):
        b = BASE + layer * LAYER_W
        qoff = b + D
        koff = qoff + D * D
        voff = koff + D * D
        ooff = voff + D * D
        r2 = ooff + D * D
        goff = r2 + D
        uoff = goff + D * FF
        doff = uoff + D * FF

        g1 = w[b : b + D]
        Wq = w[qoff:koff].reshape(D, D)
        Wk = w[koff:voff].reshape(D, D)
        Wv = w[voff:ooff].reshape(D, D)
        Wo = w[ooff:r2].reshape(D, D)
        g2 = w[r2 : r2 + D]
        Wg = w[goff:uoff].reshape(FF, D)
        Wu = w[uoff:doff].reshape(FF, D)
        Wd = w[doff : doff + D * FF].reshape(D, FF)

        n1, c_rn1 = rmsnorm_fwd(h, g1)
        q_raw = (n1 @ Wq.T).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)
        k_raw = (n1 @ Wk.T).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)
        v = (n1 @ Wv.T).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)

        q = rope_fwd(q_raw, rc, rs_rope)
        k = rope_fwd(k_raw, rc, rs_rope)

        sc = (q @ k.transpose(0, 1, 3, 2)) * scale
        sc[:, :, mask] = -1e30
        sc_m = sc - np.max(sc, axis=-1, keepdims=True)
        att = np.exp(sc_m)
        att = att / np.sum(att, axis=-1, keepdims=True)
        a_out = (att @ v).transpose(0, 2, 1, 3).reshape(B, T, D)
        h_mid = h + a_out @ Wo.T

        n2, c_rn2 = rmsnorm_fwd(h_mid, g2)
        g_lin = n2 @ Wg.T
        u_lin = n2 @ Wu.T
        sig = 1.0 / (1.0 + np.exp(-np.clip(g_lin, -20.0, 20.0)))
        silu_g = g_lin * sig
        ff_h = silu_g * u_lin
        h = h_mid + ff_h @ Wd.T

        caches.append((b, qoff, koff, voff, ooff, r2, goff, uoff, doff,
                       c_rn1, n1, q, k, v, att, a_out, c_rn2, n2, g_lin, u_lin, sig, silu_g, ff_h,
                       Wq, Wk, Wv, Wo, Wg, Wu, Wd))

    hn, c_rn_f = rmsnorm_fwd(h, w[NORM : NORM + D])
    # Tied LM head == Wemb
    logits = hn @ Wemb.T

    lmx = logits - np.max(logits, axis=-1, keepdims=True)
    probs = np.exp(lmx)
    probs /= np.sum(probs, axis=-1, keepdims=True)
    bi = np.arange(B)[:, None]
    ti = np.arange(T)[None, :]
    loss = float(-np.mean(np.log(np.maximum(probs[bi, ti, targets_batch], 1e-12))))
    if not return_grad:
        return loss, logits

    dlogits = probs
    dlogits[bi, ti, targets_batch] -= 1.0
    dlogits /= (B * T)

    # Tied LM head gradient accumulates into Wemb
    grad[:EMB] += (dlogits.reshape(-1, VOCAB).T @ hn.reshape(-1, D)).reshape(-1)
    dhn = dlogits @ Wemb
    dh, dg_f = rmsnorm_bwd(dhn, c_rn_f)
    grad[NORM : NORM + D] = dg_f

    for (b, qoff, koff, voff, ooff, r2, goff, uoff, doff,
         c_rn1, n1, q, k, v, att, a_out, c_rn2, n2, g_lin, u_lin, sig, silu_g, ff_h,
         Wq, Wk, Wv, Wo, Wg, Wu, Wd) in reversed(caches):
        grad[doff : doff + D * FF] += (dh.reshape(-1, D).T @ ff_h.reshape(-1, FF)).reshape(-1)
        dff_h = dh @ Wd
        du = dff_h * silu_g
        dsilu = dff_h * u_lin
        dg_lin = dsilu * (sig + g_lin * sig * (1.0 - sig))
        grad[goff:uoff] += (dg_lin.reshape(-1, FF).T @ n2.reshape(-1, D)).reshape(-1)
        grad[uoff:doff] += (du.reshape(-1, FF).T @ n2.reshape(-1, D)).reshape(-1)
        dn2 = dg_lin @ Wg + du @ Wu
        dh_rn2, dg2 = rmsnorm_bwd(dn2, c_rn2)
        grad[r2 : r2 + D] += dg2
        dh = dh + dh_rn2

        grad[ooff:r2] += (dh.reshape(-1, D).T @ a_out.reshape(-1, D)).reshape(-1)
        da = (dh @ Wo).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)
        datt = da @ v.transpose(0, 1, 3, 2)
        dv = att.transpose(0, 1, 3, 2) @ da
        dsc = att * (datt - np.sum(datt * att, axis=-1, keepdims=True))
        dsc[:, :, mask] = 0.0
        dsc *= scale
        dq = dsc @ k
        dk = dsc.transpose(0, 1, 3, 2) @ q

        dq_raw = rope_bwd(dq, rc, rs_rope)
        dk_raw = rope_bwd(dk, rc, rs_rope)

        dq_f = dq_raw.transpose(0, 2, 1, 3).reshape(-1, D)
        dk_f = dk_raw.transpose(0, 2, 1, 3).reshape(-1, D)
        dv_f = dv.transpose(0, 2, 1, 3).reshape(-1, D)
        n1_f = n1.reshape(-1, D)
        grad[qoff:koff] += (dq_f.T @ n1_f).reshape(-1)
        grad[koff:voff] += (dk_f.T @ n1_f).reshape(-1)
        grad[voff:ooff] += (dv_f.T @ n1_f).reshape(-1)
        dn1 = (dq_f @ Wq + dk_f @ Wk + dv_f @ Wv).reshape(B, T, D)
        dh_rn1, dg1 = rmsnorm_bwd(dn1, c_rn1)
        grad[b : b + D] += dg1
        dh = dh + dh_rn1

    np.add.at(grad[:EMB].reshape(VOCAB, D), tokens_batch, dh)
    return loss, grad


def main() -> None:
    t0 = time.perf_counter()
    merges, doc_seqs = train_bpe(CORPUS_DOCS, N_MERGES)
    tok_bytes = build_token_bytes(merges)
    assert len(merges) == N_MERGES, f"Expected {N_MERGES} merges, got {len(merges)}"

    # Verify lossless BPE round-trip on all corpus docs + arbitrary UTF-8 string
    for d in CORPUS_DOCS:
        assert decode_bpe(encode_bpe(d, merges), tok_bytes) == d, "BPE roundtrip failed on corpus"
    utf8_test = "éàç 🚀 XENO-LM!"
    assert decode_bpe(encode_bpe(utf8_test, merges), tok_bytes) == utf8_test, "BPE roundtrip failed on UTF-8"

    print(f"BPE trained: {len(merges)} merges (VOCAB={VOCAB}), doc token lengths={[len(s) for s in doc_seqs]}")
    total_chars = sum(len(d) for d in CORPUS_DOCS)
    total_toks = sum(len(s) for s in doc_seqs)
    print(f"Compression: {total_chars} chars -> {total_toks} tokens ({total_chars/total_toks:.2f} chars/tok)")

    # Verify every UI preset matches the exact start tokens of its corpus doc
    for i, (pr, ds) in enumerate(zip(PRESETS, doc_seqs)):
        pe = encode_bpe(pr, merges)
        assert ds[: len(pe)] == pe, f"Preset {i} {pr!r} mismatch: {pe} vs {ds[:len(pe)]}"
    print(f"All {len(PRESETS)} presets match corpus doc start tokens bit-for-bit!")

    # Build (6, 360) full-document sequences with exact O(1)-KV sinks+ring mask
    T_TRAIN = 360
    seqs = []
    tgts = []
    for s in doc_seqs:
        buf = list(s)
        while len(buf) < T_TRAIN + 1:
            buf.extend(s)
        seqs.append(buf[:T_TRAIN])
        tgts.append(buf[1 : T_TRAIN + 1])

    X = np.array(seqs, dtype=np.int64)
    Y = np.array(tgts, dtype=np.int64)
    print(f"Training batch: X={X.shape}, Y={Y.shape}, WT={WT:,} params (O(1)-KV SINKS={SINKS}, WIN={WIN})")

    w = init_params(2026)
    m = np.zeros_like(w)
    v = np.zeros_like(w)
    lr = 0.018
    steps = 320
    wd = 0.004
    losses = []
    for step in range(1, steps + 1):
        loss, g = forward_and_loss(w, X, Y, return_grad=True)
        gn = float(np.linalg.norm(g))
        if gn > 5.0:
            g = g * (5.0 / gn)
        b1, b2, eps = 0.9, 0.98, 1e-8
        m = b1 * m + (1.0 - b1) * g
        v = b2 * v + (1.0 - b2) * (g * g)
        mh = m / (1.0 - b1 ** step)
        vh = v / (1.0 - b2 ** step)
        cur_lr = lr * (0.1 + 0.9 * 0.5 * (1.0 + np.cos(np.pi * step / steps)))
        w = (w * (1.0 - cur_lr * wd) - cur_lr * mh / (np.sqrt(vh) + eps)).astype(np.float32)
        if step in (1, 25, 50, 100, 150, 200, 250, steps):
            losses.append({"step": step, "loss": round(loss, 4)})
            print(f"step {step:3d}/{steps}: loss={loss:.4f} (gn={gn:.2f}, {time.perf_counter()-t0:.1f}s)")

    # Quantize to BF16 and verify loss
    w_bf16 = f32_to_bf16_u16(w)
    w_rt_f32 = bf16_u16_to_f32(w_bf16)
    loss_bf16, _ = forward_and_loss(w_rt_f32, X, Y, return_grad=False)
    print(f"BF16 quantized loss={loss_bf16:.4f} (vs f32 {losses[-1]['loss']:.4f})")

    # Pack into lossless XBT1 container (19 tiles x 8192) & verify memcmp == 0
    xbt = pack_xbt1(w_bf16, TILE_ELEMS)
    w_unpack = unpack_xbt1(xbt)
    assert np.array_equal(w_bf16, w_unpack), "XBT1 roundtrip mismatch!"
    raw_bytes = w_bf16.size * 2
    n_tiles = (WT + TILE_ELEMS - 1) // TILE_ELEMS
    print(f"XBT1 container: {len(xbt):,} B vs {raw_bytes:,} B raw BF16 ({100.0*len(xbt)/raw_bytes:.2f}%), {n_tiles} tiles, memcmp == 0")

    # Compute reference parity logits for prompt "XENO "
    parity_prompt = "XENO "
    pids = np.array([encode_bpe(parity_prompt, merges)], dtype=np.int64)
    _, ref_logits = forward_and_loss(w_rt_f32, pids, pids, return_grad=False)
    last_logits = [float(x) for x in ref_logits[0, -1]]

    # Print greedy generation previews (280 tokens for XENO / UEFI to verify past pos=128 & pos=256)
    for pr in ("XENO ", "UEFI kernel:"):
        cur = encode_bpe(pr, merges)
        for _ in range(280):
            inp = np.array([cur], dtype=np.int64)
            _, lg = forward_and_loss(w_rt_f32, inp, inp, return_grad=False)
            nxt = int(np.argmax(lg[0, -1]))
            cur.append(nxt)
        txt = decode_bpe(cur, tok_bytes)
        print(f"\n--- 280-tok Preview {pr!r} ({len(txt)} chars) ---\n{txt}")

    # Build flat corpus tokens list for SuffixSpec indexing in browser
    corpus_tokens: list[int] = []
    for s in doc_seqs:
        corpus_tokens.extend(s)

    out_dir = Path("/home/antigravity/repos/bahira.github.io/wasm")
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "tinylm_bf16.xeno").write_bytes(xbt)
    meta = {
        "name": "XENO-LM-148K",
        "dims": {
            "VOCAB": VOCAB,
            "WIN": WIN,
            "SINKS": SINKS,
            "D": D,
            "HEADS": HEADS,
            "HD": HD,
            "FF": FF,
            "LAYERS": LAYERS,
            "WT": WT,
            "TILE_ELEMS": TILE_ELEMS,
            "N_TILES": n_tiles,
        },
        "merges": merges,
        "corpus_tokens": corpus_tokens,
        "raw_bf16_bytes": raw_bytes,
        "xeno_bytes": len(xbt),
        "ratio_pct": round(100.0 * len(xbt) / raw_bytes, 2),
        "chars_per_tok": round(total_chars / total_toks, 2),
        "train_time_s": round(time.perf_counter() - t0, 2),
        "losses": losses,
        "bf16_loss": round(loss_bf16, 4),
        "presets": PRESETS,
        "parity_prompt": parity_prompt,
        "parity_prompt_ids": pids[0].tolist(),
        "parity_logits_last": last_logits,
        "corpus_doc_count": len(CORPUS_DOCS),
        "corpus_char_count": total_chars,
        "corpus_token_count": total_toks,
    }
    (out_dir / "tinylm_vocab.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    print(f"\nSaved wasm/tinylm_bf16.xeno ({len(xbt):,} B) and wasm/tinylm_vocab.json ({(out_dir/'tinylm_vocab.json').stat().st_size:,} B) in {time.perf_counter()-t0:.2f}s")


if __name__ == "__main__":
    main()
