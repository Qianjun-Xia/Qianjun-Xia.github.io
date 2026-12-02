/*
 * The room behind the vortex: a bedroom cut open on two sides, adrift among
 * the stars. Everything is built here from primitives — there are no model
 * or image files — so the whole scene is this file plus three.js.
 *
 * Layout, in metres. The floor is centred on the origin; the back wall is at
 * -z and the left wall at -x, and the camera looks in from the open corner.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createCat } from "./hideaway-cat.js";
import { createPerson } from "./hideaway-person.js";
import { buildHome } from "./hideaway-homes.js";

const canvas = document.getElementById("scene");
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer;
try {
  // No antialiasing here: the scene is drawn into the composer's own multisampled target, and only a flat picture reaches the canvas.
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
} catch (e) {
  canvas.hidden = true;
  document.getElementById("fallback").hidden = false;
  document.documentElement.classList.add("is-ready");
  throw e;
}

// One and a half device pixels to the CSS pixel is the most that is drawn. On a dense
// screen that is a little over half the work of two, and with multisampling it is hard to tell apart.
const PX = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(PX);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;      // redrawn every other frame, from the render loop
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 3000);

// A fixed seed, so the books and stars are the same on every visit.
let seed = 20261130;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rand() * (b - a);
const pick = (list) => list[Math.floor(rand() * list.length)];

// ------------------------------------------------------------------ palette

const C = {
  wall: 0x464d8a, wallTrim: 0x5b63a6, floor: 0x9a6a50, slab: 0x2a2d55,
  wood: 0x7a5340, woodDark: 0x4d3429, cream: 0xf1e6d2, linen: 0xd9cbe8,
  blanket: 0x3f7f8f, rose: 0xc9788a, amber: 0xffb46b, teal: 0x5fcfc0,
  metal: 0xb9bfd6, dark: 0x1c1f3a, leaf: 0x4fae8e, pot: 0xd08a63,
  books: [0xc9788a, 0x5fcfc0, 0xf1c27d, 0x7f8de0, 0xe9e2f5, 0x3f7f8f, 0xd08a63, 0x9a7fd1]
};

// ------------------------------------------------------------------ helpers

// Most of the room is matt: cloth, wood, plaster. Those are lit as plain
// diffuse surfaces, which costs a fraction of the full treatment for each of
// the lights; only what is smooth or metal enough to catch a highlight gets that.
function mat(color, o = {}) {
  const { roughness = 0.82, metalness = 0, ...rest } = o;
  if (metalness > 0 || roughness < 0.6) return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...rest });
  return new THREE.MeshLambertMaterial({ color, ...rest });
}
const glow = (color, intensity = 2) =>
  new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 });

function add(parent, geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
// A box with softened edges. Almost everything in the room is one of these.
// An edge rounded by less than a centimetre is not seen, so it is left square;
// a square box is twelve triangles where a rounded one is three hundred.
function box(parent, w, h, d, material, x, y, z, r = 0.025) {
  const rad = Math.min(r, w / 2, h / 2, d / 2) * 0.98;
  return add(parent, rad < 0.012 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, rad), material, x, y, z);
}
const cyl = (parent, rt, rb, h, material, x, y, z, seg = 24) =>
  add(parent, new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z);
const ball = (parent, r, material, x, y, z) =>
  add(parent, r < 0.06 ? new THREE.SphereGeometry(r, 12, 8) : r < 0.2 ? new THREE.SphereGeometry(r, 20, 14) : new THREE.SphereGeometry(r, 28, 20), material, x, y, z);

// Many small still things drawn as one: the meshes are replaced by a single
// mesh holding all of them, each keeping its own colour.
function fuse(parent, meshes) {
  if (meshes.length < 2) return;
  let nv = 0, ni = 0;
  for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  const v = new THREE.Vector3(), n3 = new THREE.Matrix3();
  let vo = 0, io = 0;
  for (const m of meshes) {
    m.updateMatrix();
    n3.getNormalMatrix(m.matrix);
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, c = m.material.color;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrix).toArray(pos, (vo + i) * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize().toArray(nor, (vo + i) * 3);
      c.toArray(col, (vo + i) * 3);
    }
    const ix = m.geometry.index.array;
    for (let i = 0; i < ix.length; i++) idx[io + i] = ix[i] + vo;
    vo += p.count;
    io += ix.length;
    parent.remove(m);
    m.geometry.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return add(parent, g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function paint(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------ the sky

// Deep at the zenith, a little violet toward the horizon.
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(200, 32, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      low: { value: new THREE.Color(0.060, 0.035, 0.110) },
      mid: { value: new THREE.Color(0.022, 0.030, 0.085) },
      high: { value: new THREE.Color(0.008, 0.012, 0.040) }
    },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 vP;
      uniform vec3 low, mid, high;
      void main() {
        float h = vP.y * 0.5 + 0.5;
        vec3 c = mix(low, mid, smoothstep(0.0, 0.5, h));
        c = mix(c, high, smoothstep(0.45, 1.0, h));
        gl_FragColor = vec4(c, 1.0);
      }`
  })
);
scene.add(sky);
sky.scale.setScalar(6);        // far enough out that other homes are always in front of it
const MY_SKY = { low: sky.material.uniforms.low.value.clone(), mid: sky.material.uniforms.mid.value.clone(), high: sky.material.uniforms.high.value.clone() };

// Stars are points that breathe a little, each at its own pace.
const starMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPx: { value: PX } },
  vertexShader: `
    attribute float aSize; attribute float aPhase; attribute vec3 aColor;
    uniform float uTime; uniform float uPx;
    varying vec3 vC; varying float vT;
    void main() {
      vC = aColor;
      vT = 0.72 + 0.28 * sin(uTime * (0.5 + aPhase * 1.9) + aPhase * 60.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uPx * (0.85 + 0.15 * vT);
    }`,
  fragmentShader: `
    varying vec3 vC; varying float vT;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = pow(smoothstep(0.5, 0.0, d), 2.4);
      gl_FragColor = vec4(vC * vT * 1.7, a);
    }`
});

function starField(count, place, sizeLo, sizeHi) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const size = new Float32Array(count), phase = new Float32Array(count);
  const tints = [[1, 1, 1], [0.78, 0.86, 1], [1, 0.9, 0.78], [0.86, 0.8, 1]];
  for (let i = 0; i < count; i++) {
    const v = place();
    pos.set([v.x, v.y, v.z], i * 3);
    const t = pick(tints), b = rr(0.45, 1);
    col.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
    size[i] = sizeLo + Math.pow(rand(), 5) * (sizeHi - sizeLo);
    phase[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  const p = new THREE.Points(g, starMat);
  p.frustumCulled = false;
  return p;
}

const onSphere = (r) => () => {
  const u = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return new THREE.Vector3(s * Math.cos(a) * r, u * r, s * Math.sin(a) * r);
};
// The galaxy's own band: stars crowded toward one tilted great circle.
const bandTilt = new THREE.Euler(0.5, 0.3, 0.9);
const onBand = (r) => () => {
  const a = rand() * Math.PI * 2;
  const off = (rand() + rand() + rand() - 1.5) * 0.3;
  return new THREE.Vector3(Math.cos(a) * r, Math.sin(off) * r, Math.sin(a) * r).applyEuler(bandTilt);
};

const heavens = new THREE.Group();
heavens.add(starField(3200, onSphere(150), 1.6, 10));
heavens.add(starField(5200, onBand(150), 1.2, 5));
scene.add(heavens);
heavens.scale.setScalar(6);

// Faint coloured clouds along the band, far behind everything.
function cloud(color, x, y, z, s, opacity) {
  const tex = paint(256, 256, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.4, "rgba(255,255,255,0.35)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  sp.position.set(x, y, z);
  sp.scale.setScalar(s);
  heavens.add(sp);
}
cloud(0x6a4bd6, -70, 30, -110, 150, 0.3);
cloud(0x2f8fb0, -120, -10, -40, 130, 0.22);
cloud(0xb0507a, -20, 60, -130, 110, 0.12);
cloud(0x3b56c9, -110, 55, 40, 120, 0.12);

// A ringed planet, off beyond the left wall.
const planet = new THREE.Group();
planet.position.set(-66, -10, -30);
planet.rotation.set(0.5, 0, 0.3);
planet.scale.setScalar(0.62);
{
  const bands = paint(256, 256, (g, w, h) => {
    const cols = ["#e7b98a", "#d69a72", "#f0d2a8", "#c9825f", "#e9c79b", "#b9734f", "#f3dcb8"];
    let y = 0;
    while (y < h) {
      const t = 6 + Math.random() * 26;
      g.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      g.fillRect(0, y, w, t + 1);
      y += t;
    }
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(6, 48, 32), new THREE.MeshStandardMaterial({ map: bands, roughness: 1 }));
  planet.add(body);

  const ringTex = paint(256, 8, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const a = 0.15 + 0.6 * Math.abs(Math.sin(x * 0.19)) * Math.abs(Math.sin(x * 0.053 + 1));
      g.fillStyle = "rgba(240,214,176," + a.toFixed(3) + ")";
      g.fillRect(x, 0, 1, h);
    }
  });
  const ringGeo = new THREE.RingGeometry(8, 13.5, 96, 1);
  // Map the texture across the ring's width rather than around it.
  const uv = ringGeo.attributes.uv, p = ringGeo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    uv.setXY(i, (v.length() - 8) / 5.5, 0.5);
  }
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.85
  }));
  ring.rotation.x = Math.PI / 2;
  planet.add(ring);
}
scene.add(planet);

// ------------------------------------------------------------------ the room

const room = new THREE.Group();
scene.add(room);

const W = 5.2, D = 4.4, H = 3.0, T = 0.2;   // floor width, depth, wall height, wall thickness
const X0 = -W / 2, Z0 = -D / 2;

// Floor: planks drawn once and tiled.
const planks = paint(512, 512, (g, w, h) => {
  g.fillStyle = "#a9765a";
  g.fillRect(0, 0, w, h);
  const rows = 8, ph = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -Math.random() * 200;
    while (x < w) {
      const len = 150 + Math.random() * 170;
      const l = 44 + Math.random() * 14;
      g.fillStyle = "hsl(21," + (30 + Math.random() * 10) + "%," + l + "%)";
      g.fillRect(x, r * ph, len, ph);
      g.fillStyle = "rgba(60,35,25,0.55)";
      g.fillRect(x + len - 2, r * ph, 2, ph);
      x += len;
    }
    g.fillStyle = "rgba(60,35,25,0.55)";
    g.fillRect(0, r * ph, w, 2);
  }
});
planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
planks.repeat.set(2.2, 2.2);

box(room, W + T, 0.12, D + T, mat(0xffffff, { map: planks, roughness: 0.7 }), -T / 2, -0.06, -T / 2, 0.02);
box(room, W + T + 0.14, 0.26, D + T + 0.14, mat(C.slab), -T / 2, -0.25, -T / 2, 0.06);
box(room, W - 0.6, 0.2, D - 0.6, mat(0x20224a), -T / 2, -0.46, -T / 2, 0.08);

const wallMat = mat(C.wall, { roughness: 0.95 });
const trimMat = mat(C.wallTrim, { roughness: 0.9 });

// Left wall, whole.
box(room, T, H, D + T, wallMat, X0 - T / 2, H / 2, -T / 2, 0.02);

// Back wall, built around its window.
const WIN = { x: 0.35, y: 1.8, w: 2.4, h: 1.5 };
const winL = WIN.x - WIN.w / 2, winR = WIN.x + WIN.w / 2, winB = WIN.y - WIN.h / 2, winT = WIN.y + WIN.h / 2;
const bz = Z0 - T / 2;
box(room, W, winB, T, wallMat, 0, winB / 2, bz, 0.02);
box(room, W, H - winT, T, wallMat, 0, (H + winT) / 2, bz, 0.02);
box(room, winL - X0, WIN.h, T, wallMat, (winL + X0) / 2, WIN.y, bz, 0.02);
box(room, -X0 - winR, WIN.h, T, wallMat, (winR - X0) / 2, WIN.y, bz, 0.02);

// Skirting, so the walls meet the floor on a line.
box(room, W, 0.1, 0.04, trimMat, 0, 0.05, Z0 + 0.02, 0.01);
box(room, 0.04, 0.1, D, trimMat, X0 + 0.02, 0.05, 0, 0.01);

// Window frame, mullions, sill, and a breath of glass.
{
  const f = mat(C.cream, { roughness: 0.6 });
  box(room, WIN.w + 0.16, 0.08, T + 0.06, f, WIN.x, winT + 0.04, bz);
  box(room, WIN.w + 0.16, 0.08, T + 0.06, f, WIN.x, winB - 0.04, bz);
  box(room, 0.08, WIN.h, T + 0.06, f, winL - 0.04, WIN.y, bz);
  box(room, 0.08, WIN.h, T + 0.06, f, winR + 0.04, WIN.y, bz);
  box(room, 0.05, WIN.h, 0.06, f, WIN.x, WIN.y, bz);
  box(room, WIN.w, 0.05, 0.06, f, WIN.x, WIN.y + 0.25, bz);
  box(room, WIN.w + 0.3, 0.05, 0.3, f, WIN.x, winB - 0.06, Z0 + 0.1);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), new THREE.MeshStandardMaterial({
    color: 0x9fb4ff, transparent: true, opacity: 0.07, roughness: 0.1, metalness: 0.2, depthWrite: false
  }));
  glass.position.set(WIN.x, WIN.y, bz);
  room.add(glass);

  // Curtains, drawn back to either side.
  const cm = mat(C.rose, { roughness: 1 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      box(room, 0.11, WIN.h + 0.35, 0.09, cm, WIN.x + s * (WIN.w / 2 + 0.1 + i * 0.085), WIN.y - 0.02, Z0 + 0.07 + (i % 2) * 0.03, 0.045);
    }
  }
  const rod = cyl(room, 0.018, 0.018, WIN.w + 1.1, mat(C.woodDark), WIN.x, winT + 0.2, Z0 + 0.09, 10);
  rod.rotation.z = Math.PI / 2;
}

// ------------------------------------------------------------------ rug

{
  const tex = paint(512, 512, (g, w) => {
    const rings = ["#d9cbe8", "#c9788a", "#f1e6d2", "#3f7f8f", "#f1e6d2", "#c9788a", "#2f3566"];
    rings.forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(w / 2, w / 2, (w / 2) * (1 - i / rings.length), 0, Math.PI * 2);
      g.fill();
    });
  });
  const rug = add(room, new THREE.CylinderGeometry(1.1, 1.1, 0.03, 64), mat(0xffffff, { map: tex, roughness: 1 }), 0.2, 0.015, 0.75, false);
  rug.receiveShadow = true;
}

// ------------------------------------------------------------------ bed

const bed = new THREE.Group();
bed.position.set(X0 + 0.72, 0, Z0 + 1.12);
room.add(bed);
{
  box(bed, 1.3, 0.3, 2.2, mat(C.wood), 0, 0.17, 0, 0.04);
  box(bed, 1.3, 0.95, 0.09, mat(C.wood), 0, 0.5, -1.08, 0.04);
  box(bed, 1.2, 0.22, 2.08, mat(C.cream, { roughness: 1 }), 0, 0.42, 0.02, 0.09);
  box(bed, 1.25, 0.14, 1.35, mat(C.blanket, { roughness: 1 }), 0, 0.52, 0.4, 0.07);
  box(bed, 1.25, 0.1, 0.24, mat(C.linen, { roughness: 1 }), 0, 0.56, -0.26, 0.05);
  const p1 = box(bed, 0.52, 0.14, 0.36, mat(C.linen, { roughness: 1 }), -0.29, 0.6, -0.76, 0.07);
  const p2 = box(bed, 0.52, 0.14, 0.36, mat(C.rose, { roughness: 1 }), 0.29, 0.6, -0.76, 0.07);
  p1.rotation.set(-0.22, 0.08, 0);
  p2.rotation.set(-0.22, -0.1, 0);
}

// ------------------------------------------------------------------ bedside

const moonLamp = { on: true, x: X0 + 1.72, z: Z0 + 0.32 };
{
  const nx = moonLamp.x, nz = moonLamp.z;
  box(room, 0.48, 0.5, 0.42, mat(C.wood), nx, 0.25, nz, 0.03);
  box(room, 0.4, 0.02, 0.02, mat(C.woodDark), nx, 0.3, nz + 0.21, 0.005);
  cyl(room, 0.07, 0.09, 0.04, mat(C.woodDark), nx, 0.52, nz);
  // A lamp shaped like a small moon.
  moonLamp.shade = ball(room, 0.15, glow(0xffe6b8, 0.85), nx, 0.68, nz);
  moonLamp.shade.castShadow = false;
  const l = new THREE.PointLight(0xffd9a0, 2.2, 5, 2);
  l.position.set(nx, 0.72, nz + 0.05);
  room.add(l);
  moonLamp.light = l;
  moonLamp.toggle = () => {
    moonLamp.on = !moonLamp.on;
    l.intensity = moonLamp.on ? 2.2 : 0;
    moonLamp.shade.material.emissiveIntensity = moonLamp.on ? 0.85 : 0.06;
  };
}

// ------------------------------------------------------------------ desk

const desk = new THREE.Group();
desk.position.set(WIN.x + 0.1, 0, Z0 + 0.42);
room.add(desk);
const DESK_Y = 0.76;
{
  const top = mat(C.wood, { roughness: 0.6 });
  box(desk, 1.9, 0.05, 0.74, top, 0, DESK_Y - 0.025, 0, 0.02);
  for (const [x, z] of [[-0.88, -0.3], [0.88, -0.3], [-0.88, 0.3], [0.88, 0.3]]) {
    box(desk, 0.05, DESK_Y - 0.05, 0.05, mat(C.woodDark), x, (DESK_Y - 0.05) / 2, z, 0.012);
  }
  box(desk, 0.42, 0.34, 0.6, mat(C.woodDark), 0.66, DESK_Y - 0.22, 0, 0.02);

  // Monitor, with something on it.
  const screenTex = paint(512, 320, (g, w, h) => {
    g.fillStyle = "#0c1230";
    g.fillRect(0, 0, w, h);
    const cols = ["#7f8de0", "#5fcfc0", "#ffc98a", "#e58aa0", "#cfd6ff"];
    for (let r = 0; r < 15; r++) {
      let x = 26 + (r % 5 === 0 ? 0 : (r % 3) * 22);
      const y = 24 + r * 19;
      const n = 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const len = 26 + Math.random() * 90;
        g.fillStyle = cols[Math.floor(Math.random() * cols.length)];
        g.globalAlpha = 0.9;
        g.fillRect(x, y, len, 7);
        x += len + 12;
      }
    }
    g.globalAlpha = 1;
  });
  box(desk, 0.9, 0.54, 0.035, mat(C.dark, { roughness: 0.5 }), -0.18, DESK_Y + 0.42, -0.2, 0.012);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 1.25 }));
  scr.position.set(-0.18, DESK_Y + 0.42, -0.181);
  desk.add(scr);
  box(desk, 0.06, 0.2, 0.04, mat(C.dark), -0.18, DESK_Y + 0.1, -0.22, 0.01);
  box(desk, 0.3, 0.02, 0.18, mat(C.dark), -0.18, DESK_Y + 0.01, -0.2, 0.008);
  const sl = new THREE.PointLight(0x8fa6ff, 0.9, 2.6, 2);
  sl.position.set(-0.18, DESK_Y + 0.4, 0.25);
  desk.add(sl);

  box(desk, 0.5, 0.022, 0.17, mat(C.cream, { roughness: 0.6 }), -0.2, DESK_Y + 0.011, 0.14, 0.01);
  box(desk, 0.075, 0.03, 0.11, mat(C.cream, { roughness: 0.5 }), 0.17, DESK_Y + 0.015, 0.15, 0.014);

  // Mug, and a short stack of books.
  cyl(desk, 0.042, 0.038, 0.09, mat(C.rose, { roughness: 0.4 }), -0.6, DESK_Y + 0.045, 0.18);
  let by = DESK_Y;
  [[0.3, 0.045, 0.21, 0x7f8de0, 0.1], [0.27, 0.04, 0.2, 0xf1c27d, -0.16], [0.24, 0.035, 0.17, 0x5fcfc0, 0.24]].forEach(([w, h, d, c, r]) => {
    const b = box(desk, w, h, d, mat(c), -0.72, by + h / 2, -0.14, 0.008);
    b.rotation.y = r;
    by += h;
  });

  // Desk lamp, leaning over the keyboard.
  const lm = mat(C.teal, { roughness: 0.4, metalness: 0.2 });
  cyl(desk, 0.085, 0.095, 0.025, lm, -0.82, DESK_Y + 0.012, 0.2);
  const a1 = cyl(desk, 0.012, 0.012, 0.42, lm, -0.77, DESK_Y + 0.2, 0.2, 8);
  a1.rotation.z = -0.25;
  const a2 = cyl(desk, 0.012, 0.012, 0.36, lm, -0.59, DESK_Y + 0.45, 0.2, 8);
  a2.rotation.z = -1.15;
  const shade = add(desk, new THREE.ConeGeometry(0.1, 0.14, 24, 1, true), mat(C.teal, { roughness: 0.4, side: THREE.DoubleSide }), -0.42, DESK_Y + 0.47, 0.2);
  shade.rotation.z = 0.35;
  ball(desk, 0.035, glow(0xffd9a0, 2.4), -0.43, DESK_Y + 0.44, 0.2).castShadow = false;
  const spot = new THREE.SpotLight(0xffb774, 9, 4.5, 0.85, 0.7, 1.6);
  spot.position.set(-0.43, DESK_Y + 0.44, 0.2);
  spot.target.position.set(-0.25, DESK_Y, 0.25);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.002;
  desk.add(spot, spot.target);
}

// A small arm on the desk, the same one as on the front page, still working.
const arm = { joints: [] };
{
  const body = mat(C.cream, { roughness: 0.45 }), joint = mat(C.amber, { roughness: 0.4 });
  const root = new THREE.Group();
  root.position.set(0.76, DESK_Y, 0.02);
  desk.add(root);
  cyl(root, 0.085, 0.1, 0.05, mat(C.dark, { roughness: 0.5 }), 0, 0.025, 0);
  const yaw = new THREE.Group();
  yaw.position.y = 0.05;
  root.add(yaw);
  cyl(yaw, 0.055, 0.065, 0.07, body, 0, 0.035, 0);

  let parent = yaw, y = 0.09;
  for (const len of [0.24, 0.2, 0.13]) {
    const j = new THREE.Group();
    j.position.y = y;
    parent.add(j);
    const hub = cyl(j, 0.04, 0.04, 0.085, joint, 0, 0, 0, 20);
    hub.rotation.x = Math.PI / 2;
    box(j, 0.05, len, 0.05, body, 0, len / 2, 0, 0.02);
    arm.joints.push(j);
    parent = j;
    y = len;
  }
  for (const s of [-1, 1]) box(parent, 0.014, 0.07, 0.03, mat(C.dark), s * 0.028, 0.16, 0, 0.005);
  arm.yaw = yaw;
}

// ------------------------------------------------------------------ chair

{
  const ch = new THREE.Group();
  ch.position.set(WIN.x - 0.05, 0, Z0 + 1.2);
  ch.rotation.y = 0.35;
  room.add(ch);
  const fabric = mat(0x7f8de0, { roughness: 1 }), frame = mat(C.dark, { roughness: 0.5, metalness: 0.3 });
  box(ch, 0.48, 0.09, 0.46, fabric, 0, 0.5, 0, 0.04);
  const back = box(ch, 0.46, 0.5, 0.08, fabric, 0, 0.84, 0.22, 0.04);
  back.rotation.x = 0.12;
  cyl(ch, 0.025, 0.025, 0.36, frame, 0, 0.28, 0, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = box(ch, 0.3, 0.03, 0.04, frame, Math.cos(a) * 0.14, 0.08, Math.sin(a) * 0.14, 0.012);
    leg.rotation.y = -a;
    ball(ch, 0.03, frame, Math.cos(a) * 0.28, 0.03, Math.sin(a) * 0.28);
  }
}

// ------------------------------------------------------------------ books

function bookRow(parent, x0, x1, y, z, depth) {
  let x = x0;
  const row = [];
  while (x < x1 - 0.07) {
    const w = rr(0.035, 0.075), h = rr(0.2, 0.3);
    if (rand() < 0.12) { x += rr(0.05, 0.14); continue; }
    const b = box(parent, w, h, depth * rr(0.75, 0.95), mat(pick(C.books), { roughness: 0.9 }), x + w / 2, y + h / 2, z, 0.006);
    if (rand() < 0.1) { b.rotation.z = -0.22; b.position.x += 0.02; x += 0.03; }
    x += w + 0.004;
    row.push(b);
  }
  fuse(parent, row);
}

// Tall shelf, right of the window.
{
  const sx = -X0 - 0.56, sz = Z0 + 0.2, sw = 0.96, sd = 0.34, sh = 2.3;
  const wood = mat(C.woodDark);
  box(room, 0.04, sh, sd, wood, sx - sw / 2, sh / 2, sz, 0.01);
  box(room, 0.04, sh, sd, wood, sx + sw / 2, sh / 2, sz, 0.01);
  box(room, sw, sh, 0.02, mat(0x3b2a26), sx, sh / 2, sz - sd / 2 + 0.01, 0.005);
  for (let i = 0; i <= 5; i++) {
    const y = 0.04 + i * ((sh - 0.06) / 5);
    box(room, sw, 0.035, sd, wood, sx, y, sz, 0.01);
    if (i < 5 && i !== 2) bookRow(room, sx - sw / 2 + 0.04, sx + sw / 2 - 0.03, y + 0.018, sz + 0.02, 0.24);
  }
  // One shelf for things that are not books.
  const y2 = 0.04 + 2 * ((sh - 0.06) / 5) + 0.018;
  ball(room, 0.1, mat(0x7f8de0, { roughness: 0.35, metalness: 0.1 }), sx - 0.26, y2 + 0.1, sz + 0.02);
  const ringlet = add(room, new THREE.TorusGeometry(0.15, 0.012, 8, 40), mat(C.amber, { roughness: 0.4 }), sx - 0.26, y2 + 0.1, sz + 0.02);
  ringlet.rotation.set(1.25, 0.2, 0);
  box(room, 0.16, 0.2, 0.03, mat(C.cream), sx + 0.08, y2 + 0.1, sz - 0.02, 0.008).rotation.x = -0.12;
  cyl(room, 0.05, 0.035, 0.09, mat(C.pot), sx + 0.32, y2 + 0.045, sz + 0.03);
  ball(room, 0.07, mat(C.leaf, { roughness: 1 }), sx + 0.32, y2 + 0.14, sz + 0.03).scale.set(1, 0.8, 1);
}

// Two floating shelves over the bed, on the left wall.
for (const [y, z0, z1] of [[1.55, -1.75, -0.45], [2.05, -1.35, -0.1]]) {
  const g = new THREE.Group();
  g.position.set(X0 + 0.13, y, 0);
  g.rotation.y = Math.PI / 2;
  room.add(g);
  // Rotated a quarter turn, so the row's "x" runs along the wall.
  box(g, z1 - z0, 0.035, 0.24, mat(C.woodDark), -(z0 + z1) / 2, 0, 0, 0.01);
  bookRow(g, -z1 + 0.05, -z0 - 0.35, 0.018, 0, 0.2);
  ball(g, 0.06, glow(y > 2 ? 0x8fe3d6 : 0xffa8b8, 1.3), -z0 - 0.16, 0.08, 0).castShadow = false;
}

// A star chart, framed, further along the same wall.
{
  const chart = paint(384, 512, (g, w, h) => {
    g.fillStyle = "#141a44";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(233,236,255,0.25)";
    g.lineWidth = 1;
    for (const r of [60, 120, 180]) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.stroke(); }
    const pts = [[96, 150], [150, 196], [205, 178], [250, 236], [226, 304], [156, 318], [128, 392]];
    g.strokeStyle = "#ffc98a";
    g.lineWidth = 2;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.stroke();
    g.fillStyle = "#fff4dc";
    pts.forEach((p, i) => { g.beginPath(); g.arc(p[0], p[1], i % 3 === 0 ? 6 : 4, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = "rgba(233,236,255,0.6)";
    for (let i = 0; i < 70; i++) g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  });
  const fx = X0 + 0.03, fz = 1.05;
  const frame = box(room, 0.04, 0.98, 0.76, mat(C.cream, { roughness: 0.6 }), fx, 1.75, fz, 0.012);
  frame.castShadow = false;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.88), new THREE.MeshStandardMaterial({ map: chart, emissive: 0xffffff, emissiveMap: chart, emissiveIntensity: 0.25, roughness: 0.9 }));
  art.rotation.y = Math.PI / 2;
  art.position.set(fx + 0.022, 1.75, fz);
  room.add(art);
}

// ------------------------------------------------------------------ plant, telescope

{
  const px = X0 + 0.5, pz = -Z0 - 0.55;
  cyl(room, 0.2, 0.15, 0.34, mat(C.pot, { roughness: 0.9 }), px, 0.17, pz);
  cyl(room, 0.18, 0.18, 0.02, mat(0x3b2a26), px, 0.335, pz);
  const leaf = mat(C.leaf, { roughness: 0.9 }), leaf2 = mat(0x3d9479, { roughness: 0.9 });
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rr(-0.2, 0.2), tilt = rr(0.25, 0.85), len = rr(0.5, 0.95);
    const stem = new THREE.Group();
    stem.position.set(px, 0.34, pz);
    stem.rotation.set(0, a, 0);
    room.add(stem);
    const l = ball(stem, 0.5, i % 2 ? leaf : leaf2, 0, 0, 0);
    l.scale.set(0.09, len / 2, 0.24);
    l.rotation.z = -tilt;
    l.position.set(Math.sin(tilt) * len / 2, Math.cos(tilt) * len / 2, 0);
  }
}

{
  const t = new THREE.Group();
  t.position.set(-X0 - 0.6, 0, -Z0 - 0.75);
  t.rotation.y = -0.7;
  room.add(t);
  const metal = mat(C.metal, { roughness: 0.35, metalness: 0.6 }), brass = mat(C.amber, { roughness: 0.35, metalness: 0.5 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = cyl(t, 0.016, 0.016, 1.15, mat(C.woodDark), Math.cos(a) * 0.2, 0.52, Math.sin(a) * 0.2, 8);
    leg.rotation.set(-Math.sin(a) * 0.36, 0, Math.cos(a) * 0.36);   // feet out, heads together
  }
  cyl(t, 0.04, 0.05, 0.1, metal, 0, 1.06, 0);
  const tube = new THREE.Group();
  tube.position.set(0, 1.16, 0);
  tube.rotation.z = 0.8;
  t.add(tube);
  cyl(tube, 0.075, 0.062, 0.86, mat(C.cream, { roughness: 0.4 }), 0, 0.1, 0).rotation.z = 0;
  cyl(tube, 0.082, 0.082, 0.06, brass, 0, 0.53, 0);
  cyl(tube, 0.035, 0.03, 0.14, brass, 0, -0.4, 0);
  cyl(tube, 0.02, 0.02, 0.3, metal, 0.095, 0.2, 0);
}

// ------------------------------------------------------------------ string lights

const bulbs = [];
{
  const pts = [
    [X0 + 0.1, 2.2, -Z0 - 0.2], [X0 + 0.1, 2.78, 0.6], [X0 + 0.1, 2.72, -1.0], [X0 + 0.12, 2.82, Z0 + 0.12],
    [-1.2, 2.7, Z0 + 0.1], [0.3, 2.84, Z0 + 0.1], [1.6, 2.7, Z0 + 0.1], [-X0 - 0.1, 2.82, Z0 + 0.1]
  ].map((p) => new THREE.Vector3(...p));
  const path = new THREE.CurvePath();
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= 0.16;                                    // the sag between two pins
    path.add(new THREE.QuadraticBezierCurve3(a, mid, b));
  }
  add(room, new THREE.TubeGeometry(path, 160, 0.006, 5), mat(C.dark), 0, 0, 0, false);
  const n = 34, tones = [0xffc98a, 0xffb46b, 0xffe2b8];
  for (let i = 0; i <= n; i++) {
    const p = path.getPointAt(i / n);
    const m = glow(tones[i % 3], 2.6);
    const b = ball(room, 0.03, m, p.x, p.y - 0.03, p.z);
    b.castShadow = false;
    bulbs.push({ m, phase: rand() * 6.28 });
  }
  // The bulbs glow but do not light; these two do the lighting for them.
  for (const [x, y, z] of [[X0 + 0.5, 2.5, 0], [0.4, 2.5, Z0 + 0.5]]) {
    const l = new THREE.PointLight(0xffc98a, 2.4, 6, 2);
    l.position.set(x, y, z);
    room.add(l);
  }
}

const HELM = { x: -0.2, z: 1.86 };       // where the room is flown from; built further down

// ------------------------------------------------------------------ television

// A low set against the left wall, past the foot of the bed, and a cushion to
// watch it from. What is on is drawn, a frame at a time, onto its screen.
const TV_AT = { x: X0 + 0.2, z: 0.62 }, CUSHION = { x: X0 + 1.45, z: 0.62 };
const tv = { on: false, channel: 0, last: 0 };
{
  const wood = mat(C.woodDark), shell = mat(C.dark, { roughness: 0.4 });
  box(room, 0.38, 0.4, 1.12, wood, X0 + 0.22, 0.2, TV_AT.z, 0.03);
  box(room, 0.02, 0.3, 0.5, mat(C.wood), X0 + 0.412, 0.2, TV_AT.z - 0.27, 0.008);
  box(room, 0.02, 0.3, 0.5, mat(C.wood), X0 + 0.412, 0.2, TV_AT.z + 0.27, 0.008);
  box(room, 0.16, 0.05, 0.34, shell, TV_AT.x, 0.425, TV_AT.z, 0.02);
  box(room, 0.05, 0.56, 0.96, shell, TV_AT.x, 0.74, TV_AT.z, 0.02);

  tv.canvas = document.createElement("canvas");
  tv.canvas.width = 256;
  tv.canvas.height = 144;
  tv.g = tv.canvas.getContext("2d");
  tv.tex = new THREE.CanvasTexture(tv.canvas);
  tv.tex.colorSpace = THREE.SRGBColorSpace;
  tv.screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x05060f, emissive: 0xffffff, emissiveMap: tv.tex, emissiveIntensity: 0, roughness: 0.25 })
  );
  tv.screen.position.set(TV_AT.x + 0.027, 0.74, TV_AT.z);
  tv.screen.rotation.y = Math.PI / 2;
  room.add(tv.screen);
  tv.light = new THREE.PointLight(0x9fc0ff, 0, 4.5, 2);
  tv.light.position.set(TV_AT.x + 0.5, 0.8, TV_AT.z);
  room.add(tv.light);

  const cushion = cyl(room, 0.3, 0.33, 0.12, mat(C.rose, { roughness: 1 }), CUSHION.x, 0.06, CUSHION.z, 28);
  cushion.userData.walkThrough = true;      // soft enough to step over
}

const SHOWS = [
  { name: "the rocket", glow: 0x8fb0ff },
  { name: "the Mimi show", glow: 0xffc58a },
  { name: "the fish", glow: 0x7fe0d0 }
];
function drawShow(g, w, h, time, ch) {
  const TAU = Math.PI * 2;
  if (ch === 0) {
    g.fillStyle = "#0b1238"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const sp = 20 + (i % 5) * 18, x = (((i * 97.3) % w) - time * sp) % w, y = (i * 53.7) % h;
      g.fillStyle = i % 7 ? "#dfe6ff" : "#ffd9a0";
      g.fillRect((x + w * 8) % w, y, 1 + (i % 3), 1 + (i % 2));
    }
    const px = w - ((time * 22) % (w + 120)) + 40;
    g.fillStyle = "#c9788a"; g.beginPath(); g.arc(px, 38, 22, 0, TAU); g.fill();
    g.strokeStyle = "#f1c27d"; g.lineWidth = 3; g.beginPath(); g.ellipse(px, 38, 34, 8, -0.3, 0, TAU); g.stroke();
    const rx = 96 + Math.sin(time * 0.9) * 10, ry = 84 + Math.sin(time * 2.3) * 7;
    g.fillStyle = Math.sin(time * 30) > 0 ? "#ffb46b" : "#ffe6b8";
    g.beginPath(); g.moveTo(rx - 20, ry - 6); g.lineTo(rx - 40 - Math.sin(time * 25) * 6, ry); g.lineTo(rx - 20, ry + 6); g.fill();
    g.fillStyle = "#e9ecff"; g.beginPath(); g.ellipse(rx, ry, 24, 11, 0, 0, TAU); g.fill();
    g.fillStyle = "#c9788a"; g.beginPath(); g.moveTo(rx + 14, ry - 9); g.lineTo(rx + 34, ry); g.lineTo(rx + 14, ry + 9); g.fill();
    g.beginPath(); g.moveTo(rx - 18, ry - 8); g.lineTo(rx - 28, ry - 20); g.lineTo(rx - 6, ry - 10); g.fill();
    g.beginPath(); g.moveTo(rx - 18, ry + 8); g.lineTo(rx - 28, ry + 20); g.lineTo(rx - 6, ry + 10); g.fill();
    g.fillStyle = "#5fcfc0"; g.beginPath(); g.arc(rx + 2, ry, 5, 0, TAU); g.fill();
  } else if (ch === 1) {
    g.fillStyle = "#ffe9c9"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#f6cf9c"; g.fillRect(0, h - 34, w, 34);
    const hop = Math.abs(Math.sin(time * 2.6)), cx = w / 2 + Math.sin(time * 0.8) * 60, cy = h - 62 - hop * 22;
    g.fillStyle = "rgba(120,80,40,.18)"; g.beginPath(); g.ellipse(cx, h - 26, 34 - hop * 10, 6, 0, 0, TAU); g.fill();
    g.fillStyle = "#e0934a";
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 30, cy - 18); g.lineTo(cx + s * 26, cy - 46); g.lineTo(cx + s * 8, cy - 28); g.fill(); }
    g.beginPath(); g.ellipse(cx, cy, 38, 32, 0, 0, TAU); g.fill();
    g.strokeStyle = "#b8672a"; g.lineWidth = 3;
    for (const dx of [-9, 0, 9]) { g.beginPath(); g.moveTo(cx + dx, cy - 31); g.lineTo(cx + dx * 0.8, cy - 20); g.stroke(); }
    g.fillStyle = "#fff6ea"; g.beginPath(); g.ellipse(cx, cy + 14, 14, 10, 0, 0, TAU); g.fill();
    g.fillStyle = "#e89a92"; g.beginPath(); g.moveTo(cx - 4, cy + 7); g.lineTo(cx + 4, cy + 7); g.lineTo(cx, cy + 12); g.fill();
    const blink = (time % 3.2) < 0.14;
    g.fillStyle = "#2b1d1a";
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 15, cy - 2, 5, blink ? 1 : 7, 0, 0, TAU); g.fill(); }
    const fx = ((time * 46) % (w + 60)) - 30, fy = 30 + Math.sin(time * 3) * 8;
    g.fillStyle = "#5fcfc0"; g.beginPath(); g.ellipse(fx, fy, 12, 6, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(fx - 10, fy); g.lineTo(fx - 20, fy - 7); g.lineTo(fx - 20, fy + 7); g.fill();
  } else {
    const sea = g.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, "#2f8f9f"); sea.addColorStop(1, "#123a5a");
    g.fillStyle = sea; g.fillRect(0, 0, w, h);
    g.fillStyle = "#1d5a4c";
    for (let i = 0; i < 6; i++) {
      const x = 20 + i * 44, sway = Math.sin(time * 1.3 + i) * 6;
      g.beginPath(); g.moveTo(x - 5, h); g.quadraticCurveTo(x + sway, h - 30, x + sway * 1.6, h - 54 - (i % 3) * 10); g.quadraticCurveTo(x + sway, h - 30, x + 5, h); g.fill();
    }
    const cols = ["#ffb46b", "#c9788a", "#f1e6d2", "#f1c27d"];
    for (let i = 0; i < 5; i++) {
      const dir = i % 2 ? 1 : -1, sp = 16 + i * 7;
      const x = ((((time * sp * dir + i * 70) % (w + 60)) + w + 60) % (w + 60)) - 30, y = 24 + i * 22 + Math.sin(time * 1.7 + i) * 5;
      g.fillStyle = cols[i % 4];
      g.beginPath(); g.ellipse(x, y, 11, 6, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(x - dir * 9, y); g.lineTo(x - dir * 19, y - 6); g.lineTo(x - dir * 19, y + 6); g.fill();
      g.fillStyle = "#123a5a"; g.beginPath(); g.arc(x + dir * 5, y - 1, 1.5, 0, TAU); g.fill();
    }
    g.fillStyle = "rgba(233,236,255,.5)";
    for (let i = 0; i < 9; i++) { const y = h - ((time * (14 + i * 3) + i * 40) % (h + 10)); g.beginPath(); g.arc(30 + i * 27 + Math.sin(time + i) * 4, y, 1.5 + (i % 3), 0, TAU); g.fill(); }
  }
  // Scan lines, faintly.
  g.fillStyle = "rgba(0,0,0,.08)";
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
}
// One press: on, then through the channels, then off.
tv.label = () => (!tv.on ? "turn on the television" : tv.channel < SHOWS.length - 1 ? "change the channel" : "turn it off");
tv.press = () => {
  if (!tv.on) { tv.on = true; tv.channel = 0; }
  else if (tv.channel < SHOWS.length - 1) tv.channel++;
  else tv.on = false;
  tv.screen.material.emissiveIntensity = tv.on ? 0.95 : 0;
  tv.light.color.set(SHOWS[tv.channel].glow);
  tv.last = -1;
};

// ------------------------------------------------------------------ the shelf

// What comes down off the bookshelf. The books themselves are written in
// _data/hideaway.yml; the page hands them over as JSON.
let BOOKS = [];
try { BOOKS = JSON.parse(document.getElementById("hideaway-data").textContent).books || []; } catch (e) { /* an empty shelf */ }
const reader = { open: false, i: 0, el: document.getElementById("book") };
function showBook(i) {
  const n = BOOKS.length;
  reader.i = ((i % n) + n) % n;
  const b = BOOKS[reader.i];
  document.getElementById("book-page").style.setProperty("--cover", b.colour || "#c9788a");
  document.getElementById("book-no").textContent = `${reader.i + 1} / ${n}`;
  document.getElementById("book-title").textContent = b.title || "Untitled";
  const body = document.getElementById("book-text");
  body.textContent = "";
  for (const para of String(b.text || "").trim().split(/\n\s*\n/)) {
    const p = document.createElement("p");
    p.textContent = para.trim();
    body.appendChild(p);
  }
  person.read(true, b.colour || "#c9788a");
}
function openBook() {
  if (!BOOKS.length || !reader.el) return;
  reader.open = true;
  keys.clear();
  reader.el.hidden = false;
  showBook(reader.i);
}
function closeBook() {
  reader.open = false;
  if (reader.el) reader.el.hidden = true;
  person.read(false);
}

// ------------------------------------------------------------------ Mimi

// The places she knows, in the room's own coordinates: spots on the floor she
// walks between, and the surfaces she jumps onto. `yaw` is which way she
// settles facing there (0 looks along +x, a quarter turn looks at the window).
const BED_TOP = 0.59, SEAT_TOP = 0.545;
// ?fur=0 in the address draws her without the layers of fur, for a slow machine.
const FUR_LAYERS = Math.min(12, Math.max(0, parseInt(new URLSearchParams(location.search).get("fur") ?? "6", 10) || 0));
const cat = createCat({
  floor: {
    rug: { x: 0.2, z: 0.8 },
    bedside: { x: X0 + 2.0, z: Z0 + 1.7 },
    chairside: { x: WIN.x - 0.86, z: Z0 + 1.25 },
    deskfront: { x: WIN.x + 0.65, z: Z0 + 1.5 },
    chairfront: { x: WIN.x + 0.62, z: Z0 + 1.08 },      // where she lands coming off the chair, clear of its back
    plant: { x: X0 + 1.3, z: -Z0 - 0.9 },
    right: { x: -X0 - 1.25, z: 0.4 }
  },
  bedEdge: { x: X0 + 1.05, y: BED_TOP, z: Z0 + 1.7 },
  sleep: { x: X0 + 0.55, y: BED_TOP, z: Z0 + 1.82, yaw: -2.2 },       // the foot of the bed, on the wall side, leaving room for someone else
  // Sideways on the seat, clear of the backrest, tail off the edge.
  chair: { x: WIN.x - 0.067, y: SEAT_TOP, z: Z0 + 1.153, yaw: 0.34 },
  // On the clear stretch of desk between the monitor and the arm, lying along it so all four paws are on the wood.
  desk: { x: WIN.x + 0.46, y: DESK_Y, z: Z0 + 0.61, yaw: Math.PI },
  // Things on the floor she walks round rather than through.
  // Whoever else is on the floor, so she does not walk through them.
  company: () => (person.seated || person.y > 0.3 ? null : person.pos),
  avoid: [{ x: WIN.x - 0.05, z: Z0 + 1.2, r: 0.52, open: { x: 0, z: 1 } }, { x: CUSHION.x, z: CUSHION.z, r: 0.45 }, { x: HELM.x, z: HELM.z - 0.25, r: 0.6, open: { x: 0, z: -1 } }]      // the chair; the desk is on its far side
}, { shells: FUR_LAYERS });
room.add(cat.root);

// ------------------------------------------------------------------ the universe

// The room is a ship. From the helm at its open front it can be flown about,
// and out there are other people's homes (_data/homes/), each in a sky of its
// own colour. Come close to one and it can be docked with: it swings round to
// put its open side to the room's, the wall that would block the view is
// lifted away, a gangway joins the two floors, and you can walk across.
{
  box(room, 0.72, 0.6, 0.3, mat(C.slab), HELM.x, 0.3, HELM.z, 0.05);
  const top = box(room, 0.8, 0.05, 0.4, mat(C.woodDark), HELM.x, 0.66, HELM.z - 0.04, 0.02);
  top.rotation.x = -0.42;
  const dots = [0xffb46b, 0x5fcfc0, 0xc9788a, 0x7f8de0, 0xf1c27d];
  dots.forEach((c, i) => {
    const b = ball(room, 0.022, glow(c, 2.2), HELM.x - 0.28 + i * 0.07, 0.71 - 0.045, HELM.z - 0.14);
    b.castShadow = false;
  });
  const wheel = add(room, new THREE.TorusGeometry(0.13, 0.018, 8, 24), mat(C.amber, { roughness: 0.4, metalness: 0.4 }), HELM.x + 0.14, 0.82, HELM.z - 0.1);
  wheel.rotation.x = -0.42;
  cyl(room, 0.015, 0.015, 0.14, mat(C.metal), HELM.x + 0.14, 0.75, HELM.z - 0.07, 8).rotation.x = Math.PI / 2 - 0.42;
  cyl(room, 0.17, 0.17, 0.06, mat(C.rose, { roughness: 1 }), HELM.x, 0.42, HELM.z - 0.5, 20);
  cyl(room, 0.03, 0.12, 0.4, mat(C.dark), HELM.x, 0.2, HELM.z - 0.5, 10);
}

let HOMES = [];
try {
  const all = JSON.parse(document.getElementById("hideaway-homes").textContent) || {};
  HOMES = Object.keys(all).map((key) => buildHome(all[key] || {}, key));
} catch (e) { /* an empty sky */ }
for (const h of HOMES) scene.add(h.group);

// Two warm lights shared between whichever homes are nearest, so that the
// number of lights on the page never changes however many homes there are.
const hearth = [0, 1].map(() => {
  const l = new THREE.PointLight(0xffc98a, 0, 9, 2);
  scene.add(l);
  return l;
});

const ship = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), last: new THREE.Vector3(), near: null, glide: null, docked: null, gangway: null };
const GAP = 1.1;
ship.label = () => (ship.docked ? "cast off from " + ship.docked.name : ship.near && !ship.glide ? "dock with " + ship.near.name : "leave the helm");
ship.use = () => {
  if (ship.glide) return;
  if (ship.docked) {
    const h = ship.docked;
    if (h.host) h.host.shout(false);     // seen off
    h.side.visible = true;
    scene.attach(h.group);
    room.remove(ship.gangway);
    ship.docked = ship.gangway = null;
    person.floors(null);
    ship.vel.set(0, 0, -1.2);            // a gentle push off
  } else if (ship.near) {
    const h = ship.near;
    ship.vel.set(0, 0, 0);
    ship.glide = { home: h, to: new THREE.Vector3(h.group.position.x, h.group.position.y, h.group.position.z - (D / 2 + GAP + h.w / 2)) };
  } else person.stand();
};
function moor(h) {
  // Lash the two together: their home becomes part of the room until cast off.
  ship.docked = h;
  ship.glide = null;
  if (h.host) h.host.shout(false);       // and welcomed aboard
  room.attach(h.group);
  h.side.visible = false;
  const bx = Math.min(1.05, h.d / 2 - 0.6);
  ship.gangway = box(room, 0.9, 0.07, GAP + 0.3, mat(C.wood), bx, -0.036, D / 2 + GAP / 2, 0.02);
  person.floors([
    { x0: X0, x1: -X0, z0: Z0, z1: -Z0 },
    { x0: bx - 0.45, x1: bx + 0.45, z0: D / 2 - 0.5, z1: D / 2 + GAP + 0.5 },
    { x0: -h.d / 2, x1: h.d / 2, z0: D / 2 + GAP, z1: D / 2 + GAP + h.w }
  ]);
}
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

// Markers at the edge of the view for where everyone is, shown at the helm.
const nav = document.getElementById("nav"), marks = [];
if (nav) {
  for (const h of [{ name: "Your own sky", home: new THREE.Vector3(), mine: true }, ...HOMES]) {
    const el = document.createElement("span");
    nav.appendChild(el);
    marks.push({ h, el });
  }
}
const seen = new THREE.Vector3(), caller = new THREE.Vector3(), hostAt = new THREE.Vector3();
function steer(dt, thrust, piloting) {
  const k = (r) => 1 - Math.exp(-dt * r);
  if (ship.glide) {
    const g = ship.glide;
    ship.pos.lerp(g.to, k(1.6));
    g.home.group.rotation.y = turnTo(g.home.group.rotation.y, Math.PI / 2, k(2.2));
    if (ship.pos.distanceTo(g.to) < 0.03) { ship.pos.copy(g.to); g.home.group.rotation.y = Math.PI / 2; moor(g.home); }
  } else if (!ship.docked) {
    if (thrust) ship.vel.addScaledVector(thrust, 11 * dt);
    ship.vel.multiplyScalar(Math.exp(-dt * (thrust ? 0.5 : 1.3)));
    if (ship.vel.length() > 18) ship.vel.setLength(18);
    ship.pos.addScaledVector(ship.vel, dt);
  }

  // Homes left alone drift back to where they belong; the nearest can be docked with.
  let near = null, nd = 24;
  for (const h of HOMES) {
    if (h !== ship.docked && h !== (ship.glide && ship.glide.home)) {
      h.group.position.lerp(h.home, k(0.5));
      h.group.rotation.y = turnTo(h.group.rotation.y, h.turn, k(0.5));
      h.group.position.y = h.home.y + Math.sin(t * 0.4 + h.home.x) * 0.08;
      const d = h.group.position.distanceTo(ship.pos);
      if (d < nd) { nd = d; near = h; }
    }
    if (h.planet) h.planet.children[0].rotation.y = t * 0.03;
  }
  ship.near = ship.docked ? null : near;

  // The sky takes on the colour of whoever's home is closest, and the two
  // shared lights go to the two nearest hearths.
  const order = HOMES.map((h) => ({ h, d: h.group.getWorldPosition(seen).distanceTo(camera.position) })).sort((a, b) => a.d - b.d);
  for (const o of order) {
    const far = o.d > (o.h.far ? 48 : 56);          // their books and cups, only from close enough to see them
    if (far !== o.h.far) { o.h.far = far; for (const m of o.h.small) m.visible = !far; }
    if (!far) o.h.tick(t, dt, o.h === ship.docked ? person.root.getWorldPosition(caller) : null);
  }
  const u = sky.material.uniforms, first = order[0];
  let w = first ? Math.min(1, Math.max(0, (58 - first.d) / 34)) : 0;       // only once you are well on your way there
  w = w * w * (3 - 2 * w);
  for (const key of ["low", "mid", "high"]) u[key].value.copy(MY_SKY[key]).lerp(first ? first.h.sky[key] : MY_SKY[key], w);
  hearth.forEach((l, i) => {
    const o = order[i];
    l.visible = !!o && o.d < 70;
    if (!l.visible) return;
    l.position.copy(o.h.lamp);
    o.h.group.localToWorld(l.position);
    l.intensity = 2.4 * Math.min(1, Math.max(0, (70 - o.d) / 50));
  });

  for (const m of marks) {
    const at = m.h.mine ? m.h.home : m.h.group.getWorldPosition(seen);
    const d = at.distanceTo(ship.pos);
    const show = piloting && !ship.docked && (m.h.mine ? d > 30 : true);
    m.el.hidden = !show;
    if (!show) continue;
    seen.copy(at).project(camera);
    let x = seen.x, y = seen.y;
    if (seen.z > 1) { x = -x; y = -y; }                       // behind the camera: point the way round
    const edge = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.84, seen.z > 1 ? 1e3 : 1);
    if (edge > 1) { x /= edge; y /= edge; if (seen.z > 1) { const n = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.84) || 1; x /= n; y /= n; } }
    m.el.style.transform = `translate(-50%, -50%) translate(${((x + 1) / 2) * window.innerWidth}px, ${((1 - y) / 2) * window.innerHeight}px)`;
    m.el.textContent = `${m.h.name} · ${Math.round(d)} m`;
  }
}

// ------------------------------------------------------------------ you

// A small figure to walk about as. Where they can sit is given here; what they
// bump into they work out for themselves from the room.
const CHAIR_AT = { x: WIN.x - 0.05, z: Z0 + 1.2, turn: 0.35 };
const person = createPerson({
  room,
  skip: [cat.root],
  bounds: { x0: X0, x1: -X0, z0: Z0, z1: -Z0 },
  start: { x: 0.95, z: 1.2, yaw: 0.6 },
  spots: [
    {
      name: "chair", label: "sit down", x: CHAIR_AT.x, z: CHAIR_AT.z,
      seat: {
        x: CHAIR_AT.x - Math.sin(CHAIR_AT.turn) * 0.04, y: SEAT_TOP, z: CHAIR_AT.z - Math.cos(CHAIR_AT.turn) * 0.04,
        yaw: Math.atan2(-Math.sin(CHAIR_AT.turn), -Math.cos(CHAIR_AT.turn))
      },
      blocked: () => (cat.where.y > 0.3 && Math.hypot(cat.where.x - CHAIR_AT.x, cat.where.z - CHAIR_AT.z) < 0.5 ? "Mimi got there first" : null)
    },
    {
      name: "bed", label: "sit on the bed", x: X0 + 1.3, z: Z0 + 1.0,
      seat: { x: X0 + 1.2, y: BED_TOP + 0.01, z: Z0 + 0.95, yaw: Math.PI / 2 },
      lie: { x: X0 + 1.02, y: BED_TOP + 0.19, z: Z0 + 1.52, yaw: 0 }       // feet here, head on the pillow
    },
    {
      name: "cushion", label: "sit on the cushion", x: CUSHION.x, z: CUSHION.z, r: 0.7,
      seat: { x: CUSHION.x, y: 0.13, z: CUSHION.z, yaw: -Math.PI / 2 },
      seated: { label: () => tv.label(), use: () => tv.press() }             // the remote is within reach
    },
    { name: "tv", label: () => tv.label(), x: TV_AT.x + 0.55, z: TV_AT.z, r: 0.7, use: () => tv.press() },
    {
      name: "lamp", label: () => (moonLamp.on ? "switch off the lamp" : "switch on the lamp"),
      x: moonLamp.x, z: moonLamp.z + 0.5, r: 0.55, use: () => moonLamp.toggle()
    },
    {
      name: "helm", label: "take the helm", x: HELM.x, z: HELM.z - 0.5, r: 0.75, stay: true,
      seat: { x: HELM.x, y: 0.45, z: HELM.z - 0.5, yaw: 0 },
      seated: { label: () => ship.label(), use: () => ship.use() }
    },
    { name: "telescope", label: "look through the telescope", x: -X0 - 0.6, z: -Z0 - 0.75, r: 0.85, use: () => scope.enter() },
    { name: "shelf", label: "take down a book", x: -X0 - 0.56, z: Z0 + 0.85, r: 0.8, use: () => openBook() },
    {
      // Whoever lives in the home alongside, once the two are lashed together.
      name: "host", r: 1.0, label: () => "say hi to " + ship.docked.host.name,
      at: () => (ship.docked && ship.docked.host ? room.worldToLocal(ship.docked.host.root.getWorldPosition(hostAt)) : null),
      use: () => ship.docked.host.shout(true)
    },
    {
      name: "mimi", label: "stroke Mimi", r: 0.75, at: () => (cat.where.y < 0.9 ? cat.where : null),
      use: () => { cat.pet(); hearts.burst(cat.where.x, cat.where.y + 0.5, cat.where.z); }
    }
  ],
  others: () => [{ x: cat.where.x, y: cat.where.y, z: cat.where.z, r: 0.2 }]
});

// The telescope: an eye to it, and the room falls away to leave only the sky.
// It starts on the ringed planet; drag to sweep, scroll for more or less glass.
const scope = { on: false, yaw: 0, pitch: 0, fov: 20, el: document.getElementById("scope") };
scope.enter = () => {
  const at = planet.getWorldPosition(new THREE.Vector3()).sub(new THREE.Vector3(-X0 - 0.6, 1.5, -Z0 - 0.75).add(ship.pos));
  scope.yaw = Math.atan2(at.x, at.z);
  scope.pitch = Math.atan2(at.y, Math.hypot(at.x, at.z));
  scope.fov = 20;
  scope.on = true;
  keys.clear();
  room.visible = false;
  if (scope.el) scope.el.hidden = false;
};
scope.leave = () => {
  scope.on = false;
  room.visible = true;
  if (scope.el) scope.el.hidden = true;
  camera.fov = fp.on ? 64 : 30;
  camera.updateProjectionMatrix();
};

// Hearts, for when she is stroked.
const hearts = { live: [] };
{
  const tex = paint(64, 64, (g) => {
    g.fillStyle = "#ff8fa3";
    g.beginPath();
    g.moveTo(32, 54);
    g.bezierCurveTo(4, 34, 10, 10, 32, 24);
    g.bezierCurveTo(54, 10, 60, 34, 32, 54);
    g.fill();
  });
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    sp.scale.setScalar(0.12);
    sp.visible = false;
    room.add(sp);
    hearts.live.push({ sp, t: 9 });
  }
  hearts.burst = (x, y, z) => hearts.live.forEach((h, i) => {
    h.t = -i * 0.22;
    h.sp.position.set(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3);
    h.sx = (Math.random() - 0.5) * 0.25;
  });
  hearts.update = (dt) => {
    for (const h of hearts.live) {
      if (h.t > 1.6) { h.sp.visible = false; continue; }
      h.t += dt;
      h.sp.visible = h.t > 0;
      if (h.t <= 0) continue;
      h.sp.position.y += dt * 0.32;
      h.sp.position.x += Math.sin(h.t * 5) * dt * h.sx;
      h.sp.material.opacity = Math.sin(Math.min(1, h.t / 1.6) * Math.PI);
    }
  };
}

// ------------------------------------------------------------------ light

scene.add(new THREE.HemisphereLight(0x8f9dff, 0x2a1f4a, 0.75));

// Moonlight, in through the window and across the floor.
const moon = new THREE.DirectionalLight(0xa9c0ff, 2.3);
moon.position.set(2.6, 6.5, -8.5);
moon.target.position.set(0.4, 0, 0.8);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -5;
moon.shadow.camera.right = 5;
moon.shadow.camera.top = 5;
moon.shadow.camera.bottom = -5;
moon.shadow.camera.near = 1;
moon.shadow.camera.far = 24;
moon.shadow.bias = -0.0005;
moon.shadow.normalBias = 0.03;
room.add(moon, moon.target);       // the moonlight travels with the room

// A little fill from the open side, so the near faces are not black.
const fill = new THREE.DirectionalLight(0x7a6bd6, 0.55);
fill.position.set(6, 4, 7);
scene.add(fill);

// Dust, drifting in the lamplight.
const motes = (() => {
  const n = 90, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rr(X0 + 0.2, -X0 - 0.2), rr(0.3, 2.7), rr(Z0 + 0.2, -Z0 - 0.2)], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const tex = paint(32, 32, (c) => {
    const gr = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = gr;
    c.fillRect(0, 0, 32, 32);
  });
  const p = new THREE.Points(g, new THREE.PointsMaterial({
    map: tex, color: 0xffdcae, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  room.add(p);
  return p;
})();

// A shooting star, now and then.
const meteor = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({
    map: paint(128, 8, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(1, "rgba(255,255,255,1)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0
  })
);
meteor.scale.set(14, 0.22, 1);
const drift = new THREE.Group();         // things in the sky that keep the room company wherever it goes
scene.add(drift);
drift.add(meteor);
const shot = { next: 3.5, t0: -1, from: new THREE.Vector3(), dir: new THREE.Vector3() };

// ------------------------------------------------------------------ camera

// The camera looks at the middle of the room from far off and, as it comes
// in close, turns to Mimi and follows her, so zooming in is zooming in on her.
const HOME = new THREE.Vector3(0, 1.2, -0.1), aim = new THREE.Vector3();
const target = HOME.clone();
const view = { az: 0.74, pol: 1.13, r: 13, daz: 0.74, dpol: 1.13, dr: 13, px: 0, py: 0 };
const LIM = { az: [0.08, 1.45], pol: [0.62, 1.42], r: [1.7, 32] };
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
let fit = 1;      // pulls the camera back on a narrow screen, so the room still fits

function placeCamera() {
  const az = view.az + view.px * 0.05, pol = view.pol - view.py * 0.03, r = view.r * fit;
  camera.position.set(
    target.x + r * Math.sin(pol) * Math.sin(az),
    target.y + r * Math.cos(pol),
    target.z + r * Math.sin(pol) * Math.cos(az)
  );
  camera.lookAt(target);
}

let drag = null, moved = false;

// Keys: WASD or the arrows to walk, E to sit or stand, V for their eyes, C to
// choose whether the camera follows them or Mimi when it is in close.
const keys = new Set(), WALK = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"];
const fp = { on: false, yaw: 0, pitch: 0 };
let follow = "cat", wasLying = false;
const thrust = new THREE.Vector3();
window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (scope.on) {                          // at the eyepiece: only stepping back does anything
    if (!e.repeat && (k === "e" || k === "escape")) scope.leave();
    if (WALK.includes(k) || k === " ") e.preventDefault();
    return;
  }
  if (reader.open) {                       // a book is open: the keys turn to it
    if (e.repeat) return;
    if (k === "e" || k === "escape") closeBook();
    else if (k === "a" || k === "arrowleft") showBook(reader.i - 1);
    else if (k === "d" || k === "arrowright") showBook(reader.i + 1);
    if (WALK.includes(k)) e.preventDefault();
    return;
  }
  if (WALK.includes(k) || k === "shift" || (k === " " && person.seated?.name === "helm")) {
    keys.add(k);
    if (k !== "shift") { follow = "you"; e.preventDefault(); }
  } else if (e.repeat) return;
  else if (k === "e") person.interact();
  else if (k === "escape") person.stand();
  else if (k === " ") { person.jump(); e.preventDefault(); }
  else if (k === "c") follow = follow === "cat" ? "you" : "cat";
  else if (k === "v") {
    fp.on = !fp.on;
    fp.yaw = person.yaw;
    fp.pitch = 0;
    follow = "you";
    person.root.visible = !fp.on;         // from inside their head there is nothing of them to see
    camera.fov = fp.on ? 64 : 30;
    camera.updateProjectionMatrix();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());
const pinch = new Map();
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  pinch.set(e.pointerId, [e.clientX, e.clientY]);
  drag = { x: e.clientX, y: e.clientY };
  canvas.classList.add("is-dragging");
});
canvas.addEventListener("pointermove", (e) => {
  view.px = (e.clientX / window.innerWidth) * 2 - 1;
  view.py = (e.clientY / window.innerHeight) * 2 - 1;
  if (!pinch.has(e.pointerId)) return;

  if (pinch.size === 2) {
    const before = [...pinch.values()];
    pinch.set(e.pointerId, [e.clientX, e.clientY]);
    const after = [...pinch.values()];
    const d0 = Math.hypot(before[0][0] - before[1][0], before[0][1] - before[1][1]);
    const d1 = Math.hypot(after[0][0] - after[1][0], after[0][1] - after[1][1]);
    if (d0 > 0 && d1 > 0) view.dr = clamp(view.dr * (d0 / d1), LIM.r);
    return;
  }
  pinch.set(e.pointerId, [e.clientX, e.clientY]);
  if (!drag) return;
  if (scope.on) {                          // the sky moves with the hand, by as much as the glass magnifies
    const per = (scope.fov / window.innerHeight) * (Math.PI / 180);
    scope.yaw += (e.clientX - drag.x) * per;
    scope.pitch = clamp(scope.pitch + (e.clientY - drag.y) * per, [-1.4, 1.4]);
    drag = { x: e.clientX, y: e.clientY };
    return;
  }
  if (fp.on) {
    fp.yaw -= (e.clientX - drag.x) * 0.005;
    fp.pitch = clamp(fp.pitch - (e.clientY - drag.y) * 0.004, [-1.2, 1.2]);
    drag = { x: e.clientX, y: e.clientY };
    return;
  }
  view.daz = view.daz - (e.clientX - drag.x) * 0.005;
  if (person.seated?.name !== "helm") view.daz = clamp(view.daz, LIM.az);      // at the helm you may look all the way round
  view.dpol = clamp(view.dpol - (e.clientY - drag.y) * 0.004, LIM.pol);
  drag = { x: e.clientX, y: e.clientY };
  moved = true;
});
function release(e) {
  pinch.delete(e.pointerId);
  drag = null;
  canvas.classList.remove("is-dragging");
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (scope.on) { scope.fov = clamp(scope.fov * Math.exp(e.deltaY * 0.0012), [3, 32]); return; }
  if (fp.on) return;
  view.dr = clamp(view.dr * Math.exp(e.deltaY * 0.0012), LIM.r);
  moved = true;
}, { passive: false });

// ------------------------------------------------------------------ render

// On a dense screen the pixels are small enough that two samples each smooth an edge as well as four do on a plain one.
const target4x = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: PX > 1 ? 2 : 4 });
const composer = new EffectComposer(renderer, target4x);
composer.setPixelRatio(PX);
composer.addPass(new RenderPass(scene, camera));
// The glow is worked out at half the size of the picture: it is a blur, and nobody can
// count its pixels. The radius is drawn in to match, since each step now reaches twice as far.
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.3, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize((w * renderer.getPixelRatio()) / 2, (h * renderer.getPixelRatio()) / 2);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  fit = Math.min(2.4, Math.max(1, 1.25 / camera.aspect));
}
window.addEventListener("resize", resize);
resize();

const clock = new THREE.Clock();
let t = 0, arrived = still ? 1 : 0, firstFrame = true;
const hint = document.getElementById("hint"), promptEl = document.getElementById("prompt");
if (hint && window.matchMedia("(pointer: coarse)").matches) hint.textContent = "Drag to look around · pinch to zoom";

// If the page cannot keep up, give things up in order of how little they will
// be missed: half of Mimi's fur, then the rest of it and the extra pixels of a
// dense screen. Nearly all the triangles on the page are her fur.
const pace = { slow: 0, level: 0, grace: 5, frame: 0 };
function keepPace(raw) {
  if (pace.level >= 2 || document.hidden) return;
  raw = Math.min(raw, 0.1);                        // one long frame, coming back to the tab, is not a slow machine
  if ((pace.grace -= raw) > 0) return;             // not while things are still loading in
  pace.slow = raw > 1 / 38 ? pace.slow + raw : Math.max(0, pace.slow - raw * 2);
  if (pace.slow < 2) return;                       // two seconds of it, not one hiccup
  pace.slow = 0;
  pace.grace = 3;
  pace.level++;

  if (pace.level === 2 && PX > 1) {
    renderer.setPixelRatio(1);
    composer.setPixelRatio(1);
    resize();
  }
}

function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
  keepPace(raw);
  if (!still) t += dt;

  // Arrival: the camera settles in from further out.
  if (arrived < 1) arrived = Math.min(1, arrived + dt / 3.2);
  const ease = 1 - Math.pow(1 - arrived, 3);

  const k = 1 - Math.exp(-dt * 6);
  view.az += (view.daz - view.az) * k;
  view.pol += (view.dpol - view.pol) * k;
  view.r += (view.dr - view.r) * k;
  const settle = (1 - ease) * 9;
  const idle = still ? 0 : Math.sin(t * 0.12) * 0.045;
  view.r += settle;
  view.az += idle + (1 - ease) * 0.5;
  // You: walk the way the keys point, as seen from wherever the camera is.
  const mx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  const mz = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  let step = null;
  if (mx || mz) {
    const fx = fp.on ? Math.sin(fp.yaw) : -Math.sin(view.az), fz = fp.on ? Math.cos(fp.yaw) : -Math.cos(view.az);
    step = { x: fx * mz - fz * mx, z: fz * mz + fx * mx };
  }
  // At the helm the same keys fly the room; Space and Shift take it up and down.
  const piloting = person.seated?.name === "helm";
  const lift = piloting ? (keys.has(" ") ? 1 : 0) - (keys.has("shift") ? 1 : 0) : 0;
  steer(dt, piloting && (step || lift) ? thrust.set(step ? step.x : 0, lift, step ? step.z : 0) : null, piloting);
  if (!piloting && Math.abs(view.daz - clamp(view.daz, LIM.az)) > 1e-4) view.daz = clamp(Math.atan2(Math.sin(view.daz), Math.cos(view.daz)), LIM.az);
  room.position.copy(ship.pos);
  room.position.y += Math.sin(t * 0.5) * 0.06;
  drift.position.copy(ship.pos);
  target.add(seen.copy(ship.pos).sub(ship.last));          // the camera rides along
  ship.last.copy(ship.pos);
  if (piloting) step = null;
  person.update(dt, step, fp.on && !person.seated ? fp.yaw : undefined);
  cat.keepOff.chair = person.seated?.name === "chair";
  hearts.update(dt);

  // Mimi's fur, by how large she is on screen: all of it close to, none from across the room.
  {
    // `size` is how much of the height of the screen she takes up.
    const size = 0.5 / (2 * camera.position.distanceTo(cat.root.getWorldPosition(seen)) * Math.tan((camera.fov * Math.PI) / 360));
    const want = scope.on ? 0 : size > 0.22 ? 6 : size > 0.13 ? 3 : size > 0.085 ? 2 : 0;
    cat.fur(Math.min(want, pace.level === 0 ? 6 : pace.level === 1 ? 3 : 0, cat.layers));
  }
  renderer.shadowMap.needsUpdate = (pace.frame++ & 1) === 0;
  if (person.lying && !wasLying && fp.on) { fp.yaw = 0; fp.pitch = 1.15; }      // lying down, they look up at the sky
  wasLying = person.lying;

  // The television: redrawn a dozen times a second while it is on.
  if (tv.on && t - tv.last > 0.08) {
    tv.last = t;
    drawShow(tv.g, 256, 144, t, tv.channel);
    tv.tex.needsUpdate = true;
  }
  tv.light.intensity = tv.on ? 1.5 + Math.sin(t * 9) * 0.12 + Math.sin(t * 23) * 0.08 : 0;
  tv.light.visible = tv.on;              // a light that is off is taken out of the sums altogether
  const offer = reader.open || scope.on ? null : person.offer;
  const say = offer ? (offer.blocked ? offer.text : "E · " + offer.text + (offer.hint ? "  ·  " + offer.hint : "")) : "";
  if (promptEl && promptEl.textContent !== say) { promptEl.textContent = say; promptEl.hidden = !say; }

  if (scope.on) {
    camera.position.set(-X0 - 0.6, 1.5, -Z0 - 0.75).add(ship.pos);
    const cp = Math.cos(scope.pitch);
    camera.lookAt(camera.position.x + Math.sin(scope.yaw) * cp, camera.position.y + Math.sin(scope.pitch), camera.position.z + Math.cos(scope.yaw) * cp);
    if (camera.fov !== scope.fov) { camera.fov = scope.fov; camera.updateProjectionMatrix(); }
  } else if (fp.on) {
    person.root.updateWorldMatrix(true, true);
    camera.position.copy(person.eye());
    const cp = Math.cos(fp.pitch);
    camera.lookAt(camera.position.x + Math.sin(fp.yaw) * cp, camera.position.y + Math.sin(fp.pitch), camera.position.z + Math.cos(fp.yaw) * cp);
  } else {
    const near = Math.min(1, Math.max(0, (9 - view.r) / 4.5)), close = near * near * (3 - 2 * near);
    (follow === "you" ? person.root : cat.root).getWorldPosition(aim);
    aim.y += follow === "you" ? 0.62 : 0.24;
    // Mimi is only followed from close in; you are followed from any distance,
    // or walking over to someone else's home would leave you out of the picture.
    aim.lerpVectors(seen.copy(HOME).add(ship.pos), aim, follow === "you" ? 1 : close);
    target.lerp(aim, 1 - Math.exp(-dt * 4));
    placeCamera();
  }
  view.r -= settle;
  view.az -= idle + (1 - ease) * 0.5;

  starMat.uniforms.uTime.value = t;
  heavens.rotation.y = t * 0.004;
  planet.children[0].rotation.y = t * 0.03;

  // The room rides a slow swell.
  room.rotation.z = Math.sin(t * 0.33) * 0.006;

  // The arm goes through its motions.
  arm.yaw.rotation.y = Math.sin(t * 0.4) * 0.55 - 1.05;      // kept to the front of the desk, clear of the shelves and of Mimi
  arm.joints[0].rotation.z = -0.5 + Math.sin(t * 0.7) * 0.28;
  arm.joints[1].rotation.z = -1.0 + Math.sin(t * 0.9 + 1) * 0.35;
  arm.joints[2].rotation.z = -0.6 + Math.sin(t * 1.3 + 2) * 0.4;

  if (!still) cat.update(dt);

  for (const b of bulbs) b.m.emissiveIntensity = 2.3 + Math.sin(t * 1.1 + b.phase) * 0.5;

  const mp = motes.geometry.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    let y = mp.getY(i) + dt * 0.018;
    if (y > 2.8) y = 0.3;
    mp.setY(i, y);
    mp.setX(i, mp.getX(i) + Math.sin(t * 0.3 + i) * dt * 0.01);
  }
  mp.needsUpdate = true;

  if (!still) {
    if (shot.t0 < 0 && t > shot.next) {
      shot.t0 = t;
      shot.from.set(rr(-90, -10), rr(30, 70), rr(-120, -70));
      shot.dir.set(rr(0.5, 1), rr(-0.5, -0.2), rr(-0.1, 0.3)).normalize();
    }
    if (shot.t0 >= 0) {
      const u = (t - shot.t0) / 0.9;
      if (u >= 1) {
        shot.t0 = -1;
        shot.next = t + rr(5, 12);
        meteor.material.opacity = 0;
      } else {
        meteor.position.copy(shot.from).addScaledVector(shot.dir, u * 46);
        meteor.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), shot.dir);
        meteor.material.opacity = Math.sin(u * Math.PI) * 0.9;
      }
    }
  }

  composer.render();

  if (firstFrame) {
    firstFrame = false;
    document.documentElement.classList.add("is-ready");
  }
  if (moved && hint) {
    hint.style.transition = "opacity 1s";
    hint.style.opacity = "0";
    moved = false;
  }
  sky.position.copy(camera.position);
  heavens.position.copy(camera.position);
requestAnimationFrame(frame);
}
window.__hideaway = { cat, view, camera, target, room, arm, person, fp, tv, moonLamp, reader, scope, pace, ship, HOMES, renderer };   // a handle for poking at the scene from the console
requestAnimationFrame(frame);
