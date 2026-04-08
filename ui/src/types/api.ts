export interface QueryRequest {
  question: string;
  k?: number;
  categories?: string[];
}

export interface Citation {
  index: number;
  source: string;
}

export interface QueryResponse {
  answer: string;
  citations: Citation[];
  categories_used: string[];
  faithful: boolean | null;
  faithfulness_score: number | null;
  declined: boolean;
  reason: string | null;
}

export interface IngestRequest {
  max_depth?: number;
  parent_chunk_size?: number;
  parent_chunk_overlap?: number;
  child_chunk_size?: number;
  child_chunk_overlap?: number;
}

export interface IngestResponse {
  total_docs: number;
  total_parents: number;
  total_children: number;
  categories: Record<string, number>;
}

export interface HealthResponse {
  status: string;
  parent_store_size: number;
  chroma_collection_size: number;
}

export interface SourcesResponse {
  urls: string[];
  dirty: boolean;
}
