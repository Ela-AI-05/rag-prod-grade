import { cn } from "@/lib/utils";
import { ShieldCheck } from "lucide-react";

interface FaithBarProps {
  score: number | null;
  faithful: boolean | null;
}

export function FaithBar({ score, faithful }: FaithBarProps) {
  if (score === null) return null;

  const pct = Math.round(score * 100);
  const color =
    score >= 0.8
      ? "bg-success"
      : score >= 0.5
        ? "bg-warning"
        : "bg-danger";

  const textColor =
    score >= 0.8
      ? "text-success"
      : score >= 0.5
        ? "text-warning"
        : "text-danger";

  return (
    <div className="flex items-center gap-2">
      <ShieldCheck className={cn("h-3.5 w-3.5", textColor)} />
      <span className="text-xs text-text-muted">Faithfulness</span>
      <div className="h-1.5 w-20 rounded-full bg-bg-input">
        <div
          className={cn("h-full rounded-full transition-all", color)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={cn("font-mono text-xs font-medium", textColor)}>
        {pct}%
      </span>
      {faithful === false && (
        <span className="text-xs text-danger">Unfaithful</span>
      )}
    </div>
  );
}
