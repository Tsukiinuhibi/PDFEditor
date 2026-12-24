// 刪除頁面 › 〔選取空白頁〕: pages with nothing on them are chosen, scanned ones too (dust, a shadow at the edge, punch holes); not
// a page with only its number, a faint watermark, a short line, a note or a field.
import { start, check, done, lib, fontkit, TTF } from './_files.mjs';

const { PDFDocument, PDFName, PDFString, rgb } = lib, N = k => PDFName.of(k);
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
// pictures of scanned pages, drawn here: paper with grain, a shadow down the left edge, two punch holes, dust; with a line of words or not
const scan = words => Ev(words => { const c = document.createElement('canvas'); c.width = 1240; c.height = 1754; const g = c.getContext('2d'); g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 1240, 1754);
  const d = g.getImageData(0, 0, 1240, 1754); let s = 7; for (let k = 0; k < d.data.length; k += 4) { s = (s * 16807) % 2147483647; const n = s % 17 - 8; d.data[k] += n; d.data[k + 1] += n; d.data[k + 2] += n; } g.putImageData(d, 0, 0);
  const sh = g.createLinearGradient(0, 0, 40, 0); sh.addColorStop(0, '#333'); sh.addColorStop(1, 'rgba(60,60,60,0)'); g.fillStyle = sh; g.fillRect(0, 0, 40, 1754);
  g.fillStyle = '#2b2b2b'; for (const y of [640, 1110]) { g.beginPath(); g.arc(70, y, 17, 0, 7); g.fill(); } g.fillStyle = '#555'; for (const [x, y] of [[300, 400], [801, 900], [1010, 1500], [555, 1222]]) g.fillRect(x, y, 2, 2);
  if (words) { g.fillStyle = '#222'; g.font = '26px sans-serif'; g.fillText(words, 520, 800); } return c.toDataURL('image/jpeg', .85).split(',')[1]; }, words).then(b => Buffer.from(b, 'base64'));
const d = await PDFDocument.create(); d.registerFontkit(fontkit); const f = await d.embedFont(TTF(), {subset:true}), page = () => d.addPage([595, 842]);
page().drawText('第一頁有內容', {x:60, y:760, size:14, font:f});                          // 1
page();                                                                                  // 2 nothing
page().drawText('3', {x:295, y:30, size:9, font:f});                                     // 3 its number only
{ const im = await d.embedJpg(await scan('')); page().drawImage(im, {x:0, y:0, width:595, height:842}); }            // 4 a scan of an empty sheet
{ const im = await d.embedJpg(await scan('以下空白')); page().drawImage(im, {x:0, y:0, width:595, height:842}); }      // 5 a scan with a few words
page().drawText('內部文件', {x:150, y:400, size:70, font:f, color:rgb(.94, .94, .94)});     // 6 a faint watermark
{ const p = page(), a = d.context.register(d.context.obj({Type:'Annot', Subtype:'Text', Rect:[100, 700, 120, 720], Contents:PDFString.of('note'), P:p.ref})); p.node.set(N('Annots'), d.context.obj([a])); }   // 7 a note
page().drawText('   ', {x:60, y:700, size:12, font:f});                                  // 8 spaces only
{ const p = page(); p.drawRectangle({x:0, y:0, width:595, height:842, color:rgb(1, 1, 1)}); }                        // 9 a white rectangle
{ const p = page(); p.drawLine({start:{x:60, y:500}, end:{x:500, y:500}, thickness:.5, color:rgb(.7, .7, .7)}); }    // 10 a thin line
await o.open('掃描.pdf', Buffer.from(await d.save())); await W(400);
await o.act('delPage'); await W(400);
const btn = pg.locator('#modal button', {hasText:'選取空白頁'}); check('刪除頁面視窗有〔選取空白頁〕', await btn.count() === 1, await Ev(() => document.querySelector('#modal .pp-bar').innerText));
if (await btn.count()) {
  await btn.click(); await pg.waitForFunction(() => /空白頁/.test((document.querySelector('#ppBlank') || {}).textContent || '') && !document.querySelector('#ppBlank').dataset.on, null, {timeout:20000}); await W(200);
  const on = await Ev(() => [...document.querySelectorAll('#modal .pp-card.on')].map(c => +c.dataset.i + 1).join(' '));
  check('選到的是空白頁（含掃描的空白紙），有內容的都沒選到', on === '2 4 8 9', on);
  check('　說明找到幾頁', /4 頁/.test(await Ev(() => document.querySelector('#modal').innerText + document.querySelector('.toast')?.innerText)), await o.toasts()); check('　刪除鈕寫著頁數', /刪除 4 頁/.test(await Ev(() => document.querySelector('#modal .mf').innerText)));
  await o.change(() => pg.locator('#modal .mf button', {hasText:'刪除 4 頁'}).click()); check('　刪除後剩 6 頁', await o.n() === 6, await o.n()); check('　可以復原', (await o.undo(), await o.n()) === 10);
  // none: says so, the choice stays
  await pg.click('.thumb[data-i="0"]'); await o.change(async () => { await o.act('delPage'); await W(300); await pg.locator('#modal button', {hasText:'選取空白頁'}).click(); await W(2500); await pg.locator('#modal .mf button', {hasText:/刪除 4 頁/}).click(); });
  await pg.click('.thumb[data-i="0"]'); await W(150); await o.clear(); await o.act('delPage'); await W(300); await pg.locator('#modal button', {hasText:'選取空白頁'}).click(); await W(1500);
  check('沒有空白頁：說沒有找到，原本選的不變', (await o.toasts()).some(t => /沒有.*空白頁/.test(t)) && await Ev(() => [...document.querySelectorAll('#modal .pp-card.on')].length) === 1, await o.toasts());
}
await done(o);
