/**
 * Checks the landing pages (/ and /ru/).
 *
 * Both homes carry a crawlable static block (h1, price table, internal links)
 * outside #app. The block is marked hidden so the SPA below it is the only
 * thing visitors see.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

let failed = 0;
function check(label, ok, detail = '') {
  console.log((ok ? '  OK    ' : '  FAIL  ') + label + (detail ? '   ' + detail : ''));
  if (!ok) failed++;
}

for (const [rel, isEn] of [
  ['dist/index.html', true],
  ['dist/ru/index.html', false],
]) {
  const file = path.join(ROOT, rel);
  console.log('=== ' + rel + ' ===');
  if (!fs.existsSync(file)) {
    check('file exists', false);
    continue;
  }
  const h = fs.readFileSync(file, 'utf8');

  // --- what both pages must have ---
  check('has a title', /<title>[^<]+<\/title>/.test(h));
  check('has a description', /name="description" content="[^"]+"/.test(h));
  check('has canonical', /<link rel="canonical"/.test(h));
  check('has hreflang alternates', (h.match(/hreflang/g) || []).length >= 3);
  check('has Open Graph tags', (h.match(/property="og:/g) || []).length >= 4);
  check('has the app mount point', /<div id="app"><\/div>/.test(h));
  check('theme boot script present', /bss_theme/.test(h));
  check('module script present', /<script type="module"/.test(h));
  check('stylesheet present', /<link rel="stylesheet"[^>]*assets\/[^"]*\.css"/.test(h));

  const ld = h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  check('has JSON-LD', !!ld);
  if (ld) {
    let parsed = null;
    try {
      parsed = JSON.parse(ld[1]);
    } catch (e) {
      check('JSON-LD parses', false, e.message);
    }
    if (parsed) {
      check('JSON-LD parses', true);
      const types = (parsed['@graph'] || [parsed]).map((n) => n['@type']);
      check('JSON-LD has WebSite', types.includes('WebSite'), types.join(', '));
      check('JSON-LD has ItemList', types.includes('ItemList'));
    }
  }

  // The static SEO block: crawlable in raw HTML, hidden from visitors, and
  // outside #app so React never wipes it.
  const prefix = isEn ? '' : '/ru';
  check('has the static block', /<!--bss-static-->/.test(h));
  check('static block is hidden from visitors', /<div id="bss-static" hidden>/.test(h));
  check('static block sits outside #app', h.indexOf('<main class="wrap">') < h.indexOf('<div id="app">'));
  check('static block sits before #app', h.indexOf('<main class="wrap">') > 0 && h.indexOf('<main class="wrap">') < h.indexOf('<div id="app">'));
  const h1 = (h.match(/<h1[^>]*>([^<]*)/) || [])[1];
  check('has an h1', !!h1, h1 || '');
  const links = [...h.matchAll(/<a\s[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  check('has internal links', links.filter((u) => u.startsWith('/')).length > 0);
  check('links to the item index', links.some((u) => u === prefix + '/items/'));
  check('links to the API', links.some((u) => u === '/api/'));
  check('links to item pages', links.filter((u) => new RegExp('^' + prefix + '/item/[^/]+/$').test(u)).length >= 20);
  check('totals leave beequips out', /excluding beequips|без биквипов/.test(h));
  console.log('');
}

console.log(failed ? failed + ' CHECKS FAILED' : 'ALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
