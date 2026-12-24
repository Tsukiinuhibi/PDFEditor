'use strict';
// Narrow bridge between the page and the main process. The page never gets Node access.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
// a handler's own words when it fails, without Electron's 「Error invoking remote method …」 before them
const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a).catch(e => { throw new Error(String(e && e.message || e).replace(/^Error invoking remote method '[^']*': (?:[A-Za-z]*Error: )?/, '')); });

contextBridge.exposeInMainWorld('desktop', {
  ready: () => invoke('renderer-ready'),
  win: {   // 多視窗
    open: opts => invoke('win:open', opts),
    take: () => invoke('win:take'),
    info: () => invoke('win:info'),
    adopted: ok => ipcRenderer.send('win:adopted', !!ok),
    setDirty: v => ipcRenderer.send('win:dirty', !!v),
    othersDirty: () => invoke('win:others-dirty'),
    onCloseAsk: cb => ipcRenderer.on('win:close-ask', () => cb()),   // the window is being closed with changes not saved: the page asks
    closeSeen: ok => ipcRenderer.send('win:close-seen', ok !== false),
    closeGo: () => ipcRenderer.send('win:close-go'),
  },
  info: () => invoke('app:info'),
  openDialog: () => invoke('file:open-dialog'),
  readFile: (p, opts) => invoke('file:read', p, opts),
  fileUrl: (p, opts) => invoke('file:url', p, opts),
  fileExists: p => invoke('file:exists', p),
  showInFolder: p => invoke('file:show', p),
  recovery: {
    begin: run => invoke('recovery:begin', run),
    url: (id, meta) => invoke('recovery:url', id, meta),
    drop: id => invoke('recovery:drop', id),
    list: () => invoke('recovery:list'),
  },
  pageCache: {
    get: (p, size, page) => invoke('pagecache:get', p, size, page),
    put: (p, size, page, data) => invoke('pagecache:put', p, size, page, data),
    clear: () => invoke('pagecache:clear'),
  },
  decryptPdf: (bytes, password) => invoke('pdf:decrypt', bytes, password),
  encryptPdf: (bytes, opts) => invoke('pdf:encrypt', bytes, opts),
  writeFile: (p, data) => invoke('file:write', p, data),
  saveAs: (name, data, opts) => invoke('file:save-as', name, data, opts),
  saveOver: (p, data, opts) => invoke('file:save-over', p, data, opts),   // 直接儲存 (the person chose it)
  statFile: p => invoke('file:stat', p),
  openOriginals: () => invoke('originals:open'),
  chooseSave: (name, opts) => invoke('file:choose-save', name, opts),
  openPath: p => invoke('app:open-path', p),
  pathForFile: f => { try { return webUtils.getPathForFile(f) || ''; } catch (_) { return ''; } },
  openExternal: url => invoke('app:open-external', url),
  setTheme: t => invoke('app:set-theme', t),
  capture: () => invoke('app:capture'),
  exportImages: {
    defaultDir: (pdfPath, last) => invoke('export:default-dir', pdfPath, last),
    chooseDir: (current, title) => invoke('export:choose-dir', current, title),
    plan: (root, sub, names, policy) => invoke('export:plan', root, sub, names, policy),
    write: (root, sub, name, data) => invoke('export:write', root, sub, name, data),
    openFolder: dir => invoke('export:open-folder', dir),
  },
  url: {
    fetch: (id, url, kind) => invoke('url:fetch', id, url, kind),   // kind: 'pdf' (default) or 'image'
    cancel: id => invoke('url:cancel', id),
    onProgress: cb => ipcRenderer.on('url:progress', (_e, id, got, total) => cb(id, got, total)),
  },
  clipboardText: () => invoke('app:clipboard-text'),
  editCmd: c => invoke('edit:cmd', c),
  claude: {
    state: () => invoke('claude:state'),
    setEnabled: on => invoke('claude:set-enabled', on),
    newKey: () => invoke('claude:new-key'),
    onCall: cb => ipcRenderer.on('claude:call', (_e, id, tool, args) => cb(id, tool, args)),
    reply: (id, r) => ipcRenderer.send('claude:result', id, r),
  },
  word: {
    detect: () => invoke('word:detect'),
    convert: (id, pdf, out) => invoke('word:convert', id, pdf, out),
    cancel: id => invoke('word:cancel', id),
    open: (id, p) => invoke('word:open', id, p),
    zone: p => invoke('word:zone', p),
  },
  print: {
    printers: () => invoke('print:printers'),
    run: opts => invoke('print:run', opts),
  },
  onOpenPath: cb => ipcRenderer.on('open-path', (_e, p) => cb(p)),
  onAppCommand: cb => ipcRenderer.on('app-command', (_e, c) => cb(c)),
  update: {
    state: () => invoke('update:state'),
    check: () => invoke('update:check'),
    install: () => invoke('update:install'),
    on: cb => ipcRenderer.on('update', (_e, s) => cb(s)),
  },
});
