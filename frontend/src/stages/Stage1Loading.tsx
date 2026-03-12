import { useRef, useMemo, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Text, Float, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { LoadingData, LoadingSource } from "../types";
import {
  SceneEffects,
  BackgroundParticles,
  SceneLighting,
} from "../components/SceneEffects";

interface Props {
  data: LoadingData;
}

const PORTAL_COLORS: Record<string, string> = {
  web: "#3b82f6",
  pdf: "#ef4444",
  github: "#a855f7",
  unknown: "#6b7280",
};

const PORTAL_LABELS: Record<string, string> = {
  web: "Web Pages",
  pdf: "PDF Documents",
  github: "GitHub Repos",
};

/**
 * Animated portal ring with emissive glow that bloom picks up.
 */
function Portal({
  type,
  position,
  sources,
  onHover,
}: {
  type: string;
  position: [number, number, number];
  sources: LoadingSource[];
  onHover: (source: LoadingSource | null) => void;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const color = PORTAL_COLORS[type] || PORTAL_COLORS.unknown;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.5;
    }
    // Pulse the inner glow
    if (innerRef.current) {
      const mat = innerRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.8 + Math.sin(t * 2) * 0.3;
    }
  });

  return (
    <group position={position}>
      {/* Outer ring - emissive for bloom */}
      <mesh ref={ringRef}>
        <torusGeometry args={[1.2, 0.06, 16, 64]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={2}
          toneMapped={false}
        />
      </mesh>

      {/* Second thinner ring */}
      <mesh rotation={[0, 0, Math.PI / 6]}>
        <torusGeometry args={[1.35, 0.02, 12, 48]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1}
          toneMapped={false}
          transparent
          opacity={0.6}
        />
      </mesh>

      {/* Inner glow disc */}
      <mesh ref={innerRef}>
        <circleGeometry args={[1.1, 32]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.8}
          transparent
          opacity={0.1}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      {/* Label */}
      <Text
        position={[0, 1.9, 0]}
        fontSize={0.25}
        color={color}
        anchorX="center"
        anchorY="middle"
      >
        {PORTAL_LABELS[type] || type}
      </Text>

      <Text
        position={[0, 1.55, 0]}
        fontSize={0.16}
        color="#64748b"
        anchorX="center"
        anchorY="middle"
      >
        {sources.length} sources | {sources.reduce((a, s) => a + s.chunk_count, 0)} chunks
      </Text>

      {/* Document stream flowing out - instanced for performance */}
      <DocumentStream
        sources={sources}
        color={color}
        onHover={onHover}
      />
    </group>
  );
}

/**
 * Instanced document cards streaming from portal.
 * Uses InstancedMesh instead of individual meshes.
 */
function DocumentStream({
  sources,
  color,
  onHover,
}: {
  sources: LoadingSource[];
  color: string;
  onHover: (source: LoadingSource | null) => void;
}) {
  const count = Math.min(sources.length, 10);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();

    for (let i = 0; i < count; i++) {
      const delay = i * 0.5;
      const progress = ((t - delay) * 0.6) % 4;
      if (progress < 0) {
        dummy.scale.set(0, 0, 0);
      } else {
        const x = Math.sin(progress * 0.5) * 0.4;
        const y = -progress * 0.7;
        const z = Math.cos(progress * 0.3) * 0.3;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, progress * 0.4, progress * 0.1);
        const fade = Math.max(0, 1 - progress / 3);
        dummy.scale.setScalar(fade);
      }
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, count]}
      onPointerEnter={(e) => {
        if (e.instanceId !== undefined && e.instanceId < sources.length) {
          onHover(sources[e.instanceId]);
        }
      }}
      onPointerLeave={() => onHover(null)}
    >
      <boxGeometry args={[0.5, 0.35, 0.02]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.5}
        transparent
        opacity={0.7}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/**
 * Conveyor belt / flow indicator at the bottom
 */
function FlowArrow() {
  const ref = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.position.x = Math.sin(clock.getElapsedTime() * 0.5) * 0.3;
    }
  });

  return (
    <group position={[0, -3.5, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14, 0.8]} />
        <meshStandardMaterial
          color="#1e1b4b"
          emissive="#6366f1"
          emissiveIntensity={0.1}
          transparent
          opacity={0.3}
        />
      </mesh>
      <Text
        ref={ref}
        position={[0, 0.01, 0.6]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.18}
        color="#475569"
        anchorX="center"
      >
        Documents flow to Chunking Stage
      </Text>
    </group>
  );
}

function Scene({
  data,
  onHover,
}: {
  data: LoadingData;
  onHover: (s: LoadingSource | null) => void;
}) {
  const grouped = useMemo(() => {
    const groups: Record<string, LoadingSource[]> = { web: [], pdf: [], github: [] };
    for (const source of data.sources) {
      const type = source.source_type;
      if (groups[type]) groups[type].push(source);
    }
    return groups;
  }, [data]);

  return (
    <>
      <SceneLighting />
      <fog attach="fog" args={["#050510", 8, 30]} />
      <BackgroundParticles count={200} spread={25} color="#4338ca" />

      <Float speed={1} rotationIntensity={0.08} floatIntensity={0.2}>
        <Portal type="web" position={[-4, 1, 0]} sources={grouped.web} onHover={onHover} />
      </Float>

      <Float speed={1.2} rotationIntensity={0.08} floatIntensity={0.2}>
        <Portal type="pdf" position={[0, 1, 0]} sources={grouped.pdf} onHover={onHover} />
      </Float>

      <Float speed={0.8} rotationIntensity={0.08} floatIntensity={0.2}>
        <Portal type="github" position={[4, 1, 0]} sources={grouped.github} onHover={onHover} />
      </Float>

      <FlowArrow />
      <OrbitControls
        enableDamping
        dampingFactor={0.05}
        minDistance={5}
        maxDistance={20}
      />
      <SceneEffects bloomIntensity={1.5} bloomThreshold={0.3} bloomRadius={0.8} />
    </>
  );
}

export function Stage1Loading({ data }: Props) {
  const [hovered, setHovered] = useState<LoadingSource | null>(null);

  return (
    <div className="w-full h-full relative">
      <Canvas
        camera={{ position: [0, 0, 10], fov: 50 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.2 }}
      >
        <color attach="background" args={["#050510"]} />
        <Scene data={data} onHover={setHovered} />
      </Canvas>

      {/* Stats overlay */}
      <div className="absolute top-16 left-4 bg-[#0d0d24]/80 backdrop-blur-sm border border-white/10 rounded-xl p-4 max-w-xs">
        <h2 className="text-lg font-semibold text-white mb-2">Stage 1: Document Loading</h2>
        <div className="space-y-1 text-sm text-white/60">
          <p>
            <span className="text-blue-400">{data.sources.filter((s) => s.source_type === "web").length}</span> web sources
          </p>
          <p>
            <span className="text-red-400">{data.sources.filter((s) => s.source_type === "pdf").length}</span> PDF documents
          </p>
          <p>
            <span className="text-purple-400">{data.sources.filter((s) => s.source_type === "github").length}</span> GitHub repos
          </p>
          <p className="pt-1 border-t border-white/10 text-white/80">
            Total: <span className="text-indigo-300 font-medium">{data.total_chunks}</span> chunks from{" "}
            <span className="text-indigo-300 font-medium">{data.total_sources}</span> sources
          </p>
        </div>
        <p className="text-xs text-white/20 mt-2">Drag to orbit | Scroll to zoom</p>
      </div>

      {/* Hover tooltip */}
      {hovered && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#0d0d24]/90 backdrop-blur-sm border border-white/10 rounded-xl p-3 max-w-md">
          <p className="text-xs text-white/50 truncate">{hovered.source_uri}</p>
          <p className="text-sm text-white/80 mt-1">
            {hovered.chunk_count} chunks | Type: {hovered.source_type}
          </p>
        </div>
      )}
    </div>
  );
}
