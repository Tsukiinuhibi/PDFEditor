// (v4.40.0) A comment on a highlight (underline, strike-out, shape), and replies: a thread under a sticky note's or a
// highlight's text. A reply is a Text annotation in reply to it (IRT, RT /R), hidden on the page, listed under it in 註解;
// deleting what it answers deletes it too. And 註解 → 刪除…: many at once, by kind, one undo step.
import { start, makePdf, lib, check, done } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x, {PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString} = lib, N = k => PDFName.of(k);
const annots = async (which, i = 0) => { const d = await PDFDocument.load(await x.bytes(which)), l = d.getPage(i).node.lookupMaybe(N('Annots'), PDFArray); if (!l) return [];
  const t = o => o && o.decodeText ? o.decodeText() : o ? String(o) : ''; return l.asArray().map(r => { const o = d.context.lookup(r, PDFDict), irt = o.get(N('IRT')); return {n:r.objectNumber, sub:String(o.get(N('Subtype'))).slice(1), text:t(o.lookup(N('Contents'))), who:t(o.lookup(N('T'))), F:o.get(N('F')) ? +String(o.get(N('F'))) : 0, irt:irt ? irt.objectNumber : null, rt:irt ? String(o.get(N('RT'))) : null}; }).filter(a => a.sub !== 'Popup'); };
const seen = () => Ev(async () => (await window.__pdfapp.getAnns(0)).map(a => a.subtype));
const pop = () => Ev(() => { const p = document.querySelector('.npop'); if (!p) return null; const q = p.parentElement.querySelector('.nth'); return {text:p.querySelector('.nbd textarea').value, replies:[...document.querySelectorAll('.nth .nre')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), box:!!(q && q.querySelector('.nrep'))}; });
const hitOf = sub => Ev(async sub => { const a = (await window.__pdfapp.getAnns(0)).find(a => a.subtype === sub); return a && [a.x + a.w / 2, a.y + a.h / 2]; }, sub);
const dbl = async sub => { const p = await x.at(0, ...(await hitOf(sub))); await pg.mouse.dblclick(...p); await W(500); };
const away = async () => { const p = await x.at(0, 480, 560); await pg.mouse.click(...p); await W(700); };

const words = [['這一段文字要拿來畫上螢光，再加上留言。', 60, 80, 16], ['第二行是別的內容。', 60, 120, 16], ['第三行也是別的內容。', 60, 160, 16]];
await x.open('留言.pdf', await makePdf([words, [['第二頁', 60, 60]]])); await x.tool('select');

// text selected: 〔留言〕 highlights it and opens the box for the comment
{ const p = await x.at(0, 62, 75), q = await x.at(0, 180, 75); await pg.mouse.move(...p); await W(350); await pg.mouse.down(); await pg.mouse.move(...q, {steps:6}); await pg.mouse.up(); await W(300);
  const b = await Ev(() => [...document.querySelectorAll('.tsbar button')].map(b => b.textContent.trim())); check('text selected: its bar has 留言', b.some(t => /留言/.test(t)), b);
  if (!b.some(t => /留言/.test(t))) { await done(x); process.exit(1); }
  await x.change(() => Ev(() => [...document.querySelectorAll('.tsbar button')].find(b => /留言/.test(b.textContent)).click())); await W(400);
  check('…it is highlighted, and the box to write in is open', (await seen()).join() === 'Highlight' && !!(await pop()), {seen:await seen(), pop:await pop()});
  await pg.keyboard.type('這裡的金額要再確認'); await x.change(away); const a = await annots();
  check('…the comment is in the highlight itself', a.length === 1 && a[0].sub === 'Highlight' && a[0].text === '這裡的金額要再確認', a); }
{ const m = await Ev(() => { const c = document.querySelector('.cmk'); return c && {n:document.querySelectorAll('.cmk').length, t:c.title || ''}; }); check('a highlight with a comment has a small mark', m && m.n === 1, m);
  await x.at(0, 60, 60); const c = await Ev(() => { const r = document.querySelector('.cmk').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await pg.mouse.click(...c); await W(500);
  check('…clicked: the comment opens', (await pop() || {}).text === '這裡的金額要再確認', await pop()); await x.esc(); }
await dbl('Highlight'); check('a double-click on the highlight opens it too', (await pop() || {}).text === '這裡的金額要再確認', await pop());

// a reply
await Ev(() => document.querySelector('.nrep').focus()); await pg.keyboard.type('已確認，沒有錯'); await x.change(() => Ev(() => [...document.querySelectorAll('.nth button')].find(b => /回覆/.test(b.textContent)).click())); await W(500);
{ const tip = () => Ev(() => getComputedStyle(document.querySelector('#tip')).display === 'none' ? '' : document.querySelector('#tip').textContent), h = await Ev(async () => { const a = (await window.__pdfapp.getAnns(0)).find(a => a.subtype === 'Highlight'); return [a.x + 3, a.y + a.h / 2]; }), p = await x.at(0, ...h), q = [p[0], p[1] + 90], one = await tip(); await pg.mouse.move(...q); await W(150); await pg.mouse.move(...p, {steps:3}); await W(250);
  const two = await tip(), on = await Ev(([x, y]) => document.elementFromPoint(x, y).className, p); check('…and no tip over it while it is open, wherever the pointer is', !one && !two && /annhit/.test(on) && !!(await pop()), {one, two, on}); }
{ const p = await pop(), a = await annots(), root = a.find(r => r.sub === 'Highlight'), re = a.find(r => r.irt); check('回覆: it stands under the comment, the box stays open for more', p && p.replies.length === 1 && /已確認，沒有錯/.test(p.replies[0]) && p.box, p);
  check('…in the file: a Text annotation in reply to it, hidden on the page', re && re.sub === 'Text' && re.irt === root.n && re.rt === '/R' && (re.F & 2) && re.who, a); check('…no more objects on the page', (await seen()).join() === 'Highlight', await seen()); }
await Ev(() => document.querySelector('.nrep').focus()); await pg.keyboard.type('第二則回覆，沒有按按鈕'); await x.change(away);
{ const a = await annots(); check('a reply typed, then a click elsewhere: kept too', a.filter(r => r.irt).length === 2, a.map(r => r.text)); }
await dbl('Highlight'); { const p = await pop(); check('both replies, the older first', p.replies.length === 2 && /已確認/.test(p.replies[0]) && /第二則/.test(p.replies[1]), p); }
await x.change(() => Ev(() => document.querySelectorAll('.nth .nre')[1].querySelector('[data-re="del"]').click())); await W(500); check('a reply can be deleted', (await pop()).replies.length === 1, await pop());
await Ev(() => document.querySelector('.nth .nre [data-re="edit"]').click()); await W(150); await pg.keyboard.press('Control+a'); await pg.keyboard.type('已確認，改過了'); await x.change(() => pg.keyboard.press('Control+Enter')); await W(500);
{ const a = (await annots()).filter(r => r.irt); check('…and changed', a.length === 1 && a[0].text === '已確認，改過了', a); }
if (await pop()) await x.esc(); await W(300);
// the highlight in another colour: its comment and reply stay
{ const p = await x.at(0, ...(await hitOf('Highlight'))); await pg.mouse.click(...p); await W(600); const b = await Ev(() => [...document.querySelectorAll('.abar button')].map(b => b.textContent.trim())); check('the highlight selected: its bar has 留言', b.some(t => /留言/.test(t)), b);
  await x.change(() => Ev(() => { document.querySelector('#hint .pchip[data-p="1"]').click(); })); const a = await annots(), h = a.find(r => r.sub === 'Highlight'), re = a.find(r => r.irt);
  check('another colour: the comment and the reply stay with it', h.text === '這裡的金額要再確認' && re && re.irt === h.n, a); await x.esc(); await x.esc(); }
// right-click
{ const p = await x.at(0, ...(await hitOf('Highlight'))); await pg.mouse.click(...p, {button:'right'}); await W(700); const l = await Ev(() => document.querySelector('#ctx').innerText); check('its right-click menu has 留言', /留言/.test(l), l); await x.esc(); await x.esc(); }
// the list
const panel = async () => { await Ev(() => document.querySelector('[data-p="anns"], [data-t="anns"], [data-tab="anns"]').click()); await W(700); return Ev(() => [...document.querySelectorAll('#p-anns .annitem')].map(d => ({t:d.innerText.replace(/\s+/g, ' '), reply:d.classList.contains('reply')}))); };
{ const l = await panel(); check('註解: the reply is listed under the highlight', l.length === 2 && !l[0].reply && l[1].reply && /改過了/.test(l[1].t), l);
  await Ev(() => document.querySelector('#p-anns .annitem.reply').click()); await W(700); check('…clicked: the thread opens', (await pop() || {}).text === '這裡的金額要再確認', await pop()); await x.esc(); }
// deleted with what it answers; undone: back
{ const p = await x.at(0, ...(await hitOf('Highlight'))); await pg.mouse.click(...p); await W(500); await x.change(() => pg.keyboard.press('Delete')); check('the highlight deleted: its reply goes too', (await annots()).length === 0, await annots()); await x.undo(); check('…undone: both back', (await annots()).length === 2, await annots()); }

// a file with replies another program made (Acrobat's: F 30), a note without a reply on page 2
{ const d = await PDFDocument.load(await makePdf([words, [['第二頁', 60, 60]]])), c = d.context, put = (i, o) => { const p = d.getPage(i), r = c.register(c.obj(o)); let l = p.node.lookupMaybe(N('Annots'), PDFArray); if (!l) p.node.set(N('Annots'), l = c.obj([])); l.push(r); return r; }, T = s => PDFHexString.fromText(s);
  const root = put(0, {Type:'Annot', Subtype:'Text', Rect:[300, 600, 320, 620], Contents:T('請問這個日期對嗎'), T:T('甲'), F:28, M:'D:20240101100000+08\'00\'', Name:'Comment'});
  const r1 = put(0, {Type:'Annot', Subtype:'Text', Rect:[300, 600, 320, 620], Contents:T('對的'), T:T('乙'), F:30, IRT:root, M:'D:20240102100000+08\'00\''}); put(0, {Type:'Annot', Subtype:'Text', Rect:[300, 600, 320, 620], Contents:T('謝謝'), T:T('甲'), F:30, IRT:r1, M:'D:20240103100000+08\'00\''});
  put(1, {Type:'Annot', Subtype:'Text', Rect:[300, 600, 320, 620], Contents:T('第二頁的便利貼'), T:T('甲'), F:28}); put(0, {Type:'Annot', Subtype:'Highlight', Rect:[60, 740, 200, 770], QuadPoints:[60, 770, 200, 770, 60, 740, 200, 740], C:[1, 1, 0], F:4}); put(0, {Type:'Annot', Subtype:'FreeText', Rect:[60, 500, 200, 530], Contents:T('文字方塊的字'), DA:lib.PDFString.of('/Helv 12 Tf 0 g'), F:4});
  await x.open('別人的.pdf', Buffer.from(await d.save())); await x.tool('select'); const h = await hitOf('Text'), p = await x.at(0, ...h); await pg.mouse.click(...p); await W(600);
  const q = await pop(); check('replies made by another program: shown, also a reply to a reply', q && q.text === '請問這個日期對嗎' && q.replies.length === 2 && /乙/.test(q.replies[0]) && /對的/.test(q.replies[0]) && /謝謝/.test(q.replies[1]), q); await x.esc();
  const l = await panel(); check('…and listed', l.filter(r => r.reply).length === 2 && l.length === 6, l.map(r => r.t)); }

// 刪除…: by kind
{ const s0 = await x.steps(); await Ev(() => document.querySelector('#p-anns [data-an="del"]').click()); await W(400);
  const rows = await Ev(() => [...document.querySelectorAll('#modal input[type=checkbox]')].map(c => ({t:c.closest('label').innerText.replace(/\s+/g, ' ').trim(), on:c.checked}))), f = k => rows.find(r => r.t.includes(k));
  check('刪除…: each kind with how many; notes and highlights ticked, text boxes not', f('便利貼') && f('便利貼').on && /2/.test(f('便利貼').t) && f('高亮').on && f('文字方塊') && !f('文字方塊').on, rows);
  check('…the button says how many', /刪除 3 個/.test(await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().textContent)), await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().textContent));
  await Ev(() => [...document.querySelectorAll('#modal label')].find(l => /高亮/.test(l.textContent)).querySelector('input').click()); check('…one kind unticked: the number follows', /刪除 2 個/.test(await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().textContent)));
  await x.change(() => x.ok(0)); const a = await annots('S', 0), b = await annots('S', 1); check('…deleted: the notes with their replies, on every page; the rest stays', a.map(r => r.sub).sort().join() === 'FreeText,Highlight' && b.length === 0, {a, b});
  check('…in one step', await x.steps() === s0 + 1); await x.undo(); check('…undone: all back', (await annots('S', 0)).length === 5 && (await annots('S', 1)).length === 1); }
{ await panel(); await Ev(() => { const s = document.querySelector('#anType'); s.value = 'Highlight'; s.onchange({target:s}); }); await W(200); await Ev(() => document.querySelector('#p-anns [data-an="del"]').click()); await W(400);
  const m = await x.modal(); check('a list narrowed: only what it shows, and it says so', /高亮/.test(m) && !/便利貼/.test(m) && /篩選/.test(m) && /刪除 1 個/.test(m), m); await x.esc(); }
await done(x);
