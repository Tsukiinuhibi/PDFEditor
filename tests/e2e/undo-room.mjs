// 復原紀錄 of a big file (Chromium + stand-in): the steps do not each keep a whole copy — what they have in common is kept once —
// and every step comes back byte for byte, 復原 and 重做, small files as before.
import { openBrowser } from './_browser.mjs';
import { PDFDocument, StandardFonts, PDFName } from 'pdf-lib';
import crypto from 'crypto';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
// a "scan": each page its own incompressible stream
const make = async (pages, each) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let k = 0; k < pages; k++) { const p = d.addPage([400, 300]); p.drawText(`P${k + 1}`, {x:40, y:200, size:20, font:f}); p.node.set(PDFName.of('Extra'), d.context.register(d.context.stream(crypto.randomBytes(each), {Kind:'scan'}))); } return Buffer.from(await d.save()); };
const { browser, page:pg } = await openBrowser([]); pg.on('pageerror', e => console.log('PAGEERR', e.message));  pg.setDefaultTimeout(15000);
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__in = {}; const i = document.createElement('input'); i.type = 'file'; i.id = 'zz'; i.hidden = true; document.body.append(i); window.desktop.readFile = async p => ({name:p.split('\\').pop(), path:p, data:window.__in[p]}); window.desktop.fileExists = async () => true; });
const open = async (name, buffer) => { const P = 'C:\\docs\\' + name; await pg.setInputFiles('#zz', {name, mimeType:'application/pdf', buffer}); await Ev(async P => { window.__in[P] = new Uint8Array(await document.querySelector('#zz').files[0].arrayBuffer()); window.__pick = [P]; window.__pdfapp.actions.open(); }, P); await pg.waitForFunction(n => window.__pdfapp.S.name === n && !document.querySelector('#busy.show'), name, {timeout:20000}); await W(500); };
const sum = () => Ev(async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', window.__pdfapp.S.bytes))].map(b => b.toString(16).padStart(2, '0')).join('')).catch(() => Ev(() => { let h = 0; const b = window.__pdfapp.S.bytes; for (let k = 0; k < b.length; k++) h = Math.imul(h, 31) + b[k] | 0; return h + ':' + b.length; }));
const held = () => Ev(() => { const S = window.__pdfapp.S, seen = new Set(); let n = 0; for (const u of [...S.undo, ...S.redo]) for (const b of u.bytes ? [u.bytes] : u.parts.map(p => p.b)) if (!seen.has(b.buffer)) { seen.add(b.buffer); n += b.buffer.byteLength; } return n; });
const edit = k => Ev(k => window.__pdfapp.mutate('改 ' + k, d => { const p = d.getPage(k % d.getPageCount()); p.drawRectangle({x:10 + k * 3, y:10, width:20, height:20}); }), k);
const act = a => Ev(a => window.__pdfapp.actions[a](), a);

const packed = () => pg.waitForFunction(() => { const S = window.__pdfapp.S; return [...S.undo, ...S.redo].every(u => u.parts); }, null, {timeout:20000}).catch(() => {});   // (done in idle time)
const MB = 1e6; await open('大檔.pdf', await make(12, 2 * MB)); const size = await Ev(() => window.__pdfapp.S.bytes.length);
const sums = [await sum()]; for (let k = 0; k < 10; k++) { await edit(k); sums.push(await sum()); }
await packed(); const h = await held();
check(`${Math.round(size / MB)} MB 的檔案改 10 次：復原紀錄合計不到兩份檔案大（之前是 10 份）`, h < size * 2, `${Math.round(h / MB)} MB`);
check('10 步都還在', await Ev(() => window.__pdfapp.S.undo.length) === 10);
const back = []; for (let k = 0; k < 10; k++) { await act('undo'); back.push(await sum()); } check('一步一步復原：每一步都和當時一模一樣', back.join() === sums.slice(0, 10).reverse().join());
await packed(); const h2 = await held(); check('全部復原後，重做的紀錄也一樣小', h2 < size * 2.2, `${Math.round(h2 / MB)} MB`);
const fwd = []; for (let k = 0; k < 10; k++) { await act('redo'); fwd.push(await sum()); } check('一步一步重做：每一步都和當時一模一樣', fwd.join() === sums.slice(1).join());
// back and forth, then a change of another kind (pages deleted), without waiting for the steps to be put away
for (let k = 0; k < 4; k++) await act('undo'); check('復原到中間', await sum() === sums[6]);
await Ev(() => window.__pdfapp.mutate('刪頁', d => { d.removePage(3); d.removePage(5); })); const del = await sum(); await act('undo'); check('刪頁後馬上復原：一模一樣', await sum() === sums[6]); await act('redo'); check('…馬上重做：一模一樣', await sum() === del);
for (let k = 0; k < 32; k++) await edit(k); await packed();
{ const h = await held(), n = await Ev(() => window.__pdfapp.S.undo.length), last = await sum(); check('改超過 30 次：留最近 30 步，仍然不到三份檔案大', n === 30 && h < size * 3, `${n} 步，${Math.round(h / MB)} MB`); await act('undo'); await act('redo'); check('…仍然可以復原和重做', await sum() === last); }
// moved to a new window: the steps go along whole
{ const H = `(async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join(''))`, now = await sum(); await act('undo'); const before = await sum(); await act('redo'); await packed();
  await Ev(() => { window.desktop.win = {open:async a => { window.__adopt = a.adopt; return {ok:false}; }}; }); await pg.click('.dtab.on', {button:'right'}); await W(300); await pg.click('#ctx [data-tw="move"]').catch(async () => console.log(await Ev(() => document.querySelector('#ctx').innerHTML.slice(0, 600)))); await pg.waitForFunction(() => window.__adopt, null, {timeout:15000}).catch(() => {});
  const r = await Ev(async H => { const h = eval(H), a = window.__adopt; if (!a) return null; const u = a.undo; return {n:u.length, whole:u.every(x => x.bytes instanceof Uint8Array && !x.parts), last:await h(u[u.length - 1].bytes), now:await h(a.bytes)}; }, H);
  check('移到新視窗：帶過去的每一步都是完整的檔案', !!r && r.n > 5 && r.whole && r.last === before && r.now === now, r); await Ev(() => { delete window.desktop.win; }); await W(300); }
// a small file: kept as it was (no work for nothing)
await open('小檔.pdf', await make(2, 20000)); const s0 = await sum(); await edit(0); await edit(1); await W(1800);
check('小檔案照舊，不多花工夫', await Ev(() => window.__pdfapp.S.undo.every(u => u.bytes))); await act('undo'); await act('undo'); check('小檔案復原', await sum() === s0);
console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await browser.close();
