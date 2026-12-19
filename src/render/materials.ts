// Shaders that composite the downloaded planet textures into distinct worlds.
// The surface detail always comes from real texture maps; the shader only
// recolours, masks and lights them (ocean worlds raise sea level, ecumenopolis
// worlds add the city-lights map across the surface, volcanic worlds use the
// stellar plasma map as a lava mask, and so on).
import * as THREE from 'three';

export const planetVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const planetFragment = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D map2;
  uniform sampler2D lights;
  uniform sampler2D warpMap;
  uniform vec3 tint;
  uniform vec3 sunPos;
  uniform float mode;
  uniform float lightsAmt;
  uniform float time;
  uniform vec2 uvOffset;
  uniform float hueShift;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  vec3 hue(vec3 c, float h) {
    const vec3 k = vec3(0.57735);
    float ca = cos(h);
    return c * ca + cross(k, c) * sin(h) + k * dot(k, c) * (1.0 - ca);
  }
  void main() {
    vec2 uv = vec2(fract(vUv.x + uvOffset.x), vUv.y);
    if (uvOffset.y > 0.5) uv.x = 1.0 - uv.x; // mirrored continents
    if (mode > 0.5 && mode < 4.5) {
      // domain-warp the base map so every temperate world has its own coastlines
      vec2 w1 = texture2D(warpMap, uv * vec2(1.0, 1.0) + uvOffset.x).rg - 0.5;
      vec2 w2 = texture2D(warpMap, uv * vec2(3.0, 2.0) - uvOffset.x).gb - 0.5;
      uv += w1 * 0.22 + w2 * 0.06;
      uv.y = clamp(uvOffset.y > 0.5 ? 1.0 - uv.y : uv.y, 0.002, 0.998);
    }
    vec3 c = texture2D(map, uv).rgb;
    float isOcean = smoothstep(0.02, 0.12, c.b - max(c.r, c.g * 0.9));
    vec3 col = c;
    if (mode > 0.5 && mode < 1.5) {              // temperate
      col = c;
    } else if (mode < 2.5 && mode > 1.5) {       // ocean world: drown most land
      float land = 1.0 - isOcean;
      float keep = step(0.82, fract(sin(dot(floor(uv * 18.0), vec2(12.9898, 78.233))) * 43758.5453));
      vec3 sea = mix(vec3(0.02, 0.14, 0.32), vec3(0.05, 0.35, 0.5), c.g);
      col = mix(c, sea, land * (1.0 - keep * 0.8));
    } else if (mode > 2.5 && mode < 3.5) {       // forest world: lush canopy over all land
      vec3 canopy = vec3(0.08, 0.28, 0.1) * (0.6 + c.g * 1.4);
      col = mix(canopy, c, isOcean);
    } else if (mode > 3.5 && mode < 4.5) {       // agricultural: cultivated patchwork
      vec3 pat = texture2D(map2, uv * 3.0).rgb;
      vec3 crops = mix(vec3(0.55, 0.5, 0.18), vec3(0.3, 0.45, 0.12), pat.r);
      col = mix(crops * (0.7 + c.g), c, isOcean);
    } else if (mode > 4.5 && mode < 5.5) {       // metropolis: continuous city
      float l1 = dot(texture2D(lights, uv * vec2(2.0, 1.0)).rgb, vec3(0.33));
      float l2 = dot(texture2D(lights, uv * vec2(5.0, 2.5) + 0.3).rgb, vec3(0.33));
      float urban = clamp(l1 * 2.2 + l2 * 1.6, 0.0, 1.0);
      vec3 concrete = mix(vec3(0.34, 0.33, 0.32), vec3(0.78, 0.74, 0.66), urban);
      col = mix(c * tint * 0.55, concrete, 0.55 + urban * 0.4);
    } else if (mode > 5.5 && mode < 6.5) {       // industrial: scarred, smoggy
      col = c * tint;
    } else if (mode > 6.5) {                     // volcanic: lava from plasma map
      col = c * tint;
    } else {
      col = hue(c * tint, hueShift);
    }
    vec3 N = normalize(vNormalW);
    vec3 L = normalize(sunPos - vPosW);
    float d = dot(N, L);
    float day = smoothstep(-0.15, 0.25, d);
    vec3 lit = col * (0.04 + 1.05 * max(d, 0.0));
    // specular glint on oceans
    vec3 V = normalize(cameraPosition - vPosW);
    float spec = pow(max(dot(reflect(-L, N), V), 0.0), 24.0) * isOcean * (mode < 3.5 && mode > 0.5 ? 0.6 : 0.0);
    lit += vec3(1.0, 0.95, 0.85) * spec * day;
    // night-side lights / lava
    float night = 1.0 - day;
    if (lightsAmt > 0.0) {
      vec3 l = texture2D(lights, uv * (mode > 4.5 && mode < 6.5 ? vec2(2.0, 1.0) : vec2(1.0))).rgb;
      if (mode > 4.5 && mode < 5.5) l += texture2D(lights, uv * vec2(5.0, 2.5) + 0.3).rgb * 0.8;
      vec3 lc = mode > 5.5 && mode < 6.5 ? vec3(1.0, 0.55, 0.25) : vec3(1.0, 0.8, 0.5);
      float day2 = mode > 4.5 && mode < 6.5 ? 0.25 : 0.0;
      lit += l * lc * lightsAmt * (night + day2) * (1.0 - isOcean * 0.9);
    }
    if (mode > 6.5) {
      float lava = texture2D(map2, uv * 2.0 + vec2(time * 0.002, 0.0)).r;
      lava = smoothstep(0.62, 0.9, lava);
      lit += vec3(1.0, 0.35, 0.08) * lava * (0.5 + night * 1.5);
    }
    gl_FragColor = vec4(lit, 1.0);
    #include <colorspace_fragment>
  }
`;

export const atmoVertex = /* glsl */ `
  varying vec3 vNormalW; varying vec3 vPosW;
  void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
export const atmoFragment = /* glsl */ `
  uniform vec3 color; uniform vec3 sunPos; uniform float strength;
  varying vec3 vNormalW; varying vec3 vPosW;
  void main() {
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 N = normalize(vNormalW);
    float rim = pow(1.0 - max(dot(V, N), 0.0), 2.6);
    float sun = smoothstep(-0.4, 0.6, dot(N, normalize(sunPos - vPosW)));
    gl_FragColor = vec4(color * rim * strength * (0.25 + sun), rim * strength * (0.2 + sun));
  }
`;

export const starFragment = /* glsl */ `
  uniform sampler2D map; uniform vec3 color; uniform float time;
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPosW;
  void main() {
    vec3 a = texture2D(map, vUv + vec2(time * 0.004, 0.0)).rgb;
    vec3 b = texture2D(map, vUv * 1.7 - vec2(time * 0.003, time * 0.001)).rgb;
    vec3 t = (a * 0.6 + b * 0.5);
    float lum = dot(t, vec3(0.3, 0.5, 0.2));
    vec3 V = normalize(cameraPosition - vPosW);
    float limb = pow(max(dot(V, normalize(vNormalW)), 0.0), 0.5);
    gl_FragColor = vec4(color * (0.8 + lum * 1.6) * (0.55 + 0.6 * limb), 1.0);
    #include <colorspace_fragment>
  }
`;

export const STAR_COLORS: Record<string, string> = {
  O: '#9db4ff', B: '#aabfff', A: '#cad7ff', F: '#f8f7ff', G: '#fff4d6', K: '#ffd2a1', M: '#ffad6b',
};
export const STAR_SIZE: Record<string, number> = { O: 1.6, B: 1.4, A: 1.2, F: 1.05, G: 1, K: 0.9, M: 0.75 };

export function hexToVec3(hex: string) {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
}
