// Phone-width checks for the comparison modal and the catalog "Show more"
// batching. Dependency-free CDP.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9335;
const BASE = 'http://localhost:4173';
const OUT = path.join(__dirname, '..', 'promo', 'mobile');
fs.mkdirSync(OUT, { recursive: true });

const W = Number(process.env.W || 393);
const H = Number(process.env.H || 844);

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bss-chk-'));
const chrome = spawn(
  CHROME,
  ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--no-first-run', '--hide-scrollbars', 'about:blank'],
  { stdio: 'ignore' }
);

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
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) return { error: r.exceptionDetails.text };
    return r.result ? r.result.value : undefined;
  };

  const shot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(OUT, name + '-' + W + '.png'), Buffer.from(s.data, 'base64'));
  };

  const clickText = (text) =>
    evalJs(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(text)}); if (b) { b.click(); return true; } return false; })()`);

  await send('Page.navigate', { url: BASE + '/' });
  await sleep(2800);

  // Catalog batching
  await clickText('Stickers');
  await sleep(1400);
  const before = await evalJs(`(() => ({ cards: document.querySelectorAll('.group').length, pageH: document.documentElement.scrollHeight }))()`);
  const moreBtn = await evalJs(`(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('Show more'));
    if (!b) return null;
    const r = b.getBoundingClientRect();
    b.click();
    return { h: Math.round(r.height), label: b.textContent.trim() };
  })()`);
  await sleep(900);
  const after = await evalJs(`(() => ({ cards: document.querySelectorAll('.group').length, pageH: document.documentElement.scrollHeight }))()`);

  // Compare modal with three items
  await evalJs(`(() => { window.scrollTo(0, 0); const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Compare'); if(b) b.click(); return true; })()`);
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
    await sleep(650);
    return evalJs(`(() => {
      const panel = document.querySelector('.fixed.inset-0.z-50');
      const rows = panel ? [...panel.querySelectorAll('button')].filter(b => b.querySelector('img') && b.textContent.includes('\\u2605')) : [];
      if (!rows.length) return false;
      rows[0].click();
      return true;
    })()`);
  };

  const a1 = await addItem('bee cub');
  const a2 = await addItem('star cub');
  const a3 = await addItem('ticket voucher');
  await sleep(800);

  const chart = await evalJs(`(() => {
    const panel = document.querySelector('.fixed.inset-0.z-50');
    if (!panel) return { open: false };
    const inner = panel.querySelector('.relative.w-full.max-w-5xl');
    const svg = panel.querySelector('svg[viewBox="0 0 760 300"]');
    const label = panel.querySelector('.chart-label-lg');
    const tipBefore = panel.querySelector('.pointer-events-none.absolute.top-2');
    let tipRect = null;
    if (svg) {
      const r = svg.getBoundingClientRect();
      svg.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width * 0.62, clientY: r.top + r.height * 0.5 }));
    }
    return {
      open: true,
      panel: inner ? { w: Math.round(inner.getBoundingClientRect().width), h: Math.round(inner.getBoundingClientRect().height) } : null,
      chart: svg ? { w: Math.round(svg.getBoundingClientRect().width), h: Math.round(svg.getBoundingClientRect().height) } : null,
      labelFont: label ? getComputedStyle(label).fontSize : null,
      paths: panel.querySelectorAll('svg[viewBox="0 0 760 300"] path').length,
      slots: panel.querySelectorAll('input').length,
      tip: tipBefore ? tipBefore.textContent.trim() : null,
    };
  })()`);

  await sleep(400);
  const tipPos = await evalJs(`(() => {
    const t = document.querySelector('.fixed.inset-0.z-50 .pointer-events-none.absolute.top-2');
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), w: Math.round(r.width), vw: window.innerWidth };
  })()`);

  await shot('compare-open');

  // Item detail modal on a card tap (fresh page so no overlay is open)
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(2600);
  await clickText('Stickers');
  await sleep(1400);
  const cardOpen = await evalJs(`(() => {
    const card = document.querySelector('.group');
    if (!card) return false;
    card.click();
    return true;
  })()`);
  await sleep(1100);
  const itemModal = await evalJs(`(() => {
    const panel = [...document.querySelectorAll('.fixed.inset-0')].find(p => p.querySelector('.max-w-3xl'));
    if (!panel) return { open: false };
    const box = panel.querySelector('.max-w-3xl');
    const scroll = panel.querySelector('.flex-1.overflow-y-auto');
    const label = panel.querySelector('.chart-label-md');
    const h2 = panel.querySelector('h2, h3');
    return {
      open: true,
      panelW: Math.round(panel.getBoundingClientRect().width),
      panelH: Math.round(panel.getBoundingClientRect().height),
      box: { w: Math.round(box.getBoundingClientRect().width), h: Math.round(box.getBoundingClientRect().height) },
      boxOverflowX: box.scrollWidth - box.clientWidth,
      scroll: scroll ? { h: Math.round(scroll.clientHeight), sh: Math.round(scroll.scrollHeight) } : null,
      labelFont: label ? getComputedStyle(label).fontSize : null,
      title: h2 ? h2.textContent.trim().slice(0, 40) : null,
      buttons: [...panel.querySelectorAll('button')].slice(0, 6).map(b => b.textContent.trim().slice(0, 18)),
    };
  })()`);
  await shot('itemmodal-open');

  console.log(JSON.stringify({ before, moreBtn, after, added: [a1, a2, a3], chart, tipPos, cardOpen, itemModal }, null, 1));
  ws.close();
  chrome.kill();
}

main().catch((e) => {
  console.error('FAIL', e);
  chrome.kill();
  process.exit(1);
});
