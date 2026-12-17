# pt2-clone-wasm

Use ProTracker on your phone, with an on-screen keyboard and touch controls.

[Open PT2 in your browser](https://pt2-wasm.netlify.app/pt2-clone)

[![PT2 with on-screen controls](docs/screenshot.png)](https://pt2-wasm.netlify.app/pt2-clone)

The tracker is based on [8bitbubsy's original pt2-clone](https://github.com/8bitbubsy/pt2-clone). Thank you, 8bitbubsy! The original source is kept unchanged. A small shim connects it to the browser when building WebAssembly.

The web file manager lets you add and retrieve modules and samples from the tracker's browser storage.

See also my [ft2-clone-wasm](https://github.com/lapekale/ft2-clone-wasm), another tracker for the web with an on-screen keyboard.

## Build

```sh
git clone --recurse-submodules https://github.com/lapekale/pt2-clone-wasm.git
source ~/emsdk/emsdk_env.sh
make
make serve
```

Open http://localhost:8000/.

To use the tracker in another web app, see [Embedding the tracker](docs/embedding.md).

## License

The WebAssembly wrapper uses the [VibeCoded AI-Slop License](LICENSE). The original tracker submodule and other third-party components keep their own licenses.
