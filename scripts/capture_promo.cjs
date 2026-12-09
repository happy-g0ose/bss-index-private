// Capture 1920x1080 screenshots of the local site for the promo video.
// Uses Chrome headless over the DevTools protocol, so no npm packages needed.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(__dirname, '..', 'promo');
const PORT = 9333;
fs.mkdirSync(OUT, { recursive: true });

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bss-promo-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + profile,
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1920,1080',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + PORT + '/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('chrome did not start');
}

async function main() {
  const url = await wsUrl();
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));

  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    return r.result ? r.result.value : undefined;
  };

  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    console.log('shot', name);
  };

  const clickText = async (text) =>
    evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)}); if(b){b.click();return true;} return false; })()`);

  await send('Page.navigate', { url: 'http://localhost:4173/' });
  await sleep(3500);
  await shot('01-home.png');

  await clickText('Stickers');
  await sleep(1600);
  await shot('02-catalog.png');

  await clickText('Compare');
  await sleep(900);

  const addItem = async (query) => {
    await evalJs(`(() => {
      const panel = document.querySelector('.fixed.inset-0.z-50');
      const input = panel && panel.querySelector('input');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(query)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(700);
    return evalJs(`(() => {
      const panel = document.querySelector('.fixed.inset-0.z-50');
      const rows = panel ? [...panel.querySelectorAll('button')].filter(b => b.querySelector('img') && b.textContent.includes('★')) : [];
      if (!rows.length) return false;
      rows[0].click();
      return true;
    })()`);
  };

  await addItem('bee cub');
  await addItem('star cub');
  await addItem('ticket voucher');
  await sleep(1200);
  console.log('compare:', await evalJs(`(() => { const p=document.querySelector('.fixed.inset-0.z-50'); const s=p&&p.querySelector('svg[viewBox="0 0 760 300"]'); return JSON.stringify({ chart: !!s, paths: s?[...s.querySelectorAll('path')].map(x=>x.getAttribute('stroke')):[] }); })()`));

  // Hover the middle of the chart so the tooltip is visible in the frame.
  const box = await evalJs(`(() => { const s=document.querySelector('svg[viewBox="0 0 760 300"]'); if(!s) return null; const r=s.getBoundingClientRect(); return {x:r.left+r.width*0.55,y:r.top+r.height*0.45}; })()`);
  if (box) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(box.x), y: Math.round(box.y) });
    await sleep(600);
  }
  await shot('03-compare.png');

  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(600);

  await clickText('Calculator');
  await sleep(1500);
  await shot('04-calc-empty.png');

  // Seed a real trade through the same localStorage keys the app reads on
  // boot: Star Cub + 2 Ticket Vouchers against one Bee Cub (a clear win).
  await evalJs(`(() => {
    localStorage.setItem('bss-trade-sideA', JSON.stringify(['star-cub-0','ticket-voucher-0','ticket-voucher-0']));
    localStorage.setItem('bss-trade-sideB', JSON.stringify(['bee-cub-0']));
    return true;
  })()`);
  await send('Page.navigate', { url: 'http://localhost:4173/' });
  await sleep(3000);
  await clickText('Calculator');
  await sleep(1800);
  console.log('calc:', await evalJs(`(() => { const main=document.querySelector('main'); return JSON.stringify({ text: main?main.innerText.replace(/\\s+/g,' ').slice(0,260):'' }); })()`));
  await shot('05-calc-trade.png');

  await send('Page.navigate', { url: 'http://localhost:4173/item/star-cub/' });
  await sleep(3000);
  await shot('06-item.png');

  ws.close();
  chrome.kill();
  console.log('done ->', OUT);
}

main().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
