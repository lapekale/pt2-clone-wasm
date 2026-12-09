# pt2-clone-wasm

pt2-clone as WebAssembly, using the upstream sources as is, without modifications whatsoever.

[Open PT2 in your browser](https://pt2-wasm.netlify.app/pt2-clone)

Based on [8bitbubsy's pt2-clone](https://github.com/8bitbubsy/pt2-clone). See also [ft2-clone-wasm](https://github.com/lapekale/ft2-clone-wasm), the browser version of 8bitbubsy's [ft2-clone](https://github.com/8bitbubsy/ft2-clone).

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
