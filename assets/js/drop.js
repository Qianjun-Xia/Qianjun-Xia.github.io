/*
 * Click anywhere that is not a control and a small object falls, tumbles and
 * settles — on the page's own text and images, which act as ledges.
 *
 * Matter.js is fetched once the browser is idle, so the first click costs no
 * more than the fiftieth, and nothing competes with the page loading.
 */
(function () {
  "use strict";

  var MATTER_SRC = "/assets/js/lib/matter.min.js";
  // Where the vortex leads. Set on this script's own tag by the layout.
  var DOOR = (document.currentScript && document.currentScript.getAttribute("data-door")) || "/";
  // When the pile reaches this, the arm presses its button and a vortex
  // opens to clear it.
  var MAX_ITEMS = 70;

  // How long each beat of the routine lasts.
  var ARM_MS = 1500;    // the arm's whole press, there and back
  var ARM_HIT = 0.52;   // how far through it the block meets the button
  var OPEN_MS = 700;
  var SUCK_MS = 6500;   // ceiling; it moves on as soon as the pile is gone
  var PEEL_MS = 800;    // spread of the moment each prop is caught
  var LINGER_MS = 12000; // how long the vortex stays open as a door afterwards
  var CLOSE_MS = 600;
  var MAX_LEDGES = 140;
  // A prop falling at speed can pass through a body thinner than the distance
  // it covers in one step, so thin ledges are padded. Axis-aligned ones grow
  // downwards, keeping their top edge where it is drawn.
  var MIN_LEDGE_H = 16;

  // Physics shape per sprite. Rounds tumble and roll; boxes stack.
  var PROPS = [
    { id: "d-nut",    shape: "circle", size: 40 },
    { id: "d-gear",   shape: "circle", size: 44 },
    { id: "d-bolt",   shape: "rect",   size: 40, w: 0.32, h: 0.9 },
    { id: "d-spring", shape: "rect",   size: 42, w: 0.66, h: 0.72 },
    { id: "d-voxel",  shape: "rect",   size: 40, w: 0.76, h: 0.78 },
    { id: "d-wheel",  shape: "circle", size: 44 },
    { id: "d-chip",   shape: "rect",   size: 40, w: 0.62, h: 0.66 },
    { id: "d-grip",   shape: "rect",   size: 40, w: 0.54, h: 0.82 },
    { id: "d-star",   shape: "circle", size: 40 },
    { id: "d-leaf",   shape: "circle", size: 38 },
    { id: "d-bean",   shape: "circle", size: 36 },
    { id: "d-plane",  shape: "rect",   size: 40, w: 0.82, h: 0.76 },
    { id: "d-blob",   shape: "circle", size: 40 }
  ];

  // Text whose line boxes catch falling props. Kept to prominent type —
  // every line of every paragraph would bury the page in ledges.
  var TEXT_LEDGES = [
    ".land__name", ".land__tag", ".land__nav a", ".land__foot",
    ".head__title", ".head__tag", ".bar__mark", ".bar__nav a",
    ".prose h2", ".prose h3", ".group__title",
    ".plate__name", ".plate__meta", ".pub__title", ".badge", ".btn"
  ].join(",");

  // Things that catch props by their whole box rather than their text.
  var BOX_LEDGES = [
    ".plate__img", ".hero-figure", ".facts",
    ".fig > img", ".fig__row img", ".fig__video", ".pub__thumb"
  ].join(",");

  // The arm illustration, in its own viewBox (0 0 320 150). Segments are
  // {x1,y1,x2,y2,t}; boxes are {x,y,w,h}. Mapped to the screen at measure
  // time, so a prop lands on a link rather than on the artwork's bounding box.
  var ARM_VB = { w: 320, h: 150 };
  var ARM_SEGMENTS = [
    { x1: 18,  y1: 134, x2: 302, y2: 134, t: 5 },   // ground line
    { x1: 56,  y1: 108, x2: 92,  y2: 60,  t: 10 },  // link 1
    { x1: 92,  y1: 60,  x2: 168, y2: 44,  t: 10 },  // link 2
    { x1: 168, y1: 44,  x2: 222, y2: 78,  t: 10 }   // link 3
  ];
  var ARM_BOXES = [
    { x: 30,  y: 104, w: 52, h: 30 },               // base
    { x: 236, y: 86,  w: 26, h: 26 },               // the block it holds
    { x: 257, y: 119, w: 30, h: 15 }                // the button
  ];

  // The press, as joint rotations in degrees away from the drawn pose, for
  // the three joints at ARM_JOINTS. Solved once by hand from the artwork:
  // WINDUP lifts the block clear, PRESS puts its underside on the button cap.
  var ARM_JOINTS = [[56, 108], [92, 60], [168, 44]];
  var ARM_REST   = [0, 0, 0];
  var ARM_WINDUP = [10.0, -28.9, 9.0];
  var ARM_PRESS  = [28.4, -31.8, -1.5];
  var CAP_TRAVEL = 4;   // how far the cap sinks, in artwork units

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var stage = null;
  var engine = null;
  var walls = [];
  var ledges = [];       // static bodies mirroring text lines and boxes
  var items = [];        // { body, el, half }
  var loading = false;
  var queued = [];      // clicks that landed while the library was loading
  var raf = 0;
  var last = 0;

  var vortex = null;    // { phase, until, el, x, y, r }
  var arm = null;       // the illustration's joints, found once
  var armT0 = 0;        // when the current press began; 0 while at rest
  var wantPress = false; // the button was pressed before the engine existed

  // ---------------------------------------------------------------- setup

  function makeStage() {
    stage = document.createElement("div");
    stage.className = "drop-stage";
    stage.setAttribute("aria-hidden", "true");
    document.body.appendChild(stage);
  }

  function buildWalls() {
    var M = window.Matter;
    var w = window.innerWidth;
    var h = window.innerHeight;
    var t = 200; // thick, so nothing tunnels through at speed

    for (var i = 0; i < walls.length; i++) M.Composite.remove(engine.world, walls[i]);

    walls = [
      M.Bodies.rectangle(w / 2, h + t / 2, w + t * 2, t, { isStatic: true }),
      M.Bodies.rectangle(-t / 2, h / 2, t, h * 3, { isStatic: true }),
      M.Bodies.rectangle(w + t / 2, h / 2, t, h * 3, { isStatic: true })
    ];
    M.Composite.add(engine.world, walls);
  }

  // ---------------------------------------------------------------- ledges

  // Ledges are measured ONCE, in document coordinates. Scrolling then costs
  // one subtraction per ledge — no getBoundingClientRect, so no forced
  // reflow on the scroll path. Re-measuring happens only on resize, on font
  // load, and when the layout is known to have changed.
  function measure() {
    var sx = window.pageXOffset;
    var sy = window.pageYOffset;
    var out = [];
    var range = document.createRange();

    function push(r, angle) {
      if (out.length >= MAX_LEDGES) return;
      if (r.w < 12 || r.h < 5) return;

      var h = r.h;
      var y = r.y;
      if (h < MIN_LEDGE_H) {
        if (angle) {
          h = MIN_LEDGE_H;             // rotated: grow about the centre line
        } else {
          y += (MIN_LEDGE_H - h) / 2;  // upright: grow downwards only
          h = MIN_LEDGE_H;
        }
      }

      out.push({ x: r.x + sx, y: y + sy, w: r.w, h: h, a: angle || 0 });
    }

    function pushRect(r) {
      push({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height });
    }

    // Prominent type, one body per rendered line box.
    var texts = document.querySelectorAll(TEXT_LEDGES);
    for (var i = 0; i < texts.length; i++) {
      var el = texts[i];
      if (el.hasAttribute("data-no-collide")) continue;
      try {
        range.selectNodeContents(el);
        var lines = range.getClientRects();
        for (var j = 0; j < lines.length; j++) pushRect(lines[j]);
      } catch (e) {
        pushRect(el.getBoundingClientRect());
      }
    }

    // Images and panels, by their whole box.
    var boxes = document.querySelectorAll(BOX_LEDGES);
    for (var k = 0; k < boxes.length; k++) {
      if (boxes[k].hasAttribute("data-no-collide")) continue;
      pushRect(boxes[k].getBoundingClientRect());
    }

    // The arm, by its actual links rather than its bounding box.
    var art = document.querySelector(".land__art svg");
    if (art && !art.hasAttribute("data-no-collide")) {
      var box = art.getBoundingClientRect();
      var k2 = box.width / ARM_VB.w;          // the SVG scales uniformly
      var ox = box.left;
      var oy = box.top + (box.height - ARM_VB.h * k2) / 2;

      for (var a = 0; a < ARM_SEGMENTS.length; a++) {
        var g = ARM_SEGMENTS[a];
        var dx = (g.x2 - g.x1) * k2;
        var dy = (g.y2 - g.y1) * k2;
        push({
          x: ox + (g.x1 + g.x2) / 2 * k2,
          y: oy + (g.y1 + g.y2) / 2 * k2,
          w: Math.sqrt(dx * dx + dy * dy),
          h: g.t * k2
        }, Math.atan2(dy, dx));
      }

      for (var b = 0; b < ARM_BOXES.length; b++) {
        var q = ARM_BOXES[b];
        push({
          x: ox + (q.x + q.w / 2) * k2,
          y: oy + (q.y + q.h / 2) * k2,
          w: q.w * k2,
          h: q.h * k2
        });
      }
    }

    range.detach && range.detach();
    return out;
  }

  function rebuildLedges() {
    var M = window.Matter;
    for (var i = 0; i < ledges.length; i++) M.Composite.remove(engine.world, ledges[i].body);
    ledges = [];

    var rects = measure();
    for (var j = 0; j < rects.length; j++) {
      var r = rects[j];
      var body = M.Bodies.rectangle(r.x, r.y, r.w, r.h, {
        isStatic: true,
        angle: r.a,
        friction: 0.6,
        restitution: 0.1
      });
      M.Composite.add(engine.world, body);
      ledges.push({ body: body, docX: r.x, docY: r.y });
    }
    placeLedges();
  }

  // The props live in a viewport-fixed stage, so the ledges track the scroll.
  function placeLedges() {
    var M = window.Matter;
    var sx = window.pageXOffset;
    var sy = window.pageYOffset;
    for (var i = 0; i < ledges.length; i++) {
      M.Body.setPosition(ledges[i].body, {
        x: ledges[i].docX - sx,
        y: ledges[i].docY - sy
      });
    }
  }

  function start() {
    var M = window.Matter;
    engine = M.Engine.create();
    engine.gravity.y = 1.1;
    makeStage();
    buildWalls();
    rebuildLedges();

    var scrollQueued = false;
    window.addEventListener("scroll", function () {
      if (scrollQueued) return;
      scrollQueued = true;
      requestAnimationFrame(function () {
        scrollQueued = false;
        placeLedges();
      });
    }, { passive: true });

    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        buildWalls();
        rebuildLedges();
      }, 150);
    });

    // Web fonts land after first paint and move every line box.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(rebuildLedges);
    }
  }

  // The loop runs only while there is something to move.
  function run() {
    if (raf) return;
    last = performance.now();
    owed = 0;
    raf = requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- loop

  var STEP = 1000 / 60;
  var owed = 0;

  function tick(now) {
    var M = window.Matter;

    // Fixed timestep, so the pile behaves the same at 60Hz and 120Hz.
    // The backlog is capped, so a stalled tab resumes instead of catching up.
    owed = Math.min(owed + (now - last), STEP * 3);
    last = now;

    while (owed >= STEP) {
      M.Engine.update(engine, STEP);
      owed -= STEP;
    }

    stepArm(now);
    stepVortex(now);

    for (var i = 0; i < items.length; i++) {
      var b = items[i].body;
      items[i].el.style.transform =
        "translate(" + (b.position.x - items[i].half) + "px," +
        (b.position.y - items[i].half) + "px) rotate(" + b.angle + "rad)" +
        (items[i].shrink < 1 ? " scale(" + items[i].shrink + ")" : "");
    }

    // Nothing on stage, no vortex, and the arm at rest: stop, rather than
    // burn a frame a sixtieth of a second for the rest of the visit.
    if (!items.length && !vortex && !armT0) {
      raf = 0;
      return;
    }

    raf = requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- props

  function spawn(x, y) {
    var M = window.Matter;
    var p = PROPS[Math.floor(Math.random() * PROPS.length)];
    var size = p.size * (0.82 + Math.random() * 0.36);
    var half = size / 2;

    var opts = {
      restitution: 0.36,
      friction: 0.42,
      frictionAir: 0.012,
      density: 0.0016,
      angle: (Math.random() - 0.5) * 1.2
    };

    var body = p.shape === "circle"
      ? M.Bodies.circle(x, y, half * 0.86, opts)
      : M.Bodies.rectangle(x, y, size * p.w, size * p.h, opts);

    // A small sideways nudge so a column of clicks does not stack dead straight.
    M.Body.setVelocity(body, { x: (Math.random() - 0.5) * 4, y: 0 });
    M.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.25);

    var el = document.createElement("div");
    el.className = "drop-prop";
    el.style.width = el.style.height = size + "px";
    el.innerHTML = '<svg viewBox="0 0 44 44"><use href="#' + p.id + '"></use></svg>';

    stage.appendChild(el);
    M.Composite.add(engine.world, body);
    items.push({ body: body, el: el, half: half, shrink: 1 });
    run();

    if (items.length >= MAX_ITEMS) pressButton();
  }

  // ---------------------------------------------------------------- arm

  // The arm is posed by turning three nested groups about their joints; see
  // _includes/arm.html. Found once, and absent on a page without the artwork.
  function findArm() {
    var art = document.querySelector(".land__art svg");
    if (!art) return null;
    var j = [art.querySelector(".arm-j1"), art.querySelector(".arm-j2"), art.querySelector(".arm-j3")];
    if (!j[0] || !j[1] || !j[2]) return null;
    return { joints: j, cap: art.querySelector(".arm-cap") };
  }

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t); }

  function poseArm(from, to, t, capDown) {
    for (var i = 0; i < 3; i++) {
      var a = from[i] + (to[i] - from[i]) * t;
      arm.joints[i].setAttribute("transform",
        "rotate(" + a.toFixed(2) + " " + ARM_JOINTS[i][0] + " " + ARM_JOINTS[i][1] + ")");
    }
    if (arm.cap) arm.cap.setAttribute("transform", "translate(0 " + (capDown * CAP_TRAVEL).toFixed(2) + ")");
  }

  // One press: lift the block, bring it down on the button, hold, and return.
  // The downstroke accelerates all the way in, so it lands rather than arrives.
  function stepArm(now) {
    if (!armT0) return;
    var t = (now - armT0) / ARM_MS;
    var lift = ARM_HIT * 0.62;      // end of the wind-up
    var hold = ARM_HIT + 0.14;      // how long it leans on the button

    if (t >= 1) {
      poseArm(ARM_REST, ARM_REST, 0, 0);
      armT0 = 0;
    } else if (t < lift) {
      poseArm(ARM_REST, ARM_WINDUP, ease(t / lift), 0);
    } else if (t < ARM_HIT) {
      var d = (t - lift) / (ARM_HIT - lift);
      poseArm(ARM_WINDUP, ARM_PRESS, d * d, d > 0.85 ? (d - 0.85) / 0.15 : 0);
    } else if (t < hold) {
      poseArm(ARM_PRESS, ARM_PRESS, 0, 1);
    } else {
      var u = (t - hold) / (1 - hold);
      poseArm(ARM_PRESS, ARM_REST, ease(u), Math.max(0, 1 - u * 4));
    }
  }

  // ---------------------------------------------------------------- vortex

  // Once the pile is full the arm presses its button, a vortex opens, and the
  // lot spirals into it. Afterwards it stays open for a while as a link to
  // the hidden page, then closes. It runs as a small state machine on timers;
  // the inhale itself is physics — every prop is pulled toward the eye each
  // step. The button can also be pressed by hand, pile or no pile.
  function pressButton() {
    if (vortex) return;
    var now = performance.now();
    if (arm === null) arm = findArm() || false;

    if (arm) {
      armT0 = now;
      vortex = { phase: "press", until: now + ARM_MS * ARM_HIT, el: null };
    } else {
      vortex = { phase: "press", until: now, el: null };   // no arm to wait for
    }
    run();
  }

  function openVortex(now) {
    var size = Math.max(150, Math.min(210, Math.min(window.innerWidth, window.innerHeight) * 0.24));
    var r = size / 2;
    var spot = pickSpot(r);

    var el = document.createElement("a");
    el.className = "vortex is-opening";
    el.href = DOOR;
    el.setAttribute("aria-label", "Step through the vortex");
    el.style.width = el.style.height = size + "px";
    el.style.left = spot.x + "px";
    el.style.top = spot.y + "px";

    var body = document.createElement("span");
    body.className = "vortex__body";
    var canvas = document.createElement("canvas");
    canvas.className = "vortex__canvas";
    canvas.setAttribute("aria-hidden", "true");
    body.appendChild(canvas);
    var hint = document.createElement("span");
    hint.className = "vortex__hint";
    hint.textContent = "Step in";
    el.appendChild(body);
    el.appendChild(hint);

    // While someone is on it, it does not close under them.
    el.addEventListener("pointerenter", function () { if (vortex) vortex.held = true; });
    el.addEventListener("pointerleave", function () { if (vortex) vortex.held = false; });
    el.addEventListener("focus", function () { if (vortex) vortex.held = true; });
    el.addEventListener("blur", function () { if (vortex) vortex.held = false; });

    // Outside the stage: the stage is hidden from assistive tech and takes no
    // clicks, and this is a link.
    document.body.appendChild(el);

    vortex.el = el;
    vortex.x = spot.x;
    vortex.y = spot.y;
    vortex.r = r;
    vortex.art = makeArt(canvas, size);
    setPhase("opening", OPEN_MS);
  }

  // ---------------------------------------------------------------- vortex, drawn

  // The vortex is not a picture of one: it is a hundred or so comets that
  // really do fall inward, turning faster the nearer the eye they get, the
  // way water does at a drain. Each is drawn with the wake it has just left.
  //
  // They turn the same way round as the swirl that carries the props in.
  var FLOW_TURN = 0.95;   // how fast they circle, at the rim
  var FLOW_FALL = 0.2;    // how fast they fall
  var WAKE_STEPS = 9;
  var WAKE_DT = 0.035;    // seconds of travel between points of a wake

  function token(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    var m = /^#([0-9a-f]{6})$/i.exec(v);
    if (!m) return fallback;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(c, a) {
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")";
  }

  function makeArt(canvas, size) {
    var g = canvas.getContext && canvas.getContext("2d");
    if (!g) return null;                 // no canvas: the link still works

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(size * dpr);

    var comets = [];
    var n = Math.round(size * 0.62);
    for (var i = 0; i < n; i++) {
      comets.push({
        r: Math.pow(Math.random(), 0.75),      // 0 at the eye, 1 at the rim
        th: Math.random() * Math.PI * 2,
        k: 0.7 + Math.random() * 0.6,          // its own pace
        s: Math.random(),                      // its own weight
        gold: Math.random() < 0.4
      });
    }

    return {
      g: g, dpr: dpr, size: size, comets: comets, last: 0,
      ink: token("--ink", [69, 55, 24]),
      accent: token("--accent", [176, 128, 42])
    };
  }

  function drawVortex(now) {
    var art = vortex.art;
    if (!art) return;

    var dt = art.last ? Math.min(0.05, (now - art.last) / 1000) : 0;
    art.last = now;

    var g = art.g;
    var R = art.size / 2 * 0.98;
    g.setTransform(art.dpr, 0, 0, art.dpr, 0, 0);
    g.clearRect(0, 0, art.size, art.size);
    g.translate(art.size / 2, art.size / 2);
    g.lineCap = "round";

    for (var i = 0; i < art.comets.length; i++) {
      var p = art.comets[i];

      p.th -= dt * FLOW_TURN / (p.r + 0.16) * p.k;
      p.r  -= dt * FLOW_FALL * (0.22 + p.r) * p.k;
      if (p.r < 0.035) {                       // gone down the eye: start again at the rim
        p.r = 1;
        p.th = Math.random() * Math.PI * 2;
      }

      // Fades in at the rim and out at the eye, so nothing pops.
      var a = Math.min(1, (1 - p.r) / 0.14) * Math.min(1, (p.r - 0.035) / 0.1) * (0.5 + 0.5 * p.s);
      var c = p.gold ? art.accent : art.ink;
      var w = (1 + 2.1 * p.s) * (0.5 + 0.5 * p.r);

      // Its wake: where it was a moment ago, found by running the same flow
      // backwards, drawn thinning and fading away from the head.
      var r = p.r, th = p.th;
      var x = r * Math.cos(th) * R, y = r * Math.sin(th) * R;
      for (var j = 0; j < WAKE_STEPS; j++) {
        th += WAKE_DT * FLOW_TURN / (r + 0.16) * p.k;
        r  += WAKE_DT * FLOW_FALL * (0.22 + r) * p.k;
        if (r > 1.02) break;
        var nx = r * Math.cos(th) * R, ny = r * Math.sin(th) * R;
        var f = 1 - j / WAKE_STEPS;
        g.strokeStyle = rgba(c, a * f * f);
        g.lineWidth = w * (0.25 + 0.75 * f);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny);
        g.stroke();
        x = nx; y = ny;
      }
    }

    // The eye: a soft dark well everything is heading for.
    var eye = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.14);
    eye.addColorStop(0, rgba(art.ink, 0.6));
    eye.addColorStop(0.45, rgba(art.ink, 0.33));
    eye.addColorStop(1, rgba(art.ink, 0));
    g.fillStyle = eye;
    g.beginPath();
    g.arc(0, 0, R * 0.14, 0, Math.PI * 2);
    g.fill();
  }

  // Where the vortex should open: clear of the page's own content, and as
  // near the middle of the view as that allows.
  //
  // Scoring a grid of candidates is enough and costs nothing — seventy-seven
  // positions against at most 140 ledges, once, when it opens. A continuous
  // optimum would cost far more and look no different.
  function pickSpot(r) {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var pad = r + 14;
    var cx = vw / 2;
    var cy = vh / 2;
    if (vw < pad * 2 || vh < pad * 2) return { x: Math.round(cx), y: Math.round(cy) };

    var best = null;

    for (var row = 0; row < 7; row++) {
      for (var col = 0; col < 11; col++) {
        var x = pad + (vw - pad * 2) * (col / 10);
        var y = pad + (vh - pad * 2) * (row / 6);

        // How much of the page would it sit on?
        var covers = 0;
        for (var i = 0; i < ledges.length; i++) {
          var b = ledges[i].body.bounds;
          if (b.max.x > x - r && b.min.x < x + r && b.max.y > y - r && b.min.y < y + r) covers++;
        }

        // Covering content is costly, but never fatal: on a narrow screen
        // the page fills the view, and the least bad spot still wins.
        var dx = x - cx;
        var dy = y - cy;
        var score = -covers * 1e5 - Math.sqrt(dx * dx + dy * dy);
        if (!best || score > best.score) best = { x: x, y: y, score: score };
      }
    }

    return { x: Math.round(best.x), y: Math.round(best.y) };
  }

  function setPhase(phase, ms) {
    vortex.phase = phase;
    vortex.until = performance.now() + ms;
    vortex.el.className = "vortex is-" + phase;
  }

  function stepVortex(now) {
    if (!vortex) return;

    if (vortex.phase === "press") {
      if (now >= vortex.until) openVortex(now);
      return;
    }

    drawVortex(now);

    if (vortex.phase === "opening" && now >= vortex.until) {
      setPhase("sucking", SUCK_MS);
      return;
    }

    if (vortex.phase === "sucking") {
      inhale(now);
      if (items.length === 0 || now >= vortex.until) {
        while (items.length) swallow(items.pop());
        setPhase("open", LINGER_MS);
      }
      return;
    }

    // Still a vortex while it waits: anything dropped now goes straight in,
    // and it stays as long as it is being fed or someone is on it.
    if (vortex.phase === "open") {
      if (items.length) inhale(now);
      if (items.length || vortex.held) vortex.until = now + LINGER_MS;
      if (now >= vortex.until) setPhase("closing", CLOSE_MS);
      return;
    }

    if (vortex.phase === "closing" && now >= vortex.until) {
      if (vortex.el.parentNode) vortex.el.parentNode.removeChild(vortex.el);
      vortex = null;
    }
  }

  function inhale(now) {
    var M = window.Matter;
    var eye = vortex;

    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];

      // Each prop is caught a moment after the last, so the pile is drawn off
      // as a stream instead of the whole heap lifting on one frame.
      if (it.suckAt === undefined) it.suckAt = now + Math.random() * PEEL_MS;
      if (now < it.suckAt) continue;

      var p = it.body.position;
      var dx = eye.x - p.x;
      var dy = eye.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;

      if (d < 30) {                       // close enough to be swallowed
        items.splice(i, 1);
        swallow(it);
        continue;
      }

      // Props stop colliding once they are in the draught, so they stream in
      // rather than dragging across the text they had landed on.
      //
      // This clears the collision mask rather than setting isSensor, because
      // Matter reads isSensor when it creates a contact pair and never again —
      // a prop already resting on a ledge keeps its existing pair and stays
      // stuck. The mask is consulted every step, so it takes effect at once.
      if (!it.sucked) {
        it.sucked = true;
        it.body.collisionFilter.mask = 0;
        it.body.frictionAir = 0.02;      // light damping, so they arrive without orbiting
        // A little spread per prop, so the pile peels away in a stream rather
        // than every piece launching on the same frame.
        it.suck = 0.7 + Math.random() * 0.6;
        M.Body.setAngularVelocity(it.body, -0.25 - Math.random() * 0.35);
      }

      // Cancel the prop's weight first, otherwise the draught is fighting
      // gravity the whole way up and the far end of the pile never arrives.
      var lift = it.body.mass * engine.gravity.y * engine.gravity.scale;

      // A near-constant pull, not one that falls off with distance: the props
      // furthest away are exactly the ones that need help crossing the room,
      // and the speed cap below is what stops the near ones overshooting.
      // Air friction caps speed at force / (mass * frictionAir), so this
      // coefficient is sized against the damping set above.
      var pull = 0.0062 * it.suck * it.body.mass;

      // The swirl: a sideways push, the same way round as the blades turn.
      // It is strongest in the middle distance and dies away at the eye —
      // a prop still circling at full strength there would orbit the capture
      // radius instead of crossing it.
      var near = Math.min(1, d / (eye.r * 2.2));
      var swirl = pull * 0.85 * near;

      M.Body.applyForce(it.body, p, {
        x: (dx / d) * pull + (-dy / d) * swirl,
        y: (dy / d) * pull + (dx / d) * swirl - lift
      });

      // Without a ceiling the pull near the eye is strong enough to carry a
      // prop clean past the capture radius in one step, and it never arrives.
      var v = it.body.velocity;
      var sp = Math.sqrt(v.x * v.x + v.y * v.y);
      if (sp > 5.5) M.Body.setVelocity(it.body, { x: v.x / sp * 5.5, y: v.y / sp * 5.5 });

      // Props dwindle as they fall in, the way things do going down a drain.
      it.shrink = Math.max(0.3, Math.min(1, d / (eye.r * 1.5)));
    }
  }

  function swallow(item) {
    item.el.classList.add("is-eaten");
    window.Matter.Composite.remove(engine.world, item.body);
    setTimeout(function () {
      if (item.el.parentNode) item.el.parentNode.removeChild(item.el);
    }, 260);
  }

  // ---------------------------------------------------------------- input

  function loadMatter(then) {
    if (window.Matter) return then();
    if (loading) return;
    loading = true;

    var s = document.createElement("script");
    s.src = MATTER_SRC;
    s.onload = then;
    s.onerror = function () { loading = false; };
    document.head.appendChild(s);
  }

  // Anything a visitor might be aiming at, rather than the page itself.
  var INTERACTIVE = "a,button,input,textarea,select,label,summary,details,iframe,video,audio,[role=button]";

  function onPage(t) {
    return !!t && typeof t.closest === "function" && !t.closest(INTERACTIVE);
  }

  // Mouse drops on the press, not the release: waiting for mouseup put a
  // visible gap between the click and the object appearing.
  document.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse") {
      touchX = e.clientX;
      touchY = e.clientY;
      touchOK = onPage(e.target);
      return;
    }
    if (e.button !== 0 || !onPage(e.target)) return;
    drop(e.clientX, e.clientY);
  });

  // Touch and pen wait for the release, so a scroll or a drag is not a drop.
  var touchX = 0, touchY = 0, touchOK = false;

  document.addEventListener("pointerup", function (e) {
    if (e.pointerType === "mouse" || !touchOK) return;
    touchOK = false;
    if (Math.abs(e.clientX - touchX) > 8 || Math.abs(e.clientY - touchY) > 8) return;
    drop(e.clientX, e.clientY);
  });

  // The button under the arm, pressed by hand. Works before the engine
  // exists, like a click on the page does.
  function wireButton() {
    var btn = document.querySelector(".arm-btn");
    if (!btn) return;
    btn.hidden = false;
    btn.addEventListener("click", function () {
      if (engine) {
        pressButton();
        return;
      }
      wantPress = true;
      loadMatter(ready);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireButton);
  } else {
    wireButton();
  }

  function drop(x, y) {
    if (engine) {
      spawn(x, y);
      return;
    }

    // The warm-up usually wins this race, but a click during it is still a
    // click — hold every one, not just the last.
    queued.push({ x: x, y: y });
    loadMatter(ready);
  }

  function ready() {
    loading = false;
    if (!window.Matter) return;
    if (!engine) start();
    while (queued.length) {
      var q = queued.shift();
      spawn(q.x, q.y);
    }
    if (wantPress) {
      wantPress = false;
      pressButton();
    }
  }

  // Build the world while the browser has nothing better to do, so the first
  // click is no more expensive than any other: by then the library is parsed,
  // the engine exists and every ledge has been measured. The animation loop
  // still waits for something to animate.
  function warm() {
    if (engine || loading) return;
    loadMatter(ready);
  }

  if (window.requestIdleCallback) {
    requestIdleCallback(warm, { timeout: 2500 });
  } else {
    setTimeout(warm, 1200);
  }

  // Pause the loop while the tab is hidden.
  document.addEventListener("visibilitychange", function () {
    if (!engine) return;
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (items.length || vortex || armT0) {
      run();
    }
  });
})();
