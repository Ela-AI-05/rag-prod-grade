import { useState } from "react";
import type { TraceData } from "../types";

interface Props {
  data: TraceData;
}

const SOURCE_COLORS: Record<string, string> = {
  web: "#3b82f6",
  pdf: "#ef4444",
  github: "#a855f7",
};

export function Stage8Citations({ data }: Props) {
  const [highlightedCitation, setHighlightedCitation] = useState<number | null>(null);

  if (!data.answer) {
    return (
      <div className="w-full h-full flex items-center justify-center pt-14">
        <div className="text-center text-white/40">
          <p className="text-lg">No live answer available</p>
          <p className="text-sm mt-1">Run export script with HUGGINGFACEHUB_API_TOKEN to include LLM response</p>
        </div>
      </div>
    );
  }

  // Parse answer to find citation markers
  const answerParts = data.answer.split(/(\[\d+\])/g);

  return (
    <div className="w-full h-full flex pt-14 px-6 gap-6 overflow-hidden">
      {/* Left: Answer with highlighted citations */}
      <div className="flex-1 space-y-4 overflow-y-auto pb-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Stage 8: Citation Mapping</h2>
          <p className="text-sm text-white/50 mt-1">
            Query: "{data.query}" | {data.answer_token_count || "?"} answer tokens
          </p>
        </div>

        {/* Answer with inline citations */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-5">
          <p className="text-xs text-white/40 mb-3">LLM Answer</p>
          <div className="text-sm text-white/80 leading-relaxed">
            {answerParts.map((part, i) => {
              const citationMatch = part.match(/\[(\d+)\]/);
              if (citationMatch) {
                const idx = parseInt(citationMatch[1]);
                const isHallucinated = data.hallucinated_citations?.includes(idx);
                return (
                  <span
                    key={i}
                    className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono cursor-pointer transition-all ${
                      isHallucinated
                        ? "bg-red-500/30 text-red-300 border border-red-400/50"
                        : highlightedCitation === idx
                          ? "bg-indigo-500/40 text-indigo-200 border border-indigo-400/60 ring-1 ring-indigo-400/40"
                          : "bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 hover:bg-indigo-500/30"
                    }`}
                    onMouseEnter={() => setHighlightedCitation(idx)}
                    onMouseLeave={() => setHighlightedCitation(null)}
                    title={isHallucinated ? "Hallucinated citation!" : `Source ${idx}`}
                  >
                    [{idx}]{isHallucinated && " !!"}
                  </span>
                );
              }
              return <span key={i}>{part}</span>;
            })}
          </div>
        </div>

        {/* Traceability diagram */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-5">
          <p className="text-xs text-white/40 mb-3">Citation → Chunk → Source traceability</p>
          <div className="space-y-2">
            {data.citations_parsed?.map((citation) => {
              const chunk = data.retrieved_chunks.find((c) => c.index === citation.index);
              const isHighlighted = highlightedCitation === citation.index;

              return (
                <div
                  key={citation.index}
                  className={`flex items-stretch gap-3 p-3 rounded-lg transition-all ${
                    isHighlighted ? "bg-indigo-500/10 border border-indigo-400/30" : "bg-white/5"
                  }`}
                  onMouseEnter={() => setHighlightedCitation(citation.index)}
                  onMouseLeave={() => setHighlightedCitation(null)}
                >
                  {/* Citation marker */}
                  <div className="flex flex-col items-center gap-1">
                    <span className="px-2 py-1 bg-indigo-500/20 text-indigo-300 text-xs font-mono rounded">
                      [{citation.index}]
                    </span>
                    <div className="flex-1 w-px bg-white/10" />
                  </div>

                  {/* Arrow */}
                  <div className="flex items-center text-white/20 text-xs">→</div>

                  {/* Chunk preview */}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-white/40 mb-1">
                      Chunk [{citation.index}] | {chunk?.token_count || "?"} tokens
                    </p>
                    <p className="text-xs text-white/60 line-clamp-2">{citation.excerpt}</p>
                  </div>

                  {/* Arrow */}
                  <div className="flex items-center text-white/20 text-xs">→</div>

                  {/* Source */}
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                      style={{
                        backgroundColor: `${SOURCE_COLORS[citation.source_type] || "#6b7280"}20`,
                        color: SOURCE_COLORS[citation.source_type] || "#6b7280",
                      }}
                    >
                      {citation.source_type}
                    </span>
                    <a
                      href={citation.source_uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-indigo-400/60 hover:text-indigo-300 truncate max-w-[200px]"
                    >
                      {citation.source_uri}
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Hallucinated citations warning */}
          {data.hallucinated_citations && data.hallucinated_citations.length > 0 && (
            <div className="mt-3 p-3 bg-red-500/10 border border-red-400/20 rounded-lg">
              <p className="text-xs text-red-300">
                Hallucinated citations detected: [{data.hallucinated_citations.join(", ")}]
                — these reference chunks that don't exist in the retrieved context.
              </p>
            </div>
          )}
        </div>

        {/* Token usage summary */}
        {data.total_tokens_used && (
          <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4">
            <p className="text-xs text-white/40 mb-2">Total token usage for this query</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <span className="text-white/50">Query</span>
              <span className="font-mono text-white/70">{data.query_token_count} tokens</span>
              <span className="text-white/50">Context</span>
              <span className="font-mono text-white/70">{data.total_context_tokens} tokens</span>
              <span className="text-white/50">Answer</span>
              <span className="font-mono text-white/70">{data.answer_token_count} tokens</span>
              <span className="text-white/50 font-medium pt-1 border-t border-white/10">Total</span>
              <span className="font-mono text-indigo-300 font-medium pt-1 border-t border-white/10">
                {data.total_tokens_used} tokens
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Right: Retrieved chunks panel */}
      <div className="w-80 shrink-0 overflow-y-auto pb-6">
        <p className="text-xs text-white/40 mb-3">Retrieved chunks</p>
        <div className="space-y-2">
          {data.retrieved_chunks.map((chunk) => {
            const isCited = data.citations_parsed?.some((c) => c.index === chunk.index);
            const isHighlighted = highlightedCitation === chunk.index;

            return (
              <div
                key={chunk.index}
                className={`rounded-lg p-3 transition-all border ${
                  isHighlighted
                    ? "bg-indigo-500/10 border-indigo-400/30"
                    : isCited
                      ? "bg-white/5 border-white/10"
                      : "bg-white/[0.02] border-white/5 opacity-50"
                }`}
                onMouseEnter={() => setHighlightedCitation(chunk.index)}
                onMouseLeave={() => setHighlightedCitation(null)}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-mono text-indigo-300">[{chunk.index}]</span>
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: SOURCE_COLORS[chunk.source_type] || "#6b7280" }}
                  />
                  <span className="text-xs text-white/40">{chunk.source_type}</span>
                  {isCited ? (
                    <span className="text-[10px] text-emerald-400 ml-auto">cited</span>
                  ) : (
                    <span className="text-[10px] text-white/20 ml-auto">unused</span>
                  )}
                </div>
                <p className="text-xs text-white/50 line-clamp-3">{chunk.text_preview}</p>
                <p className="text-[10px] text-white/30 mt-1">{chunk.token_count} tokens</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
