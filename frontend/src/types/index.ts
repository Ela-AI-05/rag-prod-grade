// Stage 1: Document Loading
export interface LoadingSource {
  source_uri: string;
  source_type: "web" | "pdf" | "github" | "unknown";
  chunk_count: number;
}

export interface LoadingData {
  total_chunks: number;
  total_sources: number;
  sources: LoadingSource[];
}

// Stage 2: Chunking
export interface ChunkInfo {
  index: number;
  text: string;
  token_count: number;
  char_count: number;
  overlap_with_next: string;
  overlap_token_count: number;
}

export interface ChunkVariation {
  chunk_size: number;
  chunk_overlap: number;
  num_chunks: number;
  chunks: ChunkInfo[];
}

export interface ChunkingData {
  source: string;
  original_text: string;
  total_tokens: number;
  total_characters: number;
  overlap: number;
  variations: ChunkVariation[];
}

// Stage 3: Embeddings
export interface EmbeddingPoint {
  chunk_id: string;
  text: string;
  full_text_length: number;
  token_count: number;
  source_type: string;
  source_uri: string;
  position_3d: [number, number, number];
  top_5_similar: { chunk_index: number; cosine_sim: number }[];
}

export interface EmbeddingsData {
  total_chunks: number;
  embedding_dim: number;
  pca_explained_variance_ratio: number[];
  total_variance_captured: number;
  embeddings: EmbeddingPoint[];
}

// Stage 5: Retrieval
export interface RetrievalResult {
  rank: number;
  chunk_id: string;
  cosine_similarity: number;
  text_preview: string;
  source_uri: string;
  source_type: string;
  position_3d: [number, number, number];
}

export interface QueryData {
  query: string;
  query_token_count: number;
  query_position_3d: [number, number, number];
  results: RetrievalResult[];
  non_results_sample: {
    chunk_id: string;
    cosine_similarity: number;
    text_preview: string;
    position_3d: [number, number, number];
  }[];
}

// Stage 6: Prompt Assembly
export interface PromptChunk {
  index: number;
  text: string;
  raw_content: string;
  token_count: number;
  source_uri: string;
  source_type: string;
}

export interface PromptData {
  system_message: { text: string; token_count: number };
  chunks: PromptChunk[];
  question: { text: string; token_count: number };
  human_message: { text: string; token_count: number };
  total_prompt_tokens: number;
  model_context_window: number;
  usage_percentage: number;
}

// Stage 7: LLM Hyperparameters
export interface TokenLogit {
  token: string;
  logit: number;
}

export interface TokenProbability {
  token: string;
  probability: number;
}

export interface GenerationStep {
  step: number;
  preceding_text: string;
  top_tokens: TokenLogit[];
  precomputed_probabilities: Record<string, TokenProbability[]>;
}

export interface LogitsData {
  model: string;
  softmax_formula: string;
  steps: GenerationStep[];
}

// Stage 8: Full Trace
export interface TraceChunk {
  index: number;
  text_preview: string;
  full_text: string;
  token_count: number;
  source_uri: string;
  source_type: string;
}

export interface TraceCitation {
  index: number;
  source_uri: string;
  source_type: string;
  excerpt: string;
}

export interface TraceData {
  query: string;
  query_token_count: number;
  retrieved_chunks: TraceChunk[];
  total_context_tokens: number;
  answer: string | null;
  citations_parsed: TraceCitation[] | null;
  hallucinated_citations: number[];
  answer_token_count?: number;
  total_tokens_used?: number;
}

// Pipeline
export const STAGE_NAMES = [
  "Sources",
  "Chunking",
  "Embeddings",
  "Vector Store",
  "Retrieval",
  "Prompt",
  "LLM",
  "Citations",
] as const;

export type StageName = (typeof STAGE_NAMES)[number];
