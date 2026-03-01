"""
gnn_scorer.py — Phase 3B: GNN Anomaly Scorer

Takes a cluster of LSH _window entries and computes an Artificiality Score (0-100)
that distinguishes coordinated botnet activity from organic virality.

Formula:
    Score = round(50 * D + 50 * V)

    D = nx.density(G)                       # Semantic Density  ∈ [0.0, 1.0]
    V = max(0.0, 1.0 - span_s / 90.0)      # Velocity          ∈ [0.0, 1.0]

    G = undirected graph; edge(i,j) iff hamming(sig_i, sig_j) ≤ HAMMING_THRESHOLD
"""

import numpy as np
import networkx as nx

HAMMING_THRESHOLD = 35     # must match fusion_server.py
WINDOW_SECONDS    = 90.0   # must match fusion_server.py WINDOW_MS / 1000


# ── Graph primitives ───────────────────────────────────────────────────────────
def _hamming(a: np.ndarray, b: np.ndarray) -> int:
    """Bitwise Hamming distance — mirrors fusion_server._hamming() exactly."""
    return int((a != b).sum())


def _build_graph(sigs: list) -> nx.Graph:
    """Construct Hamming-distance graph over binary signature vectors."""
    n = len(sigs)
    G = nx.Graph()
    G.add_nodes_from(range(n))
    for i in range(n):
        for j in range(i + 1, n):
            if _hamming(sigs[i], sigs[j]) <= HAMMING_THRESHOLD:
                G.add_edge(i, j)
    return G


# ── Public API ─────────────────────────────────────────────────────────────────
def score_cluster(entries: list) -> dict:
    """
    Score a cluster of _window entries for artificiality.

    Args:
        entries: list of dicts with keys {sig: np.ndarray, ts: int, postId: int, text: str}

    Returns:
        {
            "score"   : int,    # 0-100 Artificiality Score
            "density" : float,  # D — graph density component
            "velocity": float,  # V — velocity component
            "n"       : int,    # cluster size
            "span_s"  : float,  # timestamp span in seconds
        }
    """
    n = len(entries)
    if n < 2:
        return {"score": 0, "density": 0.0, "velocity": 0.0, "n": n, "span_s": 0.0}

    sigs       = [e["sig"] for e in entries]
    timestamps = [e["ts"]  for e in entries]

    G = _build_graph(sigs)
    D = nx.density(G)

    span_s = (max(timestamps) - min(timestamps)) / 1000.0
    V      = max(0.0, 1.0 - span_s / WINDOW_SECONDS)

    score = round(50 * D + 50 * V)
    return {
        "score"   : score,
        "density" : round(D,      4),
        "velocity": round(V,      4),
        "n"       : n,
        "span_s"  : round(span_s, 2),
    }


# ── Self-validating mock ───────────────────────────────────────────────────────
if __name__ == "__main__":
    import time
    rng    = np.random.default_rng(42)
    now_ms = int(time.time() * 1000)

    # ── Mock A: Botnet — dense clique, high-velocity burst ────────────────────
    base = rng.integers(0, 2, size=128, dtype=np.uint8)
    botnet_entries = []
    for i in range(10):
        sig = base.copy()
        sig[rng.choice(128, size=5, replace=False)] ^= 1   # flip 5 bits → hamming ≈ 5
        botnet_entries.append({
            "sig"   : sig,
            "ts"    : now_ms + i * 500,    # one post every 0.5s → span = 4.5s
            "postId": i,
            "text"  : f"botnet post {i}",
        })

    r = score_cluster(botnet_entries)
    status = "✓ (>85)" if r["score"] > 85 else "✗ FAIL"
    print(f"[gnn_scorer] MOCK: Botnet  | n={r['n']} | D={r['density']:.3f} | V={r['velocity']:.3f} | score={r['score']}  {status}")
    assert r["score"] > 85, f"Botnet score {r['score']} ≤ 85"

    # ── Mock B: Organic — chain topology, low velocity ────────────────────────
    chain_sigs = [rng.integers(0, 2, size=128, dtype=np.uint8)]
    for _ in range(4):
        nxt = chain_sigs[-1].copy()
        nxt[rng.choice(128, size=30, replace=False)] ^= 1  # flip 30 bits → hamming ≈ 30
        chain_sigs.append(nxt)

    organic_entries = [
        {
            "sig"   : chain_sigs[i],
            "ts"    : now_ms + i * 17_500,  # one post every 17.5s → span = 70s
            "postId": 100 + i,
            "text"  : f"organic post {i}",
        }
        for i in range(5)
    ]

    r = score_cluster(organic_entries)
    status = "✓ (<50)" if r["score"] < 50 else "✗ FAIL"
    print(f"[gnn_scorer] MOCK: Organic | n={r['n']} | D={r['density']:.3f} | V={r['velocity']:.3f} | score={r['score']}  {status}")
    assert r["score"] < 50, f"Organic score {r['score']} ≥ 50"

    print("[gnn_scorer] All assertions passed.")
