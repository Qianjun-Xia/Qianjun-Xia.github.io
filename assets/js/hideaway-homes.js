/*
 * Other people's homes, adrift in the same sky as the room.
 *
 * Each is described by a file in _data/homes/: where it floats, the colours of
 * its walls and of the sky around it, and a list of things from the catalogue
 * below with where each one stands. This module turns one such description
 * into a group of meshes. It adds no lights of its own: a home is lit by the
 * same moon as everything else, and its lamps and windows glow.
 *
 * A home's own frame: the floor is centred on the origin with its top at
 * y = 0, walls stand along the -x and -z edges, and the +x and +z sides are
 * open, which is where a visitor comes aboard.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { figure, HIP } from "./hideaway-person.js";

const col = (v, fallback) => new THREE.Color(v || fallback);
// Matt things are lit as plain diffuse surfaces; only smooth ones get highlights.
function mat(color, o = {}) {
  const { roughness = 0.85, ...rest } = o;
  return roughness < 0.6 ? new THREE.MeshStandardMaterial({ color, roughness, ...rest }) : new THREE.MeshLambertMaterial({ color, ...rest });
}
const glow = (color, k = 1.6) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: k, roughness: 1 });

function put(parent, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (p, w, h, d, m, x, y, z, r = 0.03) => {
  const rad = Math.min(r, w / 2, h / 2, d / 2) * 0.98;      // an edge rounded by under a centimetre is left square
  return put(p, rad < 0.012 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, rad), m, x, y, z);
};
const cyl = (p, rt, rb, h, m, x, y, z, seg = 20) => put(p, new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z);
const ball = (p, r, m, x, y, z) => put(p, new THREE.SphereGeometry(r, r < 0.12 ? 10 : 20, r < 0.12 ? 8 : 14), m, x, y, z);

// Many small still things as one mesh, each keeping its own colour, or all taking `material` if one is given.
function fuse(parent, meshes, material) {
  if (meshes.length < 2) return;
  let nv = 0, ni = 0;
  for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  const v = new THREE.Vector3(), n3 = new THREE.Matrix3(), rel = new THREE.Matrix4();
  parent.updateWorldMatrix(true, false);
  const inv = parent.matrixWorld.clone().invert();
  let vo = 0, io = 0;
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    rel.multiplyMatrices(inv, m.matrixWorld);       // wherever under `parent` it hangs
    n3.getNormalMatrix(rel);
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, c = m.material.color;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(rel).toArray(pos, (vo + i) * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize().toArray(nor, (vo + i) * 3);
      c.toArray(col, (vo + i) * 3);
    }
    const ix = m.geometry.index.array;
    for (let i = 0; i < ix.length; i++) idx[io + i] = ix[i] + vo;
    vo += p.count;
    io += ix.length;
    m.parent.remove(m);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  if (!material) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const out = put(parent, g, material || new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0);
  if (material) out.castShadow = false;
  return out;
}


// ------------------------------------------------------------ toys and arms
// Small things built from square boxes and plain tubes, so that a whole wall
// of them can be fused into one mesh. Each returns the pieces it made.

const STEEL = 0x30343f, GRIP = 0x8a5a3a;

// A gun lying along +x, muzzle at the +x end, in a group of its own at (x, y, z).
function gun(parent, kind, tint, x, y, z) {
  const g = new THREE.Group(), parts = [];
  g.position.set(x, y, z);
  parent.add(g);
  const steel = mat(STEEL), wood = mat(GRIP), acc = mat(tint);
  const b = (w, h, d, m, px, py, rz = 0) => { const o = box(g, w, h, d, m, px, py, 0, 0); o.rotation.z = rz; parts.push(o); };
  const c = (r0, r1, len, m, px, py, seg = 8) => { const o = cyl(g, r0, r1, len, m, px, py, 0, seg); o.rotation.z = Math.PI / 2; parts.push(o); };   // r0 is the end nearer the stock
  ({
    rifle() {
      b(0.2, 0.055, 0.034, steel, 0, 0); b(0.17, 0.045, 0.04, acc, 0.17, 0.003);
      c(0.01, 0.01, 0.16, steel, 0.33, 0.008); c(0.014, 0.014, 0.03, steel, 0.4, 0.008);
      b(0.19, 0.06, 0.03, wood, -0.19, -0.012, 0.08); b(0.03, 0.075, 0.026, steel, -0.07, -0.06, 0.25);
      b(0.04, 0.11, 0.024, steel, 0.03, -0.075, -0.2); b(0.02, 0.022, 0.012, steel, 0.08, 0.038); b(0.012, 0.02, 0.01, steel, 0.24, 0.034);
    },
    shotgun() {
      b(0.18, 0.05, 0.034, steel, -0.04, 0); c(0.012, 0.012, 0.36, steel, 0.22, 0.012); c(0.011, 0.011, 0.3, steel, 0.19, -0.012);
      b(0.12, 0.04, 0.042, acc, 0.16, -0.012); b(0.2, 0.065, 0.03, wood, -0.22, -0.02, 0.12); b(0.04, 0.02, 0.01, steel, -0.07, -0.035);
    },
    sniper() {
      b(0.22, 0.05, 0.034, steel, -0.05, 0); c(0.009, 0.009, 0.4, steel, 0.26, 0.006); b(0.045, 0.026, 0.026, steel, 0.47, 0.006);
      c(0.02, 0.02, 0.17, steel, -0.04, 0.052, 10); b(0.012, 0.022, 0.012, steel, -0.09, 0.03); b(0.012, 0.022, 0.012, steel, 0.01, 0.03);
      b(0.2, 0.075, 0.03, acc, -0.25, -0.012, 0.05); b(0.1, 0.02, 0.032, steel, -0.24, 0.03);
      b(0.028, 0.07, 0.024, steel, -0.11, -0.055, 0.25); b(0.05, 0.05, 0.022, steel, 0, -0.045);
      b(0.008, 0.1, 0.008, steel, 0.18, -0.05, 0.5); b(0.008, 0.1, 0.008, steel, 0.24, -0.05, -0.5);
    },
    smg() {
      b(0.2, 0.06, 0.036, steel, 0, 0); c(0.011, 0.011, 0.08, steel, 0.14, 0.005); b(0.03, 0.15, 0.022, acc, 0.02, -0.1);
      b(0.03, 0.07, 0.026, steel, -0.07, -0.06, 0.2); b(0.14, 0.01, 0.01, steel, -0.17, 0.015); b(0.01, 0.06, 0.03, steel, -0.24, -0.005);
    },
    pistol() {
      b(0.16, 0.036, 0.026, steel, 0, 0); b(0.1, 0.018, 0.024, acc, -0.01, -0.026); b(0.04, 0.09, 0.024, acc, -0.055, -0.07, 0.22);
    },
    revolver() {
      c(0.01, 0.01, 0.1, steel, 0.07, 0.008); b(0.07, 0.04, 0.022, steel, -0.01, 0); c(0.024, 0.024, 0.045, acc, -0.005, 0, 10);
      b(0.035, 0.08, 0.024, wood, -0.06, -0.055, 0.4);
    },
    launcher() {
      c(0.04, 0.04, 0.56, acc, 0, 0, 12); c(0.058, 0.04, 0.09, steel, -0.32, 0, 12); c(0.045, 0.012, 0.14, mat(0xc9583a), 0.35, 0, 12);
      b(0.03, 0.08, 0.026, steel, -0.02, -0.075); b(0.03, 0.07, 0.026, steel, 0.1, -0.07); b(0.02, 0.05, 0.012, steel, 0.05, 0.06);
    },
    blaster() {
      b(0.2, 0.08, 0.05, acc, 0, 0); c(0.022, 0.022, 0.1, steel, 0.14, 0.01, 10); c(0.03, 0.03, 0.015, mat(0xf1e6d2), 0.11, 0.01, 10); c(0.03, 0.03, 0.015, mat(0xf1e6d2), 0.15, 0.01, 10);
      b(0.035, 0.09, 0.03, steel, -0.05, -0.075, 0.25); b(0.08, 0.03, 0.012, steel, -0.04, 0.05);
      ball(g, 0.02, glow(tint, 2), 0.2, 0.01, 0).castShadow = false;
    }
  })[kind]();
  return { g, parts };
}
const BUTT = { rifle: 0.29, shotgun: 0.33, sniper: 0.36, launcher: 0.37 };      // how far behind its middle a long gun ends

// A toy racing car, nose to +x, wheels on y = 0.
function car(parent, tint, tint2) {
  const g = new THREE.Group(), parts = [];
  parent.add(g);
  const dark = mat(0x23252e), a = mat(tint), a2 = mat(tint2);
  const b = (w, h, d, m, x, y, z = 0) => parts.push(box(g, w, h, d, m, x, y, z, 0));
  b(0.19, 0.018, 0.085, dark, 0, 0.03); b(0.15, 0.035, 0.07, a, -0.005, 0.055); b(0.06, 0.022, 0.06, a, 0.085, 0.046);
  b(0.06, 0.025, 0.045, mat(0x1c1f3a), -0.01, 0.084); b(0.1, 0.004, 0.02, a2, 0.0, 0.074);
  b(0.028, 0.006, 0.104, a2, -0.098, 0.102); b(0.008, 0.04, 0.008, dark, -0.092, 0.082, 0.03); b(0.008, 0.04, 0.008, dark, -0.092, 0.082, -0.03);
  b(0.02, 0.008, 0.112, dark, 0.102, 0.03); b(0.02, 0.008, 0.112, dark, -0.102, 0.03);
  for (const x of [-0.065, 0.065]) for (const z of [-0.052, 0.052]) {
    const w = cyl(g, 0.028, 0.028, 0.026, dark, x, 0.028, z, 12), h = cyl(g, 0.014, 0.014, 0.03, a2, x, 0.028, z, 8);
    w.rotation.x = h.rotation.x = Math.PI / 2;
    parts.push(w, h);
  }
  for (const x of [-0.106, 0.106]) for (const z of [-0.054, 0.054]) parts.push(cyl(g, 0.012, 0.012, 0.008, a2, x, 0.038, z, 8));
  fuse(g, parts);
  g.traverse((o) => { o.userData.walkThrough = true; });
  return g;
}

// A yo-yo, its axle along z.
function yoyo(g, tint, x, y, z) {
  const m = mat(tint), parts = [];
  for (const s of [-1, 1]) {
    const d = cyl(g, 0.045, 0.036, 0.018, m, x, y, z + s * 0.012, 16);
    d.rotation.x = s * Math.PI / 2;
    const capm = cyl(g, 0.018, 0.018, 0.004, mat(0xf1e6d2), x, y, z + s * 0.022, 10);
    capm.rotation.x = Math.PI / 2;
    parts.push(d, capm);
  }
  return parts;
}

// A closed band between two rings of points, as triangles.
function bands(pairs, material) {
  const pos = [], idx = [];
  for (const [A, B] of pairs) {
    const o = pos.length / 3, n = A.length;
    for (let i = 0; i < n; i++) pos.push(...A[i], ...B[i]);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(o + 2 * i, o + 2 * j, o + 2 * i + 1, o + 2 * j, o + 2 * j + 1, o + 2 * i + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}
// Points round a running track: two straights of half-length a joined by turns of radius r.
function oval(a, r, y, n = 14) {
  const p = [];
  for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * Math.PI; p.push([a + Math.cos(t) * r, y, Math.sin(t) * r]); }
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 + (i / n) * Math.PI; p.push([-a + Math.cos(t) * r, y, Math.sin(t) * r]); }
  return p;
}
// Where a car is after running s along the lane of radius r, and which way it points.
function onLane(a, r, s, out) {
  const turn = Math.PI * r, lap = 4 * a + 2 * turn;
  s = ((s % lap) + lap) % lap;
  if (s < 2 * a) return out.set(-a + s, -r, 0);
  s -= 2 * a;
  if (s < turn) { const f = s / r; return out.set(a + r * Math.sin(f), -r * Math.cos(f), -f); }
  s -= turn;
  if (s < 2 * a) return out.set(a - s, r, Math.PI);
  const f = (s - 2 * a) / r;
  return out.set(-a - r * Math.sin(f), r * Math.cos(f), Math.PI - f);          // x, z, and the turn about y
}

// ------------------------------------------------------------- the catalogue
// Each builds itself into `g`, standing on y = 0 and facing +z. `c` is its
// main colour, `c2` a second one. Something that moves hands `life.anims` a
// function of (t, dt, life) to be called while anyone is near enough to see.

const THINGS = {
  bed(g, c, c2) {
    box(g, 1.2, 0.3, 2.1, mat(0x6b4a3a), 0, 0.17, 0, 0.04);
    box(g, 1.2, 0.9, 0.09, mat(0x6b4a3a), 0, 0.5, -1.03, 0.04);
    box(g, 1.1, 0.2, 1.98, mat(0xf1e6d2, { roughness: 1 }), 0, 0.42, 0.02, 0.08);
    box(g, 1.15, 0.13, 1.3, mat(c, { roughness: 1 }), 0, 0.52, 0.36, 0.06);
    box(g, 0.7, 0.13, 0.36, mat(c2, { roughness: 1 }), 0, 0.59, -0.72, 0.06);
  },
  desk(g, c) {
    const wood = mat(c);
    box(g, 1.4, 0.05, 0.65, wood, 0, 0.73, 0, 0.02);
    for (const [x, z] of [[-0.64, -0.27], [0.64, -0.27], [-0.64, 0.27], [0.64, 0.27]]) box(g, 0.05, 0.71, 0.05, wood, x, 0.355, z, 0.01);
    box(g, 0.55, 0.34, 0.03, mat(0x1c1f3a, { roughness: 0.4 }), 0, 1.0, -0.2, 0.01);
    put(g, new THREE.PlaneGeometry(0.5, 0.29), glow(0x9fc0ff, 0.9), 0, 1.0, -0.183).castShadow = false;
    box(g, 0.1, 0.1, 0.08, mat(0x1c1f3a), 0, 0.8, -0.2, 0.01);
  },
  chair(g, c) {
    const f = mat(c, { roughness: 1 });
    box(g, 0.44, 0.08, 0.42, f, 0, 0.46, 0, 0.03);
    box(g, 0.42, 0.44, 0.07, f, 0, 0.76, -0.2, 0.03);
    for (const [x, z] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) cyl(g, 0.02, 0.02, 0.42, mat(0x2a2d55), x, 0.21, z, 8);
  },
  sofa(g, c, c2) {
    const f = mat(c, { roughness: 1 });
    box(g, 1.7, 0.3, 0.8, f, 0, 0.25, 0, 0.1);
    box(g, 1.7, 0.5, 0.22, f, 0, 0.6, -0.3, 0.1);
    box(g, 0.22, 0.34, 0.8, f, -0.76, 0.5, 0, 0.09);
    box(g, 0.22, 0.34, 0.8, f, 0.76, 0.5, 0, 0.09);
    box(g, 0.4, 0.3, 0.14, mat(c2, { roughness: 1 }), 0.4, 0.55, -0.12, 0.06).rotation.x = -0.3;
  },
  table(g, c) {
    cyl(g, 0.45, 0.45, 0.05, mat(c), 0, 0.42, 0, 28);
    cyl(g, 0.05, 0.16, 0.4, mat(c), 0, 0.2, 0, 12);
    cyl(g, 0.07, 0.05, 0.1, mat(0xf1e6d2), 0.12, 0.5, 0.05, 14);
  },
  shelf(g, c, c2) {
    const wood = mat(c), w = 0.9, h = 1.9, d = 0.32;
    box(g, w, h, 0.03, wood, 0, h / 2, -d / 2 + 0.015, 0.008);
    for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) box(g, 0.04, h, d, wood, x, h / 2, 0, 0.008);
    const palette = [c2, 0xc9788a, 0x5fcfc0, 0xf1c27d, 0x7f8de0, 0xe9e2f5];
    const books = [];
    for (let r = 0; r < 5; r++) {
      const y = 0.03 + r * (h - 0.06) / 4;
      box(g, w, 0.035, d, wood, 0, y, 0, 0.008);
      if (r === 4) break;
      for (let i = 0, x = -w / 2 + 0.09; x < w / 2 - 0.1; i++) {
        const bw = 0.04 + ((i * 7 + r * 3) % 5) * 0.008, bh = 0.22 + ((i * 5 + r) % 4) * 0.03;
        if ((i + r * 2) % 6 !== 5) books.push(box(g, bw, bh, d * 0.75, mat(palette[(i + r) % palette.length], { roughness: 0.9 }), x + bw / 2, y + 0.018 + bh / 2, 0, 0.005));
        x += bw + 0.006;
      }
    }
    fuse(g, books);
  },
  plant(g, c, c2) {
    cyl(g, 0.19, 0.14, 0.32, mat(c2, { roughness: 0.9 }), 0, 0.16, 0);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, tilt = 0.3 + (i % 3) * 0.25, len = 0.5 + (i % 4) * 0.12;
      const leaf = ball(g, 0.5, mat(c, { roughness: 0.9 }), Math.cos(a) * Math.sin(tilt) * len / 2, 0.32 + Math.cos(tilt) * len / 2, -Math.sin(a) * Math.sin(tilt) * len / 2);
      leaf.scale.set(0.09, len / 2, 0.22);
      leaf.rotation.set(0, a, -tilt, "YXZ");
    }
  },
  tree(g, c, c2) {
    cyl(g, 0.07, 0.1, 0.9, mat(c2), 0, 0.45, 0, 10);
    ball(g, 0.5, mat(c, { roughness: 1 }), 0, 1.25, 0);
    ball(g, 0.36, mat(c, { roughness: 1 }), 0.3, 1.0, 0.1);
    ball(g, 0.34, mat(c, { roughness: 1 }), -0.28, 1.05, -0.12);
  },
  lamp(g, c) {
    cyl(g, 0.16, 0.18, 0.03, mat(0x2a2d55), 0, 0.015, 0);
    cyl(g, 0.015, 0.015, 1.3, mat(0x2a2d55), 0, 0.66, 0, 8);
    cyl(g, 0.14, 0.22, 0.28, glow(c, 1.5), 0, 1.4, 0, 20).castShadow = false;
  },
  rug(g, c, c2) {
    const m1 = mat(c, { roughness: 1 }), m2 = mat(c2, { roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const ring = cyl(g, 1.1 - i * 0.26, 1.1 - i * 0.26, 0.012 + i * 0.002, i % 2 ? m2 : m1, 0, 0.006 + i * 0.001, 0, 40);
      ring.castShadow = false;
    }
  },
  tv(g, c) {
    box(g, 1.05, 0.38, 0.36, mat(c), 0, 0.19, 0, 0.03);
    box(g, 0.92, 0.54, 0.05, mat(0x1c1f3a, { roughness: 0.4 }), 0, 0.7, 0, 0.02);
    put(g, new THREE.PlaneGeometry(0.86, 0.48), glow(0x7fe0d0, 0.8), 0, 0.7, 0.027).castShadow = false;
  },
  fire(g, c) {
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ball(g, 0.09, mat(0x6f6a78, { roughness: 1 }), Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3); }
    put(g, new THREE.ConeGeometry(0.16, 0.42, 10), glow(c, 2.4), 0, 0.26, 0).castShadow = false;
    put(g, new THREE.ConeGeometry(0.09, 0.3, 8), glow(0xfff0c0, 2.6), 0.03, 0.22, 0.02).castShadow = false;
  },
  crate(g, c) {
    box(g, 0.5, 0.5, 0.5, mat(c), 0, 0.25, 0, 0.03);
    box(g, 0.36, 0.36, 0.36, mat(c), 0.04, 0.68, 0.02, 0.03).rotation.y = 0.4;
  },
  // A wall of guns over a locker. Stands against the wall behind it.
  guns(g, c, c2) {
    const W = 2, zb = -0.15, zg = zb + 0.05, parts = [], steel = mat(0x444a57);
    const b = (w, h, d, m, x, y, z) => parts.push(box(g, w, h, d, m, x, y, z, 0));
    b(W, 1.36, 0.04, mat(c), 0, 1.3, zb);
    b(W + 0.06, 0.04, 0.07, mat(c2), 0, 2.0, zb + 0.015); b(W + 0.06, 0.04, 0.07, mat(c2), 0, 0.6, zb + 0.015);
    const tints = [c2, 0xc9583a, 0x4f8fae, 0x5a6a3a, 0xd9d2c0];
    const rows = [
      [1.8, ["sniper", -0.48], ["launcher", 0.52]],
      [1.52, ["rifle", -0.62], ["rifle", 0.08], ["smg", 0.72]],
      [1.22, ["shotgun", -0.6], ["rifle", 0.1], ["blaster", 0.78]],
      [0.94, ["pistol", -0.84], ["pistol", -0.6], ["revolver", -0.34], ["pistol", -0.08], ["blaster", 0.22], ["smg", 0.68]]
    ];
    let n = 0;
    for (const [y, ...row] of rows) {
      b(W - 0.12, 0.02, 0.03, steel, 0, y, zb + 0.03);
      for (const [kind, x] of row) parts.push(...gun(g, kind, tints[n++ % tints.length], x, y, zg + 0.012).parts);
    }
    b(W, 0.56, 0.34, steel, 0, 0.28, 0.02); b(W + 0.01, 0.03, 0.345, mat(c2), 0, 0.47, 0.02);
    for (let i = 0; i < 4; i++) b(0.16, 0.02, 0.02, mat(0x1c1f24), -0.75 + i * 0.5, 0.3, 0.2);
    fuse(g, parts);
  },
  // Long guns stood in a row on the floor.
  rack(g, c, c2) {
    const parts = [], wood = mat(c);
    const b = (w, h, d, x, y, z) => parts.push(box(g, w, h, d, wood, x, y, z, 0));
    b(1.06, 0.08, 0.34, 0, 0.04, 0);
    b(0.04, 0.72, 0.3, -0.51, 0.4, 0); b(0.04, 0.72, 0.3, 0.51, 0.4, 0);
    b(1.06, 0.03, 0.04, 0, 0.6, -0.07);
    const tints = [c2, 0x5a6a3a, 0x4f8fae, 0xc9583a, 0xd9d2c0];
    ["rifle", "shotgun", "sniper", "rifle", "launcher"].forEach((kind, i) => {
      const one = gun(g, kind, tints[i], -0.4 + i * 0.2, 0.08 + BUTT[kind], -0.02);
      one.g.rotation.set(-0.08, 0, Math.PI / 2);          // on its butt, leaning back on the rail
      parts.push(...one.parts);
    });
    fuse(g, parts);
  },
  // Something to shoot at.
  target(g, c, c2) {
    const parts = [];
    parts.push(cyl(g, 0.2, 0.24, 0.04, mat(STEEL), 0, 0.02, 0, 14), cyl(g, 0.02, 0.02, 1.0, mat(STEEL), 0, 0.5, -0.03, 8));
    [[0.34, c2], [0.26, c], [0.17, c2], [0.08, c]].forEach(([r, k], i) => {
      const d = cyl(g, r, r, 0.03, mat(k), 0, 1.05, i * 0.004, 28);
      d.rotation.x = Math.PI / 2;
      parts.push(d);
    });
    fuse(g, parts);
  },
  // A circuit for toy racing cars, with two of them going round it.
  track(g, c, c2, life) {
    const a = 0.55, R = [0.27, 0.425, 0.58], y0 = 0.012, y1 = 0.06;
    const floor = bands([[oval(a, R[0], y0), oval(a, R[2], y0)]], new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
    const walls = bands(R.map((r) => [oval(a, r, y0), oval(a, r, y1)]), new THREE.MeshLambertMaterial({ color: c2, side: THREE.DoubleSide }));
    floor.receiveShadow = true;
    g.add(floor, walls);
    // The start: an arch over both lanes.
    const gate = [box(g, 0.03, 0.3, 0.03, mat(STEEL), 0, 0.15, R[0] - 0.03, 0), box(g, 0.03, 0.3, 0.03, mat(STEEL), 0, 0.15, R[2] + 0.03, 0), box(g, 0.04, 0.07, R[2] - R[0] + 0.1, mat(0xe0452e), 0, 0.3, (R[0] + R[2]) / 2, 0)];
    fuse(g, gate).userData.walkThrough = true;
    const at = new THREE.Vector3();
    [[0x2f7fe0, 0xffd24a, 0], [0xe0452e, 0xf1e6d2, 1]].forEach(([k, k2, lane], i) => {
      const one = car(g, k, k2), r = (R[lane] + R[lane + 1]) / 2;
      let s = i * 1.7;
      life.anims.push((t, dt, L) => {
        s += dt * (2.1 + i * 0.5) * (1 + L.boost * 1.2);
        onLane(a, r, s, at);
        one.position.set(at.x, y0, at.y);
        one.rotation.y = at.z;
      });
    });
  },
  // A workbench with cars and yo-yos waiting their turn.
  bench(g, c, c2) {
    const parts = [], wood = mat(c), steel = mat(STEEL);
    const b = (w, h, d, m, x, y, z) => parts.push(box(g, w, h, d, m, x, y, z, 0));
    b(1.4, 0.05, 0.56, wood, 0, 0.7, 0);
    for (const [x, z] of [[-0.64, -0.22], [0.64, -0.22], [-0.64, 0.22], [0.64, 0.22]]) b(0.05, 0.68, 0.05, steel, x, 0.34, z);
    b(1.3, 0.03, 0.46, wood, 0, 0.2, 0);
    b(0.3, 0.14, 0.18, mat(0xc9583a), -0.45, 0.795, -0.12); b(0.12, 0.02, 0.03, steel, -0.45, 0.875, -0.12);
    b(0.34, 0.2, 0.26, mat(0x5a6a3a), 0.38, 0.315, 0); b(0.3, 0.16, 0.24, mat(0x5a6a3a), -0.3, 0.295, 0.02);
    for (const [k, x] of [[0x5fcfc0, 0.5], [0xc9788a, 0.61], [0xffd24a, 0.4]]) {
      const ys = yoyo(g, k, 0, 0, 0);
      const flat = new THREE.Group();
      flat.position.set(x, 0.76 - 0.012, x > 0.55 ? -0.14 : 0.14);
      flat.rotation.x = Math.PI / 2;
      g.add(flat);
      for (const m of ys) flat.add(m);
      parts.push(...ys);
    }
    fuse(g, parts);
    [[0x3aa655, 0xf1e6d2, -0.1, 0.4], [0xf08a24, 0x1c1f3a, 0.12, -0.3], [0x9a5fd0, 0xffd24a, -0.38, 0.1]].forEach(([k, k2, x, turn]) => {
      const one = car(g, k, k2);
      one.position.set(x, 0.725, 0.1 - Math.abs(turn) * 0.2);
      one.rotation.y = turn;
    });
  },
  // Yo-yos on a board, each on its peg with its string let down a little.
  yoyos(g, c, c2) {
    const parts = [], zb = -0.15;
    const b = (w, h, d, m, x, y, z) => parts.push(box(g, w, h, d, m, x, y, z, 0));
    b(1.0, 0.72, 0.03, mat(c), 0, 1.45, zb);
    b(1.04, 0.03, 0.06, mat(c2), 0, 1.82, zb + 0.015); b(1.04, 0.03, 0.06, mat(c2), 0, 1.08, zb + 0.015);
    const tints = [0xe0452e, 0x5fcfc0, 0xffd24a, 0x9a5fd0, 0x3aa655, 0xf08a24, 0x2f7fe0, 0xc9788a];
    tints.forEach((k, i) => {
      const x = -0.36 + (i % 4) * 0.24, y = 1.62 - Math.floor(i / 4) * 0.32, drop = 0.05 + ((i * 3) % 4) * 0.025;
      b(0.012, 0.012, 0.05, mat(STEEL), x, y + drop + 0.045, zb + 0.035);
      b(0.004, drop, 0.004, mat(0xf1e6d2), x, y + 0.045 + drop / 2, zb + 0.055);
      parts.push(...yoyo(g, k, x, y, zb + 0.055));
    });
    fuse(g, parts);
  }
};

const DEFAULT = {
  bed: ["#3f7f8f", "#d9cbe8"], desk: ["#7a5340", "#7a5340"], chair: ["#7f8de0", "#7f8de0"], sofa: ["#c9788a", "#f1c27d"],
  table: ["#7a5340", "#7a5340"], shelf: ["#4d3429", "#9a7fd1"], plant: ["#4fae8e", "#d08a63"], tree: ["#4fae8e", "#6b4a3a"],
  lamp: ["#ffcf8a", "#ffcf8a"], rug: ["#c9788a", "#e9e2f5"], tv: ["#4d3429", "#4d3429"], fire: ["#ff9a4a", "#ff9a4a"], crate: ["#b98a5a", "#b98a5a"],
  guns: ["#7d838f", "#e0a030"], rack: ["#4d3429", "#e0a030"], target: ["#d0452e", "#f1e6d2"], track: ["#3a6fb0", "#e9e2f5"],
  bench: ["#6b4a3a", "#e0a030"], yoyos: ["#7d838f", "#e0a030"]
};

// ------------------------------------------------------------ whoever lives there
// A figure of the owner, at home: playing with a yo-yo, turning to look at a
// visitor, and every so often leaping into the air to shout something.

function shoutBubble(text) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 300;
  const g = c.getContext("2d"), n = 18;
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, k = i % 2 ? 0.8 : 1;
    g.lineTo(256 + Math.cos(a) * 244 * k, 150 + Math.sin(a) * 138 * k);
  }
  g.closePath();
  g.fillStyle = "#fff1cf";
  g.fill();
  g.lineWidth = 9;
  g.lineJoin = "round";
  g.strokeStyle = "#2b1d1a";
  g.stroke();
  g.font = "900 128px 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#e0452e";
  g.fillText(text, 256, 158, 330);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, color: 0xd8d8d8 }));
  s.visible = false;
  return s;
}

const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const ARM = 0.19;

function makeHost(H, name) {
  const fig = figure(H.look || {}), root = fig.root, says = String(H.says || "");
  const turn = +H.turn || 0;
  root.rotation.y = turn;

  const open = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), new THREE.MeshBasicMaterial({ color: 0x5a1a1a }));
  open.position.set(0, -0.078, 0.187);
  open.scale.set(1, 1.15, 0.4);
  open.visible = false;
  fig.head.add(open);

  const bubble = says ? shoutBubble(says) : null;
  if (bubble) root.add(bubble);

  // The yo-yo and its string, hung from the right hand.
  const yo = new THREE.Group(), spin = new THREE.Group();
  yo.add(spin);
  root.add(yo);
  const halves = yoyo(spin, (H.look && H.look.toy) || 0xe0452e, 0, 0, 0);
  spin.rotation.y = Math.PI / 2;                       // axle across, so it spins as it falls
  fuse(spin, halves);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 5), new THREE.MeshBasicMaterial({ color: 0xf1e6d2 }));
  yo.add(string);
  yo.traverse((o) => { o.userData.walkThrough = true; o.castShadow = false; });

  const st = { shout: -1, next: 4 + Math.random() * 3, fired: false, blink: 0, nextBlink: 2, yaw: turn };
  const hand = new THREE.Vector3();

  function shout(aloud) {
    if (st.shout >= 0 || !says) return;
    st.shout = 0;
    st.fired = false;
    st.next = 8 + Math.random() * 7;
    if (aloud && window.speechSynthesis) {
      try {
        const u = new SpeechSynthesisUtterance(says);
        u.lang = H.lang || "zh-CN";
        u.rate = 1.2;
        u.pitch = 1.3;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch (e) { /* a silent shout */ }
    }
  }

  // visitor: where a caller stands in the home's own frame, if there is one.
  function tick(t, dt, visitor, life) {
    const k = (r) => 1 - Math.exp(-dt * r);
    st.next -= dt;
    if (st.next < 0) shout(false);

    let up = 0, air = 0, squat = 0, pop = 0;
    if (st.shout >= 0) {
      const u = (st.shout += dt);
      const f = (u - 0.22) / 0.6;
      air = f > 0 && f < 1 ? 4 * f * (1 - f) : 0;
      squat = u < 0.22 ? Math.sin((u / 0.22) * Math.PI / 2) : u < 0.3 ? 1 - (u - 0.22) / 0.08 : u > 0.82 && u < 1.05 ? Math.sin(((u - 0.82) / 0.23) * Math.PI) * 0.7 : 0;
      up = smooth(0.14, 0.34, u) * (1 - smooth(1.5, 1.9, u));
      pop = smooth(0.18, 0.3, u) * (1 + 0.25 * Math.max(0, 1 - (u - 0.3) / 0.2) * (u > 0.3 ? 1 : 0)) * (1 - smooth(1.75, 2.0, u));
      if (u > 0.22 && !st.fired) { st.fired = true; life.boost = 1; }
      if (u > 2.05) st.shout = -1;
    }

    // Turn to whoever has come in.
    let want = turn;
    if (visitor) {
      const dx = visitor.x - root.position.x, dz = visitor.z - root.position.z;
      if (Math.hypot(dx, dz) < 4.5) want = Math.atan2(dx, dz);
    }
    st.yaw += Math.atan2(Math.sin(want - st.yaw), Math.cos(want - st.yaw)) * k(4);
    root.rotation.y = st.yaw;
    root.position.y = air * 0.42;

    const by = HIP - squat * 0.055 + Math.sin(t * 2) * 0.004;
    fig.body.position.y = by;
    fig.body.rotation.x = squat * 0.12;
    const rx = -0.55 + Math.sin(t * 4.2 + 0.6) * 0.1, rz = 0.3;
    fig.arms[0].rotation.set(-0.2 * up, 0, -0.3 - 2.45 * up);
    fig.arms[1].rotation.set(rx * (1 - up) - 0.2 * up, 0, rz + 2.45 * up);
    fig.legs[0].rotation.set(0, 0, -0.5 * air);
    fig.legs[1].rotation.set(0, 0, 0.5 * air);
    fig.head.rotation.x = -0.3 * up + Math.sin(t * 0.7) * 0.02;
    if (fig.tail) fig.tail.rotation.x = 0.06 + Math.sin(t * 1.7) * 0.05 + air * 0.9 + up * 0.25;

    st.nextBlink -= dt;
    if (st.nextBlink < 0) { st.blink = 1; st.nextBlink = 2 + Math.random() * 4; }
    st.blink = Math.max(0, st.blink - dt * 8);
    for (const e of fig.eyes) e.scale.y = 1.3 * Math.max(0.12, (1 - st.blink) * (1 - 0.55 * up));
    fig.mouth.visible = up < 0.5;
    open.visible = up >= 0.5;

    // The yo-yo runs down its string and back, until both hands go up.
    yo.visible = up < 0.15;
    if (yo.visible) {
      hand.set(0.125 + ARM * Math.sin(rz), by + 0.27 - ARM * Math.cos(rz) * Math.cos(rx) - 0.04, -ARM * Math.cos(rz) * Math.sin(rx));
      const drop = 0.035 + 0.27 * (0.5 - 0.5 * Math.cos(t * 4.2));
      spin.position.set(hand.x, hand.y - drop, hand.z);
      spin.rotation.x = t * 22;
      string.position.set(hand.x, hand.y - drop / 2, hand.z);
      string.scale.y = drop;
    }

    if (bubble) {
      bubble.visible = pop > 0.02;
      bubble.position.set(0, 1.52 + air * 0.12, 0);
      bubble.scale.set(1.25 * pop, 0.73 * pop, 1);
      bubble.material.rotation = Math.sin(t * 38) * 0.035 * up;
    }
  }

  return { root, name, says, shout, tick };
}

function nameplate(text, colour) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d");
  g.font = "italic 500 72px 'Cormorant Garamond', Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,.6)";
  g.shadowBlur = 12;
  g.fillStyle = colour;
  g.fillText(text, 256, 66, 490);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(4, 1, 1);
  return s;
}

/*
 * d: one home's description (see _data/homes/). Returns
 *   { group, name, w, d, sky: { low, mid, high }, lamp, host, tick, ... }
 * with `group` placed where the description says and not yet added to anything.
 */
export function buildHome(d, key = "home") {
  const g = new THREE.Group();
  const [w, dp] = (d.size || [5, 4]).map((v) => Math.min(8, Math.max(3, +v || 4)));
  const R = d.room || {};
  const wall = mat(col(R.wall, "#4a5a7a")), trim = mat(col(R.trim, "#6a7aa0")), slab = mat(col(R.base, "#2a2d45"));
  const floor = mat(col(R.floor, "#9a6a50"), { roughness: 0.9 });
  const T = 0.2, H = 2.7, x0 = -w / 2, z0 = -dp / 2;

  box(g, w + T, 0.12, dp + T, slab, -T / 2, -0.19, -T / 2, 0.04);
  box(g, w, 0.13, dp, floor, 0, -0.065, 0, 0.02).castShadow = false;
  // The side wall is its own group: when the home is moored to a visitor it
  // would stand between them and the view, so it is lifted away.
  const side = new THREE.Group();
  g.add(side);
  box(side, T, H, dp + T, wall, x0 - T / 2, H / 2 - 0.12, -T / 2, 0.03);
  box(g, w, H, T, wall, 0, H / 2 - 0.12, z0 - T / 2, 0.03);
  box(side, 0.03, 0.12, dp, trim, x0 + 0.015, 0.06, 0, 0.01);
  box(g, w, 0.12, 0.03, trim, 0, 0.06, z0 + 0.015, 0.01);
  // A window in the back wall, lit from inside.
  box(g, 1.5, 1.1, 0.06, trim, w * 0.12, 1.55, z0 + 0.02, 0.02);
  put(g, new THREE.PlaneGeometry(1.36, 0.96), glow(col(R.window, "#ffd9a0"), 0.55), w * 0.12, 1.55, z0 + 0.055).castShadow = false;
  // A string of lights along the tops of the walls.
  const bulb = glow(col(R.lights, "#ffc98a"), 2.2), bg = new THREE.SphereGeometry(0.035, 8, 6);
  const alongSide = [], alongBack = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10, sag = Math.sin(u * Math.PI * 3) * 0.06;
    alongSide.push(put(side, bg, bulb, x0 + 0.06, H - 0.35 + sag, z0 + 0.2 + u * (dp - 0.4)));
    alongBack.push(put(g, bg, bulb, x0 + 0.2 + u * (w - 0.4), H - 0.35 + sag, z0 + 0.06));
  }
  fuse(side, alongSide, bulb);
  fuse(g, alongBack, bulb);

  const life = { anims: [], boost: 0 };          // what moves in here, and how stirred up it is
  let lamp = new THREE.Vector3(0, 1.4, 0);
  for (const t of d.things || []) {
    const make = THINGS[t.is];
    if (!make) continue;
    const part = new THREE.Group(), at = t.at || [0, 0];
    part.position.set(Math.max(x0 + 0.2, Math.min(-x0 - 0.2, +at[0] || 0)), 0, Math.max(z0 + 0.2, Math.min(-z0 - 0.2, +at[1] || 0)));
    part.rotation.y = +t.turn || 0;
    const s = Math.min(1.6, Math.max(0.5, +t.scale || 1));
    part.scale.setScalar(s);
    make(part, col(t.colour, DEFAULT[t.is][0]), col(t.colour2, DEFAULT[t.is][1]), life);
    g.add(part);
    if (t.is === "lamp" || t.is === "fire") lamp = new THREE.Vector3(part.position.x, t.is === "lamp" ? 1.4 : 0.5, part.position.z);
  }

  let host = null;
  if (d.host) {
    host = makeHost(d.host, String(d.owner || d.name || key));
    const at = d.host.at || [0, 0];
    host.root.position.set(Math.max(x0 + 0.3, Math.min(-x0 - 0.3, +at[0] || 0)), 0, Math.max(z0 + 0.3, Math.min(-z0 - 0.3, +at[1] || 0)));
    g.add(host.root);
  }

  const name = String(d.name || key);
  const plate = nameplate(name, "#fff4dc");
  plate.position.set(0, H + 0.9, 0);
  g.add(plate);

  // The world it keeps for company.
  let planet = null;
  if (d.planet !== false) {
    const P = d.planet || {};
    planet = new THREE.Group();
    const body = ball(planet, 1, mat(col(P.colour, "#c9788a"), { roughness: 1 }), 0, 0, 0);
    body.castShadow = body.receiveShadow = false;
    if (P.ring !== false) {
      const ring = put(planet, new THREE.RingGeometry(1.35, 2.05, 48), new THREE.MeshBasicMaterial({ color: col(P.ring, "#f1c27d"), side: THREE.DoubleSide, transparent: true, opacity: 0.7 }), 0, 0, 0);
      ring.rotation.x = Math.PI / 2 - 0.35;
      ring.castShadow = false;
    }
    planet.scale.setScalar(Math.min(14, Math.max(2, +P.size || 7)));
    planet.position.set(-26, 9, -30);
    g.add(planet);
  }

  const at = d.at || [40, 0, 40];
  g.position.set(+at[0] || 0, +at[1] || 0, +at[2] || 0);
  g.rotation.y = +d.turn || 0;

  // The small things, which from far off are not worth drawing.
  const small = [];
  g.traverse((o) => {
    if (!o.isMesh || o === (planet && planet.children[0])) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const sc = new THREE.Vector3();
    o.updateWorldMatrix(true, false);
    o.getWorldScale(sc);
    if (o.geometry.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z) < 0.24) small.push(o);
  });

  const S = d.sky || {}, caller = new THREE.Vector3();
  return {
    group: g, name, key, w, d: dp, lamp, planet, plate, side, small, far: false, host,
    // Called while the home is near enough to be seen in detail. `visitor` is where a caller stands in the world, if one is aboard.
    tick(t, dt, visitor) {
      life.boost = Math.max(0, life.boost - dt * 0.45);
      for (const f of life.anims) f(t, dt, life);
      if (host) host.tick(t, dt, visitor ? g.worldToLocal(caller.copy(visitor)) : null, life);
    },
    owner: d.owner || "",
    sky: { low: col(S.low, "#2a1640"), mid: col(S.mid, "#141a44"), high: col(S.high, "#070a1c") },
    home: g.position.clone(), turn: g.rotation.y
  };
}

export const CATALOGUE = Object.keys(THINGS);
