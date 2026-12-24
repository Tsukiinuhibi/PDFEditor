// (v4.40.0) 檔案資訊 begins with what people look for: where the file is, its size, pages and their size, dates, author,
// program, password, signature, how many pages are scans — the times of opening and the pictures are folded away below.
import { start, makePdf, lib, check, done } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x;
await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
const {PDFDocument, PDFName, PDFString} = lib;
const d = await PDFDocument.load(await makePdf([[['第一頁的文字', 60, 60]], [['第二頁的文字', 60, 60]]]));
d.setTitle('測試標題'); d.setAuthor('測試作者'); d.setCreator('測試程式'); d.setProducer('測試產生器');
d.setCreationDate(new Date(Date.UTC(2024, 2, 5, 1, 30))); d.setModificationDate(new Date(Date.UTC(2024, 5, 7, 8, 9)));
d.addPage([842, 1191]);   // (A3, nothing on it: no text)
{ const im = d.context.register(d.context.flateStream(new Uint8Array(60 * 40 * 3).fill(120), {Type:'XObject', Subtype:'Image', Width:60, Height:40, ColorSpace:'DeviceRGB', BitsPerComponent:8})), p = d.addPage([841.89, 595.28]);
  p.node.set(PDFName.of('Resources'), d.context.obj({XObject:{Im0:im}})); p.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream('q 841 0 0 595 0 0 cm /Im0 Do Q'))); }
{ const p = d.getPage(0), a = d.context.register(d.context.obj({Type:'Annot', Subtype:'Text', Rect:[100, 700, 124, 724], Contents:PDFString.of('note'), F:4})); p.node.set(PDFName.of('Annots'), d.context.obj([a])); }
await d.attach(new TextEncoder().encode('hello'), 'a.txt', {mimeType:'text/plain'});
d.getForm().createTextField('t1').addToPage(d.getPage(1), {x:60, y:600, width:120, height:20});
await x.open('資訊.pdf', Buffer.from(await d.save()));
await x.act('fileInfo', 900);
const rows = () => Ev(() => Object.fromEntries([...document.querySelectorAll('#modal .fi-t tr')].map(r => [r.cells[0].textContent.trim(), r.cells[1].innerText.trim()])));
const r = await rows();
check('it has a table of the facts', Object.keys(r).length >= 10, r);
check('where the file is, and its size', /C:\\docs\\資訊\.pdf/.test(r['位置'] || '') && /KB|MB/.test(r['大小'] || ''), {a:r['位置'], b:r['大小']});
check('pages, and each page size with its name and which pages', /4 頁/.test(r['頁數'] || '') && /A4/.test(r['頁面大小'] || '') && /210 × 297/.test(r['頁面大小'] || '') && /A3/.test(r['頁面大小'] || '') && /橫/.test(r['頁面大小'] || '') && /第 3 頁/.test(r['頁面大小'] || ''), r['頁面大小']);
check('title, author, program', r['標題'] === '測試標題' && r['作者'] === '測試作者' && /測試程式/.test(r['製作程式'] || '') && /測試產生器/.test(r['製作程式'] || ''), r);
const local = async (y, mo, dd, h, m) => Ev(a => { const t = new Date(Date.UTC(...a)), z = n => String(n).padStart(2, '0'); return `${t.getFullYear()}/${z(t.getMonth() + 1)}/${z(t.getDate())} ${z(t.getHours())}:${z(t.getMinutes())}`; }, [y, mo, dd, h, m]);
check('when it was made and changed, in local time', r['建立日期'] === await local(2024, 2, 5, 1, 30) && r['修改日期'] === await local(2024, 5, 7, 8, 9), {a:r['建立日期'], b:r['修改日期'], want:await local(2024, 2, 5, 1, 30)});
check('no password, no signature', /沒有/.test(r['密碼保護'] || '') && /沒有/.test(r['數位簽章'] || ''), r);
check('how many pages have text, which are pictures only', /2 頁有文字/.test(r['文字'] || '') && /第 4 頁/.test(r['文字'] || ''), r['文字']);
check('notes, attachments, form fields counted', /1/.test(r['註解'] || '') && /1/.test(r['附件'] || '') && /1/.test(r['表單欄位'] || ''), r);
{ const o = await Ev(() => { const t = document.querySelector('#modal details'), box = document.querySelector('#modal .fi-t').getBoundingClientRect(), v = document.querySelector('#modal .mb').getBoundingClientRect(); return {open:t && t.open, sum:t && t.querySelector('summary').textContent, seen:box.bottom <= v.bottom + 1 && box.top >= v.top - 1}; });
  check('the times of opening and the pictures are folded away', o.open === false && /開啟/.test(o.sum) && /圖片/.test(o.sum), o); check('all the facts are in sight without scrolling', o.seen, o);
  await pg.click('#modal details summary'); await W(200); const t = await Ev(() => document.querySelector('#modal .mb').innerText); check('…unfolded: they are there', /從磁碟讀取檔案/.test(t) && /60 × 40/.test(t), t.slice(-400)); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /複製文字/.test(b.textContent)).click()); await W(400);
{ const t = await Ev(() => navigator.clipboard.readText()); check('複製文字: the facts and the rest', /位置：C:\\docs/.test(t) && /作者：測試作者/.test(t) && /從磁碟讀取檔案/.test(t), t.slice(0, 300)); }
await x.esc();

// opened with a password; a file with next to nothing in it
await x.open('普通.pdf', await makePdf([[['只有文字', 60, 60]]]));
await Ev(() => { const h = window.__pdfapp.S.handle; if (h) h.locked = 'perm'; }); await x.act('fileInfo', 900);
{ const q = await rows(); check('one that had limits on editing: said so', /限制/.test(q['密碼保護'] || ''), q['密碼保護']); check('what the file does not have is not listed', !('標題' in q) && !('附件' in q) && !('表單欄位' in q) && /全部/.test(q['文字'] || ''), q); }
await x.esc();
await done(x);
