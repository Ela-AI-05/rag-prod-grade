# RAG Pipeline — 3D Visualization Plan (Three.js)

## Overview

An interactive, step-by-step 3D learning experience that walks users through each stage of a RAG pipeline. Every number, distance, probability, and token count displayed is mathematically accurate — computed from real data, not approximated.

### Navigation

A pipeline rail at the top showing all 8 stages as connected nodes. The active stage glows. Users navigate with **Previous / Next / Reset** buttons, or click any stage node to jump directly. Each stage has its own 3D scene with smooth camera transitions between them.

---

## Stage 1: Document Loading

**Visual:** Three floating portals (colored differently) — blue for Web, red for PDF, purple for GitHub. Documents (styled as 3D cards with favicons/icons) stream out of each portal and land on a conveyor belt moving toward Stage 2.

**Interactive:**
- Hover a document card → flips to show raw content preview
- Click a portal → shows URL list / file list loading
- Failed loads fall off the belt with a red flash (like timeout errors)

**Learning point:** Different source types need different loaders, some sources fail.

---

## Stage 2: Chunking

**Visual:** A long 3D scroll/ribbon representing a full document unrolls horizontally. A glowing blade slides across it, slicing it into chunks. The overlap region between chunks glows in a shared color (amber) so you can see the 100-token overlap visually.

**Interactive:**
- Slider: chunk_size (200–1000) — blade spacing changes live, chunk count updates
- Slider: overlap (0–200) — amber overlap region grows/shrinks
- Hover a chunk → highlights its text, shows token count
- Drag to see chunks from different documents

**Learning point:** Why overlap matters (context continuity at boundaries), token vs character counting.

### Mathematical Accuracy

- Token counts via tiktoken (cl100k_base encoding), NOT character counts
- Overlap must show the exact shared tokens between adjacent chunks
- Chunk boundaries must respect the separator hierarchy (`\n\n` → `\n` → `. ` → ` `)
- When user drags the chunk_size slider, don't fake it — pre-compute results for chunk_size values at intervals (200, 300, 400, 500, 600, 700, 800, 1000) using the actual `RecursiveCharacterTextSplitter.from_tiktoken_encoder`. Ship all as JSON.

**Pre-computed data format:**

```json
{
  "original_text": "Full document text...",
  "total_tokens": 1847,
  "chunks": [
    {
      "text": "chunk 1 text...",
      "token_count": 598,
      "start_token": 0,
      "end_token": 598,
      "overlap_with_next": "shared text between chunk 1 and 2...",
      "overlap_token_count": 100,
      "split_separator": "\\n\\n"
    }
  ]
}
```

---

## Stage 3: Embedding

**Visual:** Chunks start as flat text cards on the left, then one by one they transform — the text dissolves into a glowing particle that shoots into a 3D coordinate space on the right. Similar chunks (same topic) cluster together naturally.

**Clusters visible:**
- Streaming Protocols (HLS, DASH) — blue particles
- DRM/Content Protection — red particles
- Video Codecs — green particles
- Business Models — yellow particles
- CDN/Delivery — orange particles

**Interactive:**
- Drag to orbit the 3D space
- Scroll to zoom in/out
- Hover a point → shows chunk text + source in a tooltip
- Toggle "Show dimensions" → axes appear with labels like "Dimension 1", "Dimension 2" (PCA reduced)
- Toggle "Show connections" → lines between chunks from the same source document

**Learning point:** Semantically similar content clusters together even from different sources, embeddings capture meaning not just keywords.

### Mathematical Accuracy

- Real 384-dimensional vectors from `all-MiniLM-L6-v2`
- 3D positions via real PCA reduction, not random placement
- Distances between points must reflect actual cosine similarity
- PCA `explained_variance_ratio_` must be displayed so viewers know how much information the 3D projection captures (e.g., "3D projection captures 34% of variance")

**Pre-computed data format:**

```json
[
  {
    "chunk_id": "web_abc123",
    "text": "HLS is a streaming protocol...",
    "source_type": "web",
    "source_uri": "https://...",
    "token_count": 487,
    "position_3d": [1.23, -0.45, 0.78],
    "vector_384d": [0.012, -0.034, "..."],
    "top_5_similar": [
      {"chunk_id": "web_def456", "cosine_sim": 0.92}
    ]
  }
]
```

**Additional metadata:**

```json
{
  "pca_explained_variance_ratio": [0.18, 0.11, 0.05],
  "total_variance_captured": 0.34
}
```

---

## Stage 4: Vector Store

**Visual:** The 3D embedding space from Stage 3 gets enclosed in a translucent cube labeled "ChromaDB — ott_docs collection". Grid lines appear showing spatial indexing. A counter displays total chunk count.

**Interactive:**
- Click "Inspect" on any point → shows its metadata (chunk_id, source_type, source_uri, ingested_at)
- Toggle "Show batches" → chunks color-coded by ingestion batch (showing the 5000-batch-size splits)
- Search box → type a term, matching chunks glow

**Learning point:** Vector store = organized spatial index for fast similarity lookup, metadata travels with embeddings.

---

## Stage 5: Query & Retrieval

**Visual:** An input field appears at the top. When a query is typed (or auto-plays "What is HLS?"), the query text transforms into a glowing gold particle (same embedding process as Stage 3). The gold particle flies into the vector store cube. Concentric rings radiate outward from it. The nearest k chunks light up and pull out of the store, connected by distance lines. Distance values shown on each line.

**Interactive:**
- Slider: k (1–20) → more/fewer chunks pull out
- Select from pre-computed queries → see different chunks retrieved
- Toggle "Show distances" → numerical cosine similarity on each line
- Toggle "Show all candidates" → see the broader neighborhood, not just top-k

**Learning point:** Query gets embedded into the same space, retrieval = finding nearest neighbors, k controls how much context the LLM gets.

### Mathematical Accuracy

- Query embedding is the real vector from the same model
- Cosine similarity scores are real, computed as:
  `cosine_sim(A, B) = (A · B) / (||A|| × ||B||)`
- Ranked results must match actual retrieval order
- Distance lines must be proportional to actual similarity

**Pre-computed data format:**

```json
{
  "query": "What is HLS?",
  "query_position_3d": [0.89, -0.12, 0.56],
  "results": [
    {
      "chunk_id": "web_abc123",
      "cosine_similarity": 0.8734,
      "rank": 1,
      "text_preview": "HLS (HTTP Live Streaming) is..."
    }
  ],
  "non_results_sample": [
    {
      "chunk_id": "web_biz001",
      "cosine_similarity": 0.2103,
      "text_preview": "AVOD stands for advertising..."
    }
  ]
}
```

**Note:** Custom queries in-browser require an API endpoint to embed in real-time. Alternatively, limit to pre-computed queries for full accuracy.

---

## Stage 6: Prompt Assembly

**Visual:** A 3D workbench scene. Three layers stack vertically:
- Top layer (gold): System message card — "You are an OTT expert..."
- Middle layer (blue): Retrieved chunks arranged as numbered cards [1], [2], [3], [4], [5] with source badges (Web/PDF/GitHub icons)
- Bottom layer (green): User question card

These three layers compress together into a single prompt envelope that seals shut.

**Interactive:**
- Click any chunk card → expands to show full text
- Drag chunks to reorder → shows how order might affect the response
- Toggle "Show token count" → each layer shows its token usage, total shown

**Learning point:** The LLM doesn't see your vector store — it only sees this assembled prompt. Context window = limited space.

### Mathematical Accuracy

- Token counts for system message, each chunk, and question — all via tiktoken
- Total token count must be the actual sum
- Context window limit visualization must use real model limits (Qwen 2.5 7B = 32,768 tokens)

**Pre-computed data format:**

```json
{
  "system_message": {
    "text": "You are an OTT expert...",
    "token_count": 89
  },
  "chunks": [
    {"index": 1, "text": "[1] (Source: ...) ...", "token_count": 487},
    {"index": 2, "text": "[2] (Source: ...) ...", "token_count": 512}
  ],
  "question": {
    "text": "What is HLS?",
    "token_count": 6
  },
  "total_prompt_tokens": 1936,
  "model_context_window": 32768,
  "usage_percentage": 5.9
}
```

---

## Stage 7: LLM Generation & Hyperparameters

**Visual:** The prompt envelope enters a "brain" structure (stylized neural network or glowing processing orb). Inside, tokens stream out one by one into an answer panel. When a citation like [2] appears, it glows and a faint line traces back to chunk [2] from Stage 6.

**Interactive:**
- Knob: temperature (0–2) → bar chart of probabilities resizes live
- Knob: top_k (1–50) → shows how many candidate tokens are considered
- Knob: top_p (0.1–1.0) → cumulative probability fill, tokens below threshold dim out
- Play/pause token generation to observe step by step
- Actual probability values displayed on each bar (e.g., "streaming: 72.3%")
- The math formula visible on screen with current values substituted

**Learning point:** LLM picks one token at a time, temperature/top_k/top_p control the randomness of each pick. For RAG, low values = stay factual.

### Mathematical Accuracy — Critical

All three controls must show real probability distributions, not approximations.

**Temperature formula:**

```
Given logits L = [l₁, l₂, ..., lₙ]
P(token_i) = exp(lᵢ / T) / Σⱼ exp(lⱼ / T)
```

**Use real logits.** Pre-compute one generation step from the actual model:

```json
{
  "step": 1,
  "preceding_text": "HLS is a",
  "top_20_tokens": [
    {"token": " streaming", "logit": 8.42},
    {"token": " protocol", "logit": 7.91},
    {"token": " video", "logit": 6.13},
    {"token": " media", "logit": 5.87},
    {"token": " HTTP", "logit": 5.21},
    {"token": " standard", "logit": 4.45},
    {"token": " technology", "logit": 3.98},
    {"token": " format", "logit": 3.72},
    {"token": " live", "logit": 3.51},
    {"token": " popular", "logit": 2.89}
  ]
}
```

**Computed in-browser (these are simple enough to be real-time):**

```javascript
// Temperature — softmax with temperature scaling
function applySoftmax(logits, temperature) {
    const scaled = logits.map(l => l / temperature);
    const maxLogit = Math.max(...scaled); // subtract max for numerical stability
    const exps = scaled.map(l => Math.exp(l - maxLogit));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map(e => e / sum);
}

// Top-K — keep only top k tokens, redistribute probability mass
function applyTopK(probs, tokens, k) {
    const sorted = tokens.map((t, i) => ({...t, prob: probs[i]}))
                         .sort((a, b) => b.prob - a.prob);
    const topK = sorted.slice(0, k);
    const sum = topK.reduce((a, t) => a + t.prob, 0);
    return topK.map(t => ({...t, prob: t.prob / sum}));
}

// Top-P — keep smallest set where cumulative probability >= p
function applyTopP(probs, tokens, p) {
    const sorted = tokens.map((t, i) => ({...t, prob: probs[i]}))
                         .sort((a, b) => b.prob - a.prob);
    let cumulative = 0;
    const selected = [];
    for (const t of sorted) {
        cumulative += t.prob;
        selected.push(t);
        if (cumulative >= p) break;
    }
    const sum = selected.reduce((a, t) => a + t.prob, 0);
    return selected.map(t => ({...t, prob: t.prob / sum}));
}
```

**Visual must show at different temperature values:**
- T=0.01: one bar dominates (~99%)
- T=1.0: bars are more spread
- T=2.0: nearly uniform distribution

---

## Stage 8: Citation Mapping

**Visual:** The final answer text floats in the center. Each [1], [2] citation is highlighted. Glowing lines trace from each citation back through the pipeline:

`[2]` → chunk card → embedding point in vector space → original source document card with URL

A "Sources" panel appears below listing each cited source with its type badge.

**Interactive:**
- Click any citation → camera follows the trace line all the way back to the source
- Toggle "Show uncited chunks" → shows which retrieved chunks the LLM didn't use
- Toggle "No answer detection" → shows what happens when chunks don't support the question

**Learning point:** Citations provide traceability. Users can verify the answer against the original source.

### Mathematical Accuracy

- [1], [2] in the answer map to the exact chunk indices from Stage 6
- Source URIs must match the real metadata
- If a citation [3] appears but only 2 chunks were retrieved, flag it as an error (hallucinated citation)

---

## Bonus: Full Pipeline Overview

A bird's-eye view showing all 8 stages connected by flowing particle streams. Data flows from left (sources) to right (cited answer). Each stage is a miniature of its 3D scene. Users can click any stage to dive back in.

```
[Sources] → [Chunks] → [Embeddings] → [Vector Store] → [Retrieval] → [Prompt] → [LLM] → [Answer + Citations]
```

---

## Pre-computation Script

All real data gets exported by one Python script:

```
scripts/export_viz_data.py → frontend/public/data/
    ├── chunking_samples.json      # Stage 2
    ├── embeddings_3d.json         # Stage 3
    ├── similarity_matrix.json     # Stage 3
    ├── sample_queries.json        # Stage 5
    ├── prompt_assembly.json       # Stage 6
    ├── logits_sample.json         # Stage 7
    └── full_pipeline_trace.json   # Stage 8 (end-to-end trace for a sample query)
```

This script runs against the real ChromaDB store, real embeddings model, and real LLM — so every number in the visualization is grounded in actual data.

---

## Tech Stack

- **Three.js** — core 3D rendering
- **@react-three/fiber** + **@react-three/drei** — React integration
- **TWEEN.js** or **gsap** — smooth transitions between stages
- **PCA** (sklearn) — pre-compute 3D positions from real embeddings

---

## Time Estimates

| Stage | Time |
|-------|------|
| Pre-computation script (`export_viz_data.py`) | 2 hrs |
| Stage 1: Document Loading | 2 hrs |
| Stage 2: Chunking | 3 hrs |
| Stage 3: Embedding (3D space) | 4 hrs |
| Stage 4: Vector Store | 2 hrs |
| Stage 5: Query & Retrieval | 3 hrs |
| Stage 6: Prompt Assembly | 2 hrs |
| Stage 7: LLM Hyperparameters | 4 hrs |
| Stage 8: Citation Mapping | 2 hrs |
| Navigation + transitions | 2 hrs |
| Full pipeline overview | 2 hrs |
| **Total** | **~28 hrs** |
