#!/usr/bin/env python3
"""Train the exact tiny_obs.xl Transformer in NumPy (Adam + exact backprop)
and pack trained BF16 weights into a lossless tiled XENO container:
  wasm/tinylm_bf16.xeno  (magic "XBT1", 8 tiles x 4096 BF16 values)
  wasm/tinylm_vocab.json (vocab, dims, prompts, loss stats, test_logits)

XBT1 tile format (simple, bit-exact Top-15 exponent LUT + exact mantissa):
  Header (16 B):
    "XBT1" | u32 n_params | u32 tile_elems (4096) | u32 n_tiles
  Tile table (n_tiles * 12 B):
    u32 offset | u32 byte_len | u32 orig_elems
  Each tile payload:
    u8 lut15[15] (most frequent 15 BF16 exponent bytes, sorted asc)
    u16 n_exc
    packed 4-bit nibbles: ceil(orig_elems / 2) bytes (code 0..14 -> lut15[c], code 15 -> exc)
    exceptions: n_exc * (u16 local_idx, u8 exp_byte)
    exact sign+mantissa bytes (8 bits per elem: bit7=sign, bits6..0=mantissa): orig_elems bytes
Guarantee: unpack(pack(w_bf16)) == w_bf16 bit-for-bit (memcmp == 0)!
"""
from __future__ import annotations

import json
import struct
import time
from collections import Counter
from pathlib import Path

import numpy as np

# Exact match with src_wasm/tiny_obs.xl
SEQ = 48
D = 32
HEADS = 2
HD = D // HEADS
FF = 64
VOCAB = 72
LAYERS = 2

EMB = VOCAB * D
POS = EMB
BASE = POS + SEQ * D
LAYER_W = D + 4 * D * D + D + 2 * D * FF + FF * D
NORM = BASE + LAYERS * LAYER_W
LM = NORM + D
WT = LM + VOCAB * D
TILE_ELEMS = 4096

# Concise domain-authentic corpus (72 unique chars)
CORPUS_LINES = [
    "XENO BF16 lossless codec: memcmp == 0 on every shard.\n",
    "XENO-OS serves model.gguf via LD_PRELOAD, 29 MB mapped.\n",
    "XVM pages 4K tiles on demand with CRC32C self-healing.\n",
    "fn matvec(out, w, x) -> compiles to C99 and wasm32!\n",
    "fn decode(tok, pos) -> RMSNorm, attn, SwiGLU, LM head.\n",
    "XL v1.4.2 compiles ternlog vpternlogd at 116.4 GS/s.\n",
    "SpearVM W^X JIT runs 32-gate ternlog at 299.38 GG/s.\n",
    "UEFI kernel: CR3 paging OK, MATCH bit-exact, exit=3.\n",
    "SE(3) exp(twist) maps 6D lie algebra to rigid poses.\n",
    "Vaektor S2 prunes 96.9% of log() calls, zero misses.\n",
    "omega-inference certifies top-k integer bounds exact.\n",
    "KILO-PDF emits 1152 B SO(3) shader, PSNR = inf, no JS.\n",
    "XENO-VIDEO heals 4 bytes per 64K tile via GF(2) CRC.\n",
    "XENO-DB prunes 99.2% tiles on top-k pushdown queries.\n",
]

VOCAB_LIST = sorted(set("".join(CORPUS_LINES)))
assert len(VOCAB_LIST) == VOCAB, f"Expected {VOCAB} chars, got {len(VOCAB_LIST)}"
STOI = {c: i for i, c in enumerate(VOCAB_LIST)}


def f32_to_bf16_u16(arr: np.ndarray) -> np.ndarray:
    u32 = np.asarray(arr, dtype=np.float32).view(np.uint32)
    # Round-to-nearest-even to BF16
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

    out = bytearray()
    out.extend(b"XBT1")
    out.extend(struct.pack("<III", n, tile_elems, n_tiles))
    for off, blen, me in table:
        out.extend(struct.pack("<III", off, blen, me))
    for ch in chunks:
        out.extend(ch)
    return bytes(out)


def unpack_xbt1(blob: bytes) -> np.ndarray:
    assert blob[:4] == b"XBT1"
    n, _te, n_tiles = struct.unpack_from("<III", blob, 4)
    out = np.empty(n, dtype=np.uint16)
    pos = 0
    for t in range(n_tiles):
        off, _blen, m = struct.unpack_from("<III", blob, 16 + t * 12)
        p = off
        lut = list(blob[p : p + 15])
        p += 15
        (n_exc,) = struct.unpack_from("<H", blob, p)
        p += 2
        packed = np.frombuffer(blob, dtype=np.uint8, count=(m + 1) // 2, offset=p)
        p += (m + 1) // 2
        exc_map = {}
        for _ in range(n_exc):
            idx, ev = struct.unpack_from("<HB", blob, p)
            p += 3
            exc_map[idx] = ev
        sm = np.frombuffer(blob, dtype=np.uint8, count=m, offset=p)
        for i in range(m):
            code = int((packed[i >> 1] >> (4 if (i & 1) else 0)) & 0xF)
            ev = exc_map[i] if code == 15 else lut[code]
            b = int(sm[i])
            sign = (b >> 7) & 1
            mant = b & 0x7F
            out[pos + i] = (sign << 15) | (ev << 7) | mant
        pos += m
    return out


# ---- Exact NumPy Transformer matching tiny_obs.xl ----
def init_params(seed: int = 1337) -> np.ndarray:
    rng = np.random.default_rng(seed)
    w = np.zeros(WT, dtype=np.float32)
    w[:EMB] = rng.normal(0, 0.12, EMB).astype(np.float32)
    w[POS : POS + SEQ * D] = rng.normal(0, 0.08, SEQ * D).astype(np.float32)
    for l in range(LAYERS):
        b = BASE + l * LAYER_W
        w[b : b + D] = 1.0
        qoff = b + D
        for off, sz, sc in [
            (qoff, D * D, 0.12),
            (qoff + D * D, D * D, 0.12),
            (qoff + 2 * D * D, D * D, 0.12),
            (qoff + 3 * D * D, D * D, 0.08),
        ]:
            w[off : off + sz] = rng.normal(0, sc, sz).astype(np.float32)
        r2 = qoff + 4 * D * D
        w[r2 : r2 + D] = 1.0
        goff = r2 + D
        w[goff : goff + FF * D] = rng.normal(0, 0.10, FF * D).astype(np.float32)
        w[goff + FF * D : goff + 2 * FF * D] = rng.normal(0, 0.10, FF * D).astype(np.float32)
        w[goff + 2 * FF * D : goff + 3 * FF * D] = rng.normal(0, 0.08, D * FF).astype(np.float32)
    w[NORM : NORM + D] = 1.0
    w[LM : LM + VOCAB * D] = rng.normal(0, 0.12, VOCAB * D).astype(np.float32)
    return w


def rmsnorm_fwd(x: np.ndarray, g: np.ndarray):
    rs = np.sqrt(np.mean(x * x, axis=-1, keepdims=True) + 1e-6)
    xn = x / rs
    return xn * g, (x, g, rs, xn)


def rmsnorm_bwd(dout: np.ndarray, cache):
    x, g, rs, xn = cache
    dg = np.sum(dout * xn, axis=tuple(range(dout.ndim - 1)))
    dxn = dout * g
    dx = (dxn - xn * np.mean(dxn * xn, axis=-1, keepdims=True)) / rs
    return dx, dg


def forward_and_loss(w: np.ndarray, tokens_batch: np.ndarray, targets_batch: np.ndarray, return_grad: bool = True):
    """Batched forward/backward (B, T) matching tiny_obs.xl exactly."""
    B, T = tokens_batch.shape
    emb_w = w[:EMB].reshape(VOCAB, D)
    pos_w = w[POS : POS + SEQ * D].reshape(SEQ, D)
    h = emb_w[tokens_batch] + pos_w[:T][None, :, :]  # (B, T, D)

    grad = np.zeros_like(w) if return_grad else None
    caches = []
    scale = np.float32(1.0 / np.sqrt(HD))
    mask = np.triu(np.ones((T, T), dtype=bool), k=1)

    for l in range(LAYERS):
        b = BASE + l * LAYER_W
        qoff = b + D
        koff = qoff + D * D
        voff = koff + D * D
        ooff = voff + D * D
        r2 = ooff + D * D
        goff = r2 + D
        uoff = goff + FF * D
        doff = uoff + FF * D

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
        q = (n1 @ Wq.T).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)
        k = (n1 @ Wk.T).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)
        v = (n1 @ Wv.T).reshape(B, T, HEADS, HD).transpose(0, 2, 1, 3)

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
    Wlm = w[LM : LM + VOCAB * D].reshape(VOCAB, D)
    logits = hn @ Wlm.T  # (B, T, V)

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

    grad[LM : LM + VOCAB * D] = (dlogits.reshape(-1, VOCAB).T @ hn.reshape(-1, D)).reshape(-1)
    dhn = dlogits @ Wlm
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

        dq_f = dq.transpose(0, 2, 1, 3).reshape(-1, D)
        dk_f = dk.transpose(0, 2, 1, 3).reshape(-1, D)
        dv_f = dv.transpose(0, 2, 1, 3).reshape(-1, D)
        n1_f = n1.reshape(-1, D)
        grad[qoff:koff] += (dq_f.T @ n1_f).reshape(-1)
        grad[koff:voff] += (dk_f.T @ n1_f).reshape(-1)
        grad[voff:ooff] += (dv_f.T @ n1_f).reshape(-1)
        dn1 = (dq_f @ Wq + dk_f @ Wk + dv_f @ Wv).reshape(B, T, D)
        dh_rn1, dg1 = rmsnorm_bwd(dn1, c_rn1)
        grad[b : b + D] += dg1
        dh = dh + dh_rn1

    grad_pos = np.sum(dh, axis=0)
    grad[POS : POS + T * D] += grad_pos.reshape(-1)
    np.add.at(grad[:EMB].reshape(VOCAB, D), tokens_batch, dh)
    return loss, grad


def main() -> None:
    t0 = time.perf_counter()
    # Build padded training sequences of exact length SEQ (1 per corpus line, cyclic pairs)
    seqs = []
    tgts = []
    for ln in CORPUS_LINES:
        ids = [STOI[c] for c in ln]
        while len(ids) < SEQ + 1:
            ids.extend([STOI[c] for c in ln])
        seqs.append(ids[:SEQ])
        tgts.append(ids[1 : SEQ + 1])
    X = np.array(seqs, dtype=np.int64)
    Y = np.array(tgts, dtype=np.int64)

    w = init_params(1337)
    m = np.zeros_like(w)
    v = np.zeros_like(w)
    lr = 0.018
    steps = 180
    losses = []
    for step in range(1, steps + 1):
        loss, g = forward_and_loss(w, X, Y, return_grad=True)
        gn = float(np.linalg.norm(g))
        if gn > 5.0:
            g = g * (5.0 / gn)
        b1, b2, eps = 0.9, 0.98, 1e-8
        m = b1 * m + (1 - b1) * g
        v = b2 * v + (1 - b2) * (g * g)
        mh = m / (1 - b1 ** step)
        vh = v / (1 - b2 ** step)
        cur_lr = lr * (0.2 + 0.8 * 0.5 * (1.0 + np.cos(np.pi * step / steps)))
        w = (w - cur_lr * mh / (np.sqrt(vh) + eps)).astype(np.float32)
        if step in (1, 30, 60, 100, 140, steps):
            losses.append({"step": step, "loss": round(loss, 4)})
            print(f"step {step:3d}/{steps}: loss={loss:.4f}")

    # Convert to BF16 and verify loss stays virtually identical
    w_bf16 = f32_to_bf16_u16(w)
    w_rt_f32 = bf16_u16_to_f32(w_bf16)
    loss_bf16, _ = forward_and_loss(w_rt_f32, X, Y, return_grad=False)
    print(f"BF16 quantized loss={loss_bf16:.4f} (vs f32 {losses[-1]['loss']:.4f})")

    # Pack into lossless XBT1 container & verify exact memcmp == 0
    xbt = pack_xbt1(w_bf16, TILE_ELEMS)
    w_unpack = unpack_xbt1(xbt)
    assert np.array_equal(w_bf16, w_unpack), "XBT1 roundtrip mismatch!"
    raw_bytes = w_bf16.size * 2
    print(f"XBT1 container: {len(xbt):,} B vs {raw_bytes:,} B raw BF16 ({100.0*len(xbt)/raw_bytes:.2f}%), memcmp == 0")

    # Compute reference logits for prompt "XENO " (pos 0..4) for exact WASM parity check
    prompt = "XENO "
    pids = np.array([[STOI[c] for c in prompt]], dtype=np.int64)
    _, ref_logits = forward_and_loss(w_rt_f32, pids, pids, return_grad=False)
    last_logits = [float(x) for x in ref_logits[0, -1]]

    # Test greedy sample preview
    cur = [STOI[c] for c in "XENO "]
    for _ in range(36):
        inp = np.array([cur[-SEQ:]], dtype=np.int64)
        _, lg = forward_and_loss(w_rt_f32, inp, inp, return_grad=False)
        nxt = int(np.argmax(lg[0, -1]))
        cur.append(nxt)
    sample = "".join(VOCAB_LIST[i] for i in cur)
    print(f"Sample generation: {sample!r}")

    out_dir = Path("/home/antigravity/repos/bahira.github.io/wasm")
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "tinylm_bf16.xeno").write_bytes(xbt)
    meta = {
        "vocab": VOCAB_LIST,
        "dims": {"VOCAB": VOCAB, "SEQ": SEQ, "D": D, "HEADS": HEADS, "HD": HD, "FF": FF, "LAYERS": LAYERS, "WT": WT, "TILE_ELEMS": TILE_ELEMS},
        "raw_bf16_bytes": raw_bytes,
        "xeno_bytes": len(xbt),
        "ratio_pct": round(100.0 * len(xbt) / raw_bytes, 2),
        "train_time_s": round(time.perf_counter() - t0, 2),
        "losses": losses,
        "bf16_loss": round(loss_bf16, 4),
        "presets": ["XENO ", "fn matvec", "UEFI kernel:", "SE(3) exp", "XL v1.4.2", "SpearVM "],
        "parity_prompt": prompt,
        "parity_logits_last": last_logits,
        "corpus_sample_count": len(CORPUS_LINES),
    }
    (out_dir / "tinylm_vocab.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"Saved wasm/tinylm_bf16.xeno and wasm/tinylm_vocab.json in {time.perf_counter()-t0:.2f}s")


if __name__ == "__main__":
    main()
