// 介面整理 (v4.37.7): the picture watermark's file button and its file name can be seen (the input itself is hidden), the
// watermark text has a line of its own; no focus ring round the page area (buttons keep theirs); 開啟 / 輸出 / 加頁 ▾ are in
// groups with headings, nothing is listed twice, 朗讀 is in 輔助工具 ▾, and the last action kept by its place still is what it
// was. (Chromium + stand-in.)
import { openBrowser } from './_browser.mjs';
import zlib from 'zlib';
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const o = await openBrowser(['C:\\docs\\a.pdf']); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
pg.setDefaultTimeout(8000);
const step = async (n, f) => { try { await f(); } catch (e) { check(n, false, e.message.split('\n')[0]); } };
await pg.setViewportSize({width:1366, height:768});
await Ev(() => { window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); });
await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0, null, {timeout:30000}); await W(1000);

await step('focus', async () => {
  const r = await Ev(() => { const v = document.querySelector('#viewer'); v.focus({focusVisible:true}); const s = getComputedStyle(v), b = document.querySelector('[data-tool=select]'); const out = {on:document.activeElement === v, viewer:s.outlineStyle}; b.focus({focusVisible:true}); out.button = getComputedStyle(b).outlineStyle; return out; });
  check('no ring round the page area when it has the focus', r.on && r.viewer === 'none', r);
  check('… a button still shows its focus', r.button === 'solid', r);
});

const menu = async m => { await pg.click(`[data-amenu="${m}"] .sp-arr`); await W(200);
  const r = await Ev(() => { const t = document.querySelector('#toolMenu'), b = t.getBoundingClientRect(); return {heads:[...t.querySelectorAll('.hd')].map(x => x.textContent), items:[...t.querySelectorAll('button')].map(x => x.textContent.trim()), first:t.firstElementChild && t.firstElementChild.className, bottom:Math.round(b.bottom), scroll:t.scrollHeight > t.clientHeight + 1}; });
  await pg.mouse.click(900, 700); await W(100); return r; };
await step('menus', async () => {
  const M = {}; for (const m of ['openm', 'output', 'pageAdd', 'savem', 'sign']) M[m] = await menu(m);
  for (const m of ['openm', 'output', 'pageAdd']) {
    check(`${m} ▾: in groups with headings, whole on a 768-high screen`, M[m].heads.length >= 3 && M[m].first === 'hd' && !M[m].scroll && M[m].bottom < 768, M[m]);
    check(`… every action of it listed once`, new Set(M[m].items).size === M[m].items.length); }
  check('short menus stay plain lists', !M.savem.heads.length && !M.sign.heads.length);
  const all = Object.values(M).flatMap(x => x.items);
  check('Bates 連續編號 in one menu only (輸出 ▾)', all.filter(x => /Bates/.test(x)).length === 1 && M.output.items.some(x => /Bates/.test(x)));
  check('朗讀 no longer in 開啟 ▾', !M.openm.items.some(x => /朗讀/.test(x)));
  check('no action lost: 14 in 開啟, 10 in 輸出, 13 in 加頁', M.openm.items.length === 14 && M.output.items.length === 10 && M.pageAdd.items.length === 13, [M.openm.items.length, M.output.items.length, M.pageAdd.items.length]);
});
await step('read aloud', async () => {
  await pg.click('#bAids'); await W(200);
  check('朗讀 is in 輔助工具 ▾', /朗讀/.test(await pg.textContent('#aidMenu')));
  await pg.click('#aidMenu button:has-text("朗讀")'); await W(500);
  check('… and opens its window', /朗讀/.test(await pg.textContent('#modal .mh')) && await Ev(() => document.querySelector('#aidMenu').style.display === 'none'));
  await pg.click('#modal .mf button:has-text("關閉")'); await W(300);
  await pg.keyboard.press('Control+k'); await pg.fill('.tool-list input', '朗讀'); await W(200);
  check('… 搜尋工具 still finds it, and Bates', await pg.locator('.tool-list [data-command=readAloud]').count() === 1 && (await pg.fill('.tool-list input', 'Bates'), await W(200), await pg.locator('.tool-list [data-command=bates]').count() === 1));
  await pg.keyboard.press('Escape'); await W(300);
});
await step('last action', async () => {   // kept by its place in the list (lastact.v1): 加頁's 6th is 合併, 輸出's 5th is Word, as before
  const keep = await Ev(() => [window.__pdfapp.menuItems('pageAdd')[5], window.__pdfapp.menuItems('output')[4], window.__pdfapp.menuItems('output')[9]]);
  check('an action kept from an earlier version is still the same one', JSON.stringify(keep) === '["合併","轉存 Word","連續編號"]', keep);
  await pg.click('[data-amenu="pageAdd"] .sp-arr'); await W(200); await pg.click('#toolMenu button:has-text("調整頁面大小")'); await W(500);
  const r = {title:await pg.textContent('#modal .mh'), label:await pg.textContent('[data-amenu="pageAdd"] .sp-lab')};
  check('an item in a group does its own action, and the button keeps it', /大小/.test(r.title) && r.label === '調整大小', r);
  await pg.click('#modal .mf button:has-text("取消")'); await W(300);
});

await step('watermark', async () => {
  const crc = b => { let x = ~0; for (const v of b) { x ^= v; for (let k = 0; k < 8; k++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1; } return ~x >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const h = Buffer.alloc(13); h.writeUInt32BE(40, 0); h.writeUInt32BE(30, 4); h[8] = 8; h[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(Buffer.alloc((40 * 3 + 1) * 30))), chunk('IEND', Buffer.alloc(0))]);
  await Ev(() => { window.__pdfapp.actions.pageMarks(); }); await W(500);
  const w = await Ev(() => document.querySelector('#hfWm').getBoundingClientRect().width);
  check('the watermark text has room (300 px or more)', w >= 300, w);
  const btn = pg.locator('#modal button:has-text("選擇圖片")');
  check('a button 選擇圖片… can be seen', await btn.count() === 1 && await btn.isVisible());
  const pick = async name => { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), btn.click()]); await fc.setFiles({name, mimeType:'image/png', buffer:png}); await W(200); };
  await pick('公司標誌.png');
  check('… the chosen file\'s name is shown', /公司標誌\.png/.test(await pg.textContent('#modal .mb')));
  await pg.click('#hfPicDel'); await W(150);
  check('… × takes it off', !/公司標誌\.png/.test(await pg.textContent('#modal .mb')) && await Ev(() => document.querySelector('#hfPic').files.length === 0));
  await pick('公司標誌.png');
  const before = await Ev(() => window.__pdfapp.S.version); await pg.click('#modal .mf button:has-text("套用")');
  await pg.waitForFunction(v => window.__pdfapp.S.version !== v, before); await W(600);
  const imgs = await Ev(async () => { const d = await PDFLib.PDFDocument.load(window.__pdfapp.S.bytes); return d.context.enumerateIndirectObjects().filter(([, x]) => x.dict && String(x.dict.get(PDFLib.PDFName.of('Width'))) === '40' && String(x.dict.get(PDFLib.PDFName.of('Height'))) === '30').length; });
  check('… 套用 puts the picture in the document', imgs >= 1, imgs);
});
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
