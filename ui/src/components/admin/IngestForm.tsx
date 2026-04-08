import { useState } from "react";
import { motion } from "framer-motion";
import { Upload, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ingestDocs } from "@/lib/api";
import type { IngestRequest, IngestResponse } from "@/types/api";
import { IngestResult } from "./IngestResult";
import { useSourcesStore } from "@/store/sources-store";

interface FieldDef {
  key: keyof IngestRequest;
  label: string;
  defaultValue: number;
  min: number;
  max: number;
}

const FIELDS: FieldDef[] = [
  { key: "max_depth", label: "Max Depth", defaultValue: 2, min: 1, max: 5 },
  { key: "parent_chunk_size", label: "Parent Size", defaultValue: 2000, min: 200, max: 10000 },
  { key: "parent_chunk_overlap", label: "Parent Overlap", defaultValue: 200, min: 0, max: 2000 },
  { key: "child_chunk_size", label: "Child Size", defaultValue: 500, min: 50, max: 5000 },
  { key: "child_chunk_overlap", label: "Child Overlap", defaultValue: 50, min: 0, max: 1000 },
];

export function IngestForm() {
  const [values, setValues] = useState<Record<string, number>>(
    Object.fromEntries(FIELDS.map((f) => [f.key, f.defaultValue]))
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IngestResponse | null>(null);

  function handleChange(key: string, raw: string) {
    const n = parseInt(raw, 10);
    if (!isNaN(n)) setValues((v) => ({ ...v, [key]: n }));
  }

  const clearDirty = useSourcesStore((s) => s.clearDirty);

  async function handleSubmit() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await ingestDocs(values as IngestRequest);
      setResult(res);
      clearDirty();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <h2 className="mb-4 text-lg font-bold">Ingest Documents</h2>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="mb-1 block text-xs font-medium text-text-muted">
              {f.label}
            </span>
            <input
              type="number"
              value={values[f.key]}
              onChange={(e) => handleChange(f.key, e.target.value)}
              min={f.min}
              max={f.max}
              disabled={loading}
              className="w-full rounded-lg border border-border bg-bg-input px-3 py-2 font-mono text-sm text-text-primary focus:border-accent/50 focus:outline-none disabled:opacity-50"
            />
          </label>
        ))}
      </div>

      <motion.button
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        onClick={handleSubmit}
        disabled={loading}
        className={cn(
          "flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors",
          loading
            ? "bg-bg-card text-text-muted"
            : "bg-accent text-white hover:bg-accent-hover"
        )}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Ingesting... (this may take a few minutes)
          </>
        ) : (
          <>
            <Upload className="h-4 w-4" />
            Run Ingestion
          </>
        )}
      </motion.button>

      {error && (
        <div className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4">
          <IngestResult data={result} />
        </div>
      )}
    </div>
  );
}
