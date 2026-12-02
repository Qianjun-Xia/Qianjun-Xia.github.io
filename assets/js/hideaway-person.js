/*
 * You, in the room: a small round-headed figure who walks where the keys
 * send them, stops at the furniture, and can sit down.
 *
 * What they can and cannot walk through is not a list kept by hand. The first
 * time they move, every solid thing in the room is flattened onto the floor as
 * a rectangle that remembers how high it starts and stops. From then on a step
 * is tried, pushed back out of any rectangle that stands between their feet
 * and their head, and kept; that is what makes them slide along the side of
 * the bed instead of sticking to it. A rectangle whose top is under their
 * feet is something to stand on, so they can jump up onto the bed or the desk
 * and walk off the edge again.
 *
 * Their own frame: they face +z, stand on y = 0, and are about 1.1 tall.
 */
import * as THREE from "three";

const RADIUS = 0.17;         // how wide they are, for bumping into things
const STEP = 0.09, HEAD = 1.12;      // what they step up onto without noticing, and how tall they are
const SPEED = 1.5;
export const HIP = 0.34;
const JUMP = 4.25, GRAVITY = 10.5;   // enough spring to land on the desk

const BASE = { skin: "#ffd9bd", hair: "#3b2a24", top: "#f3b562", trim: "#fff3dc", legs: "#4a5594", shoe: "#2a2d55", blush: "#ff9f9a", ink: "#2b1d1a" };

/*
 * The figure itself, for whoever wants one: you, or someone at home in their
 * own room. `look` gives the colours; `style: "ponytail"` sweeps the hair back
 * and ties it, and `band` puts a headband across the forehead.
 */
export function figure(look = {}) {
  const LOOK = { ...BASE, ...look };
  const root = new THREE.Group();
  // A little light of their own, so their face is not lost in the blue of the room.
  const mat = (color, o = {}) => {
    const { roughness = 0.85, ...rest } = o;
    return roughness < 0.6
      ? new THREE.MeshStandardMaterial({ color, roughness, emissive: color, emissiveIntensity: 0.16, ...rest })
      : new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.16, ...rest });
  };
  const put = (parent, geo, material, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const S = (r, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);
  const skin = mat(LOOK.skin), top = mat(LOOK.top), ink = mat(LOOK.ink, { roughness: 0.3 });

  const body = new THREE.Group();          // everything above the hips; bobs and leans as they walk
  body.position.y = HIP;
  root.add(body);

  // A bell of a jumper, wider at the hem.
  put(body, new THREE.CylinderGeometry(0.105, 0.165, 0.3, 24), top, 0, 0.14, 0);
  put(body, S(0.105), top, 0, 0.29, 0, 1, 0.6, 1);
  put(body, new THREE.TorusGeometry(0.158, 0.018, 8, 28), mat(LOOK.trim), 0, 0.0, 0).rotation.x = Math.PI / 2;
  put(body, new THREE.TorusGeometry(0.075, 0.02, 8, 24), mat(LOOK.trim), 0, 0.325, 0).rotation.x = Math.PI / 2;

  const head = new THREE.Group();
  head.position.y = 0.52;
  body.add(head);
  put(head, S(0.205, 36, 28), skin, 0, 0, 0, 1.06, 0.94, 1);
  const hair = mat(LOOK.hair, { roughness: 0.7 });
  const cap = () => put(head, new THREE.SphereGeometry(0.215, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 0.012, -0.022, 1.07, 0.98, 1.03);
  let tail = null;
  if (LOOK.style === "ponytail") {
    // Long hair swept straight back, down past the ears, and tied low. On top
    // it is one full shape that only shows where it stands proud of the head,
    // which is above the forehead and all down the back.
    put(head, S(0.19, 32, 22), hair, 0, 0.075, -0.03, 1.12, 0.8, 1.1);
    put(head, S(0.12), hair, 0, -0.045, -0.105, 1.25, 1.15, 0.85);
    for (const s of [-1, 1]) put(head, S(0.07), hair, s * 0.165, -0.03, -0.115, 0.5, 1.5, 0.9);
    tail = new THREE.Group();
    tail.position.set(0, -0.05, -0.205);
    head.add(tail);
    put(tail, S(0.036, 14, 10), mat(LOOK.band || LOOK.ink), 0, 0, 0, 1, 0.8, 1);
    put(tail, S(0.055, 16, 12), hair, 0, -0.095, -0.018, 1, 1.9, 0.85);
    put(tail, S(0.043, 14, 10), hair, 0, -0.215, -0.026, 1, 1.9, 0.85);
    put(tail, S(0.027, 12, 8), hair, 0, -0.31, -0.022, 1, 1.7, 0.9);
  } else {
    // A cap over the top and back, and a fringe.
    cap();
    put(head, S(0.11), hair, 0, 0.125, 0.105, 1.5, 0.62, 0.8);
    put(head, S(0.07), hair, -0.14, 0.07, 0.09, 0.8, 1.2, 0.9);
    put(head, S(0.07), hair, 0.14, 0.07, 0.09, 0.8, 1.2, 0.9);
    put(head, S(0.05), hair, 0.03, 0.215, -0.02, 0.7, 1.2, 0.7).rotation.z = -0.5;       // a tuft that will not lie flat
  }
  if (LOOK.band) {
    // A wide band of cloth round the forehead, lying close so the hair stands up behind it.
    const band = put(head, new THREE.SphereGeometry(0.2135, 36, 4, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.125), mat(LOOK.band, { roughness: 1 }), 0, 0, 0, 1.06, 0.94, 1);
    band.rotation.x = 0.1;
  }

  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = put(head, S(0.024, 16, 12), ink, s * 0.075, -0.028, 0.186, 1, 1.3, 0.55);
    const glint = put(eye, S(0.007, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.006, 0.01, 0.02);
    glint.castShadow = false;
    eye.castShadow = false;
    eyes.push(eye);
    const blush = put(head, S(0.03, 14, 10), mat(LOOK.blush, { transparent: true, opacity: 0.55, roughness: 1 }), s * 0.125, -0.07, 0.158, 1.2, 0.7, 0.3);
    blush.castShadow = false;
  }
  const mouth = put(head, new THREE.TorusGeometry(0.02, 0.0045, 6, 14, Math.PI), ink, 0, -0.072, 0.193);
  mouth.rotation.z = Math.PI;
  mouth.castShadow = false;

  const limb = (parent, x, y, len, r, material, endMat, endScale) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    parent.add(pivot);
    put(pivot, new THREE.CapsuleGeometry(r, len, 6, 14), material, 0, -len / 2, 0);
    put(pivot, S(r * 1.15, 16, 12), endMat, 0, -len - r * 0.5, endScale[3] || 0, endScale[0], endScale[1], endScale[2]);
    return pivot;
  };
  const arms = [-1, 1].map((s) => {
    const a = limb(body, s * 0.125, 0.27, 0.15, 0.04, top, skin, [1, 1, 1]);
    a.rotation.z = s * 0.3;
    return a;
  });
  const legMat = mat(LOOK.legs), shoe = mat(LOOK.shoe, { roughness: 0.6 });
  const legs = [-1, 1].map((s) => limb(root, s * 0.07, HIP, 0.2, 0.055, legMat, shoe, [1.15, 0.8, 1.6, 0.03]));

  // A book, for when they are reading; kept out of sight otherwise.
  const book = new THREE.Group();
  book.position.set(0, 0.19, 0.2);
  book.rotation.x = -0.9;
  body.add(book);
  const cover = mat("#c9788a");
  put(book, new THREE.BoxGeometry(0.2, 0.012, 0.15), cover, 0, 0, 0);
  put(book, new THREE.BoxGeometry(0.185, 0.012, 0.135), mat("#fff8ea"), 0, 0.008, 0);
  book.visible = false;

  return { root, body, head, eyes, mouth, arms, legs, book, cover, tail };
}

// Flatten everything solid in the room onto the floor, as rectangles.
function footprints(room, skip) {
  const out = [];
  room.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(room.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  // Not an obstacle: anything inside something skipped, or inside something hidden.
  const within = (o) => { for (let q = o; q && q !== room; q = q.parent) if (!q.visible || skip.includes(q)) return true; return false; };
  room.traverse((o) => {
    if (!o.isMesh || !o.visible || o.userData.walkThrough || within(o)) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    m.multiplyMatrices(inv, o.matrixWorld);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
    }
    if (y1 < 0.07 || y0 > 1.9) return;          // the floor itself, and things strung up overhead
    if (x1 - x0 > 3 && z1 - z0 > 3) return;     // nothing they bump into is the size of the room
    const e = m.elements, sx = Math.hypot(e[0], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[10]);
    if (Math.abs(e[5]) / sy > 0.97 && sx > 1e-6 && sz > 1e-6) {
      // Standing upright, so its own rectangle, turned however it is turned.
      bb.getCenter(v).applyMatrix4(m);
      out.push({ x: v.x, z: v.z, hx: ((bb.max.x - bb.min.x) / 2) * sx, hz: ((bb.max.z - bb.min.z) / 2) * sz, c: e[0] / sx, s: e[2] / sx, y0, y1 });
    } else {
      out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, c: 1, s: 0, y0, y1 });
    }
  });
  return out;
}

// Push a circle at p out of one rectangle. Returns true if it had to.
function pushOut(p, b, r) {
  const dx = p.x - b.x, dz = p.z - b.z;
  const lx = dx * b.c + dz * b.s, lz = -dx * b.s + dz * b.c;
  const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
  let nx = lx - qx, nz = lz - qz, d = Math.hypot(nx, nz), push;
  if (d >= r) return false;
  if (d > 1e-6) { nx /= d; nz /= d; push = r - d; }
  else {
    // The centre is inside: leave by the nearest side.
    const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
    if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; push = ex + r; }
    else { nx = 0; nz = Math.sign(lz) || 1; push = ez + r; }
  }
  p.x += (nx * b.c - nz * b.s) * push;
  p.z += (nx * b.s + nz * b.c) * push;
  return true;
}

/*
 * room    the group they live in; its meshes are what they bump into
 * skip    objects in the room that are not obstacles (the cat, drawn separately)
 * bounds  { x0, x1, z0, z1 }: the edge of the floor
 * spots   things to do, each tried with the one key when they are close enough:
 *           { name, x, z, r, label, blocked(), use() }            something to work
 *           { ..., seat: { x, y, z, yaw } }                       somewhere to sit
 *           { ..., seat, lie: { x, y, z, yaw } }                  and then lie down
 *           { ..., seat, seated: { label, use() } }               something to do from the seat
 *         `at()` may stand in for x and z when the thing moves; `label` may be a function.
 * others  () => [{ x, z, r }]: things that move, to be walked round
 */
export function createPerson({ room, skip = [], bounds, spots = [], others = () => [], start = { x: 0, z: 0, yaw: 0 } }) {
  const fig = figure();
  const root = fig.root;
  root.rotation.order = "YXZ";          // turn to face first, then tip over to lie down
  room.add(root);

  const pos = { x: start.x, z: start.z };
  const st = { yaw: start.yaw, t: 0, walk: 0, stride: 0, seat: null, sit: 0, y: 0, vy: 0, air: false, hop: 0, lying: false, lie: 0, lain: 0, reading: false, read: 0, from: null, blink: 0, nextBlink: 2, bumped: false };
  let boxes = null, areas = [bounds];

  // Stay on a floor: if they are over none of them, back to the nearest edge.
  function keepIn(p) {
    const m = 0.14;
    let bx = p.x, bz = p.z, bd = Infinity;
    for (const a of areas) {
      const cx = Math.max(a.x0 + m, Math.min(a.x1 - m, p.x)), cz = Math.max(a.z0 + m, Math.min(a.z1 - m, p.z));
      const d = Math.hypot(cx - p.x, cz - p.z);
      if (d < bd) { bd = d; bx = cx; bz = cz; }
    }
    p.x = bx; p.z = bz;
  }

  function resolve(p) {
    if (!boxes) boxes = footprints(room, [...skip, root]);
    st.bumped = false;
    for (let pass = 0; pass < 3; pass++) {
      let hit = false;
      for (const b of boxes) {
        if (b.y1 <= st.y + STEP || b.y0 >= st.y + HEAD) continue;       // under their feet, or over their head
        hit = pushOut(p, b, RADIUS) || hit;
      }
      for (const o of others()) {
        if (Math.abs((o.y || 0) - st.y) > 0.45) continue;
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), need = RADIUS + o.r;
        if (d < need && d > 1e-6) { p.x += (dx / d) * (need - d); p.z += (dz / d) * (need - d); hit = true; }
      }
      keepIn(p);
      if (!hit) break;
      st.bumped = true;
    }
  }

  // The height of whatever is under them that they could be standing on.
  function groundAt(p, feet) {
    if (!boxes) boxes = footprints(room, [...skip, root]);
    let g = 0;
    for (const b of boxes) {
      if (b.y1 > feet + STEP || b.y1 <= g) continue;
      const dx = p.x - b.x, dz = p.z - b.z;
      if (Math.abs(dx * b.c + dz * b.s) <= b.hx + RADIUS * 0.35 && Math.abs(-dx * b.s + dz * b.c) <= b.hz + RADIUS * 0.35) g = b.y1;
    }
    return g;
  }
  function jump() {
    if (st.seat || st.reading || st.air) return;
    st.vy = JUMP;
    st.air = true;
  }

  const text = (v) => (typeof v === "function" ? v() : v);

  // The thing they could do from here, if any: whichever is nearest for its reach.
  function nearest() {
    let best = null, bd = 1;
    for (const s of spots) {
      const p = s.at ? s.at() : s;
      if (!p) continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z) / (s.r || 0.95);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  function standUp() {
    pos.x = st.from.x; pos.z = st.from.z;      // back where they sat down from
    st.y = st.from.y;
    st.seat = null;
    st.lying = false;
  }

  // What the key would do right now: { text, run } or { text, blocked }.
  function offer() {
    if (st.lying) return { text: "get up", run: standUp };
    if (st.seat) {
      const s = st.seat;
      if (s.lie) return { text: "lie down", run: () => { st.lying = true; st.lain = 0; } };
      if (s.seated) return { text: text(s.seated.label), run: s.seated.use, hint: s.stay ? "Esc to get up" : "walk to get up" };
      return { text: "stand up", run: standUp };
    }
    const s = nearest();
    if (!s) return null;
    const no = s.blocked && s.blocked();
    if (no) return { text: no, blocked: true };
    if (s.seat) return { text: text(s.label) || "sit", run: () => { st.from = { x: pos.x, z: pos.z, y: st.y }; st.seat = s; st.air = false; st.vy = 0; } };
    return { text: text(s.label), run: s.use };
  }

  function interact() {
    const o = offer();
    if (o && o.run) o.run();
  }

  const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

  // move: { x, z } in the room's frame, length up to 1. face: a yaw to hold, or undefined to face the way they walk.
  function update(dt, move, face) {
    st.t += dt;
    const k = (r) => 1 - Math.exp(-dt * r);
    let speed = 0;

    if (st.seat) {
      const s = st.lying ? st.seat.lie : st.seat.seat;
      pos.x += (s.x - pos.x) * k(8);
      pos.z += (s.z - pos.z) * k(8);
      st.yaw = lerpAngle(st.yaw, s.yaw, k(8));
      if (move && Math.hypot(move.x, move.z) > 0.5 && st.sit > 0.9 && !st.seat.stay) standUp();       // walking off gets them up
    } else if (st.reading) {
      /* standing still with a book */
    } else {
      const len = move ? Math.hypot(move.x, move.z) : 0;
      if (len > 0.05) {
        const before = { x: pos.x, z: pos.z };
        pos.x += (move.x / Math.max(1, len)) * SPEED * dt;
        pos.z += (move.z / Math.max(1, len)) * SPEED * dt;
        resolve(pos);
        speed = Math.hypot(pos.x - before.x, pos.z - before.z) / Math.max(dt, 1e-4);
        if (face === undefined) st.yaw = lerpAngle(st.yaw, Math.atan2(move.x, move.z), k(12));
      }
      if (face !== undefined) st.yaw = face;

      // Up and down: a jump, a landing, or the edge of something walked off.
      const ground = groundAt(pos, st.y);
      if (st.air) {
        st.vy -= GRAVITY * dt;
        st.y += st.vy * dt;
        if (st.vy <= 0 && st.y <= ground) { st.y = ground; st.air = false; st.vy = 0; }
      } else if (ground < st.y - 0.01) { st.air = true; st.vy = 0; }
      else st.y = ground;
    }

    st.sit += ((st.seat ? 1 : 0) - st.sit) * k(9);
    st.lie += ((st.lying ? 1 : 0) - st.lie) * k(5);
    st.lain = st.lying ? st.lain + dt : 0;
    st.read += ((st.reading ? 1 : 0) - st.read) * k(8);
    st.hop += ((st.air ? 1 : 0) - st.hop) * k(14);
    st.walk += (Math.min(1, speed / SPEED) - st.walk) * k(10);
    st.stride += speed * dt * 7.5;

    // Pose.
    const hop = st.hop, sw = Math.sin(st.stride) * 0.75 * st.walk * (1 - hop), sit = st.sit * (1 - st.lie), rd = st.read;
    fig.legs[0].rotation.x = sw * (1 - sit) - 1.45 * sit - 0.5 * hop;
    fig.legs[1].rotation.x = -sw * (1 - sit) - 1.45 * sit + 0.35 * hop;
    fig.arms[0].rotation.x = -sw * 0.8 - 0.5 * sit - 1.15 * rd;
    fig.arms[1].rotation.x = sw * 0.8 - 0.5 * sit - 1.15 * rd;
    fig.arms[0].rotation.z = -0.3 + 0.42 * rd - 1.5 * hop;       // arms fly up in a jump
    fig.arms[1].rotation.z = 0.3 - 0.42 * rd + 1.5 * hop;
    fig.book.visible = rd > 0.3;
    fig.body.position.y = HIP + Math.abs(Math.sin(st.stride)) * 0.022 * st.walk + Math.sin(st.t * 2) * 0.004;
    fig.body.rotation.x = 0.1 * st.walk;
    fig.head.rotation.z = Math.sin(st.stride) * 0.05 * st.walk;
    fig.head.rotation.x = -0.06 * st.walk + Math.sin(st.t * 0.7) * 0.02 + 0.28 * rd;

    st.nextBlink -= dt;
    if (st.nextBlink < 0) { st.blink = 1; st.nextBlink = 2 + Math.random() * 4; }
    st.blink = Math.max(0, st.blink - dt * 8);
    const asleep = Math.min(1, Math.max(0, st.lain - 2.5));          // lying still a while, their eyes close
    for (const e of fig.eyes) e.scale.y = 1.3 * Math.max(0.12, (1 - st.blink) * (1 - asleep));

    if (st.seat) {
      const y = st.lying ? st.seat.lie.y : st.seat.seat.y - HIP + 0.05;
      root.position.set(pos.x, root.position.y + (y - root.position.y) * k(10), pos.z);
    } else root.position.set(pos.x, st.air ? st.y : root.position.y + (st.y - root.position.y) * k(22), pos.z);
    root.rotation.set(-Math.PI / 2 * st.lie, st.yaw, 0);
  }

  const eye = new THREE.Vector3();
  return {
    root, update, interact, jump, pos,
    stand() { if (st.seat) standUp(); },
    // The floors they may walk on, as rectangles that overlap where one leads to the next; none for just their own.
    floors(list) { areas = list && list.length ? list : [bounds]; boxes = null; },
    get y() { return st.y; },
    get yaw() { return st.yaw; },
    get seated() { return st.seat; },
    get lying() { return st.lying; },
    get bumped() { return st.bumped; },
    get offer() { return offer(); },
    // Hold a book up and read it, or put it away. `colour` is its cover.
    read(on, colour) { st.reading = !!on; if (colour) fig.cover.color.set(colour); },
    // Where their eyes are, in the world.
    eye() { return fig.head.localToWorld(eye.set(0, 0.02, 0.1)); },
    footprints() { return boxes || (boxes = footprints(room, [...skip, root])); }
  };
}
