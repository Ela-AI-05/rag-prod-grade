import os
from dotenv import load_dotenv
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_openai import OpenAIEmbeddings
from langchain_community.cross_encoders import HuggingFaceCrossEncoder
from langfuse.langchain import CallbackHandler as LangfuseCallbackHandler

load_dotenv()

PROMPT_VERSION = "v1"
EMBEDDING_COLLECTION_NAME = "OTT_uplynk_docs"
_PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROMA_PERSIST_DIR = os.path.join(_PROJECT_ROOT, "outputs", "chroma_db", "OTT_uplynk_docs")
PARENT_STORE_PATH = os.path.join(_PROJECT_ROOT, "outputs", "parent_store.json")
SOURCES_PATH = os.path.join(_PROJECT_ROOT, "outputs", "sources.json")
FAITHFULNESS_THRESHOLD = 0.8

GENERATOR_MODEL_ID = "Qwen/Qwen2.5-7B-Instruct"
CROSS_ENCODER_MODEL_ID = "cross-encoder/ms-marco-MiniLM-L6-v2"

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "huggingface")  # "huggingface" | "openrouter" | "openai"
OPENROUTER_MODEL_ID = os.getenv("OPENROUTER_MODEL_ID", "qwen/qwen-2.5-7b-instruct")
OPENAI_MODEL_ID = os.getenv("OPENAI_MODEL_ID", "gpt-4o-mini")
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"

PARENT_CHUNK_SIZE = 2000
PARENT_CHUNK_OVERLAP = 200
CHILD_CHUNK_SIZE = 500
CHILD_CHUNK_OVERLAP = 50

DEFAULT_RETRIEVAL_K = 15
CANDIDATE_MULTIPLIER = 4
BM25_WEIGHT = 0.4
VECTOR_WEIGHT = 0.6

WEB_URLS = [
    "https://docs.uplynk.com/",
    "https://docs.uplynk.com/docs/glossary",
    "https://docs.uplynk.com/reference/getting-started",
    "https://docs.uplynk.com/recipes",
    "https://docs.uplynk.com/docs/vod",
    "https://docs.uplynk.com/docs/on-prem-slicer",
    "https://docs.uplynk.com/docs/cloud-slicer-live",
    "https://docs.uplynk.com/docs/live",
    "https://docs.uplynk.com/docs/add-vod-content",
    "https://docs.uplynk.com/docs/automate-via-slicebot",
]
WEB_MAX_DEPTH = 2

huggingface_embedder = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
openai_embedder = OpenAIEmbeddings(model="text-embedding-3-small", api_key=os.getenv("OPENAI_API_KEY"))
embedder = openai_embedder

chroma_vector_store = Chroma(
    collection_name=EMBEDDING_COLLECTION_NAME,
    embedding_function=embedder,
    persist_directory=CHROMA_PERSIST_DIR,
)

cross_encoder = HuggingFaceCrossEncoder(model_name=CROSS_ENCODER_MODEL_ID)

langfuse_handler = LangfuseCallbackHandler()
