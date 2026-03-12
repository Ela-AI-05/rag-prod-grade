import { useState } from "react";
import type { PromptData } from "../types";

interface Props {
  data: PromptData;
}

const SOURCE_COLORS: Record<string, string> = {
  web: "#3b82f6",
  pdf: "#ef4444",
  github: "#a855f7",
};

export function Stage6Prompt({ data }: Props) {
  const [expandedChunk, setExpandedChunk] = useState<number | null>(null);
  const [showTokens, setShowTokens] = useState(true);

  const contextTokens = data.chunks.reduce((sum, c) => sum + c.token_count, 0);

  return (
    <div className="w-full h-full flex flex-col pt-14 px-6 overflow-y-auto">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Stage 6: Prompt Assembly</h2>
          <p className="text-sm text-white/50 mt-1">
            System message + Retrieved context + User question → LLM input
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-white/50 cursor-pointer">
            <input
              type="checkbox"
              checked={showTokens}
              onChange={(e) => setShowTokens(e.target.checked)}
              className="accent-indigo-500"
            />
            Show token counts
          </label>
        </div>
      </div>

      {/* Context window usage bar */}
      <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4 mb-4">
        <div className="flex justify-between text-xs text-white/40 mb-1">
          <span>Context window usage</span>
          <span className="font-mono">
            {data.total_prompt_tokens.toLocaleString()} / {data.model_context_window.toLocaleString()} tokens ({data.usage_percentage}%)
          </span>
        </div>
        <div className="h-3 bg-white/5 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500"
            style={{ width: `${Math.min(data.usage_percentage, 100)}%` }}
          />
        </div>
        <div className="flex items-center gap-4 mt-2 text-xs text-white/30">
          <span>Model: Qwen/Qwen2.5-7B-Instruct</span>
          <span>Window: {data.model_context_window.toLocaleString()} tokens</span>
        </div>
      </div>

      {/* Prompt layers */}
      <div className="space-y-3 mb-6">
        {/* System message */}
        <div className="bg-amber-500/5 border border-amber-400/20 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 bg-amber-400/20 text-amber-300 text-xs font-medium rounded-full">
                System Message
              </span>
            </div>
            {showTokens && (
              <span className="text-xs font-mono text-amber-300/60">
                {data.system_message.token_count} tokens
              </span>
            )}
          </div>
          <pre className="text-sm text-amber-100/70 whitespace-pre-wrap font-mono leading-relaxed">
            {data.system_message.text}
          </pre>
        </div>

        {/* Context chunks */}
        <div className="bg-blue-500/5 border border-blue-400/20 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 bg-blue-400/20 text-blue-300 text-xs font-medium rounded-full">
                Retrieved Context
              </span>
              <span className="text-xs text-white/40">
                {data.chunks.length} chunks
              </span>
            </div>
            {showTokens && (
              <span className="text-xs font-mono text-blue-300/60">
                {contextTokens} tokens
              </span>
            )}
          </div>

          <div className="space-y-2">
            {data.chunks.map((chunk) => (
              <div
                key={chunk.index}
                className={`bg-black/20 rounded-lg p-3 cursor-pointer transition-all border ${
                  expandedChunk === chunk.index ? "border-blue-400/40" : "border-transparent hover:border-white/10"
                }`}
                onClick={() =>
                  setExpandedChunk(expandedChunk === chunk.index ? null : chunk.index)
                }
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-mono text-blue-300">[{chunk.index}]</span>
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: SOURCE_COLORS[chunk.source_type] || "#6b7280" }}
                  />
                  <span className="text-xs text-white/40">{chunk.source_type}</span>
                  <span className="text-xs text-white/30 truncate ml-auto">{chunk.source_uri}</span>
                  {showTokens && (
                    <span className="text-xs font-mono text-blue-300/50">{chunk.token_count}t</span>
                  )}
                </div>

                {expandedChunk === chunk.index ? (
                  <pre className="text-xs text-white/60 whitespace-pre-wrap font-mono leading-relaxed mt-2 max-h-60 overflow-y-auto">
                    {chunk.raw_content}
                  </pre>
                ) : (
                  <p className="text-xs text-white/50 truncate">{chunk.raw_content.slice(0, 120)}...</p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* User question */}
        <div className="bg-emerald-500/5 border border-emerald-400/20 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="px-2 py-0.5 bg-emerald-400/20 text-emerald-300 text-xs font-medium rounded-full">
              User Question
            </span>
            {showTokens && (
              <span className="text-xs font-mono text-emerald-300/60">
                {data.question.token_count} tokens
              </span>
            )}
          </div>
          <p className="text-sm text-emerald-100/80 font-medium">{data.question.text}</p>
        </div>
      </div>

      {/* Token breakdown */}
      {showTokens && (
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4 mb-6">
          <p className="text-xs text-white/40 mb-2">Token breakdown</p>
          <div className="flex h-6 rounded-lg overflow-hidden">
            <div
              className="bg-amber-500/50 flex items-center justify-center"
              style={{ width: `${(data.system_message.token_count / data.total_prompt_tokens) * 100}%` }}
            >
              <span className="text-[9px] text-white/70 font-mono">{data.system_message.token_count}</span>
            </div>
            <div
              className="bg-blue-500/50 flex items-center justify-center"
              style={{ width: `${(contextTokens / data.total_prompt_tokens) * 100}%` }}
            >
              <span className="text-[9px] text-white/70 font-mono">{contextTokens}</span>
            </div>
            <div
              className="bg-emerald-500/50 flex items-center justify-center"
              style={{ width: `${(data.question.token_count / data.total_prompt_tokens) * 100}%` }}
            >
              <span className="text-[9px] text-white/70 font-mono">{data.question.token_count}</span>
            </div>
          </div>
          <div className="flex gap-4 mt-2 text-xs text-white/40">
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-amber-500/50 rounded" /> System</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-blue-500/50 rounded" /> Context</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 bg-emerald-500/50 rounded" /> Question</span>
          </div>
        </div>
      )}
    </div>
  );
}
