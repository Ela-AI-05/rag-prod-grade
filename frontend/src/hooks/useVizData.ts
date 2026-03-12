import { useEffect, useState } from "react";
import type {
  LoadingData,
  ChunkingData,
  EmbeddingsData,
  QueryData,
  PromptData,
  LogitsData,
  TraceData,
} from "../types";

interface VizData {
  loading: LoadingData | null;
  chunking: ChunkingData | null;
  embeddings: EmbeddingsData | null;
  queries: QueryData[] | null;
  prompt: PromptData | null;
  logits: LogitsData | null;
  trace: TraceData | null;
  isLoading: boolean;
  error: string | null;
}

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path}`);
  return res.json();
}

export function useVizData(): VizData {
  const [data, setData] = useState<VizData>({
    loading: null,
    chunking: null,
    embeddings: null,
    queries: null,
    prompt: null,
    logits: null,
    trace: null,
    isLoading: true,
    error: null,
  });

  useEffect(() => {
    Promise.all([
      fetchJson<LoadingData>("/data/loading_sources.json"),
      fetchJson<ChunkingData>("/data/chunking_samples.json"),
      fetchJson<EmbeddingsData>("/data/embeddings_3d.json"),
      fetchJson<QueryData[]>("/data/sample_queries.json"),
      fetchJson<PromptData>("/data/prompt_assembly.json"),
      fetchJson<LogitsData>("/data/logits_sample.json"),
      fetchJson<TraceData>("/data/full_pipeline_trace.json"),
    ])
      .then(([loading, chunking, embeddings, queries, prompt, logits, trace]) => {
        setData({
          loading,
          chunking,
          embeddings,
          queries,
          prompt,
          logits,
          trace,
          isLoading: false,
          error: null,
        });
      })
      .catch((err) => {
        setData((prev) => ({
          ...prev,
          isLoading: false,
          error: err.message,
        }));
      });
  }, []);

  return data;
}
