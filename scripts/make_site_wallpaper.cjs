// Capture the real site sticker wall (public/sticker-wall.js) as a seamless
// live wallpaper: 2560x1440, 24 fps, 20 s. Uses a virtual clock + rAF queue so
// frames are deterministic while images load normally over localhost preview.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const OUT = path.join(__dirname, '..', 'poster');
const PORT = 9342, FPS = 24, DUR = 20, W = 2560, H = 1440;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bss-wall-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-device-scale-factor=1',
  '--window-size=' + W + ',' + H, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/list'); const list = await r.json(); const page = list.find((t) => t.type === 'page'); if (page) return page.webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not start');
}
(async () => {
  const url = await wsUrl();
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const mid = ++id; pending.set(mid, { resolve, reject }); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJs = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  // Virtual clock: sticker-wall drives everything from performance.now() + rAF.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__vt = 0; window.__rafQ = [];
    performance.now = function () { return window.__vt; };
    window.requestAnimationFrame = function (cb) { window.__rafQ.push(cb); return window.__rafQ.length; };
    window.cancelAnimationFrame = function () {};
    window.__setT = function (t) {
      window.__vt = t;
      var q = window.__rafQ; window.__rafQ = [];
      for (var i = 0; i < q.length; i++) q[i](window.__vt);
      return window.__rafQ.length;
    };
  ` });
  await send('Page.navigate', { url: 'http://localhost:4173/_wall.html' });
  await sleep(1500);
  const total = await evalJs('fetch("/stickers/files.json").then(r=>r.json()).then(a=>a.length)');
  console.log('files', total);
  for (let i = 0; i < 60; i++) {
    const n = await evalJs('performance.getEntriesByType("resource").filter(e=>e.name.endsWith(".webp")).length');
    if (n >= total) break;
    await sleep(500);
  }
  await sleep(2500);
  const info = await evalJs('(function(){var c=document.querySelector("#root canvas"); return JSON.stringify({w:c&&c.width,h:c&&c.height,ready:document.getElementById("root").classList.contains("is-ready")});})()');
  console.log('canvas', info);
  // Start loop at vt=0, jump to 6 s (hold phase, all stickers in), then capture 20 s.
  await evalJs('window.__setT(0)');
  const startMs = 6000;
  const outFile = path.join(OUT, 'BSS_Index_live_wall_2560x1440.mp4');
  // static PNG first
  await evalJs('window.__setT(' + startMs + ')');
  const png = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 }, fromSurface: true });
  fs.writeFileSync(path.join(OUT, 'BSS_Index_live_wall_2560x1440.png'), Buffer.from(png.data, 'base64'));
  // seamlessness check: frame at start vs start+20s
  const seam = await evalJs('(function(){window.__setT(' + startMs + ');var a=document.querySelector("#root canvas").toDataURL();window.__setT(' + (startMs + DUR * 1000) + ');var b=document.querySelector("#root canvas").toDataURL();window.__setT(' + startMs + ');return a===b;})()');
  console.log('seamless_t0_eq_tT', seam);
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = FPS * DUR;
  for (let i = 0; i < frames; i++) {
    const t = startMs + (i / FPS) * 1000;
    const data = await evalJs('(function(){window.__setT(' + t.toFixed(2) + ');return document.querySelector("#root canvas").toDataURL("image/jpeg",0.93).slice(23);})()');
    const buf = Buffer.from(data, 'base64');
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 48 === 0) console.log('frame', i, '/', frames);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  console.log('mp4 done', fs.statSync(outFile).size);
  ws.close(); chrome.kill(); process.exit(0);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
