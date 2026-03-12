import { STAGE_NAMES } from "../types";

interface Props {
  activeStage: number;
  onStageChange: (stage: number) => void;
}

const STAGE_ICONS = ["📄", "✂️", "🧮", "🗄️", "🔍", "📝", "🧠", "📎"];

export function PipelineNav({ activeStage, onStageChange }: Props) {
  return (
    <div className="fixed top-0 left-0 right-0 z-50 bg-[#0d0d24]/90 backdrop-blur-sm border-b border-white/10">
      <div className="flex items-center justify-between px-4 py-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {STAGE_NAMES.map((name, i) => (
            <button
              key={name}
              onClick={() => onStageChange(i)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap ${
                i === activeStage
                  ? "bg-indigo-500/30 text-indigo-300 border border-indigo-400/50"
                  : i < activeStage
                    ? "bg-white/5 text-white/60 hover:bg-white/10"
                    : "bg-white/5 text-white/30 hover:bg-white/10"
              }`}
            >
              <span>{STAGE_ICONS[i]}</span>
              <span>{name}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-4">
          <button
            onClick={() => onStageChange(Math.max(0, activeStage - 1))}
            disabled={activeStage === 0}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 text-white/70 hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            Previous
          </button>
          <button
            onClick={() => onStageChange(Math.min(STAGE_NAMES.length - 1, activeStage + 1))}
            disabled={activeStage === STAGE_NAMES.length - 1}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/30 text-indigo-300 hover:bg-indigo-500/50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            Next Step
          </button>
          <button
            onClick={() => onStageChange(0)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 text-white/50 hover:bg-white/10 transition-all"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
