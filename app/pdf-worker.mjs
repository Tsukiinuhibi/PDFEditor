// pdf.js's worker (it reads the PDF and decodes its pictures), with the browser's own JPEG decoder made usable: pdf.js
// leaves it off in Chromium because that decoder turns a picture by its Exif orientation, which a PDF reader must not
// do (the PDF says how a picture is placed). Here the Exif segments are taken out of the JPEG first, and colours are not
// converted (as pdf.js's own decoder does), so the picture comes out as pdf.js would draw it — about five times faster
// for a large photo. Used as pdf.js's workerSrc (index.html, with isImageDecoderSupported) and inside the render worker.
import '../node_modules/pdfjs-dist/build/pdf.worker.min.mjs';

import { stripExif } from './jpeg.mjs';
export { stripExif };

const Native = globalThis.ImageDecoder;
globalThis.__pdfeNativeJpeg = 0;   // (how many pictures went to the browser's decoder: the render worker reports it)
if (typeof Native === 'function') {
  globalThis.ImageDecoder = class extends Native {
    constructor(init){
      if (init && init.type === 'image/jpeg' && init.data) {
        const data = init.data instanceof Uint8Array ? init.data : ArrayBuffer.isView(init.data) ? new Uint8Array(init.data.buffer, init.data.byteOffset, init.data.byteLength) : init.data instanceof ArrayBuffer ? new Uint8Array(init.data) : init.data;
        init = {...init, data:stripExif(data), colorSpaceConversion:'none'};
        globalThis.__pdfeNativeJpeg++;
      }
      super(init);
    }
    static isTypeSupported(t){ return Native.isTypeSupported(t); }
  };
}
