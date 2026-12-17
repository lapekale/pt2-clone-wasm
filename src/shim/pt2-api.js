/* Thin browser interface to the pt2-clone WebAssembly build.
   The tracker is a single Emscripten/SDL instance per page. */
(function (root) {
  'use strict';
  let creating = false;
  function dispatchKey(canvas, type, spec) {
    const init = {key:spec.key, code:spec.code, keyCode:spec.keyCode, which:spec.keyCode,
      bubbles:true, cancelable:true, ctrlKey:!!spec.ctrl, shiftKey:!!spec.shift,
      altKey:!!spec.alt, metaKey:!!spec.meta};
    const event = new KeyboardEvent(type, init);
    try { Object.defineProperty(event, 'keyCode', {value:spec.keyCode}); } catch (_) {}
    try { Object.defineProperty(event, 'which', {value:spec.keyCode}); } catch (_) {}
    canvas.dispatchEvent(event);
  }
  function keyDown(canvas, spec) {
    dispatchKey(canvas, 'keydown', spec);
    // SDL creates text input from keypress, which synthetic keydown omits.
    if (spec.key.length === 1 && !spec.ctrl && !spec.alt && !spec.meta) {
      const code = spec.key.charCodeAt(0);
      const event = new KeyboardEvent('keypress', {key:spec.key, code:spec.code, charCode:code,
        keyCode:code, which:code, bubbles:true, cancelable:true, shiftKey:!!spec.shift});
      for (const name of ['charCode','keyCode','which']) {
        try { Object.defineProperty(event, name, {value:code}); } catch (_) {}
      }
      canvas.dispatchEvent(event);
    }
  }
  function keyUp(canvas, spec) { dispatchKey(canvas, 'keyup', spec); }
  function pointer(canvas, type, x, y, button) {
    if (!['mousemove','mousedown','mouseup'].includes(type)) throw new Error('Invalid pointer event');
    const rect = canvas.getBoundingClientRect();
    const b = button || 0;
    const init = {clientX:rect.left + x / 320 * rect.width, clientY:rect.top + y / 255 * rect.height,
      button:b, buttons:type === 'mousedown' ? (b === 2 ? 2 : b === 1 ? 4 : 1) : 0, bubbles:true, cancelable:true};
    canvas.dispatchEvent(new MouseEvent(type, init));
  }
  function bind(canvas, module) {
    if (!canvas || !module) throw new Error('A canvas and Emscripten module are required');
    function pathFor(name) {
      if (typeof name !== 'string' || !name || name.startsWith('/') || name.split('/').some(p => !p || p === '.' || p === '..'))
        throw new Error('Use a relative file path inside /schwember');
      return '/schwember/' + name;
    }
    function filesystem() { if (!module.FS) throw new Error('Tracker filesystem is not ready'); return module.FS; }
    return {
      canvas, module,
      keyDown:spec => keyDown(canvas, spec), keyUp:spec => keyUp(canvas, spec),
      pointer:(type, x, y, button) => pointer(canvas, type, x, y, button),
      resumeAudio:() => { if (module._pt2_resume_audio) module._pt2_resume_audio(); },
      writeFile(name, bytes) {
        const fs=filesystem(), path=pathFor(name);
        fs.mkdirTree(path.slice(0,path.lastIndexOf('/')));
        fs.writeFile(path, bytes);
      },
      readFile:name => filesystem().readFile(pathFor(name)),
      listFiles:(dir = '') => filesystem().readdir(dir ? pathFor(dir) : '/schwember').filter(name => name !== '.' && name !== '..')
    };
  }
  function create(options) {
    options = options || {};
    if (!options.canvas) return Promise.reject(new Error('Provide a canvas'));
    if (creating || root.Module) return Promise.reject(new Error('Only one tracker instance is supported per page'));
    creating = true;
    const base = new URL(options.baseUrl || './', document.baseURI);
    if (!base.pathname.endsWith('/')) base.pathname += '/';
    return new Promise((resolve, reject) => {
      let settled = false;
      const module = root.Module = {
        canvas:options.canvas,
        locateFile:name => new URL(name, base).href,
        print:options.print || (text => console.log(text)),
        printErr:options.printErr || (text => console.error(text)),
        setStatus:options.onStatus || (() => {}),
        onAbort:reason => { if (!settled) { settled=true; reject(new Error(String(reason))); } },
        onRuntimeInitialized() {
          try {
            const fs=module.FS;
            try { fs.mkdir('/schwember'); } catch (_) {}
            try { fs.writeFile('/schwember/protracker.ini', fs.readFile('/defaults/protracker.ini')); } catch (_) {}
            fs.chdir('/schwember');
            if (!settled) { settled=true; resolve(bind(options.canvas, module)); }
          } catch (error) { if (!settled) { settled=true; reject(error); } }
        }
      };
      const script=document.createElement('script');
      script.src=new URL('pt2-clone.js',base).href;
      script.onerror=() => { if (!settled) { settled=true; reject(new Error('Could not load pt2-clone.js')); } };
      document.head.appendChild(script);
    });
  }
  root.PT2Wasm = {create, bind, keyDown, keyUp, dispatchKey, pointer};
})(globalThis);
