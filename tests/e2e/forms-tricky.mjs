// 填寫表單 on the forms real files have: fields the user does not touch stay exactly as they were (a list with several
// chosen, a drop-down with nothing chosen, a Chinese list without a look of its own); a drop-down whose stored value
// is not what it shows (TPE shows 台北); a Yes / No pair of check boxes under one name; radio buttons whose option
// names are also other buttons' own names. 套用 with nothing changed changes nothing.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFString, PDFHexString, PDFRef, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), ctx = doc.context, form = doc.getForm(), helv = await doc.embedFont(StandardFonts.Helvetica);
const p1 = doc.addPage([595, 842]);
form.createTextField('name').addToPage(p1, {x:60, y:760, width:200, height:24});
const langs = form.createOptionList('langs'); langs.addOptions(['a', 'b', 'c']); langs.enableMultiselect(); langs.addToPage(p1, {x:60, y:640, width:120, height:80}); langs.select(['a', 'c']);
// a drop-down storing TPE / KHH, showing 台北 / 高雄; nothing chosen yet
const city = form.createDropdown('city2'); city.addToPage(p1, {x:300, y:760, width:160, height:24});
city.acroField.dict.set(PDFName.of('Opt'), ctx.obj([[PDFString.of('TPE'), PDFHexString.fromText('台北')], [PDFString.of('KHH'), PDFHexString.fromText('高雄')]]));
// a list of Chinese names with no look made (as files that leave it to the reader have)
const cj = form.createOptionList('cjk'); cj.addToPage(p1, {x:300, y:640, width:120, height:60}); cj.acroField.dict.set(PDFName.of('Opt'), ctx.obj([PDFHexString.fromText('台北'), PDFHexString.fromText('高雄')])); cj.acroField.getWidgets()[0].dict.delete(PDFName.of('AP'));
// Yes / No under one name: two boxes, each with its own on-state
const yn = form.createCheckBox('yn'); yn.addToPage(p1, {x:60, y:560, width:16, height:16}); yn.addToPage(p1, {x:120, y:560, width:16, height:16});
{ const [w1, w2] = yn.acroField.getWidgets(), n = w2.dict.lookup(PDFName.of('AP')).lookup(PDFName.of('N')), d = w2.dict.lookup(PDFName.of('AP')).lookup(PDFName.of('D'));
  for (const s of [n, d]) { const on = s.get(PDFName.of('Yes')); s.delete(PDFName.of('Yes')); s.set(PDFName.of('No'), on); } }
// radio options named 1 2 3 (pdf-lib names the buttons 0 1 2): the second button is option '2'
const lvl = form.createRadioGroup('lvl'); for (const [k, x] of [['1', 60], ['2', 100], ['3', 140]]) lvl.addOptionToPage(k, p1, {x, y:480, width:16, height:16});
const file = path.join(TMP, '難搞的表單.pdf'); fs.writeFileSync(file, await doc.save({updateFieldAppearances:false}));

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 1), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(400);
await Ev(() => { window.__toasts = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.classList && n.classList.contains('toast') && window.__toasts.push(n.textContent)))).observe(document.querySelector('#toasts'), {childList:true}); });
const toasts = () => Ev(() => window.__toasts.splice(0));
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.multiple) [...el.options].forEach(o => { o.selected = v.includes(o.value); }); else if (el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const nowDoc = async () => PDFDocument.load(Buffer.from(await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }), 'base64'));
const undoN = () => Ev(() => window.__pdfapp.S.undo.length);
const at = (x, y) => Ev(({x, y}) => { const a = window.__pdfapp, r = a.S.els[0].getBoundingClientRect(); return {x:r.left + x * a.S.scale, y:r.top + y * a.S.scale}; }, {x, y});

// 套用 with nothing changed
await Ev(() => { window.__pdfapp.actions.fillForm(); }); await win.waitForTimeout(1200);
{ const m = await Ev(() => ({langs:[...document.querySelectorAll('#modal [data-fld="langs"] option')].filter(o => o.selected).map(o => o.value), city:[...document.querySelectorAll('#modal [data-fld="city2"] option')].map(o => o.textContent),
    yn:document.querySelector('#modal [data-fld="yn"] select') ? [...document.querySelectorAll('#modal [data-fld="yn"] option')].map(o => o.value) : null, lvl:[...document.querySelectorAll('#modal [data-fld="lvl"] option')].map(o => o.textContent)}));
  check('the window shows the list with both chosen (a, c), the drop-down by what it shows (台北, 高雄), Yes / No as a choice, the radio options 1 2 3', JSON.stringify(m.langs) === '["a","c"]' && m.city.includes('台北') && m.city.includes('高雄') && m.yn && m.yn.includes('Yes') && m.yn.includes('No') && ['1', '2', '3'].every(k => m.lvl.includes(k)), m); }
await toasts(); await press('套用'); await win.waitForTimeout(2500);
check('套用 with nothing changed: no change made (no undo step)', await undoN() === 0, await toasts());

// one text field changed: nothing else touched, no failure on the Chinese list
await Ev(() => { window.__pdfapp.actions.fillForm(); }); await win.waitForTimeout(1200);
await set('#modal [data-fld="name"] input', 'Lee'); await press('套用'); await win.waitForTimeout(3500);
{ const t = await toasts(), d = await nowDoc(), f = d.getForm();
  check('only the name changed: filled, one undo step, no failure', await undoN() === 1 && f.getTextField('name').getText() === 'Lee' && !t.some(x => /失敗/.test(x)), t);
  check('…the list keeps both chosen, the drop-down still has nothing chosen', JSON.stringify(f.getOptionList('langs').getSelected()) === '["a","c"]' && !f.getDropdown('city2').acroField.dict.get(PDFName.of('V')), {langs:f.getOptionList('langs').getSelected()}); }

// the drop-down set to 台北: stored as TPE, shown as 台北, not made editable
await Ev(() => { window.__pdfapp.actions.fillForm(); }); await win.waitForTimeout(1200);
await set('#modal [data-fld="city2"] select', 'TPE'); await set('#modal [data-fld="langs"] select', ['b']); await press('套用'); await win.waitForTimeout(3500);
{ const t = await toasts(), d = await nowDoc(), f = d.getForm(), dd = f.getDropdown('city2'), v = dd.acroField.dict.get(PDFName.of('V'));
  const w = dd.acroField.getWidgets()[0], ap0 = w.getNormalAppearance(), ap = ap0 instanceof PDFRef ? d.context.lookup(ap0) : ap0, txt = ap ? Buffer.from(decodePDFRawStream(ap).decode()).toString('latin1') : '';
  check('台北 chosen: stored as TPE, the drop-down not made editable', v && v.decodeText() === 'TPE' && !dd.isEditable(), {v:v && v.decodeText(), edit:dd.isEditable(), t});
  check('…its look shows 台北 (not the letters TPE)', ap && !/TPE/.test(txt) && txt.length > 0, txt.slice(0, 200));
  check('the list set to b alone', JSON.stringify(f.getOptionList('langs').getSelected()) === '["b"]', f.getOptionList('langs').getSelected()); }

// on the page: the No box of the Yes / No pair; the second radio button
await Ev(() => window.__pdfapp.setTool('select')); await win.waitForTimeout(600);
{ const p = await at(128, 842 - 568); await win.mouse.click(p.x, p.y); await win.waitForTimeout(3000); }
{ const d = await nowDoc(), f = d.getForm(), ws = f.getCheckBox('yn').acroField.getWidgets(), v = f.getCheckBox('yn').acroField.dict.get(PDFName.of('V'));
  check('the No box clicked: No ticked, Yes not', String(v) === '/No' && String(ws[0].getAppearanceState()) === '/Off' && String(ws[1].getAppearanceState()) === '/No', {v:String(v), as:ws.map(w => String(w.getAppearanceState()))}); }
{ const p = await at(108, 842 - 488); await win.mouse.click(p.x, p.y); await win.waitForTimeout(3000); }
{ const d = await nowDoc(), f = d.getForm(); check('the second radio button clicked: option 2', f.getRadioGroup('lvl').getSelected() === '2', f.getRadioGroup('lvl').getSelected()); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
