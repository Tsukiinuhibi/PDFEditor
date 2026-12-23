// 開檔的幾種意外 (Chromium + stand-in): a PDF with no place on the disk (dragged from a mail or a zip) opens; a damaged PDF is
// said to be damaged and its repaired copy offered; what is no PDF at all is said so in Chinese; an iPhone's HEIC photo is
// refused with the reason and what to do.
import { openBrowser } from './_browser.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const make = async (n, opt = {}) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let k = 1; k <= n; k++) d.addPage([400, 300]).drawText(`WORDS-P${k}`, {x:40, y:200, size:20, font:f}); return Buffer.from(await d.save(opt)); };
const { browser, page:pg } = await openBrowser([]); pg.on('pageerror', e => console.log('PAGEERR', e.message));
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { window.desktop.pathForFile = () => ''; });   // (nothing dropped here is on the disk)
const drop = files => Ev(files => { const dt = new DataTransfer(); files.forEach(([n, b, t]) => dt.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, {type:t || 'application/pdf'}))); window.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer:dt})); }, files.map(([n, b, t]) => [n, Buffer.from(b).toString('base64'), t]));
const state = () => Ev(async () => ({tabs:[...document.querySelectorAll('.dtab')].map(t => t.innerText.trim().split('\n')[0]), n:window.__pdfapp.S.pages.length, busy:document.querySelector('#busy').classList.contains('show'),
  toasts:[...document.querySelectorAll('.toast')].map(t => t.textContent), ask:document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal').innerText.replace(/\s+/g, ' ') : ''}));
const clear = () => Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const press = t => Ev(t => { const b = [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim().startsWith(t)); if (b) b.click(); return !!b; }, t);
const words = () => Ev(async () => Promise.all(window.__pdfapp.S.pages.map(async p => (await p.page.getTextContent()).items.map(t => t.str).join('').trim())));

// ① no path -----------------------------------------------------------------------------------------------------------------
await drop([['郵件附件.pdf', await make(3)]]); await W(1500);
{ const s = await state(); check('沒有開著的檔案時，拖進沒有存在電腦上的 PDF：真的打開', s.tabs.join() === '郵件附件.pdf' && s.n === 3 && !s.toasts.some(t => /已經開啟/.test(t)), s); }
await clear(); await drop([['第二份.pdf', await make(2)]]); await W(1500);
{ const s = await state(); check('已經有檔案時再拖一份：開成新的分頁', s.tabs.join() === '郵件附件.pdf,第二份.pdf' && s.n === 2, s); }
await clear(); const five = ['甲', '乙', '丙', '丁', '戊']; await drop(await Promise.all(five.map(async (n, k) => [n + '.pdf', await make(k + 1)]))); await pg.waitForFunction(() => document.querySelectorAll('.dtab').length === 7 && !document.querySelector('#busy.show'), null, {timeout:15000}).catch(() => {}); await W(500);
{ const s = await state(), got = []; for (let k = 2; k < s.tabs.length; k++) { await pg.click(`.dtab >> nth=${k}`); await W(250); got.push(await Ev(() => window.__pdfapp.S.name + window.__pdfapp.S.pages.length)); }
  check('一次拖五份：一份一份開，名稱、順序和內容都對', got.join() === five.map((n, k) => n + '.pdf' + (k + 1)).join(), [s.tabs, got]); for (let k = 6; k > 3; k--) { await pg.click(`.dtab >> nth=${k} >> .x`).catch(() => {}); await W(150); } }

// ⑦ damaged -----------------------------------------------------------------------------------------------------------------
const whole = await make(4), text = whole.toString('latin1'), noTail = Buffer.from(text.replace(/startxref[\s\S]*$/, ''), 'latin1');
const plain = (await make(4, {useObjectStreams:false})).toString('latin1'), cut = Buffer.from(plain.slice(0, plain.lastIndexOf('xref\n0')).replace('/Type /Catalog', '/Type /Catalxx'), 'latin1');
const half = Buffer.from(plain.slice(0, plain.lastIndexOf('xref\n0') + 60).replace('/Type /Catalog', '/Type /Catalxx'), 'latin1');
for (const [name, bytes, what] of [['索引一半.pdf', half, '檔尾的索引只剩一半'], ['壞掉的檔尾.pdf', noTail, '檔尾遺失'], ['沒有目錄.pdf', cut, '連文件目錄都遺失（下載到一半）']]) {
  await clear(); const n0 = (await state()).tabs.length; await drop([[name, bytes]]); await W(1800); let s = await state();
  check(`${what}：說明檔案損壞並詢問是否開啟修復的副本，寫出救回幾頁`, s.ask.includes(name) && /損壞/.test(s.ask) && /4 頁/.test(s.ask) && s.tabs.length === n0 && !/Invalid|structure|reference/i.test(s.ask + s.toasts.join()), s);
  await press('開啟修復'); await W(1800); s = await state(); const w = await words();
  check('…按下去：四頁的內容都在，名稱加上「_已修復」，提醒另存', s.tabs.includes(name.replace('.pdf', '_已修復.pdf')) && w.join() === 'WORDS-P1,WORDS-P2,WORDS-P3,WORDS-P4' && s.toasts.some(t => /另存新檔/.test(t)), {w, s});
  check('…算是還沒存檔', await Ev(() => window.__pdfapp.S.dirty === true));
}
{ await clear(); const n0 = (await state()).tabs.length; await drop([['壞掉的檔尾.pdf', noTail]]); await W(1500); await press('取消'); await W(500); const s = await state(); check('按取消：不開啟任何東西', s.tabs.length === n0 && !s.ask, s); }
for (const [name, bytes, want] of [['空的.pdf', Buffer.alloc(0), /空的/], ['網頁.pdf', Buffer.from('<!doctype html><html><body>Login</body></html>'), /網頁/], ['亂碼.pdf', Buffer.alloc(4000, 7), /不是 PDF/], ['只剩開頭.pdf', whole.subarray(0, 200), /損壞.*(修復不了|無法修復)|(修復不了|無法修復)/]]) {
  await clear(); const n0 = (await state()).tabs.length; await drop([[name, bytes]]); await W(1200); const s = await state();
  check(`「${name}」：用中文說明原因`, s.toasts.some(t => t.includes(name) && want.test(t) && !/[A-Za-z]{6,}/.test(t.replace(name, ''))) && !s.ask && s.tabs.length === n0, s);
}

// ⑧ HEIC --------------------------------------------------------------------------------------------------------------------
const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(4), Buffer.from('mif1heic'), Buffer.alloc(300, 9)]);
const good = t => /HEIC/.test(t) && /JPG/.test(t) && /iPhone/.test(t);
for (const [sel, name] of [['#fImgPdf', 'IMG_0001.HEIC'], ['#fImgPdf', '改過副檔名.jpg']]) {
  await clear(); await pg.setInputFiles(sel, {name, mimeType:'', buffer:heic}); await W(900); const s = await state();
  check(`圖片轉 PDF 選「${name}」：說明是 HEIC 照片和怎麼轉成 JPG`, s.toasts.some(t => t.includes(name) && good(t)), s.toasts);
}
check('選檔視窗看得到 HEIC 照片（選了會說明，不會以為照片不見了）', await Ev(() => /\.heic/.test(document.querySelector('#fImgPdf').accept)));
for (const [act, sel, btn] of [['signatureImage', '#modal input[name=image]', '使用此簽名'], ['letterhead', '#modal input[name=logo]', '加入'], ['idCopy', '#modal input[name=front]', '建立 PDF']]) {
  await clear(); await Ev(a => { window.__pdfapp.actions[a](); }, act); await W(700); await pg.setInputFiles(sel, {name:'IMG_2.heic', mimeType:'', buffer:heic}); if (act === 'idCopy') await pg.setInputFiles('#modal input[name=back]', {name:'IMG_3.heic', mimeType:'', buffer:heic}); await press(btn); await W(1100);
  const s = await state(); check(`${{signatureImage:'簽名圖片', letterhead:'信紙抬頭', idCopy:'證件影本'}[act]}選 HEIC：同樣說明`, s.toasts.some(good), s.toasts); if (s.ask) { await press('取消'); await W(300); }
}
await clear(); await Ev(() => { window.__pdfapp.actions.scanPdf(); }); await W(700); await pg.setInputFiles('#modal input[type=file]', {name:'IMG_4.heic', mimeType:'', buffer:heic}); await W(700);
check('拍照掃描加入 HEIC：同樣說明', (await state()).toasts.some(good), (await state()).toasts);

console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await browser.close();
