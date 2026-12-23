/* v4.37.10: words that can be read in light and dark (errors, main buttons, small grey notes), ＋ within reach with many
   tabs, a 設定 window that keeps its place, one notice for several files opened together. (Chromium + stand-in.) */
import { openBrowser } from './_browser.mjs';
const F = 'C:\\docs\\範例.pdf', many = Array.from({length:10}, (_, i) => `C:\\docs\\很長的檔案名稱測試文件第${i + 1}份_最後修正版.pdf`);
const {browser, page:pg} = await openBrowser([F, ...many]); let bad = 0; const errors = []; pg.on('pageerror', e => errors.push(e.message));
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms), check = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? '✔' : '✘', n, typeof x === 'string' ? x : JSON.stringify(x)); };
pg.setDefaultTimeout(8000);
const act = a => Ev(a => { window.__pdfapp.actions[a](); }, a), clear = () => Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove())), toasts = () => Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
const open = f => Ev(f => { window.__pick = [].concat(f); window.__pdfapp.actions.open(); }, f), mask = () => Ev(() => document.querySelector('#mask').classList.contains('show'));
const esc = async () => { for (let k = 0; k < 3 && await mask(); k++) { await pg.keyboard.press('Escape'); await W(120); } };
// the words on a plain background whose contrast is under 4.5 (3 when large)
const low = (root = 'body') => Ev(root => { const cv = document.createElement('canvas').getContext('2d', {willReadFrequently:true}), memo = {};
  const px = c => memo[c] ||= (() => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; })();
  const L = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, out = {};
  for (const e of document.querySelectorAll(root + ' *')) { if (!e.getClientRects().length || e.closest('.pages,.thumb .tc,svg,:disabled,.ly-pg') || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
    let b = e, bg = null, img = false; while (b) { const s = getComputedStyle(b); if (s.backgroundImage !== 'none') img = true; const p = px(s.backgroundColor); if (p[3] > 250) { bg = p; break; } b = b.parentElement; } if (!bg || img) continue;
    const s = getComputedStyle(e); if (px(s.color)[3] < 30) continue;   // (a tick not shown)
    const a = L(px(s.color)), c = L(bg), r = (Math.max(a, c) + .05) / (Math.min(a, c) + .05); if (r < (parseFloat(s.fontSize) >= 18 ? 3 : 4.5)) out[e.className || e.tagName] = [r.toFixed(1), e.textContent.trim().slice(0, 14)]; } return out; }, root);
try {
  await pg.setViewportSize({width:1366, height:768}); await open(F); await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0, null, {timeout:30000}); await W(600);
  check('one file opened: its name', (await toasts()).filter(t => /^已開啟 範例\.pdf/.test(t)).length === 1, await toasts()); await W(1800); await clear();

  // reading
  for (const th of ['light', 'dark']) { await Ev(t => window.__pdfapp.setTheme(t), th); await W(100); const all = {};
    for (const t of ['thumbs', 'marks', 'images', 'anns', 'atts', 'layers', 'find']) { await pg.click(`[data-tab="${t}"]`); await W(250); Object.assign(all, await low()); }
    for (const a of ['compressPdf', 'pageMarks', 'splitPdf', 'mergePdf', 'batch', 'ocrPdf', 'exportImages', 'addPage', 'delPage', 'exportWord', 'fileInfo', 'findTools', 'readAloud', 'recent', 'idCopy']) { await act(a); await W(180); if (await mask()) { const l = await low('#modal'); for (const k in l) all[a + ' ' + k] = l[k]; } await esc(); }
    check(`${th}: every word can be read`, !Object.keys(all).length, all);
    await act('splitPdf'); await W(150); await pg.hover('#modal .pri'); await W(250); const h = await low('#modal .mf'); check('… the main button too, with the mouse on it', !Object.keys(h).length, h); await esc();
    await clear(); await act('contents'); await W(250); const e = await low('#toasts'), rgb = await Ev(() => getComputedStyle(document.querySelector('.toast.err')).backgroundColor.match(/[\d.]+/g).map(Number));
    check('… an error: readable, and red', !Object.keys(e).length && rgb[0] > 150 && rgb[1] < 90 && rgb[2] < 110, [e, rgb]); await clear(); }
  await Ev(() => window.__pdfapp.setTheme('light'));

  // 設定
  await act('settings'); await W(250); const n = await pg.locator('.set-tabs button').count(), pos = [], seen = [];
  for (let i = 0; i < n; i++) { await pg.locator('.set-tabs button').nth(i).click(); await W(100); pos.push(await Ev(() => { const r = document.querySelector('#modal').getBoundingClientRect(); return [document.querySelector('.set-tabs').getBoundingClientRect().top, r.height].map(Math.round).join('/'); })); seen.push(await Ev(() => document.querySelector('.set-pane').innerText)); }
  check('設定: the window stays where it is, whatever the tab', new Set(pos).size === 1, pos);
  check('… 工具列 speaks of 更多 ▾, not of the wheel', seen.some(t => /〔更多 ▾〕/.test(t)) && !seen.some(t => /左右捲動/.test(t)));
  await pg.locator('.set-tabs button', {hasText:'存檔'}).click(); await W(100);
  const lines = await Ev(() => [...document.querySelectorAll('.set-pane .set-opt')].filter(l => /直接儲存/.test(l.textContent)).map(l => { const w = document.createTreeWalker(l, 4); let t; while ((t = w.nextNode())) if (/直接儲存/.test(t.data)) break; const r = document.createRange(), i = t.data.indexOf('直接儲存'); r.setStart(t, i); r.setEnd(t, i + 4); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; }));
  check('… 直接儲存 on one line', lines.length >= 1 && lines.every(x => x === 1), lines); await esc();
  await pg.setViewportSize({width:600, height:480}); await act('settings'); await W(250);
  check('… in a small window: whole, 關閉 in sight, its tab scrolls', await Ev(() => { const r = document.querySelector('#modal').getBoundingClientRect(), f = document.querySelector('#modal .mf').getBoundingClientRect(), p = document.querySelector('.set-pane'); return r.top >= 0 && f.bottom <= innerHeight && p.clientHeight > 90 && p.scrollHeight > p.clientHeight; })); await esc(); await pg.setViewportSize({width:1366, height:768});

  // many files
  await clear(); await open(many); let most = 0, last = []; for (let k = 0; k < 90; k++) { const t = (await toasts()).filter(x => /已開啟/.test(x)); most = Math.max(most, t.length); if (t.length) last = t; if (await pg.locator('.dtab').count() === 11 && k > 5) break; await W(100); }
  await W(300); last = (await toasts()).filter(x => /已開啟/.test(x)).concat(last); check('ten files opened: one notice at a time, with their number', most === 1 && /已開啟 \d+ 個檔案/.test(last[0]), [most, last[0]]);
  const add = () => Ev(() => { const a = document.querySelector('.dtab-add'), r = a.getBoundingClientRect(), l = document.querySelector('.dtab-list').getBoundingClientRect(), on = document.querySelector('.dtab.on').getBoundingClientRect(), hit = [2, r.width / 2, r.width - 2].map(x => document.elementFromPoint(r.left + x, r.top + r.height / 2) === a); return {hit, clear:r.right <= l.left + 1, on:on.right <= r.left + 1, gap:Math.round(r.left - on.right)}; });
  let a = await add(); check('11 tabs: ＋ whole and free, the tab in use beside it, not under it', a.hit.every(Boolean) && a.clear && a.on, a);
  await Ev(() => { document.querySelector('#tabbar').scrollLeft = 0; }); await W(150); a = await add(); check('… also with the tabs scrolled back', a.hit.every(Boolean) && a.clear, a);
  await pg.click('.dtab-list'); await W(150); await pg.keyboard.press('Escape');
  for (let k = 0; k < 9; k++) { await pg.click('.dtab.on .x'); await W(150); } a = await add(); check('… two tabs: ＋ right after them', await pg.locator('.dtab').count() === 2 && a.hit.every(Boolean) && await Ev(() => document.querySelector('.dtab-add').getBoundingClientRect().left - [...document.querySelectorAll('.dtab')].pop().getBoundingClientRect().right) < 12, a);
  const real = errors.filter(e => !/reading 'enabled'/.test(e)); check('no page errors', !real.length, real);   // (設定 → Claude: the stand-in has no Claude part)
} catch (e) { bad++; console.log('✘ stopped:', e.message.slice(0, 300)); }
await browser.close(); console.log(bad ? bad + ' failed' : 'all checks passed'); process.exit(bad ? 1 : 0);
