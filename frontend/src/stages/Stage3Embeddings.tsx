import { useRef, useState, useMemo, useCallback, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Text } from "@react-three/drei";
import * as THREE from "three";
import type { EmbeddingsData, EmbeddingPoint } from "../types";
import {
  SceneEffects,
  BackgroundParticles,
  SceneLighting,
} from "../components/SceneEffects";

interface Props {
  data: EmbeddingsData;
}

const SOURCE_COLORS: Record<string, string> = {
  web: "#3b82f6",
  pdf: "#ef4444",
  github: "#a855f7",
  unknown: "#6b7280",
};

/**
 * InstancedMesh for embedding points.
 * Matrices are set ONCE on mount (not per-frame) since positions are static.
 * Per-instance colors via setColorAt for proper bloom interaction.
 */
function EmbeddingPoints({
  points,
  onHover,
}: {
  points: EmbeddingPoint[];
  onHover: (point: EmbeddingPoint | null) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // Scale factor to fit points in view
  const scale = useMemo(() => {
    let maxDist = 0;
    for (const p of points) {
      const dist = Math.sqrt(
        p.position_3d[0] ** 2 + p.position_3d[1] ** 2 + p.position_3d[2] ** 2
      );
      if (dist > maxDist) maxDist = dist;
    }
    return maxDist > 0 ? 5 / maxDist : 1;
  }, [points]);

  // Set instance matrices ONCE (static positions)
  useEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < points.length; i++) {
      const [x, y, z] = points[i].position_3d;
      dummy.position.set(x * scale, y * scale, z * scale);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;

    // Set per-instance colors
    for (let i = 0; i < points.length; i++) {
      const color = new THREE.Color(
        SOURCE_COLORS[points[i].source_type] || SOURCE_COLORS.unknown
      );
      meshRef.current.setColorAt(i, color);
    }
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  }, [points, scale]);

  // Raycast for hover (lightweight - only check intersection, no matrix updates)
  const { raycaster, pointer, camera } = useThree();
  const lastHoverId = useRef<number | null>(null);

  useFrame(() => {
    if (!meshRef.current) return;
    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObject(meshRef.current);
    if (intersects.length > 0 && intersects[0].instanceId !== undefined) {
      const id = intersects[0].instanceId;
      if (id !== lastHoverId.current) {
        lastHoverId.current = id;
        onHover(points[id]);
      }
    } else if (lastHoverId.current !== null) {
      lastHoverId.current = null;
      onHover(null);
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, points.length]}>
      <sphereGeometry args={[0.05, 12, 12]} />
      <meshStandardMaterial
        emissive="#ffffff"
        emissiveIntensity={0.8}
        toneMapped={false}
        vertexColors
      />
    </instancedMesh>
  );
}

/**
 * PCA axes with labels - thin lines with subtle glow
 */
function Axes() {
  const axisLength = 6.5;
  const axisData: { dir: [number, number, number]; label: string }[] = [
    { dir: [1, 0, 0], label: "PC1" },
    { dir: [0, 1, 0], label: "PC2" },
    { dir: [0, 0, 1], label: "PC3" },
  ];

  return (
    <group>
      {axisData.map(({ dir, label }) => {
        const [dx, dy, dz] = dir;
        return (
          <group key={label}>
            <line>
              <bufferGeometry>
                <bufferAttribute
                  attach="attributes-position"
                  args={[
                    new Float32Array([
                      -dx * axisLength, -dy * axisLength, -dz * axisLength,
                      dx * axisLength, dy * axisLength, dz * axisLength,
                    ]),
                    3,
                  ]}
                />
              </bufferGeometry>
              <lineBasicMaterial color="#6366f1" opacity={0.15} transparent />
            </line>
            <Text
              position={[dx * (axisLength + 0.4), dy * (axisLength + 0.4), dz * (axisLength + 0.4)]}
              fontSize={0.22}
              color="#6366f1"
            >
              {label}
            </Text>
          </group>
        );
      })}
    </group>
  );
}

/**
 * Slowly rotating group for the entire point cloud - adds a sense of depth
 */
function RotatingGroup({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.rotation.y = Math.sin(clock.getElapsedTime() * 0.08) * 0.15;
    }
  });
  return <group ref={ref}>{children}</group>;
}

function Scene({
  data,
  onHover,
}: {
  data: EmbeddingsData;
  onHover: (p: EmbeddingPoint | null) => void;
}) {
  return (
    <>
      <SceneLighting />
      <fog attach="fog" args={["#050510", 10, 35]} />
      <BackgroundParticles count={150} spread={30} size={0.015} color="#312e81" />

      <RotatingGroup>
        <Axes />
        <EmbeddingPoints points={data.embeddings} onHover={onHover} />
      </RotatingGroup>

      <OrbitControls enableDamping dampingFactor={0.05} />
      <SceneEffects bloomIntensity={1.2} bloomThreshold={0.15} bloomRadius={0.6} />
    </>
  );
}

export function Stage3Embeddings({ data }: Props) {
  const [hovered, setHovered] = useState<EmbeddingPoint | null>(null);

  const handleHover = useCallback((p: EmbeddingPoint | null) => {
    setHovered(p);
  }, []);

  return (
    <div className="w-full h-full relative">
      <Canvas
        camera={{ position: [8, 6, 8], fov: 50 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
      >
        <color attach="background" args={["#050510"]} />
        <Scene data={data} onHover={handleHover} />
      </Canvas>

      {/* Info panel */}
      <div className="absolute top-16 left-4 bg-[#0d0d24]/80 backdrop-blur-sm border border-white/10 rounded-xl p-4 max-w-xs">
        <h2 className="text-lg font-semibold text-white mb-2">Stage 3: Embedding Space</h2>
        <div className="space-y-1 text-sm text-white/60">
          <p>
            <span className="text-indigo-300 font-mono">{data.total_chunks}</span> chunks in{" "}
            <span className="text-indigo-300 font-mono">{data.embedding_dim}D</span> space
          </p>
          <p>
            PCA 3D captures{" "}
            <span className="text-amber-300 font-mono">
              {(data.total_variance_captured * 100).toFixed(1)}%
            </span>{" "}
            variance
          </p>
          <div className="flex items-center gap-1 mt-2 text-xs">
            {data.pca_explained_variance_ratio.map((v, i) => (
              <span key={i} className="bg-white/5 rounded px-1.5 py-0.5 font-mono">
                PC{i + 1}: {(v * 100).toFixed(1)}%
              </span>
            ))}
          </div>
        </div>

        {/* Legend */}
        <div className="mt-3 pt-2 border-t border-white/10 space-y-1">
          {Object.entries(SOURCE_COLORS)
            .filter(([type]) => type !== "unknown")
            .map(([type, color]) => (
              <div key={type} className="flex items-center gap-2 text-xs text-white/50">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                {type} ({data.embeddings.filter((e) => e.source_type === type).length})
              </div>
            ))}
        </div>

        <p className="text-xs text-white/20 mt-3">Drag to orbit | Scroll to zoom | Hover for details</p>
      </div>

      {/* Hovered point tooltip */}
      {hovered && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#0d0d24]/90 backdrop-blur-sm border border-white/10 rounded-xl p-3 max-w-lg">
          <div className="flex items-center gap-2 mb-1">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: SOURCE_COLORS[hovered.source_type] }}
            />
            <span className="text-xs text-white/50">{hovered.source_type}</span>
            <span className="text-xs text-white/30 truncate">{hovered.source_uri}</span>
          </div>
          <p className="text-sm text-white/80 leading-relaxed line-clamp-2">{hovered.text}</p>
          <div className="flex gap-3 mt-1 text-xs text-white/40">
            <span>{hovered.token_count} tokens</span>
            <span>pos: [{hovered.position_3d.map((v) => v.toFixed(2)).join(", ")}]</span>
            {hovered.top_5_similar.length > 0 && (
              <span>
                nearest sim: {hovered.top_5_similar[0].cosine_sim.toFixed(4)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
