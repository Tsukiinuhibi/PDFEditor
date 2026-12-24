// The program closed with changes not saved, the window's side: which files, and saving them on the way out.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(3000);
const bridge = o => o.Ev(() => { window.__went = 0; window.__seen = []; window.__saves = []; const cbs = []; window.desktop.win = {setDirty(){}, othersDirty:async () => 0, info:async () => ({primary:true}), closeSeen:v => { window.__seen.push(v); }, closeGo:() => { window.__went++; }};
  window.desktop.saveAs = async (n, b) => { window.__saves.push(n); const v = window.__saveSays; if (v === 'cancel') return null; if (v === 'fail') return {error:'沒有存成功：磁碟空間不足'}; return 'C:\\out\\' + n.split(/[\\/]/).pop(); }; }); await bridge(o);
const over = () => Ev(() => { const x = document.querySelector('.ask-over'); return x ? x.innerText.replace(/\s+/g, ' ').trim() : ''; });
const pick = async t => { const b = pg.locator('.ask-over .mf button', {hasText:t}); if (await b.count()) { await b.first().click(); await W(1300); } };
const edit = () => o.change(() => Ev(() => { window.__pdfapp.mutate('測試', d => { d.setTitle('改過' + Math.random()); }); }));
const close = async () => { await Ev(() => { window.__went = 0; window.__saves = []; }); await Ev(() => { window.__pdfapp.closeAsked && window.__pdfapp.closeAsked(); }); await W(400); };
const blocked = () => Ev(() => { const e = new Event('beforeunload', {cancelable:true}); window.dispatchEvent(e); return e.defaultPrevented; });
const st = () => Ev(() => ({went:window.__went, saves:window.__saves.map(n => n.split(/[\\/]/).pop()), tabs:[...document.querySelectorAll('.dtab')].map(t => t.querySelector('.nm').textContent + (t.querySelector('.dd') ? '*' : ''))}));
for (const n of ['甲.pdf', '乙.pdf', '丙.pdf']) await o.open(n, await makePdf([[[n, 60, 100, 20]]]));
check('都沒改：關閉時不會擋', await blocked() === false);
await edit(); await pg.locator('.dtab', {hasText:'甲'}).click(); await W(400); await edit();
check('有沒存的修改：會擋下來問', await blocked() === true);
await close(); let t = await over();
check('列出是哪些檔案沒有儲存', /甲\.pdf/.test(t) && /丙\.pdf/.test(t) && !/乙\.pdf/.test(t), t);
check('有儲存、不儲存、取消可以選', /取消/.test(t) && /不儲存/.test(t) && /儲存後關閉/.test(t), t);
await pick('取消'); let s = await st(); check('〔取消〕：沒有關閉，修改都還在', s.went === 0 && s.tabs.filter(x => /\*$/.test(x)).length === 2 && await blocked(), s);

await Ev(() => { window.__saveSays = 'cancel'; }); await close(); await pick('儲存後關閉'); s = await st();
check('存檔時按取消：不會關閉', s.went === 0 && s.saves.length === 1 && s.tabs.some(x => /\*$/.test(x)), s);
await Ev(() => { window.__saveSays = 'fail'; }); await close(); await pick('儲存後關閉'); s = await st();
check('存檔失敗：不會關閉，也說明原因', s.went === 0 && s.tabs.some(x => /\*$/.test(x)) && (await o.toasts()).some(x => /空間不足/.test(x)), [s, await o.toasts()]);
await Ev(() => { window.__saveSays = ''; }); await close(); await pick('儲存後關閉'); s = await st();
check('〔儲存後關閉〕：每一份都存好才關閉', s.went === 1 && s.saves.length === 2 && s.saves.some(x => /甲/.test(x)) && s.saves.some(x => /丙/.test(x)) && !s.tabs.some(x => /\*$/.test(x)), s);
check('　關閉時不再擋', await blocked() === false);
await Ev(() => { window.__pdfapp.closeAgain && window.__pdfapp.closeAgain(); });   // (the test's window is still there)
await edit(); await o.open('丁.pdf', await makePdf([[['丁', 60, 100, 20]]])); await edit(); await close();
{ const box = pg.locator('.ask-over input[type=checkbox]'); check('可以勾選要存哪幾份', await box.count() === 2, await box.count()); if (await box.count()) await box.first().click(); }
await pick('儲存後關閉'); s = await st(); check('　只存有勾的那一份，然後關閉', s.went === 1 && s.saves.length === 1, s);
await Ev(() => { window.__pdfapp.closeAgain && window.__pdfapp.closeAgain(); });
await edit(); await close(); await pick('不儲存'); s = await st(); check('〔不儲存，直接關閉〕：直接關閉，不存檔', s.went === 1 && s.saves.length === 0 && await blocked() === false, s);
await Ev(() => { window.__pdfapp.closeAgain && window.__pdfapp.closeAgain(); });
// text being typed and not put on the page yet counts as a change
{ const x = await start(); await bridge(x); await x.open('戊.pdf', await makePdf([[['戊', 60, 100, 20]]])); await x.tool('textbox');
  const p = await x.at(0, 200, 300); await x.pg.mouse.click(p.x ?? p[0], p.y ?? p[1]); await x.W(300); await x.pg.keyboard.type('打到一半');
  check('文字打到一半就關閉：會擋下來', await x.Ev(() => { const e = new Event('beforeunload', {cancelable:true}); window.dispatchEvent(e); return e.defaultPrevented; }) === true);
  await x.Ev(() => { window.__pdfapp.closeAsked && window.__pdfapp.closeAsked(); }); await x.W(1200); t = await x.Ev(() => (document.querySelector('.ask-over') || {}).innerText || ''); check('　字已經放到頁面上，列出這一份', /戊\.pdf/.test(t), t.replace(/\s+/g, ' '));
  await x.browser.close(); }
await done(o);
