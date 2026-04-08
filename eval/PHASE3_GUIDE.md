# Phase 3: Measurement of Faithfulness — Implementation Guide

---

## Part 1: Curate Golden Evaluation Dataset

| # | Task | Status |
|---|------|--------|
| 1.1 | Define the dataset schema (what fields each entry needs) | ⬜ |
| 1.2 | Write 50–200 Q&A pairs from your actual documentation | ⬜ |
| 1.3 | Categorize questions by difficulty/type | ⬜ |
| 1.4 | Include "unanswerable" questions (expected decline) | ⬜ |
| 1.5 | Store as a versioned JSON file in the repo | ⬜ |

### 1.1 — Dataset Schema

Create a file `eval/golden_dataset.json`. Each entry should have:

```json
{
  "id": "q001",
  "question": "How do I configure transcoding?",
  "expected_answer": "To configure transcoding, you need to...",
  "expected_sources": ["https://docs.transparentedge.eu/config/transcoding"],
  "answerable": true,
  "category": "configuration",
  "difficulty": "easy"
}
```

Key fields:

- **`question`** — the user query
- **`expected_answer`** — your manually verified correct answer (doesn't need to be word-for-word, it's a reference)
- **`expected_sources`** — which source URLs should be cited
- **`answerable`** — `true` or `false`. Include ~10–20% unanswerable questions to test that your system declines correctly
- **`category`** — helps you analyze which topics perform worst (e.g., "security", "configuration", "integrations")
- **`difficulty`** — "easy" (single chunk answer), "medium" (multi-chunk), "hard" (requires reasoning across chunks)

### 1.2–1.4 — Writing the Q&A Pairs

**How to curate efficiently:**

1. Open your documentation site (`docs.transparentedge.eu`)
2. For each page, write 2–3 questions a real user would ask
3. Write the expected answer by reading the page yourself
4. Note the source URL
5. Write 10–20 questions that are **deliberately unanswerable** from your docs (e.g., "What is the pricing for enterprise plans?" if pricing isn't in the docs). For these, set `"answerable": false` and `"expected_answer": ""`

**Aim for this distribution:**

- ~40% easy (answer is clearly in one chunk)
- ~40% medium (answer spans 2–3 chunks)
- ~20% unanswerable (system should decline)

---

## Part 2: Offline Evaluation Script

| # | Task | Status |
|---|------|--------|
| 2.1 | Create `eval/run_eval.py` — loads golden dataset, runs pipeline per question | ⬜ |
| 2.2 | Implement metric: **Faithfulness Score** (from your judge) | ⬜ |
| 2.3 | Implement metric: **Citation Precision** (are cited sources correct?) | ⬜ |
| 2.4 | Implement metric: **Citation Recall** (are expected sources cited?) | ⬜ |
| 2.5 | Implement metric: **Decline Accuracy** (does it correctly decline unanswerable?) | ⬜ |
| 2.6 | Implement metric: **Answer Similarity** (semantic similarity to expected answer) | ⬜ |
| 2.7 | Aggregate metrics, compare against thresholds, output report | ⬜ |
| 2.8 | Save results to `eval/results/` as JSON with timestamp | ⬜ |

### 2.1 — Script Structure

`eval/run_eval.py` should follow this flow:

```
1. Load golden_dataset.json
2. For each entry:
   a. Run your retrieval pipeline (get chunks)
   b. Run your LLM (get response)
   c. Run Layer 1 (post_process_chat_response)
   d. Run Layer 2 (judge_faithfulness)
   e. Compute metrics for this entry
   f. Store per-entry results
3. Aggregate all per-entry metrics into overall scores
4. Compare against thresholds
5. Print report + save JSON
6. Exit with code 0 (pass) or 1 (fail)
```

**Important:** Import your existing functions from `test-app.py` — don't rewrite the pipeline. You want to evaluate the **actual** pipeline, not a copy of it.

### 2.2 — Faithfulness Score

You already have this from `judge_faithfulness`. For each entry:

```python
faithfulness_score = judge_result.get("faithfulness_score", 0.0)
```

Aggregate: **mean faithfulness score** across all answerable questions.

### 2.3 — Citation Precision

"Of the sources the system cited, how many are correct?"

```python
cited_sources = set(result["citations"])           # what the system cited
expected_sources = set(entry["expected_sources"])   # what should have been cited
precision = len(cited_sources & expected_sources) / len(cited_sources) if cited_sources else 0
```

### 2.4 — Citation Recall

"Of the sources that should have been cited, how many did the system actually cite?"

```python
recall = len(cited_sources & expected_sources) / len(expected_sources) if expected_sources else 0
```

### 2.5 — Decline Accuracy

For **unanswerable** questions (`"answerable": false`):

- If the system declined → **True Negative** ✅
- If the system answered → **False Positive** ❌

For **answerable** questions (`"answerable": true`):

- If the system answered → **True Positive** ✅
- If the system declined → **False Negative** ❌

```python
decline_accuracy = (true_negatives + true_positives) / total_questions
```

### 2.6 — Answer Similarity (optional but valuable)

Use your embedding model to compute cosine similarity between the generated answer and the expected answer:

```python
from sklearn.metrics.pairwise import cosine_similarity

gen_embedding = embedder.embed_query(generated_answer)
exp_embedding = embedder.embed_query(expected_answer)
similarity = cosine_similarity([gen_embedding], [exp_embedding])[0][0]
```

This catches cases where the answer is "correct" but phrased completely differently.

### 2.7 — Thresholds

Define pass/fail thresholds in a config file `eval/thresholds.json`:

```json
{
  "min_faithfulness_score": 0.8,
  "min_citation_precision": 0.7,
  "min_citation_recall": 0.6,
  "min_decline_accuracy": 0.85,
  "min_answer_similarity": 0.6
}
```

The script should exit with code `1` if **any** metric falls below its threshold.

### 2.8 — Output Report

Print a table and save JSON:

```
============ EVALUATION REPORT ============
Total questions:       50
Answerable:            40
Unanswerable:          10

METRIC                  SCORE    THRESHOLD   STATUS
Faithfulness Score      0.87     0.80        ✅ PASS
Citation Precision      0.75     0.70        ✅ PASS
Citation Recall         0.58     0.60        ❌ FAIL
Decline Accuracy        0.90     0.85        ✅ PASS
Answer Similarity       0.72     0.60        ✅ PASS

RESULT: ❌ FAIL (Citation Recall below threshold)
```

---

## Part 3: CI/CD Integration

| # | Task | Status |
|---|------|--------|
| 3.1 | Create GitHub Actions workflow `.github/workflows/eval.yml` | ⬜ |
| 3.2 | Set up secrets (HuggingFace API token, Langfuse keys) | ⬜ |
| 3.3 | Ensure ChromaDB data is accessible in CI (or use a fixture) | ⬜ |
| 3.4 | Run `eval/run_eval.py` on every PR | ⬜ |
| 3.5 | Fail the build if exit code is 1 | ⬜ |

### 3.1 — GitHub Actions Workflow

Create `.github/workflows/eval.yml`:

```yaml
name: RAG Evaluation
on:
  pull_request:
    branches: [main]

jobs:
  evaluate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.13"
      - name: Install dependencies
        run: pip install -r requirements.txt
      - name: Run evaluation
        env:
          HUGGINGFACEHUB_API_TOKEN: ${{ secrets.HUGGINGFACEHUB_API_TOKEN }}
          LANGFUSE_PUBLIC_KEY: ${{ secrets.LANGFUSE_PUBLIC_KEY }}
          LANGFUSE_SECRET_KEY: ${{ secrets.LANGFUSE_SECRET_KEY }}
          LANGFUSE_HOST: ${{ secrets.LANGFUSE_HOST }}
        run: python eval/run_eval.py
        # Script exits with code 1 if any metric fails → build fails automatically
```

### 3.2 — GitHub Secrets

In your GitHub repo → Settings → Secrets and variables → Actions, add:

- `HUGGINGFACEHUB_API_TOKEN`
- `LANGFUSE_PUBLIC_KEY`
- `LANGFUSE_SECRET_KEY`
- `LANGFUSE_HOST`

### 3.3 — ChromaDB in CI

Your current setup uses a persisted ChromaDB on disk. In CI you have three options:

- **Option A:** Commit a small test ChromaDB snapshot to the repo (e.g., `eval/fixtures/chroma_db/`) — fast but increases repo size
- **Option B:** Re-ingest a small subset of docs in CI before running eval — slower but always fresh
- **Option C:** Use a remote ChromaDB server that CI connects to — cleanest but requires infrastructure

For starting out, **Option A** is simplest.

---

## Recommended Implementation Order

1. **Start with the dataset** (1.1–1.5) — this is the foundation. Without good test data, nothing else matters.
2. **Build the eval script** (2.1–2.8) — get it running locally first.
3. **CI/CD last** (3.1–3.5) — once the script works locally, wrapping it in GitHub Actions is straightforward.

---

## File Structure When Complete

```
eval/
├── PHASE3_GUIDE.md          ← this file
├── golden_dataset.json       ← 50–200 Q&A pairs
├── thresholds.json           ← pass/fail thresholds
├── run_eval.py               ← evaluation script
└── results/                  ← timestamped evaluation results
    └── eval_2026-03-13T14:30:00.json

.github/
└── workflows/
    └── eval.yml              ← CI/CD workflow
```
