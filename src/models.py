from pydantic import BaseModel, Field


class QueryRequest(BaseModel):
    question: str
    k: int = Field(default=15, ge=1, le=50)
    categories: list[str] | None = Field(
        default=None,
        description="Optional category override. If omitted, categories are auto-classified from the question.",
    )


class Citation(BaseModel):
    index: int
    source: str


class QueryResponse(BaseModel):
    answer: str
    citations: list[Citation] = []
    categories_used: list[str] = []
    faithful: bool | None = None
    faithfulness_score: float | None = None
    declined: bool = False
    reason: str | None = None


class IngestRequest(BaseModel):
    max_depth: int = Field(default=2, ge=1, le=5)
    parent_chunk_size: int = Field(default=2000, ge=200)
    parent_chunk_overlap: int = Field(default=200, ge=0)
    child_chunk_size: int = Field(default=500, ge=50)
    child_chunk_overlap: int = Field(default=50, ge=0)


class IngestResponse(BaseModel):
    total_docs: int
    total_parents: int
    total_children: int
    categories: dict[str, int]


class HealthResponse(BaseModel):
    status: str
    parent_store_size: int
    chroma_collection_size: int


class SourcesResponse(BaseModel):
    urls: list[str]
    dirty: bool


class SourcesUpdateRequest(BaseModel):
    urls: list[str]
