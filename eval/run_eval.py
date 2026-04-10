"""
Offline evaluation script for the Uplynk RAG pipeline.

Loads the golden dataset, runs each question through the actual pipeline,
computes 5 metrics, compares against thresholds, and exits 0 (pass) or 1 (fail).

Usage:
    python eval/run_eval.py                  # run full eval
    python eval/run_eval.py --limit 5        # run first 5 questions only (for testing)
    python eval/run_eval.py --dry-run        # validate dataset without calling the pipeline
"""

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from urllib.parse import urlparse

# Resolve the project root's src/ directory so we can import pipeline modules
# e.g. "/Volumes/Development/ela-ai/rag-prod-grade/src"
SRC_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src")
# Prepend to sys.path so `from config import ...` resolves to src/config.py
sys.path.insert(0, SRC_DIR)

# e.g. "/Volumes/Development/ela-ai/rag-prod-grade/eval"
EVAL_DIR = os.path.dirname(os.path.abspath(__file__))
# e.g. ".../eval/golden_dataset.json"
DATASET_PATH = os.path.join(EVAL_DIR, "golden_dataset.json")
# e.g. ".../eval/thresholds.json"
THRESHOLDS_PATH = os.path.join(EVAL_DIR, "thresholds.json")
# e.g. ".../eval/results"
RESULTS_DIR = os.path.join(EVAL_DIR, "results")


def load_dataset(path: str = DATASET_PATH) -> list[dict]:
    """Load the golden dataset JSON.

    Returns: list of dicts, each with keys:
        {"id", "question", "expected_answer", "expected_sources", "answerable", "category", "difficulty"}
    Example entry:
        {"id": "q1", "question": "How do I set up live slicer?", "answerable": true, ...}
    """
    with open(path, "r") as f:
        return json.load(f)


def load_thresholds(path: str = THRESHOLDS_PATH) -> dict:
    """Load pass/fail thresholds.

    Returns: e.g. {"min_faithfulness_score": 0.8, "min_citation_precision": 0.7,
                    "min_citation_recall": 0.6, "min_decline_accuracy": 0.85,
                    "min_answer_similarity": 0.6}
    """
    with open(path, "r") as f:
        return json.load(f)


def _import_pipeline():
    """Lazy import of heavy pipeline modules (avoids model downloads for --dry-run).

    Returns a dict of all dependencies so they can be accessed by name
    without polluting the module namespace.
    """
    import numpy as np
    from sklearn.metrics.pairwise import cosine_similarity as cos_sim
    from langchain_core.messages import HumanMessage, SystemMessage

    from categories import classify_query
    from chunker import load_parent_store, swap_children_to_parents
    from config import PROMPT_VERSION, embedder
    from llm import generate
    from prompts import get_system_message, get_decline_message, format_context, format_query
    from app import enforce_citations
    from judge import judge_faithfulness
    from retriever import retrieve

    return {
        "np": np,
        "cos_sim": cos_sim,
        "HumanMessage": HumanMessage,
        "SystemMessage": SystemMessage,
        "classify_query": classify_query,
        "load_parent_store": load_parent_store,
        "swap_children_to_parents": swap_children_to_parents,
        "PROMPT_VERSION": PROMPT_VERSION,
        "embedder": embedder,
        "generate": generate,
        "get_system_message": get_system_message,
        "get_decline_message": get_decline_message,
        "format_context": format_context,
        "format_query": format_query,
        "enforce_citations": enforce_citations,
        "judge_faithfulness": judge_faithfulness,
        "retrieve": retrieve,
    }


# Module-level singleton — None until first call to _get_deps()
_deps = None


def _get_deps():
    """Singleton accessor; imports pipeline modules once and caches them."""
    global _deps
    if _deps is None:
        _deps = _import_pipeline()
    return _deps


def normalize_url(url: str) -> str:
    """Normalize a URL for comparison (strip trailing slash, lowercase).

    Example:
        normalize_url("https://Docs.Uplynk.com/page/")
        → "https://docs.uplynk.com/page"
    """
    # urlparse("https://docs.uplynk.com/page/")
    # → ParseResult(scheme='https', netloc='docs.uplynk.com', path='/page/', ...)
    parsed = urlparse(url.lower().strip())
    # "/page/" → "/page"
    path = parsed.path.rstrip("/")
    # → "https://docs.uplynk.com/page"
    return f"{parsed.scheme}://{parsed.netloc}{path}"


def compute_citation_precision(cited_sources: list[str], expected_sources: list[str]) -> float:
    """What fraction of cited sources are relevant (appear in expected).

    Example:
        cited_sources    = ["https://a.com", "https://b.com", "https://c.com"]
        expected_sources = ["https://a.com", "https://b.com"]
        cited & expected = {"https://a.com", "https://b.com"}  → 2 matches
        precision = 2 / 3 = 0.667
    """
    if not cited_sources:
        return 0.0
    cited = {normalize_url(u) for u in cited_sources}
    expected = {normalize_url(u) for u in expected_sources}
    # len(cited & expected) = number of correctly cited sources
    return len(cited & expected) / len(cited)


def compute_citation_recall(cited_sources: list[str], expected_sources: list[str]) -> float:
    """What fraction of expected sources were actually cited.

    Example:
        cited_sources    = ["https://a.com"]
        expected_sources = ["https://a.com", "https://b.com"]
        cited & expected = {"https://a.com"}  → 1 match
        recall = 1 / 2 = 0.5
    """
    # If nothing was expected, recall is trivially perfect
    if not expected_sources:
        return 1.0
    cited = {normalize_url(u) for u in cited_sources}
    expected = {normalize_url(u) for u in expected_sources}
    return len(cited & expected) / len(expected)


def compute_answer_similarity(generated: str, expected: str) -> float:
    """Cosine similarity between embeddings of generated vs expected answer.

    Example output: 0.87 (high similarity) or 0.34 (low similarity)
    Range: [-1.0, 1.0] but typically [0.0, 1.0] for text embeddings
    """
    if not generated or not expected:
        return 0.0
    deps = _get_deps()
    # Embed both strings into dense vectors, e.g. [0.012, -0.045, ..., 0.031] (768-dim)
    gen_emb = deps["embedder"].embed_query(generated)
    exp_emb = deps["embedder"].embed_query(expected)
    # cos_sim returns a 2D array, e.g. [[0.87]] — extract the scalar
    return float(deps["cos_sim"]([gen_emb], [exp_emb])[0][0])


def run_pipeline(question: str, parent_store: dict, k: int = 15) -> dict:
    """Run the full RAG pipeline for a single question.

    Returns dict with keys:
        {"answer": str, "citations": list, "categories_used": list,
         "declined": bool, "faithful": bool|None, "faithfulness_score": float|None}
    """
    deps = _get_deps()

    # Step 1: Classify the query into categories
    # e.g. ["live_slicer", "encoding"] — used to filter retrieval to relevant doc sections
    categories = deps["classify_query"](
        question, lambda msgs: deps["generate"](msgs, max_new_tokens=50)
    )
    # Deduplicate while preserving order
    # e.g. ["live_slicer", "encoding", "live_slicer"] → ["live_slicer", "encoding"]
    categories = list(dict.fromkeys(categories))

    # Step 2: Retrieve child chunks from the vector store
    # Returns list of Document objects; empty list if nothing relevant found
    retrieved_children = deps["retrieve"](query=question, k=k, categories=categories)

    # If retrieval found nothing, decline to answer
    if not retrieved_children:
        decline_msg = deps["get_decline_message"](deps["PROMPT_VERSION"])
        return {
            "answer": decline_msg,
            "citations": [],
            "categories_used": categories,
            "declined": True,
            "faithful": None,
            "faithfulness_score": None,
        }

    # Step 3: Swap child chunks for their parent chunks (broader context)
    # e.g. 15 child chunks → ~5-8 unique parent chunks
    parent_chunks = deps["swap_children_to_parents"](retrieved_children, parent_store)

    if not parent_chunks:
        decline_msg = deps["get_decline_message"](deps["PROMPT_VERSION"])
        return {
            "answer": decline_msg,
            "citations": [],
            "categories_used": categories,
            "declined": True,
            "faithful": None,
            "faithfulness_score": None,
        }

    # Step 4: Format context and query for the LLM
    # context = "Source [1]: ...\nSource [2]: ..." — structured context block
    context = deps["format_context"](parent_chunks, version=deps["PROMPT_VERSION"])
    # query_text = context + "\n\nQuestion: ..." — full prompt for the user turn
    query_text = deps["format_query"](context, question, version=deps["PROMPT_VERSION"])

    # Step 5: Build chat messages and call the LLM
    messages = [
        deps["SystemMessage"](content=deps["get_system_message"](deps["PROMPT_VERSION"])),
        deps["HumanMessage"](content=query_text),
    ]
    # llm_response = raw string output from the LLM
    llm_response = deps["generate"](messages, max_new_tokens=2048)

    # Step 6: Post-process — verify all citations reference actual source chunks
    # result = {"valid": bool, "answer": str, "citations": [{"source": url, ...}, ...]}
    result = deps["enforce_citations"](llm_response, parent_chunks, version=deps["PROMPT_VERSION"])

    # Check if this answer should be treated as a decline
    decline_msg = deps["get_decline_message"](deps["PROMPT_VERSION"])
    # Declined if citations were invalid OR the LLM output the decline message itself
    is_declined = not result["valid"] or decline_msg.lower() in result["answer"].lower()

    output = {
        "answer": result["answer"],
        "citations": result["citations"],
        "categories_used": categories,
        "declined": is_declined,
        "faithful": None,
        "faithfulness_score": None,
    }

    # Step 7: If the answer is valid and has citations, run faithfulness judge
    if result["valid"] and result["citations"]:
        # judge_result = {"faithful": True/False, "score": 0.0–1.0}
        judge_result = deps["judge_faithfulness"](
            user_query=question,
            retrieved_chunks=parent_chunks,
            llm_response=result["answer"],
            version=deps["PROMPT_VERSION"],
        )
        output["faithful"] = judge_result["faithful"]
        output["faithfulness_score"] = judge_result["score"]

        # If judged unfaithful, override the answer with a decline
        # (prefer refusing over hallucinating)
        if not judge_result["faithful"]:
            output["answer"] = decline_msg
            output["citations"] = []
            output["declined"] = True

    return output


def evaluate(dataset: list[dict], parent_store: dict, limit: int | None = None) -> dict:
    """Run evaluation across the dataset and compute aggregate metrics.

    Returns:
        {"metrics": {5 floats}, "summary": {counts}, "per_entry": [per-question results]}
    """
    # Optionally slice to first N entries (for quick testing)
    entries = dataset[:limit] if limit else dataset
    total = len(entries)

    # Split dataset for confusion matrix reporting
    answerable_entries = [e for e in entries if e["answerable"]]
    unanswerable_entries = [e for e in entries if not e["answerable"]]

    # Accumulators for computing averages
    per_entry_results = []
    faithfulness_scores = []     # e.g. [0.9, 0.85, 0.95, ...]
    citation_precisions = []     # e.g. [1.0, 0.67, 0.5, ...]
    citation_recalls = []        # e.g. [1.0, 0.5, 1.0, ...]
    answer_similarities = []     # e.g. [0.88, 0.72, 0.91, ...]

    # Confusion matrix counters
    true_positives = 0   # answerable AND system answered
    true_negatives = 0   # unanswerable AND system declined
    false_positives = 0  # unanswerable BUT system answered (hallucination risk)
    false_negatives = 0  # answerable BUT system declined (missed opportunity)

    for i, entry in enumerate(entries, 1):
        qid = entry["id"]              # e.g. "q1"
        question = entry["question"]   # e.g. "How do I configure a live slicer?"
        is_answerable = entry["answerable"]  # True or False

        # Progress indicator: "[1/30] q1: How do I configure a live slicer?..."
        print(f"\n[{i}/{total}] {qid}: {question[:80]}...")
        t0 = time.time()

        try:
            result = run_pipeline(question, parent_store)
        except Exception as exc:
            # e.g. "  ERROR: Connection timeout"
            print(f"  ERROR: {exc}")
            per_entry_results.append({
                "id": qid,
                "error": str(exc),
                "skipped": True,
            })
            continue

        elapsed = time.time() - t0  # e.g. 3.2 (seconds)
        was_declined = result["declined"]  # True if system declined to answer
        # Extract source URLs from citations, e.g. ["https://docs.uplynk.com/page1", ...]
        cited_sources = [c["source"] for c in result["citations"]]

        entry_result = {
            "id": qid,
            "question": question,
            "answerable": is_answerable,
            "declined": was_declined,
            "answer_preview": result["answer"][:200],  # first 200 chars for debugging
            "cited_sources": cited_sources,
            "expected_sources": entry["expected_sources"],
            "faithfulness_score": result["faithfulness_score"],
            "elapsed_seconds": round(elapsed, 1),  # e.g. 3.2
        }

        if is_answerable:
            if not was_declined:
                # Correct: system answered an answerable question
                true_positives += 1

                if result["faithfulness_score"] is not None:
                    faithfulness_scores.append(result["faithfulness_score"])

                # Compute citation quality
                precision = compute_citation_precision(cited_sources, entry["expected_sources"])
                recall = compute_citation_recall(cited_sources, entry["expected_sources"])
                citation_precisions.append(precision)   # e.g. 0.667
                citation_recalls.append(recall)          # e.g. 0.5
                entry_result["citation_precision"] = round(precision, 3)
                entry_result["citation_recall"] = round(recall, 3)

                # Compute semantic similarity between generated and expected answer
                similarity = compute_answer_similarity(result["answer"], entry["expected_answer"])
                answer_similarities.append(similarity)  # e.g. 0.87
                entry_result["answer_similarity"] = round(similarity, 3)

                # e.g. "  ANSWERED | faith=0.9 prec=0.67 rec=0.50 sim=0.87 | 3.2s"
                print(f"  ANSWERED | faith={result['faithfulness_score']} prec={precision:.2f} rec={recall:.2f} sim={similarity:.2f} | {elapsed:.1f}s")
            else:
                # Wrong: system declined an answerable question
                false_negatives += 1
                print(f"  FALSE NEGATIVE (should have answered but declined) | {elapsed:.1f}s")
        else:
            if was_declined:
                # Correct: system declined an unanswerable question
                true_negatives += 1
                print(f"  TRUE NEGATIVE (correctly declined) | {elapsed:.1f}s")
            else:
                # Wrong: system answered an unanswerable question
                false_positives += 1
                print(f"  FALSE POSITIVE (should have declined but answered) | {elapsed:.1f}s")

        per_entry_results.append(entry_result)

    # Count how many entries actually ran (exclude errored/skipped)
    evaluated = len([r for r in per_entry_results if not r.get("skipped")])
    # e.g. (20 + 5) / 28 = 0.893
    decline_accuracy = (true_positives + true_negatives) / evaluated if evaluated else 0.0

    np = _get_deps()["np"]
    # Compute mean of each metric list; 0.0 if no data points
    # e.g. np.mean([0.9, 0.85, 0.95]) → 0.9
    metrics = {
        "faithfulness_score": round(float(np.mean(faithfulness_scores)), 4) if faithfulness_scores else 0.0,
        "citation_precision": round(float(np.mean(citation_precisions)), 4) if citation_precisions else 0.0,
        "citation_recall": round(float(np.mean(citation_recalls)), 4) if citation_recalls else 0.0,
        "decline_accuracy": round(decline_accuracy, 4),
        "answer_similarity": round(float(np.mean(answer_similarities)), 4) if answer_similarities else 0.0,
    }

    summary = {
        "total_questions": total,           # e.g. 30
        "evaluated": evaluated,             # e.g. 28 (30 - 2 skipped)
        "answerable": len(answerable_entries),     # e.g. 25
        "unanswerable": len(unanswerable_entries), # e.g. 5
        "true_positives": true_positives,   # e.g. 20
        "true_negatives": true_negatives,   # e.g. 5
        "false_positives": false_positives, # e.g. 0
        "false_negatives": false_negatives, # e.g. 3
        "skipped": total - evaluated,       # e.g. 2
    }

    return {
        "metrics": metrics,
        "summary": summary,
        "per_entry": per_entry_results,
    }


def print_report(results: dict, thresholds: dict) -> bool:
    """Print the evaluation report. Returns True if all metrics pass.

    Example output:
        ========================================================
                      EVALUATION REPORT
        ========================================================
          Total questions:      30
          ...
          METRIC                     SCORE    THRESHOLD   STATUS
          ------------------------------------------------------------
          Faithfulness Score         0.9000         0.80   PASS
          ...
          RESULT: PASS (all metrics above thresholds)
        ========================================================
    """
    metrics = results["metrics"]
    summary = results["summary"]

    print("\n")
    print("=" * 56)
    print("              EVALUATION REPORT")
    print("=" * 56)
    print(f"  Total questions:      {summary['total_questions']}")
    print(f"  Evaluated:            {summary['evaluated']}")
    print(f"  Answerable:           {summary['answerable']}")
    print(f"  Unanswerable:         {summary['unanswerable']}")
    print(f"  Skipped (errors):     {summary['skipped']}")
    print()
    print(f"  True Positives:       {summary['true_positives']}")
    print(f"  True Negatives:       {summary['true_negatives']}")
    print(f"  False Positives:      {summary['false_positives']}")
    print(f"  False Negatives:      {summary['false_negatives']}")
    print()

    # Maps internal metric keys to human-readable labels
    metric_map = {
        "faithfulness_score": "Faithfulness Score",
        "citation_precision": "Citation Precision",
        "citation_recall": "Citation Recall",
        "decline_accuracy": "Decline Accuracy",
        "answer_similarity": "Answer Similarity",
    }
    # Maps metric keys to their corresponding threshold keys in thresholds.json
    threshold_keys = {
        "faithfulness_score": "min_faithfulness_score",
        "citation_precision": "min_citation_precision",
        "citation_recall": "min_citation_recall",
        "decline_accuracy": "min_decline_accuracy",
        "answer_similarity": "min_answer_similarity",
    }

    all_pass = True
    # e.g. "  METRIC                     SCORE    THRESHOLD   STATUS"
    header = f"  {'METRIC':<24} {'SCORE':>8}    {'THRESHOLD':>10}   {'STATUS'}"
    print(header)
    print("  " + "-" * 60)

    for key, label in metric_map.items():
        score = metrics[key]               # e.g. 0.9000
        thr_key = threshold_keys[key]      # e.g. "min_faithfulness_score"
        threshold = thresholds.get(thr_key, 0.0)  # e.g. 0.80
        passed = score >= threshold        # e.g. True (0.90 >= 0.80)
        status = "PASS" if passed else "FAIL"
        if not passed:
            all_pass = False
        # e.g. "  Faithfulness Score         0.9000         0.80   PASS"
        print(f"  {label:<24} {score:>8.4f}    {threshold:>10.2f}   {status}")

    print()
    if all_pass:
        print("  RESULT: PASS (all metrics above thresholds)")
    else:
        # Collect names of all failing metrics for the summary line
        failed = [
            label for key, label in metric_map.items()
            if metrics[key] < thresholds.get(threshold_keys[key], 0.0)
        ]
        # e.g. "  RESULT: FAIL (Citation Recall, Answer Similarity below threshold)"
        print(f"  RESULT: FAIL ({', '.join(failed)} below threshold)")
    print("=" * 56)

    return all_pass


def save_results(results: dict, thresholds: dict) -> str:
    """Save results to eval/results/ as timestamped JSON.

    Example output path: eval/results/eval_2026-04-08T14:30:00.json
    """
    os.makedirs(RESULTS_DIR, exist_ok=True)
    # e.g. "2026-04-08T14:30:00"
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
    # e.g. "eval_2026-04-08T14:30:00.json"
    filename = f"eval_{ts}.json"
    path = os.path.join(RESULTS_DIR, filename)

    # Merge timestamp + thresholds + all results into one output dict
    output = {
        "timestamp": ts,
        "thresholds": thresholds,
        **results,
    }

    with open(path, "w") as f:
        json.dump(output, f, indent=2, default=str)

    print(f"\nResults saved to {path}")
    return path


def main():
    parser = argparse.ArgumentParser(description="Run RAG evaluation")
    parser.add_argument("--limit", type=int, default=None, help="Limit number of questions to evaluate")
    parser.add_argument("--dry-run", action="store_true", help="Validate dataset without running pipeline")
    args = parser.parse_args()

    # --- Phase 1: Load data ---
    print("Loading golden dataset...")
    dataset = load_dataset()  # e.g. list of 30 question dicts
    print(f"  {len(dataset)} questions loaded")  # e.g. "  30 questions loaded"

    answerable = [e for e in dataset if e["answerable"]]
    unanswerable = [e for e in dataset if not e["answerable"]]
    # e.g. "  25 answerable, 5 unanswerable"
    print(f"  {len(answerable)} answerable, {len(unanswerable)} unanswerable")

    thresholds = load_thresholds()
    # e.g. "  Thresholds: {'min_faithfulness_score': 0.8, ...}"
    print(f"  Thresholds: {thresholds}")

    # --- Phase 2 (optional): Dry run validates schema only ---
    if args.dry_run:
        print("\nDry run — validating dataset schema...")
        required = {"id", "question", "expected_answer", "expected_sources", "answerable", "category", "difficulty"}
        errors = []
        for i, entry in enumerate(dataset):
            # Check which required fields are missing from this entry
            missing = required - set(entry.keys())
            if missing:
                # e.g. "  Entry 3 (q4): missing fields {'category', 'difficulty'}"
                errors.append(f"  Entry {i} ({entry.get('id', '?')}): missing fields {missing}")
        if errors:
            print("ERRORS:")
            for e in errors:
                print(e)
            sys.exit(1)  # exit code 1 = schema validation failed
        print("  All entries valid.")
        sys.exit(0)  # exit code 0 = schema is valid

    # --- Phase 3: Load pipeline (heavy imports + model weights) ---
    print("\nLoading pipeline modules...")
    deps = _get_deps()

    print("Loading parent store...")
    # parent_store = dict mapping parent_id → parent chunk content
    parent_store = deps["load_parent_store"]()
    if not parent_store:
        print("ERROR: Parent store is empty. Run /ingest first.")
        sys.exit(1)
    # e.g. "  142 parent chunks loaded"
    print(f"  {len(parent_store)} parent chunks loaded")

    # --- Phase 4: Run evaluation ---
    # e.g. "Starting evaluation (30 questions)..."
    print(f"\nStarting evaluation ({args.limit or len(dataset)} questions)...")
    t_start = time.time()
    results = evaluate(dataset, parent_store, limit=args.limit)
    t_total = time.time() - t_start
    # e.g. "Evaluation completed in 94.3s"
    print(f"\nEvaluation completed in {t_total:.1f}s")

    # --- Phase 5: Report and save ---
    # Prints the formatted report card and returns True if all metrics pass
    all_pass = print_report(results, thresholds)

    results["total_elapsed_seconds"] = round(t_total, 1)
    save_results(results, thresholds)

    # Exit 0 if all metrics passed, 1 if any failed (CI-friendly)
    sys.exit(0 if all_pass else 1)


if __name__ == "__main__":
    main()
