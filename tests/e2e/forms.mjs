// 填寫表單 (簽名 ▾ → 填寫表單, or a field clicked on the page): a PDF's own form fields filled in — text (Chinese too:
// written with 思源黑體), check boxes, radio buttons, drop-down lists. One undo step; the file itself not changed; the
// values are the form's own (another PDF reader shows and reads them), each field's look made again.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFDict, PDFRef, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica), form = doc.getForm();
const p1 = doc.addPage([595, 842]), p2 = doc.addPage([595, 842]);
p1.drawText('Application', {x:60, y:780, size:20, font:f});
form.createTextField('name').addToPage(p1, {x:60, y:700, width:240, height:28});
const memo = form.createTextField('memo'); memo.enableMultiline(); memo.addToPage(p1, {x:60, y:560, width:300, height:100});
form.createCheckBox('agree').addToPage(p1, {x:60, y:500, width:18, height:18});
const size = form.createRadioGroup('size'); for (const [k, x] of [['S', 60], ['M', 100], ['L', 140]]) size.addOptionToPage(k, p1, {x, y:450, width:16, height:16});
const city = form.createDropdown('city'); city.addOptions(['Taipei', 'Taichung', 'Kaohsiung']); city.addToPage(p1, {x:60, y:380, width:160, height:24});
const ro = form.createTextField('fixed'); ro.setText('cannot change'); ro.enableReadOnly(); ro.addToPage(p1, {x:300, y:380, width:160, height:24});
form.createTextField('p2note').addToPage(p2, {x:60, y:700, width:240, height:28});
const file = path.join(TMP, '申請表.pdf'); fs.writeFileSync(file, await doc.save());
const before = fs.readFileSync(file);

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 2), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(400);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
// each field's value as pdf.js reads it now (its widgets, not the parent entry pdf.js lists first): a radio group's chosen
// option, a check box's 'Off' or its own value
const values = () => Ev(async () => { const o = await window.__pdfapp.S.pdf.getFieldObjects(), out = {};
  for (const [k, l] of Object.entries(o || {})) { const ws = l.filter(x => x.type); if (!ws.length) continue;
    out[k] = ws[0].type === 'radiobutton' ? (ws.find(x => x.value && x.value !== 'Off') || {}).value || 'Off' : ws[0].value ?? ''; }
  return out; });
const nowBytes = async () => Buffer.from(await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }), 'base64');
const at = (i, x, y) => Ev(({i, x, y}) => { const a = window.__pdfapp, r = a.S.els[i].getBoundingClientRect(); return {x:r.left + x * a.S.scale, y:r.top + y * a.S.scale}; }, {i, x, y});

check('簽名 ▾ has 填寫表單', await Ev(() => window.__pdfapp.menuItems('sign').some(x => /表單/.test(x))), await Ev(() => window.__pdfapp.menuItems('sign')));
await Ev(() => { window.__pdfapp.actions.fillForm(); }); await win.waitForTimeout(800);
{ const m = await Ev(() => ({title:document.querySelector('#modal .mh').textContent, rows:[...document.querySelectorAll('#modal [data-fld]')].map(r => r.dataset.fld), ro:!!document.querySelector('#modal [data-fld="fixed"] :disabled')}));
  check('the window 填寫表單 lists the fields (both pages), a read-only one not to be changed', m.title === '填寫表單' && ['name', 'memo', 'agree', 'size', 'city', 'fixed', 'p2note'].every(k => m.rows.includes(k)) && m.ro, m); }
await set('#modal [data-fld="name"] input', '王小明');
await set('#modal [data-fld="memo"] textarea', '第一行\nsecond line');
await set('#modal [data-fld="agree"] input', true);
await Ev(() => { const el = document.querySelector('#modal [data-fld="size"] select'); el.value = [...el.options].find(o => o.textContent === 'M').value; el.dispatchEvent(new Event('change', {bubbles:true})); });   // (the option shown as M)
await set('#modal [data-fld="city"] select', 'Taichung');
await press('套用'); await win.waitForTimeout(3500);
{ const v = await values();
  check('the values are in the form now: text (Chinese), multi-line, check box, radio, drop-down', v.name === '王小明' && v.memo === '第一行\nsecond line' && v.agree !== 'Off' && v.agree && v.size === '1' &&   /* (pdf.js reads a radio group by its buttons' own names: the second one, M) */ v.city === 'Taichung' && v.fixed === 'cannot change', v); }
check('one undo step; the file itself not changed', await Ev(() => window.__pdfapp.S.undo.length) === 1 && fs.readFileSync(file).equals(before));
{ const d = await PDFDocument.load(await nowBytes()), fm = d.getForm(), w = fm.getTextField('name').acroField.getWidgets()[0], ap0 = w.getNormalAppearance(), ap = ap0 instanceof PDFRef ? d.context.lookup(ap0) : ap0;
  const fonts = ap && ap.dict ? ap.dict.lookup(PDFName.of('Resources'), PDFDict).lookup(PDFName.of('Font'), PDFDict) : null;
  const names = fonts ? fonts.keys().map(k => String(fonts.lookup(k).lookup(PDFName.of('BaseFont')))) : [];
  check('…the name field\'s look made again, with a font that has the Chinese', names.length > 0 && !names.some(n => /Helvetica/.test(n)), names);
  check('…as another reader sees it: pdf-lib reads the same values', fm.getTextField('name').getText() === '王小明' && fm.getCheckBox('agree').isChecked() && fm.getRadioGroup('size').getSelected() === 'M' && fm.getDropdown('city').getSelected()[0] === 'Taichung'); }
// the drawn page shows the name (the field's look, not the window)
{ const px = await Ev(async () => { const pg = window.__pdfapp.S.pages[0], vp = pg.page.getViewport({scale:2}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pg.page.render({canvasContext:c.getContext('2d'), viewport:vp, annotationMode:pdfjsLib.AnnotationMode.ENABLE}).promise;
    const d = c.getContext('2d').getImageData(60 * 2, (842 - 728) * 2, 240 * 2, 28 * 2).data; let dark = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 100) dark++; return dark; });
  check('the page shows the text written in the field', px > 50, px); }

// on the page: a check box clicked turns over at once; a text field clicked opens the window at it
await Ev(() => window.__pdfapp.setTool('select')); await win.waitForTimeout(300);
{ const p = await at(0, 69, 842 - 509); await win.mouse.click(p.x, p.y); await win.waitForTimeout(3000); }
check('a check box clicked on the page: unticked (one more undo step)', (await values()).agree === 'Off' && await Ev(() => window.__pdfapp.S.undo.length) === 2, await values());
await Ev(() => window.__pdfapp.goPage(1)); await win.waitForTimeout(1500);
{ const p = await at(1, 150, 842 - 714); await win.mouse.click(p.x, p.y); await win.waitForTimeout(1000); }
{ const m = await Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, focus:(document.activeElement.closest('[data-fld]') || {}).dataset?.fld} : null);
  check('a text field clicked on the page: 填寫表單 opens at that field', !!m && m.title === '填寫表單' && m.focus === 'p2note', m); }
await Ev(() => { document.activeElement.value = '第二頁'; document.activeElement.dispatchEvent(new Event('input', {bubbles:true})); });
await win.keyboard.press('Enter'); await win.waitForTimeout(3500);
check('…Enter: filled in', (await values()).p2note === '第二頁', await values());
await win.keyboard.press('Control+z'); await win.waitForTimeout(3000);
check('undo: as it was before', (await values()).p2note === '' || (await values()).p2note == null, await values());

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
