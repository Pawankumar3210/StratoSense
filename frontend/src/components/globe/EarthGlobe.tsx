import { OrbitControls, Stars, useTexture } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { ComponentRef } from "react";
import * as THREE from "three";

const TEXTURE = "/textures/earth-blue-marble-2k.jpg";

/** Decorative cloud layer: seeded value noise, unrelated to any model output. */
function makeCloudTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  let seed = 1337;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const grids = [8, 16, 32, 64].map((n) => Array.from({ length: (n + 1) * (n + 1) }, rand));
  const sample = (g: number[], n: number, u: number, v: number) => {
    const x = u * n;
    const y = v * n;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const s = (a: number) => a * a * (3 - 2 * a);
    const at = (i: number, j: number) => g[(j % (n + 1)) * (n + 1) + (i % n)];
    const top = at(x0, y0) * (1 - s(fx)) + at(x0 + 1, y0) * s(fx);
    const bot = at(x0, y0 + 1) * (1 - s(fx)) + at(x0 + 1, y0 + 1) * s(fx);
    return top * (1 - s(fy)) + bot * s(fy);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let value = 0;
      [8, 16, 32, 64].forEach((n, i) => {
        value += sample(grids[i], n, x / w, y / h) / 2 ** (i + 1);
      });
      const a = Math.max(0, (value - 0.52) * 3.2);
      const o = (y * w + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.min(255, a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

const ATMOSPHERE_VERT = `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const ATMOSPHERE_FRAG = `
  varying vec3 vNormal;
  void main() {
    float rim = pow(max(0.0, 0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0))), 3.2);
    gl_FragColor = vec4(0.34, 0.68, 1.0, 1.0) * rim * 0.85;
  }
`;

/** Soft fresnel rim light: brightest at the limb, fading smoothly outward (no hard edges). */
function Atmosphere() {
  return (
    <mesh scale={1.22}>
      <sphereGeometry args={[1, 64, 64]} />
      <shaderMaterial
        vertexShader={ATMOSPHERE_VERT}
        fragmentShader={ATMOSPHERE_FRAG}
        side={THREE.BackSide}
        blending={THREE.AdditiveBlending}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

function Earth({ paused }: { paused: boolean }) {
  const earth = useRef<THREE.Mesh>(null);
  const clouds = useRef<THREE.Mesh>(null);
  const map = useTexture(TEXTURE);
  const cloudTex = useMemo(makeCloudTexture, []);
  map.colorSpace = THREE.SRGBColorSpace;
  useFrame((_, dt) => {
    if (paused) return;
    if (earth.current) earth.current.rotation.y += dt * 0.05;
    if (clouds.current) clouds.current.rotation.y += dt * 0.065;
  });
  return (
    <group>
      <mesh ref={earth}>
        <sphereGeometry args={[1, 96, 96]} />
        <meshStandardMaterial map={map} roughness={0.9} metalness={0} />
      </mesh>
      <mesh ref={clouds}>
        <sphereGeometry args={[1.012, 64, 64]} />
        <meshStandardMaterial map={cloudTex} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <Atmosphere />
    </group>
  );
}

/** Illustrative satellite on an inclined orbit. Not live telemetry. */
function Satellite({ paused }: { paused: boolean }) {
  const body = useRef<THREE.Group>(null);
  const t = useRef(0);
  const ring = useMemo(() => {
    const pts = Array.from({ length: 129 }, (_, i) => {
      const a = (i / 128) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 1.45, 0, Math.sin(a) * 1.45);
    });
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);
  useFrame((_, dt) => {
    if (!paused) t.current += dt * 0.35;
    if (body.current) body.current.position.set(Math.cos(t.current) * 1.45, 0, Math.sin(t.current) * 1.45);
  });
  return (
    <group rotation={[0.35, 0, 0.5]}>
      <line>
        <primitive object={ring} attach="geometry" />
        <lineBasicMaterial color="#68afff" transparent opacity={0.55} />
      </line>
      <group ref={body}>
        <mesh>
          <boxGeometry args={[0.05, 0.05, 0.05]} />
          <meshStandardMaterial color="#f4b85b" emissive="#f4b85b" emissiveIntensity={0.5} />
        </mesh>
        <mesh position={[0.07, 0, 0]}>
          <boxGeometry args={[0.08, 0.003, 0.04]} />
          <meshStandardMaterial color="#57d8f2" />
        </mesh>
        <mesh position={[-0.07, 0, 0]}>
          <boxGeometry args={[0.08, 0.003, 0.04]} />
          <meshStandardMaterial color="#57d8f2" />
        </mesh>
      </group>
    </group>
  );
}

export interface GlobeHandle {
  reset: () => void;
}

export default function EarthGlobe({ paused, onReady, resetSignal }: { paused: boolean; onReady?: () => void; resetSignal: number }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  useEffect(() => {
    if (resetSignal > 0) controls.current?.reset();
  }, [resetSignal]);
  return (
    <Canvas
      camera={{ position: [0, 0.4, 3.4], fov: 42 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={() => onReady?.()}
      aria-label="Interactive 3D illustration of the Earth with an orbiting satellite"
    >
      <color attach="background" args={["#071321"]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[4, 2, 3]} intensity={2.2} />
      <Stars radius={60} depth={40} count={2200} factor={3} fade speed={paused ? 0 : 0.4} />
      <Earth paused={paused} />
      <Satellite paused={paused} />
      <OrbitControls ref={controls} enablePan={false} minDistance={1.9} maxDistance={7} rotateSpeed={0.6} makeDefault />
    </Canvas>
  );
}
