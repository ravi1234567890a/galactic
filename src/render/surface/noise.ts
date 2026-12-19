// Seeded value noise + fractal sums used for terrain heights (JS side, so
// objects can be placed exactly on the ground the shader draws).
export function makeNoise(seed: number) {
  const perm = new Uint8Array(512);
  let s = seed >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const grad = (h: number) => (perm[h] / 255) * 2 - 1;
  const fade = (t: number) => t * t * (3 - 2 * t);
  function n2(x: number, y: number) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const a = grad(perm[X] + Y), b = grad(perm[X + 1] + Y), c = grad(perm[X] + Y + 1), d = grad(perm[X + 1] + Y + 1);
    const u = fade(xf), v = fade(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x: number, y: number, oct = 5) {
    let a = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { a += n2(x * f, y * f) * amp; f *= 2.03; amp *= 0.5; }
    return a;
  }
  function ridged(x: number, y: number, oct = 5) {
    let a = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { a += (1 - Math.abs(n2(x * f, y * f))) * amp; f *= 2.1; amp *= 0.5; }
    return a;
  }
  return { n2, fbm, ridged, rnd };
}
