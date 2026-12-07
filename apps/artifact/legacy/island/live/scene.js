/* ===== Scene: island, props, creatures. Exposes window.SC ===== */
(function () {
'use strict';
const LOC = IslandSim.LOC; const ISL = IslandSim.ISL;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); // fill-rate: 1.5 looks the same on laptops and costs ~40% less
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('scene').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8ecbf0, 60, 160);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 400);
camera.position.set(17 * Math.max(1, ISL.span), 15 * Math.max(1, ISL.span), 23 * Math.max(1, ISL.span));
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 2);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 5; controls.maxDistance = 90;
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0xe8d6a8, 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d6, 1.0);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 120 });
scene.add(sun); scene.add(sun.target);
const moon = new THREE.DirectionalLight(0x8fa6ff, 0.0); moon.position.set(-30, 40, -20); scene.add(moon);

const M = (color, opts) => new THREE.MeshPhongMaterial(Object.assign({ color, flatShading: true, shininess: 6 }, opts || {}));
const mesh = (geo, mat, cast = true, recv = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; return m; };
// Merge the static meshes under `root` that share a look (colour, side) into one mesh each: far fewer draw calls.
// `skip(m)` keeps a mesh separate (things that move or hide on their own).
function bakeMerge(root, skip) {
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); const buckets = new Map(); const done = [];
  root.traverse((m) => { if (!m.isMesh || (skip && skip(m)) || !m.material || Array.isArray(m.material) || m.material.map || m.material.transparent) return;
    const mt = m.material; const key = mt.type + '|' + mt.color.getHex() + '|' + mt.side + '|' + mt.flatShading + '|' + mt.shininess + '|' + m.castShadow;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (!buckets.has(key)) buckets.set(key, { mat: mt, geos: [], cast: m.castShadow, recv: m.receiveShadow }); buckets.get(key).geos.push(g); done.push(m); });
  buckets.forEach((b) => { if (b.geos.length < 2) { b.geos.forEach((g) => g.dispose()); b.keep = true; } });
  done.forEach((m) => { const mt = m.material; const key = mt.type + '|' + mt.color.getHex() + '|' + mt.side + '|' + mt.flatShading + '|' + mt.shininess + '|' + m.castShadow; if (buckets.get(key).keep) return; m.parent.remove(m); m.geometry.dispose(); });
  buckets.forEach((b) => { if (b.keep) return; let n = 0; b.geos.forEach((g) => { n += g.attributes.position.count; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
    b.geos.forEach((g) => { pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.computeBoundingSphere();
    const mm = new THREE.Mesh(geo, b.mat); mm.castShadow = b.cast; mm.receiveShadow = b.recv; mm.userData.merged = true; root.add(mm); });
  return root;
}

// terrain of this (random) island: irregular coastline, hill where the layout put it
function groundH(x, z) {
  const R = ISL.radius(x, z); const r = Math.hypot(x, z) / R * 12.6;
  let h = r < 12.6 ? 0.55 * (1 - Math.pow(r / 12.6, 2)) + 0.06 : 0.06 - (r - 12.6) * 0.35 * Math.min(1.5, R / 12.6);
  const hd = Math.hypot(x - LOC.hill[0], z - LOC.hill[1]);
  h += ISL.hillH * Math.exp(-(hd * hd) / (11 * ISL.k * ISL.k));
  if (ISL.S > 1 && r < 12.6) h += biomeH(x, z, r / 12.6);
  return h;
}
// smooth value noise (deterministic per island) for gentle relief and colour patches
const nHash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + ISL.seed * 0.013) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j; const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return (nHash(i, j) * (1 - u) + nHash(i + 1, j) * u) * (1 - v) + (nHash(i, j + 1) * (1 - u) + nHash(i + 1, j + 1) * u) * v; }
const segDist = (x, z, A, B) => { const dx = B[0] - A[0], dz = B[1] - A[1]; const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (z - A[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - A[0] - dx * t, z - A[1] - dz * t); };
const near2 = (x, z, L) => (L ? Math.hypot(x - L[0], z - L[1]) : 1e9);
// relief of the inland biomes on big islands (rf = distance from centre / coast, 0..1)
function biomeH(x, z, rf) {
  let d = 0; const inland = Math.max(0, 1 - Math.pow(rf / 0.82, 4));
  d += inland * (0.35 + 0.5 * vnoise(x / 9, z / 9));                                   // rolling inland ground
  const cl = near2(x, z, LOC.cliff); if (cl < 9) d += 2.6 * Math.pow(1 - cl / 9, 1.4);   // cliff shoulder over the sea
  const pr = near2(x, z, LOC.promontory); if (pr < 6) d += 1.2 * (1 - pr / 6);
  const ma = near2(x, z, LOC.marsh); if (ma < 8) d -= (0.55 + d * 0.8) * Math.pow(1 - ma / 8, 0.7); // marsh: low, waterlogged
  const lg = near2(x, z, LOC.lagoon); if (lg < 7) d -= 1.3 * Math.pow(1 - lg / 7, 0.8);  // lagoon basin open to the sea
  if (LOC.streamMouth) { const sd = segDist(x, z, LOC.spring, LOC.streamMouth); if (sd < 1.6) d -= 0.45 * (1 - sd / 1.6); }
  return d;
}
{
  const GS = Math.ceil(40 * ISL.span * 1.35); const SEG = ISL.S > 1 ? 230 : 140; const g = new THREE.PlaneGeometry(GS, GS, SEG, SEG); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; const cols = [];
  const sand = new THREE.Color(0xeed9a0), wet = new THREE.Color(0xc9b47c), grass = new THREE.Color(0x7cae5a), dark = new THREE.Color(0x5e8f45);
  const grass2 = new THREE.Color(0x6f9e4c), dry = new THREE.Color(0xa7a05e), dirt = new THREE.Color(0x9a7b52), forestF = new THREE.Color(0x3f6b34), marshC = new THREE.Color(0x56603a), rockC = new THREE.Color(0x8d877c), clearC = new THREE.Color(0x93c069), streamC = new THREE.Color(0x4f8fb0);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); const y = groundH(x, z); p.setY(i, y);
    const r = Math.hypot(x, z); let c = sand.clone();
    if (y < 0.15) c = wet.clone();
    if (ISL.S > 1) { // painted ground: grass patches inland, sand on the coast, biome colours
      const rf = r / ISL.radius(x, z); const n1 = vnoise(x / 4, z / 4), n2 = vnoise(x / 13 + 40, z / 13);
      const inl = Math.max(0, Math.min(1, (0.8 - rf) / 0.12 + (n2 - 0.5) * 0.8));
      if (y > 0.15) { const gc = grass.clone().lerp(grass2, n1).lerp(dry, Math.max(0, n2 - 0.62) * 1.6); c.lerp(gc, inl); if (n1 > 0.78 && inl > 0.5) c.lerp(dirt, 0.35); }
      const fo = near2(x, z, LOC.forest); if (fo < 15) c.lerp(forestF, Math.min(1, (1 - fo / 15) * 1.6) * 0.85);
      const cl = near2(x, z, LOC.clearing); if (cl < 7) c.lerp(clearC, (1 - cl / 7) * 0.8);
      const ma = near2(x, z, LOC.marsh); if (ma < 8.5) c.lerp(marshC, Math.min(1, (1 - ma / 8.5) * 1.5));
      const ck = near2(x, z, LOC.cliff); if (ck < 8 && y > 1) c.lerp(rockC, Math.min(1, (1 - ck / 8) * 1.4));
      if (LOC.streamMouth && segDist(x, z, LOC.spring, LOC.streamMouth) < 0.9) c.lerp(streamC, 0.75);
    }
    const hd = Math.hypot(x - LOC.hill[0], z - LOC.hill[1]);
    if (hd < 5.5 * ISL.k && y > 0.9) c.lerp(grass, Math.min(1, (y - 0.9) / 0.6));
    if (Math.hypot(x - LOC.shelter[0] + 1, z - LOC.shelter[1] + 1.8) < 4.5 * ISL.k) c.lerp(grass, ISL.S > 1 ? 0.15 : 0.35);
    if (y > 2.1) c.lerp(dark, 0.4);
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
  scene.add(mesh(g, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 4 }), false, true));
}
const SEA_S = Math.max(260, Math.ceil(40 * ISL.span * 1.35 * 1.9)); const seaGeo = new THREE.PlaneGeometry(SEA_S, SEA_S, 110, 110); seaGeo.rotateX(-Math.PI / 2);
const seaBase = Float32Array.from(seaGeo.attributes.position.array);
const seaMat = new THREE.MeshPhongMaterial({ color: 0x2b8cbe, flatShading: true, shininess: 80 });
// waves computed on the GPU (was ~8k vertices updated in JS every frame); calmer inside the reef
{ const damp = new Float32Array(seaGeo.attributes.position.count); for (let i = 0; i < damp.length; i++) { const x = seaBase[i * 3], z = seaBase[i * 3 + 2]; damp[i] = Math.hypot(x, z) < ISL.radius(x, z) + 1.4 ? 0.35 : 1; } seaGeo.setAttribute('aDamp', new THREE.BufferAttribute(damp, 1)); }
const seaU = { uTime: { value: 0 }, uWaves: { value: 0.3 }, uWind: { value: 0.2 }, uTide: { value: 0 } };
seaMat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, seaU);
  sh.vertexShader = 'uniform float uTime, uWaves, uWind, uTide;\nattribute float aDamp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    transformed.y = uTide + aDamp * uWaves * (sin(position.x * 0.35 + uTime * (1.1 + uWind)) + cos(position.z * 0.28 + uTime * 0.9) * 0.8 + sin((position.x + position.z) * 0.9 + uTime * 2.2) * 0.35 * uWind);`); };
const seaMesh = mesh(seaGeo, seaMat, false, true); seaMesh.frustumCulled = false; scene.add(seaMesh);
/** Shore sparkles for the glowing-sea card: points along the breaking line, additive so they read as light at night. Hidden by default. */
const glowSparks = (() => { const N = 900, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const p = ISL.shoreAt(Math.random() * Math.PI * 2, 0.2 + Math.random() * Math.random() * 4); pos[i * 3] = p[0]; pos[i * 3 + 1] = 0.12 + Math.random() * 0.15; pos[i * 3 + 2] = p[1]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5ee8ff, size: 0.28, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pts.visible = false; pts.frustumCulled = false; scene.add(pts); return pts; })();
function updateSea(time, waves, wind, tide) { seaU.uTime.value = time; seaU.uWaves.value = waves; seaU.uWind.value = wind; seaU.uTide.value = tide || 0; }
const at = (loc, dx = 0, dz = 0) => new THREE.Vector3(loc[0] + dx, groundH(loc[0] + dx, loc[1] + dz), loc[1] + dz);

/* palms */
const palms = [];
function makePalm(base, lean) {
  const g = new THREE.Group(); g.position.copy(base);
  const trunkMat = M(0x8b6a43); let y = 0, x = 0; const segs = 7;
  for (let i = 0; i < segs; i++) {
    const s = mesh(new THREE.CylinderGeometry(0.17 - i * 0.012, 0.2 - i * 0.012, 0.62, 7), trunkMat);
    x = Math.pow(i / segs, 2) * lean; s.position.set(x, y + 0.31, 0); s.rotation.z = -lean * 0.12 * (i / segs); g.add(s); y += 0.58;
  }
  const crown = new THREE.Group(); crown.position.set(x + lean * 0.15, y, 0); g.add(crown);
  const leafMat = M(0x3f9b4a, { side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const lp = new THREE.Group(); lp.rotation.y = (i / 7) * Math.PI * 2;
    const leaf = mesh(new THREE.ConeGeometry(0.32, 2.4, 4), leafMat); leaf.scale.z = 0.25; leaf.rotation.z = -Math.PI / 2; leaf.position.x = 1.1;
    const tilt = new THREE.Group(); tilt.rotation.z = -0.45; tilt.add(leaf); lp.add(tilt); crown.add(lp);
  }
  const nuts = [];
  for (let i = 0; i < 6; i++) { const n = mesh(new THREE.SphereGeometry(0.13, 6, 5), M(0x6b4a2b)); n.position.set(Math.cos(i * 1.1) * 0.22, -0.15, Math.sin(i * 1.1) * 0.22); crown.add(n); nuts.push(n); }
  scene.add(g); bakeMerge(g, (m) => nuts.includes(m)); const palm = { g, crown, nuts }; palms.push(palm); return palm;
}
const palmA = makePalm(at(LOC.palmA, 0.8, -0.4), 0.6);
const palmB = makePalm(at(LOC.palmB, -0.7, -0.5), -0.4);
const palmC = makePalm(at(LOC.palmC, 0.6, 0.6), 0.8);
/* this island's extra resources */
const extraPalms = [];
{
  const rr = IslandSim.rngFrom(ISL.seed * 13 + 5); const res = ISL.res;
  for (let i = 0; i < res.extraPalms; i++) { const ang = rr() * Math.PI * 2; const p = ISL.shoreAt(ang, -2.5 - rr() * 3); const n = palms.length; const pm = makePalm(at(p), (rr() - 0.5) * 1.6); palms.splice(n, 1); extraPalms.push(pm); }
  const green = (c) => M(c || 0x4f9a3f, { side: THREE.DoubleSide });
  if (res.banana) for (let i = 0; i < 3; i++) { const g = new THREE.Group(); g.position.copy(at(LOC.banana, (i - 1) * 1.1, (i % 2) * 0.8)); const t = mesh(new THREE.CylinderGeometry(0.11, 0.15, 1.6, 6), M(0x7d9a4a)); t.position.y = 0.8; g.add(t); for (let j = 0; j < 6; j++) { const l = mesh(new THREE.BoxGeometry(1.3, 0.02, 0.38), green(0x5fae4a)); l.position.set(Math.cos(j) * 0.55, 1.65, Math.sin(j) * 0.55); l.rotation.set(0, -j, 0.45); g.add(l); } const f = mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.35, 6), M(0xd8c84a)); f.position.set(0.15, 1.3, 0); g.add(f); scene.add(g); }
  if (res.papaya) for (let i = 0; i < 2; i++) { const g = new THREE.Group(); g.position.copy(at(LOC.papaya, i * 1.3, i * 0.6)); const t = mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.2, 6), M(0x8f8a6a)); t.position.y = 1.1; g.add(t); for (let j = 0; j < 5; j++) { const l = mesh(new THREE.BoxGeometry(0.8, 0.02, 0.5), green(0x4c8f3a)); l.position.set(Math.cos(j * 1.3) * 0.4, 2.25, Math.sin(j * 1.3) * 0.4); l.rotation.set(0, -j * 1.3, 0.4); g.add(l); } for (let j = 0; j < 3; j++) { const f = mesh(new THREE.SphereGeometry(0.1, 6, 5), M(0xe0a030)); f.scale.y = 1.4; f.position.set(Math.cos(j * 2) * 0.12, 1.95, Math.sin(j * 2) * 0.12); g.add(f); } scene.add(g); }
  if (res.bamboo) for (let i = 0; i < 14; i++) { const c = mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.4 + rr() * 1.6, 6), M(i % 3 ? 0x8fb35a : 0x6f9a3a)); const ang = i * 2.4, d = 0.3 + (i % 5) * 0.25; c.position.copy(at(LOC.bamboo, Math.cos(ang) * d, Math.sin(ang) * d)); c.position.y += 1.3; c.rotation.z = (rr() - 0.5) * 0.15; scene.add(c); }
  if (res.cave) { const g = new THREE.Group(); g.position.copy(at(LOC.cave)); const big = mesh(new THREE.DodecahedronGeometry(1.7, 0), M(0x7d776d)); big.scale.set(1.5, 0.9, 1); big.position.y = 0.9; g.add(big); const mouth = mesh(new THREE.BoxGeometry(1.1, res.cave === 'grotta' ? 1.2 : 0.7, 0.4), M(0x1d1b19)); mouth.position.set(0, res.cave === 'grotta' ? 0.6 : 0.95, 1.45); g.add(mouth); if (res.cave === 'sporgenza') { const lip = mesh(new THREE.BoxGeometry(2.4, 0.3, 1.4), M(0x8a8478)); lip.position.set(0, 1.5, 1.6); g.add(lip); } g.lookAt(new THREE.Vector3(0, g.position.y, 0)); scene.add(g); }
  if (res.clay) { const c = mesh(new THREE.CircleGeometry(1.3, 9), M(0xa0623a)); c.rotation.x = -Math.PI / 2; c.position.copy(at(LOC.clay)); c.position.y += 0.03; scene.add(c); }
  if (res.nests) for (let i = 0; i < 3; i++) { const n = mesh(new THREE.TorusGeometry(0.16, 0.05, 5, 8), M(0x8a7350)); n.rotation.x = -Math.PI / 2; n.position.copy(at(LOC.nests, i * 0.7 - 0.7, (i % 2) * 0.5)); n.position.y += 0.25; scene.add(n); const e = mesh(new THREE.SphereGeometry(0.06, 6, 5), M(0xf3ead2)); e.position.copy(n.position); e.position.y += 0.04; scene.add(e); }
  if (res.lianas) for (let i = 0; i < 4; i++) { const l = mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 4), M(0x4a6b2a)); l.position.copy(at(LOC.woodSpot, -1 + i * 0.6, -1.2)); l.position.y += 1.2; l.rotation.z = 0.3 - i * 0.15; scene.add(l); }
}

const rocks = new THREE.Group(); scene.add(rocks);
function rock(pos, s, color) { const r = mesh(new THREE.DodecahedronGeometry(s, 0), M(color || 0x8f8f8f)); r.position.copy(pos); r.rotation.set(Math.random() * 3, Math.random() * 3, 0); r.scale.y = 0.7; rocks.add(r); return r; }
[[0, 0, 0.55], [1.1, -0.5, 0.4], [0.5, 1.0, 0.45], [-0.6, 0.8, 0.35]].forEach(([dx, dz, s]) => rock(at(LOC.stones, dx - 0.9, dz), s, 0x9a9a9a));
[[0.4, -0.9], [-0.2, -1.1]].forEach(([dx, dz]) => rock(at(LOC.stones, dx, dz), 0.18, 0x222222));
[[1.4, 0.2, 1.1], [2.2, -0.8, 1.4], [1.6, 1.4, 0.9], [2.8, 0.9, 1.0]].forEach(([dx, dz, s]) => rock(new THREE.Vector3(LOC.rocksEast[0] + dx, -0.2, LOC.rocksEast[1] + dz), s, 0x6f6a66));
rock(at(LOC.sitSpot, 0, 0.2), 0.35, 0xa29a8c);
const springC = at(LOC.spring, -1.1, -0.2);
const pond = mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.08, 16), new THREE.MeshPhongMaterial({ color: 0x4fb3e8, shininess: 100, flatShading: true }), false, true);
pond.position.copy(springC).add(new THREE.Vector3(0, 0.02, 0)); scene.add(pond);
for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; rock(springC.clone().add(new THREE.Vector3(Math.cos(a) * 1.15, 0.05, Math.sin(a) * 1.15)), 0.22, 0x8a8a8a); }

/* crate & tools */
const crate = new THREE.Group(); crate.position.copy(at(LOC.crate, 0.9, 0.1)); scene.add(crate);
{ const b = mesh(new THREE.BoxGeometry(0.9, 0.55, 0.65), M(0x9c6b3c)); b.position.y = 0.27; crate.add(b); }
function makeAxe() { const g = new THREE.Group(); const h = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), M(0x7a5230)); h.position.y = 0.35; g.add(h); const b = mesh(new THREE.BoxGeometry(0.22, 0.14, 0.04), M(0xb0b6bd)); b.position.set(0.1, 0.64, 0); g.add(b); return g; }
function makeRod() { const g = new THREE.Group(); const r = mesh(new THREE.CylinderGeometry(0.012, 0.025, 2.3, 5), M(0x3b2f2f)); r.position.y = 1.15; g.add(r); const reel = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), M(0x999999)); reel.rotation.z = Math.PI / 2; reel.position.set(0.05, 0.35, 0); g.add(reel); const tip = new THREE.Object3D(); tip.position.y = 2.3; g.add(tip); g.userData.tip = tip; return g; }
function makeSpear() { const g = new THREE.Group(); const r = mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.8, 5), M(0x8b6a43)); r.position.y = 0.9; g.add(r); const p = mesh(new THREE.ConeGeometry(0.04, 0.2, 4), M(0x5a4a3a)); p.position.y = 1.9; g.add(p); return g; }
const crateAxe = makeAxe(); crateAxe.position.set(0.5, 0, 0.1); crateAxe.rotation.z = 0.25; crate.add(crateAxe);
const crateRod = makeRod(); crateRod.position.set(-0.5, 0, 0); crateRod.rotation.z = -0.35; crate.add(crateRod);
const rope = mesh(new THREE.TorusGeometry(0.14, 0.04, 5, 10), M(0xc7a86a)); rope.rotation.x = Math.PI / 2; rope.position.set(0.15, 0.57, 0); crate.add(rope);
const crateSpear = makeSpear(); crateSpear.position.set(0.2, 0, -0.4); crateSpear.rotation.z = 0.5; crate.add(crateSpear); crateSpear.visible = false;

/* fire */
function makeFire(scale) {
  const g = new THREE.Group();
  const flames = [0xff6a00, 0xffa31a, 0xffe066].map((c, i) => { const f = new THREE.Mesh(new THREE.ConeGeometry(0.22 - i * 0.05, 0.6 - i * 0.12, 6), new THREE.MeshBasicMaterial({ color: c })); f.position.y = 0.3; g.add(f); return f; });
  const light = new THREE.PointLight(0xff8c3a, 0, 9 * scale, 2); light.position.y = 0.7; g.add(light);
  g.scale.setScalar(scale); g.userData = { flames, light }; return g;
}
const fireC = at(LOC.firepit, 0.9, -0.2);
for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; rock(fireC.clone().add(new THREE.Vector3(Math.cos(a) * 0.45, 0.05, Math.sin(a) * 0.45)), 0.12, 0x6d6d6d); }
const pitLogs = new THREE.Group(); pitLogs.position.copy(fireC); scene.add(pitLogs);
for (let i = 0; i < 3; i++) { const l = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), M(0x4a3420)); l.rotation.z = Math.PI / 2; l.rotation.y = i * 1.05; l.position.y = 0.06; pitLogs.add(l); }
const campFire = makeFire(1); campFire.position.copy(fireC); scene.add(campFire);
const woodStack = new THREE.Group(); woodStack.position.copy(at(LOC.firepit, -0.6, 0.7)); scene.add(woodStack);
const woodLogs = [];
for (let i = 0; i < 12; i++) { const l = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 5), M(0x7a5a36)); l.rotation.z = Math.PI / 2; l.position.set(0, 0.07 + Math.floor(i / 4) * 0.12, (i % 4) * 0.13 - 0.2); woodStack.add(l); woodLogs.push(l); }
const hillPile = new THREE.Group(); hillPile.position.copy(at(LOC.hill, 1.4, 0.4)); scene.add(hillPile);
for (let i = 0; i < 9; i++) { const l = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 5), M(0x6b4a2b)); l.rotation.z = Math.PI / 2 - 0.5; l.rotation.y = (i / 9) * Math.PI * 2; l.position.y = 0.35; hillPile.add(l); }
const bonfire = makeFire(2.6); bonfire.position.copy(hillPile.position); scene.add(bonfire);
const smoke = new THREE.Group(); scene.add(smoke); smoke.position.copy(hillPile.position);
const smokePuffs = [];
for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshPhongMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.55, flatShading: true, shininess: 0 })); smoke.add(s); smokePuffs.push(s); }

/* shelter (3 levels) + bed */
const shelter = new THREE.Group(); shelter.position.copy(at(LOC.shelter, 0, -0.3)); shelter.rotation.y = 0.35; scene.add(shelter);
const shL = [new THREE.Group(), new THREE.Group(), new THREE.Group()]; shL.forEach((g) => shelter.add(g));
const poleMat = M(0x7a5a36);
[[-1, -0.9], [1, -0.9], [-1, 0.9], [1, 0.9]].forEach(([x, z]) => { const p = mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.7, 5), poleMat); p.position.set(x, 0.85, z); shL[0].add(p); });
{ const r = mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 5), poleMat); r.rotation.z = Math.PI / 2; r.position.y = 1.7; shL[0].add(r); }
const roofMat = M(0x4f9a3e, { side: THREE.DoubleSide });
[-1, 1].forEach((s) => { const pl = mesh(new THREE.PlaneGeometry(2.4, 1.5), roofMat); pl.position.set(0, 1.25, s * 0.55); pl.rotation.x = s > 0 ? -Math.PI / 2 + 0.62 : Math.PI / 2 - 0.62; shL[1].add(pl); });
[-0.7, 0, 0.7].forEach((x) => { const t = mesh(new THREE.TorusGeometry(0.1, 0.03, 4, 8), M(0xc7a86a)); t.position.set(x, 1.7, 0); shL[2].add(t); });
[-1, 1].forEach((s) => { const pl = mesh(new THREE.PlaneGeometry(2.5, 0.5), M(0x3b7d2f, { side: THREE.DoubleSide })); pl.position.set(0, 1.55, s * 0.3); pl.rotation.x = s > 0 ? -Math.PI / 2 + 0.62 : Math.PI / 2 - 0.62; shL[2].add(pl); });
const bed = new THREE.Group(); shelter.add(bed);
{ const f = mesh(new THREE.BoxGeometry(1.6, 0.12, 1.0), M(0x7a5a36)); f.position.y = 0.25; bed.add(f); const m = mesh(new THREE.BoxGeometry(1.5, 0.08, 0.9), M(0x9cc26b)); m.position.y = 0.34; bed.add(m);
  [[-0.7, -0.4], [0.7, -0.4], [-0.7, 0.4], [0.7, 0.4]].forEach(([x, z]) => { const l = mesh(new THREE.BoxGeometry(0.08, 0.25, 0.08), M(0x6b4a2b)); l.position.set(x, 0.12, z); bed.add(l); }); }

/* bushes (dry wood) */
const bushes = [];
for (let i = 0; i < 8; i++) { const b = mesh(new THREE.ConeGeometry(0.45 + Math.random() * 0.25, 0.9 + Math.random() * 0.4, 6), M(i % 2 ? 0x8a7a4a : 0x6f8a3a)); const a = i * 0.8; b.position.copy(at(LOC.woodSpot, Math.cos(a) * (1.2 + (i % 3) * 0.5), Math.sin(a) * (1.0 + (i % 2) * 0.6))); b.position.y += 0.4; scene.add(b); bushes.push(b); }
function makeStump(palm) { const s2 = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.35, 7), M(0x7a5a36)); s2.position.copy(palm.g.position).add(new THREE.Vector3(0, 0.17, 0)); scene.add(s2); s2.visible = false; return s2; }
[palmA, palmB, palmC].forEach((p) => { p.stump = makeStump(p); });
/* raft */
const raft = new THREE.Group(); raft.position.copy(at(ISL.shoreAt(Math.atan2(LOC.shoreSouth[1], LOC.shoreSouth[0]), -1))); raft.position.y = 0.08; raft.rotation.y = 0.3; scene.add(raft);
const raftLogs = [];
for (let i = 0; i < 8; i++) { const l = mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.4, 6), M(0x8b6a43)); l.rotation.z = Math.PI / 2; l.position.z = (i - 3.5) * 0.23; raft.add(l); raftLogs.push(l); }
{ const mast = mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8, 5), M(0x6b4a2b)); mast.position.y = 0.9; raft.add(mast); raftLogs.push(mast);
  const sail = mesh(new THREE.PlaneGeometry(1.0, 1.2), M(0xe8dcc0, { side: THREE.DoubleSide })); sail.position.set(0, 1.1, 0.02); raft.add(sail); raftLogs.push(sail); }

/* SOS stones */
const SOS_PAT = { S: ['###', '#..', '###', '..#', '###'], O: ['###', '#.#', '#.#', '#.#', '###'] };
const sosStones = [];
['S', 'O', 'S'].forEach((L, li) => SOS_PAT[L].forEach((row, r) => [...row].forEach((c, ci) => {
  if (c !== '#') return;
  const x = LOC.sos[0] - 1.6 + li * 1.35 + ci * 0.36, z = LOC.sos[1] - 0.9 + r * 0.36;
  const s = mesh(new THREE.DodecahedronGeometry(0.15, 0), M(0x5d5d5d)); s.position.set(x, groundH(x, z) + 0.05, z); s.scale.y = 0.6; scene.add(s); sosStones.push(s);
})));

/* ball */
function ballTexture(face) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#f5f5f0'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#d64545'; for (let i = 0; i < 4; i++) x.fillRect(i * 64 + 20, 0, 18, 128);
  if (face) { x.fillStyle = '#222'; x.beginPath(); x.arc(110, 52, 6, 0, 7); x.arc(146, 52, 6, 0, 7); x.fill(); x.lineWidth = 4; x.strokeStyle = '#222'; x.beginPath(); x.arc(128, 66, 18, 0.2, Math.PI - 0.2); x.stroke(); }
  return new THREE.CanvasTexture(c);
}
const ballMatPlain = new THREE.MeshLambertMaterial({ map: ballTexture(false) });
const ballMatFace = new THREE.MeshLambertMaterial({ map: ballTexture(true) });
const ball = mesh(new THREE.SphereGeometry(0.28, 16, 12), ballMatPlain); scene.add(ball);

/* ship */
const ship = new THREE.Group(); scene.add(ship);
{ const hull = mesh(new THREE.BoxGeometry(5, 1.1, 1.6), M(0x5a3b28)); hull.position.y = 0.4; ship.add(hull);
  const cab = mesh(new THREE.BoxGeometry(1.6, 1, 1.2), M(0xeeeeee)); cab.position.set(-1, 1.4, 0); ship.add(cab);
  const mast = mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 5), M(0x333333)); mast.position.set(0.8, 2.6, 0); ship.add(mast);
  const sail = mesh(new THREE.PlaneGeometry(2, 2.4), M(0xfafafa, { side: THREE.DoubleSide })); sail.position.set(0.8, 2.8, 0.05); sail.rotation.y = Math.PI / 2; ship.add(sail);
  const chim = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 6), M(0xc0392b)); chim.position.set(-1.3, 2.2, 0); ship.add(chim); }
ship.visible = false;

bakeMerge(rocks); bakeMerge(pitLogs);
/* big islands: forest, scattered trees, marsh, cliff, lagoon, east beach, promontory, abandoned hut */
const bigX = { trees: null, crowns: null, hutRuin: null, hutFixed: null, treeList: [] };
if (ISL.S > 1) {
  const rr = IslandSim.rngFrom(ISL.seed * 17 + 3); const L0 = Object.entries(LOC).filter(([k]) => !['forest', 'stream', 'streamMouth'].includes(k)).map(([, v]) => v);
  const clear = (x, z, d) => L0.every((q) => Math.hypot(q[0] - x, q[1] - z) > d);
  const pts = [];
  for (let i = 0; i < 170; i++) { const a = rr() * Math.PI * 2, d = Math.sqrt(rr()) * 13; const x = LOC.forest[0] + Math.cos(a) * d, z = LOC.forest[1] + Math.sin(a) * d; if (Math.hypot(x, z) < ISL.radius(x, z) * 0.82 && clear(x, z, 3.2) && groundH(x, z) > 0.25) pts.push([x, z, 0.8 + rr() * 0.7, 0]); }
  for (let i = 0; i < 900 && pts.length < 300; i++) { const x = (rr() * 2 - 1) * ISL.span * 30, z = (rr() * 2 - 1) * ISL.span * 30; const rf = Math.hypot(x, z) / ISL.radius(x, z); if (rf > 0.74 || groundH(x, z) < 0.3 || !clear(x, z, 4.5) || vnoise(x / 13 + 40, z / 13) < 0.55) continue; pts.push([x, z, 0.6 + rr() * 0.6, 1]); }
  const trunkG = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6); trunkG.translate(0, 1.1, 0);
  const crownG = new THREE.DodecahedronGeometry(1.25, 0); crownG.translate(0, 2.9, 0);
  const trunks = new THREE.InstancedMesh(trunkG, M(0x6b4a2b), pts.length), crowns = new THREE.InstancedMesh(crownG, M(0xffffff), pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
  const greens = [0x3f7d3a, 0x4f8f3f, 0x5f9a45, 0x3a6e35, 0x6f9c3f, 0xa8862e, 0x8f9a3a];
  pts.forEach(([x, z, s2, kind], i) => { pos.set(x, groundH(x, z) - 0.05, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rr() * 6.28); sc.set(s2, s2 * (0.85 + rr() * 0.4), s2); m4.compose(pos, q, sc); trunks.setMatrixAt(i, m4); crowns.setMatrixAt(i, m4);
    col.setHex(greens[Math.floor(rr() * (kind ? greens.length : 5))]); crowns.setColorAt(i, col); bigX.treeList.push({ x, z, s: s2 }); });
  bigX.nForest = pts.filter((q) => q[3] === 0).length; bigX.mats = Float32Array.from(trunks.instanceMatrix.array); bigX.cut = 0;
  trunks.castShadow = crowns.castShadow = true; crowns.receiveShadow = true; scene.add(trunks); scene.add(crowns); bigX.trees = trunks; bigX.crowns = crowns;
  // marsh: pools and reeds
  { const g = new THREE.Group(); for (let i = 0; i < 7; i++) { const a = rr() * 6.28, d = rr() * 5; const x = LOC.marsh[0] + Math.cos(a) * d, z = LOC.marsh[1] + Math.sin(a) * d; const pool = mesh(new THREE.CircleGeometry(1 + rr() * 1.4, 10), new THREE.MeshPhongMaterial({ color: 0x4a5a3a, shininess: 60 }), false, true); pool.rotation.x = -Math.PI / 2; pool.position.set(x, Math.max(groundH(x, z), -0.1) + 0.04, z); g.add(pool); }
    for (let i = 0; i < 60; i++) { const a = rr() * 6.28, d = 1 + rr() * 6.5; const x = LOC.marsh[0] + Math.cos(a) * d, z = LOC.marsh[1] + Math.sin(a) * d; const rd = mesh(new THREE.CylinderGeometry(0.02, 0.03, 1 + rr() * 0.8, 4), M(i % 3 ? 0x7a8a3a : 0x9a8f4a)); rd.position.set(x, groundH(x, z) + 0.5, z); rd.rotation.z = (rr() - 0.5) * 0.3; g.add(rd); }
    scene.add(bakeMerge(g)); }
  // cliff and promontory boulders
  { const g = new THREE.Group(); [[LOC.cliff, 14, 0.9], [LOC.promontory, 8, 0.7]].forEach(([L, n, s0]) => { for (let i = 0; i < n; i++) { const a = rr() * 6.28, d = rr() * 5; const x = L[0] + Math.cos(a) * d, z = L[1] + Math.sin(a) * d; const r2 = mesh(new THREE.DodecahedronGeometry(s0 * (0.6 + rr()), 0), M(i % 2 ? 0x7d776d : 0x8f8a80)); r2.position.set(x, groundH(x, z) + 0.2, z); r2.rotation.set(rr() * 3, rr() * 3, 0); r2.scale.y = 0.75; g.add(r2); } }); scene.add(bakeMerge(g)); }
  // lagoon: turquoise shallow water and sand bar; east beach: driftwood
  { const lg = mesh(new THREE.CircleGeometry(5.5, 20), new THREE.MeshPhongMaterial({ color: 0x3fc1c9, transparent: true, opacity: 0.55, shininess: 90 }), false, false); lg.rotation.x = -Math.PI / 2; lg.position.set(LOC.lagoon[0], 0.03, LOC.lagoon[1]); scene.add(lg);
    const g = new THREE.Group(); for (let i = 0; i < 6; i++) { const a = rr() * 6.28, d = rr() * 3.5; const x = LOC.beachEast[0] + Math.cos(a) * d, z = LOC.beachEast[1] + Math.sin(a) * d; const lgw = mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.6 + rr() * 1.4, 6), M(0xb9a27a)); lgw.rotation.z = Math.PI / 2; lgw.rotation.y = rr() * 3; lgw.position.set(x, groundH(x, z) + 0.12, z); g.add(lgw); } scene.add(bakeMerge(g)); }
  // abandoned hut: a ruin until someone repairs it
  { const mk = (fixed) => { const g = new THREE.Group(); const wood = M(fixed ? 0x8a6a42 : 0x6f5a40), dark = M(0x4a3a28);
      [[-1.3, 0, 0.1, 2.6], [1.3, 0, 0.1, 2.6]].forEach(([x, z, w, d]) => { const wl = mesh(new THREE.BoxGeometry(w, 1.6, d), wood); wl.position.set(x, 0.8, z); g.add(wl); });
      const back = mesh(new THREE.BoxGeometry(2.7, 1.6, 0.1), wood); back.position.set(0, 0.8, -1.3); g.add(back);
      const front = mesh(new THREE.BoxGeometry(1.0, 1.6, 0.1), wood); front.position.set(-0.85, 0.8, 1.3); g.add(front);
      const roof = mesh(new THREE.BoxGeometry(3.0, 0.08, 3.1), M(fixed ? 0x6b8a3a : 0x5a5a3a)); roof.position.set(0, fixed ? 1.75 : 1.1, 0); roof.rotation.z = fixed ? 0.12 : 0.5; roof.rotation.x = fixed ? 0 : 0.25; g.add(roof);
      if (!fixed) { const beam = mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), dark); beam.position.set(0.4, 0.4, 0.6); beam.rotation.z = 1.2; g.add(beam); }
      g.position.copy(at(LOC.hut)); g.rotation.y = Math.atan2(LOC.hut[0], LOC.hut[1]); scene.add(g); return bakeMerge(g); };
    bigX.hutRuin = mk(false); bigX.hutFixed = mk(true); bigX.hutFixed.visible = false; }
}
/* sky */
const stars = new THREE.Points(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 700 }, () => { const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); v.y = Math.abs(v.y) * 0.9 + 0.05; return v.multiplyScalar(180); })),
  new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, transparent: true, opacity: 0, fog: false }));
scene.add(stars);
const clouds = [];
for (let i = 0; i < 16; i++) {
  const c = new THREE.Group();
  for (let j = 0; j < 4; j++) { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + Math.random() * 1.6, 0), new THREE.MeshPhongMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, flatShading: true, shininess: 0 })); p.position.set(j * 2.4 - 3.6, Math.random(), Math.random() * 1.5); c.add(p); }
  const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 45;
  c.position.set(Math.cos(a) * r, 26 + Math.random() * 8, Math.sin(a) * r); c.userData.order = Math.random(); scene.add(c); clouds.push(c);
}
const RAIN_N = 4000; const rainGeo = new THREE.BufferGeometry(); const rainPos = new Float32Array(RAIN_N * 3);
for (let i = 0; i < RAIN_N; i++) { rainPos[i * 3] = (Math.random() - 0.5) * 60; rainPos[i * 3 + 1] = Math.random() * 30; rainPos[i * 3 + 2] = (Math.random() - 0.5) * 60; }
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xaecbe8, size: 0.12, transparent: true, opacity: 0.0 })); scene.add(rain);

/* wildlife */
function makeGull() {
  const g = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.16, 7, 5), M(0xf4f4f4)); body.scale.set(0.8, 0.7, 1.6); g.add(body);
  const head = mesh(new THREE.SphereGeometry(0.09, 6, 5), M(0xffffff)); head.position.set(0, 0.06, 0.25); g.add(head);
  const beak = mesh(new THREE.ConeGeometry(0.025, 0.12, 4), M(0xf2b632)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.05, 0.36); g.add(beak);
  const wl = new THREE.Group(), wr = new THREE.Group(); g.add(wl, wr); const wm = M(0xd9dde3, { side: THREE.DoubleSide });
  const a = mesh(new THREE.BoxGeometry(0.6, 0.02, 0.2), wm); a.position.x = -0.3; wl.add(a); const b = mesh(new THREE.BoxGeometry(0.6, 0.02, 0.2), wm); b.position.x = 0.3; wr.add(b);
  g.userData = { wl, wr, phase: Math.random() * 6, r: 6 + Math.random() * 6, h: 6 + Math.random() * 4, speed: 0.25 + Math.random() * 0.2 };
  scene.add(g); return g;
}
const gulls = Array.from({ length: 6 }, makeGull);
const pelican = new THREE.Group(); scene.add(pelican);
{ const body = mesh(new THREE.SphereGeometry(0.4, 8, 6), M(0xf1efe8)); body.scale.set(0.9, 0.85, 1.4); body.position.y = 0.45; pelican.add(body);
  const neck = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.55, 6), M(0xf1efe8)); neck.position.set(0, 0.85, 0.35); neck.rotation.x = -0.3; pelican.add(neck);
  const head = mesh(new THREE.SphereGeometry(0.13, 7, 5), M(0xf8f2d8)); head.position.set(0, 1.12, 0.45); pelican.add(head);
  const beak = mesh(new THREE.ConeGeometry(0.07, 0.75, 5), M(0xf0a830)); beak.rotation.x = Math.PI / 2 + 0.35; beak.position.set(0, 0.98, 0.82); pelican.add(beak); }
const pelicanPerch = new THREE.Vector3(LOC.rocksEast[0] + 2.2, 0.85, LOC.rocksEast[1] - 0.8); pelican.position.copy(pelicanPerch);
const dolphins = Array.from({ length: 3 }, () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.35, 8, 6), M(0x6f8fa8)); b.scale.set(0.7, 0.7, 2.4); g.add(b); const fin = mesh(new THREE.ConeGeometry(0.12, 0.35, 4), M(0x5c7a91)); fin.position.set(0, 0.3, -0.1); g.add(fin); scene.add(g); g.visible = false; return g; });
const dog = new THREE.Group(); scene.add(dog);
{ const b = mesh(new THREE.BoxGeometry(0.3, 0.28, 0.7), M(0xa0703c)); b.position.y = 0.42; dog.add(b);
  const h = mesh(new THREE.BoxGeometry(0.26, 0.26, 0.3), M(0xa0703c)); h.position.set(0, 0.65, 0.42); dog.add(h);
  const sn = mesh(new THREE.BoxGeometry(0.14, 0.12, 0.16), M(0x7a5230)); sn.position.set(0, 0.6, 0.62); dog.add(sn);
  [-0.09, 0.09].forEach((x) => { const e = mesh(new THREE.BoxGeometry(0.06, 0.14, 0.06), M(0x5c3d20)); e.position.set(x, 0.82, 0.38); dog.add(e); });
  [[-0.1, -0.25], [0.1, -0.25], [-0.1, 0.25], [0.1, 0.25]].forEach(([x, z]) => { const l = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 4), M(0x8b5e34)); l.position.set(x, 0.15, z); dog.add(l); });
  const tail = mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.3, 4), M(0xa0703c)); tail.position.set(0, 0.6, -0.42); tail.rotation.x = -0.8; dog.add(tail); dog.userData.tail = tail; }
dog.visible = false;
const crabs = Array.from({ length: 6 }, () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.12, 6, 4), M(0xd2462d)); b.scale.y = 0.5; g.add(b); [-1, 1].forEach((s) => { const c = mesh(new THREE.SphereGeometry(0.05, 4, 3), M(0xe0583a)); c.position.set(s * 0.13, 0, 0.1); g.add(c); }); scene.add(g); g.visible = false; g.userData.ph = Math.random() * 6; return g; });
const shark = new THREE.Group(); scene.add(shark);
{ const f = mesh(new THREE.ConeGeometry(0.3, 0.8, 3), M(0x4f5b66)); f.scale.z = 0.25; f.position.y = 0.3; shark.add(f); }
shark.visible = false;
const bottle = new THREE.Group(); scene.add(bottle);
{ const b = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.35, 8), new THREE.MeshPhongMaterial({ color: 0x5fae7a, transparent: true, opacity: 0.8, flatShading: true })); b.rotation.z = Math.PI / 2; bottle.add(b); }
bottle.visible = false;

/* label sprites + sand text */
function textTexture(text, opts) {
  opts = opts || {};
  const c = document.createElement('canvas'); c.width = opts.w || 512; c.height = opts.h || 128; const x = c.getContext('2d');
  if (opts.bg) { x.fillStyle = opts.bg; x.fillRect(0, 0, c.width, c.height); }
  x.fillStyle = opts.color || '#3a2a14'; x.font = `${opts.weight || 'bold'} ${opts.size || 40}px ${opts.font || 'sans-serif'}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const words = String(text).split(/\s+/); const lines = []; let line = '';
  words.forEach((w) => { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > c.width - 30) { lines.push(line); line = w; } else line = t; }); if (line) lines.push(line);
  const lh = (opts.size || 40) * 1.15; const y0 = c.height / 2 - ((lines.length - 1) * lh) / 2;
  lines.slice(0, 4).forEach((l, i) => x.fillText(l, c.width / 2, y0 + i * lh));
  const t = new THREE.CanvasTexture(c); return t;
}
function makeLabel(text) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(text, { bg: 'rgba(255,255,255,0.85)', size: 34, color: '#1d2433', h: 96 }), depthTest: false }));
  sp.scale.set(2.6, 0.5, 1); return sp;
}
function makeSandText(text, loc, stones) {
  const tex = textTexture(text.toUpperCase(), { color: stones ? '#4a4a4a' : '#9b7c45', size: 46, font: 'serif', w: 512, h: 160 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(loc[0], groundH(loc[0], loc[1]) + 0.04, loc[1]); scene.add(m); return m;
}
const ANIMAL_COLORS = { capra: 0xf0ece0, maiale: 0xf2b5b0, cinghiale: 0x5a4636, gatto: 0x8a8a8a, volpe: 0xd2691e, scimmia: 0x7a5230, cavallo: 0x8b5a2b, mucca: 0xf5f5f5, pecora: 0xf3f0e6, coniglio: 0xcfc6b8, lucertola: 0x6b8e23, iguana: 0x5f8f3a, pappagallo: 0x2ecc40, corvo: 0x222222, delfino: 0x6f8fa8, balena: 0x4a5a6a, orca: 0x222222, tartaruga: 0x6b7f3a, medusa: 0xe0a0e0 };
function colorFor(name, dflt) { const n = String(name).toLowerCase(); const k = Object.keys(ANIMAL_COLORS).find((x) => n.includes(x)); return k ? ANIMAL_COLORS[k] : dflt; }
function makeQuad(name) {
  const g = new THREE.Group(); const c = M(colorFor(name, 0xa08060)); const small = /gatt|conigl|lucert|iguan|volpe/i.test(name); const s = small ? 0.6 : 1;
  const b = mesh(new THREE.BoxGeometry(0.34 * s, 0.32 * s, 0.8 * s), c); b.position.y = 0.48 * s; g.add(b);
  const h = mesh(new THREE.BoxGeometry(0.26 * s, 0.26 * s, 0.32 * s), c); h.position.set(0, 0.72 * s, 0.48 * s); g.add(h);
  if (/capr|mucc|cervo/i.test(name)) [-0.08, 0.08].forEach((x) => { const hr = mesh(new THREE.ConeGeometry(0.03, 0.2, 4), M(0x4a4030)); hr.position.set(x, 0.92 * s, 0.42 * s); hr.rotation.x = -0.4; g.add(hr); });
  [[-0.12, -0.28], [0.12, -0.28], [-0.12, 0.28], [0.12, 0.28]].forEach(([x, z]) => { const l = mesh(new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 0.34 * s, 4), c); l.position.set(x * s, 0.17 * s, z * s); g.add(l); });
  g.userData.kind = 'quad'; return g;
}
function makeBirdPerched(name) {
  const g = new THREE.Group(); const c = M(colorFor(name, 0xe8e8e8));
  const b = mesh(new THREE.SphereGeometry(0.18, 7, 5), c); b.scale.set(0.8, 1.1, 1.2); b.position.y = 0.25; g.add(b);
  const h = mesh(new THREE.SphereGeometry(0.1, 6, 5), c); h.position.set(0, 0.48, 0.1); g.add(h);
  const bk = mesh(new THREE.ConeGeometry(0.04, 0.12, 4), M(0xf2b632)); bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.46, 0.22); g.add(bk);
  g.userData.kind = 'bird'; return g;
}
function makeSeaCreature(name) {
  const g = new THREE.Group(); const c = M(colorFor(name, 0x6f8fa8)); const big = /balen/i.test(name) ? 3.5 : /orca/i.test(name) ? 2 : 1;
  if (/tartarug/i.test(name)) { const sh = mesh(new THREE.SphereGeometry(0.45, 8, 5), c); sh.scale.set(1, 0.4, 1.2); g.add(sh); const hd = mesh(new THREE.SphereGeometry(0.13, 6, 5), M(0x8a9a5a)); hd.position.z = 0.6; g.add(hd); }
  else { const b = mesh(new THREE.SphereGeometry(0.35, 8, 6), c); b.scale.set(0.7, 0.7, 2.4); g.add(b); const fin = mesh(new THREE.ConeGeometry(0.12, 0.35, 4), c); fin.position.set(0, 0.3, -0.1); fin.rotation.x = -0.4; g.add(fin); const tail = mesh(new THREE.BoxGeometry(0.6, 0.04, 0.2), c); tail.position.z = -0.85; g.add(tail); }
  g.scale.setScalar(big); g.userData.kind = 'sea'; return g;
}
/* ---------- library models: creatures that primitive parts drawn by Claude render badly (many thin jointed legs).
   A ready model with jointed legs and a walking gait is used whenever the name matches, whatever parts came with it. */
/** Arthropods the library knows: legs, colours and body plan, chosen by the animal's name. */
const BUG_TYPES = [
  { re: /vedova/, plan: 'spider', legs: 8, color: 0x141414, mark: 0xc81e1e },
  { re: /tarantol/, plan: 'spider', legs: 8, color: 0x4a3020, band: 0xc8782a },
  { re: /ragn/, plan: 'spider', legs: 8, color: 0x2e2622 },
  { re: /scorpion/, plan: 'scorpion', legs: 8, color: 0x3d2f1c },
  { re: /granch/, plan: 'crab', legs: 8, color: 0xc0482a },
  { re: /formic.*ross|ross.*formic/, plan: 'insect', legs: 6, color: 0x8a2a14 },
  { re: /scarabe/, plan: 'beetle', legs: 6, color: 0x1f5f4a },
  { re: /scarafagg|blatt/, plan: 'beetle', legs: 6, color: 0x4a2a14 },
  { re: /cavallett|grill|locust/, plan: 'insect', legs: 6, color: 0x6a9a3a },
  { re: /formic|insett|mantide/, plan: 'insect', legs: 6, color: 0x2b1a12 },
];
const isBugName = (name) => BUG_TYPES.some((t) => t.re.test(String(name || '').toLowerCase()));
function makeArthropod(name) {
  const n = String(name || '').toLowerCase(); const t = BUG_TYPES.find((x) => x.re.test(n)) || BUG_TYPES[2];
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const c = M(t.color, { shininess: t.plan === 'beetle' ? 60 : 12 }); const dark = M(0x0c0c0c, { shininess: 80 });
  const H = t.plan === 'crab' ? 0.22 : t.plan === 'scorpion' ? 0.14 : 0.3; // body height above the ground
  if (t.plan === 'spider') {
    const ceph = mesh(new THREE.SphereGeometry(0.16, 10, 8), c); ceph.scale.set(1, 0.75, 1.1); ceph.position.set(0, H, 0.12); body.add(ceph);
    const abd = mesh(new THREE.SphereGeometry(0.26, 12, 10), c); abd.scale.set(1, 0.85, 1.25); abd.position.set(0, H + 0.08, -0.28); body.add(abd);
    if (t.mark) { const mk = mesh(new THREE.SphereGeometry(0.07, 6, 5), M(t.mark)); mk.scale.set(1, 0.4, 1.6); mk.position.set(0, H + 0.3, -0.3); body.add(mk); }
    [[-0.05, 0.07, 0.03], [0.05, 0.07, 0.03], [-0.1, 0.06, 0.018], [0.1, 0.06, 0.018], [-0.03, 0.1, 0.015], [0.03, 0.1, 0.015], [-0.08, 0.09, 0.012], [0.08, 0.09, 0.012]].forEach(([x, y, r]) => { const e = mesh(new THREE.SphereGeometry(r, 6, 5), dark, false); e.position.set(x, H + y - 0.02, 0.27); body.add(e); });
    [-0.04, 0.04].forEach((x) => { const f = mesh(new THREE.ConeGeometry(0.025, 0.09, 5), dark); f.rotation.x = Math.PI; f.position.set(x, H - 0.08, 0.27); body.add(f); }); // fangs
  } else if (t.plan === 'scorpion') {
    const b = mesh(new THREE.BoxGeometry(0.26, 0.09, 0.5), c); b.position.set(0, H, 0); body.add(b);
    let prev = new THREE.Group(); prev.position.set(0, H, -0.25); body.add(prev); // tail segments curling up over the back
    for (let i = 0; i < 5; i++) { const sg = mesh(new THREE.SphereGeometry(0.06 - i * 0.004, 7, 6), c); sg.scale.set(1, 1, 1.4); sg.position.z = -0.07; prev.add(sg); const nx = new THREE.Group(); nx.position.z = -0.1; nx.rotation.x = -0.45; prev.add(nx); prev = nx; }
    const st = mesh(new THREE.ConeGeometry(0.025, 0.12, 5), dark); st.rotation.x = Math.PI / 2 + 0.6; st.position.z = -0.05; prev.add(st);
    [-1, 1].forEach((sd) => { const arm = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 5), c); arm.rotation.x = Math.PI / 2; arm.rotation.z = sd * 0.5; arm.position.set(sd * 0.13, H, 0.32); body.add(arm); const cl = mesh(new THREE.SphereGeometry(0.07, 7, 6), c); cl.scale.set(0.8, 0.6, 1.5); cl.position.set(sd * 0.2, H, 0.46); body.add(cl); });
  } else if (t.plan === 'crab') {
    const b = mesh(new THREE.SphereGeometry(0.28, 12, 8), c); b.scale.set(1.25, 0.45, 0.9); b.position.set(0, H, 0); body.add(b);
    [-1, 1].forEach((sd) => { const st = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 4), c); st.position.set(sd * 0.07, H + 0.14, 0.2); body.add(st); const e = mesh(new THREE.SphereGeometry(0.03, 6, 5), dark, false); e.position.set(sd * 0.07, H + 0.2, 0.2); body.add(e);
      const arm = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 5), c); arm.rotation.z = sd * 1.0; arm.rotation.x = 0.6; arm.position.set(sd * 0.32, H + 0.02, 0.22); body.add(arm); const cl = mesh(new THREE.SphereGeometry(0.1, 8, 6), c); cl.scale.set(0.9, 0.6, 1.3); cl.position.set(sd * 0.42, H + 0.06, 0.36); body.add(cl); });
  } else { // insects and beetles: head, thorax, abdomen, antennae
    const beetle = t.plan === 'beetle';
    const ab = mesh(new THREE.SphereGeometry(beetle ? 0.24 : 0.16, 10, 8), c); ab.scale.set(beetle ? 1 : 0.9, beetle ? 0.6 : 0.8, 1.4); ab.position.set(0, H, beetle ? -0.08 : -0.26); body.add(ab);
    const th = mesh(new THREE.SphereGeometry(0.1, 8, 6), c); th.scale.set(1, 0.8, 1.1); th.position.set(0, H, 0.12); body.add(th);
    const hd = mesh(new THREE.SphereGeometry(0.08, 8, 6), c); hd.position.set(0, H + 0.02, 0.27); body.add(hd);
    [-1, 1].forEach((sd) => { const e = mesh(new THREE.SphereGeometry(0.025, 6, 5), dark, false); e.position.set(sd * 0.06, H + 0.05, 0.31); body.add(e); const an = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 3), c); an.rotation.x = 1.0; an.rotation.z = sd * -0.4; an.position.set(sd * 0.07, H + 0.14, 0.42); body.add(an); });
  }
  /* jointed legs: a femur rising from the body, a knee, a tibia down to the ground; walked in two alternating groups */
  const legs = []; const per = t.legs / 2; const span = t.plan === 'crab' ? 0.34 : t.plan === 'spider' ? 0.42 : 0.3;
  for (let i = 0; i < per; i++) [-1, 1].forEach((sd) => {
    const hip = new THREE.Group(); const z = t.plan === 'spider' ? 0.2 - i * 0.09 : t.plan === 'crab' ? 0.08 - i * 0.09 : 0.16 - i * 0.12;
    hip.position.set(sd * 0.1, H, z); hip.rotation.y = sd * (Math.PI / 2) + sd * (i - (per - 1) / 2) * -0.38; body.add(hip);
    const RISE = 0.7, DROP = 1.05; // femur angle above the horizontal, tibia angle below it (radians)
    const fG = new THREE.Group(); fG.rotation.x = -RISE; hip.add(fG);
    const femur = mesh(new THREE.CylinderGeometry(0.022, 0.018, span, 5), t.band && i % 2 ? M(t.band) : c); femur.rotation.x = Math.PI / 2; femur.position.z = span / 2; fG.add(femur);
    const knee = new THREE.Group(); knee.position.z = span; fG.add(knee);
    const tl = (H + Math.sin(RISE) * span) / Math.sin(DROP); // long enough for the tip to touch the ground
    const tG = new THREE.Group(); tG.rotation.x = RISE + DROP; knee.add(tG);
    const tibia = mesh(new THREE.CylinderGeometry(0.016, 0.007, tl, 5), c); tibia.rotation.x = Math.PI / 2; tibia.position.z = tl / 2; tG.add(tibia);
    hip.userData.base = hip.rotation.y; hip.userData.grp = (i + (sd > 0 ? 1 : 0)) % 2; legs.push(hip);
  });
  body.userData.legs = legs; body.userData.crab = t.plan === 'crab'; if (t.plan === 'crab') body.rotation.y = Math.PI / 2; // crabs walk sideways
  g.userData.kind = 'bug'; return g;
}
/** Walking gait: two alternating groups of legs swing and lift; the body bobs a little. */
function animateBug(body, ph, moving) {
  const legs = body.userData.legs; if (!legs) return; const sp = moving ? 9 : 1.5, amp = moving ? 0.3 : 0.05;
  for (let i = 0; i < legs.length; i++) { const h = legs[i]; const w = Math.sin(ph * sp + h.userData.grp * Math.PI); h.rotation.y = h.userData.base + w * amp; h.position.y = h.userData.y0 != null ? h.userData.y0 : (h.userData.y0 = h.position.y); h.rotation.z = Math.max(0, w) * amp * 0.6 * (h.position.x > 0 ? -1 : 1); }
  body.position.y = moving ? Math.abs(Math.sin(ph * sp)) * 0.015 : 0;
}
// any object described by Claude as a list of primitive parts
const PERSON_SCALE = 1.35; // people are drawn 1.35× (a 1.8 m person ≈ 2.4 units)
function makeFromParts(parts) {
  const g = new THREE.Group(); const D = Math.PI / 180;
  const num = (v, d, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || d));
  parts.forEach((pt) => {
    if (!pt || typeof pt !== 'object') return;
    const d = Array.isArray(pt.d) ? pt.d : []; const f = String(pt.f || 'box');
    let geo;
    if (f === 'cil') geo = new THREE.CylinderGeometry(num(d[0], 0.05, 0.003, 3), num(d[0], 0.05, 0.003, 3), num(d[1], 0.5, 0.002, 6), 8);
    else if (f === 'cono') geo = new THREE.ConeGeometry(num(d[0], 0.1, 0.003, 3), num(d[1], 0.3, 0.002, 6), 8);
    else if (f === 'sfera') geo = new THREE.SphereGeometry(num(d[0], 0.1, 0.003, 3), 10, 8);
    else geo = new THREE.BoxGeometry(num(d[0], 0.2, 0.002, 6), num(d[1], 0.2, 0.002, 6), num(d[2], 0.2, 0.002, 6));
    let col = 0x9c7a4c; if (typeof pt.c === 'string' && /^#?[0-9a-f]{6}$/i.test(pt.c)) col = parseInt(pt.c.replace('#', ''), 16);
    const m = mesh(geo, M(col));
    const pp = Array.isArray(pt.p) ? pt.p : [0, 0, 0]; m.position.set(num(pp[0], 0, -4, 4), num(pp[1], 0, -1, 6), num(pp[2], 0, -4, 4));
    if (Array.isArray(pt.r)) m.rotation.set((Number(pt.r[0]) || 0) * D, (Number(pt.r[1]) || 0) * D, (Number(pt.r[2]) || 0) * D);
    g.add(m);
  });
  return bakeMerge(g);
}
// fallback shapes by name when no parts are given (older saves)
function makeByName(name) {
  const n = String(name).toLowerCase(); const g = new THREE.Group();
  if (/cart[ae]|mazzo/.test(n)) { const d = mesh(new THREE.BoxGeometry(0.07, 0.03, 0.1), M(0xf4f1e8)); d.position.y = 0.015; g.add(d); [[0.12, 0.3], [0.2, -0.5], [0.05, 1.2]].forEach(([x, r]) => { const c = mesh(new THREE.BoxGeometry(0.07, 0.003, 0.1), M(x > 0.1 ? 0xc0392b : 0xf4f1e8)); c.position.set(x, 0.003, 0.05); c.rotation.y = r; g.add(c); }); g.scale.setScalar(2.2); return g; }
  if (/altalen/.test(n)) return makeFromParts([{ f: 'cil', d: [0.06, 2.2], p: [-0.9, 1.1, 0], c: '#6b4a2b' }, { f: 'cil', d: [0.06, 2.2], p: [0.9, 1.1, 0], c: '#6b4a2b' }, { f: 'cil', d: [0.05, 2], p: [0, 2.2, 0], r: [0, 0, 90], c: '#6b4a2b' }, { f: 'cil', d: [0.012, 1.6], p: [-0.25, 1.4, 0], c: '#c8b48a' }, { f: 'cil', d: [0.012, 1.6], p: [0.25, 1.4, 0], c: '#c8b48a' }, { f: 'box', d: [0.6, 0.05, 0.25], p: [0, 0.6, 0], c: '#8b5a2b' }]);
  if (/libr/.test(n)) { const b = mesh(new THREE.BoxGeometry(0.22, 0.05, 0.3), M(0x2e4a7d)); b.position.y = 0.025; g.add(b); return g; }
  if (/chitarr|ukulel/.test(n)) return makeFromParts([{ f: 'box', d: [0.35, 0.08, 0.45], p: [0, 0.04, 0], c: '#a0522d' }, { f: 'box', d: [0.06, 0.03, 0.6], p: [0, 0.06, -0.5], c: '#5a3a1a' }]);
  const b = mesh(new THREE.BoxGeometry(0.45, 0.32, 0.35), M(0x9c7a4c)); b.position.y = 0.16; g.add(b); const r = mesh(new THREE.BoxGeometry(0.47, 0.04, 0.37), M(0x6b4a2b)); r.position.y = 0.3; g.add(r); return g;
}
function makeCustomObject(name, loc, kind, parts, size, dead) {
  const g = new THREE.Group();
  let body;
  if (kind === 'bug' || (kind !== 'object' && isBugName(name))) body = makeArthropod(name); // the library model wins over a sketch
  else if (Array.isArray(parts) && parts.length) { body = makeFromParts(parts); body.scale.setScalar(PERSON_SCALE); } // Claude's metres, at the same scale as the people
  else if (kind === 'quad') body = makeQuad(name);
  else if (kind === 'bird') body = makeBirdPerched(name);
  else if (kind === 'sea') body = makeSeaCreature(name);
  else if (/torcia|fiaccol/i.test(name)) { body = new THREE.Group(); const st = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 5), M(0x6b4a2b)); st.position.y = 0.45; st.rotation.z = 0.25; body.add(st); const fl = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.25, 6), new THREE.MeshBasicMaterial({ color: 0xffa31a })); fl.position.set(-0.11, 0.98, 0); body.add(fl); body.userData.flame = fl; }
  else if (/bottigli/i.test(name)) { body = new THREE.Group(); const b = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.35, 8), M(0x5fae7a)); b.rotation.z = Math.PI / 2; b.position.y = 0.1; body.add(b); }
  else body = makeByName(name);
  if (size && size !== 1) body.scale.multiplyScalar(size); // «enorme», «minuscolo»: the size the observer asked for
  if (dead) { body.rotation.z = Math.PI / 2; body.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(body); body.position.y -= bb.min.y; } // lying on its side
  g.add(body); g.userData.body = body; g.userData.kind = kind || 'object';
  const lab = makeLabel(name); lab.userData.isLabel = true; g.userData.label = lab; lab.position.y = kind === 'sea' ? 1.6 : Math.max(1.3, new THREE.Box3().setFromObject(body).max.y + 0.5); lab.scale.set(1.8, 0.35, 1); g.add(lab);
  g.position.copy(at(loc)); scene.add(g); return g;
}
/* ---------- visible effects of events: things that fall, rise, swirl, burst, glow, gather in a cloud or fly ----------
   Particles are created once per effect and moved every frame by updateEffect without allocations. */
/** Height in metres the falling things start from, and the top of rising ones. */
const FX_H = 16;
/** Smallest size in metres of one falling, rising or flying element, so it can be seen from the camera. */
const FX_MIN_VISIBLE = 0.45;
/** Pieces left lying on the ground by one effect that falls and stays. */
const FX_SETTLE_MAX = 90;
/** Kinds of motion an effect can have; anything else falls. */
const FX_KINDS = ['pioggia', 'sale', 'vortice', 'esplosione', 'bagliore', 'nuvola', 'volo'];
function makeEffect(fx, radius) {
  const g = new THREE.Group(); const kind = FX_KINDS.includes(fx.kind) ? fx.kind : 'pioggia';
  let proto;
  if (Array.isArray(fx.parts) && fx.parts.length) proto = makeFromParts(fx.parts);
  else { proto = new THREE.Mesh(new THREE.SphereGeometry(kind === 'nuvola' ? 1.2 : 0.12, 7, 5), kind === 'bagliore' ? new THREE.MeshBasicMaterial({ color: fx.color || 0xfff2a0, transparent: true, opacity: 0.8 }) : M(fx.color || 0x9c7a4c)); }
  /* small things (a drop, a pebble) would be invisible from the usual camera distance: they are drawn at least
     FX_MIN_VISIBLE metres across, like a cartoon exaggerates them */
  const box = new THREE.Box3().setFromObject(proto); const across = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) || 0.2;
  const base = PERSON_SCALE * (fx.size || 1) * Math.max(1, (fx.minSize || FX_MIN_VISIBLE) / across);
  const cx = fx.loc ? fx.loc[0] : 0, cz = fx.loc ? fx.loc[1] : 0; g.position.set(cx, 0, cz);
  for (let i = 0; i < fx.count; i++) {
    const p = proto.clone(); const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * radius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r; const fl = Math.max(-0.2, groundH(cx + x, cz + z));
    p.userData.seed = { a, r, h: Math.random(), s: 0.7 + Math.random() * 0.6, spin: Math.random() * 6, b: base * (0.8 + Math.random() * 0.4), floor: fl };
    p.scale.setScalar(p.userData.seed.b); g.add(p);
  }
  g.userData.kind = kind; g.userData.low = !!fx.low; g.userData.bouncy = !!fx.bouncy && kind === 'pioggia'; scene.add(g);
  /* what falls and stays: pieces lying on the ground, revealed while it falls and kept after it stops */
  if (fx.settle && kind === 'pioggia') {
    const gr = new THREE.Group(); const n = Math.min(FX_SETTLE_MAX, fx.count); gr.position.set(cx, 0, cz);
    for (let i = 0; i < n; i++) { const p = proto.clone(); const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * radius; const x = Math.cos(a) * r, z = Math.sin(a) * r; const h = groundH(cx + x, cz + z);
      if (h < 0.05) continue; const b = base * (0.8 + Math.random() * 0.5); p.scale.set(b, fx.bouncy ? b : b * 0.55, b); p.position.set(x, h + (fx.bouncy ? b * 0.12 : 0), z); p.userData.round = !!fx.bouncy; p.rotation.y = Math.random() * 6.28; p.userData.b = b; p.visible = false; gr.add(p); }
    scene.add(gr); g.userData.ground = gr;
  }
  return g;
}
/** Shows the fallen pieces: `shown` 0..1 of them visible, `size` 0..1 as they dry up and vanish. */
function settleEffect(g, shown, size) {
  const gr = g.userData.ground; if (!gr) return; const ch = gr.children; const k = Math.round(ch.length * shown);
  for (let i = 0; i < ch.length; i++) { const p = ch[i]; p.visible = i < k && size > 0.02; if (p.visible) p.scale.set(p.userData.b * size, p.userData.b * (p.userData.round ? 1 : 0.55) * size, p.userData.b * size); }
}
function removeEffect(g) { scene.remove(g); if (g.userData.ground) scene.remove(g.userData.ground); }
/* ---------- rain leaves puddles that grow while it rains and dry up afterwards ---------- */
/** Number of puddles on the island; each one appears at its own wetness, so they grow in number and size. */
const PUDDLES = 34;
const puddles = (() => { const g = new THREE.Group(); const mat = new THREE.MeshPhongMaterial({ color: 0x5f7f96, transparent: true, opacity: 0.55, shininess: 90, depthWrite: false });
  let tries = 0; while (g.children.length < PUDDLES && tries++ < 600) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 22; const x = Math.cos(a) * r, z = Math.sin(a) * r; const h = groundH(x, z); if (h < 0.15) continue;
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.5 + Math.random() * 0.9, 12), mat); m.rotation.x = -Math.PI / 2; m.scale.set(1, 0.6 + Math.random() * 0.6, 1); m.position.set(x, h + 0.03, z); m.userData.at = Math.random(); m.visible = false; g.add(m); }
  scene.add(g); return g; })();
/** wet 0..1: how much water lies on the ground. */
function setWetness(wet) { const ch = puddles.children; for (let i = 0; i < ch.length; i++) { const m = ch[i]; const f = (wet - m.userData.at * 0.8) / 0.2; m.visible = f > 0; if (f > 0) { const sc = Math.min(1, f); m.scale.x = sc; m.scale.z = sc; } } }

/** Bouncy falls: a cycle is a fall plus bounces lasting (BOUNCE_CYCLE - 1) of a fall; first bounce height (m). */
const BOUNCE_CYCLE = 1.6, BOUNCE_H = 1.4;
function updateEffect(g, rt) {
  const kind = g.userData.kind; const ch = g.children;
  for (let i = 0; i < ch.length; i++) {
    const p = ch[i]; const q = p.userData.seed; let x = Math.cos(q.a) * q.r, z = Math.sin(q.a) * q.r, y;
    if (kind === 'sale') y = q.floor + ((rt * 1.5 * q.s + q.h * FX_H) % FX_H);
    else if (kind === 'vortice') { const hh = (rt * 2 * q.s + q.h * 10) % 10; const an = q.a + rt * 3 * q.s; const rr = 0.4 + hh * 0.35; x = Math.cos(an) * rr; z = Math.sin(an) * rr; y = q.floor + hh; }
    else if (kind === 'esplosione') { const t = (rt * 0.5 * q.s + q.h) % 1; x *= t * 1.4; z *= t * 1.4; y = q.floor + 0.5 + Math.sin(t * Math.PI) * 6 * q.s; p.scale.setScalar(q.b * (1 - t) + 0.01); }
    else if (kind === 'bagliore') { x *= 0.3; z *= 0.3; y = q.floor + 3 + Math.sin(rt * 2 + q.h * 6) * 0.5; p.scale.setScalar(q.b * (1 + Math.sin(rt * 4 + q.spin) * 0.3)); }
    else if (kind === 'nuvola') { x += Math.sin(rt * 0.2 + q.h * 6); y = 12 + q.h * 3; }
    else if (kind === 'volo') { const low = g.userData.low; const an = q.a + rt * (low ? 4 : 0.5) * q.s; x = Math.cos(an) * q.r; z = Math.sin(an) * q.r; y = q.floor + (low ? 0.25 + q.h * 0.9 + Math.sin(rt * 9 + q.spin) * 0.15 : 4 + q.h * 6 + Math.sin(rt * 2 + q.spin) * 0.4); p.rotation.y = -an; } // low: flies buzzing over something rotting
    else if (g.userData.bouncy) { const u = (rt * 6 * q.s + q.h * FX_H * BOUNCE_CYCLE) % (FX_H * BOUNCE_CYCLE); // fall, then two bounces that lose height
      if (u < FX_H) y = q.floor + FX_H - u; else { const v = (u - FX_H) / (FX_H * (BOUNCE_CYCLE - 1)); y = q.floor + (v < 0.65 ? Math.sin(v / 0.65 * Math.PI) * BOUNCE_H : Math.sin((v - 0.65) / 0.35 * Math.PI) * BOUNCE_H * 0.35) * q.s; x += v * q.s * 1.5; } }
    else y = q.floor + FX_H - ((rt * 6 * q.s + q.h * FX_H) % FX_H);
    p.position.set(x, y, z);
    if (kind === 'pioggia' || kind === 'sale' || kind === 'esplosione') { p.rotation.x = rt * q.s + q.spin; p.rotation.z = rt * 0.7 * q.s; }
  }
}
function makeGrave(loc) {
  const g = new THREE.Group();
  const mound = mesh(new THREE.SphereGeometry(0.6, 8, 5), M(0xb89c68)); mound.scale.set(1.4, 0.35, 0.8); g.add(mound);
  const v = mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), M(0x6b4a2b)); v.position.set(0, 0.5, -0.5); g.add(v);
  const h = mesh(new THREE.BoxGeometry(0.45, 0.08, 0.08), M(0x6b4a2b)); h.position.set(0, 0.72, -0.5); g.add(h);
  g.position.copy(at(loc)); scene.add(g); return g;
}

/* people */
/* ================= PROTOTYPE (throwaway copy): silhouettes, toon style, expressive faces =================
   Only the choices approved here go to Unscripted, as data (proportions, palette, outline width, expressions,
   accessories); this rendering code is not ported. PROTO.on switches between the new and the current style. */
const PROTO = { on: true, labels: true, demo: null };
const toonGrad = (() => { const t = new THREE.DataTexture(new Uint8Array([110, 110, 110, 185, 185, 185, 255, 255, 255]), 3, 1, THREE.RGBFormat); t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
/** Outline width as a fraction of each part's size (inverted hull: a black back-facing copy slightly larger). */
const OUTLINE = 1.08;
const OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: 0x1b1410, side: THREE.BackSide });
const PM = (color) => PROTO.on ? new THREE.MeshToonMaterial({ color, gradientMap: toonGrad }) : M(color);
function pmesh(geo, mat, cast = true) { const m = mesh(geo, mat, cast); if (PROTO.on) { const o = new THREE.Mesh(geo, OUTLINE_MAT); o.scale.setScalar(OUTLINE); o.userData.outline = true; m.add(o); } return m; }
/** Body builds: width of torso and limbs, height, belly. */
const BUILDS = { thin: { w: 0.82, h: 1.06, belly: 0 }, round: { w: 1.22, h: 0.96, belly: 1 }, broad: { w: 1.3, h: 1.04, belly: 0 }, small: { w: 0.95, h: 0.86, belly: 0 }, tall: { w: 0.95, h: 1.14, belly: 0 }, mid: { w: 1, h: 1, belly: 0 } };
/** Head size relative to the current drawing: bigger heads read better from far away and on a stream. */
const HEAD_SCALE = 1.4;
/* ---- faces drawn on a canvas, redrawn only when the expression changes ---- */
const FACE_PX = 128;
function drawFace(ctx, ex, blink, eyes = 2) {
  const W = FACE_PX; ctx.clearRect(0, 0, W, W); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; const ink = '#1d1410';
  const eye = (x, y) => {
    if (ex === 'dead') { ctx.strokeStyle = ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x - 9, y - 9); ctx.lineTo(x + 9, y + 9); ctx.moveTo(x + 9, y - 9); ctx.lineTo(x - 9, y + 9); ctx.stroke(); return; }
    if (ex === 'sleep' || blink || ex === 'laugh') { ctx.strokeStyle = ink; ctx.lineWidth = 5; ctx.beginPath(); if (ex === 'laugh') ctx.arc(x, y + 4, 9, Math.PI * 1.1, Math.PI * 1.9); else ctx.arc(x, y - 3, 9, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); return; }
    const r = ex === 'scared' ? 15 : 13; ctx.fillStyle = '#fff'; ctx.strokeStyle = ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(x + (ex === 'disgust' ? 3 : 0), y + (ex === 'sad' || ex === 'embarrassed' ? 3 : 1), ex === 'scared' ? 5 : 7, 0, Math.PI * 2); ctx.fill();
  };
  const brow = (x, y, tilt) => { ctx.strokeStyle = ink; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x - 10, y + tilt); ctx.lineTo(x + 10, y - tilt); ctx.stroke(); };
  const ey = 52; if (eyes === 1) eye(64, ey); else if (eyes >= 3) { eye(36, ey + 4); eye(64, ey - 8); eye(92, ey + 4); } else { eye(42, ey); eye(86, ey); }
  const bt = { angry: 6, sad: -5, scared: -2, disgust: 4, embarrassed: -4 }[ex];
  if (bt != null) { const by = ex === 'scared' ? ey - 24 : ey - 19; brow(42, by, bt); brow(86, by, -bt); }
  if (ex === 'embarrassed' || ex === 'laugh') { ctx.fillStyle = 'rgba(235,90,110,0.55)'; [[30, 74], [98, 74]].forEach(([x, y]) => { ctx.beginPath(); ctx.ellipse(x, y, 11, 6, 0, 0, Math.PI * 2); ctx.fill(); }); }
  ctx.strokeStyle = ink; ctx.fillStyle = '#5a1e1e'; ctx.lineWidth = 7; ctx.beginPath(); const mx = 64, my = 88;
  switch (ex) {
    case 'happy': ctx.arc(mx, my - 8, 16, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); break;
    case 'laugh': ctx.moveTo(mx - 18, my - 6); ctx.quadraticCurveTo(mx, my + 26, mx + 18, my - 6); ctx.closePath(); ctx.fill(); ctx.stroke(); break;
    case 'sad': ctx.arc(mx, my + 12, 14, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke(); break;
    case 'angry': ctx.rect(mx - 14, my - 4, 28, 10); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(mx - 14, my + 1); ctx.lineTo(mx + 14, my + 1); ctx.lineWidth = 2; ctx.stroke(); break;
    case 'scared': ctx.ellipse(mx, my + 2, 8, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); break;
    case 'disgust': ctx.moveTo(mx - 16, my); ctx.quadraticCurveTo(mx - 8, my - 8, mx, my); ctx.quadraticCurveTo(mx + 8, my + 8, mx + 16, my); ctx.stroke(); ctx.fillStyle = '#d86a7a'; ctx.beginPath(); ctx.ellipse(mx + 6, my + 6, 5, 6, 0, 0, Math.PI * 2); ctx.fill(); break;
    case 'embarrassed': ctx.moveTo(mx - 12, my); for (let i = 0; i < 4; i++) ctx.lineTo(mx - 12 + (i + 1) * 6, my + (i % 2 ? 0 : 4)); ctx.stroke(); break;
    case 'talk': ctx.ellipse(mx, my, 10, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); break;
    case 'talk2': ctx.ellipse(mx, my, 9, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); break;
    case 'sleep': ctx.arc(mx, my, 4, 0, Math.PI * 2); ctx.stroke(); break;
    case 'dead': ctx.moveTo(mx - 12, my + 2); ctx.lineTo(mx + 12, my + 2); ctx.stroke(); break;
    default: ctx.moveTo(mx - 9, my); ctx.lineTo(mx + 9, my); ctx.stroke();
  }
}
function setFace(P, ex, blink) { if (!P.face) return; const k = ex + (blink ? '-b' : ''); if (P.faceKey === k) return; P.faceKey = k; drawFace(P.face.ctx, ex, blink, P.eyes || 2); P.face.tex.needsUpdate = true; }
function makePerson(o) {
  const L = o.look || {}; const B = BUILDS[L.build] || BUILDS.mid; const W = PROTO.on ? B.w : 1;
  const root = new THREE.Group(); root.userData.person = true; const pose = new THREE.Group(); root.add(pose);
  const MM = PROTO.on ? PM : M; const mk = PROTO.on ? pmesh : mesh;
  const skin = MM(o.skin || 0xe0ac69), shirt = MM(o.shirt || 0x7fb3d5), pants = MM(o.pants || 0xc2a878), hairM = MM(o.hair || 0x4a3020);
  const top = PROTO.on ? (L.top || 'tshirt') : 'long', bottom = PROTO.on ? (L.bottom || 'trousers') : 'trousers';
  const hips = new THREE.Group(); hips.position.y = 0.62; pose.add(hips);
  const legL = new THREE.Group(), legR = new THREE.Group(); legL.position.set(-0.12 * W, 0, 0); legR.position.set(0.12 * W, 0, 0); hips.add(legL, legR);
  [legL, legR].forEach((l) => {
    if (bottom === 'shorts' || bottom === 'skirt') { const up = mk(new THREE.CylinderGeometry(0.085 * W, 0.08 * W, 0.26, 7), bottom === 'skirt' ? skin : pants); up.position.y = -0.13; l.add(up); const lo = mk(new THREE.CylinderGeometry(0.07 * W, 0.065 * W, 0.38, 7), skin); lo.position.y = -0.43; l.add(lo); }
    else { const m = mk(new THREE.CylinderGeometry(0.08 * W, 0.07 * W, 0.62, 7), pants); m.position.y = -0.31; l.add(m); }
    const f = mk(new THREE.BoxGeometry(0.13, 0.07, 0.23), PROTO.on ? MM(L.shoes || 0x3a2a20) : skin); f.position.set(0, -0.6, 0.05); l.add(f);
  });
  const torso = new THREE.Group(); hips.add(torso); if (PROTO.on) torso.scale.set(W, B.h, W);
  { const b = mk(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 9), shirt); b.position.y = 0.31; torso.add(b);
    if (PROTO.on && B.belly) { const bl = mk(new THREE.SphereGeometry(0.19, 10, 8), shirt); bl.scale.set(1, 0.9, 0.9); bl.position.set(0, 0.2, 0.06); torso.add(bl); }
    if (PROTO.on && bottom === 'skirt') { const sk = mk(new THREE.CylinderGeometry(0.19, 0.3, 0.36, 10), pants); sk.position.y = -0.1; torso.add(sk); }
    if (PROTO.on && top === 'jacket') { const sf = mk(new THREE.BoxGeometry(0.12, 0.55, 0.02), MM(0xf4f1ea)); sf.position.set(0, 0.32, 0.185); torso.add(sf); }
    if (PROTO.on && L.acc === 'tie') { const t = mk(new THREE.BoxGeometry(0.06, 0.34, 0.02), MM(0xb3242a)); t.position.set(0, 0.38, 0.2); torso.add(t); }
    if (PROTO.on && L.acc === 'necklace') { const n = mk(new THREE.TorusGeometry(0.15, 0.015, 5, 14), MM(0xe5c04a)); n.rotation.x = Math.PI / 2 - 0.3; n.position.set(0, 0.58, 0.03); torso.add(n); }
    if (PROTO.on && L.acc === 'scarf') { const n = mk(new THREE.TorusGeometry(0.14, 0.05, 6, 12), MM(L.accColor || 0xd2483a)); n.rotation.x = Math.PI / 2; n.position.set(0, 0.6, 0); torso.add(n); }
    if (PROTO.on && L.acc === 'backpack') { const n = mk(new THREE.BoxGeometry(0.3, 0.36, 0.16), MM(L.accColor || 0x3a6a4a)); n.position.set(0, 0.36, -0.24); torso.add(n); } }
  const head = new THREE.Group(); head.position.y = PROTO.on ? 0.92 : 0.84; torso.add(head); if (PROTO.on) head.scale.set(HEAD_SCALE / W, HEAD_SCALE / B.h, HEAD_SCALE / W);
  let face = null;
  { const h = mk(new THREE.SphereGeometry(0.19, 14, 12), skin); head.add(h);
    const hs = PROTO.on ? (L.hair || 'short') : (o.longHair ? 'long' : 'short');
    const cap = (r = 0.2, th = Math.PI / 2.2) => { const c = mk(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, th), hairM); c.position.y = 0.02; c.rotation.x = -0.25; head.add(c); return c; };
    if (hs !== 'bald' && hs !== 'mohawk') cap();
    if (hs === 'long') { const lh = mk(new THREE.CylinderGeometry(0.15, 0.17, 0.3, 10), hairM); lh.scale.z = 0.7; lh.position.set(0, -0.08, -0.08); head.add(lh); }
    if (hs === 'bun') { const bn = mk(new THREE.SphereGeometry(0.08, 8, 6), hairM); bn.position.set(0, 0.17, -0.12); head.add(bn); }
    if (hs === 'ponytail') { const pt = mk(new THREE.CylinderGeometry(0.05, 0.03, 0.28, 6), hairM); pt.position.set(0, -0.02, -0.22); pt.rotation.x = 0.5; head.add(pt); }
    if (hs === 'curly') [[0, 0.17, 0], [0.11, 0.13, 0.03], [-0.11, 0.13, 0.03], [0.08, 0.14, -0.1], [-0.08, 0.14, -0.1], [0, 0.12, -0.15], [0.15, 0.04, -0.05], [-0.15, 0.04, -0.05]].forEach(([x, y, z]) => { const c = mk(new THREE.SphereGeometry(0.075, 7, 5), hairM); c.position.set(x, y, z); head.add(c); });
    if (hs === 'mohawk') { const mh = mk(new THREE.BoxGeometry(0.05, 0.12, 0.3), hairM); mh.position.set(0, 0.2, -0.02); head.add(mh); }
    if (PROTO.on) {
      const hatC = MM(L.hatColor || 0x2f5d8a);
      if (L.hat === 'cap') { const c = mk(new THREE.SphereGeometry(0.205, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.3), hatC); c.position.y = 0.03; head.add(c); const v = mk(new THREE.BoxGeometry(0.22, 0.02, 0.14), hatC); v.position.set(0, 0.07, 0.2); head.add(v); }
      if (L.hat === 'straw') { const br = mk(new THREE.CylinderGeometry(0.36, 0.36, 0.025, 16), MM(0xe2c77a)); br.position.y = 0.1; head.add(br); const cr = mk(new THREE.CylinderGeometry(0.15, 0.18, 0.15, 12), MM(0xe2c77a)); cr.position.y = 0.18; head.add(cr); const bd = mk(new THREE.CylinderGeometry(0.182, 0.182, 0.04, 12), MM(0x9a3a2a)); bd.position.y = 0.12; head.add(bd); }
      if (L.hat === 'beanie') { const c = mk(new THREE.SphereGeometry(0.21, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), hatC); c.position.y = 0.04; head.add(c); const pm = mk(new THREE.SphereGeometry(0.05, 6, 5), hatC); pm.position.y = 0.26; head.add(pm); }
      if (L.hat === 'bandana') { const c = mk(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 12), hatC); c.position.y = 0.08; head.add(c); }
      if (L.hat === 'foil') { const c = mk(new THREE.ConeGeometry(0.15, 0.24, 6), new THREE.MeshPhongMaterial({ color: 0xd8dde2, shininess: 120, specular: 0xffffff, flatShading: true })); c.position.y = 0.24; head.add(c); }
      if (L.glasses) { const gm = MM(0x151515); [-0.075, 0.075].forEach((x) => { const r = mk(new THREE.TorusGeometry(0.048, 0.01, 5, 12), gm, false); r.position.set(x, 0.035, 0.19); head.add(r); }); const br = mk(new THREE.BoxGeometry(0.05, 0.01, 0.01), gm, false); br.position.set(0, 0.04, 0.2); head.add(br); }
      const cv = document.createElement('canvas'); cv.width = cv.height = FACE_PX; const tex = new THREE.CanvasTexture(cv);
      const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); fp.position.set(0, 0.005, 0.205); fp.rotation.x = -0.15; head.add(fp); // just in front of the head sphere (radius 0.19), tipped up toward the usual camera // just in front of the head sphere (radius 0.19)
      face = { ctx: cv.getContext('2d'), tex, mesh: fp };
    } else [-0.07, 0.07].forEach((x) => { const e = mesh(new THREE.SphereGeometry(0.025, 5, 4), M(0x222222), false); e.position.set(x, 0.03, 0.17); head.add(e); }); }
  const beard = mk(new THREE.ConeGeometry(0.14, 0.2, 7), hairM); beard.rotation.x = Math.PI; beard.position.set(0, -0.12, 0.09); head.add(beard); beard.visible = !!o.beard;
  const armL = new THREE.Group(), armR = new THREE.Group(); armL.position.set(-0.27, 0.56, 0); armR.position.set(0.27, 0.56, 0); torso.add(armL, armR);
  [armL, armR].forEach((a) => {
    if (top === 'tank' || top === 'tshirt') { if (top === 'tshirt') { const sl = mk(new THREE.CylinderGeometry(0.075, 0.07, 0.2, 7), shirt); sl.position.y = -0.1; a.add(sl); } const lo = mk(new THREE.CylinderGeometry(0.058, 0.052, top === 'tank' ? 0.56 : 0.38, 7), skin); lo.position.y = top === 'tank' ? -0.28 : -0.38; a.add(lo); }
    else { const m = mk(new THREE.CylinderGeometry(0.065, 0.058, 0.56, 7), shirt); m.position.y = -0.28; a.add(m); }
    const hnd = mk(new THREE.SphereGeometry(0.07, 7, 6), skin); hnd.position.y = -0.58; a.add(hnd);
  });
  /* non-human bodies (an alien, a robot, a creature): skin of any colour, more heads, legs and arms, antennae, a tail */
  const extraLegs = [], extraArms = [], extraHeads = [];
  if (PROTO.on && L.body) {
    const nb = L.body; const nLegs = Math.max(1, Math.min(6, nb.legs || 2)), nArms = Math.max(0, Math.min(6, nb.arms == null ? 2 : nb.arms)), nHeads = Math.max(1, Math.min(4, nb.heads || 1));
    if (nLegs === 1) { legL.position.x = 0; legR.visible = false; }
    if (nLegs >= 3) { legL.position.x = -0.18 * W; legR.position.x = 0.18 * W; }
    for (let i = 2; i < nLegs; i++) { const lg = legL.clone(); lg.position.set(nLegs === 3 ? 0 : (i % 2 ? 1 : -1) * 0.07 * (i - 1), 0, nLegs === 3 ? 0.02 : -0.12 * (i - 1)); hips.add(lg); extraLegs.push(lg); }
    if (nArms < 2) { armR.visible = nArms > 0; armL.visible = false; }
    for (let i = 2; i < nArms; i++) { const ar = (i % 2 ? armR : armL).clone(); ar.position.y = 0.56 - 0.16 * Math.ceil((i - 1) / 2); torso.add(ar); extraArms.push(ar); }
    if (nHeads > 1) { head.position.x = -0.17 * (nHeads - 1) / 2 * 1.4; for (let i = 1; i < nHeads; i++) { const hd = head.clone(); hd.position.x = head.position.x + i * 0.34; torso.add(hd); extraHeads.push(hd); } }
    const hm = MM(nb.detail || o.skin || 0x3a6ad8);
    if (nb.antennae) [head, ...extraHeads].forEach((h) => [-0.08, 0.08].forEach((x) => { const st = mk(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5), hm); st.position.set(x, 0.27, 0); st.rotation.z = x * -3; h.add(st); const tip = mk(new THREE.SphereGeometry(0.04, 7, 6), hm); tip.position.set(x * 1.8, 0.38, 0); h.add(tip); }));
    if (nb.tail) { const tl = mk(new THREE.CylinderGeometry(0.05, 0.015, 0.7, 6), hm); tl.position.set(0, 0.0, -0.3); tl.rotation.x = -1.0; hips.add(tl); }
    if (nb.height) root.userData.heightScale = Math.max(0.5, Math.min(2.5, nb.height));
  }
  const handR = new THREE.Object3D(); handR.position.y = -0.58; armR.add(handR);
  const axe = makeAxe(); axe.rotation.x = Math.PI / 2; axe.position.set(0, 0, 0.05); axe.scale.setScalar(0.9); handR.add(axe);
  const rod = makeRod(); rod.rotation.x = 1.95; handR.add(rod); // with the fishing arm (-1.0) the rod leans ~50° forward, toward the water
  { const tip = new THREE.Group(); tip.position.y = 2.3; tip.rotation.x = -0.95; rod.add(tip); const line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 2.2, 3), new THREE.MeshBasicMaterial({ color: 0xe8e8e8 })); line.position.y = -1.1; tip.add(line); const bob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff5a1f })); bob.position.y = -2.2; tip.add(bob); }
  const spear = makeSpear(); spear.rotation.x = Math.PI / 2 - 0.3; handR.add(spear);
  const book = new THREE.Group(); { const b = mesh(new THREE.BoxGeometry(0.28, 0.02, 0.2), M(0x6d3b1f)); book.add(b); const pg = mesh(new THREE.BoxGeometry(0.26, 0.025, 0.18), M(0xfbf6e6)); pg.position.y = 0.005; book.add(pg); }
  book.position.set(0, 0.42, 0.38); torso.add(book);
  root.scale.setScalar(o.scale || 1.35); if (root.userData.heightScale) root.scale.y *= root.userData.heightScale;
  scene.add(root);
  return { root, pose, hips, torso, head, legL, legR, armL, armR, axe, rod, spear, book, beard, shirtMat: shirt, skinMat: skin, face, eyes: L.body && L.body.eyes ? Math.max(1, Math.min(3, L.body.eyes)) : 2, blinkAt: performance.now() + Math.random() * 4000, extraLegs, extraArms, extraHeads };
}
function posePerson(P, anim, ph) {
  const { pose, hips, torso, head, legL, legR, armL, armR } = P;
  pose.rotation.set(0, 0, 0); pose.position.set(0, 0, 0); hips.position.y = 0.62; torso.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
  legL.rotation.set(0, 0, 0); legR.rotation.set(0, 0, 0); armL.rotation.set(0, 0, 0); armR.rotation.set(0, 0, 0);
  P.axe.visible = false; P.rod.visible = false; P.spear.visible = false; P.book.visible = false;
  const sit = () => { hips.position.y = 0.2; legL.rotation.x = -Math.PI / 2; legR.rotation.x = -Math.PI / 2; };
  const kneel = () => { hips.position.y = 0.36; legL.rotation.x = -1.2; legR.rotation.x = 0.4; };
  switch (anim) {
    case 'walk': { const w = Math.sin(ph * 9); legL.rotation.x = w * 0.6; legR.rotation.x = -w * 0.6; armL.rotation.x = -w * 0.5; armR.rotation.x = w * 0.5; pose.position.y = Math.abs(Math.cos(ph * 9)) * 0.04; break; }
    case 'drink': kneel(); torso.rotation.x = 0.9; armL.rotation.x = -1.2; armR.rotation.x = -1.2; head.rotation.x = 0.3 + Math.sin(ph * 3) * 0.1; break;
    case 'dig': kneel(); torso.rotation.x = 0.7; armR.rotation.x = -1.3 + Math.sin(ph * 6) * 0.4; armL.rotation.x = -1.1; break;
    case 'read': sit(); P.book.visible = true; armL.rotation.x = -1.1; armR.rotation.x = -1.1; head.rotation.x = 0.35; break;
    case 'write': sit(); P.book.visible = true; armL.rotation.x = -1.1; armR.rotation.x = -1.2 + Math.sin(ph * 10) * 0.08; armR.rotation.z = 0.25 + Math.sin(ph * 7) * 0.08; head.rotation.x = 0.4; break;
    case 'fish': sit(); P.rod.visible = true; armR.rotation.x = -1.0 + Math.sin(ph * 1.5) * 0.05; armL.rotation.x = -0.9; break;
    case 'spear': P.spear.visible = true; armR.rotation.x = -2.2 + Math.max(0, Math.sin(ph * 4)) * 1.4; torso.rotation.x = 0.3; break;
    case 'chop': P.axe.visible = true; armR.rotation.x = -1.6 - Math.sin(ph * 7) * 1.0; armL.rotation.x = -0.4; torso.rotation.x = 0.1 + Math.max(0, Math.sin(ph * 7)) * 0.15; break;
    case 'reach': legL.rotation.x = 0; pose.position.y = 0.05 + Math.abs(Math.sin(ph * 2)) * 0.05; armL.rotation.x = -2.9; armR.rotation.x = -2.6 + Math.sin(ph * 5) * 0.25; head.rotation.x = -0.5; break; // bare hands: an axe held up read as a flag
    case 'chopLow': P.axe.visible = true; torso.rotation.x = 0.55 + Math.max(0, Math.sin(ph * 6)) * 0.25; armR.rotation.x = -2.4 + (Math.sin(ph * 6) + 1) * 1.1; armL.rotation.x = -1.2 + (Math.sin(ph * 6) + 1) * 0.4; legL.rotation.x = -0.25; legR.rotation.x = 0.25; break;
    case 'build': kneel(); torso.rotation.x = 0.45; armR.rotation.x = -1.8 + Math.abs(Math.sin(ph * 7)) * 0.9; armL.rotation.x = -1.0; P.axe.visible = true; break;
    case 'carve': armR.rotation.x = -1.5 + Math.sin(ph * 9) * 0.12; armR.rotation.z = 0.2; armL.rotation.x = -1.3; torso.rotation.x = 0.1; break;
    case 'swim': pose.rotation.x = -1.35; pose.position.y = 0.15; armL.rotation.x = -2.6 + Math.sin(ph * 5) * 1.6; armR.rotation.x = -2.6 + Math.sin(ph * 5 + Math.PI) * 1.6; legL.rotation.x = Math.sin(ph * 8) * 0.4; legR.rotation.x = -Math.sin(ph * 8) * 0.4; break;
    case 'pray': kneel(); torso.rotation.x = 0.25; armL.rotation.x = -1.4; armR.rotation.x = -1.4; armL.rotation.z = -0.25; armR.rotation.z = 0.25; head.rotation.x = 0.35; break;
    case 'run': { const w = Math.sin(ph * 14); legL.rotation.x = w * 0.9; legR.rotation.x = -w * 0.9; armL.rotation.x = -w * 0.8; armR.rotation.x = w * 0.8; torso.rotation.x = 0.2; pose.position.y = Math.abs(Math.cos(ph * 14)) * 0.08; break; }
    case 'firemake': kneel(); torso.rotation.x = 0.6; armL.rotation.x = -1.2 + Math.sin(ph * 14) * 0.25; armR.rotation.x = -1.2 - Math.sin(ph * 14) * 0.25; break;
    case 'talk': sit(); armR.rotation.x = -0.9 + Math.sin(ph * 4) * 0.3; armL.rotation.x = -0.6; head.rotation.y = Math.sin(ph * 2) * 0.2; break;
    case 'talkstand': armR.rotation.x = -0.7 + Math.sin(ph * 4) * 0.3; armR.rotation.z = 0.3; head.rotation.y = Math.sin(ph * 2) * 0.15; break;
    case 'eat': sit(); armR.rotation.x = -2.3 + Math.abs(Math.sin(ph * 4)) * 0.6; armR.rotation.z = 0.3; break;
    case 'sick': pose.rotation.z = Math.PI / 2; pose.position.y = 0.2; legL.rotation.x = -1.0; legR.rotation.x = -1.1; armL.rotation.x = -1.2; armR.rotation.x = -1.2; break;
    case 'sleep': pose.rotation.x = -Math.PI / 2; pose.position.y = 0.22; pose.position.z = 0.6; torso.rotation.x = Math.sin(ph * 2) * 0.02; break;
    case 'dead': pose.rotation.x = -Math.PI / 2; pose.position.y = 0.2; pose.position.z = 0.6; armL.rotation.z = -0.5; armR.rotation.z = 0.4; break;
    case 'laugh': torso.rotation.x = -0.15 + Math.abs(Math.sin(ph * 12)) * 0.12; head.rotation.x = -0.3; armL.rotation.x = -0.5; armR.rotation.x = -0.5; armL.rotation.z = -0.3; armR.rotation.z = 0.3; pose.position.y = Math.abs(Math.sin(ph * 12)) * 0.03; break;
    case 'scratch': armR.rotation.x = -2.7; armR.rotation.z = 0.5 + Math.sin(ph * 14) * 0.12; head.rotation.z = 0.15; head.rotation.x = 0.1; break;
    case 'jump': { const j = Math.abs(Math.sin(ph * 5)); pose.position.y = j * 0.45; armL.rotation.z = -2.7; armR.rotation.z = 2.7; legL.rotation.x = -j * 0.5; legR.rotation.x = -j * 0.5; break; }
    case 'fists': armL.rotation.x = -2.6 + Math.sin(ph * 9) * 0.3; armR.rotation.x = -2.6 - Math.sin(ph * 9) * 0.3; head.rotation.x = -0.35; torso.rotation.x = -0.1; break;
    case 'slump': sit(); torso.rotation.x = 0.75; head.rotation.x = 0.55; armL.rotation.x = -0.6; armR.rotation.x = -0.6; pose.position.y = Math.sin(ph * 1.2) * 0.01; break;
    case 'shrug': { const k = Math.max(0, Math.sin(ph * 4)); armL.rotation.z = -0.6 - k * 0.5; armR.rotation.z = 0.6 + k * 0.5; armL.rotation.x = -0.9; armR.rotation.x = -0.9; head.rotation.z = k * 0.2; break; }
    case 'clap': { const k = Math.sin(ph * 16); armL.rotation.x = -1.4; armR.rotation.x = -1.4; armL.rotation.z = -0.5 + k * 0.35; armR.rotation.z = 0.5 - k * 0.35; break; }
    case 'wave': armL.rotation.z = -2.6 + Math.sin(ph * 10) * 0.35; armR.rotation.z = 2.6 - Math.sin(ph * 10) * 0.35; break;
    case 'cry': sit(); torso.rotation.x = 0.6; armL.rotation.x = -2.2; armR.rotation.x = -2.2; head.rotation.x = 0.5 + Math.sin(ph * 5) * 0.05; break;
    case 'dance': armL.rotation.z = -1.6 + Math.sin(ph * 6) * 0.8; armR.rotation.z = 1.6 + Math.sin(ph * 6 + 1) * 0.8; pose.rotation.y = Math.sin(ph * 3) * 0.6; pose.position.y = Math.abs(Math.sin(ph * 6)) * 0.12; break;
    case 'play': { const w = Math.sin(ph * 6); legR.rotation.x = Math.max(-1.2, w * 1.0); legL.rotation.x = -w * 0.3; armL.rotation.x = w * 0.4; armR.rotation.x = -w * 0.4; break; }
    case 'swing': { const sw = Math.sin(ph * 2.6); hips.position.y = 0.78; legL.rotation.x = -1.3 + sw * 0.35; legR.rotation.x = -1.3 + sw * 0.35; armL.rotation.x = -2.7; armR.rotation.x = -2.7; pose.position.z = sw * 0.45; pose.position.y = (1 - Math.cos(sw * 0.6)) * 0.4; torso.rotation.x = -sw * 0.25; break; }
    case 'cards': sit(); torso.rotation.x = 0.35; armL.rotation.x = -1.0; armR.rotation.x = -1.0 + Math.max(0, Math.sin(ph * 2.2)) * 0.5; armR.rotation.z = Math.sin(ph * 1.1) * 0.25; head.rotation.x = 0.4; break;
    case 'strum': sit(); armL.rotation.x = -1.1; armL.rotation.z = 0.5; armR.rotation.x = -0.9 + Math.sin(ph * 10) * 0.15; head.rotation.z = Math.sin(ph * 2) * 0.12; break;
    case 'sit': sit(); armL.rotation.x = -0.4; armR.rotation.x = -0.4; head.rotation.y = Math.sin(ph * 0.6) * 0.3; break;
    case 'look': head.rotation.y = Math.sin(ph * 1.2) * 0.7; torso.rotation.y = Math.sin(ph * 1.2) * 0.15; break;
    case 'think': armR.rotation.x = -2.0; armR.rotation.z = 0.5; head.rotation.x = 0.15; break;
    default: torso.rotation.x = Math.sin(ph * 2) * 0.02; head.rotation.y = Math.sin(ph * 0.8) * 0.3;
  }
  // extra limbs and heads of non-human bodies follow the main ones (alternating, so a third leg steps with the gait)
  if (P.extraLegs) P.extraLegs.forEach((l, i) => { l.rotation.copy((i % 2 ? legR : legL).rotation); l.rotation.x *= -1; });
  if (P.extraArms) P.extraArms.forEach((a, i) => { a.rotation.copy((i % 2 ? armR : armL).rotation); a.rotation.x *= -0.7; });
  if (P.extraHeads) P.extraHeads.forEach((h, i) => { h.rotation.copy(head.rotation); h.rotation.y += (i % 2 ? -0.35 : 0.35); });
}

window.SC = {
  THREE, scene, camera, controls, renderer, hemi, sun, moon, groundH, at, LOC, M, mesh,
  updateSea, seaMat, glowSparks, bakeMerge, bigX, extraPalms, palms, palmA, palmB, palmC, springC, crate, crateAxe, crateRod, crateSpear,
  campFire, fireC, woodLogs, hillPile, bonfire, smoke, smokePuffs, shelter, shL, bed, raft, raftLogs, sosStones,
  bushes, pond, ball, ballMatPlain, ballMatFace, ship, stars, clouds, rain, rainGeo, RAIN_N, gulls, pelican, pelicanPerch, dolphins,
  dog, crabs, shark, bottle, makeLabel, makeSandText, makeCustomObject, PROTO, setFace, makeEffect, updateEffect, settleEffect, removeEffect, setWetness, animateBug, isBugName, makeGrave, makePerson, posePerson,
};
})();
