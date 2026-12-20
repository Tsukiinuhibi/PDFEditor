// Point PDFE_TEST_FONTS at an unpacked usr/share/fonts tree to run on a host without these families.
import { ROOT } from './_env.mjs';
import fs from 'fs';
import path from 'path';
import fontkit from '@pdf-lib/fontkit';
const local = path.join(ROOT, 'dist/fonts-qa/usr/share/fonts');
export const fontRoot = process.env.PDFE_TEST_FONTS || (fs.existsSync(local) ? local : '/usr/share/fonts');

export async function useFixtureFonts(win){
  if (fontRoot === '/usr/share/fonts') return;
  await win.waitForFunction(() => !!window.__pdfapp);
  const files = ['opentype/inter/Inter-Regular.otf', 'truetype/wqy/wqy-zenhei.ttc',
    ...['Sans', 'Serif', 'SansMono'].flatMap(n => ['', '-Bold'].map(b => 'truetype/dejavu/DejaVu' + n + b + '.ttf')),
    ...['Sans', 'Serif', 'Mono', 'SansNarrow'].flatMap(n => ['Regular','Bold'].map(b => 'truetype/liberation/Liberation' + n + '-' + b + '.ttf'))];
  const data = files.map(file => {
    const raw = fs.readFileSync(path.join(fontRoot, file)), font = fontkit.create(raw);
    return {base64:raw.toString('base64'), faces:(font.fonts || [font]).map(({familyName:family, postscriptName, fullName}) =>
      ({family, postscriptName, fullName, style:file.includes('-Bold') ? 'Bold' : 'Regular'}))};
  });
  // Load the actual font bytes for canvas rendering and for the application's OpenType analyser.
  await win.evaluate(async data => {
    const catalog = [];
    await window.__pdfapp.fontReady();
    for (const {base64, faces} of data) {
      const raw = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      for (const face of faces) {
        const ff = new FontFace(face.family, faces.length > 1 ? window.__pdfapp.sfntFromCollection(raw, face.postscriptName) : raw, {weight:face.style === 'Bold' ? '700' : '400'});
        try { document.fonts.add(await ff.load()); } catch (e) { throw Error(face.fullName + ': ' + e.message); }
        catalog.push({...face, blob:async () => new Blob([raw])});
      }
    }
    window.queryLocalFonts = async () => catalog;
    await window.__pdfapp.fontCatReload();
  }, data);
}
