// For tests run in Chromium instead of Electron: app/index.html with a stand-in for the desktop bridge. Files live in a fake
// disk (window.__FS, a Set of paths; each reads as tests/e2e/fixtures/sample.pdf, or the pdf given), the 開啟 dialog returns window.__pick.
// 另存 (saveAs) keeps what it was given in window.__saved {name, data (a Uint8Array)}.
// Chromium: Playwright's own, else PW_CHROMIUM or /opt/pw-browsers/chromium; with none, null (the test says it is skipped).
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function openBrowser(files = [], {pdf = path.join(ROOT, 'tests/e2e/fixtures/sample.pdf')} = {}){   // pdf: the file every path reads as
  const PDF = [...fs.readFileSync(pdf)];
  const args = ['--allow-file-access-from-files'];
  let b = await chromium.launch({args}).catch(() => null);
  for (const exe of [process.env.PW_CHROMIUM, '/opt/pw-browsers/chromium'].filter(Boolean)) if (!b && fs.existsSync(exe)) b = await chromium.launch({args, executablePath:exe}).catch(() => null);
  if (!b) { console.log('(skipped: no Chromium for Playwright here; set PW_CHROMIUM to one)'); return null; }
  const pg = await b.newPage({viewport:{width:1300, height:900}});
  pg.on('pageerror', e => console.log('PAGEERR', e.message));
  await pg.exposeFunction('__pdfBytes', () => PDF);
  await pg.addInitScript(files => {
    window.__pick = []; window.__FS = new Set(files);
    const known = {
      ready: async () => [], info: async () => ({version:'0.0.0', user:'', usedBefore:true}), recovery: {list: async () => [], begin: async () => {}, drop: async () => {}, url: async () => null},
      fileUrl: async () => null, statFile: async () => null, fileExists: async p => window.__FS.has(p),
      readFile: async p => { if (!window.__FS.has(p)) throw new Error('no file'); return {name:p.split(/[\\/]/).pop(), path:p, data:new Uint8Array(await window.__pdfBytes())}; },
      openDialog: async () => window.__pick,
      saveAs: async (name, data) => { window.__saved = {name, data:new Uint8Array(data)}; return 'C:\\out\\' + String(name).split(/[\\/]/).pop(); },   // (a save: kept in __saved)
    };
    const deep = () => new Proxy(function(){ return Promise.resolve(undefined); }, {get:(t, k) => k === 'then' ? undefined : deep(), apply:() => Promise.resolve(undefined)});
    window.desktop = new Proxy(known, {get:(t, k) => k in t ? t[k] : k === 'then' || k === 'win' ? undefined : deep()});
  }, files);
  await pg.goto('file://' + path.join(ROOT, 'app/index.html'));
  await pg.waitForFunction(() => !!window.__pdfapp, null, {timeout:20000});
  await pg.waitForTimeout(800);
  await pg.evaluate(() => { localStorage.clear(); document.querySelector('#mask').classList.remove('show'); });
  return {browser:b, page:pg};
}
