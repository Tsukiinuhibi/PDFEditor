// A text box opened again for editing (double-click): its old look is hidden while it is edited by what lies under it on
// the page (drawn without it), not by a white patch — a box with no fill on a picture or colour kept showing them (it used to
// go all white, and white text vanished).
import { openBrowser } from './_browser.mjs';
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const o = await openBrowser(['C:\\docs\\a.pdf']); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); }); await W(2500);
await pg.click('[data-view="single"]').catch(() => {}); await W(400);
// a dark blue block on the page (page content), at visual y 150–350, x 40–440
const g = await Ev(async () => { const p = window.__pdfapp.S.pages[0]; await window.__pdfapp.appendContent(0, `q 0 0.25 0.7 rg 40 ${p.h - 350} 400 200 re f Q`); return {w:p.w, h:p.h}; }); await W(2000);
const at = async (x, y) => { const b = await pg.locator('.page').first().boundingBox(); return {x:b.x + x / g.w * b.width, y:b.y + y / g.h * b.height}; };
// a text box on the block, white text
await pg.click('[data-tool="textbox"]'); await W(300);
{ const p = await at(120, 230); await pg.mouse.click(p.x, p.y); } await W(400);
await pg.keyboard.type('WHITE TEXT'); await W(100);
await pg.keyboard.press('Control+A');
await pg.click('#hint [data-tbc="color"]'); await W(200); await pg.click('#cpMenu .cp-sw[data-v="#ffffff"]'); await W(200);
await pg.keyboard.press('Escape'); await W(2500);
const ann = await Ev(async () => (await window.__pdfapp.getAnns(0)).map(a => ({id:a.id, x:a.x, y:a.y, w:a.w, h:a.h, c:a.contents})).find(a => /WHITE/.test(a.c || '')));
check('the text box is made', !!ann, ann);
// open it again (double-click with the select tool)
await pg.click('[data-tool="select"]').catch(() => {}); await W(300);
{ const p = await at(ann.x + ann.w / 2, ann.y + ann.h / 2); await pg.mouse.click(p.x, p.y); await W(700); await pg.mouse.dblclick(p.x, p.y); } await W(1500);
const v = await Ev(() => {
  const t = window.__pdfapp.TBE(), veil = document.querySelector('.tbveil'); if (!t || !veil) return {open:!!t, veil:!!veil};
  const c = veil.querySelector('canvas'), cs = getComputedStyle(veil);
  let px = null; if (c) { const d = c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data; px = [...d]; }
  return {open:true, veil:true, bg:cs.backgroundColor, canvas:!!c, px};
});
check('editing it again: the editor is open, with a veil over the old look', v.open && v.veil, v);
check('the veil shows the page under the box (the blue block), not white', v.canvas && v.px && v.px[2] > 120 && v.px[0] < 60 && /rgba\(0, 0, 0, 0\)|transparent/.test(v.bg), v);
check('… without the old text in it (all of it the block\'s blue)', await Ev(() => { const c = document.querySelector('.tbveil canvas'); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let k = 0; k < d.length; k += 4) if (d[k] > 150 && d[k + 1] > 150) return false; return true; }));
check('the text being edited is white on it', await Ev(() => { const el = window.__pdfapp.TBE() && document.querySelector('.tbed'); return !!el && /255, 255, 255/.test(getComputedStyle(el.querySelector('span') || el).color) && /WHITE TEXT/.test(el.textContent); }));
if (process.env.SHOT) await pg.screenshot({path:process.env.SHOT});
await pg.keyboard.press('Escape'); await W(1500);
check('closing it: the box is still there with its text', await Ev(async () => (await window.__pdfapp.getAnns(0)).some(a => /WHITE TEXT/.test(a.contents || ''))));
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
