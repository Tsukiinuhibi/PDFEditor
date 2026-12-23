// For the Chromium tests that make their own files: start() opens the program with a stand-in disk that holds what put(name, bytes)
// gives it, and the small helpers they share.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { openBrowser, ROOT } from './_browser.mjs';
export { ROOT };
const req = createRequire(path.join(ROOT, 'package.json')), fkm = req('@pdf-lib/fontkit');
export const lib = req('pdf-lib'), fontkit = fkm.default || fkm, TTF = () => fs.readFileSync(path.join(ROOT, 'app/fonts/NotoSansTC-Regular.ttf'));
let failed = 0;
export const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail) || '').slice(0, 500) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
export const done = async o => { console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await o.browser.close(); };
// a document of pages, each a list of lines [text, x, y (from the top), size]
export async function makePdf(pages, {size = [595, 842]} = {}){
  const d = await lib.PDFDocument.create(); d.registerFontkit(fontkit); const f = await d.embedFont(TTF(), {subset:true});
  for (const l of pages) { const p = d.addPage(size); for (const [t, x, y, s = 14] of l) p.drawText(t, {x, y:size[1] - y, size:s, font:f}); }
  return Buffer.from(await d.save());
}
export async function start(){
  const o = await openBrowser([]); if (!o) process.exit(0);
  const pg = o.page, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms); pg.setDefaultTimeout(9000);
  const disk = () => Ev(() => { window.__in = window.__in || {}; const u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)); window.desktop.pathForFile = () => ''; window.desktop.fileExists = async p => p in window.__in;
    window.desktop.readFile = async p => { if (!(p in window.__in)) throw new Error('no file'); return {name:p.split('\\').pop(), path:p, data:u8(window.__in[p])}; }; });
  await disk(); const P = n => 'C:\\docs\\' + n;
  const x = {...o, pg, Ev, W, disk,
    put:(n, b) => Ev(([p, b]) => { window.__in[p] = b; }, [P(n), Buffer.from(b).toString('base64')]),
    open:async (n, b) => { if (b) await x.put(n, b); await Ev(p => { window.__pick = [p]; window.__pdfapp.actions.open(); }, P(n)); await pg.waitForFunction(n => window.__pdfapp.S.name === n && window.__pdfapp.S.pages.length && !document.querySelector('#busy.show'), n, {timeout:20000}); await W(500); },
    drop:files => Ev(files => { const dt = new DataTransfer(); files.forEach(([n, b, t]) => dt.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, {type:t || ''}))); window.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer:dt})); }, files.map(([n, b, t]) => [n, Buffer.from(b).toString('base64'), t])),
    act:async (a, w = 500) => { await Ev(a => { window.__pdfapp.actions[a](); }, a); await W(w); },
    tool:async t => { await Ev(t => { window.__pdfapp.setTool(t); }, t); await W(200); },
    toasts:() => Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent)), clear:() => Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove())),
    modal:() => Ev(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal').innerText.replace(/\s+/g, ' ').trim() : ''),
    ok:async (w = 400) => { await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().click()); await W(w); }, esc:async () => { await pg.keyboard.press('Escape'); await W(200); },
    ver:() => Ev(() => window.__pdfapp.S.version), change:async f => { const v = await x.ver(); await f(); await pg.waitForFunction(v => window.__pdfapp.S.version !== v && !document.querySelector('#busy.show'), v, {timeout:30000}); await W(400); },
    undo:() => x.change(() => Ev(() => { window.__pdfapp.actions.undo(); })), S:k => Ev(k => window.__pdfapp.S[k], k), steps:() => Ev(() => window.__pdfapp.S.undo.length), n:() => Ev(() => window.__pdfapp.S.pages.length),
    bytes:(which = 'S') => Ev(w => { const b = w === 'S' ? window.__pdfapp.S.bytes : window.__saved.data; let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }, which).then(s => Buffer.from(s, 'base64')),
    text:i => Ev(async i => (await window.__pdfapp.S.pages[i].page.getTextContent()).items.map(t => t.str).join(''), i),
    // a point of page i (page units from its top left) on the screen, brought into view
    at:async (i, px, py) => { const p = await Ev(([i, px, py]) => { const a = window.__pdfapp, el = a.S.els[i], v = document.querySelector('#viewer'), r0 = el.getBoundingClientRect(), vr = v.getBoundingClientRect(), y0 = r0.top + py * a.S.scale; if (y0 < vr.top + 50 || y0 > vr.bottom - 50) v.scrollTop += y0 - vr.top - 220; const r = el.getBoundingClientRect(); return [r.left + px * a.S.scale, r.top + py * a.S.scale]; }, [i, px, py]); await W(80); return p; },
    thumbs:async (a, b) => { await pg.click(`#p-thumbs [data-i="${a}"]`); if (b != null) { await pg.keyboard.down('Shift'); await pg.click(`#p-thumbs [data-i="${b}"]`); await pg.keyboard.up('Shift'); } await W(200); }};
  return x;
}
