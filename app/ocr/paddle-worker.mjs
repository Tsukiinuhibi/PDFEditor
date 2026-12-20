// Local PP-OCRv5 mobile inference. One job at a time, no runtime downloads or page data outside the worker.
import {reviewAmounts,isIdentifier} from './amounts.mjs';
import * as ort from '../../node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs';

let models;
async function local(path) {
  const r = await fetch(new URL(path, import.meta.url));
  if (!r.ok) throw Error('無法讀取程式內建的辨識檔案');
  return new Uint8Array(await r.arrayBuffer());
}

async function init() {
  ort.env.logLevel = 'error';
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = await local('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm');
  const session = async name => ort.InferenceSession.create(await local('ppocr/' + name + '.onnx'), {executionProviders:['wasm'], logSeverityLevel:3});
  const keys = JSON.parse(new TextDecoder().decode(await local('ppocr/dict.json')));
  return {det:await session('det'), rec:await session('rec'), keys:['', ...keys, ' ']};
}

// BGR channels, NCHW. The detector uses ImageNet normalization, the recognizer uses [-1,1] with zero right padding.
async function run(model, canvas, detection) {
  const {width:w, height:h} = canvas, stride = detection ? w : Math.max(w, 320), size = stride * h;
  const pixels = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const v = new Float32Array(3 * size);
  for (let c = 0; c < 3; c++) {
    const mean = detection ? [.485, .456, .406][c] : .5, std = detection ? [.229, .224, .225][c] : .5;
    for (let y = 0, k = 2 - c; y < h; y++) {
      const off = c * size + y * stride;
      for (let x = 0; x < w; x++, k += 4) v[off + x] = (pixels[k] / 255 - mean) / std;
    }
  }
  const input = new ort.Tensor('float32', v, [1, 3, h, stride]);
  try { return (await model.run({[model.inputNames[0]]:input}))[model.outputNames[0]]; }
  finally { input.dispose(); }
}

// Flood-fill the DB probability map, fitting a baseline through each component's second moments.
// Expand the shrunken text mask in its own coordinate system before mapping back to the original scan.
function regions(prob, w, h, sx, sy, vert) {
  const seen = new Uint8Array(w * h), queue = new Int32Array(w * h), boxes = [];
  for (let i = 0; i < prob.length && boxes.length < 1000; i++) {
    if (prob[i] < .3 || seen[i]) continue;
    let n = 1, xs = 0, ys = 0, xx = 0, xy = 0, yy = 0, score = 0;
    queue[0] = i; seen[i] = 1;
    for (let j = 0; j < n; j++) {
      const k = queue[j], x = k % w, y = Math.floor(k / w);
      xs += x; ys += y; xx += x*x; xy += x*y; yy += y*y; score += prob[k];
      for (let v = Math.max(0,y-1); v <= Math.min(h-1,y+1); v++) {
        for (let u = Math.max(0,x-1); u <= Math.min(w-1,x+1); u++) {
          const a = v*w + u;
          if (!seen[a] && prob[a] >= .3) { seen[a] = 1; queue[n++] = a; }
        }
      }
    }
    if (n < 9 || score/n < .6) continue;
    const dx = xx - xs*xs/n, dy = yy - ys*ys/n;
    const slope = !vert && dx > 3*dy ? (xy - xs*ys/n)/dx : 0;
    const m = Math.abs(slope) < .01 || Math.abs(slope) > .2 ? 0 : slope;
    let l = w, r = 0, t = h*2, b = -h;
    for (let j = 0; j < n; j++) {
      const k = queue[j], x = k % w, y = Math.floor(k/w) - m * (x - xs/n);
      l = Math.min(l,x); r = Math.max(r,x+1); t = Math.min(t,y); b = Math.max(b,y+1);
    }
    const a = r-l, d = b-t;
    if (Math.min(a,d) < 3) continue;
    const pad = 1.5*a*d/(2*(a+d));
    const x0 = Math.max(0,l-pad), x1 = Math.min(w,r+pad);
    const y0 = t-pad + m*(x0-xs/n), y1 = b+pad + m*(x0-xs/n);
    boxes.push({x0:x0*sx, y0:Math.max(0,y0)*sy, x1:x1*sx, y1:Math.min(h,y1)*sy, slope:m*sy/sx});
  }
  return boxes;
}
function ordered(boxes, vert) {
  // Group boxes on the same baseline before sorting fragments along the reading direction.
  const cross = b => vert ? -(b.x0+b.x1)/2 : (b.y0+b.y1)/2;
  const span = b => vert ? b.x1-b.x0 : b.y1-b.y0;
  const rows = [];
  for (const box of boxes.sort((a,b) => cross(a)-cross(b))) {
    const row = rows.at(-1);
    if (row && Math.abs(cross(row[0])-cross(box)) < .45*Math.min(span(row[0]),span(box))) row.push(box);
    else rows.push([box]);
  }
  for (const row of rows) row.sort((a,b) => vert ? a.y0-b.y0 : a.x0-b.x0);
  // A wide, consistent gutter separating two blocks of prose. Short tabular cells
  // and irregular rows keep the usual row-major order.
  if (!vert && rows.length >= 3 && rows.every(row => row.length === 2) &&
      rows.every(([a,b]) => [a,b].every((c,i) => c.x1-c.x0 >= 4*span(c) &&
        Math.abs(rows[0][i].x0-c.x0) <= span(c)) && b.x0-a.x1 > 2*Math.max(span(a),span(b)))) {
    return rows.map(row => row[0]).concat(rows.map(row => row[1]));
  }
  return rows.flat();
}

async function detect(det, image, quick, vert, limit = quick ? 960 : 1280) {
  const scale = Math.min(1, limit / Math.max(image.width,image.height));
  const aligned = n => Math.max(32, Math.round(n*scale/32)*32);
  const w = aligned(image.width), h = aligned(image.height);
  const c = new OffscreenCanvas(w,h);
  c.getContext('2d').drawImage(image,0,0,w,h);
  const out = await run(det,c,true);
  try {
    if (out.data.length !== w*h) throw Error('偵測結果尺寸不符');
    return regions(out.data,w,h,image.width/w,image.height/h,vert);
  } finally { out.dispose(); }
}

// Greedy CTC decoding. Character positions are estimates from the time steps, not glyph outlines.
function decode({data, dims}, keys, box, vert, width) {
  const [,steps,count] = dims;
  if (count !== keys.length) throw Error('文字辨識字典與模型不符');
  const tokens = [];
  let last = 0, sum = 0;
  for (let t = 0; t < steps; t++) {
    const off = t*count;
    let k = 0;
    for (let j = 1; j < count; j++) if (data[off+j] > data[off+k]) k = j;
    if (k && k !== last) {
      const confidence = 100 * data[off+k];
      tokens.push({text:keys[k], confidence, pos:(t+.5)/steps*Math.max(320,width)/width});
      sum += confidence;
    }
    last = k;
  }
  // Only pair existing parentheses. Leave Latin text and numeric ranges intact.
  const opens = [];
  for (const [i,t] of tokens.entries()) {
    if (t.text === '(' || t.text === '（') opens.push(i);
    if ((t.text !== ')' && t.text !== '）') || !opens.length) continue;
    const j = opens.pop(), inside = tokens.slice(j+1,i).map(v => v.text).join('').trim();
    const paired = tokens[j].text === '（' || t.text === '）';
    let before = j-1;
    while (before >= 0 && !tokens[before].text.trim()) before--;
    if (/\p{Script=Han}/u.test(inside) && (paired ||
        (/^\p{Script=Han}/u.test(inside) && /\p{Script=Han}/u.test(tokens[before]?.text)))) {
      tokens[j].text = '（'; t.text = '）';
    }
  }
  const text = tokens.map(t => t.text).join('').trim(), confidence = sum / tokens.length;
  if (!text || confidence < 50) return null;
  const {x0,y0,x1,y1,slope} = box, w = x1-x0, h = y1-y0;
  const cut = n => n <= 0 ? 0 : n >= tokens.length ? 1 : Math.min(1,(tokens[n-1].pos+tokens[n].pos)/2);
  const words = [];
  let word = null;
  for (let n = 0; n < tokens.length; n++) {
    const {text,confidence} = tokens[n];
    if (!text.trim()) { word = null; continue; }
    const a = cut(n), b = cut(n+1), dy = w*slope*(a+b)/2;
    const bbox = vert ? {x0,x1,y0:y0+h*a,y1:y0+h*b} : {x0:x0+w*a,x1:x0+w*b,y0:y0+dy,y1:y1+dy};
    if (!word) {
      word = {text:'',bbox:{...bbox},symbols:[]};
      words.push(word);
    }
    word.text += text;
    word.bbox[vert ? 'y1' : 'x1'] = vert ? bbox.y1 : bbox.x1;
    word.symbols.push({text,confidence,bbox});
  }
  return {text,confidence,words,bbox:{x0,x1,y0,y1},baseline:{x0,x1,y0:y1-h*.2,y1:y1-h*.2+w*slope}};
}

async function recognize({rec,keys}, image, box, vert, placement = box, filter) {
  const {x0,y0,x1,y1,slope} = box, w = x1-x0, h = y1-y0;
  const rotate = vert && h > 1.5*w;
  const width = Math.max(1, Math.min(2048, Math.ceil(48*(rotate ? h/w : w/h))));
  const crop = new OffscreenCanvas(width,48), g = crop.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0,0,width,48);
  if (rotate) g.setTransform(0,-48/w,width/h,0,0,48);
  else g.setTransform(width/w,-slope*48/h,0,48/h,0,0);
  if (filter === 'contrast') g.filter = 'contrast(175%)';
  g.drawImage(image,-x0,-y0);
  if (filter === 'sharp') sharpen(g,width);
  const out = await run(rec,crop,false);
  try { return decode(out,keys,placement,vert,width); }
  finally { out.dispose(); }
}

// Detector padding can clip small strokes. In careful mode, retry ambiguous lines
// with more headroom. Preserve the original coordinates and never infer a symbol
// from the surrounding text or choose a shorter result merely for higher confidence.
async function readLine(models, image, box, vert, quick) {
  const first = await recognize(models,image,box,vert);
  if (!first || quick || vert) return first;
  const chars = line => line.words.flatMap(w => w.symbols);
  const symbols = chars(first), min = Math.min(...symbols.map(t => t.confidence));
  if (min >= 85 && first.confidence >= 92) return first;
  const pad = (box.y1-box.y0)*.08;
  const wider = {...box, y0:Math.max(0,box.y0-pad), y1:Math.min(image.height,box.y1+pad)};
  const next = await recognize(models,image,wider,vert,box);
  if (!next || next.confidence <= first.confidence) return first;
  const other = chars(next);
  // A small gain on two uncertain readings is not enough to replace a glyph.
  const stronger = (t,i) => {
    if (t.text === symbols[i].text) return true;
    // A second whole-line reading alone must not turn a digit into currency.
    // Leave this decision to reviewAmounts, which also inspects the strokes.
    if (symbols[i].text === '5' && t.text === '$') return false;
    return t.confidence >= 75 && t.confidence > symbols[i].confidence;
  };
  return other.length === symbols.length && other.every((t,i) => t.confidence >= min && stronger(t,i)) ? next : first;
}

// DB can stop at the last large glyph even when there is a small mark after it.
// Inspect a narrow strip at a fixed scale. Require a compact cluster of ink,
// separated from the previous glyph, and stop before a neighbouring column.
function trailingInk(image, box, boxes) {
  const {x0,x1,y0,y1,slope} = box, h = y1-y0, y = y0+(x1-x0)*slope;
  if (h < 10 || x1-x0 < 1.5*h || image.width-x1 < .15*h) return null;
  let edge = Math.min(image.width,x1+h*1.1);
  for (const b of boxes) {
    if (b !== box && b.x0 >= x1 && b.x0 < edge && b.y0 < y+h && b.y1 > y) edge = b.x0;
  }
  if (edge-x1 < .15*h) return null;
  // The original right edge maps to column 24. Leave a little more than
  // one line height of context for the recognizer, but not for hit testing.
  const c = new OffscreenCanvas(64,32), g = c.getContext('2d'), k = 32/h;
  g.setTransform(k,-slope*k,0,k,24,0);
  g.drawImage(image,-x1,-y);
  const pixels = g.getImageData(0,0,64,32).data, gray = new Uint8Array(64*32);
  for (let i=0; i<gray.length; i++) {
    const j = i*4;
    gray[i] = pixels[j+3] ? (pixels[j]+2*pixels[j+1]+pixels[j+2])/4 : 255;
  }
  const bg = gray.slice().sort()[gray.length/2];
  let start = 0, top = 32, bottom = 0, count = 0;
  const limit = Math.floor(24+(edge-x1)*k);
  for (let x=0; x<=limit; x++) {
    let hits = 0;
    if (x < limit) for (let r=1; r<31; r++) {
      if (Math.abs(gray[r*64+x]-bg) < 60) continue;
      if (!count) start = x;
      count++; hits++;
      top = Math.min(top,r); bottom = Math.max(bottom,r);
    }
    if (!hits && count) {
      const w = x-start, height = bottom-top+1;
      if (start >= 2 && start <= 44 && x >= 17 && w >= 2 && w <= 16 &&
          height >= 3 && height <= 17 && count >= 8 && top >= 2 && bottom <= 29) {
        return {...box,x1:edge,inkRight:Math.min(edge,x1+Math.max(0,x-24+3)/k)};
      }
      count = bottom = 0; top = 32;
    }
  }
  return null;
}

// Strengthen small strokes lost to interpolation or JPEG compression. Work
// only on the 48-pixel recognition strip, never on the original page.
function sharpen(g, width) {
  const patch = g.getImageData(0,0,width,48), d = patch.data;
  const gray = new Float32Array(width*48);
  for (let i=0; i<gray.length; i++) gray[i] = (d[4*i]+2*d[4*i+1]+d[4*i+2])/4;
  for (let y=2; y<46; y++) for (let x=2; x<width-2; x++) {
    const i = y*width+x, c = gray[i];
    const avg = (gray[i-2]+gray[i+2]+gray[i-2*width]+gray[i+2*width])/4;
    d[4*i] = d[4*i+1] = d[4*i+2] = c+(c-avg)*.6;
  }
  g.putImageData(patch,0,0);
}

const glyphs = line => line.words.flatMap(w => w.symbols);
const han = ch => /\p{Script=Han}/u.test(ch);
const foldMark = ch => /[，：；！？（）]/.test(ch) ? ch.normalize('NFKC') : ch;

// A missing mark leaves unusually wide boxes on both sides of a gap. Reread
// only suspicious lines, and require the recognizer to agree on the rest.
async function readMarks(models, image, box, line, boxes) {
  if (!line) return line;
  const h = box.y1-box.y0, base = glyphs(line);
  const gap = i => i > 0 && i < base.length && han(base[i-1].text) && han(base[i].text) &&
    base[i].bbox.x1-base[i-1].bbox.x0 > 1.95*h;
  const gaps = base.some((_,i) => gap(i));
  const compact = line.text.replace(/\s/g,'');
  const amount = /S\d+[,.]\d{2,3}(?!\d)/.test(compact);
  const percent = /\d[:：]\d+[%％]/.test(compact);
  const closed = /[。！？!?.,;:，；：]$/.test(line.text);
  if (closed && !gaps && !amount && !percent) return line;
  const wider = trailingInk(image,box,boxes);
  if (!wider && !gaps && !amount && !percent) return line;
  const area = wider || box;
  const retry = (extra,filter) => {
    const pad = h*extra;
    return recognize(models,image,{...area,y0:Math.max(0,box.y0-pad),y1:Math.min(image.height,box.y1+pad)},false,area,filter);
  };
  const modes = [];
  if (percent) modes.push([0,'contrast']);
  if (amount) modes.push([.08]);
  if (gaps) modes.push([.08,'sharp']);
  if (wider && !closed) {
    if (!percent) modes.push([0,'contrast']);
    modes.push([0]);
  }
  for (const mode of modes) {
    const next = await retry(...mode);
    if (!next) continue;
    const other = glyphs(next);
    let i = 0, recovered = false, numeric = -1;
    for (const [j,t] of other.entries()) {
      if (i < base.length && foldMark(t.text) === foldMark(base[i].text)) { i++; continue; }
      if (wider && !closed && i === base.length && j === other.length-1 &&
          t.confidence >= 50 && /^[。！？，、；：!?.,;:]$/.test(t.text)) {
        recovered = true;
      } else if (gap(i) && han(other[j-1]?.text) && han(other[j+1]?.text) && t.confidence >= 60 && /^[、，：；]$/.test(t.text)) {
        recovered = true;
      } else if (amount && numeric < 0 && base[i]?.text === 'S' && t.text === '$' && t.confidence >= 80) {
        numeric = j; i++;
      } else if (percent && numeric < 0 && /[:：]/.test(base[i]?.text) && t.text === '.' &&
                 t.confidence >= 90 && t.confidence > base[i].confidence) {
        numeric = j; i++;
      } else { i = -1; break; }
    }
    if (i !== base.length) continue;
    if (numeric >= 0) {
      // Protect identifiers and times. A symbol within a number needs both
      // a matching format and a second reading at a different crop height.
      const mark = other[numeric].text, money = mark === '$';
      if (money && isIdentifier(other.slice(0,numeric).map(t => t.text).join(''))) continue;
      const tail = other.slice(numeric+1).map(t => t.text).join('');
      if (money ? !/^\d+[,.]\d{2,3}(?!\d)/.test(tail) :
          (!/\d/.test(other[numeric-1]?.text) || !/^\d+[%％]/.test(tail))) continue;
      const check = money ? await retry(.04) : await retry(.08,'contrast');
      if (!check || check.text.replace(/\D/g,'') !== next.text.replace(/\D/g,'')) continue;
      const confirm = glyphs(check)[numeric];
      if (!confirm || confirm.text !== mark || confirm.confidence < (money ? 60 : 90)) continue;
      recovered = true;
    }
    if (recovered) {
      if (wider) {
        const last = other.at(-1).bbox;
        const right = Math.min(last.x1,Math.max(wider.inkRight,last.x0+h*.1));
        next.bbox.x1 = next.words.at(-1).bbox.x1 = last.x1 = right;
        next.baseline.y1 += box.slope*(right-next.baseline.x1);
        next.baseline.x1 = right;
      }
      return next;
    }
  }
  return line;
}

self.onmessage = async ({data:{image,quick,vert,auto,margin}}) => {
  try {
    models ||= await init();
    postMessage({progress:.1});
    let boxes = await detect(models.det,image,quick,vert);
    // At scan resolution, oversized lettering can exceed the detector's receptive
    // field. Retry a wide selection at heading scale if only tiny fragments survived.
    if (margin && !vert && image.width > image.height && image.height >= 320 &&
        boxes.every(b => b.y1-b.y0 < image.height*.12 && b.x1-b.x0 < image.width*.12)) {
      const small = await detect(models.det,image,quick,false,Math.min(640,128*image.width/image.height));
      if (small.some(b => b.y1-b.y0 > image.height*.4)) boxes = small;
    }
    // A tall selection may contain several horizontal lines. Prefer their shapes to the outer frame.
    if (auto && boxes.length) vert = boxes.filter(b => b.y1-b.y0 > 1.5*(b.x1-b.x0)).length > boxes.length/2;
    boxes = ordered(boxes,vert);
    // Keep punctuation at the same scale as its column. An isolated vertical
    // full stop enlarged to fill the recognizer crop looks like a letter or digit.
    if (vert) {
      for (let i = boxes.length-1; i > 0; i--) {
        const a = boxes[i-1], b = boxes[i], w = a.x1-a.x0;
        if (a.y1-a.y0 > 1.5*w && b.y0 >= a.y1-w*.1 && b.y0-a.y1 < w*.5 &&
            b.x0 >= a.x0 && b.x1 <= a.x1 && b.y1-b.y0 < w*.8) {
          a.y1 = Math.min(image.height,(b.y0+b.y1+w)/2);
          boxes.splice(i,1);
        }
      }
    } else {
      for (let i = boxes.length-1; i > 0; i--) {
        const a = boxes[i-1], b = boxes[i], h = a.y1-a.y0;
        if (b.x0-a.x1 < h*.45 && b.x0 > a.x0 && b.x1-b.x0 < h && b.y0 >= a.y0-h*.1 && b.y1 <= a.y1+h*.25) {
          a.x1 = Math.max(a.x1,b.x1); boxes.splice(i,1);
        }
      }
    }
    // A tightly selected single line already has a reliable boundary. Keep punctuation
    // at the edges even when the probability mask ends at the last large glyph.
    if (margin && !vert && boxes.length === 1) {
      const box = boxes[0], h = image.height - margin*2, w = image.width - margin*2;
      if (!box.slope && w > 2*h && box.y1-box.y0 > h*.65 && box.x1-box.x0 > w*.75) {
        box.x0 = Math.min(box.x0,margin); box.x1 = Math.max(box.x1,image.width-margin);
      }
    }
    const lines = [];
    postMessage({progress:.4});
    for (const [i,box] of boxes.entries()) {
      // A single vertical strip selected in horizontal mode still needs rotation
      // for recognition. Return one horizontal row per glyph at its original y.
      const stacked = !vert && box.y1-box.y0 > 1.5*(box.x1-box.x0);
      let line = await readLine(models,image,box,vert || stacked,quick);
      if (!quick && !vert && !stacked) {
        line = await readMarks(models,image,box,line,boxes);
        await reviewAmounts(image,box,line,crop => recognize(models,image,crop,false));
      }
      if (line && stacked) {
        for (const {symbols} of line.words) for (const symbol of symbols) {
          const {bbox,text,confidence} = symbol, {x0,x1,y0,y1} = bbox, y = y1-(y1-y0)*.2;
          lines.push({text,confidence,bbox,words:[{text,bbox,symbols:[symbol]}],baseline:{x0,x1,y0:y,y1:y}});
        }
      } else if (line) lines.push(line);
      postMessage({progress:.4+.6*(i+1)/boxes.length});
    }
    postMessage({lines,vert});
  } catch (err) {
    console.error(err);
    postMessage({error:'PP-OCRv5 mobile 無法完成辨識，請重試或切換至 Tesseract。'});
  } finally { image.close(); }
};
