import * as THREE from 'three';
import { useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import { TEX } from './assets';

const spriteVertex = /* glsl */ `
  attribute float size; attribute vec3 color; attribute float rot;
  varying vec3 vColor; varying float vRot;
  uniform float scale;
  void main() {
    vColor = color; vRot = rot;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const spriteFragment = /* glsl */ `
  uniform sampler2D map; uniform float opacity;
  varying vec3 vColor; varying float vRot;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
    vec4 t = texture2D(map, p);
    float a = t.a * max(t.r, max(t.g, t.b));
    gl_FragColor = vec4(vColor * t.rgb, a * opacity);
  }
`;

/** Additive textured point sprites (Kenney particle textures) with per-point colour, size and rotation. */
export function SpritePoints({ positions, colors, sizes, rots, texture, opacity = 1, scale = 900, depthTest = true, renderOrder = 0 }: {
  positions: Float32Array; colors: Float32Array; sizes: Float32Array; rots?: Float32Array; texture: string; opacity?: number; scale?: number; depthTest?: boolean; renderOrder?: number;
}) {
  const map = useTexture(TEX.fx(texture));
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('rot', new THREE.BufferAttribute(rots ?? new Float32Array(sizes.length), 1));
    return g;
  }, [positions, colors, sizes, rots]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, opacity: { value: opacity }, scale: { value: scale } },
    vertexShader: spriteVertex, fragmentShader: spriteFragment, transparent: true, depthWrite: false, depthTest,
    blending: THREE.AdditiveBlending,
  }), [map, opacity, scale, depthTest]);
  return <points geometry={geo} material={mat} renderOrder={renderOrder} frustumCulled={false} />;
}

export function Skybox({ radius = 9000, brightness = 0.45 }: { radius?: number; brightness?: number }) {
  const tex = useTexture(TEX.sky);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (
    <mesh scale={[-1, 1, 1]} renderOrder={-10}>
      <sphereGeometry args={[radius, 64, 32]} />
      <meshBasicMaterial map={tex} side={THREE.BackSide} color={new THREE.Color(brightness, brightness, brightness)} depthWrite={false} fog={false} />
    </mesh>
  );
}
