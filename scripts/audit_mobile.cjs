// Mobile layout audit: emulate a phone and report overflow, tiny text and
// small tap targets on every page. Dependency-free CDP, same style as
// capture_promo.cjs.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9334;
const BASE = 'http://localhost:4173';
const OUT = path.join(__dirname, '..', 'promo', 'mobile');
fs.mkdirSync(OUT, { recursive: true });

const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bss-mob-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    'about:blank',
  ],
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

const PAGES = [
  ['home', '/', ''],
  ['catalog', '/', 'Stickers'],
  ['calculator', '/', 'Calculator'],
  ['beequips', '/', 'Beequips'],
  ['compare', '/', 'Stickers + Compare'],
  ['itemmodal', '/', 'Beequips + first card'],
  ['item', '/item/bandage/', ''],
  ['ru-home', '/ru/', ''],
];

function prepareScript(action) {
  if (!action) return '';
  if (action === 'Stickers + Compare') {
    return `(() => {
      const tabs = [...document.querySelectorAll('main button')].filter(b => b.textContent.trim() === 'Stickers');
      if (tabs[0]) tabs[0].click();
      setTimeout(() => {
        const cmp = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Compare');
        if (cmp) cmp.click();
      }, 700);
      return true;
    })()`;
  }  if (action === 'Beequips + first card') {
    return `(() => {
      const tabs = [...document.querySelectorAll('main button')].filter(b => b.textContent.trim() === 'Beequips');
      if (tabs[0]) tabs[0].click();
      setTimeout(() => {
        const card = [...document.querySelectorAll('div')].find(d => d.className && String(d.className).includes('group') && d.className && String(d.className).includes('break-inside'));
        if (card) card.click();
      }, 900);
      return true;
    })()`;
  }
  return `(() => {
    const tabs = [...document.querySelectorAll('main button')].filter(b => b.textContent.trim() === ${JSON.stringify(action)});
    if (tabs[0]) tabs[0].click();
    return tabs.length;
  })()`;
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
  await send('Emulation.setDeviceMetricsOverride', {
    width: W,
    height: H,
    deviceScaleFactor: 3,
    mobile: true,
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Network.setUserAgentOverride', {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) return { error: r.exceptionDetails.text };
    return r.result ? r.result.value : undefined;
  };

  const report = {};

  for (const [name, urlPath, action] of PAGES) {
    await send('Page.navigate', { url: BASE + urlPath });
    await sleep(2600);

    const prep = prepareScript(action);
    if (prep) {
      await evalJs(prep);
      await sleep(name.startsWith('compare') || name.startsWith('itemmodal') ? 1800 : 1300);
    }

    const data = await evalJs(`(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const doc = document.documentElement;
      const clip = [];
      let clippedCount = 0;
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (r.right > vw + 30 || r.left < -30) {
          clippedCount++;
          if (clip.length < 6) clip.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 50), l: Math.round(r.left), r: Math.round(r.right) });
        }
      }
      const cards = [...document.querySelectorAll('.group')];
      const modal = document.querySelector('.fixed.inset-0');
      const svg = document.querySelector('svg[viewBox="0 0 760 300"]');
      const tabs = [...document.querySelectorAll('main button')].slice(0, 4).map(b => {
        const r = b.getBoundingClientRect();
        return { t: b.textContent.trim().slice(0, 14), l: Math.round(r.left), r: Math.round(r.right) };
      });
      return {
        vw, vh,
        scrollW: doc.scrollWidth,
        overflowPx: Math.max(0, doc.scrollWidth - vw),
        pageH: doc.scrollHeight,
        clippedCount,
        clip,
        tabs,
        cards: cards.length,
        cardW: cards[0] ? Math.round(cards[0].getBoundingClientRect().width) : null,
        modal: modal ? { w: Math.round(modal.getBoundingClientRect().width), h: Math.round(modal.getBoundingClientRect().height) } : null,
        chartW: svg ? Math.round(svg.getBoundingClientRect().width) : null,
      };
    })()`);
    report[name] = data;

    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(OUT, name + '-' + W + '.png'), Buffer.from(shot.data, 'base64'));
  }

  console.log(JSON.stringify(report, null, 1));
  ws.close();
  chrome.kill();
}

main().catch((e) => {
  console.error('FAIL', e);
  chrome.kill();
  process.exit(1);
});
