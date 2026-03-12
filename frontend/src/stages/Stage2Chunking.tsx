import { useState, useMemo } from "react";
import type { ChunkingData } from "../types";

interface Props {
  data: ChunkingData;
}

export function Stage2Chunking({ data }: Props) {
  const [chunkSizeIdx, setChunkSizeIdx] = useState(
    data.variations.findIndex((v) => v.chunk_size === 600)
  );
  const [hoveredChunk, setHoveredChunk] = useState<number | null>(null);

  const variation = data.variations[chunkSizeIdx];

  // Calculate positions for visual representation
  const totalTokens = data.total_tokens;
  const chunkVisuals = useMemo(() => {
    let offset = 0;
    return variation.chunks.map((chunk) => {
      const start = offset;
      const width = (chunk.token_count / totalTokens) * 100;
      offset += width;

      // Subtract overlap from offset for next chunk
      if (chunk.overlap_token_count > 0) {
        offset -= (chunk.overlap_token_count / totalTokens) * 100;
      }

      return { ...chunk, startPct: start, widthPct: width };
    });
  }, [variation, totalTokens]);

  const colors = [
    "bg-blue-500/40 border-blue-400/60",
    "bg-emerald-500/40 border-emerald-400/60",
    "bg-purple-500/40 border-purple-400/60",
    "bg-amber-500/40 border-amber-400/60",
    "bg-rose-500/40 border-rose-400/60",
    "bg-cyan-500/40 border-cyan-400/60",
    "bg-indigo-500/40 border-indigo-400/60",
    "bg-orange-500/40 border-orange-400/60",
  ];

  return (
    <div className="w-full h-full flex flex-col pt-14 px-6 overflow-y-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Stage 2: Chunking</h2>
          <p className="text-sm text-white/50 mt-1">
            Token-based splitting via tiktoken (cl100k_base) | Separators: \n\n → \n → .{" "} → " "
          </p>
        </div>
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl px-4 py-2 text-right">
          <p className="text-xs text-white/40">Source document</p>
          <p className="text-sm text-white/80 font-mono">
            {data.total_tokens} tokens | {data.total_characters} chars
          </p>
        </div>
      </div>

      {/* Chunk size slider */}
      <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4 mb-4">
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm text-white/60">chunk_size</label>
          <span className="text-lg font-mono text-indigo-300">{variation.chunk_size} tokens</span>
        </div>
        <input
          type="range"
          min={0}
          max={data.variations.length - 1}
          value={chunkSizeIdx}
          onChange={(e) => setChunkSizeIdx(Number(e.target.value))}
          className="w-full accent-indigo-500"
        />
        <div className="flex justify-between text-xs text-white/30 mt-1">
          {data.variations.map((v) => (
            <span key={v.chunk_size}>{v.chunk_size}</span>
          ))}
        </div>
        <div className="flex items-center gap-6 mt-3 text-sm">
          <span className="text-white/50">
            overlap: <span className="text-amber-300 font-mono">{variation.chunk_overlap} tokens</span>
          </span>
          <span className="text-white/50">
            chunks produced: <span className="text-indigo-300 font-mono">{variation.num_chunks}</span>
          </span>
        </div>
      </div>

      {/* Visual chunk representation */}
      <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4 mb-4">
        <p className="text-xs text-white/40 mb-3">Document → Chunks (proportional to token count)</p>

        {/* Chunk bars */}
        <div className="relative h-16 mb-2">
          {chunkVisuals.map((chunk, i) => (
            <div
              key={i}
              className={`absolute top-0 h-12 border rounded-lg cursor-pointer transition-all ${
                colors[i % colors.length]
              } ${hoveredChunk === i ? "ring-2 ring-white/40 h-14 -top-1" : ""}`}
              style={{
                left: `${chunk.startPct}%`,
                width: `${Math.max(chunk.widthPct, 0.5)}%`,
              }}
              onMouseEnter={() => setHoveredChunk(i)}
              onMouseLeave={() => setHoveredChunk(null)}
            >
              <span className="absolute top-1 left-1 text-[10px] text-white/60 font-mono">
                [{i + 1}]
              </span>
              <span className="absolute bottom-1 right-1 text-[10px] text-white/40 font-mono">
                {chunk.token_count}t
              </span>
            </div>
          ))}
        </div>

        {/* Overlap indicators */}
        <div className="relative h-3">
          {chunkVisuals.map(
            (chunk, i) =>
              chunk.overlap_token_count > 0 && (
                <div
                  key={`overlap-${i}`}
                  className="absolute top-0 h-full bg-amber-400/30 border-t-2 border-amber-400/60 rounded"
                  style={{
                    left: `${chunk.startPct + chunk.widthPct - (chunk.overlap_token_count / totalTokens) * 100}%`,
                    width: `${(chunk.overlap_token_count / totalTokens) * 100}%`,
                  }}
                />
              )
          )}
        </div>
        <div className="flex items-center gap-4 mt-2 text-xs text-white/30">
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 bg-blue-500/40 rounded" /> Chunk
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 bg-amber-400/30 rounded" /> Overlap region
          </span>
        </div>
      </div>

      {/* Hovered chunk detail */}
      {hoveredChunk !== null && (
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-white/80">
              Chunk [{hoveredChunk + 1}]
            </h3>
            <div className="flex gap-3 text-xs text-white/50">
              <span>
                <span className="text-indigo-300 font-mono">{variation.chunks[hoveredChunk].token_count}</span> tokens
              </span>
              <span>
                <span className="text-white/60 font-mono">{variation.chunks[hoveredChunk].char_count}</span> chars
              </span>
              {variation.chunks[hoveredChunk].overlap_token_count > 0 && (
                <span>
                  overlap: <span className="text-amber-300 font-mono">{variation.chunks[hoveredChunk].overlap_token_count}</span> tokens
                </span>
              )}
            </div>
          </div>
          <pre className="text-xs text-white/60 bg-black/20 rounded-lg p-3 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono leading-relaxed">
            {variation.chunks[hoveredChunk].text}
          </pre>
          {variation.chunks[hoveredChunk].overlap_with_next && (
            <div className="mt-2 p-2 bg-amber-400/10 border border-amber-400/20 rounded-lg">
              <p className="text-xs text-amber-300/80 mb-1">Overlap with next chunk:</p>
              <pre className="text-xs text-amber-200/60 whitespace-pre-wrap font-mono">
                {variation.chunks[hoveredChunk].overlap_with_next || "(computed by splitter)"}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* All chunks summary table */}
      <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4 mb-6">
        <p className="text-xs text-white/40 mb-2">All chunks at chunk_size={variation.chunk_size}</p>
        <div className="grid grid-cols-4 gap-2 text-xs">
          <span className="text-white/40 font-medium">Chunk</span>
          <span className="text-white/40 font-medium">Tokens</span>
          <span className="text-white/40 font-medium">Chars</span>
          <span className="text-white/40 font-medium">Overlap</span>
          {variation.chunks.map((chunk, i) => (
            <div key={i} className="contents">
              <span className="text-white/60 font-mono">[{i + 1}]</span>
              <span className="text-indigo-300 font-mono">{chunk.token_count}</span>
              <span className="text-white/50 font-mono">{chunk.char_count}</span>
              <span className="text-amber-300/70 font-mono">
                {chunk.overlap_token_count > 0 ? `${chunk.overlap_token_count}t` : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
