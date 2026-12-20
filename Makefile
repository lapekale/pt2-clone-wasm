# Emscripten/Web build for pt2-clone (ProTracker 2.3D clone)
#
# Requires the Emscripten SDK. Clone with the submodule, source the SDK,
# then run from the repo root:
#   git clone --recurse-submodules https://github.com/lapekale/pt2-clone-wasm.git
#   source ~/emsdk/emsdk_env.sh
#   make
# Serve the built www/ with:
#   make serve
#
# Output: www/ is the complete web root — everything needed for the web,
# nothing more, all in one flat directory: pt2-clone.html (+ pt2-clone.js,
# pt2-clone.wasm, pt2-clone.data, built from the single shell template
# src/slop/shell.html) and staged copies of the file manager, start page,
# PWA manifest, service worker and icons from src/ (files.html,
# index.html, manifest.json, sw.js, icon-192.png, icon-512.png,
# icon-maskable-512.png, apple-touch-icon.png). The shell has one footer
# checkbox to show the touch controls (remembered in localStorage);
# there is no second shell. The app is installable as a PWA and works
# offline: the service worker precaches the whole app shell, and songs
# and settings live in IndexedDB.
# All of it is gitignored (www/.gitignore) — rebuild it with the command
# above; `make clean` removes it again. www/ (repo root, same convention
# as new-tracker's www/) is the directory uploaded to the server: sync
# the entire www/ as-is.
# Serve www/ itself with `make serve`, then open
# http://localhost:8000/ (start page),
# http://localhost:8000/pt2-clone.html (tracker),
# http://localhost:8000/files.html (file manager).
#
# WASM-ONLY: this build modifies NO upstream file. All web adaptation lives
# in src/shim/pt2_wasm_shim.c, linked together with the pt2-clone/src/
# submodule sources (the upstream repo, pinned at master). The shim adapts
# the original code purely by linker interposition
# (-Wl,--wrap=<func> below): every call the original code makes to a wrapped
# function lands in the shim instead. See the shim's header comment for the
# full list and rationale.
#
# How the pristine code runs on the web, without any source change:
#  - The native main loop is a blocking while loop; it runs under Asyncify,
#    and the shim's hpc_Wait wrapper yields to the browser (emscripten_sleep)
#    once per frame, which is what paces the loop. The askBox() modal loop
#    yields through the same wait (it calls flipFrame() per iteration).
#  - No SDL threads: the file lister is one-shot, so the shim runs it
#    synchronously; the MOD2WAV renderer runs its whole loop synchronously
#    too (the UI freezes while a render runs); the scope thread never
#    starts — the shell drives updateScopes() once per frame instead.
#  - Mouse coords use SDL_GetMouseState() directly (shim): on the web
#    SDL_GetGlobalMouseState() falls back to window-relative coords while
#    SDL_GetWindowPosition() returns a fictional "centered" desktop
#    position, so the native desktop->window conversion would push the
#    coords far negative and kill all mouse input.
#  - Working directory is the IDBFS mount /schwember; protracker.ini is seeded
#    there from /defaults on first run (shell preRun + onRuntimeInitialized;
#    see shell.html). Saves just write into MEMFS; the shells flush MEMFS
#    to IndexedDB every 10 s and on page hide, which is what persists them.
#  - The IDBFS mount lives in the shell's preRun (FS and IDBFS are visible
#    from page JS in emcc 7.x — verified live), with a run dependency so
#    the populate sync completes before main() runs. --wrap=main does not
#    work in emcc 7.0.3 and an EM_ASYNC_JS mount from a C constructor
#    suspends and never resumes (tested 2026-12-07); the shim keeps only
#    the synchronous audio-listener registration in a constructor.
# NOTE: _main must stay in EXPORTED_FUNCTIONS — setting the list without it
# makes Emscripten assume the program has no main and strip the whole
# program out. _main is the real main from pt2_main.c; the shim no longer
# wraps it (--wrap=main does not work in emcc 7.0.3: the wrapper is
# dead-code eliminated and never linked). Pre-main setup lives in a
# constructor in the shim instead (see pt2_wasm_shim.c).
#  - Web defaults are a separate ini (same as release/protracker.ini except
#    HWMOUSE=FALSE): on the web the OS cursor cannot move under touch, so
#    the tracker must draw its own software pointer sprite — the one whose
#    colour shows the mode. The shell's trackpad drives that
#    sprite through the tracker's own mouse position. Native default stays
#    HWMOUSE=TRUE.

EMCC ?= emcc

# Emscripten SDK root (set by emsdk_env.sh); fall back to ~/emsdk.
EMSDK ?= $(HOME)/emsdk

SRC_DIR := pt2-clone/src
WEB_DIR := src/slop
SHIM_DIR := src/shim
OUT_DIR := www
TARGET  := $(OUT_DIR)/pt2-clone

SOURCES := $(wildcard $(SRC_DIR)/*.c) \
           $(wildcard $(SRC_DIR)/gfx/*.c) \
           $(wildcard $(SRC_DIR)/modloaders/*.c) \
           $(wildcard $(SRC_DIR)/smploaders/*.c) \
           $(SHIM_DIR)/pt2_wasm_shim.c

EMCCFLAGS := -O3 -ffast-math -DNDEBUG -Ipt2-clone/src \
             -sUSE_SDL=2 \
             -sASYNCIFY -sASYNCIFY_STACK_SIZE=262144 \
             -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=67108864 \
             -sEXPORTED_FUNCTIONS=_main,_updateScopes,_pt2_resume_audio \
             -sEXPORTED_RUNTIME_METHODS=FS \
             --js-library $(EMSDK)/upstream/emscripten/src/lib/libidbfs.js \
             -sDEFAULT_LIBRARY_FUNCS_TO_INCLUDE='$$IDBFS' \
             --shell-file $(OUT_DIR)/.build-shell.html \
             --preload-file $(SHIM_DIR)/protracker-web.ini@/defaults/protracker.ini \
             -Wl,--wrap=hpc_Wait \
             -Wl,--wrap=keyDownHandler -Wl,--wrap=keyUpHandler -Wl,--wrap=handleKeyRepeat \
             -Wl,--wrap=SDL_GetGlobalMouseState \
             -Wl,--wrap=SDL_GetWindowPosition \
             -Wl,--wrap=SDL_CreateThread \
             -Wl,--wrap=SDL_DetachThread \
             -Wl,--wrap=changePathToDesktop \
             -Wl,--wrap=SDL_ShowSimpleMessageBox

.PHONY: all clean serve

PORT ?= 8000

all: $(TARGET).html

$(TARGET).html: $(SOURCES) $(WEB_DIR)/shell.html $(WEB_DIR)/build_version.py Makefile $(SHIM_DIR)/protracker-web.ini $(WEB_DIR)/index.html $(WEB_DIR)/files.html $(WEB_DIR)/scales.js $(WEB_DIR)/drive.js $(WEB_DIR)/large-archives.js $(WEB_DIR)/loop-fit.js $(SHIM_DIR)/pt2-api.js $(WEB_DIR)/pt2-touch-keyboard.js $(WEB_DIR)/manifest.json $(WEB_DIR)/sw.js $(WEB_DIR)/icon-192.png $(WEB_DIR)/icon-512.png $(WEB_DIR)/icon-maskable-512.png $(WEB_DIR)/apple-touch-icon.png
	@mkdir -p $(OUT_DIR)
	python3 $(WEB_DIR)/build_version.py $(WEB_DIR)/shell.html $(OUT_DIR)/.build-shell.html pt2-clone
	$(EMCC) $(SOURCES) $(EMCCFLAGS) -o $(TARGET).html
	@mv $(OUT_DIR)/.build-version.json $(OUT_DIR)/build-version.json
	@sed -e 's|\.\./www/||g' $(WEB_DIR)/index.html > $(OUT_DIR)/index.html
	@cp $(WEB_DIR)/files.html $(WEB_DIR)/scales.js $(WEB_DIR)/drive.js $(WEB_DIR)/large-archives.js $(WEB_DIR)/loop-fit.js $(SHIM_DIR)/pt2-api.js $(WEB_DIR)/pt2-touch-keyboard.js $(WEB_DIR)/manifest.json $(WEB_DIR)/sw.js $(WEB_DIR)/icon-192.png $(WEB_DIR)/icon-512.png $(WEB_DIR)/icon-maskable-512.png $(WEB_DIR)/apple-touch-icon.png $(OUT_DIR)/
	@rm -f $(OUT_DIR)/pitch.js
	@ls -l $(TARGET).html $(TARGET).js $(TARGET).wasm $(TARGET).data $(OUT_DIR)/index.html $(OUT_DIR)/files.html $(OUT_DIR)/manifest.json $(OUT_DIR)/sw.js

clean:
	rm -f $(OUT_DIR)/drive.js
	rm -f $(OUT_DIR)/.build-shell.html $(OUT_DIR)/.build-version.json $(OUT_DIR)/build-version.json
	rm -f $(TARGET).html $(TARGET).js $(TARGET).wasm $(TARGET).data
	rm -f $(OUT_DIR)/index.html $(OUT_DIR)/files.html $(OUT_DIR)/manifest.json $(OUT_DIR)/sw.js $(OUT_DIR)/icon-192.png $(OUT_DIR)/icon-512.png $(OUT_DIR)/icon-maskable-512.png $(OUT_DIR)/apple-touch-icon.png
	rm -rf $(OUT_DIR)/augmented # legacy staged dir from before the flat www/
	rm -f $(OUT_DIR)/shell-augmented.html # legacy second shell, removed

# Serve the built www/ (builds first if needed). Open
# http://localhost:8000/ (start page),
# http://localhost:8000/pt2-clone.html (tracker) or
# http://localhost:8000/files.html (file manager).
serve: $(TARGET).html
	python3 -m http.server --directory $(OUT_DIR) $(PORT)
