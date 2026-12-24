// (v4.40.0) The tabs: the one in use stays in sight when the window gets narrower (its × is not under 〔＋〕〔N ▾〕), and
// its right-click menu has 關閉其他分頁, 複製檔案路徑 and 開啟所在資料夾.
import { start, makePdf, check, done } from './_files.mjs';
import fs from 'fs';
import path from 'path';
import { ROOT } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x;
await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await Ev(() => { window.__shown = []; window.desktop.showInFolder = async p => { window.__shown.push(p); return true; }; });
await pg.setViewportSize({width:1500, height:900});
for (let k = 1; k <= 7; k++) await x.open(`第${k}份測試用的文件名稱.pdf`, await makePdf([[[`第 ${k} 份`, 60, 60]]]));
// the tab in use, against the buttons at the right of the bar
const seen = () => Ev(() => { const b = document.querySelector('#tabbar').getBoundingClientRect(), t = document.querySelector('.dtab.on').getBoundingClientRect(), xb = document.querySelector('.dtab.on .x').getBoundingClientRect(), add = document.querySelector('.dtab-add').getBoundingClientRect();
  const hit = document.elementFromPoint(xb.left + xb.width / 2, xb.top + xb.height / 2); return {left:Math.round(t.left - b.left), right:Math.round(add.left - xb.right), hit:!!(hit && hit.closest('.dtab.on .x'))}; });
check('wide: the last tab is all in sight', (await seen()).hit, await seen());
for (const w of [1000, 760, 560]) {
  await pg.setViewportSize({width:w, height:900}); await W(400); const s = await seen();
  check(`window ${w} wide: its × can be clicked`, s.hit && s.right >= 0, s);
}
await Ev(() => document.querySelectorAll('.dtab')[0].click()); await W(500); await pg.setViewportSize({width:700, height:900}); await W(400);
check('the first tab in use: in sight too', (await seen()).left >= 0 && (await seen()).hit, await seen());
{ const l0 = await Ev(() => { const b = document.querySelector('#tabbar'); b.scrollLeft = 200; return b.scrollLeft; }); await W(300);
  check('scrolled by hand (nothing resized): it stays there', await Ev(() => document.querySelector('#tabbar').scrollLeft) === l0, l0); }
await pg.setViewportSize({width:1500, height:900}); await W(400);

const menu = async k => { await Ev(k => document.querySelectorAll('.dtab')[k].scrollIntoView(), k); await pg.click(`.dtab:nth-child(${k + 1}) .nm`, {button:'right'}); await W(250); return Ev(() => [...document.querySelectorAll('#ctx button')].map(b => b.textContent.trim())); };
const pick = async re => { await Ev(re => [...document.querySelectorAll('#ctx button')].find(b => new RegExp(re).test(b.textContent)).click(), re); await W(500); };
{ const l = await menu(2);
  check('the menu of a tab has the three', ['關閉其他分頁', '複製檔案路徑', '開啟所在資料夾'].every(t => l.some(b => b.includes(t))), l);
  if (l.some(b => b.includes('複製檔案路徑'))) {
    await pick('複製檔案路徑'); check('複製檔案路徑: the whole path', await Ev(() => navigator.clipboard.readText()) === 'C:\\docs\\第3份測試用的文件名稱.pdf', await Ev(() => navigator.clipboard.readText()));
    await menu(2); await pick('開啟所在資料夾'); check('開啟所在資料夾: that file is shown', JSON.stringify(await Ev(() => window.__shown)) === JSON.stringify(['C:\\docs\\第3份測試用的文件名稱.pdf']), await Ev(() => window.__shown));
    // one of the others changed: it asks; 取消 keeps it, and those after it
    await Ev(() => document.querySelectorAll('.dtab')[1].click()); await W(500); await x.change(() => Ev(() => { window.__pdfapp.actions.rotR(); })); await Ev(() => document.querySelectorAll('.dtab')[2].click()); await W(500);
    await menu(2); await pick('關閉其他分頁'); const m = await x.modal(); check('關閉其他分頁: a file not saved asks first', /第2份/.test(m), m);
    await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /取消/.test(b.textContent)).click()); await W(500);
    const names = () => Ev(() => [...document.querySelectorAll('.dtab .nm')].map(t => t.textContent)); check('…取消: it stays, and the tab asked for too', (await names()).some(n => /第2份/.test(n)) && (await names()).some(n => /第3份/.test(n)), await names());
    await menu((await names()).findIndex(n => /第3份/.test(n))); await pick('關閉其他分頁'); await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /不儲存|直接關閉|不要儲存/.test(b.textContent)).click()); await W(700);
    check('…不儲存: only the tab asked for is left, and it is the one shown', (await names()).length === 1 && /第3份/.test((await names())[0]) && /第3份/.test(await x.S('name')), await names());
    const l1 = await menu(0); check('the only tab: no 關閉其他分頁', !l1.some(b => b.includes('關閉其他分頁')), l1); await x.esc();
  } }
// a document with no file (dropped from a page in a browser): nothing to show, no path to copy
await x.drop([['沒有路徑.pdf', await makePdf([[['沒有路徑', 60, 60]]]), 'application/pdf']]); await pg.waitForFunction(() => window.__pdfapp.S.name === '沒有路徑.pdf', null, {timeout:15000}); await W(500);
{ const l = await menu(1); check('a document without a file: neither of the two', !l.some(b => /路徑|資料夾/.test(b)) && l.some(b => /關閉分頁/.test(b)), l); await x.esc(); }
// the program's side: only files that are there, in folders the person opened files from
{ const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8'), pr = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8'), h = (m.match(/ipcMain\.handle\('file:show'[\s\S]*?\n\}\);/) || [''])[0];
  check('main: file:show only for an existing file in an allowed folder', /isAllowed\(/.test(h) && /showItemInFolder/.test(h) && /isFile/.test(h) && /showInFolder/.test(pr), h); }
await done(x);
