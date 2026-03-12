# OTT Crash Course - RAG System

A production-grade RAG (Retrieval Augmented Generation) system for learning OTT (Over-The-Top) platform concepts.

## Document Loaders

| Loader | Source | File | Count |
|---|---|---|---|
| `RecursiveUrlLoader` | Web pages, docs, blogs, specs | `assets/web_urls.txt` | 29 |
| `GithubFileLoader` | GitHub repositories | `assets/github_repos.txt` | 3 |
| `PyPDFLoader` | Local PDF documents | `assets/pdf_files.txt` | 5 |

## Langfuse Prompt Management

The Langfuse dashboard is the **single source of truth** for all prompts. The app fetches prompts at runtime via `prompts.py` — no local YAML files are read by the application.

### Required Prompts

Create these 6 text prompts in the Langfuse UI (`Prompts → New Prompt`), each with the label **`production`**:

| Prompt Name | Variables | Description |
|---|---|---|
| `system-v1` | — | System message with citation rules |
| `decline-v1` | — | Decline message for unverifiable responses |
| `query-v1` | `{{context}}`, `{{question}}` | Query template combining context + question |
| `chunk-v1` | `{{index}}`, `{{source}}`, `{{content}}` | Template for formatting each retrieved chunk |
| `judge-system-v1` | — | Faithfulness judge system instructions |
| `judge-user-v1` | `{{chunks_text}}`, `{{llm_response}}`, `{{user_query}}` | Judge evaluation template |

### Pushing Local YAML Prompts to Langfuse

If you have prompts in local YAML files (`prompts/v1/*.yaml`) and want to seed them into Langfuse, use this snippet:

```python
import yaml
from langfuse import get_client

langfuse = get_client()

def push_prompt(name: str, prompt_text: str, description: str = ""):
    """Push a single prompt to Langfuse with the 'production' label."""
    langfuse.create_prompt(
        name=name,
        type="text",
        prompt=prompt_text,
        labels=["production"],
        config={"description": description},
    )
    print(f"Pushed: {name}")

# ── Load and push system prompts ──
with open("prompts/v1/system.yaml") as f:
    system = yaml.safe_load(f)

push_prompt("system-v1", system["system_message"], system.get("description", ""))
push_prompt("decline-v1", system["decline_message"], "Decline message for unverifiable responses")

# ── Load and push query prompts ──
# Convert Python {var} → Langfuse {{var}} syntax
with open("prompts/v1/query.yaml") as f:
    query = yaml.safe_load(f)

query_tpl = query["query_template"].replace("{context}", "{{context}}").replace("{question}", "{{question}}")
push_prompt("query-v1", query_tpl, query.get("description", ""))

chunk_tpl = query["chunk_template"].replace("{index}", "{{index}}").replace("{source}", "{{source}}").replace("{content}", "{{content}}")
push_prompt("chunk-v1", chunk_tpl, "Template for formatting each retrieved chunk")

# ── Load and push judge prompts ──
with open("prompts/v1/judge.yaml") as f:
    judge = yaml.safe_load(f)

push_prompt("judge-system-v1", judge["judge_system_message"], judge.get("description", ""))

judge_user_tpl = judge["judge_user_template"].replace("{chunks_text}", "{{chunks_text}}").replace("{llm_response}", "{{llm_response}}").replace("{user_query}", "{{user_query}}")
push_prompt("judge-user-v1", judge_user_tpl, "User template for faithfulness judge")
```

> **Note:** This is a one-time bootstrap. After pushing, manage all prompts directly in the [Langfuse dashboard](https://cloud.langfuse.com).
