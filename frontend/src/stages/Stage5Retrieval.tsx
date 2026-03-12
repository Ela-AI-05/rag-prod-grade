import { useRef, useState, useMemo, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Text, Line } from "@react-three/drei";
import * as THREE from "three";
import type { EmbeddingsData, QueryData } from "../types";
import {
  SceneEffects,
  BackgroundParticles,
  SceneLighting,
} from "../components/SceneEffects";

interface Props {
  embeddings: EmbeddingsData;
  queries: QueryData[];
}

const SOURCE_COLORS: Record<string, string> = {
  web: "#3b82f6",
  pdf: "#ef4444",
  github: "#a855f7",
  unknown: "#6b7280",
};

/**
 * Background embedding points - InstancedMesh, static positions set once.
 */
function BackgroundPoints({ points }: { points: [number, number, number][] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < points.length; i++) {
      dummy.position.set(...points[i]);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [points]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, points.length]}>
      <sphereGeometry args={[0.03, 6, 6]} />
      <meshStandardMaterial color="#334155" transparent opacity={0.25} />
    </instancedMesh>
  );
}

/**
 * Pulsing query point with strong emissive glow for bloom.
 */
function QueryPoint({ position }: { position: [number, number, number] }) {
  const ref = useRef<THREE.Mesh>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ref.current) {
      const s = 1 + Math.sin(t * 3) * 0.15;
      ref.current.scale.setScalar(s);
    }
    if (glowRef.current) {
      const mat = glowRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 2 + Math.sin(t * 2) * 0.5;
    }
  });

  return (
    <group position={position}>
      {/* Core sphere */}
      <mesh ref={ref}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#fbbf24"
          emissiveIntensity={3}
          toneMapped={false}
        />
      </mesh>
      {/* Outer glow sphere */}
      <mesh ref={glowRef}>
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#fbbf24"
          emissiveIntensity={2}
          transparent
          opacity={0.15}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Retrieved result point with connection line to query.
 */
function ResultPoint({
  position,
  rank,
  similarity,
  sourceType,
  queryPos,
}: {
  position: [number, number, number];
  rank: number;
  similarity: number;
  sourceType: string;
  queryPos: [number, number, number];
}) {
  const ref = useRef<THREE.Mesh>(null);
  const color = SOURCE_COLORS[sourceType] || SOURCE_COLORS.unknown;

  useFrame(({ clock }) => {
    if (ref.current) {
      const s = 1 + Math.sin(clock.getElapsedTime() * 2 + rank) * 0.12;
      ref.current.scale.setScalar(s);
    }
  });

  // Line opacity based on similarity
  const lineOpacity = 0.15 + similarity * 0.4;

  return (
    <group>
      <mesh ref={ref} position={position}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.5}
          toneMapped={false}
        />
      </mesh>

      {/* Connection line to query */}
      <Line
        points={[queryPos, position]}
        color="#fbbf24"
        lineWidth={1.5}
        opacity={lineOpacity}
        transparent
      />

      {/* Similarity label at midpoint */}
      <Text
        position={[
          (queryPos[0] + position[0]) / 2,
          (queryPos[1] + position[1]) / 2 + 0.15,
          (queryPos[2] + position[2]) / 2,
        ]}
        fontSize={0.1}
        color="#fbbf24"
        anchorX="center"
      >
        {similarity.toFixed(4)}
      </Text>
    </group>
  );
}

function Scene({
  embeddings,
  query,
  k,
}: {
  embeddings: EmbeddingsData;
  query: QueryData;
  k: number;
}) {
  const scale = useMemo(() => {
    let maxDist = 0;
    for (const p of embeddings.embeddings) {
      const dist = Math.sqrt(
        p.position_3d[0] ** 2 + p.position_3d[1] ** 2 + p.position_3d[2] ** 2
      );
      if (dist > maxDist) maxDist = dist;
    }
    return maxDist > 0 ? 5 / maxDist : 1;
  }, [embeddings]);

  const bgPoints = useMemo(
    () =>
      embeddings.embeddings.map(
        (e) =>
          [
            e.position_3d[0] * scale,
            e.position_3d[1] * scale,
            e.position_3d[2] * scale,
          ] as [number, number, number]
      ),
    [embeddings, scale]
  );

  const queryPos: [number, number, number] = [
    query.query_position_3d[0] * scale,
    query.query_position_3d[1] * scale,
    query.query_position_3d[2] * scale,
  ];

  const results = query.results.slice(0, k);

  return (
    <>
      <SceneLighting />
      <fog attach="fog" args={["#050510", 10, 35]} />
      <BackgroundParticles count={100} spread={25} size={0.012} color="#1e1b4b" />

      <BackgroundPoints points={bgPoints} />
      <QueryPoint position={queryPos} />

      {results.map((r) => (
        <ResultPoint
          key={r.chunk_id}
          position={[
            r.position_3d[0] * scale,
            r.position_3d[1] * scale,
            r.position_3d[2] * scale,
          ]}
          rank={r.rank}
          similarity={r.cosine_similarity}
          sourceType={r.source_type}
          queryPos={queryPos}
        />
      ))}

      <OrbitControls enableDamping dampingFactor={0.05} />
      <SceneEffects bloomIntensity={1.5} bloomThreshold={0.2} bloomRadius={0.8} />
    </>
  );
}

export function Stage5Retrieval({ embeddings, queries }: Props) {
  const [queryIdx, setQueryIdx] = useState(0);
  const [k, setK] = useState(5);
  const query = queries[queryIdx];

  return (
    <div className="w-full h-full relative">
      <Canvas
        camera={{ position: [8, 6, 8], fov: 50 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
      >
        <color attach="background" args={["#050510"]} />
        <Scene embeddings={embeddings} query={query} k={k} />
      </Canvas>

      {/* Controls */}
      <div className="absolute top-16 left-4 bg-[#0d0d24]/80 backdrop-blur-sm border border-white/10 rounded-xl p-4 max-w-sm">
        <h2 className="text-lg font-semibold text-white mb-3">Stage 5: Retrieval</h2>

        {/* Query selector */}
        <label className="text-xs text-white/40">Query</label>
        <select
          value={queryIdx}
          onChange={(e) => setQueryIdx(Number(e.target.value))}
          className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white/80 focus:outline-none focus:border-indigo-400/50"
        >
          {queries.map((q, i) => (
            <option key={i} value={i} className="bg-[#0d0d24]">
              {q.query}
            </option>
          ))}
        </select>

        {/* K slider */}
        <div className="mt-3">
          <div className="flex justify-between text-xs">
            <span className="text-white/40">top_k</span>
            <span className="text-indigo-300 font-mono">{k}</span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={k}
            onChange={(e) => setK(Number(e.target.value))}
            className="w-full mt-1 accent-indigo-500"
          />
        </div>

        {/* Formula */}
        <div className="mt-3 p-2 bg-white/5 rounded-lg">
          <p className="text-[10px] font-mono text-white/40">
            cosine_sim(A, B) = (A . B) / (||A|| x ||B||)
          </p>
        </div>

        {/* Legend */}
        <div className="mt-3 flex items-center gap-3 text-xs text-white/50">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Query
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500" /> All chunks
          </span>
        </div>
      </div>

      {/* Results panel */}
      <div className="absolute top-16 right-4 bg-[#0d0d24]/80 backdrop-blur-sm border border-white/10 rounded-xl p-4 max-w-sm max-h-[70vh] overflow-y-auto">
        <p className="text-xs text-white/40 mb-2">Retrieved chunks (top {k})</p>
        <div className="space-y-2">
          {query.results.slice(0, k).map((r) => (
            <div key={r.chunk_id} className="bg-white/5 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-mono text-indigo-300">#{r.rank}</span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: SOURCE_COLORS[r.source_type] }}
                />
                <span className="text-xs text-white/40">{r.source_type}</span>
                <span className="text-xs text-amber-300 font-mono ml-auto">
                  sim: {r.cosine_similarity.toFixed(4)}
                </span>
              </div>
              <p className="text-xs text-white/60 leading-relaxed line-clamp-3">
                {r.text_preview}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
