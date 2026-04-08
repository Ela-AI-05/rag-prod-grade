import json
import os
import re
import string
import uuid
from typing import Literal
from bs4 import BeautifulSoup
from dotenv import load_dotenv
from langchain_chroma import Chroma
from langchain_classic.retrievers import BM25Retriever, ContextualCompressionRetriever, EnsembleRetriever
from langchain_classic.retrievers.document_compressors import CrossEncoderReranker
from langchain_community.cross_encoders import HuggingFaceCrossEncoder
from langchain_community.document_loaders import RecursiveUrlLoader
from langchain_core.documents import Document
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_huggingface import HuggingFaceEmbeddings, HuggingFaceEndpoint, ChatHuggingFace
from langfuse import get_client
from langchain_openai import OpenAIEmbeddings

FAITHFULNESS_THRESHOLD = 0.7
TRUNCATED = "TRUNCATED"
URL_UPLYNK = ["https://docs.uplynk.com/", "https://docs.uplynk.com/docs/glossary", "https://docs.uplynk.com/reference/getting-started", "https://docs.uplynk.com/recipes"]
URL_TRANSPARENT_EDGE = "https://docs.transparentedge.eu/"
query_1 = "What are the topics i can learn in this platform?"
query_2 = "Explain what is Acquire"
query_3 = "What is Uplynk Acquire and how do slicers work for content ingestion?"
user_query = query_3
parent_store = {} # {parent_id: Document} - holds parent chunks for lookup
PARENT_STORE_PATH = "./outputs/parent_store.json"

load_dotenv()
urls=URL_UPLYNK
huggingface_embedder = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
openai_embedder = OpenAIEmbeddings(model="text-embedding-3-small", api_key=os.getenv("OPENAI_API_KEY"))
embedder = openai_embedder
chroma_vector_store = Chroma(
    collection_name="OTT_uplynk_docs",
    embedding_function=embedder,
    persist_directory="./outputs/chroma_db/OTT_uplynk_docs"
)
cross_encoder = HuggingFaceCrossEncoder(model_name="cross-encoder/ms-marco-MiniLM-L6-v2")
# user_query = "What is the purpose of the OTT platform?"

def bs4_extractor(html):
    soup = BeautifulSoup(html, "lxml")
    # print("soup: ", soup.findAll(["nav", "header", "footer"]))
    # Remove nav, header, footer, sidebar elements
    for tag in soup.find_all(["nav", "header", "footer", "aside", "script", "style"]):
        tag.decompose()
    # Try to get just the main content area
    main = soup.find("main") or soup.find("article") or soup.find(atts={"role":"main"})
    text = main.get_text(separator="\n", strip=True) if main else soup.get_text(separator="\n", strip=True)
    return re.sub(r"\n\n+", "\n\n", text).strip()

def load_web_documents(max_depth=2):
    all_docs = []
    for url in urls:
        loader = RecursiveUrlLoader(url=url, max_depth=max_depth, extractor=bs4_extractor)
        docs = loader.load()
        all_docs.extend(docs)
    return all_docs

def load_documents():
    web_documents = load_web_documents(max_depth=2)
    return web_documents

def split_docs_to_chunks(docs, chunk_size=2000, chunk_overlap=200):
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_size, chunk_overlap=chunk_overlap)
    return text_splitter.split_documents(docs)

def store_chunks(chunks):
    existing = chroma_vector_store.get()
    if existing["ids"]:
        chroma_vector_store.delete(ids=existing["ids"])
    chroma_vector_store.add_documents(chunks)

def retrieve_chunks(retriever, user_query):
    return retriever.invoke(user_query)

def get_vector_retriever(k=10):
    return chroma_vector_store.as_retriever(search_kwargs={"k": k})

def get_all_docs_from_store():
    result = chroma_vector_store.get(include=["metadatas", "documents"])
    docs = []
    for i, doc in enumerate(result['documents']):
        docs.append(Document(page_content=doc, metadata=result['metadatas'][i]))
    return docs

def get_bm25_retriever(k=5):
    all_docs = get_all_docs_from_store()
    bm25_retriever =BM25Retriever.from_documents(all_docs, k=k)
    return bm25_retriever

def get_hybrid_retriever(vector_retriever=None, bm25_retriever=None, vector_weight=0.6, bm25_weight=0.4):
    # vector_retriever = get_vector_retriever()
    # bm25_retriever = get_bm25_retriever()
    hybrid_retriever = EnsembleRetriever(
        retrievers=[bm25_retriever, vector_retriever], 
        weights=[bm25_weight, vector_weight]
    )
    return hybrid_retriever

def get_reranking_retriever(hybrid_retriever, top_n=5):

    reranker = CrossEncoderReranker(model=cross_encoder, top_n=5)
    reranking_retriever = ContextualCompressionRetriever(
        base_compressor=reranker,
        base_retriever=hybrid_retriever
    )
    return reranking_retriever

def pre_process_retrieved_chunks(retrieved_chunks):
    context = ""
    for i, chunk in enumerate(retrieved_chunks, 1):
        content = chunk.page_content
        # print("metadata:", chunk.metadata)
        source = chunk.metadata.get("source", "unknown")
        # print("source: ", source)
        context += f"[{i}] Source: {source}\n Content: {content}\n\n"
    return context

def get_langfuse_client():
    return get_client()

def get_prompt_from_langfuse(name, label="production"):
    langfuse_client = get_langfuse_client()
    prompt_client = langfuse_client.get_prompt(name=name, label=label)
    return prompt_client


def get_system_prompt():
    return get_prompt_from_langfuse("system-v1", "production").compile()

def get_user_prompt(context, question):
    """Fetch the query template from Langfuse and compile with context + question."""
    langfuse_client = get_langfuse_client()
    prompt_client = langfuse_client.get_prompt(name="query-v1", label="production")
    # compile() substitutes {{context}} and {{question}} in the Langfuse template
    return prompt_client.compile(context=context, question=question)

def get_decline_prompt():
    return get_prompt_from_langfuse("decline-v1", "production").compile()

def construct_messages(context, user_query):
    system_prompt = get_system_prompt()
    user_prompt = get_user_prompt(context, user_query)

    messages=[
        SystemMessage(content=system_prompt),
        HumanMessage(content=user_prompt)
    ]
    return messages

def construct_huggingface_chat_object(model="Qwen/Qwen2.5-7B-Instruct", max_new_tokens=1024, top_k=5, top_p=0.2, temperature=0.01, repetition_penalty=1.1):
    llm = HuggingFaceEndpoint(
        repo_id=model,
        huggingfacehub_api_token=os.getenv("HUGGINGFACEHUB_API_TOKEN"),
        max_new_tokens=max_new_tokens,
        top_k=top_k,
        top_p=top_p,
        temperature=temperature,
        repetition_penalty=repetition_penalty,
    )
    chat = ChatHuggingFace(llm=llm)
    return chat

def get_retriever():
    vector_retriever = get_vector_retriever(k=10)
    # print("vector_retriever: ", vector_retriever.invoke(user_query))
    bm25_retriever = get_bm25_retriever(k=10)
    # print("bm25_retriever: ", bm25_retriever.invoke(user_query))
    hybrid_retriever = get_hybrid_retriever(vector_retriever=vector_retriever, bm25_retriever=bm25_retriever, vector_weight=0.6, bm25_weight=0.4)
    # print("hybrid_retriever: ", hybrid_retriever.invoke(user_query))
    reranking_retriever = get_reranking_retriever(hybrid_retriever, top_n=5)
    return [reranking_retriever, vector_retriever, bm25_retriever, hybrid_retriever]

def get_chat_response(messages, model="Qwen/Qwen2.5-7B-Instruct", max_new_tokens=1024, top_k=5, top_p=0.2, temperature=0.01, repetition_penalty=1.1):
    chat = construct_huggingface_chat_object(model, max_new_tokens, top_k, top_p, temperature, repetition_penalty)
    response = chat.invoke(messages)
    return response

def post_process_chat_response(response:str, retrieved_chunks):
    # 1. Self-declined: only trust it if the LLM didn't also provide citations
    citations = re.findall(r"\[(\d+)\]", response)
    decline_prompt = get_decline_prompt()
    if decline_prompt.lower() in response.lower():
        if len(citations) == 0:
            print("LLM declined:\n", response)
            return response
        else:
            response = re.sub(rf"{re.escape(decline_prompt)}", "", response)

    # 2 No citations, out0of-bounds, word-overlap
    citations = re.findall(r"\[(\d+)\]",  response)
    print("citations: ",citations)
    valid_response = []
    if len(citations) > 0:
        for idx in sorted(set(citations)):
            idx = int(idx)
            # c_text = result[id - 1].page_content
            if 0 < idx <= len(retrieved_chunks):
                obj = {} # {index: int, source: str, text_preview: str, verified: str}
                obj["index"] = idx
                obj["source"] = retrieved_chunks[idx - 1].metadata.get("source", "unknown")
                obj["text_preview"] = retrieved_chunks[idx - 1].page_content[:500]
                obj["verified"] = False
                valid_response.append(obj)
        
        response_words = list(map(lambda word: word.strip(string.punctuation), response.lower().split()))
        filtered_response_words = set(filter(lambda word: len(word)>3, response_words))
        for obj in valid_response:
            # filter out words less than or equal to 3 characters (words like a, the, is, etc.., are filtered out)
            chunk_words = obj["text_preview"].lower().split()
            # filter out words less than or equal to 3 characters (words like a, the, is, etc.., are filtered out)
            filtered_chunk_words = set(filter(lambda word: len(word)>3, chunk_words))

            overlap = filtered_response_words & filtered_chunk_words
            if(len(overlap) >= 3):
                obj["verified"] = True
        
        valid_response = [obj for obj in valid_response if obj["verified"]]
        if(len(valid_response) == 0):
            print("No overlap found:\n", response)
            response = get_decline_prompt()
            return response
        else:
            response = response + "\n\nCitations:\n"
            for obj in valid_response:
                response = response + f"[{obj['index']}] {obj['source']}\n"
            print("Overlap found")
            return response
    else:
        print("No citations at all:\n", response)
        response = get_decline_prompt()
    return response



def judge_faithfulness(user_query, retrieved_chunks, llm_response, version='v1', max_new_tokens=1024):
    judge_system_prompt = get_prompt_from_langfuse(f"judge-system-{version}").compile()
    judge_user_prompt = get_prompt_from_langfuse(f"judge-user-{version}").compile(
        chunks_text=retrieved_chunks,
        llm_response=llm_response,
        user_query=user_query)
    messages=[
        SystemMessage(content=judge_system_prompt),
        HumanMessage(content=judge_user_prompt)
    ]
    # chat = construct_huggingface_chat_object()
    # judge_response = chat.invoke(messages)
    judge_response = get_chat_response(messages, model="Qwen/Qwen2.5-7B-Instruct", max_new_tokens=max_new_tokens, top_k=5, top_p=0.2, temperature=0.01, repetition_penalty=1.1)
    # print("judge_response: ", judge_response.content)
    return judge_response

def is_not_truncated(judge_response):
    return judge_response.count("[") == judge_response.count("]") and judge_response.count("{") == judge_response.count("}") 

cleanup_rules: list[dict] = [
    {"strip": lambda text: text.strip()},
    {"remove_leading_markdown_fences": lambda text: re.sub(r"^```(?:json)?\s*", "", text)},
    {"remove_trailing_markdown_fences": lambda text: re.sub(r"\s*```$", "", text)},
]
def _parse_judge_response(judge_response: str) -> dict | Literal[TRUNCATED] | None:
    try:
        if is_not_truncated(judge_response):
            for rule in cleanup_rules:
                for _, cb_func in rule.items():
                    judge_response = cb_func(judge_response)
                    print("rule judge_response: ", judge_response)

            start = judge_response.find("{")
            end = judge_response.rfind("}")
            judge_response = judge_response[start:end+1]
            parsed_json = json.loads(judge_response)
            return parsed_json
        else:
            # TODO: rerun / trigger llm with max_tokens increased
            return TRUNCATED
    except json.JSONDecodeError:
        return None


def layer_1_workflow(retriever, user_query, parent_store):
    retrieved_chunks = retrieve_chunks(retriever, user_query)

    for i, chunk in enumerate(retrieved_chunks, 1):
        print(f"[{i}] Source: {chunk.metadata.get('source', '?')}")
        print(f"    Preview: {chunk.page_content[:150]}\n")
    
    retrieved_chunks = swap_children_to_parents(retrieved_chunks, parent_store)

    # pre-process retrieved chunks to include source and content together for context and citations
    context = pre_process_retrieved_chunks(retrieved_chunks)

    # Construct System and Human messages
    messages= construct_messages(context, user_query)

    print(f"\n--- DEBUG: System prompt ---\n{messages[0].content}")
    print(f"\n--- DEBUG: User prompt (length: {len(messages[1].content)} chars) ---\n{messages[1].content[:3000]}")
    print(f"--- DEBUG: Swapped parent chunks count: {len(retrieved_chunks)} ---\n")

    # Layer 1: Get chat response from LLM
    response = get_chat_response(messages, model="Qwen/Qwen2.5-7B-Instruct", max_new_tokens=1024, top_k=5, top_p=0.2, temperature=0.01, repetition_penalty=1.1)
    print(f"\n--- DEBUG: Raw LLM response ---\n{response.content[:500]}\n---\n")
    output = post_process_chat_response(response.content, retrieved_chunks)
    
    return [output, retrieved_chunks, response]

def layer_2_workflow(user_query, retrieved_chunks, response):
    max_tokens = 1024
    for attempt in range(3):
        raw_judge_response = judge_faithfulness(user_query, retrieved_chunks, response.content, max_new_tokens=max_tokens)
        judge_response = _parse_judge_response(raw_judge_response.content)
        if judge_response == TRUNCATED:
            max_tokens += 1024
            print(f"TRUNCATED: attempt {attempt} increasing max_tokens to: {max_tokens}")
            continue
        else:
            break
    return judge_response

def layer_3_workflow(judge_response, output):
    if judge_response is None:
        print("Judge response is None")
        return
    elif judge_response['faithfulness_score'] < FAITHFULNESS_THRESHOLD:
        print("Judge response is unfaithful")
        return
    else:
        print("Judge response is faithful: ", output)
        return

def split_into_parent_child(docs, parent_chunk_size=2000, parent_chunk_overlap=200, child_chunk_size=500, child_chunk_overlap=50):
    """Split docs into parent chunks, then split each parent into child chunks.
    Returns (all_children, parent_store_dict)."""
    parent_splitter = RecursiveCharacterTextSplitter(chunk_size=parent_chunk_size, chunk_overlap=parent_chunk_overlap)
    child_splitter = RecursiveCharacterTextSplitter(chunk_size=child_chunk_size, chunk_overlap=child_chunk_overlap)
    parent_chunk_list = parent_splitter.split_documents(docs)

    global parent_store
    all_children = []
    for parent_chunk_doc in parent_chunk_list:
        pid = str(uuid.uuid4())
        parent_store[pid] = parent_chunk_doc

        child_chunk_list = child_splitter.split_documents([parent_chunk_doc])
        for child_chunk in child_chunk_list:
            child_chunk.metadata["parent_id"] = pid
        all_children.extend(child_chunk_list)

    print(f"Parents: {len(parent_store)} eg: id -> {list(parent_store.values())[0].id}, Children: {len(all_children)}")

    return all_children, parent_store

def swap_children_to_parents(retireved_chunks, parent_store):
    parent_ids = set()
    parent_chunks = []
    for chunk in retireved_chunks:
        pid = chunk.metadata.get("parent_id", None)
        if pid is not None and pid not in parent_ids:
            parent_ids.add(pid)
            if pid in parent_store:
                parent_chunks.append(parent_store[pid])
            else:
                print(f"Warning: parent_id '{pid}' not found in parent_store, skipping")
    return parent_chunks

def save_parent_store(parent_store, path=PARENT_STORE_PATH):
    data = {}
    for pid, doc in parent_store.items():
        data[pid] = {
            "page_content": doc.page_content,
            "metadata": doc.metadata
        }
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f)
    print(f"Saved {len(data)} parent chunks to {path}")

def load_parent_store(path=PARENT_STORE_PATH):
    if not os.path.exists(path):
        print(f"Parent store file not found at {path}")
        return {}
    with open(path, "r") as f:
        data = json.load(f)
    parent_store = {}
    for pid, d in data.items():
        parent_store[pid] = Document(page_content=d["page_content"], metadata=d["metadata"])
    print(f"Loaded {len(parent_store)} parent chunks from {path}")
    return parent_store

def main():
    print("executing main function")
    # Load documents
# docs = load_documents()
# for d in docs:
#     print("docs uploaded:", d.metadata.get("source", "unknown"))

    # Chunk loaded documents
    # chunks = split_docs_to_chunks(docs, chunk_size=2000, chunk_overlap=200)
# chunks, p_store = split_into_parent_child(docs, parent_chunk_size=2000, parent_chunk_overlap=200, child_chunk_size=500, child_chunk_overlap=50)

    # Save parent store to disk
# save_parent_store(p_store)

    # Store chunked documents with embeddings in Vector Store
# store_chunks(chunks)

    # get retriever
    [retriever, vector_retriever, bm25_retriever, hybrid_retriever] = get_retriever()

    # vector_retriever = get_vector_retriever()
    # # print("vector_retriever: ", vector_retriever.invoke(user_query))
    # bm25_retriever = get_bm25_retriever()
    # # print("bm25_retriever: ", bm25_retriever.invoke(user_query))
    # hybrid_retriever = get_hybrid_retriever(vector_retriever, bm25_retriever, vector_weight=0.6, bm25_weight=0.4, k=5)
    # # print("hybrid_retriever: ", hybrid_retriever.invoke(user_query))
    # reranking_retriever = get_reranking_retriever(hybrid_retriever)
    # # print("reranking_retriever: ", reranking_retriever.invoke(user_query))
    p_store = load_parent_store()
    [output, retrieved_chunks, response] = layer_1_workflow(retriever, user_query, p_store)
    # [output_vector, retrieved_chunks_vector, response_vector] = layer_1_workflow(vector_retriever, user_query, p_store)
    # [output_bm25, retrieved_chunks_bm25, response_bm25] = layer_1_workflow(bm25_retriever, user_query, p_store)
    # [output_hybrid, retrieved_chunks_hybrid, response_hybrid] = layer_1_workflow(hybrid_retriever, user_query, p_store)

    if(get_decline_prompt().lower() in output.lower()):
        print("declined")
        return
    # Layer 2: Judge the response
    judge_response = layer_2_workflow(user_query, retrieved_chunks, response)

    print("judge_response: ", judge_response, type(judge_response))

    layer_3_workflow(judge_response, output)


    # Post-process chat response to include citations in the result

    print("output: ", output)


if __name__ == "__main__":
    main()


# print(documents)

# Load documents
# Chunk loaded documents
# Generate embeddings of chunks (Multiple Vectors)
# Store chunked documents with embeddings in Vector Store
# Generate embeddings of user query (a single vector)
# Retrieve top K chunks (Context) from Vector Store based on the user query's embedding
# Configure LLM with model parameters
# Pass the context and user query to LLM
# Parse the LLM response to extract the answer and citations
# Return the answer and citations

