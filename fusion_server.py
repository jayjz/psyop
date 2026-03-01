"""
fusion_server.py — Phase 3A: FastAPI Fusion Server
Receives 384-dim embeddings from the RomanCircusPsyop browser extension,
runs streaming Random Projection LSH, and fires GLOBAL SWARM DETECTED alerts.
"""

import time
import threading
import numpy as np
from collections import deque
from typing import List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, validator

from gnn_scorer import score_cluster

# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(title="RomanCircusPsyop Fusion Server", version="3.0.0")

# ── CORS ──────────────────────────────────────────────────────────────────────
# The MV3 background service worker makes the fetch(); its origin is
# chrome-extension://[ID], NOT https://x.com.  Content-Type: application/json
# is not a CORS-safelisted type, so the browser sends a preflight OPTIONS
# request before every POST.  This middleware handles it automatically.
#
# PRODUCTION HARDENING: replace "*" with ["chrome-extension://HARDCODED_ID"]
# once the extension is published and the ID is stable.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],               # dev; prod: specific chrome-extension:// URI
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    allow_credentials=False,           # must be False when allow_origins=["*"]
)

# ── LSH constants (seeded at 42 to match swarm_detector_poc.py) ───────────────
np.random.seed(42)
PROJ_MATRIX        = np.random.randn(384, 128).astype(np.float32)  # (384, 128)

HAMMING_THRESHOLD  = 35    # Lesson 3: optimal for all-MiniLM-L6-v2 embeddings
VELOCITY_THRESHOLD = 2    # ≥10 matching sigs in window → GLOBAL SWARM DETECTED
WINDOW_MS          = 90_000  # 90-second rolling window (milliseconds)

# ── Shared rolling window ─────────────────────────────────────────────────────
# Each entry: {"sig": np.ndarray(128,uint8), "ts": int, "postId": int, "text": str}
_window: deque = deque()
_lock   = threading.Lock()

# ── Pydantic schema ───────────────────────────────────────────────────────────
class FusionPayload(BaseModel):
    postId   : int
    text     : str
    ts       : int           # client-side Date.now() — ms since epoch
    embedding: List[float]   # 384-dim L2-normalised vector from all-MiniLM-L6-v2

    @validator("embedding")
    def validate_embedding(cls, v: List[float]) -> List[float]:
        if len(v) != 384:
            raise ValueError(f"embedding must be 384-dimensional, got {len(v)}")
        # Anti-Sybil: all-MiniLM-L6-v2 always emits L2-normalised vectors.
        # Any payload whose norm is outside [0.98, 1.02] is corrupted or spoofed.
        norm = float(np.linalg.norm(v))
        if not (0.98 <= norm <= 1.02):
            raise ValueError(
                f"embedding L2 norm {norm:.4f} outside expected range [0.98, 1.02] — "
                "possible spoofed or corrupted payload"
            )
        return v

# ── LSH helpers ───────────────────────────────────────────────────────────────
def _compute_signature(embedding: List[float]) -> np.ndarray:
    """Project 384-dim vector → 128-bit binary signature (Random Projection LSH)."""
    vec       = np.array(embedding, dtype=np.float32).reshape(1, 384)
    projected = vec @ PROJ_MATRIX          # (1, 128)
    return (projected > 0).astype(np.uint8).flatten()   # (128,)

def _hamming(a: np.ndarray, b: np.ndarray) -> int:
    """Bitwise Hamming distance between two 128-bit uint8 signature vectors."""
    return int((a != b).sum())

def _prune(now_ms: int) -> None:
    """Evict entries older than WINDOW_MS. Call inside _lock."""
    cutoff = now_ms - WINDOW_MS
    while _window and _window[0]["ts"] < cutoff:
        _window.popleft()

def _count_matches(sig: np.ndarray) -> int:
    """Count signatures in window within HAMMING_THRESHOLD. Call inside _lock."""
    return sum(1 for e in _window if _hamming(sig, e["sig"]) <= HAMMING_THRESHOLD)

def _bfs_clusters(snapshot: list) -> list:
    """BFS connected components on a snapshot list. O(N²), safe for N ≤ ~100."""
    n = len(snapshot)
    visited = [False] * n
    clusters = []
    for i in range(n):
        if visited[i]:
            continue
        group, queue = [i], [i]
        visited[i] = True
        while queue:
            cur = queue.pop()
            for j in range(n):
                if not visited[j] and _hamming(snapshot[cur]["sig"], snapshot[j]["sig"]) <= HAMMING_THRESHOLD:
                    visited[j] = True
                    group.append(j)
                    queue.append(j)
        clusters.append(group)
    return clusters

# ── Endpoint ──────────────────────────────────────────────────────────────────
@app.post("/api/fusion")
async def fusion(payload: FusionPayload):
    now_ms  = int(time.time() * 1000)
    new_sig = _compute_signature(payload.embedding)

    with _lock:
        _prune(now_ms)

        # Deduplication: if postId already in window, refresh its ts to keep it
        # alive in the rolling window but do NOT append a duplicate vector.
        existing = next((e for e in _window if e["postId"] == payload.postId), None)
        if existing is not None:
            existing["ts"] = payload.ts
            print(f"[fusion] dedup | postId={payload.postId} ts refreshed — no append")
            return {"status": "dedup", "matches": 0, "window": len(_window)}

        match_count = _count_matches(new_sig)   # count BEFORE appending (no self-match)
        _window.append({
            "sig"   : new_sig,
            "ts"    : payload.ts,               # client timestamp (when post was seen)
            "postId": payload.postId,
            "text"  : payload.text,
        })

    if match_count >= VELOCITY_THRESHOLD:
        alert_msg = (
            f"\U0001f6a8 GLOBAL SWARM DETECTED | "
            f"matches={match_count} | window={len(_window)} | postId={payload.postId} | "
            f"text_snippet=\"{payload.text[:80]}\""
        )
        print(alert_msg)
        return {
            "status"  : "GLOBAL_SWARM_DETECTED",
            "matches" : match_count,
            "window"  : len(_window),
            "postId"  : payload.postId,
        }

    print(
        f"[fusion] ok | postId={payload.postId} | matches={match_count} | "
        f"window={len(_window)} | text_snippet=\"{payload.text[:60]}\""
    )
    return {"status": "ok", "matches": match_count, "window": len(_window)}

# ── Cluster endpoint ──────────────────────────────────────────────────────────
@app.get("/api/clusters")
async def get_clusters():
    now_ms = int(time.time() * 1000)
    with _lock:
        _prune(now_ms)
        snapshot = list(_window)          # shallow copy; lock released immediately

    raw = _bfs_clusters(snapshot)
    result = []
    for group in sorted(raw, key=len, reverse=True):
        if len(group) < 2:
            continue                       # singletons are not swarms
        entries = [snapshot[i] for i in group]
        result.append({
            "size"         : len(group),
            "artificiality": score_cluster(entries),
            "posts"        : [
                {
                    "postId": snapshot[i]["postId"],
                    "ts"    : snapshot[i]["ts"],
                    "text"  : snapshot[i]["text"][:120],
                }
                for i in group
            ],
        })
    return {"clusters": result, "window_size": len(snapshot), "ts": now_ms}

# ── Dashboard ─────────────────────────────────────────────────────────────────
@app.get("/")
async def dashboard():
    return FileResponse("static/dashboard.html")

# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/health")
async def health():
    with _lock:
        return {"status": "ok", "window_size": len(_window)}

# ── Boot ──────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    # Bind to loopback ONLY — never 0.0.0.0 — this is a local fusion endpoint.
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
