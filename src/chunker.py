import json
import os
import uuid

from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

from categories import classify_page
from config import (
    PARENT_CHUNK_SIZE,
    PARENT_CHUNK_OVERLAP,
    CHILD_CHUNK_SIZE,
    CHILD_CHUNK_OVERLAP,
    PARENT_STORE_PATH,
)


def split_parent_child(
    docs: list[Document],
    parent_chunk_size: int = PARENT_CHUNK_SIZE,
    parent_chunk_overlap: int = PARENT_CHUNK_OVERLAP,
    child_chunk_size: int = CHILD_CHUNK_SIZE,
    child_chunk_overlap: int = CHILD_CHUNK_OVERLAP,
) -> tuple[list[Document], dict[str, Document]]:
    """
    Split documents into parent chunks, then split each parent into child chunks.
    Assigns a page category to every chunk based on its source URL.

    Returns:
        (all_children, parent_store) where parent_store maps parent_id -> Document.
    """
    parent_splitter = RecursiveCharacterTextSplitter(
        chunk_size=parent_chunk_size, chunk_overlap=parent_chunk_overlap
    )
    child_splitter = RecursiveCharacterTextSplitter(
        chunk_size=child_chunk_size, chunk_overlap=child_chunk_overlap
    )

    parent_chunks = parent_splitter.split_documents(docs)
    parent_store: dict[str, Document] = {}
    all_children: list[Document] = []

    for parent_doc in parent_chunks:
        pid = str(uuid.uuid4())
        category = classify_page(parent_doc.metadata.get("source", ""))
        parent_doc.metadata["category"] = category
        parent_store[pid] = parent_doc

        children = child_splitter.split_documents([parent_doc])
        for child in children:
            child.metadata["parent_id"] = pid
            child.metadata["category"] = category
        all_children.extend(children)

    print(f"Split into {len(parent_store)} parents, {len(all_children)} children")
    return all_children, parent_store


def swap_children_to_parents(
    retrieved_chunks: list[Document],
    parent_store: dict[str, Document],
) -> list[Document]:
    """Replace retrieved child chunks with their parent chunks (deduped)."""
    seen_pids: set[str] = set()
    parent_chunks: list[Document] = []

    for chunk in retrieved_chunks:
        pid = chunk.metadata.get("parent_id")
        if pid is None or pid in seen_pids:
            continue
        seen_pids.add(pid)
        if pid in parent_store:
            parent_chunks.append(parent_store[pid])
        else:
            print(f"Warning: parent_id '{pid}' not found in parent_store, skipping")

    return parent_chunks


def save_parent_store(
    parent_store: dict[str, Document], path: str = PARENT_STORE_PATH
) -> None:
    """Persist parent store to JSON on disk."""
    data = {}
    for pid, doc in parent_store.items():
        data[pid] = {
            "page_content": doc.page_content,
            "metadata": doc.metadata,
        }
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f)
    print(f"Saved {len(data)} parent chunks to {path}")


def load_parent_store(path: str = PARENT_STORE_PATH) -> dict[str, Document]:
    """Load parent store from JSON on disk."""
    if not os.path.exists(path):
        print(f"Parent store not found at {path}, starting empty")
        return {}
    with open(path, "r") as f:
        data = json.load(f)
    parent_store = {}
    for pid, d in data.items():
        parent_store[pid] = Document(
            page_content=d["page_content"], metadata=d["metadata"]
        )
    print(f"Loaded {len(parent_store)} parent chunks from {path}")
    return parent_store
