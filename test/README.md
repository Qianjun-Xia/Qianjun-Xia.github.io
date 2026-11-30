# Tests

`drop.test.js` loads the real landing markup, the real `assets/js/drop.js` and
the vendored matter-js into jsdom, clicks the page, and asserts that props
spawn, are driven by physics, and come to rest on the type and the arm rather
than falling to the floor.

It exists because a refactor once silently deleted `start()`: the file still
parsed, so a syntax check passed, and clicking did nothing.

```sh
npm install --no-save jsdom
node test/drop.test.js
```

Exits non-zero on failure.

`vortex.test.js` fills the pile past its cap and asserts the whole routine
runs — the arm leaves its rest pose and presses the button, the vortex opens,
inhales every prop, then waits as a link to the hidden page — with nothing
left on the stage. It then presses the button by hand on an empty stage and
checks that opens the vortex too, and that it closes and removes itself.

```sh
node test/vortex.test.js
```

`warmup.test.js` checks the two things that make the first click feel like any
other: the engine and its ledges are built while the browser is idle, before
anyone clicks, and a burst of clicks arriving during that load all land rather
than only the last.

```sh
node test/warmup.test.js
```
