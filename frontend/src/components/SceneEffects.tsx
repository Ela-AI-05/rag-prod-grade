import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import type { Points as ThreePoints } from "three";

/**
 * Shared bloom + vignette post-processing for 3D stages.
 * Bloom picks up emissive materials with toneMapped={false}.
 */
export function SceneEffects({
  bloomIntensity = 1.2,
  bloomThreshold = 0.2,
  bloomRadius = 0.8,
}: {
  bloomIntensity?: number;
  bloomThreshold?: number;
  bloomRadius?: number;
}) {
  return (
    <EffectComposer>
      <Bloom
        intensity={bloomIntensity}
        luminanceThreshold={bloomThreshold}
        luminanceSmoothing={0.9}
        mipmapBlur
        radius={bloomRadius}
      />
      <Vignette offset={0.3} darkness={0.7} />
    </EffectComposer>
  );
}

/**
 * Background floating particles for atmosphere.
 * Uses a single Points object for efficiency.
 */
export function BackgroundParticles({
  count = 300,
  spread = 20,
  size = 0.02,
  color = "#6366f1",
}: {
  count?: number;
  spread?: number;
  size?: number;
  color?: string;
}) {
  const ref = useRef<ThreePoints>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * spread;
      arr[i * 3 + 1] = (Math.random() - 0.5) * spread;
      arr[i * 3 + 2] = (Math.random() - 0.5) * spread;
    }
    return arr;
  }, [count, spread]);

  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.rotation.y = clock.getElapsedTime() * 0.02;
    }
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        size={size}
        sizeAttenuation
        color={color}
        transparent
        opacity={0.4}
      />
    </points>
  );
}

/**
 * Standard scene lighting for 3D stages.
 */
export function SceneLighting() {
  return (
    <>
      <ambientLight intensity={0.3} />
      <pointLight position={[10, 10, 10]} intensity={0.6} color="#ffffff" />
      <pointLight position={[-8, 5, -8]} intensity={0.3} color="#6366f1" />
    </>
  );
}
