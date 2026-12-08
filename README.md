# pt2-clone-wasm

pt2-clone as WebAssembly, using the upstream sources as is, without modifications whatsoever.

Build:

```
git clone --recurse-submodules https://github.com/lapekale/pt2-clone-wasm.git
source ~/emsdk/emsdk_env.sh
make
```

Serve the build directory:

```
make serve
```

Open http://localhost:8000/
