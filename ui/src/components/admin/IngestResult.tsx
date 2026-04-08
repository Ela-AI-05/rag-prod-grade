import { motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import type { IngestResponse } from "@/types/api";
import { CategoryPill } from "@/components/chat/CategoryPill";

interface IngestResultProps {
  data: IngestResponse;
}

export function IngestResult({ data }: IngestResultProps) {
  const totalChunks = Object.values(data.categories).reduce((a, b) => a + b, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-success/30 bg-success/5 p-4"
    >
      <div className="mb-3 flex items-center gap-2 text-success">
        <CheckCircle2 className="h-5 w-5" />
        <span className="font-semibold">Ingestion Complete</span>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-3 text-center">
        <div>
          <p className="text-xl font-bold text-text-primary">{data.total_docs}</p>
          <p className="text-xs text-text-muted">Documents</p>
        </div>
        <div>
          <p className="text-xl font-bold text-text-primary">{data.total_parents}</p>
          <p className="text-xs text-text-muted">Parents</p>
        </div>
        <div>
          <p className="text-xl font-bold text-text-primary">{data.total_children}</p>
          <p className="text-xs text-text-muted">Children</p>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-text-muted uppercase tracking-wide">
          Category Breakdown
        </p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(data.categories)
            .sort(([, a], [, b]) => b - a)
            .map(([cat, count]) => (
              <div key={cat} className="flex items-center gap-1.5">
                <CategoryPill category={cat} />
                <span className="font-mono text-xs text-text-secondary">
                  {count} ({totalChunks > 0 ? Math.round((count / totalChunks) * 100) : 0}%)
                </span>
              </div>
            ))}
        </div>
      </div>
    </motion.div>
  );
}
