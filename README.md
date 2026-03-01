# 👁️ RomanCircusPsyop // Edge Sensor & Fusion Radar

![License](https://img.shields.io/badge/License-MIT-blue.svg)
![Python](https://img.shields.io/badge/Python-3.10%2B-blue)
![Firefox](https://img.shields.io/badge/Firefox-MV3_Event_Pages-orange)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688)
![ONNX](https://img.shields.io/badge/ONNX-WebAssembly-lightgrey)

**RomanCircusPsyop** is a real-time, military-grade algorithmic swarm detection platform. It operates as a localized cognitive defense tripwire and a global semantic intelligence radar. 

The platform is designed to solve a critical vulnerability in modern financial and social networks: distinguishing between **organic human virality** and **coordinated LLM botnet psychological operations (psyops)**.

## 🧠 The Architecture

The system is split into four highly specialized autonomous components:

1. **The Edge Sensor (Firefox MV3 Extension):** A lightweight browser extension that quietly monitors a user's DOM (e.g., X/Twitter). When it detects a high-velocity burst of similar text, it spins up a WebAssembly WebGPU thread, loads a 91MB `all-MiniLM-L6-v2` ONNX neural network, and calculates 384-dimensional semantic embeddings locally. It hashes these vectors using Random Projection LSH and exfiltrates the binary signatures to the server at zero compute cost to the backend.
2. **The Stealth Scraper Engine (`scrapers/reddit_engine.py`):** An autonomous daemon that patrols financial staging grounds (like `r/WallStreetBets`). It uses a headless Camoufox browser (Playwright) to intercept raw JSON APIs, perfectly bypassing Cloudflare anti-bot shields. It calculates embeddings using Python's `sentence-transformers` and feeds the server 24/7.
3. **The Fusion Server (`fusion_server.py`):** A FastAPI backend equipped with a 90-second rolling memory window. It acts as the catcher's mitt for all incoming vectors. It deduplicates incoming streams via `postId` upserts and groups semantically similar vectors using Breadth-First Search (BFS) clustering over Hamming distances.
4. **The Graph Neural Network Scorer (`gnn_scorer.py`):** The intelligence filter. It analyzes raw LSH clusters to calculate a `0-100` **Artificiality Score**. By analyzing topological Semantic Density ($D$) and Arrival Velocity ($V$), it proves whether a cluster is a slow, sparse organic rumor (`Score < 50`) or a dense, high-speed automated botnet (`Score > 85`).

## ⚡ Key Features
* **Zero-Cost Client Exfiltration:** Neural network inference happens entirely on the user's local CPU/GPU via `transformers.js`, preserving user privacy while crowd-sourcing threat intelligence.
* **Anti-Sybil Data Poisoning Defense:** Server strictly enforces L2-norm vector validation to prevent adversaries from injecting fake alpha.
* **Browser-Native Threat Gauge:** A lightweight, math-drawn SVG extension popup that calculates a 0-100 threat score at 60fps via a read-only Mutex bypass.
* **Enterprise Threat Dashboard:** A dark-mode, Tailwind-powered UI polling the server to render live semantic clusters and GNN badges (`🌱 ORGANIC`, `⚠ SUSPICIOUS`, `🤖 BOTNET SWARM`).

---

## 🛠️ Installation & Setup

### Prerequisites
* **Python 3.10+**
* **Mozilla Firefox** (Required. Chrome's strict Service Worker limits will kill the heavy WASM neural network compilation).

### 1. Backend Setup
Clone the repo and set up your virtual environment:

git clone [https://github.com/jayjz/psyop.git](https://github.com/jayjz/psyop.git)
cd psyop
python3 -m venv venv
source venv/bin/activate


Install the required Python packages:
# Force CPU-only PyTorch to prevent massive GPU driver bloat
TMPDIR=./piptmp pip install torch --index-url [https://download.pytorch.org/whl/cpu](https://download.pytorch.org/whl/cpu)
TMPDIR=./piptmp pip install fastapi uvicorn pydantic camoufox sentence-transformers requests networkx

Download the patched Camoufox browser binary (required for Cloudflare evasion):
python -m camoufox fetch

2. Extension Setup (Firefox)

    Open Firefox and navigate to about:debugging#/setup

    Click "Load Temporary Add-on..."

    Select the manifest.json file inside the root of this repository.

    Pin the "Anomaly Tripper" icon to your toolbar.

# 🚀 Operations: Running the Platform

To bring the entire radar network online, you need three terminal windows.

Terminal 1: Boot the Fusion Server

source venv/bin/activate
python fusion_server.py

Terminal 2: Launch the Enterprise Dashboard
Open your web browser and navigate directly to:[http://127.0.0.1:8000/](http://127.0.0.1:8000/)

Terminal 3: Launch the Autonomous Scraper Daemon

source venv/bin/activate
python scrapers/reddit_engine.py

The daemon will continuously scrape, embed, and post to the server, sleeping for 60 seconds between cycles to avoid rate limits.
# 🧮 The Mathematics of Deception
Cosine Random Projection LSH

Instead of sending raw text or heavy 384-float arrays over the wire, the extension projects the vectors against a deterministic hypersphere matrix, converting them into ultra-compressed 128-bit uint8 binary signatures.
The GNN Artificiality Score

The backend evaluates the shape of a lie using pure matrix topology:
Score = round(50 * D + 50 * V)

    Density (D): nx.density(G). Measures how identical the posts are. Botnets are tight cliques (D≈1.0). Human rumors are sparse chains (D≈0.4).

    Velocity (V): 1.0 - (span_seconds / 90.0). Measures speed. Botnets hit the wire instantly (V≈0.95). Humans react slowly over minutes (V≈0.20).

📜 Development Rules & Project Truths

    The Firefox MV3 WASM Law: The extension manifest.json MUST use the Event Page architecture ("scripts": ["background.js"]). Do NOT change this to "service_worker".

    The Scraper Network Law: Playwright/Camoufox scrapers MUST NOT use DOM selectors to extract JSON data. Firefox renders a JSON viewer UI that corrupts payloads. Always intercept the raw HTTP response (response.json()).

Built for the edge. Engineered for the truth.