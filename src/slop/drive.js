/* Google Drive integration for the Files window. Tokens stay in memory. */
(() => {
  'use strict';
  const CLIENT_KEY = 'pt2-google-drive-client-id';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FOLDER = 'application/vnd.google-apps.folder';
  const API = 'https://www.googleapis.com/drive/v3/files';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  let token = null;
  let tokenExpires = 0;
  let connecting = false;
  let driveRequestSerial = 0;
  const input = $('driveClientId');
  const connect = $('driveConnectBtn');
  try { input.value = localStorage.getItem(CLIENT_KEY) || ''; } catch (_) {}

  // Load ahead of the click so requestAccessToken remains inside a user gesture.
  const gis = document.createElement('script');
  gis.src = 'https://accounts.google.com/gsi/client';
  gis.async = true;
  document.head.appendChild(gis);

  function connected() { return !!token && Date.now() < tokenExpires; }
  function invalidate() {
    token = null;
    tokenExpires = 0;
    driveRequestSerial++;
    connect.textContent = 'Connect Drive';
    connect.setAttribute('aria-label', 'Connect Google Drive');
  }
  function failure(prefix, error) {
    console.warn(prefix, error);
    setStatus(prefix + ': ' + (error && error.message || String(error)), true);
  }
  async function api(url, options = {}) {
    if (!connected()) { invalidate(); throw new Error('Google Drive connection expired. Connect again.'); }
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', 'Bearer ' + token);
    const response = await fetch(url, { ...options, headers, cache: 'no-store' });
    if (response.status === 401) { invalidate(); throw new Error('Google Drive connection expired. Connect again.'); }
    if (!response.ok) {
      let message = 'HTTP ' + response.status;
      try { const data = await response.json(); message = data.error?.message || message; } catch (_) {}
      throw new Error(message);
    }
    return response;
  }
  function uploadRequest(url, options, transfer) {
    if (!connected()) { invalidate(); return Promise.reject(new Error('Google Drive connection expired. Connect again.')); }
    // Fetch does not expose upload progress. XHR reports bytes sent without
    // changing the existing authenticated multipart/resumable protocol.
    if (typeof XMLHttpRequest === 'undefined') return api(url, options);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(options.method, url, true);
      xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      for (const [key, value] of Object.entries(options.headers || {})) xhr.setRequestHeader(key, value);
      xhr.upload.onprogress = event => transfer.update(event.loaded, event.lengthComputable ? event.total : 0);
      xhr.upload.onload = () => transfer.update(0, 0, 'Waiting for Google Drive…');
      xhr.onerror = () => reject(new Error('Could not connect to Google Drive'));
      xhr.onabort = () => reject(new Error('Upload cancelled'));
      xhr.onload = () => {
        if (xhr.status === 401) { invalidate(); reject(new Error('Google Drive connection expired. Connect again.')); return; }
        if (xhr.status < 200 || xhr.status >= 300) {
          let message = 'HTTP ' + xhr.status;
          try { message = JSON.parse(xhr.responseText).error?.message || message; } catch (_) {}
          reject(new Error(message)); return;
        }
        resolve(xhr);
      };
      xhr.send(options.body);
    });
  }
  async function readDriveDownload(response, transfer, expectedSize) {
    const header = Number(response.headers.get('Content-Length'));
    const total = header > 0 ? header : Number(expectedSize) || 0;
    if (!response.body?.getReader) return new Uint8Array(await response.arrayBuffer());
    const reader = response.body.getReader();
    // Most Drive downloads provide their size. Fill one buffer as data
    // arrives instead of retaining all chunks and allocating a second copy.
    let result = total > 0 ? new Uint8Array(total) : null;
    const chunks = []; let length = 0;
    while (true) {
      const part = await reader.read(); if (part.done) break;
      if (result && length + part.value.length <= result.length) result.set(part.value, length);
      else {
        if (result) { chunks.push(result.subarray(0, length)); result = null; }
        chunks.push(part.value);
      }
      length += part.value.length; transfer.update(length, total);
    }
    if (result) return length === result.length ? result : result.slice(0, length);
    result = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
    return result;
  }
  function escapeQuery(value) { return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
  async function children(parent) {
    const list = [];
    let pageToken = '';
    do {
      const q = "'" + escapeQuery(parent) + "' in parents and trashed = false";
      const params = new URLSearchParams({ q, pageSize:'1000', fields:'nextPageToken,files(id,name,mimeType,modifiedTime,size,sha256Checksum)', spaces:'drive' });
      if (pageToken) params.set('pageToken', pageToken);
      const result = await (await api(API + '?' + params)).json();
      list.push(...(result.files || []));
      pageToken = result.nextPageToken || '';
    } while (pageToken);
    return list;
  }
  async function createFolder(name, parent) {
    const result = await api(API + '?fields=id,name,mimeType', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name, mimeType:FOLDER, parents:[parent]})
    });
    return result.json();
  }
  async function folderFor(path, create) {
    if (path !== CONFIG.MOUNT && !path.startsWith(CONFIG.MOUNT + '/')) throw new Error('Invalid local folder');
    const suffix = path.slice(CONFIG.MOUNT.length).split('/').filter(Boolean);
    let parent = 'root';
    for (const name of ['schwember', ...suffix]) {
      const matches = (await children(parent)).filter(f => f.name === name);
      if (matches.length > 1 || (matches.length && matches[0].mimeType !== FOLDER)) throw new Error('Duplicate or conflicting Drive name: ' + name);
      if (!matches.length) {
        if (!create) return null;
        parent = (await createFolder(name, parent)).id;
      } else parent = matches[0].id;
    }
    return parent;
  }
  async function sha256(bytes) {
    if (!globalThis.crypto || !crypto.subtle) return null;
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  }
  async function localEntry(key) {
    const value = await readStoredEntry(key);
    return value ? {key, value} : null;
  }
  async function statusFor(local, remote) {
    if (!remote) return {driveClass:'unknown', driveLabel:'Not in Drive'};
    if (!local) return {driveClass:'newer', driveLabel:'! Drive only'};
    if (local.largeArchive) {
      const a = local.largeArchive;
      if (a.driveId === remote.id && a.driveChecksum && a.driveChecksum === remote.sha256Checksum && a.driveModified === remote.modifiedTime) return {driveClass:'same', driveLabel:'● Up to date'};
      const remoteMs = new Date(remote.modifiedTime).getTime(), localMs = new Date(a.timestamp).getTime();
      if (remoteMs > localMs + 1000) return {driveClass:'newer', driveLabel:'! Drive is newer'};
      if (localMs > remoteMs + 1000) return {driveClass:'older', driveLabel:'● Drive is older'};
      return {driveClass:'unknown', driveLabel:'? Contents not verified'};
    }
    if (remote.sha256Checksum) {
      const entry = await localEntry(local.key);
      if (entry?.value?.contents) {
        const hash = await sha256(entry.value.contents);
        if (hash && hash === remote.sha256Checksum) return {driveClass:'same', driveLabel:'● Up to date'};
      }
    }
    const localMs = new Date(local.timestamp).getTime();
    const remoteMs = new Date(remote.modifiedTime).getTime();
    if (Number.isFinite(localMs) && Number.isFinite(remoteMs)) {
      if (remoteMs > localMs + 1000) return {driveClass:'newer', driveLabel:'! Drive is newer'};
      if (localMs > remoteMs + 1000) return {driveClass:'older', driveLabel:'● Drive is older'};
    }
    return {driveClass:'unknown', driveLabel:'? Contents not verified'};
  }
  async function mergeItems(local, path) {
    const serial = driveRequestSerial;
    const folder = await folderFor(path, false);
    const remote = folder ? await children(folder) : [];
    if (serial !== driveRequestSerial || path !== currentDir) throw new Error('Folder changed; refresh again');
    const map = new Map();
    for (const file of remote) {
      if (!file.name || file.name.includes('/') || file.name === '.' || file.name === '..') continue;
      const group = map.get(file.name) || [];
      group.push(file);
      map.set(file.name, group);
    }
    const merged = local.map(item => ({...item}));
    for (const item of merged) {
      const matches = map.get(item.name) || [];
      map.delete(item.name);
      if (matches.length > 1 || (matches.length && (matches[0].mimeType === FOLDER) !== item.isDir)) {
        item.driveConflict = true;
        item.driveClass = 'unknown'; item.driveLabel = '! Duplicate or mismatched Drive name';
      } else if (matches.length) item.drive = matches[0];
      if (!item.isDir && !item.driveConflict) Object.assign(item, await statusFor(item, item.drive));
    }
    for (const [name, matches] of map) {
      const file = matches[0];
      const isDir = file.mimeType === FOLDER;
      const item = {name, key:joinPath(path, name), isDir, driveOnly:true, drive:file, size:Number(file.size) || null, timestamp:null, driveConflict:matches.length > 1};
      if (item.driveConflict) { item.driveClass = 'unknown'; item.driveLabel = '! Duplicate Drive name'; }
      else if (!isDir) Object.assign(item, await statusFor(null, file));
      merged.push(item);
    }
    return merged.sort((a,b) => a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1);
  }
  async function createRemoteFolder(item) {
    const transfer = startTransfer('Creating ' + item.name + ' in Drive');
    try {
      if (!connected() || !item.isDir || item.driveOnly || item.driveConflict || parentPath(item.key) !== currentDir) throw new Error('Folder is no longer available. Refresh and try again.');
      if (!(await listCurrentDir()).some(local => local.key === item.key && local.isDir)) throw new Error('Local folder no longer exists');
      const parent = await folderFor(parentPath(item.key), true);
      const matches = (await children(parent)).filter(file => file.name === item.name);
      if (matches.length) throw new Error('That name already exists in Drive. Refresh and try again.');
      await createFolder(item.name, parent);
      await refresh();
      const message = 'Created folder ' + item.name + ' in Drive. Files were not uploaded.';
      transfer.finish(message); setStatus(message); showFileToast(message);
    } catch (error) { transfer.fail('Could not create Drive folder: ' + (error.message || error)); failure('Could not create Drive folder', error); }
  }
  async function upload(item) {
    if (item.driveClass === 'newer' && !confirm('The Drive copy is newer. Replace it with the local file?')) return;
    const transfer = startTransfer('Uploading ' + item.name + ' to Drive');
    try {
      setStatus('Uploading ' + item.name + ' to Drive…');
      if (window.parent !== window) {
        const tracker = window.parent.Module;
        if (!tracker?.flushFilesystem) throw new Error('Tracker storage is not ready');
        await tracker.flushFilesystem();
      }
      const entry = item.largeArchive ? {value:{contents:await largeArchives.blob(item.largeArchive), timestamp:item.largeArchive.timestamp}} : await localEntry(item.key);
      if (!entry?.value?.contents) throw new Error('Local file no longer exists');
      const folder = await folderFor(parentPath(item.key), true);
      const matches = (await children(folder)).filter(f => f.name === item.name);
      if (matches.length > 1 || (matches.length && matches[0].mimeType === FOLDER)) throw new Error('Duplicate or conflicting name in Drive');
      if (item.drive && (!matches.length || matches[0].id !== item.drive.id || matches[0].modifiedTime !== item.drive.modifiedTime)) throw new Error('Drive file changed since the list was loaded. Refresh and try again.');
      if (!item.drive && matches.length) throw new Error('A Drive file appeared since the list was loaded. Refresh and try again.');
      const date = new Date(entry.value.timestamp);
      const meta = {name:item.name, modifiedTime:isNaN(date) ? new Date().toISOString() : date.toISOString()};
      if (!matches.length) meta.parents = [folder];
      const uploadUrl = UPLOAD + (matches.length ? '/' + encodeURIComponent(matches[0].id) : '');
      const method = matches.length ? 'PATCH' : 'POST';
      if ((entry.value.contents.byteLength ?? entry.value.contents.size) > 5 * 1024 * 1024) {
        const session = await api(uploadUrl + '?uploadType=resumable', {
          method, headers:{'Content-Type':'application/json; charset=UTF-8', 'X-Upload-Content-Type':'application/octet-stream'},
          body:JSON.stringify(meta)
        });
        const location = session.headers.get('Location');
        const target = location && new URL(location);
        if (!target || target.protocol !== 'https:' || target.hostname !== 'www.googleapis.com') throw new Error('Invalid Drive upload session');
        await uploadRequest(target.href, {method:'PUT', headers:{'Content-Type':'application/octet-stream'}, body:new Blob([entry.value.contents])}, transfer);
      } else {
        const boundary = 'pt2_' + crypto.randomUUID().replace(/-/g, '');
        const body = new Blob([
          '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n', JSON.stringify(meta),
          '\r\n--' + boundary + '\r\nContent-Type: application/octet-stream\r\n\r\n', entry.value.contents,
          '\r\n--' + boundary + '--\r\n'
        ]);
        await uploadRequest(uploadUrl + '?uploadType=multipart&fields=id,name,modifiedTime,sha256Checksum', {method, headers:{'Content-Type':'multipart/related; boundary=' + boundary}, body}, transfer);
      }
      transfer.update(0, 0, 'Updating file list…');
      await refresh();
      transfer.finish('Uploaded ' + item.name + ' to Drive.');
      setStatus('Uploaded ' + item.name + ' to Drive.');
    } catch (error) { transfer.fail('Upload failed: ' + (error.message || error)); failure('Upload failed', error); }
  }
  async function download(item) {
    if (!item.drive) return;
    if (!item.driveOnly && !confirm('Replace the local file "' + item.name + '" with the Drive copy?')) return;
    const transfer = startTransfer('Downloading ' + item.name + ' from Drive');
    try {
      setStatus('Downloading ' + item.name + ' from Drive…');
      const folder = await folderFor(parentPath(item.key), false);
      const matches = folder ? (await children(folder)).filter(f => f.name === item.name) : [];
      if (matches.length !== 1 || matches[0].id !== item.drive.id || matches[0].modifiedTime !== item.drive.modifiedTime) throw new Error('Drive file changed since the list was loaded. Refresh and try again.');
      // Large ZIPs stay outside IDBFS and are streamed into small persistent
      // chunks. This avoids copying the whole archive into tracker memory.
      const zipSize = Number(item.drive.size);
      const useLargeArchive = /\.zip$/i.test(item.name) && (!zipSize || zipSize > 32 * 1024 * 1024);
      if (useLargeArchive && !item.driveOnly && !item.largeArchive) throw new Error('This ZIP already exists in tracker storage. Move or rename the local copy before downloading.');
      const response = await api(API + '/' + encodeURIComponent(item.drive.id) + '?alt=media');
      if (useLargeArchive) {
        if (!response.body?.getReader) throw new Error('This browser cannot stream this large archive');
        const expected = Number(item.drive.size) || Number(response.headers.get('Content-Length')) || 0;
        await largeArchives.saveStream(item.key, response.body, expected, item.drive.modifiedTime || new Date().toISOString(), item.drive,
          (loaded,total,phase) => transfer.update(loaded,total,phase));
        await refresh(); transfer.finish('Downloaded ' + item.name + ' from Drive.');
        setStatus('Downloaded ' + item.name + ' from Drive.'); return;
      }
      const bytes = await readDriveDownload(response, transfer, item.drive.size);
      transfer.update(0, 0, 'Saving ' + item.name + '…');
      const timestamp = item.drive.modifiedTime || new Date().toISOString();
      if (window.parent !== window) {
        const tracker = window.parent.Module;
        if (!tracker?.writeStoredFile) throw new Error('Tracker storage is not ready');
        await tracker.writeStoredFile(item.key, bytes, timestamp);
      } else {
        await ensureDirEntry(parentPath(item.key));
        await putEntry(item.key, {timestamp:new Date(timestamp), mode:MODE_FILE, contents:bytes});
      }
      let saved = await localEntry(item.key);
      if (!saved?.value?.contents || saved.value.contents.byteLength !== bytes.byteLength) throw new Error('The saved file could not be verified');
      if (!saved.value.contents.every((byte, i) => byte === bytes[i])) throw new Error('The saved file does not match the downloaded file');
      saved = null; // Release the read-back copy before rebuilding the list.
      await refresh();
      transfer.finish('Downloaded ' + item.name + ' from Drive.');
      setStatus('Downloaded ' + item.name + ' from Drive.');
    } catch (error) { transfer.fail('Download failed: ' + (error.message || error)); failure('Download failed', error); }
  }
  async function trash(item) {
    if (!item.drive || item.driveConflict) throw new Error('Drive copy is unavailable or ambiguous. Refresh the list.');
    const folder = await folderFor(parentPath(item.key), false);
    const matches = folder ? (await children(folder)).filter(file => file.name === item.name) : [];
    if (matches.length !== 1 || matches[0].id !== item.drive.id || matches[0].modifiedTime !== item.drive.modifiedTime)
      throw new Error('Drive copy changed since the list was loaded. Refresh and try again.');
    await api(API + '/' + encodeURIComponent(item.drive.id), {
      method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({trashed:true})
    });
  }
  $('driveSaveClient').onclick = () => {
    const clientId = input.value.trim();
    if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) return setStatus('Enter a valid Google OAuth client ID.', true);
    try { localStorage.setItem(CLIENT_KEY, clientId); } catch (_) { return setStatus('Could not save the client ID in this browser.', true); }
    invalidate();
    setStatus('Client ID saved. Choose Connect Drive.');
    refresh();
  };
  connect.onclick = () => {
    if (connected()) { invalidate(); refresh(); setStatus('Disconnected from Google Drive.'); return; }
    if (connecting) return;
    let clientId = '';
    try { clientId = localStorage.getItem(CLIENT_KEY) || ''; } catch (_) {}
    if (!clientId) { $('driveHelp').open = true; input.focus(); setStatus('Set up a Google OAuth client ID first.', true); return; }
    if (!window.google?.accounts?.oauth2) return setStatus('Google sign-in could not load. Check your connection and try again.', true);
    connecting = true;
    const client = google.accounts.oauth2.initTokenClient({
      client_id:clientId, scope:SCOPE,
      callback: async response => {
        connecting = false;
        if (response.error || !response.access_token) return failure('Google Drive sign-in failed', new Error(response.error_description || response.error || 'No access token'));
        token = response.access_token;
        tokenExpires = Date.now() + Math.max(0, Number(response.expires_in || 3600) - 30) * 1000;
        connect.textContent = 'Disconnect Drive';
        connect.setAttribute('aria-label', 'Disconnect Google Drive');
        await refresh();
        setStatus('Connected to Google Drive.');
      },
      error_callback: error => { connecting = false; failure('Google Drive sign-in failed', new Error(error.message || error.type || 'Sign-in was cancelled')); }
    });
    client.requestAccessToken();
  };
  window.driveSync = {connected, mergeItems, createRemoteFolder, upload, download, trash};
})();
