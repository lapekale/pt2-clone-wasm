# PT2 WebAssembly shim

Run `make`, then serve `pt2-api.js`, `pt2-clone.js`, `pt2-clone.wasm`, and `pt2-clone.data` from `www/` over HTTP or HTTPS.

```html
<canvas id="tracker" width="320" height="255" tabindex="0"></canvas>
<script src="pt2-api.js"></script>
<script>
  PT2Wasm.create({
    canvas: document.querySelector('#tracker'),
    baseUrl: './'
  }).then(tracker => {
    // tracker.writeFile('song.mod', bytes); // then load it in DISK OP.
  }).catch(console.error);
</script>
```

The shim adds no on-screen keyboard. Its standalone filesystem is temporary; the host app must persist files it wants to keep. See the [embedding guide](../../docs/embedding.md) for input, file, and audio methods.

## Parts

- **User**: the person using the app, for example by tapping the screen or using a keyboard.
- **Host app**: the web page that loads the shim and provides the canvas. It can provide its own controls and file storage.
- **Shim**: the C and JavaScript bridge that runs the tracker in the browser and exposes the methods below.
- **Tracker**: the original PT2 clone, compiled to WebAssembly. It draws the tracker interface and plays audio.

## Interface and direction

| Interface | Direction | Data or event | Purpose |
| --- | --- | --- | --- |
| `PT2Wasm.create(options)` | Host app → shim | Canvas, asset location, optional callbacks | Starts the tracker; returns a promise for the interface. |
| Canvas drawing | Tracker → user | Pixels drawn on the host app's canvas | Displays the tracker interface. |
| Audio | Tracker → user | Browser audio output | Plays the tracker’s sound. Browser audio rules may require a user gesture. |
| Keyboard and mouse | User → tracker | Browser input events | Controls the tracker using physical input devices. |
| `keyDown(spec)`, `keyUp(spec)` | Host app → tracker | Key, code, keyCode and optional modifiers | Sends keyboard input from custom controls. |
| `pointer(type, x, y, button)` | Host app → tracker | Mouse event and 320 × 255 tracker coordinates | Sends pointer input from custom controls. |
| `writeFile(path, bytes)` | Host app → tracker | Relative filename and `Uint8Array` | Adds a file to `/schwember`; load it in DISK OP. |
| `readFile(path)` | Tracker → host app | File contents as a `Uint8Array` | Reads a file from `/schwember`. |
| `listFiles(directory)` | Tracker → host app | Array of filenames | Lists files in `/schwember`. |
| `resumeAudio()` | Host app → tracker | Resume request | Requests audio recovery after an interruption. |
| `onStatus(text)` | Shim → host app | Status text | Reports loading and startup status. |
| `print(text)`, `printErr(text)` | Shim → host app | Console text | Optional output and error callbacks. |
| `create()` promise | Shim → host app | Tracker interface or initialization error | Signals whether startup succeeded. |
| `canvas`, `module` | Shim → host app | Canvas and Emscripten module | Gives access to the underlying objects. |
| `PT2Wasm.bind(canvas, module)` | Host app → shim | An initialized canvas and module | Wraps an existing tracker without starting another. |

The shim does not currently emit structured events for actions such as loading a song, stopping playback, or changing a pattern.
