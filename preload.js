'use strict';
// Narrow bridge between the page and the main process. The page never gets Node access.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  ready: () => ipcRenderer.invoke('renderer-ready'),
  win: {   // 多視窗
    open: opts => ipcRenderer.invoke('win:open', opts),
    take: () => ipcRenderer.invoke('win:take'),
    info: () => ipcRenderer.invoke('win:info'),
    adopted: ok => ipcRenderer.send('win:adopted', !!ok),
    setDirty: v => ipcRenderer.send('win:dirty', !!v),
    othersDirty: () => ipcRenderer.invoke('win:others-dirty'),
  },
  info: () => ipcRenderer.invoke('app:info'),
  openDialog: () => ipcRenderer.invoke('file:open-dialog'),
  readFile: (p, opts) => ipcRenderer.invoke('file:read', p, opts),
  fileUrl: (p, opts) => ipcRenderer.invoke('file:url', p, opts),
  fileExists: p => ipcRenderer.invoke('file:exists', p),
  showInFolder: p => ipcRenderer.invoke('file:show', p),
  recovery: {
    begin: run => ipcRenderer.invoke('recovery:begin', run),
    url: (id, meta) => ipcRenderer.invoke('recovery:url', id, meta),
    drop: id => ipcRenderer.invoke('recovery:drop', id),
    list: () => ipcRenderer.invoke('recovery:list'),
  },
  pageCache: {
    get: (p, size, page) => ipcRenderer.invoke('pagecache:get', p, size, page),
    put: (p, size, page, data) => ipcRenderer.invoke('pagecache:put', p, size, page, data),
    clear: () => ipcRenderer.invoke('pagecache:clear'),
  },
  decryptPdf: (bytes, password) => ipcRenderer.invoke('pdf:decrypt', bytes, password),
  encryptPdf: (bytes, opts) => ipcRenderer.invoke('pdf:encrypt', bytes, opts),
  writeFile: (p, data) => ipcRenderer.invoke('file:write', p, data),
  saveAs: (name, data, opts) => ipcRenderer.invoke('file:save-as', name, data, opts),
  saveOver: (p, data, opts) => ipcRenderer.invoke('file:save-over', p, data, opts),   // 直接儲存 (the person chose it)
  statFile: p => ipcRenderer.invoke('file:stat', p),
  openOriginals: () => ipcRenderer.invoke('originals:open'),
  chooseSave: (name, opts) => ipcRenderer.invoke('file:choose-save', name, opts),
  openPath: p => ipcRenderer.invoke('app:open-path', p),
  pathForFile: f => { try { return webUtils.getPathForFile(f) || ''; } catch (_) { return ''; } },
  openExternal: url => ipcRenderer.invoke('app:open-external', url),
  setTheme: t => ipcRenderer.invoke('app:set-theme', t),
  capture: () => ipcRenderer.invoke('app:capture'),
  exportImages: {
    defaultDir: (pdfPath, last) => ipcRenderer.invoke('export:default-dir', pdfPath, last),
    chooseDir: (current, title) => ipcRenderer.invoke('export:choose-dir', current, title),
    plan: (root, sub, names, policy) => ipcRenderer.invoke('export:plan', root, sub, names, policy),
    write: (root, sub, name, data) => ipcRenderer.invoke('export:write', root, sub, name, data),
    openFolder: dir => ipcRenderer.invoke('export:open-folder', dir),
  },
  url: {
    fetch: (id, url, kind) => ipcRenderer.invoke('url:fetch', id, url, kind),   // kind: 'pdf' (default) or 'image'
    cancel: id => ipcRenderer.invoke('url:cancel', id),
    onProgress: cb => ipcRenderer.on('url:progress', (_e, id, got, total) => cb(id, got, total)),
  },
  clipboardText: () => ipcRenderer.invoke('app:clipboard-text'),
  editCmd: c => ipcRenderer.invoke('edit:cmd', c),
  claude: {
    state: () => ipcRenderer.invoke('claude:state'),
    setEnabled: on => ipcRenderer.invoke('claude:set-enabled', on),
    newKey: () => ipcRenderer.invoke('claude:new-key'),
    onCall: cb => ipcRenderer.on('claude:call', (_e, id, tool, args) => cb(id, tool, args)),
    reply: (id, r) => ipcRenderer.send('claude:result', id, r),
  },
  word: {
    detect: () => ipcRenderer.invoke('word:detect'),
    convert: (id, pdf, out) => ipcRenderer.invoke('word:convert', id, pdf, out),
    cancel: id => ipcRenderer.invoke('word:cancel', id),
    open: (id, p) => ipcRenderer.invoke('word:open', id, p),
    zone: p => ipcRenderer.invoke('word:zone', p),
  },
  print: {
    printers: () => ipcRenderer.invoke('print:printers'),
    run: opts => ipcRenderer.invoke('print:run', opts),
  },
  onOpenPath: cb => ipcRenderer.on('open-path', (_e, p) => cb(p)),
  onAppCommand: cb => ipcRenderer.on('app-command', (_e, c) => cb(c)),
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    on: cb => ipcRenderer.on('update', (_e, s) => cb(s)),
  },
});
