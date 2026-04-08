import type {
  QueryRequest,
  QueryResponse,
  IngestRequest,
  IngestResponse,
  HealthResponse,
  SourcesResponse,
} from "@/types/api";

const API_BASE = "http://localhost:8001";

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

export function queryRAG(req: QueryRequest): Promise<QueryResponse> {
  return request<QueryResponse>("/query", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function ingestDocs(req: IngestRequest): Promise<IngestResponse> {
  return request<IngestResponse>("/ingest", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

export function getSources(): Promise<SourcesResponse> {
  return request<SourcesResponse>("/sources");
}

export function updateSources(urls: string[]): Promise<SourcesResponse> {
  return request<SourcesResponse>("/sources", {
    method: "PUT",
    body: JSON.stringify({ urls }),
  });
}
