/*
 * Mimi: an orange tabby with a little white round her mouth.
 *
 * She is one continuous skin, not a set of parts. Her shape is described as a
 * few dozen soft blobs (round cones along the bones, ellipsoids for the
 * ribcage, haunches, cheeks and muzzle) that melt into one another; that
 * field is turned into a single mesh when the page loads. Each point of the
 * skin is then tied to the bones of whichever blobs formed it, so a shoulder
 * moves with the chest and the leg at once and nothing creases like a hinge.
 *
 * The coat is painted per pixel from where a point sat on her in the rest
 * pose: tabby bands on the flanks, rings on the legs and tail, the M on her
 * forehead, the white lip and chin, the pink nose and the line of her mouth.
 *
 * Nothing is a recorded animation. A pose is a handful of numbers, the legs
 * are solved backwards from where the paws should be, and a small planner
 * strings walks, jumps, sits and naps together between the places the room
 * offers.
 *
 * Her own frame: +x is forward, +y up, and she stands on y = 0. Lengths are
 * metres at life size; SCALE makes her a little larger than life.
 */
import * as THREE from "three";

const SCALE = 1.25;
const CELL = 0.0042;       // size of a cell of the grid the skin is cut from
const KREF = 0.008;

const FUR = { coat: "#d6975a", stripe: "#b26a2c", pale: "#efc998", white: "#fdf6ea", pink: "#e89a92", line: "#5a2f1c" };

// ------------------------------------------------------------- the skeleton

const DEF = [];
const def = (name, parent, x, y, z = 0) => DEF.push({ name, parent, p: [x, y, z] });

def("hips", null, -0.12, 0.2);
def("spine1", "hips", -0.045, 0.203);
def("spine2", "spine1", 0.03, 0.203);
def("chest", "spine2", 0.1, 0.2);
def("neck", "chest", 0.15, 0.235);
def("head", "neck", 0.185, 0.275);
const TAIL = 7, TAIL_LEN = 0.04;
for (let i = 0; i < TAIL; i++) def("tail" + i, i ? "tail" + (i - 1) : "hips", -0.168 - i * TAIL_LEN, 0.228);
const FZ = 0.046, RZ = 0.052;
for (const [s, t] of [[1, "l"], [-1, "r"]]) {
  def("f" + t + "0", "chest", 0.115, 0.165, s * FZ);
  def("f" + t + "1", "f" + t + "0", 0.09, 0.105, s * FZ);
  def("f" + t + "2", "f" + t + "1", 0.1, 0.048, s * FZ);
  def("r" + t + "0", "hips", -0.12, 0.18, s * RZ);
  def("r" + t + "1", "r" + t + "0", -0.075, 0.125, s * RZ);
  def("r" + t + "2", "r" + t + "1", -0.135, 0.078, s * RZ);
}
const BI = Object.fromEntries(DEF.map((d, i) => [d.name, i]));
const JP = (name) => DEF[BI[name]].p;

const HEAD_C = [0.24, 0.31, 0];
const HS = 1.35;            // her head is big for her body, as a kitten's is
const NOSE_DY = -0.018 * HS;        // middle of the skull

// ---------------------------------------------------------------- the blobs

const BODY = 0, LEG = 1, TAILT = 2, HEADT = 3;
const PR = [];

// A round cone from a to b that belongs to bone `own`, handing over to the
// neighbouring bones across its two ends. `sz` squashes it sideways.
function cone(a, ra, b, rb, own, { prev = null, next = null, k = 0.012, sz = 1, tag = BODY } = {}) {
  const A = [a[0], a[1], a[2] / sz], Bv = [b[0], b[1], b[2] / sz];
  const ab = [Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]];
  const r = Math.max(ra, rb);
  PR.push({
    cone: true, A, ab, ab2: ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9, ra, rb, sz, k, tag,
    own: BI[own], prev: prev ? BI[prev] : -1, next: next ? BI[next] : -1,
    lo: [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r],
    hi: [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r]
  });
}
function ell(c, r, w, { k = 0.012, tag = BODY } = {}) {
  if (typeof r === "number") r = [r, r, r];
  PR.push({
    cone: false, c, r, k, tag, w: Object.entries(w).map(([n, v]) => [BI[n], v]),
    lo: [c[0] - r[0], c[1] - r[1], c[2] - r[2]], hi: [c[0] + r[0], c[1] + r[1], c[2] + r[2]]
  });
}
const off = (p, dx, dy, dz = 0) => [p[0] + dx, p[1] + dy, p[2] + dz];

// Trunk: short and round, a well-fed cat.
{
  const o = { sz: 0.92, k: 0.013 };
  ell([-0.15, 0.2, 0], [0.06, 0.07, 0.062], { hips: 1 }, o);
  cone(JP("hips"), 0.072, JP("spine1"), 0.078, "hips", { ...o, next: "spine1" });
  cone(JP("spine1"), 0.078, JP("spine2"), 0.082, "spine1", { ...o, prev: "hips", next: "spine2" });
  cone(JP("spine2"), 0.082, JP("chest"), 0.08, "spine2", { ...o, prev: "spine1", next: "chest" });
  cone(JP("chest"), 0.078, JP("neck"), 0.062, "chest", { ...o, prev: "spine2", next: "neck" });
  cone(JP("neck"), 0.06, JP("head"), 0.055, "neck", { prev: "chest", next: "head", k: 0.011 });
  ell([0.135, 0.175, 0], [0.05, 0.052, 0.048], { chest: 1 }, o);            // breast
}

// Tail.
for (let i = 0; i < TAIL; i++) {
  const a = JP("tail" + i), b = i < TAIL - 1 ? JP("tail" + (i + 1)) : off(a, -TAIL_LEN, 0);
  const r = (j) => 0.0195 - 0.0007 * j;
  cone(a, r(i), b, r(i + 1), "tail" + i, {
    prev: i ? "tail" + (i - 1) : "hips", next: i < TAIL - 1 ? "tail" + (i + 1) : null, k: 0.008, tag: TAILT
  });
}

// Legs: short and sturdy, with round paws.
for (const [s, t] of [[1, "l"], [-1, "r"]]) {
  const f0 = JP("f" + t + "0"), f1 = JP("f" + t + "1"), f2 = JP("f" + t + "2");
  ell([0.105, 0.19, s * 0.045], [0.045, 0.06, 0.034], { chest: 0.55, ["f" + t + "0"]: 0.45 });       // shoulder
  cone(f0, 0.034, f1, 0.027, "f" + t + "0", { prev: "chest", next: "f" + t + "1", k: 0.009, tag: LEG });
  cone(f1, 0.026, f2, 0.02, "f" + t + "1", { prev: "f" + t + "0", next: "f" + t + "2", k: 0.007, tag: LEG });
  cone(f2, 0.02, off(f2, 0.01, -0.028), 0.019, "f" + t + "2", { prev: "f" + t + "1", k: 0.006, tag: LEG });
  ell(off(f2, 0.016, -0.033), [0.023, 0.015, 0.0225], { ["f" + t + "2"]: 1 }, { k: 0.005, tag: LEG });
  for (const dz of [-0.014, -0.0047, 0.0047, 0.014]) {
    ell(off(f2, 0.034 - Math.abs(dz) * 0.35, -0.037, dz), 0.007, { ["f" + t + "2"]: 1 }, { k: 0.003, tag: LEG });
  }

  const r0 = JP("r" + t + "0"), r1 = JP("r" + t + "1"), r2 = JP("r" + t + "2");
  ell([-0.105, 0.16, s * 0.05], [0.058, 0.07, 0.038], { hips: 0.35, ["r" + t + "0"]: 0.65 });        // haunch
  cone(r0, 0.05, r1, 0.035, "r" + t + "0", { prev: "hips", next: "r" + t + "1", k: 0.01, tag: LEG });
  cone(r1, 0.032, r2, 0.02, "r" + t + "1", { prev: "r" + t + "0", next: "r" + t + "2", k: 0.008, tag: LEG });
  cone(r2, 0.019, off(r2, 0.014, -0.058), 0.019, "r" + t + "2", { prev: "r" + t + "1", k: 0.006, tag: LEG });
  ell(off(r2, 0.02, -0.063), [0.023, 0.015, 0.0225], { ["r" + t + "2"]: 1 }, { k: 0.005, tag: LEG });
  for (const dz of [-0.014, -0.0047, 0.0047, 0.014]) {
    ell(off(r2, 0.038 - Math.abs(dz) * 0.35, -0.067, dz), 0.007, { ["r" + t + "2"]: 1 }, { k: 0.003, tag: LEG });
  }
}

// Head: a round skull, wide cheeks, a short muzzle, features kept small and
// low on the face.
{
  const o = { k: 0.007, tag: HEADT }, h = { head: 1 }, C = HEAD_C;
  const at = (x, y, z = 0) => off(C, x * HS, y * HS, z * HS);
  ell(C, [0.054 * HS, 0.052 * HS, 0.056 * HS], h, o);
  for (const s of [-1, 1]) {
    ell(at(0.008, -0.022, s * 0.034), 0.03 * HS, h, o);            // cheek
    ell(at(0.04, -0.03, s * 0.0105), 0.0145 * HS, h, o);           // whisker pad
    ell(at(-0.006, 0.04, s * 0.036), 0.01 * HS, h, o);             // root of the ear
  }
  cone(at(0.02, -0.004), 0.024 * HS, at(0.046, -0.017), 0.012 * HS, "head", o);  // bridge of the nose
  ell(at(0.034, -0.04), 0.012 * HS, h, o);                         // chin
  ell(at(0.0555, -0.018), 0.0045 * HS, h, { k: 0.003, tag: HEADT });             // nose
}

const SOCKETS = [];        // spheres cut out of the skin, for the eyes

function dist(pr, x, y, z) {
  if (pr.cone) {
    const A = pr.A, ab = pr.ab, px = x - A[0], py = y - A[1], pz = z / pr.sz - A[2];
    let t = (px * ab[0] + py * ab[1] + pz * ab[2]) / pr.ab2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    pr.t = t;
    const dx = px - ab[0] * t, dy = py - ab[1] * t, dz = pz - ab[2] * t;
    return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (pr.ra + (pr.rb - pr.ra) * t)) * pr.sz;
  }
  const c = pr.c, r = pr.r, ux = (x - c[0]) / r[0], uy = (y - c[1]) / r[1], uz = (z - c[2]) / r[2];
  const k0 = Math.sqrt(ux * ux + uy * uy + uz * uz);
  const k1 = Math.sqrt((ux / r[0]) ** 2 + (uy / r[1]) ** 2 + (uz / r[2]) ** 2);
  return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}

const smax = (a, b) => { const h = Math.max(0.002 - Math.abs(a - b), 0) / 0.002; return Math.max(a, b) + h * h * 0.0005; };

// Signed distance to the skin, roughly: negative inside her.
function field(x, y, z) {
  let sum = 0;
  for (let i = 0; i < PR.length; i++) {
    const pr = PR[i], m = pr.k * 7;
    if (x < pr.lo[0] - m || x > pr.hi[0] + m || y < pr.lo[1] - m || y > pr.hi[1] + m || z < pr.lo[2] - m || z > pr.hi[2] + m) continue;
    sum += Math.exp(-dist(pr, x, y, z) / pr.k);
  }
  let s = sum > 1e-12 ? -Math.log(sum) * KREF : 0.05;
  for (const k of SOCKETS) {
    s = smax(s, k[3] - Math.hypot(x - k[0], y - k[1], z - k[2]));
  }
  return s;
}

// Walk in from in front of her face until the skin is met.
function faceX(y, z) {
  let x = HEAD_C[0] + 0.1;
  while (field(x, y, z) > 0 && x > HEAD_C[0]) x -= 0.0004;
  return x;
}

function buildSkin(face) {
  const lo = [-0.5, -0.012, -0.12], hi = [0.36, 0.48, 0.12];
  const nx = Math.ceil((hi[0] - lo[0]) / CELL) + 1, ny = Math.ceil((hi[1] - lo[1]) / CELL) + 1, nz = Math.ceil((hi[2] - lo[2]) / CELL) + 1;
  const S = new Float32Array(nx * ny * nz);
  const clampI = (v, n) => (v < 0 ? 0 : v > n - 1 ? n - 1 : v);

  for (const pr of PR) {
    const m = pr.k * 7;
    const i0 = clampI(Math.floor((pr.lo[0] - m - lo[0]) / CELL), nx), i1 = clampI(Math.ceil((pr.hi[0] + m - lo[0]) / CELL), nx);
    const j0 = clampI(Math.floor((pr.lo[1] - m - lo[1]) / CELL), ny), j1 = clampI(Math.ceil((pr.hi[1] + m - lo[1]) / CELL), ny);
    const k0 = clampI(Math.floor((pr.lo[2] - m - lo[2]) / CELL), nz), k1 = clampI(Math.ceil((pr.hi[2] + m - lo[2]) / CELL), nz);
    for (let k = k0; k <= k1; k++) {
      const z = lo[2] + k * CELL;
      for (let j = j0; j <= j1; j++) {
        const y = lo[1] + j * CELL;
        let n = i0 + nx * (j + ny * k);
        for (let i = i0; i <= i1; i++, n++) S[n] += Math.exp(-dist(pr, lo[0] + i * CELL, y, z) / pr.k);
      }
    }
  }
  for (let n = 0; n < S.length; n++) S[n] = S[n] > 1e-12 ? Math.min(0.05, -Math.log(S[n]) * KREF) : 0.05;
  for (const sk of SOCKETS) {
    const r = sk[3] + CELL * 2;
    for (let k = clampI(Math.floor((sk[2] - r - lo[2]) / CELL), nz); k <= clampI(Math.ceil((sk[2] + r - lo[2]) / CELL), nz); k++) {
      for (let j = clampI(Math.floor((sk[1] - r - lo[1]) / CELL), ny); j <= clampI(Math.ceil((sk[1] + r - lo[1]) / CELL), ny); j++) {
        for (let i = clampI(Math.floor((sk[0] - r - lo[0]) / CELL), nx); i <= clampI(Math.ceil((sk[0] + r - lo[0]) / CELL), nx); i++) {
          const d = sk[3] - Math.hypot(lo[0] + i * CELL - sk[0], lo[1] + j * CELL - sk[1], lo[2] + k * CELL - sk[2]);
          const n = i + nx * (j + ny * k);
          S[n] = smax(S[n], d);
        }
      }
    }
  }

  // Surface nets: one vertex in every cell the skin passes through, placed at
  // the average of where it crosses the cell's edges.
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cell = new Int32Array(cx * cy * cz).fill(-1);
  const cOff = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const cXYZ = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const pos = [], v = new Float32Array(8);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    const n = i + nx * (j + ny * k);
    let mask = 0;
    for (let c = 0; c < 8; c++) { v[c] = S[n + cOff[c]]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let cnt = 0, sx = 0, sy = 0, sz = 0;
    for (const [a, b] of EDGE) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += cXYZ[a][0] + t * (cXYZ[b][0] - cXYZ[a][0]);
      sy += cXYZ[a][1] + t * (cXYZ[b][1] - cXYZ[a][1]);
      sz += cXYZ[a][2] + t * (cXYZ[b][2] - cXYZ[a][2]);
      cnt++;
    }
    cell[i + cx * (j + cy * k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / cnt) * CELL, lo[1] + (j + sy / cnt) * CELL, lo[2] + (k + sz / cnt) * CELL);
  }
  const quads = [];
  const Cc = (i, j, k) => cell[i + cx * (j + cy * k)];
  for (let k = 1; k < cz; k++) for (let j = 1; j < cy; j++) for (let i = 1; i < cx; i++) {
    const n = i + nx * (j + ny * k), s0 = S[n] < 0;
    const out = s0 ? 1 : -1;      // which way along the edge is outside
    if (s0 !== (S[n + 1] < 0)) quads.push(Cc(i, j - 1, k - 1), Cc(i, j, k - 1), Cc(i, j, k), Cc(i, j - 1, k), 0, out);
    if (s0 !== (S[n + nx] < 0)) quads.push(Cc(i - 1, j, k - 1), Cc(i, j, k - 1), Cc(i, j, k), Cc(i - 1, j, k), 1, out);
    if (s0 !== (S[n + nx * ny] < 0)) quads.push(Cc(i - 1, j - 1, k), Cc(i, j - 1, k), Cc(i, j, k), Cc(i - 1, j, k), 2, out);
  }

  // Settle each vertex onto the true surface, and read its normal, bone
  // weights and which part of her it belongs to.
  const nv = pos.length / 3, nb = DEF.length;
  const P = new Float32Array(pos), N = new Float32Array(nv * 3), reg = new Float32Array(nv * 4);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), acc = new Float32Array(nb);
  const e = 0.0012;
  const add = (b, w) => { if (b >= 0) acc[b] += w; };
  for (let i = 0; i < nv; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], gx = 0, gy = 1, gz = 0;
    for (let it = 0; it < 2; it++) {
      const s = field(x, y, z);
      gx = field(x + e, y, z) - field(x - e, y, z);
      gy = field(x, y + e, z) - field(x, y - e, z);
      gz = field(x, y, z + e) - field(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l; gy /= l; gz /= l;
      if (it === 0) { const st = Math.max(-CELL, Math.min(CELL, s)); x -= gx * st; y -= gy * st; z -= gz * st; }
    }
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    N[i * 3] = gx; N[i * 3 + 1] = gy; N[i * 3 + 2] = gz;

    acc.fill(0);
    let tl = 0, tt = 0, th = 0, ta = 0;
    for (const pr of PR) {
      const m = pr.k * 12;
      if (x < pr.lo[0] - m || x > pr.hi[0] + m || y < pr.lo[1] - m || y > pr.hi[1] + m || z < pr.lo[2] - m || z > pr.hi[2] + m) continue;
      const d = dist(pr, x, y, z), es = Math.exp(-d / pr.k), ew = Math.exp(-d / (pr.k * 2.2));
      ta += es;
      if (pr.tag === LEG) tl += es; else if (pr.tag === TAILT) tt += es; else if (pr.tag === HEADT) th += es;
      if (pr.cone) {
        const t = pr.t;
        let wo = 1, wp = 0, wn = 0;
        if (pr.prev >= 0 && t < 0.35) { const u = t / 0.35; wo = 0.5 + 0.5 * u * u * (3 - 2 * u); wp = 1 - wo; }
        else if (pr.next >= 0 && t > 0.65) { const u = (t - 0.65) / 0.35; wn = 0.5 * u * u * (3 - 2 * u); wo = 1 - wn; }
        add(pr.own, ew * wo); add(pr.prev, ew * wp); add(pr.next, ew * wn);
      } else for (const [b, w] of pr.w) add(b, ew * w);
    }
    const lg = tl / ta, hd = th / ta, ss = (a, b, v) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
    reg[i * 4] = lg; reg[i * 4 + 1] = tt / ta; reg[i * 4 + 2] = hd;
    // How long the fur is here: short on the face and shins, none on the nose, eyelids and toes.
    let fl = 1 - 0.5 * hd - lg * (0.4 + 0.45 * ss(0.14, 0.04, y));
    fl *= ss(1.05, 2.3, Math.hypot(x - face.eye[0], y - face.eye[1], Math.abs(z) - face.eye[2]) / face.r);
    fl *= ss(0.007, 0.022, Math.hypot(x - face.nose[0], y - face.nose[1], z));
    reg[i * 4 + 3] = fl;
    let tot = 0;
    for (let s = 0; s < 4; s++) {
      let best = 0;
      for (let b = 1; b < nb; b++) if (acc[b] > acc[best]) best = b;
      si[i * 4 + s] = best; sw[i * 4 + s] = acc[best]; tot += acc[best]; acc[best] = 0;
    }
    for (let s = 0; s < 4; s++) sw[i * 4 + s] /= tot;
  }

  // Wind every triangle to face outwards. The grid knows which side that is.
  const G = new Float32Array(pos);
  const idx = new Uint32Array((quads.length / 6) * 6);
  let o = 0;
  for (let q = 0; q < quads.length; q += 6) {
    const a = quads[q], b = quads[q + 1], c = quads[q + 2], d = quads[q + 3], ax = quads[q + 4];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    const ux = G[b * 3] - G[a * 3], uy = G[b * 3 + 1] - G[a * 3 + 1], uz = G[b * 3 + 2] - G[a * 3 + 2];
    const wx = G[d * 3] - G[a * 3], wy = G[d * 3 + 1] - G[a * 3 + 1], wz = G[d * 3 + 2] - G[a * 3 + 2];
    const nrm = ax === 0 ? uy * wz - uz * wy : ax === 1 ? uz * wx - ux * wz : ux * wy - uy * wx;
    if (nrm * quads[q + 5] >= 0) { idx[o++] = a; idx[o++] = b; idx[o++] = c; idx[o++] = a; idx[o++] = c; idx[o++] = d; }
    else { idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = a; idx[o++] = d; idx[o++] = c; }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  g.setAttribute("aReg", new THREE.BufferAttribute(reg, 4));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(idx.subarray(0, o), 1));
  return g;
}

// ------------------------------------------------------------------ the coat

const COAT_GLSL = /* glsl */ `
uniform vec3 uCoat, uStripe, uPale, uWhite, uPink, uLine;
uniform vec3 uHead, uNose;
uniform float uHS;
uniform vec4 uEye;
varying vec3 vRest;
varying vec4 vReg;
uniform float uShell;
uniform float uDim;

float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return vn(p) * .5 + vn(p * 2.03) * .3 + vn(p * 4.1) * .2; }
float band(float x) { return smoothstep(.1, .6, sin(x)); }

vec3 mimiCoat(vec3 p, vec4 reg) {
  float leg = reg.x, tail = reg.y, head = smoothstep(.25, .75, reg.z);
  float az = abs(p.z);
  float w = fbm(p * 24.) - .5;
  vec3 hp = (p - uHead) / uHS;
  float ah = az / uHS;

  // Flanks: bands that lean back from the spine and wander, closing into a
  // loose whorl on her side.
  float w2 = fbm(p * 9. + 3.) - .5;
  float mack = band((p.x + (.28 - p.y) * .32 + w2 * .05) * 175. + w * 5.);
  float rr = length(vec2(p.x + .01 + w2 * .03, (p.y - .2) * 1.3 + w * .012));
  float whorl = band(rr * 215. + w * 7. + .6);
  float s = mix(mack, whorl, .8 * smoothstep(.085, .04, rr));
  s *= smoothstep(.125, .185, p.y) * (.75 + .5 * vn(p * 30.));
  s = max(s, smoothstep(.016, .005, az) * smoothstep(.262, .276, p.y) * smoothstep(.14, .06, p.x));   // the line down her back
  float legS = band(p.y * 235. + p.x * 40. + w * 7.) * smoothstep(.035, .07, p.y);
  s = mix(s, legS, leg);
  s = mix(s, band(p.x * 190. + w * 4.), tail);

  // Head: the M on the forehead, lines back from the eyes across the cheeks.
  float brow = smoothstep(.016, .028, hp.y) * smoothstep(.046, .034, hp.x) * smoothstep(.04, .03, ah);
  float hs = brow * band(ah * 430. + 1.25 + w * 2.5);
  float cheek = smoothstep(.03, .04, ah) * smoothstep(.018, .006, hp.y) * smoothstep(-.04, -.03, hp.y) * smoothstep(.022, .008, hp.x);
  hs = max(hs, cheek * band((hp.y - hp.x * .45) * 420. + w * 3.));
  s = mix(s, hs * .85, head);

  vec3 c = uCoat;
  float trunk = (1. - leg) * (1. - tail) * (1. - head);
  c = mix(c, uPale, smoothstep(.17, .125, p.y) * trunk * .75);                 // belly
  c = mix(c, uPale, leg * smoothstep(.03, .0, p.y) * .35);                      // toes
  c = mix(c, uStripe, s * .72);
  c = mix(c, uPale, tail * smoothstep(-.38, -.44, p.x) * .6);                    // tip of the tail

  // Face.
  float de = distance(vec3(p.xy, az), uEye.xyz) / uEye.w;
  c = mix(c, uPale, head * smoothstep(1.9, 1.25, de) * .55);
  c = mix(c, uPale, head * smoothstep(-.012, -.034, hp.y) * smoothstep(-.01, .02, hp.x) * .7);   // jaw and throat
  vec3 mq = (p - uNose - vec3(-.008, -.015, 0.)) / vec3(.02, .0155, .021);
  c = mix(c, uWhite, head * smoothstep(1.12, .82, length(mq)));
  c = mix(c, uLine, head * smoothstep(1.2, 1.08, de) * .9);                      // rim of the eye

  vec2 n2 = vec2(az, p.y - uNose.y) / 1.1;
  float front = smoothstep(-.02, -.012, p.x - uNose.x) * head;
  float tri = max(n2.y - .0036, n2.x * .95 - (n2.y + .0066) * .9);
  c = mix(c, uPink, front * smoothstep(.0008, -.0004, tri));
  float line = smoothstep(.0011, .0005, n2.x) * step(n2.y, -.006) * step(-.012, n2.y);
  float arc = smoothstep(.0011, .0005, abs(length(n2 - vec2(.0076, -.0117)) - .0076)) * step(n2.y, -.0113);
  c = mix(c, uLine, front * max(line, arc) * .85);

  c *= .93 + .14 * vn(p * vec3(110., 300., 300.));
  return c;
}
`;

const FUR_LEN = 0.0075;

// `shell` is how far up the fur this layer sits, 0 at the skin and 1 at the
// tips. The skin is drawn solid; each layer above it is the same skin pushed
// out along its normals and cut away to leave only the strands that reach
// that high, which is what makes her soft at the edges instead of moulded.
function furMaterial(uniforms, shell = 0, furry = true) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color("#ffd9a8").multiplyScalar(0.22)
  });
  if (uniforms) {
    if (shell) m.defines.SHELL = 1;
    else if (furry) m.defines.UNDERCOAT = 1;
    m.customProgramCacheKey = () => "mimi" + (shell ? 2 : furry ? 1 : 0);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, { uShell: { value: shell } });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aReg;\nvarying vec3 vRest;\nvarying vec4 vReg;\nuniform float uShell;")
        .replace("#include <begin_vertex>", `vec3 transformed = position + (normal + vec3(-.55, -.4, 0.) * uShell) * (uShell * aReg.w * ${FUR_LEN});\nvRest = position; vReg = aReg;`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + COAT_GLSL)
        .replace("#include <color_fragment>", `#include <color_fragment>
          diffuseColor.rgb = mimiCoat(vRest, vReg);
          #ifdef SHELL
            if (vReg.w < .03) discard;
            vec3 fq = mat3(.80, .36, -.48, -.60, .48, -.64, 0., .80, .60) * vRest * 1100.;
            vec3 fi = floor(fq);
            float fn = h31(fi);
            float reach = .35 + .65 * fn;
            vec3 fc = fract(fq) - .5 - (vec3(h31(fi + 7.), h31(fi + 13.), h31(fi + 29.)) - .5) * .5;
            if (uShell > reach || length(fc) > .6 * (1. - .7 * uShell / reach)) discard;
            diffuseColor.rgb *= mix(.66, 1.06, uShell);
          #elif defined(UNDERCOAT)
            diffuseColor.rgb *= mix(1., uDim, smoothstep(0., .3, vReg.w));       // the skin is in shadow under the fur, when there is fur
          #endif`)
        // She carries a little light of her own, so she is still ginger in the dark of the room.
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .1;");
    };
  }
  return m;
}

function eyeTexture() {
  const c = document.createElement("canvas");
  c.width = 8; c.height = 256;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
  // Top of the canvas is the front of the eye; down it is the angle away from that.
  const at = (deg) => deg / 180;
  gr.addColorStop(0, "#0b0705");
  gr.addColorStop(at(29), "#0b0705");
  gr.addColorStop(at(31.5), "#6a4c12");
  gr.addColorStop(at(36), "#e3ad35");
  gr.addColorStop(at(42), "#c4ae48");
  gr.addColorStop(at(45), "#8f8a3a");
  gr.addColorStop(at(48), "#2a1a0c");
  gr.addColorStop(1, "#2a1a0c");
  g.fillStyle = gr;
  g.fillRect(0, 0, 8, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// An ear: a cupped, round-tipped triangle. Local +z is the way it opens.
function earGeometry() {
  const U = 12, V = 12, W = 0.04, HT = 0.064;
  const pos = [], col = [], idx = [];
  const pink = new THREE.Color(FUR.pink), fur = new THREE.Color(FUR.pale), c = new THREE.Color();
  for (let j = 0; j <= V; j++) {
    const t = j / V, half = W * (Math.pow(1 - t, 0.85) * (1 + 0.3 * t) + 0.04 * Math.sin(t * Math.PI));
    for (let i = 0; i <= U; i++) {
      const s = (i / U) * 2 - 1;
      pos.push(s * half, t * HT, -0.016 * (1 - s * s) * (1 - t * 0.55) + 0.006 * t);
      const edge = Math.max(Math.abs(s), t * 0.9);
      c.copy(pink).lerp(fur, Math.min(1, Math.max(0, (edge - 0.55) / 0.4)));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a = j * (U + 1) + i, b = a + U + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// -------------------------------------------------------------------- poses

// Each leg is [forward, up, foot, out]: where its ankle should be in the
// body's frame, how far the paw is tipped from flat, and how far the leg is
// swung out sideways. Every other angle is about the side axis, in radians;
// positive tips the front of that bone upward.
const FRONT = [0.1, 0.048, 0, 0], REAR = [-0.135, 0.078, 0, 0];

const POSE = {
  stand: {
    hy: 0.2, hx: 0, hz: 0, s1: 0, s2: 0, cz: 0, nz: 0, hd: 0, curl: 0, roll: 0, broll: 0,
    fl: FRONT, fr: FRONT, rl: REAR, rr: REAR,
    tz: [-0.75, -0.3, -0.12, 0, 0.12, 0.25, 0.3], ty: 0, eye: 1
  },
  crouch: {
    hy: 0.145, hx: -0.015, hz: -0.1, s1: 0.04, s2: 0.06, cz: 0.1, nz: 0.2, hd: 0.1, curl: 0, roll: 0, broll: 0,
    fl: [0.11, 0.048, 0, 0], fr: [0.11, 0.048, 0, 0], rl: [-0.115, 0.078, 0, 0], rr: [-0.115, 0.078, 0, 0],
    tz: [0.1, 0.05, 0, 0, 0, 0, 0], ty: 0, eye: 1
  },
  leap: {
    hy: 0.2, hx: 0, hz: 0, s1: -0.05, s2: -0.03, cz: 0.05, nz: 0.1, hd: 0.05, curl: 0, roll: 0, broll: 0,
    fl: [0.21, 0.15, -0.5, 0], fr: [0.19, 0.135, -0.5, 0], rl: [-0.26, 0.16, -0.9, 0], rr: [-0.24, 0.145, -0.9, 0],
    tz: [-0.15, 0, 0.05, 0.05, 0.05, 0.05, 0.05], ty: 0, eye: 1
  },
  sit: {
    hy: 0.09, hx: 0.03, hz: 0.42, s1: 0.06, s2: 0, cz: -0.08, nz: -0.2, hd: -0.2, curl: 0, roll: 0, broll: 0,
    fl: [0.137, 0.048, 0, 0], fr: [0.137, 0.048, 0, 0], rl: [-0.035, 0.028, 1.25, 0.15], rr: [-0.035, 0.028, 1.25, 0.15],
    tz: [-0.4, 0, 0, 0, 0, 0, 0], ty: 0.42, eye: 1
  },
  // Down on her belly with her paws out in front.
  loaf: {
    hy: 0.085, hx: 0, hz: 0.02, s1: 0.02, s2: 0.02, cz: 0.04, nz: 0.12, hd: -0.2, curl: 0, roll: 0, broll: 0,
    fl: [0.165, 0.017, 0, 0], fr: [0.165, 0.017, 0, 0], rl: [-0.05, 0.012, 1.35, 0.22], rr: [-0.05, 0.012, 1.35, 0.22],
    tz: [0.02, 0, 0, 0, 0, 0, 0], ty: 0.3, eye: 0.92
  },
  // Flat out on her side, the way she sleeps on the bed.
  sleep: {
    hy: 0.2, hx: 0, hz: 0, s1: -0.1, s2: -0.08, cz: -0.06, nz: 0.1, hd: -0.15, curl: 0, roll: -0.5, broll: 1.42,
    fl: [0.165, 0.07, 0.5, 0], fr: [0.14, 0.06, 0.4, -0.45], rl: [-0.06, 0.06, 0.5, 0], rr: [-0.09, 0.055, 0.4, -0.45],
    tz: [0.15, 0.1, 0.1, 0.1, 0.15, 0.2, 0.2], ty: 0, eye: 0
  }
};

function copyPose(p) {
  return { ...p, fl: [...p.fl], fr: [...p.fr], rl: [...p.rl], rr: [...p.rr], tz: [...p.tz] };
}
function easePose(cur, to, k) {
  for (const key in to) {
    if (Array.isArray(to[key])) for (let i = 0; i < to[key].length; i++) cur[key][i] += (to[key][i] - cur[key][i]) * k;
    else cur[key] += (to[key] - cur[key]) * k;
  }
}

// ------------------------------------------------------------------ the cat

// `shells` is how many layers of fur are drawn over her skin; 0 leaves her smooth.
export function createCat(places, { shells = 6 } = {}) {
  const SHELLS = Math.max(0, shells);
  const rig = new THREE.Group();           // where she is, and which way she faces
  rig.scale.setScalar(SCALE);
  const body = new THREE.Group();          // pitch for a jump, roll for lying down
  rig.add(body);

  const bones = DEF.map((d) => Object.assign(new THREE.Bone(), { name: d.name }));
  DEF.forEach((d, i) => {
    const par = d.parent ? DEF[BI[d.parent]].p : [0, 0, 0];
    bones[i].position.set(d.p[0] - par[0], d.p[1] - par[1], d.p[2] - par[2]);
    (d.parent ? bones[BI[d.parent]] : body).add(bones[i]);
  });
  const B = (n) => bones[BI[n]];
  const hips = B("hips"), spine1 = B("spine1"), spine2 = B("spine2"), chest = B("chest"), neck = B("neck"), head = B("head");
  const tail = Array.from({ length: TAIL }, (_, i) => B("tail" + i));

  // Eyes sit in sockets cut where the face is, so find the face first.
  const EYE_R = 0.0185, EYE_Y = HEAD_C[1] - 0.005, EYE_Z = 0.033;
  const eyeX = faceX(EYE_Y, EYE_Z) - EYE_R * 0.72;
  const noseX = faceX(HEAD_C[1] + NOSE_DY, 0);
  for (const s of [-1, 1]) SOCKETS.push([eyeX, EYE_Y, s * EYE_Z, EYE_R * 0.97]);

  const uniforms = {
    uDim: { value: 0.6 },
    uCoat: { value: new THREE.Color(FUR.coat) }, uStripe: { value: new THREE.Color(FUR.stripe) },
    uPale: { value: new THREE.Color(FUR.pale) }, uWhite: { value: new THREE.Color(FUR.white).multiplyScalar(1.3) },
    uPink: { value: new THREE.Color(FUR.pink) }, uLine: { value: new THREE.Color(FUR.line) },
    uHead: { value: new THREE.Vector3(...HEAD_C) }, uNose: { value: new THREE.Vector3(noseX, HEAD_C[1] + NOSE_DY, 0) },
    uEye: { value: new THREE.Vector4(eyeX, EYE_Y, EYE_Z, EYE_R) }, uHS: { value: HS }
  };
  const geo = buildSkin({ eye: [eyeX, EYE_Y, EYE_Z], r: EYE_R, nose: [noseX, HEAD_C[1] + NOSE_DY] });
  SOCKETS.length = 0;
  rig.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const layers = [];
  for (let i = 0; i <= SHELLS; i++) {
    const layer = new THREE.SkinnedMesh(geo, furMaterial(uniforms, i ? i / SHELLS : 0, SHELLS > 0));
    layer.castShadow = i === 0;
    layer.receiveShadow = true;
    layer.frustumCulled = false;   // the bounds are the rest pose's, and she does not stay in it
    rig.add(layer);
    layer.bind(skeleton);
    if (i) layers.push(layer);
  }

  // ---- the parts of her face that are not skin ----------------------------
  const HJ = JP("head");
  const onHead = (o, x, y, z) => { o.position.set(x - HJ[0], y - HJ[1], z); head.add(o); return o; };
  const plainFur = furMaterial();
  plainFur.color.set(FUR.pale).lerp(new THREE.Color(FUR.coat), 0.45);

  const eyeMat = new THREE.MeshPhysicalMaterial({ map: eyeTexture(), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3a2a0a, emissiveIntensity: 0.25 });
  const eyeGeo = new THREE.SphereGeometry(EYE_R, 32, 24).rotateZ(-Math.PI / 2);
  const lidGeo = new THREE.SphereGeometry(EYE_R * 1.045, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const lashGeo = new THREE.TorusGeometry(EYE_R * 1.045, EYE_R * 0.05, 6, 28, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2);
  const lashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(FUR.line) });
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lids = [];
  for (const s of [-1, 1]) {
    const eye = onHead(new THREE.Group(), eyeX, EYE_Y, s * EYE_Z);
    eye.rotation.y = -s * 0.12;                 // each looks a touch outwards
    eye.add(new THREE.Mesh(eyeGeo, eyeMat));
    const g = new THREE.Mesh(new THREE.SphereGeometry(EYE_R * 0.14, 10, 8), glint);
    g.position.set(EYE_R * 0.9, EYE_R * 0.32, EYE_R * 0.3);
    const g2 = new THREE.Mesh(new THREE.SphereGeometry(EYE_R * 0.07, 8, 6), glint);
    g2.position.set(EYE_R * 0.93, -EYE_R * 0.26, -EYE_R * 0.22);
    eye.add(g, g2);
    const up = new THREE.Group(), down = new THREE.Group();
    up.add(new THREE.Mesh(lidGeo, plainFur), new THREE.Mesh(lashGeo, lashMat));
    const low = new THREE.Mesh(lidGeo, plainFur);
    low.rotation.x = Math.PI;
    down.add(low);
    eye.add(up, down);
    lids.push({ up, down });
  }

  const ears = [];
  {
    const geo = earGeometry();
    const inner = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.FrontSide });
    const outer = plainFur.clone();
    outer.color.set(FUR.coat);
    outer.side = THREE.BackSide;
    for (const s of [-1, 1]) {
      const ear = onHead(new THREE.Group(), HEAD_C[0] - 0.002 * HS, HEAD_C[1] + 0.036 * HS, s * 0.04 * HS);
      ear.rotation.set(s * 0.42, 0, -0.08);
      const turn = new THREE.Group();
      turn.rotation.y = Math.PI / 2 - s * 0.32;
      for (const m of [inner, outer]) {
        const mesh = new THREE.Mesh(geo, m);
        mesh.castShadow = true;
        turn.add(mesh);
      }
      ear.add(turn);
      ears.push(ear);
    }
  }

  {
    const v = [], NY = HEAD_C[1] + NOSE_DY;
    const strand = (x0, y0, z0, x1, y1, z1, sag) => {
      for (let i = 0; i < 6; i++) {
        for (const u of [i / 6, (i + 1) / 6]) {
          v.push(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - sag * u * u, z0 + (z1 - z0) * u);
        }
      }
    };
    for (const s of [-1, 1]) {
      for (const [dy, back, up] of [[0.004, -0.02, 0.012], [0, -0.012, 0.002], [-0.004, -0.014, -0.01], [-0.007, -0.006, -0.02]]) {
        strand(noseX - 0.014, NY - 0.014 + dy, s * 0.022, noseX - 0.014 + back, NY - 0.014 + up * 0.8, s * 0.098, 0.009);
      }
      strand(eyeX + 0.006, EYE_Y + 0.028, s * 0.024, eyeX - 0.002, EYE_Y + 0.05, s * 0.038, -0.003);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xf3e6d2, transparent: true, opacity: 0.38 }));
    lines.position.set(-HJ[0], -HJ[1], 0);
    head.add(lines);
  }

  // ---- posing -------------------------------------------------------------

  function leg(t, front, side) {
    const upper = B(t + "0"), lower = B(t + "1"), foot = B(t + "2");
    return {
      upper, lower, foot, parent: upper.parent, front, side,
      l1: Math.hypot(lower.position.x, lower.position.y), l2: Math.hypot(foot.position.x, foot.position.y),
      r1: Math.atan2(lower.position.y, lower.position.x), r2: Math.atan2(foot.position.y, foot.position.x)
    };
  }
  const legs = { fl: leg("fl", true, 1), fr: leg("fr", true, -1), rl: leg("rl", false, 1), rr: leg("rr", false, -1) };

  const pose = copyPose(POSE.stand);
  const live = copyPose(POSE.stand);       // the pose after the walk cycle and the idle motion are laid over it
  const tmp = new THREE.Vector3();
  const st = { purr: 0, headYaw: 0, headYawTo: 0, headTilt: 0, headTiltTo: 0, blink: 0, nextBlink: 2, gait: 0, t: 0, ear: 0, earSide: 0 };

  function solveLeg(L, target, lean) {
    // Into the frame of the bone the leg hangs from; from there it is a
    // triangle in that bone's own side plane.
    tmp.set(target[0], target[1], L.upper.position.z);
    body.localToWorld(tmp);
    L.parent.worldToLocal(tmp);
    const px = L.upper.position.x, py = L.upper.position.y;
    const dx = tmp.x - px, dy = tmp.y - py;
    const reach = Math.min(L.l1 + L.l2 - 0.002, Math.max(Math.abs(L.l1 - L.l2) + 0.006, Math.hypot(dx, dy)));
    const aim = Math.atan2(dy, dx);
    const open = Math.acos(Math.min(1, Math.max(-1, (L.l1 * L.l1 + reach * reach - L.l2 * L.l2) / (2 * L.l1 * reach))));
    const a1 = aim + (L.front ? -open : open);     // elbows point back, knees forward
    const ex = px + Math.cos(a1) * L.l1, ey = py + Math.sin(a1) * L.l1;
    const tx = px + Math.cos(aim) * reach, ty = py + Math.sin(aim) * reach;
    const a2 = Math.atan2(ty - ey, tx - ex);
    L.upper.rotation.set(-L.side * target[3], 0, a1 - L.r1);
    L.lower.rotation.z = a2 - L.r2 - L.upper.rotation.z;
    L.foot.rotation.z = target[2] - (lean + L.upper.rotation.z + L.lower.rotation.z);   // paws stay flat unless told
  }

  const AXIS_Y = 0.2;      // height of the line through her trunk, which she rolls about
  let bodyPitch = 0;

  function applyPose(p) {
    const r = p.broll, lie = Math.min(1, Math.abs(r) / 1.4);
    body.rotation.set(r, 0, bodyPitch);
    body.position.set(0, AXIS_Y + (0.08 - AXIS_Y) * lie - AXIS_Y * Math.cos(r), -AXIS_Y * Math.sin(r));

    hips.position.set(JP("hips")[0] + p.hx, p.hy, 0);
    hips.rotation.set(0, 0, p.hz);
    spine1.rotation.set(0, p.curl, p.s1);
    spine2.rotation.set(0, p.curl, p.s2);
    chest.rotation.set(0, p.curl, p.cz);
    neck.rotation.set(st.headTilt * 0.4, p.curl * 0.8 + st.headYaw * 0.45, p.nz);
    head.rotation.set(p.roll + st.headTilt * 0.6, st.headYaw * 0.55, p.hd);
    const calm = 1 - lie;
    for (let i = 0; i < TAIL; i++) {
      const f = i / (TAIL - 1);
      const sway = Math.sin(st.t * 1.3 - i * 0.6) * 0.07 * f * calm + Math.max(0, Math.sin(st.t * 0.9 - 1)) ** 8 * 0.5 * f * f * calm;
      tail[i].rotation.set(0, p.ty + sway, p.tz[i]);
    }
    const breath = Math.sin(st.t * (p.eye < 0.3 ? 1.4 : 2.3)) * 0.018;
    spine2.scale.set(1, 1 + breath, 1 + breath);
    chest.scale.set(1, 1 / (1 + breath), 1 / (1 + breath));

    const open = Math.max(0, p.eye * (1 - st.blink)) * (st.purr > 0 ? 0.12 : 1);      // eyes shut while she is being stroked
    for (const l of lids) {
      l.up.rotation.z = -0.62 + 1.62 * open;
      l.down.rotation.z = 0.5 - 1.35 * open;
    }
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, tw = st.earSide === i ? st.ear : 0;
      ears[i].rotation.set(s * (0.42 + (1 - p.eye) * 0.12 - tw * 0.25), 0, -0.08 - tw * 0.3);
    }

    body.updateMatrixWorld(true);
    const lean = p.hz + p.s1 + p.s2 + p.cz;
    solveLeg(legs.fl, p.fl, lean);
    solveLeg(legs.fr, p.fr, lean);
    solveLeg(legs.rl, p.rl, p.hz);
    solveLeg(legs.rr, p.rr, p.hz);
  }

  // One paw's place in the walk: on the ground and sliding back for most of
  // the cycle, then lifted, curled under and carried forward.
  const STRIDE = 0.11, DUTY = 0.64;
  function step(rest, phase, amt, front) {
    const u = ((phase % 1) + 1) % 1;
    let x, y = 0, a = 0;
    if (u < DUTY) x = STRIDE * (0.5 - u / DUTY);
    else {
      const s = (u - DUTY) / (1 - DUTY), e = s * s * (3 - 2 * s);
      x = STRIDE * (e - 0.5);
      y = Math.sin(s * Math.PI) * (front ? 0.032 : 0.026);
      a = -Math.sin(Math.min(1, s * 1.25) * Math.PI) * (front ? 0.9 : 0.5);
    }
    return [rest[0] + x * amt, rest[1] + y * amt, rest[2] + a * amt, rest[3]];
  }

  // ---- behaviour ------------------------------------------------------------

  const F = places.floor, where = { x: places.sleep.x, y: places.sleep.y, z: places.sleep.z, yaw: places.sleep.yaw ?? 0 };
  let queue = [], act = null, lastPlan = "", held = null;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const turnTo = (yaw, dt, rate = 5) => {
    let d = yaw - where.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const s = Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    where.yaw += s;
    return Math.abs(d) < 0.04;
  };
  const yawTo = (x, z) => Math.atan2(-(z - where.z), x - where.x);

  const walk = (p) => ({ type: "walk", x: p.x, z: p.z });
  const jump = (p) => ({ type: "jump", x: p.x, y: p.y ?? 0, z: p.z, perch: p === places.chair ? "chair" : null });
  const keepOff = { chair: false };       // set from outside when someone else is sitting there
  const sit = (lo, hi, yaw, as = "sit") => ({ type: "sit", for: rnd(lo, hi), yaw, as });
  const nap = (lo, hi) => ({ type: "sleep", for: rnd(lo, hi), yaw: places.sleep.yaw });

  const PLANS = {
    nap: () => [walk(F.bedside), jump(places.bedEdge), walk(places.sleep), nap(18, 28), sit(2, 3), walk(places.bedEdge), jump(F.bedside)],
    desk: () => [walk(F.chairside), jump(places.chair), sit(2, 4), jump(places.desk), sit(4, 6, places.desk.yaw), sit(8, 14, places.desk.yaw, "loaf"), jump(F.deskfront)],
    chair: () => [walk(F.chairside), jump(places.chair), sit(3, 4, places.chair.yaw), sit(8, 12, places.chair.yaw, "loaf"), jump(F.chairfront)],     // off the front, so her tail never swings through the backrest
    rug: () => [walk(F.rug), sit(6, 10)],
    stroll: () => [walk(F.plant), sit(3, 5), walk(F.right), walk(F.rug)],
    window: () => [walk(F.right), sit(4, 7, 1.4)]
  };
  function plan() {
    const names = Object.keys(PLANS).filter((n) => n !== lastPlan && !(keepOff.chair && (n === "chair" || n === "desk")));
    lastPlan = names[Math.floor(Math.random() * names.length)];
    queue = PLANS[lastPlan]();
  }

  // She starts where the room first shows her: asleep on the bed.
  queue = [nap(6, 9), sit(2, 3), walk(places.bedEdge), jump(F.bedside)];
  easePose(pose, POSE.sleep, 1);

  let moving = 0;

  function update(dt) {
    st.t += dt;
    let to = POSE.stand, rate = 7, pitchTo = 0, speed = 0;

    if (held) {
      to = POSE[held.pose];
      rate = 1e3;
      if (held.gait !== undefined) { st.gait = held.gait; speed = 1; moving = 1; }
      st.headYawTo = held.yaw ?? 0;
    } else {
      if (!act) {
        if (!queue.length) plan();
        act = { ...queue.shift(), t: 0 };
      }
      act.t += dt;
    }

    if (st.purr > 0 && st.purr <= dt) st.headTiltTo = 0;
    st.purr = Math.max(0, st.purr - dt);
    if (held) { /* posed by hand */ }
    else if (st.purr > 0 && act.type === "walk") {       // stroked on her way somewhere: she sits for it
      to = POSE.sit;
      rate = 6;
      st.headTiltTo = 0.25;
    } else if (act.type === "walk") {
      // Before setting off across the floor, see whether the straight line runs
      // through something; if so go by a point just to the side of it first.
      if (!act.checked) {
        act.checked = true;
        for (const c of (where.y < 0.01 && places.avoid) || []) {
          const lx = act.x - where.x, lz = act.z - where.z, l2 = lx * lx + lz * lz;
          const u = l2 > 1e-4 ? ((c.x - where.x) * lx + (c.z - where.z) * lz) / l2 : 0;
          if (u <= 0.03 || u >= 0.97) continue;
          const px = where.x + lx * u, pz = where.z + lz * u, off = Math.hypot(px - c.x, pz - c.z);
          if (off >= c.r) continue;
          let nx = off > 1e-3 ? (px - c.x) / off : -lz / Math.sqrt(l2), nz = off > 1e-3 ? (pz - c.z) / off : lx / Math.sqrt(l2);
          if (c.open && nx * c.open.x + nz * c.open.z < 0) { nx = c.open.x; nz = c.open.z; }    // only one side of it is open floor
          queue.unshift({ type: "walk", x: act.x, z: act.z });
          act = { type: "walk", x: c.x + nx * c.r * 1.25, z: c.z + nz * c.r * 1.25, t: 0, checked: true };
          break;
        }
      }
      const dx = act.x - where.x, dz = act.z - where.z, d = Math.hypot(dx, dz);
      if (d < 0.03) act = null;
      else {
        const facing = turnTo(yawTo(act.x, act.z), dt, 4.5);
        let off = yawTo(act.x, act.z) - where.yaw;
        off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
        speed = 0.4 * Math.max(0.15, 1 - off / 1.2) * Math.min(1, 0.35 + d / 0.3);   // slow into turns and to a stop
        // Someone standing in her way: she stops and looks up at them, and if
        // they do not move she thinks of something else to do.
        const who = where.y < 0.01 && places.company ? places.company() : null;
        if (who) {
          const wx = who.x - where.x, wz = who.z - where.z, wd = Math.hypot(wx, wz);
          if (wd < 0.62 && wx * Math.cos(where.yaw) - wz * Math.sin(where.yaw) > 0.1) {
            speed = 0;
            st.headYawTo = 0;
            act.wait = (act.wait || 0) + dt;
            if (act.wait > 2.5) { queue = [sit(3, 5)]; act = null; }
          }
        }
        const adv = act ? Math.min(d, speed * dt) : 0;
        if (act && (facing || off < 1.2)) {
          where.x += Math.cos(where.yaw) * adv;
          where.z += -Math.sin(where.yaw) * adv;
        }
        st.gait += adv / SCALE / (STRIDE / DUTY);
      }
    } else if (act.type === "jump") {
      const CROUCH = 0.42, LAND = 0.26;
      if (!act.from && act.perch && keepOff[act.perch]) { queue = []; act = null; }      // the seat was taken while she was on her way
      else if (!act.from) {
        if (turnTo(yawTo(act.x, act.z), dt, 6)) {
          act.from = { ...where };
          act.t = 0;
          const run = Math.hypot(act.x - where.x, act.z - where.z);
          act.air = 0.42 + run * 0.22 + Math.abs(act.y - where.y) * 0.12;
          act.rise = 0.16 + Math.max(0, act.y - where.y) * 0.35 + run * 0.12;
        } else { speed = 0.12; st.gait += dt * 1.2; }
      } else if (act.t < CROUCH) {
        to = POSE.crouch;
        rate = 11;
      } else if (act.t < CROUCH + act.air) {
        const u = (act.t - CROUCH) / act.air, a = act.from;
        where.x = a.x + (act.x - a.x) * u;
        where.z = a.z + (act.z - a.z) * u;
        where.y = a.y + (act.y - a.y) * u + 4 * act.rise * u * (1 - u);
        const vy = (act.y - a.y) + 4 * act.rise * (1 - 2 * u);
        pitchTo = Math.max(-0.75, Math.min(0.75, Math.atan2(vy, Math.hypot(act.x - a.x, act.z - a.z) + 0.25)));
        pitchTo *= 1 - Math.min(1, Math.max(0, (u - 0.6) / 0.3));      // level out before she lands, or her front paws dip through the floor
        to = u > 0.8 ? POSE.stand : POSE.leap;
        rate = 16;
      } else if (act.t < CROUCH + act.air + LAND) {
        where.x = act.x; where.y = act.y; where.z = act.z;
        to = POSE.crouch;
        rate = 16;
      } else act = null;
    } else if (act.type === "sit") {
      if (act.yaw === undefined || turnTo(act.yaw, dt, 3.5)) to = POSE[act.as];
      else { speed = 0.1; st.gait += dt * 1.1; }
      rate = 5;
      // Something always has her attention for a moment.
      if (act.look === undefined || act.t > act.look) {
        const wide = act.as === "loaf" ? 0.5 : 0.9;
        st.headYawTo = rnd(-wide, wide);
        st.headTiltTo = Math.random() < 0.3 ? rnd(-0.3, 0.3) : 0;
        act.look = act.t + rnd(1.4, 3.6);
      }
      if (act.t > act.for) { act = null; st.headYawTo = 0; st.headTiltTo = 0; }
    } else if (act.type === "sleep") {
      if (act.yaw === undefined || turnTo(act.yaw, dt, 3)) to = POSE.sleep;
      rate = 2.4;
      st.headYawTo = 0;
      st.headTiltTo = 0;
      if (act.t > act.for) act = null;
    }

    easePose(pose, to, 1 - Math.exp(-dt * rate));
    bodyPitch += (pitchTo - bodyPitch) * (1 - Math.exp(-dt * 14));
    moving += ((speed > 0.02 ? 1 : 0) - moving) * (1 - Math.exp(-dt * 9));
    st.headYaw += (st.headYawTo - st.headYaw) * (1 - Math.exp(-dt * 3.5));
    st.headTilt += (st.headTiltTo - st.headTilt) * (1 - Math.exp(-dt * 3));

    st.nextBlink -= dt;
    if (st.nextBlink < 0) {
      st.blink = 1;
      st.nextBlink = rnd(2, 6);
      if (Math.random() < 0.4) { st.ear = 1; st.earSide = Math.random() < 0.5 ? 0 : 1; }
    }
    st.blink = Math.max(0, st.blink - dt * 6);
    st.ear = Math.max(0, st.ear - dt * 4);

    // Lay the walk over the pose: lateral sequence, each paw a quarter cycle
    // on, with the spine and head moving to it.
    Object.assign(live, pose);
    const g = st.gait, w = moving, tau = Math.PI * 2;
    live.rl = step(pose.rl, g, w, false);
    live.fl = step(pose.fl, g + 0.75, w, true);
    live.rr = step(pose.rr, g + 0.5, w, false);
    live.fr = step(pose.fr, g + 0.25, w, true);
    live.hy = pose.hy + Math.sin(g * tau * 2) * 0.004 * w;
    live.cz = pose.cz + Math.sin(g * tau * 2 + 1.2) * 0.02 * w;
    live.curl = pose.curl + Math.sin(g * tau) * 0.07 * w;
    live.nz = pose.nz - 0.14 * w;
    live.hd = pose.hd + (0.12 + Math.sin(g * tau * 2 + 1) * 0.025) * w;
    live.ty = pose.ty + Math.sin(g * tau) * 0.08 * w;

    rig.position.set(where.x, where.y, where.z);
    rig.rotation.y = where.yaw;
    applyPose(live);
  }

  update(0);
  // `play` drops what she is doing for one of the plans above, by name.
  // Every plan starts from the floor, so if she is up on something she
  // hops down to the nearest floor spot first.
  const play = (name) => {
    if (!PLANS[name]) return;
    held = null;
    queue = PLANS[name]();
    if (where.y > 0.01) {
      // Each perch has its own clear way down; the nearest spot on the floor
      // may be the other side of the furniture.
      const by = (p) => Math.hypot(p.x - where.x, p.z - where.z);
      const down = by(places.desk) < 0.4 ? F.deskfront : by(places.chair) < 0.4 ? F.chairfront : F.bedside;
      if (down === F.bedside && by(places.bedEdge) > 0.15) queue.unshift(walk(places.bedEdge), jump(down));
      else queue.unshift(jump(down));
    }
    act = null;
    lastPlan = name;
  };
  // `hold` freezes her in one pose where she stands, for looking at her.
  const hold = (poseName, o = {}) => { held = poseName ? { pose: poseName, ...o } : null; };
  // `pet` is a hand on her: she shuts her eyes and leans into it for a moment.
  const pet = () => { st.purr = 2.4; st.ear = 1; };
  // `fur` sets how many of the layers of her fur are drawn, spread evenly
  // through its depth; with none, her skin is drawn in its full colour. From
  // across the room the layers cannot be told apart, so there is no call to draw them.
  let shown = -1;
  const fur = (n) => {
    n = Math.max(0, Math.min(SHELLS, n | 0));
    if (n === shown) return;
    shown = n;
    layers.forEach((l, i) => { l.visible = n > 0 && ((i + 1) * n) % SHELLS === 0; });
    uniforms.uDim.value = n > 0 ? 0.6 : 1;
  };
  fur(SHELLS);
  return { root: rig, update, play, hold, pet, fur, layers: SHELLS, where, keepOff, plans: Object.keys(PLANS), poses: Object.keys(POSE) };
}
