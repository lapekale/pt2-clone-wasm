# pt2-clone — WebAssembly build

ProTracker 2.3D clone running in the browser, built from the upstream
sources in the `pt2-clone/` submodule with zero modifications. Web-specific code is split between `src/shim/` (the C and JavaScript
shims and defaults) and `src/slop/` (the tracker UI and file manager). The
build itself is the top-level `Makefile`.

## What is in this directory

- `../shim/pt2_wasm_shim.c` — adapts the original code to the browser purely by
  linker interposition (`-Wl,--wrap=<func>`): yielding the blocking main
  loop once per frame, window-relative mouse coords, synchronous
  file-lister and MOD2WAV threads, and the audio-resume helper. The
  IDBFS mount and first-run seeding live in the shell's preRun, not here.
- `shell.html` — the tracker page template (the only shell). The touch
  bars — piano keyboard, buttons, trackpad — are toggled by the footer
  checkbox "Show touch controls", remembered in localStorage; with the
  bars off the tracker fills the screen.
- `../shim/protracker-web.ini` — web defaults (`HWMOUSE=FALSE`, so the tracker
  draws its own pointer sprite, whose colour shows the mode).

## Build

```
source ~/emsdk/emsdk_env.sh
make
```

Output: `www/` (see the top-level README). Rebuild with `make`;
`make clean` removes the outputs. Verify the submodule is untouched
with `git -C pt2-clone status --short` (empty output).

## Open

```
make serve
```

Then http://localhost:8000/pt2-clone.html (tracker; the footer checkbox
shows the touch controls), http://localhost:8000/files.html (file manager).

## PWA

The tracker is installable (manifest.json + sw.js + the pt2-clone icon
from upstream's Freedesktop PNG) and works offline: the service worker
precaches the whole app shell, and songs and settings live in
IndexedDB. No install button is wired in the UI — the browser (or iOS
Add to Home Screen) offers installation from the manifest. Bump
PWA_CACHE_NAME in sw.js when a cached file changes so the installed
app picks it up.

## Notes

- Audio resume: Emscripten's one-shot listeners are consumed at
  startup, so after iOS suspends the AudioContext on tab blur nothing
  resumes it. The shim exports `pt2_resume_audio()` and registers
  persistent listeners for visibilitychange, focus, pageshow,
  pointerdown, keydown and touchstart.
- MOD2WAV renders synchronously, so the UI freezes briefly while a
  module renders. Saves reach IndexedDB via the shell flush, within
  ~10 s. Real VU meters do not animate (the scope thread does not run);
  the shell drives the scopes instead. Sampling is untested.
