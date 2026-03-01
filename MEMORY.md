# RomanCircusPsyop: Project Memory & State

## Mission
Build a B2B Enterprise Threat Intelligence Dashboard (sold to hedge funds) powered by a free consumer browser extension (Anomaly Tripper) and a server-side Hybrid Scraper Engine (Stealth Financial Nodes).

## Token Usage Priority
1. **High**: `CLAUDE.md`, `MEMORY.md`, `lessons.md` (Always load these into context first).
2. **Medium**: Core Python/JS architectural files.
3. **Low/Ignore**: Virtual environments, compiled ONNX models, `.git` history (Enforced via `.claudeignore`).

## Phase State Machine

| Phase | Description | Status |
|---|---|---|
| 1 | Server-Side PoC (`swarm_detector_poc.py`) — 128-bit RP-LSH, Hamming threshold 35 | **COMPLETE** |
| 2A | Edge Math Kernel (`AnomalyTripper` v1→v3) — single prune, config obj, graduated penalty | **COMPLETE** |
| 2B | Chrome Extension Wrapper — `content_script.js` + `background.js`, MV3 scaffold, Mutex, session persistence, per-node overlay | **COMPLETE** |
| 2C | WebGPU ONNX Integration — lazy `Xenova/all-MiniLM-L6-v2` pipeline gated strictly on `isAnomaly === true`, WebGPU→WASM fallback | **COMPLETE** |
| 2D | Hybrid Scraper Engine — `scrapers/reddit_engine.py`, Camoufox stealth Firefox, `response.json()` API fetch, `zlib.crc32` ID→int, `all-MiniLM-L6-v2` embeddings, POST to `/api/fusion` | **CURRENT** |
| 3A | FastAPI Fusion Server (`fusion_server.py`) — CORSMiddleware for MV3, Pydantic+L2-norm anti-Sybil, streaming RP-LSH rolling window, GLOBAL SWARM alert | **COMPLETE** |
| 3B | GNN Anomaly Scoring — graph neural network on clustered swarm vectors, alpha signal to dashboard | **PENDING** |
| 4A | Enterprise Dashboard — `GET /api/clusters` BFS endpoint + `FileResponse`, dark-mode Tailwind CDN + Chart.js, 2s polling | **COMPLETE** |
| 4B | Freemium Viral Hook — `get_threat_state` handler (read-only, bypasses Mutex), SVG semi-circle gauge, 0-100 score formula, `popup.html` + `popup.js`, 2s auto-refresh | **COMPLETE** |
