import { launch, TMP } from './_env.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const {app,pdf} = await launch('reading.pdf');
const original = fs.readFileSync(pdf);
try {
  const w=await app.firstWindow();
  w.setDefaultTimeout(16000);
  w.on('pageerror',e=>console.log('PAGEERR',e.message));
  await w.waitForFunction(()=>window.__pdfapp?.S.pages.length===4);
  // Exercise the queue without playing audio or changing the computer volume.
  await w.evaluate(()=>{
    const s=window.speechSynthesis;
    s.getVoices=()=>[{voiceURI:'remote',name:'線上',localService:false},{voiceURI:'test',name:'本機',localService:true,lang:'zh-TW'}];
    window.SpeechSynthesisUtterance=class { constructor(t){this.text=t;} };
    s.speak=u=>window.spoken=u;
    s.pause=()=>window.held=true; s.resume=()=>window.held=false; s.cancel=()=>window.stopped=true;
    window.__pdfapp.actions.readAloud();
  });
  await w.click('[data-read]');
  await w.waitForFunction(()=>window.spoken);
  assert.deepEqual(await w.evaluate(()=>[spoken.text.includes('Sample Report'),spoken.voice.voiceURI]),[true,'test']);
  await w.evaluate(()=>spoken.onboundary({charIndex:0,charLength:6}));
  assert.equal(await w.textContent('#modal mark'),'Sample');
  await w.click('[data-pause]'); assert(await w.evaluate(()=>window.held));
  await w.click('[data-pause]'); assert(!await w.evaluate(()=>window.held));
  await w.click('[data-stop]'); assert(await w.evaluate(()=>window.stopped));
  await w.click('#modal .mf button');
  console.log('local voice, text, pause, resume, stop');
  const choose = async (action,file) => {
    await w.evaluate(a=>{window.task=window.__pdfapp.actions[a]();},action);
    await w.setInputFiles('#modal input[type=file]',file);
    await w.click('#modal .pri'); await w.evaluate(()=>window.task);
  };
  const png = await w.evaluate(()=>{
    const c=document.createElement('canvas'); c.width=240; c.height=100;
    const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,240,100);
    g.fillStyle='navy'; g.fillRect(40,30,150,10); g.fillRect(40,30,10,40);
    return c.toDataURL().split(',')[1];
  });
  const sig=path.join(TMP,'sig.png'); fs.writeFileSync(sig,Buffer.from(png,'base64'));
  await choose('signatureImage',sig);
  assert.deepEqual(await w.evaluate(async()=>{
    const img=new Image(); img.src=window.__pdfapp.S.sigImg; await img.decode();
    const g=document.createElement('canvas').getContext('2d');g.drawImage(img,0,0);
    return [img.width,g.getImageData(50,24,1,1).data[3],g.getImageData(7,7,1,1).data[3]];
  }),[162,0,255]);
  const put=async (tool,n)=>{
    if (tool==='checkmark') {
      await w.keyboard.press('Control+Shift+k');
      assert.equal(await w.evaluate(()=>window.__pdfapp.S.tool),'checkmark');
    } else await w.evaluate(t=>window.__pdfapp.setTool(t),tool);
    const p=await w.locator('.page').first().boundingBox();
    await w.mouse.click(p.x+155,p.y+145+n*32);
    await w.waitForFunction(n=>window.__pdfapp.S.undo.length===n,n);
    await w.waitForFunction(()=>!document.querySelector('#busy.show'));
  };
  await put('signature',1);
  await put('checkmark',2);
  assert(await w.evaluate(async()=> (await window.__pdfapp.getAnns(0)).some(a=>a.subtype==='Ink')));
  await w.evaluate(()=>window.__pdfapp.actions.undo());
  assert(!await w.evaluate(async()=> (await window.__pdfapp.getAnns(0)).some(a=>a.subtype==='Ink')));
  console.log('transparent signature, placement, checkmark, undo');
  for (const [ext,s] of [['txt','繁體中文內容\n'.repeat(70)],['md','# 繁體中文內容\n- **第一項**'],['html','<h1>繁體中文內容</h1><script>window.unsafe=true</script><p>測試</p>']]) {
    const f=path.join(TMP,'sample.'+ext);fs.writeFileSync(f,s);
    await choose('textPdf',f);
    const r=await w.evaluate(async()=>{
      const S=window.__pdfapp.S;
      return {text:(await S.pages[0].page.getTextContent()).items.map(t=>t.str).join(''),pages:S.pages.length,dirty:S.dirty,unsafe:!!window.unsafe};
    });
    assert.match(r.text,/繁體中文內容/); assert(!r.unsafe && r.dirty && !r.text.includes('unsafe'));
    if (ext==='txt') assert(r.pages>=2);
    console.log(ext,r.pages,r.text.slice(0,25));
  }
  assert.deepEqual(fs.readFileSync(pdf),original);
} finally { await app.evaluate(({app})=>app.exit(0)).catch(()=>{}); }
