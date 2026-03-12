import os
import re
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

load_dotenv()
url="https://docs.transparentedge.eu/"
embedder = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
chroma_vector_store = Chroma(
    collection_name="OTT_docs_web",
    embedding_function=embedder,
    persist_directory="./outputs/chroma_db/OTT_docs_web"
)
cross_encoder = HuggingFaceCrossEncoder(model_name="cross-encoder/ms-marco-MiniLM-L6-v2")
# user_query = "What is the purpose of the OTT platform?"
user_query = "What are the topics i can learn in this platform?"

def bs4_extractor(html):
    soup = BeautifulSoup(html, "lxml")
    return re.sub(r"\n\n+", "\n\n", soup.text).strip()

def load_web_documents(max_depth=2):
    loader = RecursiveUrlLoader(url=url, max_depth=max_depth, extractor=bs4_extractor)
    return loader.load()

def load_documents():
    web_documents = load_web_documents(max_depth=2)
    return web_documents

def split_docs_to_chunks(docs, chunk_size=700, chunk_overlap=100):
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_size, chunk_overlap=chunk_overlap)
    return text_splitter.split_documents(docs)

def store_chunks(chunks):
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

def construct_messages(context, user_query):
    messages=[
        SystemMessage(content="""You are an OTT expert. You MUST cite every claim you make using [1],[2],[3],... corresponding to the source numbers in the context. Never make a statement without citation.                                                                 
          If the context doesn't contain enough information, say "I don't have enough information in my sources"."""),
        HumanMessage(content=F"Context:{context}\nQuestion:{user_query}")
    ]
    return messages

def construct_chat_object():
    llm = HuggingFaceEndpoint(
        repo_id="Qwen/Qwen2.5-7B-Instruct",
        huggingfacehub_api_token=os.getenv("HUGGINGFACEHUB_API_TOKEN"),
        max_new_tokens=512,
        top_k=5,
        top_p=0.2,
        temperature=0.01,
        repetition_penalty=1.1,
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
    return reranking_retriever

def get_chat_response(messages):
    chat = construct_chat_object()
    response = chat.invoke(messages)
    return response

def post_process_chat_response(response, retrieved_chunks):
    citations = re.findall(r"\[(\d+)\]",  response.content)
    print("citations: ",citations)
    response.content += "\n\nCitations:"
    if len(citations) > 0:
        for idx in citations:
            idx = int(idx)
            # c_text = result[id - 1].page_content
            if 0 < idx <= len(retrieved_chunks):
                source = retrieved_chunks[idx - 1].metadata.get("source", "unknown")
                response.content += f"\n[{idx}] {source}"
            else:
                response.content += f"\n[Unknown source]"
    return response.content

def main():
    print("executing main function")
    # Load documents
    docs = load_documents()

    # Chunk loaded documents
    chunks = split_docs_to_chunks(docs, chunk_size=700, chunk_overlap=100)

    # Store chunked documents with embeddings in Vector Store
    store_chunks(chunks)

    # get retriever
    retriever = get_retriever()

    # vector_retriever = get_vector_retriever()
    # # print("vector_retriever: ", vector_retriever.invoke(user_query))
    # bm25_retriever = get_bm25_retriever()
    # # print("bm25_retriever: ", bm25_retriever.invoke(user_query))
    # hybrid_retriever = get_hybrid_retriever(vector_retriever, bm25_retriever, vector_weight=0.6, bm25_weight=0.4, k=5)
    # # print("hybrid_retriever: ", hybrid_retriever.invoke(user_query))
    # reranking_retriever = get_reranking_retriever(hybrid_retriever)
    # # print("reranking_retriever: ", reranking_retriever.invoke(user_query))

    # retrieve chunks
    retrieved_chunks = retrieve_chunks(retriever, user_query)


    # pre-process retrieved chunks to include source and content together for context and citations
    context = pre_process_retrieved_chunks(retrieved_chunks)

    # Construct System and Human messages
    messages= construct_messages(context, user_query)

    # Get chat response from LLM
    response = get_chat_response(messages)
    # chat = construct_chat_object()
    # response = chat.invoke(messages)
    # print("response:", response.content)

    # Post-process chat response to include citations in the result
    output = post_process_chat_response(response, retrieved_chunks)
    # citations = re.findall(r"\[(\d+)\]",  response.content)
    # print("citations: ",citations)
    # response.content += "\n\nCitations:"
    # if len(citations) > 0:
    #     for idx in citations:
    #         id = int(idx)
    #         # c_text = result[id - 1].page_content
    #         source = retrieved_chunks[id - 1].metadata.get("source", "unknown")
    #         response.content += f"\n[{id}] {source}"
    # print(response.content)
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

