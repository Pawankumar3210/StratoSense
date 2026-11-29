import { OrbitControls, Stars, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { ComponentRef } from "react";
import * as THREE from "three";

/**
 * NASA Blue Marble / Black Marble imagery (public domain), distributed through the
 * three.js examples. Clouds, roughness and normal maps are aligned to the day map.
 */
const DAY_MAP = "/textures/earth-day-4k.jpg";
const NIGHT_MAP = "/textures/earth-night-4k.jpg";
const CLOUD_MAP = "/textures/earth-clouds-2k.jpg";
const ROUGHNESS_MAP = "/textures/earth-roughness-2k.jpg";
const NORMAL_MAP = "/textures/earth-normal-2k.jpg";
const SUN_POSITION: [number, number, number] = [4, 2.4, 3];
const SUN_DIRECTION = new THREE.Vector3(...SUN_POSITION).normalize();
const EARTH_TILT = THREE.MathUtils.degToRad(-23.4);
const EARTH_START_ROTATION = -1.75;

const ATMOSPHERE_VERT = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const ATMOSPHERE_FRAG = `
  uniform vec3 uSunDirection;
  uniform float uPower;
  uniform float uIntensity;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float rim = pow(1.0 - abs(dot(viewDir, normalize(vWorldNormal))), uPower);
    float sun = smoothstep(-0.45, 0.55, dot(normalize(vWorldNormal), normalize(uSunDirection)));
    vec3 nightColor = vec3(0.03, 0.08, 0.22);
    vec3 dayColor = vec3(0.30, 0.64, 1.0);
    vec3 color = mix(nightColor, dayColor, sun);
    gl_FragColor = vec4(color, rim * (0.18 + 0.82 * sun) * uIntensity);
  }
`;

function makeGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const center = size / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, "rgba(80, 165, 255, 0.65)");
  gradient.addColorStop(0.55, "rgba(52, 138, 255, 0.35)");
  gradient.addColorStop(0.7, "rgba(24, 82, 200, 0.12)");
  gradient.addColorStop(0.85, "rgba(8, 30, 80, 0.02)");
  gradient.addColorStop(1, "rgba(8, 26, 72, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function Atmosphere() {
  const glow = useMemo(makeGlowTexture, []);
  const innerUniforms = useMemo(
    () => ({
      uSunDirection: { value: SUN_DIRECTION },
      uPower: { value: 3.4 },
      uIntensity: { value: 0.5 },
    }),
    [],
  );
  useEffect(() => () => glow.dispose(), [glow]);
  return (
    <>
      <sprite position={[0, 0, -0.02]} scale={[3.2, 3.2, 1]} renderOrder={-1}>
        <spriteMaterial
          map={glow}
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
      <mesh scale={1.012} renderOrder={4}>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial
          vertexShader={ATMOSPHERE_VERT}
          fragmentShader={ATMOSPHERE_FRAG}
          uniforms={innerUniforms}
          side={THREE.FrontSide}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

function Earth({ paused }: { paused: boolean }) {
  const earth = useRef<THREE.Mesh>(null);
  const clouds = useRef<THREE.Mesh>(null);
  const [day, night, cloudMap, roughnessMap, normalMap] = useTexture([
    DAY_MAP,
    NIGHT_MAP,
    CLOUD_MAP,
    ROUGHNESS_MAP,
    NORMAL_MAP,
  ]) as THREE.Texture[];
  const gl = useThree((state) => state.gl);

  const material = useMemo(() => {
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    for (const texture of [day, night, cloudMap, roughnessMap, normalMap]) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = anisotropy;
    }
    day.colorSpace = THREE.SRGBColorSpace;
    night.colorSpace = THREE.SRGBColorSpace;
    cloudMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.colorSpace = THREE.NoColorSpace;
    normalMap.colorSpace = THREE.NoColorSpace;

    const earthMaterial = new THREE.MeshStandardMaterial({
      map: day,
      normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap,
      roughness: 1,
      metalness: 0,
    });
    earthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uNightMap = { value: night };
      shader.uniforms.uSunDirection = { value: SUN_DIRECTION };
      shader.uniforms.uNightIntensity = { value: 1.3 };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D uNightMap;
          uniform vec3 uSunDirection;
          uniform float uNightIntensity;
          varying vec3 vEarthWorldNormal;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float earthSunDot = dot(normalize(vEarthWorldNormal), normalize(uSunDirection));
          float nightMask = 1.0 - smoothstep(-0.18, 0.18, earthSunDot);
          vec3 nightLights = texture2D(uNightMap, vMapUv).rgb;
          totalEmissiveRadiance += nightLights * nightMask * uNightIntensity;`,
        );
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vEarthWorldNormal;`,
        )
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
          vEarthWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
    };
    earthMaterial.customProgramCacheKey = () => "earth-night-lights-v1";
    return earthMaterial;
  }, [day, night, cloudMap, roughnessMap, normalMap, gl]);

  useEffect(() => () => material.dispose(), [material]);

  useFrame((_, dt) => {
    if (paused) return;
    if (earth.current) earth.current.rotation.y += dt * 0.042;
    if (clouds.current) clouds.current.rotation.y += dt * 0.055;
  });

  return (
    <group rotation={[0, 0, EARTH_TILT]}>
      <mesh ref={earth} material={material} rotation={[0, EARTH_START_ROTATION, 0]} renderOrder={1}>
        <sphereGeometry args={[1, 128, 128]} />
      </mesh>
      <mesh ref={clouds} scale={1.008} rotation={[0, EARTH_START_ROTATION, 0]} renderOrder={2}>
        <sphereGeometry args={[1, 128, 128]} />
        <meshStandardMaterial
          color="#ffffff"
          alphaMap={cloudMap}
          transparent
          opacity={0.84}
          roughness={1}
          metalness={0}
          depthWrite={false}
        />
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
    const pts = Array.from({ length: 161 }, (_, i) => {
      const a = (i / 160) * Math.PI * 2;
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
        <lineBasicMaterial color="#68afff" transparent opacity={0.5} />
      </line>
      <group ref={body}>
        <mesh>
          <boxGeometry args={[0.05, 0.05, 0.05]} />
          <meshStandardMaterial color="#f4b85b" emissive="#f4b85b" emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[0.075, 0, 0]}>
          <boxGeometry args={[0.085, 0.003, 0.045]} />
          <meshStandardMaterial color="#57d8f2" />
        </mesh>
        <mesh position={[-0.075, 0, 0]}>
          <boxGeometry args={[0.085, 0.003, 0.045]} />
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
      camera={{ position: [0, 0.3, 3.5], fov: 42 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.08;
        onReady?.();
      }}
      aria-label="Interactive 3D illustration of the Earth with an orbiting satellite"
    >
      <color attach="background" args={["#030a13"]} />
      <ambientLight intensity={0.045} />
      <directionalLight position={SUN_POSITION} intensity={3.15} color="#fff6e8" />
      <Stars radius={70} depth={45} count={3200} factor={2.6} fade speed={paused ? 0 : 0.32} />
      <Earth paused={paused} />
      <Satellite paused={paused} />
      <OrbitControls ref={controls} enablePan={false} minDistance={1.9} maxDistance={7} rotateSpeed={0.6} makeDefault />
    </Canvas>
  );
}
