# RomanCircusPsyop: System Rules & Directives

## Workflow Orchestration
1. **Plan Mode Default**: Enter plan mode (`claude -p`) for any architectural decision.
2. **Agentic Verification**: Never mark a coding task complete without proving it works. Run `python <script.py>` or `node <script.js>`, analyze the terminal output, and fix errors autonomously before reporting back.
3. **Continuous Learning**: Update `lessons.md` with failure patterns. Review `lessons.md` at the start of every session.
4. **Context Management**: Respect `.claudeignore`.

## Technical Guardrails (The Production Reality Check)
- **The Edge (Browser)**: Runs as an "Anomaly Tripper". Watches velocity + JS 3-gram semantic bursts. Only loads ONNX `all-MiniLM-L6-v2` when triggered.
- **The Payload (CRITICAL)**: NEVER USE MINHASH OR SHINGLES. You MUST use Random Projection LSH (Cosine LSH) to generate binary signatures from the 384-dim embeddings.
- **Security / Sybil Defense**: Assume all incoming LSH payloads from the extension are potentially spoofed by adversaries trying to trigger fake alpha. The server architecture must include robust anti-Sybil/Data Poisoning logic (L2-norm validation).
- **The Hybrid Data Split**:
  - The Consumer Edge handles macro-culture, politics, and brand PR crises.
  - The Server-Side Stealth Scrapers strictly target financial nodes for B2B Hedge Fund alpha.

## The Architectural Laws (HARD RULES)
1. **The Firefox MV3 WASM Law**: Mozilla Firefox restricts WASM compilation in Service Workers. The extension `manifest.json` MUST use the Event Page architecture (`"scripts": ["background.js"]`). Do NOT change this to `"service_worker"`.
2. **The Mutex UI Law**: Any user-facing extension UI queries (like `get_threat_state` for popup scores) MUST be read-only and bypass the background script's Mutex queue to prevent UI freezing during heavy LSH processing.
3. **The Scraper Network Law**: Playwright/Camoufox scrapers MUST NOT use DOM selectors (`page.evaluate`) to extract JSON data. Firefox renders a JSON viewer UI that corrupts the payload. Always intercept the raw HTTP response (`response.json()`).

## Browser Extension Specifics (The Production Standard)
- **Web Workers Only**: Heavy logic MUST run in a Web Worker via `postMessage`. Never block the main thread UI.
- **Out-of-Order Tolerance**: Assume DOM mutations arrive out of chronological order. Use sorted insertion.
- **Memory Hard-Caps**: Time-based pruning is not enough. Always implement a hard array length cap to prevent OOM leaks.

## Tone & Execution
- No fluff. No apologies.
- Root causes only. No hacky workarounds.
- "Knowing everything I know now, implement the elegant solution."
