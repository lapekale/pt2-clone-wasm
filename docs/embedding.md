# Embedding the tracker

`pt2-api.js` is a small JavaScript interface to the C shim and Emscripten build. It does not add an on-screen keyboard or the Web Slop file manager.

Serve these four files from the same directory: `pt2-api.js`, `pt2-clone.js`, `pt2-clone.wasm`, and `pt2-clone.data`. They are created in `www/` by `make`. Serve them over HTTP or HTTPS, not `file://`.

```html
<canvas id="tracker" width="320" height="255" tabindex="0"></canvas>
<style>
  #tracker { width: 320px; height: 255px; image-rendering: pixelated; }
</style>
<script src="pt2-api.js"></script>
<script>
  (async () => {
    const tracker = await PT2Wasm.create({
      canvas: document.querySelector('#tracker'),
      baseUrl: './', // directory containing pt2-clone.js, .wasm and .data
      onStatus: text => console.log(text)
    });

    // Add a file to the tracker's working directory. Load it through DISK OP.
    const bytes = new Uint8Array(await (await fetch('song.mod')).arrayBuffer());
    tracker.writeFile('song.mod', bytes);

    // Synthetic input is optional; a physical keyboard and mouse also work.
    const key = {key:'z', code:'KeyZ', keyCode:90};
    tracker.keyDown(key);
    tracker.keyUp(key);
  })().catch(console.error);
</script>
```

`create` returns a promise for an object with:

- `canvas` and `module`: the canvas and underlying Emscripten module.
- `keyDown(spec)` and `keyUp(spec)`: send keyboard events. A spec has `key`, `code`, and `keyCode`, plus optional `shift`, `ctrl`, `alt`, and `meta` booleans. Hold modifiers with their own key events for shortcuts that require them.
- `pointer(type, x, y, button = 0)`: send `mousemove`, `mousedown`, or `mouseup`, using tracker coordinates (320 × 255). Button 0 is left and 2 is right.
- `writeFile(path, bytes)`, `readFile(path)`, and `listFiles(directory = '')`: work with relative paths inside `/schwember`. `readFile` returns a `Uint8Array`.
- `resumeAudio()`: ask the shim to resume audio. Browsers can require a real user gesture for audio.

`PT2Wasm.bind(canvas, module)` wraps an already initialized compatible module without starting a second tracker. `PT2Wasm.keyDown(canvas, spec)` and `keyUp` can also be used directly.

The standalone loader uses **temporary in-memory files**. It does not mount the Web Slop app's persistent storage or sync files to it. Save anything you need using your host app. It starts one tracker per page; this build does not offer a stop or restart API. The touch keyboard used by this project is in `pt2-touch-keyboard.js` and depends on this project's page layout; omit it or create your own controls.
