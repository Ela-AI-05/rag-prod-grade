import { useState, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { LogitsData, GenerationStep } from "../types";
import { SceneEffects, SceneLighting } from "../components/SceneEffects";

interface Props {
  data: LogitsData;
}

function softmax(logits: number[], temperature: number): number[] {
  const scaled = logits.map((l) => l / temperature);
  const maxVal = Math.max(...scaled);
  const exps = scaled.map((l) => Math.exp(l - maxVal));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
}

function applyTopK(probs: number[], k: number): (number | null)[] {
  const indexed = probs.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p);
  const result: (number | null)[] = new Array(probs.length).fill(null);
  const topK = indexed.slice(0, k);
  const sum = topK.reduce((a, t) => a + t.p, 0);
  for (const t of topK) {
    result[t.i] = t.p / sum;
  }
  return result;
}

function applyTopP(probs: number[], p: number): (number | null)[] {
  const indexed = probs.map((prob, i) => ({ prob, i })).sort((a, b) => b.prob - a.prob);
  const result: (number | null)[] = new Array(probs.length).fill(null);
  let cumulative = 0;
  const selected: typeof indexed = [];
  for (const t of indexed) {
    cumulative += t.prob;
    selected.push(t);
    if (cumulative >= p) break;
  }
  const sum = selected.reduce((a, t) => a + t.prob, 0);
  for (const t of selected) {
    result[t.i] = t.prob / sum;
  }
  return result;
}

/**
 * 3D bar chart of token probabilities - bars glow with bloom
 */
function ProbabilityBars3D({
  step,
  temperature,
  topK,
  topP,
}: {
  step: GenerationStep;
  temperature: number;
  topK: number;
  topP: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const logits = step.top_tokens.map((t) => t.logit);
  const rawProbs = useMemo(() => softmax(logits, temperature), [logits, temperature]);

  const finalProbs = useMemo(() => {
    const kFiltered = applyTopK(rawProbs, topK).map((p) => (p !== null ? p : 0));
    return applyTopP(kFiltered, topP);
  }, [rawProbs, topK, topP]);

  const maxProb = Math.max(...rawProbs);

  useFrame(({ clock }) => {
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 0.15) * 0.1;
    }
  });

  const barWidth = 0.4;
  const gap = 0.15;
  const totalWidth = step.top_tokens.length * (barWidth + gap);
  const startX = -totalWidth / 2;
  const maxHeight = 6;

  return (
    <group ref={groupRef} position={[0, -2, 0]}>
      {step.top_tokens.map((token, i) => {
        const rawP = rawProbs[i];
        const finalP = finalProbs[i];
        const isFiltered = finalP === null;
        const height = (rawP / maxProb) * maxHeight;
        const x = startX + i * (barWidth + gap);

        return (
          <group key={token.token} position={[x, 0, 0]}>
            {/* Bar */}
            <mesh position={[0, height / 2, 0]}>
              <boxGeometry args={[barWidth, height, barWidth]} />
              <meshStandardMaterial
                color={isFiltered ? "#334155" : "#6366f1"}
                emissive={isFiltered ? "#000000" : "#6366f1"}
                emissiveIntensity={isFiltered ? 0 : 1.5 * (rawP / maxProb)}
                transparent
                opacity={isFiltered ? 0.3 : 0.9}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Base plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[totalWidth + 1, 2]} />
        <meshStandardMaterial color="#0d0d24" transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

function ProbabilityBars({
  step,
  temperature,
  topK,
  topP,
}: {
  step: GenerationStep;
  temperature: number;
  topK: number;
  topP: number;
}) {
  const logits = step.top_tokens.map((t) => t.logit);
  const rawProbs = useMemo(() => softmax(logits, temperature), [logits, temperature]);

  const finalProbs = useMemo(() => {
    const kFiltered = applyTopK(rawProbs, topK).map((p) => (p !== null ? p : 0));
    return applyTopP(kFiltered, topP);
  }, [rawProbs, topK, topP]);

  const maxProb = Math.max(...rawProbs);

  return (
    <div className="space-y-1">
      {step.top_tokens.map((token, i) => {
        const rawP = rawProbs[i];
        const finalP = finalProbs[i];
        const isFiltered = finalP === null;

        return (
          <div
            key={token.token}
            className={`flex items-center gap-2 ${isFiltered ? "opacity-30" : ""}`}
          >
            <span className="w-24 text-right text-xs font-mono text-white/60 truncate">
              {token.token}
            </span>

            <div className="flex-1 h-5 bg-white/5 rounded relative overflow-hidden">
              <div
                className={`absolute inset-y-0 left-0 rounded transition-all duration-300 ${
                  isFiltered
                    ? "bg-slate-600/30"
                    : "bg-gradient-to-r from-indigo-500 to-purple-500"
                }`}
                style={{ width: `${(rawP / maxProb) * 100}%` }}
              />
              <span className="absolute right-1 top-0.5 text-[10px] font-mono text-white/60">
                {isFiltered ? "filtered" : `${(rawP * 100).toFixed(2)}%`}
              </span>
            </div>

            <span className="w-16 text-right text-[10px] font-mono text-white/30">
              logit: {token.logit.toFixed(2)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Stage7LLM({ data }: Props) {
  const [stepIdx, setStepIdx] = useState(0);
  const [temperature, setTemperature] = useState(1.0);
  const [topK, setTopK] = useState(20);
  const [topP, setTopP] = useState(0.95);
  const [show3D, setShow3D] = useState(false);

  const step = data.steps[stepIdx];

  const entropy = useMemo(() => {
    const logits = step.top_tokens.map((t) => t.logit);
    const probs = softmax(logits, temperature);
    return -probs.reduce((sum, p) => sum + (p > 0 ? p * Math.log2(p) : 0), 0);
  }, [step, temperature]);

  return (
    <div className="w-full h-full flex pt-14 px-6 gap-4 overflow-hidden">
      {/* Left: Controls */}
      <div className="w-80 shrink-0 space-y-4 overflow-y-auto pb-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Stage 7: LLM Generation</h2>
          <p className="text-sm text-white/50 mt-1">
            Model: {data.model}
          </p>
        </div>

        {/* Generation step selector */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4">
          <label className="text-xs text-white/40">Generation step</label>
          <div className="flex gap-2 mt-2">
            {data.steps.map((s, i) => (
              <button
                key={i}
                onClick={() => setStepIdx(i)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  i === stepIdx
                    ? "bg-indigo-500/30 text-indigo-300 border border-indigo-400/50"
                    : "bg-white/5 text-white/40 hover:bg-white/10"
                }`}
              >
                Step {s.step}
              </button>
            ))}
          </div>
          <p className="text-xs text-white/50 mt-2 font-mono">
            "{step.preceding_text}<span className="text-indigo-300">_</span>"
          </p>
        </div>

        {/* Temperature */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-white/40">temperature</label>
            <span className="text-sm font-mono text-indigo-300">{temperature.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.01}
            max={2}
            step={0.01}
            value={temperature}
            onChange={(e) => setTemperature(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <div className="flex justify-between text-[10px] text-white/20 mt-0.5">
            <span>0.01 (deterministic)</span>
            <span>2.0 (creative)</span>
          </div>
        </div>

        {/* Top-K */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-white/40">top_k</label>
            <span className="text-sm font-mono text-indigo-300">{topK}</span>
          </div>
          <input
            type="range"
            min={1}
            max={20}
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <p className="text-[10px] text-white/30 mt-0.5">
            Keep only top {topK} most probable tokens
          </p>
        </div>

        {/* Top-P */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-white/40">top_p (nucleus)</label>
            <span className="text-sm font-mono text-indigo-300">{topP.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.01}
            value={topP}
            onChange={(e) => setTopP(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <p className="text-[10px] text-white/30 mt-0.5">
            Keep smallest set with cumulative prob {">="} {(topP * 100).toFixed(0)}%
          </p>
        </div>

        {/* View toggle */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-3">
          <label className="flex items-center gap-2 text-xs text-white/50 cursor-pointer">
            <input
              type="checkbox"
              checked={show3D}
              onChange={(e) => setShow3D(e.target.checked)}
              className="accent-indigo-500"
            />
            3D bar chart view
          </label>
        </div>

        {/* Formula */}
        <div className="bg-[#0d0d24] border border-white/10 rounded-xl p-3">
          <p className="text-[10px] text-white/30 mb-1">Softmax formula:</p>
          <p className="text-xs font-mono text-indigo-300/80">{data.softmax_formula}</p>
          <p className="text-[10px] text-white/30 mt-2">
            Entropy: <span className="text-white/60 font-mono">{entropy.toFixed(3)} bits</span>
          </p>
          <p className="text-[10px] text-white/30">
            {entropy < 1
              ? "Very focused (low randomness)"
              : entropy < 2.5
                ? "Moderate diversity"
                : "High randomness"}
          </p>
        </div>
      </div>

      {/* Right: Probability visualization */}
      <div className="flex-1 bg-[#0d0d24] border border-white/10 rounded-xl overflow-hidden">
        {show3D ? (
          <Canvas
            camera={{ position: [0, 4, 10], fov: 50 }}
            dpr={[1, 2]}
            gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
          >
            <color attach="background" args={["#0d0d24"]} />
            <SceneLighting />
            <ProbabilityBars3D
              step={step}
              temperature={temperature}
              topK={topK}
              topP={topP}
            />
            <SceneEffects bloomIntensity={1.0} bloomThreshold={0.3} bloomRadius={0.5} />
          </Canvas>
        ) : (
          <div className="p-4 overflow-y-auto h-full">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm text-white/60">
                Token probabilities after softmax(logits / {temperature.toFixed(2)})
              </p>
              <p className="text-xs text-white/30">
                {step.top_tokens.length} candidates shown
              </p>
            </div>
            <ProbabilityBars
              step={step}
              temperature={temperature}
              topK={topK}
              topP={topP}
            />
          </div>
        )}
      </div>
    </div>
  );
}
