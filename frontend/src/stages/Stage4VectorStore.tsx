import { useRef, useMemo, useState, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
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
 * ChromaDB container - translucent cube with glowing edges.
 * Uses MeshPhysicalMaterial for glass-like transmission.
 */
function StoreCube() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.rotation.y = Math.sin(clock.getElapsedTime() * 0.1) * 0.05;
    }
  });

  return (
    <group ref={ref}>
      {/* Glass cube */}
      <mesh>
        <boxGeometry args={[12, 12, 12]} />
        <meshPhysicalMaterial
          color="#6366f1"
          transparent
          opacity={0.02}
          side={THREE.BackSide}
          roughness={0.1}
          metalness={0}
          transmission={0.95}
          thickness={0.5}
        />
      </mesh>

      {/* Glowing edges */}
      <lineSegments>
        <edgesGeometry args={[new THREE.BoxGeometry(12, 12, 12)]} />
        <lineBasicMaterial color="#6366f1" transparent opacity={0.3} />
      </lineSegments>

      {/* Corner glow points */}
      {[[-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1],
        [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1]].map((corner, i) => (
        <mesh key={i} position={[corner[0] * 6, corner[1] * 6, corner[2] * 6]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshStandardMaterial
            color="#6366f1"
            emissive="#6366f1"
            emissiveIntensity={2}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Internal grid lines for the cube - shows the vector space grid
 */
function GridLines() {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    for (let i = -5; i <= 5; i += 2.5) {
      // XY plane lines
      positions.push(-6, i, 0, 6, i, 0);
      positions.push(i, -6, 0, i, 6, 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(positions), 3)
    );
    return geo;
  }, []);

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#6366f1" opacity={0.04} transparent />
    </lineSegments>
  );
}

/**
 * Points inside the store - InstancedMesh with static positions (set once).
 */
function Points({ points }: { points: EmbeddingPoint[] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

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

  // Set matrices and colors ONCE on mount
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

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, points.length]}>
      <sphereGeometry args={[0.04, 8, 8]} />
      <meshStandardMaterial
        emissive="#ffffff"
        emissiveIntensity={0.6}
        toneMapped={false}
        vertexColors
      />
    </instancedMesh>
  );
}

export function Stage4VectorStore({ data }: Props) {
  const [searchTerm, setSearchTerm] = useState("");

  const matchCount = useMemo(() => {
    if (!searchTerm) return 0;
    return data.embeddings.filter((e) =>
      e.text.toLowerCase().includes(searchTerm.toLowerCase())
    ).length;
  }, [data, searchTerm]);

  return (
    <div className="w-full h-full relative">
      <Canvas
        camera={{ position: [10, 8, 10], fov: 45 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
      >
        <color attach="background" args={["#050510"]} />
        <SceneLighting />
        <fog attach="fog" args={["#050510", 12, 40]} />
        <BackgroundParticles count={100} spread={30} size={0.012} color="#1e1b4b" />

        <StoreCube />
        <GridLines />
        <Points points={data.embeddings} />

        {/* Labels */}
        <Text position={[0, 7.2, 0]} fontSize={0.45} color="#6366f1" anchorX="center">
          ChromaDB
        </Text>
        <Text position={[0, 6.5, 0]} fontSize={0.2} color="#475569" anchorX="center">
          collection: "ott_docs"
        </Text>

        <OrbitControls enableDamping dampingFactor={0.05} />
        <SceneEffects bloomIntensity={1.0} bloomThreshold={0.2} bloomRadius={0.7} />
      </Canvas>

      {/* Info panel */}
      <div className="absolute top-16 left-4 bg-[#0d0d24]/80 backdrop-blur-sm border border-white/10 rounded-xl p-4 max-w-xs">
        <h2 className="text-lg font-semibold text-white mb-2">Stage 4: Vector Store</h2>
        <div className="space-y-1.5 text-sm text-white/60">
          <p>
            Collection: <span className="text-indigo-300 font-mono">ott_docs</span>
          </p>
          <p>
            Stored: <span className="text-indigo-300 font-mono">{data.total_chunks}</span> chunk embeddings
          </p>
          <p>
            Dimensions: <span className="text-indigo-300 font-mono">{data.embedding_dim}</span> per vector
          </p>
          <p>
            Model: <span className="text-white/80 font-mono text-xs">all-MiniLM-L6-v2</span>
          </p>
        </div>

        {/* Search */}
        <div className="mt-3 pt-3 border-t border-white/10">
          <input
            type="text"
            placeholder="Search chunks..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white/80 placeholder-white/30 focus:outline-none focus:border-indigo-400/50"
          />
          {searchTerm && (
            <p className="text-xs text-white/40 mt-1">
              {matchCount} chunks match "{searchTerm}"
            </p>
          )}
        </div>

        {/* Metadata preview */}
        <div className="mt-3 pt-3 border-t border-white/10">
          <p className="text-xs text-white/40 mb-2">Each chunk stores:</p>
          <div className="space-y-0.5 text-xs font-mono text-white/50">
            <p>chunk_id</p>
            <p>embedding[{data.embedding_dim}]</p>
            <p>source_type</p>
            <p>source_uri</p>
            <p>page_content</p>
            <p>ingested_at</p>
          </div>
        </div>
      </div>
    </div>
  );
}
