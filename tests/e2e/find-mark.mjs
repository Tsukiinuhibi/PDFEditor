// (v4.40.0) 尋找 → 標示 ▾: every match highlighted, underlined, struck out, or marked for 塗黑, in one undo step. The boxes
// stand exactly on the characters found (as the page writes them), so that 塗黑 covers them and nothing beside them.
import { start, makePdf, lib, check, done } from './_files.mjs';
import fs from 'fs';

const x = await start(), {pg, Ev, W} = x, {PDFDocument, PDFName, PDFDict, PDFArray} = lib, N = k => PDFName.of(k);
const annots = async (i = 0) => { const d = await PDFDocument.load(await x.bytes()), l = d.getPage(i).node.lookupMaybe(N('Annots'), PDFArray); return !l ? [] : l.asArray().map(r => { const o = d.context.lookup(r, PDFDict); return {sub:String(o.get(N('Subtype'))).slice(1), red:!!o.get(N('PDFE_Redact')), rect:o.lookup(N('Rect')).asArray().map(v => Math.round(v.asNumber() * 10) / 10)}; }); };
const find = async q => { await pg.keyboard.press('Control+f'); await W(250); await pg.fill('#findQ', q); await pg.keyboard.press('Enter'); await W(1000); };
const mark = async re => { await Ev(() => document.querySelector('#findBar [data-fa="mark"]').click()); await W(250); const l = await Ev(() => [...document.querySelectorAll('#toolMenu button')].map(b => b.textContent.trim())); if (re) await x.change(() => Ev(re => [...document.querySelectorAll('#toolMenu button')].find(b => new RegExp(re).test(b.textContent)).click(), re)); return l; };

// Latin letters of very different widths (Helvetica), Chinese, a match over the end of a line
const d = await PDFDocument.load(await makePdf([[['王小明住在台北，王小明的電話在下面。', 60, 200, 14], ['另一行寫著王小明', 60, 230, 14]], [['第二頁也有王小明三個字', 60, 80, 14]], [['這一頁沒有要找的名字', 60, 80, 14]]]));
const hv = await d.embedFont(lib.StandardFonts.Helvetica), line = 'WWWWWW iiiiii SECRET-0912 llllllll MMMM', size = 16; d.getPage(0).drawText(line, {x:60, y:842 - 100, size, font:hv});
const wide = t => [...t].reduce((a, c) => a + hv.widthOfTextAtSize(c, size), 0);   // (letter by letter: the page is drawn without kerning)
const x0 = 60 + wide('WWWWWW iiiiii '), x1 = x0 + wide('SECRET-0912');
await x.open('標示.pdf', Buffer.from(await d.save()));

await find('王小明'); const s0 = await x.steps(), has = await Ev(() => !!document.querySelector('#findBar [data-fa="mark"]')); check('the search bar has 標示', has); if (!has) { await done(x); process.exit(1); }
{ const l = await mark(); check('its menu: 高亮, 底線, 刪除線, 塗黑', ['高亮', '底線', '刪除線', '塗黑'].every(t => l.some(b => b.includes(t))), l); await Ev(() => { document.querySelector('#toolMenu').style.display = 'none'; });
  await x.clear(); await mark('高亮'); const a = await annots(0), b = await annots(1), c = await annots(2);
  check('全部高亮: one on each match, on every page', a.filter(r => r.sub === 'Highlight').length === 3 && b.length === 1 && !c.length, {a, b, c}); check('…in one undo step', await x.steps() === s0 + 1); check('…it says how many', (await x.toasts()).some(t => /4/.test(t)), await x.toasts());
  check('…the search bar stays, with its matches', await Ev(() => !document.querySelector('#findBar').hidden && /／4/.test(document.querySelector('#findN').textContent)), await Ev(() => document.querySelector('#findN').textContent));
  await x.clear(); await Ev(() => document.querySelector('#findBar [data-fa="mark"]').click()); await W(200); await Ev(() => [...document.querySelectorAll('#toolMenu button')].find(b => /高亮/.test(b.textContent)).click()); await W(900); check('again: what is highlighted already is not done twice', (await annots(0)).length === 3 && (await x.toasts()).some(t => /已經/.test(t)), await x.toasts()); await x.undo(); }

await find('SECRET-0912'); await x.clear(); await mark('塗黑');
{ const r = (await annots(0)).filter(a => a.red); check('全部標記塗黑: a mark on the match', r.length === 1, r);
  check('…exactly on its characters (narrow and wide letters beside it)', r.length && Math.abs(r[0].rect[0] - x0) < 1 && Math.abs(r[0].rect[2] - x1) < 1 && r[0].rect[1] < 842 - 100 - 1 && r[0].rect[3] > 842 - 100 + size * .7, {r, x0, x1});
  check('…the 塗黑 tool is chosen, and it says that it still has to be applied', await x.S('tool') === 'redact' && (await x.toasts()).some(t => /套用塗黑/.test(t)), {tool:await x.S('tool'), t:await x.toasts()}); }
await x.change(() => Ev(() => { const b = [...document.querySelectorAll('button')].find(b => /套用塗黑/.test(b.textContent) && b.offsetParent); b.click(); setTimeout(() => { const m = document.querySelector('#mask.show #modal .mf button:last-child'); if (m) m.click(); }, 400); })); await W(600);
{ const t = await x.text(0); check('applied: the words are gone, their neighbours are still there to search', !/SECRET/.test(t) && /iiiiii/.test(t) && /llllllll/.test(t), t); }

// a scan not searched yet: said before marking for 塗黑
{ const png = Buffer.from(await Ev(async () => { const c = document.createElement('canvas'); c.width = 620; c.height = 877; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 620, 877); g.fillStyle = '#000'; g.font = '40px sans-serif'; g.fillText('SECRET', 80, 160); const b = await new Promise(r => c.toBlob(r, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())]; }));
  const m = await PDFDocument.load(await makePdf([[['這裡有王小明', 60, 80, 14]]])), im = await m.embedPng(png); m.addPage([595, 842]).drawImage(im, {x:0, y:0, width:595, height:842}); await x.open('有掃描.pdf', Buffer.from(await m.save())); await find('王小明');
  await Ev(() => document.querySelector('#findBar [data-fa="mark"]').click()); await W(200); await Ev(() => [...document.querySelectorAll('#toolMenu button')].find(b => /塗黑/.test(b.textContent)).click()); await W(600); const t = await x.modal(); check('pages that are scans were not searched: it says so first', /1 頁/.test(t) && /掃描/.test(t), t);
  await x.change(() => Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /只標/.test(b.textContent)).click())); check('…〔只標找到的〕 marks the rest', (await annots(0)).filter(a => a.red).length === 1); }
await done(x);
