// 介面整理之二 (v4.37.8): in a narrow window what does not fit in the toolbar and the view bar goes into their 更多 ▾, from
// where it works as before; no select / number / text field looks native any more; the 搜尋 panel has a search box of its own,
// in step with the Ctrl+F bar; 復原 / 重做 / 複製頁 / 剪下頁 are 24 px high or more; one 圖層 button. (Chromium + stand-in.)
import { openBrowser } from './_browser.mjs';
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const o = await openBrowser(['C:\\docs\\a.pdf']); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
pg.setDefaultTimeout(6000);
const step = async (n, f) => { try { await f(); } catch (e) { check(n, false, e.message.split('\n')[0]); } };
const size = async (w, h = 768) => { await pg.setViewportSize({width:w, height:h}); await W(350); };
await size(1366);
await Ev(() => { window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); });
await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0, null, {timeout:30000}); await W(1000);
const S = k => Ev(k => window.__pdfapp.S[k], k);

const bars = () => Ev(() => { const vis = e => e.getBoundingClientRect().width > 0, out = {};
  for (const id of ['ribbon', 'viewbar']) { const b = document.querySelector('#' + id), m = b.querySelector('.more-btn');
    const all = [...b.querySelectorAll('button:not(.more-btn),label')];
    out[id] = {need:b.scrollWidth, has:b.clientWidth, h:Math.round(b.getBoundingClientRect().height), more:!!m && vis(m), moreIn:!!m && vis(m) && m.getBoundingClientRect().right <= innerWidth, hidden:all.filter(e => !vis(e)).length,
      cut:all.filter(e => vis(e) && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.textContent.trim() || e.title)}; }
  return out; });
await step('narrow', async () => {
  const wide = await bars();
  check('1366: everything on the bars, no 更多', !wide.ribbon.more && !wide.viewbar.more && !wide.ribbon.hidden && !wide.viewbar.hidden, wide);
  for (const w of [1190, 1280, 1000]) { await size(w); const b = await bars(); check(`${w}: nothing in 更多`, !b.ribbon.more && !b.viewbar.more && !b.ribbon.cut.length && !b.viewbar.cut.length, b); }
  for (const w of [960, 850, 720, 600]) { await size(w); const b = await bars();
    check(`${w}: both bars fit, nothing cut off at the edge`, ['ribbon', 'viewbar'].every(k => b[k].need <= b[k].has + 1 && !b[k].cut.length && b[k].more === b[k].hidden > 0 && (!b[k].more || b[k].moreIn)), b);
    check(`… as high as before`, Math.abs(b.ribbon.h - wide.ribbon.h) <= 1 && Math.abs(b.viewbar.h - wide.viewbar.h) <= 2 && wide.viewbar.h <= 39, [b.ribbon.h, wide.ribbon.h, b.viewbar.h, wide.viewbar.h]); }
});
const more = async bar => { await pg.click(`#${bar} .more-btn`); await W(200); return Ev(() => { const m = document.querySelector('#toolMenu'), r = m.getBoundingClientRect(); return {t:m.textContent, in:r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, open:m.style.display === 'block'}; }); };
await step('more: toolbar', async () => {
  await size(640); let m = await more('ribbon');
  check('更多 ▾ of the toolbar lists the hidden tools, inside the window', m.open && m.in && ['戳記', '填色', '橡皮擦', '手寫簽名', '數位簽章'].every(x => m.t.includes(x)), m);
  await pg.click('#toolMenu button:has-text("戳記")'); await W(300);
  check('… 戳記 from it: the tool is on', await S('tool') === 'stamp'); await pg.keyboard.press('Escape'); await Ev(() => window.__pdfapp.setTool('select')); await W(200);
  await more('ribbon'); await pg.click('#toolMenu button:has-text("打勾")'); await W(300);
  check('… an item of a hidden ▾ menu too (打勾)', await S('tool') === 'checkmark'); await Ev(() => window.__pdfapp.setTool('select'));
  await more('ribbon'); await pg.click('#ribbon .more-btn'); await W(150); check('… pressed again: closed', await Ev(() => document.querySelector('#toolMenu').style.display === 'none'));
});
await step('more: view bar', async () => {
  await size(600); let m = await more('viewbar'); check('更多 ▾ of the view bar, inside the window', m.open && m.in, m);
  await pg.click('#toolMenu button:has-text("連續雙頁")'); await W(900); check('… 連續雙頁 from it', await S('view') === 'two-continuous', await S('view'));
  const c0 = await S('cover'); await more('viewbar'); await pg.click('#toolMenu button:has-text("封面單獨")'); await W(700); check('… 封面單獨 turned over', await S('cover') === !c0, [c0, await S('cover')]);
  await more('viewbar'); await pg.click('#toolMenu button:has-text("只看單數頁")'); await W(700); check('… 只看單數頁', await S('pageFilter') === 'odd');
  await more('viewbar'); await pg.click('#toolMenu button:has-text("顯示全部頁面")'); await W(700); check('… and all pages again', await S('pageFilter') === 'all');
  await Ev(() => document.querySelector('#viewbar [data-view="continuous"]').click()); await W(500);
  await pg.keyboard.press('Control+r').catch(() => {});
  await size(1366); const b = await bars(); check('wide again: everything back, 更多 gone', !b.ribbon.more && !b.viewbar.more && !b.ribbon.hidden && !b.viewbar.hidden, b);
});
await step('small buttons', async () => {
  const h = await Ev(() => ['#bUndo', '#bRedo', '[data-act=copyPages]', '[data-act=cutPages]', '#bPaste'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().height)));
  check('復原 重做 複製頁 剪下頁 貼上頁: 24 px high or more', h.every(x => x >= 24), h);
  check('one 圖層 button (the panel\'s)', await Ev(() => [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === '圖層').length) === 1);
  await pg.click('[data-tab="layers"]'); await W(400); check('… it opens the layers', /圖層 1/.test(await pg.textContent('#p-layers')));
});

await step('search panel', async () => {
  await pg.click('[data-tab="find"]'); await W(300);
  const q = pg.locator('#p-find input'); check('搜尋 panel: a box to type in, with the focus', await q.count() === 1 && await q.isVisible() && await q.evaluate(e => e === document.activeElement));
  await pg.keyboard.type('Lorem', {delay:40}); await W(1500);
  const r = await Ev(() => ({v:document.querySelector('#p-find input').value, f:document.activeElement === document.querySelector('#p-find input'), hits:document.querySelectorAll('#p-find .fd-hit').length, marks:document.querySelectorAll('.fhit').length, bar:document.querySelector('#findQ').value, note:document.querySelector('.fd-n').textContent}));
  check('… typing lists the matches and marks them, the box keeps text and focus', r.v === 'Lorem' && r.f && r.hits > 1 && r.marks > 0 && r.bar === 'Lorem' && /第 \d+／\d+ 筆/.test(r.note), r);   // (the current one: the first from the page in view)
  const at = async () => +(/第 (\d+)／/.exec(await pg.textContent('.fd-n')) || [])[1], k0 = await at();
  await pg.keyboard.press('Enter'); await W(400); check('… Enter: the next one', await at() === k0 % r.hits + 1, [k0, await at()]);
  await pg.click('#p-find [data-fd="prev"]'); await W(300); check('… ▲: the one before', await at() === k0, [k0, await at()]);
  await pg.click('#p-find [data-fd="more"]'); await W(400); check('… 選項與取代: the search bar, with the same words', await pg.isVisible('#findBar') && await pg.inputValue('#findQ') === 'Lorem');
  await pg.fill('#findQ', 'zzzz'); await W(1200); check('… typed there: the panel follows', await q.inputValue() === 'zzzz' && /找不到「zzzz」/.test(await pg.textContent('#p-find')), await pg.textContent('#p-find'));
  await q.focus(); await pg.keyboard.press('Escape'); await W(400); check('… Esc: search closed, marks gone', !(await pg.isVisible('#findBar')) && await pg.locator('.fhit').count() === 0);
  await q.fill('Lorem'); await W(900); const m0 = await pg.locator('.fhit').count(); await pg.click('[data-tab="thumbs"]'); await W(300); check('… the panel left with the bar closed: marks gone', m0 > 0 && await pg.locator('.fhit').count() === 0, m0); await pg.click('[data-tab="find"]'); await W(200);
  await Ev(() => window.__pdfapp.setTool('select')); await q.fill('v'); await pg.keyboard.press('ArrowDown'); check('… letters typed in it are not shortcuts', await S('tool') === 'select'); await pg.keyboard.press('Escape');
});

await step('fields', async () => {
  const native = () => Ev(() => [...document.querySelectorAll('select,input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=color]):not([type=hidden])')].filter(e => e.getBoundingClientRect().width).filter(e => { const s = getComputedStyle(e); return s.borderRadius === '0px' && s.borderTopWidth !== '0px' || s.fontFamily === 'Arial' || e.getBoundingClientRect().height < 24; }).map(e => e.id || e.name || e.className || e.tagName));
  check('no native-looking field on the bars', !(await native()).length, await native());
  const bad = {}, clipped = {};
  for (const a of ['compressPdf', 'pageMarks', 'splitPdf', 'batch', 'ocrPdf', 'deskew', 'resizePages', 'letterhead', 'exportImages', 'exportWord', 'exportText', 'readAloud', 'addPage', 'idCopy', 'properties', 'longImage', 'trimPages', 'openUrl', 'protectPdf', 'textPdf']) {
    await Ev(a => { try { window.__pdfapp.actions[a](); } catch (_) {} }, a); await W(200); const n = await native(); if (n.length) bad[a] = n;
    const c = await Ev(() => [...document.querySelectorAll('#modal input[type=number]')].filter(e => e.getBoundingClientRect().width && e.value && e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.name)); if (c.length) clipped[a] = c;
    await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].find(b => /取消|關閉/.test(b.textContent)); if (b) b.click(); }); await W(80); }
  check('… nor in 20 windows', !Object.keys(bad).length, bad);
  check('… numbers are not cut off in their boxes', !Object.keys(clipped).length, clipped);
});
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
