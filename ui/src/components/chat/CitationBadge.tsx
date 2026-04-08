import { ExternalLink } from "lucide-react";
import type { Citation } from "@/types/api";

interface CitationBadgeProps {
  citation: Citation;
}

function humanLabel(url: string): string {
  try {
    const { pathname } = new URL(url);
    const cleaned = pathname.replace(/^\/|\/$/g, "");
    if (!cleaned) return "Home";
    const last = cleaned.split("/").pop() ?? cleaned;
    return last
      .replace(/[-_]/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return url;
  }
}

export function CitationBadge({ citation }: CitationBadgeProps) {
  const label = humanLabel(citation.source);

  return (
    <a
      href={citation.source}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-accent-muted px-2 py-0.5 font-mono text-xs text-accent transition-colors hover:border-accent hover:bg-accent/20"
    >
      <span className="font-bold">[{citation.index}]</span>
      <span className="max-w-[180px] truncate">{label}</span>
      <ExternalLink className="h-3 w-3 shrink-0" />
    </a>
  );
}
