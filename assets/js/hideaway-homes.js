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

// ------------------------------------------------------------- the catalogue
// Each builds itself into `g`, standing on y = 0 and facing +z. `c` is its
// main colour, `c2` a second one.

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
  }
};

const DEFAULT = {
  bed: ["#3f7f8f", "#d9cbe8"], desk: ["#7a5340", "#7a5340"], chair: ["#7f8de0", "#7f8de0"], sofa: ["#c9788a", "#f1c27d"],
  table: ["#7a5340", "#7a5340"], shelf: ["#4d3429", "#9a7fd1"], plant: ["#4fae8e", "#d08a63"], tree: ["#4fae8e", "#6b4a3a"],
  lamp: ["#ffcf8a", "#ffcf8a"], rug: ["#c9788a", "#e9e2f5"], tv: ["#4d3429", "#4d3429"], fire: ["#ff9a4a", "#ff9a4a"], crate: ["#b98a5a", "#b98a5a"]
};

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
 *   { group, name, w, d, sky: { low, mid, high }, lamp, things }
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

  let lamp = new THREE.Vector3(0, 1.4, 0);
  for (const t of d.things || []) {
    const make = THINGS[t.is];
    if (!make) continue;
    const part = new THREE.Group(), at = t.at || [0, 0];
    part.position.set(Math.max(x0 + 0.2, Math.min(-x0 - 0.2, +at[0] || 0)), 0, Math.max(z0 + 0.2, Math.min(-z0 - 0.2, +at[1] || 0)));
    part.rotation.y = +t.turn || 0;
    const s = Math.min(1.6, Math.max(0.5, +t.scale || 1));
    part.scale.setScalar(s);
    make(part, col(t.colour, DEFAULT[t.is][0]), col(t.colour2, DEFAULT[t.is][1]));
    g.add(part);
    if (t.is === "lamp" || t.is === "fire") lamp = new THREE.Vector3(part.position.x, t.is === "lamp" ? 1.4 : 0.5, part.position.z);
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

  const S = d.sky || {};
  return {
    group: g, name, key, w, d: dp, lamp, planet, plate, side, small, far: false,
    owner: d.owner || "",
    sky: { low: col(S.low, "#2a1640"), mid: col(S.mid, "#141a44"), high: col(S.high, "#070a1c") },
    home: g.position.clone(), turn: g.rotation.y
  };
}

export const CATALOGUE = Object.keys(THINGS);
