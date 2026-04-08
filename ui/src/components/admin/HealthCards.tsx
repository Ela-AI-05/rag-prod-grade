import { motion } from "framer-motion";
import { Activity, Database, Layers, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHealth } from "@/hooks/use-health";

const item = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 },
};

export function HealthCards() {
  const { data, loading, error, refresh } = useHealth();

  const cards = [
    {
      label: "Status",
      value: data?.status?.toUpperCase() ?? "---",
      icon: Activity,
      color: data?.status === "ok" ? "text-success" : "text-danger",
    },
    {
      label: "Parent Chunks",
      value: data ? data.parent_store_size.toLocaleString() : "---",
      icon: Layers,
      color: "text-accent",
    },
    {
      label: "Vector Store",
      value: data ? data.chroma_collection_size.toLocaleString() : "---",
      icon: Database,
      color: "text-purple-400",
    },
  ];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold">System Health</h2>
        <button
          onClick={refresh}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <motion.div
            key={card.label}
            variants={item}
            initial="hidden"
            animate="show"
            className="rounded-xl border border-border bg-bg-card p-4"
          >
            <div className="mb-2 flex items-center gap-2">
              <card.icon className={cn("h-4 w-4", card.color)} />
              <span className="text-xs font-medium text-text-muted uppercase tracking-wide">
                {card.label}
              </span>
            </div>
            <p className={cn("text-2xl font-bold", card.color)}>{card.value}</p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
