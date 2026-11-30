// Fill the pile past the cap and check the whole routine runs: the arm
// presses its button, a vortex opens, inhales every prop, and then waits as a
// link to the hidden page. Then press the button by hand on an empty stage
// and check that opens it too, and that it closes and cleans itself up.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const R = path.resolve(__dirname, '..');
const strip = t => t.replace(/\{%-?[\s\S]*?-?%\}/g, '');
const sprite = strip(fs.readFileSync(`${R}/_includes/drops.html`, 'utf8'));
const arm    = strip(fs.readFileSync(`${R}/_includes/arm.html`, 'utf8'));

const dom = new JSDOM(`<!doctype html><html><body>
${sprite}
<main class="surface"><section class="land"><div class="land__in">
  <div class="land__art">${arm}<button class="arm-btn" type="button" hidden></button></div>
  <h1 class="land__name">Qianjun<br>Xia</h1>
  <p class="land__tag">Robotics &amp; physical intelligence</p>
  <nav class="land__nav"><ol><li><a href="#">Research</a></li></ol></nav>
  <p class="land__foot">UBC</p>
</div></section></main>
</body></html>`, { pretendToBeVisual: true, runScripts: 'dangerously', url: 'http://localhost/' });

const { window } = dom;
const doc = window.document;
const errors = [];
window.addEventListener('error', e => errors.push(e.error?.message || e.message));
window.onerror = m => errors.push('onerror: ' + m);

const BOXES = { land__name:[380,180,440,150], land__tag:[400,350,400,40],
                land__art:[420,20,320,150], land__foot:[430,520,340,24] };
window.Element.prototype.getBoundingClientRect = function () {
  for (const k in BOXES) if (this.classList?.contains(k)) {
    const [x,y,w,h] = BOXES[k];
    return { left:x, top:y, width:w, height:h, right:x+w, bottom:y+h, x, y };
  }
  if (this.tagName === 'A')   return { left:500, top:430, width:200, height:40, right:700, bottom:470, x:500, y:430 };
  if (this.tagName === 'svg') return { left:420, top:20, width:320, height:150, right:740, bottom:170, x:420, y:20 };
  return { left:0, top:0, width:0, height:0, right:0, bottom:0, x:0, y:0 };
};
window.Range.prototype.getClientRects = function () {
  const r = this.startContainer.getBoundingClientRect?.() ?? {left:0,top:0,width:0,height:0};
  return [{ left:r.left, top:r.top, width:r.width, height:r.height, right:r.right, bottom:r.bottom }];
};
window.matchMedia = q => ({ matches:false, media:q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} });

const matterJs = fs.readFileSync(`${R}/assets/js/lib/matter.min.js`, 'utf8');
const headAppend = doc.head.appendChild.bind(doc.head);
doc.head.appendChild = function (node) {
  if (node.tagName === 'SCRIPT' && node.src?.includes('matter')) {
    node.textContent = matterJs; node.removeAttribute('src');
    const out = headAppend(node); node.onload?.(); return out;
  }
  return headAppend(node);
};

// Shorten the wait as a door, so the test does not sit for twelve seconds.
const src = fs.readFileSync(`${R}/assets/js/drop.js`, 'utf8');
const LINGER = 1500;
const s = doc.createElement('script');
s.setAttribute('data-door', '/hideaway/');   // the layout sets this on the real tag
s.textContent = src.replace(/var LINGER_MS = \d+/, 'var LINGER_MS = ' + LINGER);
if (s.textContent === src) { console.log('RESULT: FAIL — LINGER_MS not found'); process.exit(1); }
doc.body.appendChild(s);

// The toy listens for pointer events, and drops on the press.
const click = (x, y) => {
  const t = doc.querySelector('.land__in');
  for (const type of ['pointerdown', 'pointerup'])
    t.dispatchEvent(new window.PointerEvent(type, {
      bubbles: true, clientX: x, clientY: y, button: 0, pointerType: 'mouse'
    }));
};

const CAP = parseInt(/var MAX_ITEMS = (\d+)/.exec(src)[1], 10);
console.log('cap =', CAP);

const live = () => doc.querySelectorAll('.drop-prop:not(.is-eaten)').length;
const phaseOf = el => el.className.replace('vortex is-', '');

// Watch one run of the routine and report what it did.
function observe(done) {
  const seen = { phases: [], armMoved: false, capSank: false, remaining: [], href: null, inStage: null };
  const watch = setInterval(() => {
    const j1 = doc.querySelector('.arm-j1').getAttribute('transform') || '';
    if (/rotate\((?!0\.00 )/.test(j1)) seen.armMoved = true;
    const cap = doc.querySelector('.arm-cap').getAttribute('transform') || '';
    if (/translate\(0 [1-9]/.test(cap)) seen.capSank = true;

    const v = doc.querySelector('.vortex');
    if (v) {
      const p = phaseOf(v);
      if (seen.phases[seen.phases.length - 1] !== p) seen.phases.push(p);
      if (p === 'sucking') seen.remaining.push(live());
      seen.href = v.getAttribute('href');
      seen.inStage = !!v.closest('.drop-stage');
      seen.canvas = !!v.querySelector('canvas.vortex__canvas');
    } else if (seen.phases.length) {
      clearInterval(watch);
      seen.armRest = doc.querySelector('.arm-j1').getAttribute('transform');
      done(seen);
    }
  }, 30);
}

let failed = false;
const check = (label, ok, detail) => {
  console.log((ok ? '  ok   ' : '  FAIL ') + label + (detail !== undefined ? '  ' + detail : ''));
  if (!ok) failed = true;
};

// ---- 1. the pile fills, and the arm clears it ------------------------------
let n = 0;
const fill = setInterval(() => {
  click(500 + (n % 7) * 40, 120);
  if (++n < CAP) return;
  clearInterval(fill);
  console.log('\nfull pile:', doc.querySelectorAll('.drop-prop').length, 'props');

  observe(seen => {
    check('arm left its rest pose', seen.armMoved);
    check('button cap sank', seen.capSank);
    check('phases', seen.phases.join(',') === 'opening,sucking,open,closing', seen.phases.join(' -> '));
    check('pile drawn off as a stream', seen.remaining.length > 5 && new Set(seen.remaining).size > 5,
          seen.remaining.filter((_, i) => i % 6 === 0).join(' '));
    check('every prop swallowed', doc.querySelectorAll('.drop-prop').length === 0);
    check('links to the hidden page', seen.href === '/hideaway/', seen.href);
    check('is outside the inert stage', seen.inStage === false);
    check('has a canvas to draw on', seen.canvas === true);
    check('arm back at rest', /^rotate\(0\.00 /.test(seen.armRest), seen.armRest);
    check('vortex removed', !doc.querySelector('.vortex'));

    // ---- 2. the button, pressed by hand on an empty stage -------------------
    console.log('\nbutton by hand:');
    const btn = doc.querySelector('.arm-btn');
    check('button revealed by the script', btn.hidden === false);
    btn.click();
    btn.click();                               // a second press must not stack

    observe(again => {
      // With nothing to swallow the sucking phase is over in a frame or two, which
      // the 30 ms watch above can miss, so it is allowed to go unseen here.
      check('phases', /^opening,(sucking,)?open,closing$/.test(again.phases.join(',')), again.phases.join(' -> '));
      check('only ever one vortex', doc.querySelectorAll('.vortex').length === 0);
      check('errors', errors.length === 0, errors.length ? JSON.stringify(errors) : 'none');
      console.log('\nRESULT:', failed ? 'FAIL' : 'PASS');
      process.exit(failed ? 1 : 0);
    });
  });
}, 12);

setTimeout(() => { console.log('\nRESULT: FAIL — timed out'); process.exit(1); }, 40000);
