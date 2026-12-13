"use client";
/* eslint-disable react-hooks/immutability, react-hooks/purity -- R3F mutates memoised three.js objects inside useFrame by design */

import { MeshReflectorMaterial } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FLOORS, tower } from "./towerStore";

const FIELD = new THREE.Color("#0bb0a9");
const FLOOR_H = 0.27;
const PLATE_H = 0.045;
const W = 1.9;
const D = 1.45;

function ease(cur: number, target: number, k: number, dt: number) {
  return cur + (target - cur) * (1 - Math.exp(-k * dt));
}

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    const c = document.createElement("canvas");
    c.width = 4; c.height = 256;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#3fd2c9"); grad.addColorStop(0.45, "#0bb0a9"); grad.addColorStop(1, "#078f8a");
    g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
    const bg = new THREE.CanvasTexture(c);
    bg.colorSpace = THREE.SRGBColorSpace;
    scene.background = bg;
    scene.fog = new THREE.Fog(FIELD, 18, 34);
    return () => { env.dispose(); pmrem.dispose(); bg.dispose(); };
  }, [gl, scene]);
  return null;
}

/** The tower: floor plates (ink), glass floors (loan), gold floors (down payment) and coral shells (can't carry). */
function Tower() {
  const glass = useRef<THREE.InstancedMesh>(null);
  const gold = useRef<THREE.InstancedMesh>(null);
  const coral = useRef<THREE.InstancedMesh>(null);
  const plates = useRef<THREE.InstancedMesh>(null);
  const ltvRing = useRef<THREE.Mesh>(null);
  const dbrPlane = useRef<THREE.Mesh>(null);
  const group = useRef<THREE.Group>(null);

  const bodyGeo = useMemo(() => new RoundedBoxGeometry(W, FLOOR_H - PLATE_H, D, 3, 0.06), []);
  const shellGeo = useMemo(() => new THREE.BoxGeometry(W, FLOOR_H - PLATE_H, D), []);
  const plateGeo = useMemo(() => new RoundedBoxGeometry(W + 0.16, PLATE_H, D + 0.16, 2, 0.02), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lifts = useMemo(() => new Float32Array(FLOORS), []);

  useFrame((state, dt) => {
    const L = tower.live;
    const t = state.clock.elapsedTime;
    const goldTop = L.minDown * FLOORS;
    const full = L.minDown + L.carried > 0.985;
    const glassTop = full ? FLOORS + 1 : (L.minDown + L.carried) * FLOORS;
    const builtFloors = L.built * FLOORS;
    const s = L.scale * (1 - L.fold * 0.55);
    group.current!.scale.set(1 - L.fold * 0.2, s, 1 - L.fold * 0.2);
    group.current!.rotation.y = t * 0.12 + L.camAngle * 0.2;

    for (let i = 0; i < FLOORS; i++) {
      const centre = i + 0.5;
      const exists = Math.min(1, Math.max(0, builtFloors - i));
      const kind = centre < goldTop ? 0 : centre < glassTop ? 1 : 2;
      lifts[i] = ease(lifts[i], kind === 2 ? 1 : 0, 3, dt);
      const lift = lifts[i] * (0.35 + 0.08 * Math.sin(t * 1.4 + i)) * L.rules;
      const y = i * FLOOR_H + FLOOR_H / 2 + lift * (i - glassTop + 1) * 0.4 + (1 - exists) * 1.2;
      const sc = exists < 0.001 ? 0.0001 : 0.6 + 0.4 * exists;

      dummy.position.set(0, y, 0);
      dummy.rotation.set(0, lift * 0.25, 0);
      for (const [mesh, k] of [[gold, 0], [glass, 1], [coral, 2]] as const) {
        const show = kind === k ? sc : 0.0001;
        dummy.scale.set(show, show, show);
        dummy.updateMatrix();
        mesh.current!.setMatrixAt(i, dummy.matrix);
      }
      dummy.position.set(0, y - FLOOR_H / 2 + PLATE_H / 2, 0);
      dummy.scale.setScalar(kind === 2 ? 0.0001 : sc);
      dummy.updateMatrix();
      plates.current!.setMatrixAt(i, dummy.matrix);
    }
    for (const m of [gold, glass, coral, plates]) m.current!.instanceMatrix.needsUpdate = true;

    const ringY = goldTop * FLOOR_H;
    ltvRing.current!.position.y = ringY;
    ltvRing.current!.scale.setScalar(0.001 + L.rules * (1 + 0.03 * Math.sin(t * 2)));
    const dbrY = glassTop * FLOOR_H;
    dbrPlane.current!.position.y = dbrY;
    (dbrPlane.current!.material as THREE.MeshBasicMaterial).opacity = full ? 0 : L.rules * 0.55;
  });

  return (
    <group ref={group} position={[0, 0.02, 0]}>
      <instancedMesh ref={plates} args={[plateGeo, undefined, FLOORS]} castShadow>
        <meshStandardMaterial color="#05262a" metalness={0.6} roughness={0.35} envMapIntensity={0.8} />
      </instancedMesh>
      <instancedMesh ref={gold} args={[bodyGeo, undefined, FLOORS]}>
        <meshPhysicalMaterial color="#ffc23d" metalness={1} roughness={0.22} clearcoat={1} clearcoatRoughness={0.1} envMapIntensity={1.4} emissive="#4a2c00" emissiveIntensity={0.25} />
      </instancedMesh>
      <instancedMesh ref={glass} args={[bodyGeo, undefined, FLOORS]}>
        <meshPhysicalMaterial color="#f2fffd" metalness={0} roughness={0.06} transmission={1} thickness={0.5} ior={1.5} clearcoat={1} clearcoatRoughness={0.05} attenuationColor="#7fe9df" attenuationDistance={1.6} envMapIntensity={1.6} specularIntensity={1} emissive="#9ff7ee" emissiveIntensity={0.08} />
      </instancedMesh>
      <instancedMesh ref={coral} args={[shellGeo, undefined, FLOORS]}>
        <meshStandardMaterial color="#ff4f45" emissive="#ff3a30" emissiveIntensity={1.6} wireframe transparent opacity={0.85} toneMapped={false} />
      </instancedMesh>
      <mesh position-y={(FLOORS * FLOOR_H) / 2}>
        <cylinderGeometry args={[0.14, 0.14, FLOORS * FLOOR_H, 16, 1, true]} />
        <meshStandardMaterial color="#032327" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh ref={ltvRing} rotation-x={Math.PI / 2}>
        <torusGeometry args={[1.62, 0.022, 12, 96]} />
        <meshStandardMaterial color="#ffd770" emissive="#ffb000" emissiveIntensity={3.2} toneMapped={false} />
      </mesh>
      <mesh ref={dbrPlane} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.3, 2.1, 64]} />
        <meshBasicMaterial color="#ff5a50" transparent opacity={0.5} side={THREE.DoubleSide} toneMapped={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

const VOICE_COUNT = 5200;

/** The buyer's voice: GPU particles that spiral up around the tower and settle into the floor being built. */
function Voice() {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const seed = new Float32Array(VOICE_COUNT * 4);
    for (let i = 0; i < VOICE_COUNT; i++) {
      seed[i * 4] = Math.random() * Math.PI * 2;
      seed[i * 4 + 1] = 1.7 + Math.random() * 1.8;
      seed[i * 4 + 2] = 0.08 + Math.random() * 0.22;
      seed[i * 4 + 3] = Math.random();
    }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(VOICE_COUNT * 3), 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    return g;
  }, []);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uVoice: { value: 0 }, uTop: { value: 4 }, uPixel: { value: 1 } }), []);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uVoice.value = tower.live.voice;
    uniforms.uTop.value = Math.max(0.6, tower.live.built * FLOORS * FLOOR_H * tower.live.scale);
    uniforms.uPixel.value = state.gl.getPixelRatio();
  });

  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          attribute vec4 seed;
          uniform float uTime, uVoice, uTop, uPixel;
          varying float vA;
          varying float vGold;
          void main() {
            float life = fract(seed.w + uTime * seed.z);
            float ang = seed.x + life * 9.0 + uTime * 0.25;
            float r = mix(seed.y + 1.2, 1.25, smoothstep(0.0, 0.9, life));
            float y = life * (uTop + 0.6) - 0.1;
            vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
            p.xz += 0.06 * vec2(sin(uTime * 3.0 + seed.x * 9.0), cos(uTime * 2.6 + seed.y * 7.0));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float on = step(seed.w, 0.15 + 0.85 * uVoice);
            vA = on * smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.82, 1.0, life)) * (0.25 + 0.75 * uVoice);
            vGold = step(0.86, fract(seed.w * 13.7));
            gl_PointSize = (1.4 + 2.6 * fract(seed.w * 7.3)) * uPixel * (14.0 / -mv.z);
          }`}
        fragmentShader={/* glsl */ `
          varying float vA;
          varying float vGold;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = length(c);
            if (d > 0.5) discard;
            float a = smoothstep(0.5, 0.0, d) * vA;
            vec3 col = mix(vec3(0.92, 1.0, 0.98), vec3(1.0, 0.78, 0.25), vGold);
            gl_FragColor = vec4(col * 1.4, a);
          }`}
      />
    </points>
  );
}

function Ground() {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
      <circleGeometry args={[18, 64]} />
      <MeshReflectorMaterial
        blur={[400, 120]}
        resolution={512}
        mixBlur={1}
        mixStrength={2.2}
        roughness={0.85}
        depthScale={0.8}
        minDepthThreshold={0.4}
        maxDepthThreshold={1.3}
        color="#0a9690"
        metalness={0.4}
        mirror={0.55}
      />
    </mesh>
  );
}

function Rig({ portrait }: { portrait: boolean }) {
  const { camera, size } = useThree();
  useFrame((state, dt) => {
    const T = tower.target, L = tower.live;
    for (const k of Object.keys(T) as Array<keyof typeof T>) L[k] = ease(L[k], T[k], k === "built" ? 2.2 : 2.8, dt);
    tower.pulse = Math.max(0, tower.pulse - dt);
    const t = state.clock.elapsedTime;
    const dist = L.camDist * (portrait ? 1.55 : 1);
    const a = 0.6 + Math.sin(t * 0.07) * 0.25 + L.camAngle;
    camera.position.set(Math.sin(a) * dist, L.camHeight + Math.sin(t * 0.2) * 0.15, Math.cos(a) * dist);
    camera.lookAt(0, (FLOORS * FLOOR_H * L.scale) * (portrait ? 0.3 : 0.42) * (1 - L.fold * 0.4), 0);
    const cam = camera as THREE.PerspectiveCamera;
    if (portrait) cam.clearViewOffset();
    else cam.setViewOffset(size.width, size.height, 0, 0, size.width, size.height);
  });
  return null;
}

export default function TowerScene({ onReady }: { onReady?: () => void }) {
  const portrait = typeof window !== "undefined" && innerHeight > innerWidth;
  return (
    <Canvas
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 32, near: 0.1, far: 60, position: [6, 3, 9] }}
      onCreated={() => requestAnimationFrame(() => onReady?.())}
      aria-label="A glass tower of floors: gold floors are the down payment, glass floors the loan the income can carry, coral outlines the floors it cannot carry"
      role="img"
    >
      <Environment />
      <ambientLight intensity={0.35} />
      <directionalLight position={[5, 9, 4]} intensity={1.6} color="#fff6e0" />
      <directionalLight position={[-6, 3, -5]} intensity={0.9} color="#7af5ea" />
      <Tower />
      <Voice />
      <Ground />
      <Rig portrait={portrait} />
      <EffectComposer multisampling={0}>
        <Bloom intensity={0.7} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />
        <Vignette eskil={false} offset={0.25} darkness={0.35} />
      </EffectComposer>
    </Canvas>
  );
}
