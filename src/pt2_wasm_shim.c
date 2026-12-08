/*
** pt2-clone WebAssembly shim (wasm/pt2_wasm_shim.c)
**
** Everything web-specific about the pt2-clone WASM build lives in this one
** file, plus the top-level Makefile and the HTML shells.
**
** NO upstream file is modified: this shim is linked together with the
** pristine src/ sources, and adapts them to the browser purely by
** linker interposition — the Makefile passes -Wl,--wrap=<func> for each
** function below, so every call the original code makes to <func> lands
** here instead, and the original is still reachable as __real_<func>.
** The shim only *reads* upstream headers (pt2_hpc.h); it never edits them.
** Pulling a new upstream master therefore only needs a rebuild, and the
** only merge risk is if upstream renames one of the wrapped functions
** (the link would fail loudly, pointing at the missing symbol).
**
** What is intercepted, and why:
**
**   (constructor) .......... registers the persistent audio-resume
**                          listeners before main() runs. The IDBFS
**                          mount, first-run seeding and chdir live in
**                          the shell's preRun instead (see shell.html):
**                          --wrap=main does not work in emcc 7.0.3 (the
**                          wrapper is dead-code eliminated and never
**                          linked), and an EM_ASYNC_JS mount from a
**                          constructor suspends and never resumes.
**   hpc_Wait ............. the native main loop is a blocking while loop;
**                          on the web it must yield to the browser once per
**                          frame or the page freezes. This replicates the
**                          timing math of pt2_hpc.c:hpc_Wait exactly, but
**                          sleeps with emscripten_sleep (Asyncify) instead
**                          of spinning. The askBox() modal loop yields
**                          through the same wait (it calls flipFrame() per
**                          iteration), so it needs no separate handling.
**   SDL_GetGlobalMouseState
**                          Emscripten has no desktop mouse position: the
**                          global call falls back to window-relative coords
**                          while SDL_GetWindowPosition() returns a fictional
**                          "centered" desktop position, so the original
**                          subtraction pushes coords far negative and kills
**                          all mouse input. Answer with the window-relative
**                          position directly.
**   SDL_GetWindowPosition  the only caller in the whole codebase is
**                          readMouseXY in pt2_mouse.c, which subtracts
**                          the window position from the (already
**                          window-relative, see above) global mouse
**                          coords. Emscripten returns a fictional
**                          "centered" desktop position, so the
**                          subtraction pushes coords far negative and
**                          no button rect ever matches. Report (0,0)
**                          so the subtraction is a no-op.
**   SDL_CreateThread ..... the web build has no threads. The file lister
**                          is one-shot, so run it synchronously (identical
**                          behaviour). The MOD2WAV renderer runs its whole
**                          loop synchronously too, so the UI freezes while
**                          a render runs (see README). The scope thread is
**                          an infinite loop, so never run it — the shell
**                          drives updateScopes() once per frame instead.
**                          Anything else passes through to the real call.
**   SDL_DetachThread ..... no-op for the fake handles above, pass through
**                          for real ones (detaching a fake handle would
**                          crash inside SDL).
**   changePathToDesktop .. the original does chdir(getenv("HOME")) then
**                          chdir("Desktop"); on the web HOME is "/", so it
**                          would move the working directory off /schwember
**                          (there is no /Desktop to fail back to).
**   SDL_ShowSimpleMessageBox
**                          Emscripten's SDL video driver has no message-box
**                          implementation, so errors would be invisible;
**                          log them to the browser console first.
**
**   Audio resume (not a wrap — an addition, exported for shells to call):
**                          Emscripten's autoResumeAudioContext registers
**                          one-shot listeners that are consumed by the first
**                          user gesture, so after iOS suspends the
**                          AudioContext on tab blur nothing ever resumes it
**                          and sound is lost until reload. pt2_resume_audio()
**                          resumes Module['SDL2'].audioContext whenever its
**                          state is not `running` (covers `suspended` and
**                          iOS `interrupted`), and persistent (not once)
**                          listeners registered at startup call it on
**                          visibilitychange (when visible), window focus,
**                          pageshow, pointerdown, keydown and touchstart.
**
** Deliberately NOT intercepted:
**
**   - The two `while (audio.callbackOngoing) SDL_Delay(5);` spins in
**     pt2_mod2wav.c / pt2_pat2smp.c: the SDL audio callback runs on the
**     main thread between wasm executions, so the flag is always false
**     while wasm code runs and the spin exits immediately.
**   - Saves: there is no pt2SyncFilesystem() upstream (it was invented by
**     the earlier WASM attempt). Saves just write into MEMFS; the shells
**     flush MEMFS to IndexedDB every 10 s and on page hide, which is what
**     persists them (see shell.html).
**   - sigaction: the crash-handler setup in pt2_main.c is left exactly as
**     upstream — Emscripten's libc provides sigaction and the build links.
*/

#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <stdbool.h>

#include <SDL.h>
#include <SDL_thread.h>
#include <emscripten.h>

#include "pt2_hpc.h"

/* Fractional-time constants from pt2_hpc.c (static there, so redefined
** here to keep the hpc_Wait math bit-identical). */
#define DURATION_FRAC_BITS 56
#define DURATION_FRAC_SCALE (1ULL << DURATION_FRAC_BITS)
#define DURATION_FRAC_MASK (DURATION_FRAC_SCALE - 1)

/* ------------------------------------------------------------------ */
/* Audio resume: keep sound alive across tab blur (iOS)               */
/* ------------------------------------------------------------------ */

/* Resume the Web Audio context whenever it is not running. Emscripten's
** autoResumeAudioContext only registers one-shot listeners for the first
** user gesture, so once iOS suspends the context on tab blur nothing ever
** resumes it and sound is lost until reload. This covers `suspended` and
** the iOS-only `interrupted` state. Exported (see EXPORTED_FUNCTIONS in
** the Makefile) so shells can also call it directly, e.g. from a tap.
**
** NOTE: in emcc 7 the SDL2 port's state lives on Module['SDL2'], not on
** a bare `SDL` global (the generated JS wraps the library in a closure;
** bare `SDL` is undefined even inside EM_ASM). Verified in the built
** www/pt2-clone.js: `Module['SDL2']` has keys ["audio","audioContext"].
**
** Plain C function with EM_ASM (not EM_JS): an EM_JS function that is
** never called from C has no wasm definition for the linker to export,
** so the --export would fail. */
void pt2_resume_audio(void)
{
	EM_ASM({
		var sdl2 = (typeof Module !== 'undefined') ? Module['SDL2'] : null;
		var ctx = (sdl2 && sdl2.audioContext) ? sdl2.audioContext : null;
		if (ctx && ctx.state !== 'running') {
			try {
				var p = ctx.resume();
				if (p && p.catch) p.catch(function (e) {});
			} catch (e) {}
		}
	});
}

/* Persistent (not once) listeners that call pt2_resume_audio() whenever
** the page may have been backgrounded or the user interacts again. The
** lookup happens at event time, when Module is fully set up. */
EM_JS(void, wasm_register_audio_resume, (void), {
	function resume() {
		if (typeof Module !== 'undefined' && Module._pt2_resume_audio) Module._pt2_resume_audio();
	}
	document.addEventListener('visibilitychange', function () {
		if (!document.hidden) resume();
	});
	window.addEventListener('focus', resume);
	window.addEventListener('pageshow', resume);
	window.addEventListener('pointerdown', resume);
	window.addEventListener('keydown', resume);
	window.addEventListener('touchstart', resume);
});

/* ------------------------------------------------------------------ */
/* Startup: audio-resume listeners (runs before the real main)        */
/* ------------------------------------------------------------------ */

/* The IDBFS mount, first-run seeding and chdir live in the shell's
** preRun (see shell.html), NOT here: --wrap=main does not work in
** emcc 7.0.3 (the wrapper is dead-code eliminated and never linked),
** and an EM_ASYNC_JS mount from a C constructor suspends and never
** resumes — tested 2026-12-07: the constructor logged "ctor start",
** main's first hpc_Wait ran 385 ms later, and "ctor done" never
** printed; /schwember stayed empty and cwd stayed "/". preRun with a
** run dependency is the supported pattern: run() awaits the
** dependency before initRuntime/main, so the populate sync, seeding
** and chdir all complete first. (The old comment claimed page JS
** cannot see the IDBFS object in emcc 7.x — false: verified live,
** typeof IDBFS === 'object' and typeof FS === 'object' from the page.)
**
** What stays here is only the audio-resume listener registration:
** it is synchronous (no Asyncify), so a constructor is safe for it.
** It runs from __wasm_call_ctors during initRuntime, after FS.init(),
** before main(). */
__attribute__((constructor)) static void wasm_shim_early_init(void)
{
	/* Register the audio-resume listeners first, so they are live from
	** the earliest moment the page can be backgrounded. */
	wasm_register_audio_resume();
}

/* ------------------------------------------------------------------ */
/* Frame pacing: yield the blocking main loop to the browser          */
/* ------------------------------------------------------------------ */

/* Bit-identical timing math to pt2_hpc.c:hpc_Wait, except the wait itself:
** the original spins in usleep() on the calling thread, which on the web
** would never give the browser a chance to run (the native main loop is a
** blocking while loop). emscripten_sleep() yields to the browser event
** loop instead (Asyncify), then resumes here with the counters advanced
** exactly as the original advances them. */
void __wrap_hpc_Wait(hpc_t *hpc)
{
	const uint64_t currTime64 = SDL_GetPerformanceCounter();
	if (currTime64 < hpc->endTimeInt)
	{
		uint64_t timeLeft64 = hpc->endTimeInt - currTime64;

		/* convert to int32_t for fast SSE2 SIMD usage lateron */
		if (timeLeft64 > INT32_MAX)
			timeLeft64 = INT32_MAX;

		const int32_t timeLeft32 = (int32_t)timeLeft64;

		int32_t microSecsLeft = (int32_t)((timeLeft32 * hpcFreq.dFreqMulMicro) + 0.5); /* rounded */
		if (microSecsLeft > 0)
			emscripten_sleep((uint32_t)((microSecsLeft + 999) / 1000)); /* round up to ms */
	}

	/* set next end time */

	hpc->endTimeInt += hpc->durationInt;

	/* handle fractional part */
	hpc->endTimeFrac += hpc->durationFrac;
	if (hpc->endTimeFrac >= DURATION_FRAC_SCALE)
	{
		hpc->endTimeFrac &= DURATION_FRAC_MASK;
		hpc->endTimeInt++;
	}

	/* The counter ("endTimeInt") can accumulate major errors after a couple of hours,
	** since each frame is not happening at perfect intervals.
	** To fix this, reset the counter's int & frac once every half an hour. We should only
	** get up to one frame of jitter while they are resetting, then it's back to normal.
	*/
	hpc->frameCounter++;
	if (hpc->frameCounter >= hpc->resetFrame)
	{
		hpc->frameCounter = 0;
		hpc_ResetCounters(hpc);
	}
}

/* ------------------------------------------------------------------ */
/* Mouse: window-relative coords (no desktop on the web)              */
/* ------------------------------------------------------------------ */

uint32_t __wrap_SDL_GetGlobalMouseState(int *x, int *y)
{
	/* Emscripten has no desktop mouse position: SDL_GetGlobalMouseState()
	** falls back to SDL_GetMouseState() (already window-relative), while
	** SDL_GetWindowPosition() returns a fictional "centered" desktop
	** position (display size minus window size, halved) — subtracting
	** it pushes the coords far negative and kills all mouse input.
	** The window-relative coords are already what we want, so skip
	** the desktop conversion entirely. */
	return SDL_GetMouseState(x, y);
}

/* Report the window at (0,0): the only caller of SDL_GetWindowPosition
** in the whole codebase is readMouseXY in pt2_mouse.c, which subtracts
** the window position from the (already window-relative, see above)
** global mouse coords to get window coords. Emscripten's
** SDL_GetWindowPosition returns a fictional "centered" desktop
** position, so the subtraction pushes the coords far negative and no
** button rect ever matches. Returning (0,0) makes the subtraction a
** no-op. The wrap only affects calls from wasm code (pt2's own call
** site); SDL's internal JS code is untouched by --wrap. */
extern void __real_SDL_GetWindowPosition(SDL_Window *window, int *x, int *y);

void __wrap_SDL_GetWindowPosition(SDL_Window *window, int *x, int *y)
{
	(void)window;
	if (x != NULL) *x = 0;
	if (y != NULL) *y = 0;
}

/* ------------------------------------------------------------------ */
/* Threads: run one-shot work synchronously, never start the scopes  */
/* ------------------------------------------------------------------ */

/* Fake handles for the intercepted threads. The original code only
** NULL-checks them and detaches them, so distinct non-NULL addresses
** are all it ever needs. */
static int wasm_fake_thread_file_lister;
static int wasm_fake_thread_mod2wav;
static int wasm_fake_thread_scopes;

static bool wasm_is_fake_thread(SDL_Thread *thread)
{
	return thread == (SDL_Thread *)&wasm_fake_thread_file_lister ||
	       thread == (SDL_Thread *)&wasm_fake_thread_mod2wav ||
	       thread == (SDL_Thread *)&wasm_fake_thread_scopes;
}

extern SDL_Thread *__real_SDL_CreateThread(SDL_ThreadFunction fn, const char *name, void *data);
extern void __real_SDL_DetachThread(SDL_Thread *thread);

SDL_Thread *__wrap_SDL_CreateThread(SDL_ThreadFunction fn, const char *name, void *data)
{
	if (name != NULL && strcmp(name, "file lister thread") == 0)
	{
		/* One-shot: fills the Disk Op list and returns. Run it right
		** here, synchronously — identical behaviour, no thread needed. */
		fn(data);
		return (SDL_Thread *)&wasm_fake_thread_file_lister;
	}

	if (name != NULL && strcmp(name, "MOD2WAV thread") == 0)
	{
		/* Renders the whole module, then returns. Run it synchronously
		** too: the UI (and audio) freezes while a render runs, and the
		** abort button cannot be used mid-render. See README. */
		fn(data);
		return (SDL_Thread *)&wasm_fake_thread_mod2wav;
	}

	if (name != NULL && strcmp(name, "scope thread") == 0)
	{
		/* Infinite loop — never run it. The shell drives updateScopes()
		** once per frame instead (see shell.html). */
		return (SDL_Thread *)&wasm_fake_thread_scopes;
	}

	return __real_SDL_CreateThread(fn, name, data);
}

void __wrap_SDL_DetachThread(SDL_Thread *thread)
{
	if (wasm_is_fake_thread(thread))
		return; /* nothing to detach */
	__real_SDL_DetachThread(thread);
}

/* ------------------------------------------------------------------ */
/* Desktop path + message box                                        */
/* ------------------------------------------------------------------ */

bool __wrap_changePathToDesktop(void)
{
	/* The original does chdir(getenv("HOME")) then chdir("Desktop");
	** on the web HOME is "/", so it would move the working directory
	** off /schwember (there is no /Desktop to fail back to). Stay put. */
	return false;
}

extern int __real_SDL_ShowSimpleMessageBox(uint32_t flags, const char *title, const char *message, SDL_Window *window);

int __wrap_SDL_ShowSimpleMessageBox(uint32_t flags, const char *title, const char *message, SDL_Window *window)
{
	/* Emscripten's SDL video driver has no message-box implementation, so
	** log to the browser console as well, or the error would be invisible. */
	EM_ASM({
		var t = $0 ? UTF8ToString($0) : "";
		var m = $1 ? UTF8ToString($1) : "";
		console.error('pt2-clone: ' + t + ': ' + m);
	}, title, message);
	return __real_SDL_ShowSimpleMessageBox(flags, title, message, window);
}
