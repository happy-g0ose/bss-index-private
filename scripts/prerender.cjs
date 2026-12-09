/**
 * Post-build SEO prerender + sitemap generator.
 *
 * The app is a client-side rendered SPA: Google fetches one empty <div id="app">.
 * This script copies the built index.html into a real static page per item,
 * injecting item-specific <title>, meta description, Open Graph tags and
 * JSON-LD structured data so crawlers get actual content.
 *
 * Run automatically after `vite build` (see package.json).
 * Safe to delete: the app works exactly the same without it.
 */
const fs = require('fs');
const path = require('path');
const { getCategoryStyles } = require('./lib/category-styles.cjs');
const { buildIndexPage } = require('./lib/item-index-page.cjs');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ITEMS_SRC = path.join(ROOT, 'bot', 'items.json');

// Canonical origin. Override with SITE_ORIGIN env var at build time.
const SITE_ORIGIN = (process.env.SITE_ORIGIN || 'https://bss-index.vercel.app').replace(/\/$/, '');

const DEMAND_EN = {
  'Хайп': 'Hype',
  'Высокий': 'High',
  'Средний': 'Average',
  'Низкий': 'Low',
};

const CATEGORY_EN = {
  'Все': 'All',
  'Скины на куба': 'Cub Skins',
  'Скины на каба': 'Cub Skins',
  'Скины на улей': 'Hive Skins',
  'Ваучеры': 'Vouchers',
  'Стикеры пчел': 'Bee Stickers',
  'Стикеры медведей': 'Bear Stickers',
  'Стикеры мобов': 'Mob Stickers',
  'Искусство': 'Art',
  'Драгоценности': 'Gems',
  'Иконки нектара': 'Nectar Icons',
  'Цветы': 'Flowers',
  'Грибы': 'Mushrooms',
  'Листья': 'Leaves',
  'Инструменты': 'Tools',
  'Марки': 'Stamps',
  'Стикеры Пчелождества': 'Beesmas Stickers',
  'Разное': 'Misc',
  'Звездные знаки': 'Star Signs',
  'Стикеры полей': 'Field Stickers',
  'Биквипы': 'Beequips',
};

/** Transliterate a Cyrillic item name into a stable URL slug. */
const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

function slugify(str) {
  return String(str)
    .toLowerCase()
    .split('')
    .map((ch) => (ch in TRANSLIT ? TRANSLIT[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item';
}

/** Escape text for safe interpolation into HTML. */
function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes roll / group text and turns the "{HB}" placeholder (Hive Bonus) into
 * a small yellow mark, matching the React RollText component.
 */
function hb(str) {
  return esc(str).replace(/\{HB\}/g, '<span class="hb">HB</span>');
}

function escJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

/** Format a value for display: 12345 -> "12.3k", 9.75 -> "9.75". */
function fmtValue(v) {
  if (typeof v !== 'number' || !isFinite(v) || v === 0) return '—';
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Number(v.toFixed(2)));
}

/**
 * "0.03 – 0.05", but just "0.05" when the source has no lower bound. A missing
 * low used to render as "— – 0.05", which reads like broken data on the page.
 */
function valueRangeOf(low, high) {
  const lo = Number(low) || 0;
  const hi = Number(high) || 0;
  if (!hi || lo === hi) return '';
  return lo > 0 ? `${fmtValue(lo)} – ${fmtValue(hi)}` : fmtValue(hi);
}

function buildSeoFields(item, lang) {
  const en = lang === 'en';
  const isBeequip = item.category === 'Биквипы';
  const displayName = item.name;
  const categoryRu = item.category;
  const categoryEn = CATEGORY_EN[item.category] || item.category;
  const demandRu = item.demand;
  const demandEn = DEMAND_EN[item.demand] || item.demand;

  const title = en
    ? isBeequip
      ? `${item.englishName} — beequip value & rolls in Bee Swarm Simulator`
      : `${item.englishName} — price in Bee Swarm Simulator (${item.value > 0 ? fmtValue(item.value) : 'TBD'}★)`
    : isBeequip
      ? `${displayName} — цена и роллы биквипа Bee Swarm Simulator`
      : `${displayName} — цена в Bee Swarm Simulator`;

  const range = valueRangeOf(item.valueLow, item.valueHigh);
  let description;
  if (en) {
    description = isBeequip
      ? `${item.englishName}: ${fmtValue(item.value)}★${range ? ` (${range})` : ''}. Demand: ${demandEn}. Category: ${categoryEn}.`
      : `${item.englishName}: ${fmtValue(item.value)}★${range ? ` (${range})` : ''}. Demand: ${demandEn}. Category: ${categoryEn}.`;
  } else {
    description = isBeequip
      ? `${displayName}: ${fmtValue(item.value)}★${range ? ` (${range})` : ''}. Спрос: ${demandRu}. Категория: ${categoryRu}.`
      : `${displayName}: ${fmtValue(item.value)}★${range ? ` (${range})` : ''}. Спрос: ${demandRu}. Категория: ${categoryRu}.`;
  }

  const keywords = en
    ? [item.englishName, item.name, 'Bee Swarm Simulator', 'BSS', isBeequip ? 'beequip value' : 'sticker price', categoryEn, isBeequip ? 'beequip rolls' : 'sticker prices', 'value list']
        .filter(Boolean)
        .filter((v, i, a) => a.indexOf(v) === i)
        .join(', ')
    : [displayName, item.englishName, 'Bee Swarm Simulator', 'BSS', isBeequip ? 'биквип цена' : 'стикер цена', categoryRu, ...(isBeequip ? ['биквипы'] : ['стикеры', 'цены'])]
        .filter(Boolean)
        .filter((v, i, a) => a.indexOf(v) === i)
        .join(', ');

  return {
    lang,
    en,
    title,
    description,
    keywords,
    isBeequip,
    displayName,
    categoryRu,
    categoryEn,
    category: en ? categoryEn : categoryRu,
    demandRu,
    demandEn,
    demand: en ? demandEn : demandRu,
    stability: en ? ({ 'Растет': 'Rising', 'Падает': 'Falling', 'Стабильно': 'Stable' }[item.stability] || item.stability) : item.stability,
    valueLowText: range ? `${range}★` : '',
  };
}

/** Build JSON-LD structured data for an item page. */
function buildJsonLd(item, url, seo) {
  const isBeequip = item.category === 'Биквипы';

  const payload = {
    '@context': 'https://schema.org',
    '@type': isBeequip ? 'Product' : 'Product',
    name: item.name,
    alternateName: item.englishName,
    description: seo.description,
    image: item.image ? [item.image] : undefined,
    category: seo.categoryEn,
    url,
    brand: { '@type': 'Brand', name: 'Bee Swarm Simulator' },
  };

  if (item.value > 0) {
    payload.offers = {
      '@type': 'AggregateOffer',
      priceCurrency: 'BSS',
      lowPrice: item.valueLow > 0 ? item.valueLow : item.value,
      highPrice: item.valueHigh > 0 ? item.valueHigh : item.value,
      offerCount: isBeequip ? countRolls(item) : 1,
      availability: 'https://schema.org/InStock',
    };
  }

  payload.additionalProperty = [
    { '@type': 'PropertyValue', name: 'Спрос / Demand', value: seo.demandEn },
  ];

  return payload;
}

/**
 * Catmull-Rom spline rendered as cubic Béziers — the same curve the in-app
 * modal uses, so the server-rendered chart and the React chart agree.
 *
 * Points are [x, y] pairs already in viewBox space. Nothing is interpolated
 * into the data: the snapshots stay exactly where they are, only the segment
 * between two of them is drawn as a curve instead of a straight line.
 */
function smoothPath(points, tension = 0.18) {
  if (!points.length) return '';
  if (points.length < 3) {
    return 'M ' + points.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L ');
  }
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) * tension;
    const c1y = p1[1] + (p2[1] - p0[1]) * tension;
    const c2x = p2[0] - (p3[0] - p1[0]) * tension;
    const c2y = p2[1] - (p3[1] - p1[1]) * tension;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Round axis ticks to 1 / 2 / 2.5 / 5 x 10^n so the labels read as 200 / 400 /
 * 600 instead of whatever the padded data bounds happen to be.
 */
function axisTicks(lo, hi, target = 3) {
  const span = hi - lo || 1;
  const raw = span / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = 10 * mag;
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * mag >= raw) { step = m * mag; break; }
  }
  const build = (s) => {
    const ticks = [];
    for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) ticks.push(Number(v.toFixed(6)));
    return ticks;
  };
  let ticks = build(step);
  if (ticks.length < 2) ticks = build(step / 2);
  return ticks.length >= 2 ? ticks : [lo, hi];
}

function countRolls(item) {
  if (!Array.isArray(item.beequipData)) return 0;
  return item.beequipData.reduce((sum, g) => sum + (Array.isArray(g.rolls) ? g.rolls.length : 0), 0);
}

/** Render the visible, indexable body content for an item page. */
function renderBody(item, seo, url, altUrl, related, selectedRoll) {
  const isBeequip = item.category === 'Биквипы';
  const en = seo.en;

  // Value history as a tiny week-by-week table
  const history = Array.isArray(item.historicalPrices) ? item.historicalPrices : [];
  const dates = Array.isArray(item.historicalDates) ? item.historicalDates : [];

  // Server-rendered price chart: plain SVG, no script, so crawlers see the
  // same picture a visitor does. Every label stays in HTML around the SVG,
  // because the chart is stretched with preserveAspectRatio="none" and that
  // would stretch any <text> inside it too.
  let chartBlock = '';
  if (history.length >= 2) {
    const CW = 720;
    const CH = 190;
    const cPadT = 10;
    const cPadB = 10;
    const cPlotH = CH - cPadT - cPadB;
    const cMin = Math.min(...history);
    const cMax = Math.max(...history);
    const cSpan = cMax - cMin || 10;
    const cLo = Math.max(0, cMin - cSpan * 0.08);
    const cHi = cMax + cSpan * 0.08;
    const cRange = cHi - cLo || 10;
    const cx = (i) => (i * CW) / Math.max(1, history.length - 1);
    const cy = (v) => cPadT + cPlotH - ((v - cLo) / cRange) * cPlotH;
    const cPoints = history.map((v, i) => [cx(i), cy(v)]);
    const cLine = smoothPath(cPoints);
    const cLast = cPoints[cPoints.length - 1];
    const cTicks = axisTicks(cLo, cHi, 3.5);
    const cGrid = cTicks
      .map((v) => {
        const y = cy(v).toFixed(1);
        return `<line x1="0" y1="${y}" x2="${CW}" y2="${y}" stroke="rgba(255,255,255,.07)" stroke-width="1" stroke-dasharray="2 5" />`;
      })
      .join('');
    const cVert = [0, 1 / 3, 2 / 3, 1]
      .map((f) => {
        const x = (CW * f).toFixed(1);
        return `<line x1="${x}" y1="${cPadT}" x2="${x}" y2="${cPadT + cPlotH}" stroke="rgba(255,255,255,.04)" stroke-width="1" />`;
      })
      .join('');
    const cYLabels = cTicks.slice().reverse().map((v) => `<span>${esc(v === 0 ? '0' : fmtValue(v))}</span>`).join('');
    const cIdx = dates.length
      ? [0, Math.floor((dates.length - 1) / 3), Math.floor(((dates.length - 1) * 2) / 3), dates.length - 1]
      : [];
    const cXLabels = cIdx.map((i) => `<span>${esc(dates[i].split('-').reverse().join('.'))}</span>`).join('');
    const cSpanText = dates.length
      ? `${dates[0].split('-').reverse().join('.')} – ${dates[dates.length - 1].split('-').reverse().join('.')}`
      : '';
    // The line takes the item's own colour, so every page has its own accent
    // instead of 330 identical amber charts.
    const cStroke = (getCategoryStyles(item.category) || {}).hexColor || '#fbbf24';
    // Everything the hover tooltip needs, in viewBox units so the script only
    // has to convert to CSS pixels at read time.
    const cData = JSON.stringify({
      dates,
      labels: history.map((v) => fmtValue(v)),
      points: cPoints.map((q) => [Number(q[0].toFixed(2)), Number(q[1].toFixed(2))]),
    });
    chartBlock = `
      <section class="card chart-card">
        <div class="chart-head">
          <h2>${en ? 'Price history' : 'Динамика цены'}</h2>
          <span class="chart-span">${esc(cSpanText)}</span>
        </div>
        <div class="chartwrap">
          <div class="yaxis">${cYLabels}</div>
          <div class="chartbox">
            <svg class="chart" viewBox="0 0 ${CW} ${CH}" preserveAspectRatio="none" role="img"
                 aria-label="${esc(en ? 'Price history chart' : 'График динамики цены')}">
              ${cVert}
              ${cGrid}
              <line class="chart-guide" x1="0" y1="${cPadT}" x2="0" y2="${cPadT + cPlotH}"
                    stroke="rgba(255,255,255,.22)" stroke-width="1" stroke-dasharray="3 5"
                    vector-effect="non-scaling-stroke" />
              <path d="${cLine}" fill="none" stroke="${cStroke}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
              <circle cx="${cLast[0].toFixed(1)}" cy="${cLast[1].toFixed(1)}" r="4" fill="${cStroke}" />
              <circle class="chart-dot" cx="0" cy="0" r="5" fill="${cStroke}" stroke="#050506" stroke-width="2" />
            </svg>
            <div class="chart-tip" hidden>
              <span class="tip-d"></span>
              <b class="tip-v"></b>
            </div>
            <script type="application/json" class="chart-data">${cData}</script>
          </div>
        </div>
        <div class="xaxis">${cXLabels}</div>
      </section>`;
  }

  let historyBlock = '';
  if (history.length > 0) {
    // Newest first: a value list is read from "now" backwards. The full table
    // sits behind a native <details>, so the page stays short without hiding
    // anything from a crawler — no script is involved.
    // A bare date/value pair leaves half the row empty and says nothing about
    // direction. The third cell carries the move against the previous snapshot,
    // computed from the source values — nothing is estimated.
    const deltaFor = (v, i) => {
      const prev = i > 0 ? history[i - 1] : null;
      if (!prev) return '<span class="delta flat">—</span>';
      const pct = ((v - prev) / prev) * 100;
      if (!Number.isFinite(pct) || Math.abs(pct) < 0.05) return '<span class="delta flat">0%</span>';
      const sign = pct > 0 ? '+' : '';
      const cls = pct > 0 ? 'up' : 'down';
      const arrow = pct > 0 ? '↗' : '↘';
      return `<span class="delta ${cls}">${arrow} ${sign}${pct.toFixed(1)}%</span>`;
    };
    const rowFor = (v, i) => {
      const d = dates[i]
        ? dates[i].split('-').reverse().join(en ? '-' : '.')
        : `${en ? 'Snapshot' : 'снимок'} ${i + 1}`;
      return `<tr><td>${esc(d)}</td><td>${esc(fmtValue(v))}★</td><td class="num">${deltaFor(v, i)}</td></tr>`;
    };
    const recentCount = Math.min(8, history.length);
    const recentRows = [];
    for (let i = history.length - 1; i >= history.length - recentCount; i -= 1) {
      recentRows.push(rowFor(history[i], i));
    }
    const headRow = `<thead><tr><th>${en ? 'Date' : 'Дата'}</th><th>${en ? 'Price' : 'Цена'}</th><th class="num">${en ? 'Change' : 'Изм.'}</th></tr></thead>`;
    const allRows = history.map((v, i) => rowFor(v, i)).reverse().join('');
    historyBlock = `
      <section class="card">
        <h2>${en ? 'Recent snapshots' : 'Последние снимки'}</h2>
        <table>${headRow}<tbody>${recentRows.join('')}</tbody></table>
        ${history.length > recentCount
          ? `<details class="more"><summary>${en ? `Show all ${history.length} snapshots` : `Показать все ${history.length} снимков`}</summary><table>${headRow}<tbody>${allRows}</tbody></table></details>`
          : ''}
      </section>`;
  }

  let rollsBlock = '';
  if (isBeequip && Array.isArray(item.beequipData)) {
    const groups = item.beequipData
      .map((g) => {
        const rolls = (g.rolls || [])
          .map(
            (r) => {
              const rollSlug = slugify(r.rollName);
              const rollUrl = `${en ? '/' : '/ru/'}item/${slugify(item.englishName || item.id || item.name)}/${rollSlug}/`;
              const isSelected = selectedRoll && selectedRoll.rollName === r.rollName;
              const copyBtn = `<button class="copy-link" data-url="${esc(rollUrl)}" data-text="${en ? 'Copy' : 'Копировать'}" data-copied="${en ? 'Copied!' : 'Скопировано!'}" title="${en ? 'Copy link' : 'Скопировать ссылку'}">${en ? 'Copy' : 'Копировать'}</button>`;
              return `<tr${isSelected ? ' style="background: rgba(245, 158, 11, .15)"' : ''}><td><a href="${esc(rollUrl)}">${hb(r.rollName)}</a> ${copyBtn}</td><td>${esc(fmtValue(r.value))}${r.isFloor ? '+' : ''}★</td><td>${
                r.valueLow !== r.valueHigh
                  ? `${esc(fmtValue(r.valueLow))}–${esc(fmtValue(r.valueHigh))}★`
                  : ''
              }</td><td>${esc(en ? DEMAND_EN[r.demand] || r.demand : r.demand)}</td></tr>`
            }
          )
          .join('');
        return `
          <section class="card">
            <h2>${hb(g.groupName)}</h2>
            <table><thead><tr><th>${en ? 'Roll' : 'Ролл'}</th><th>${en ? 'Price' : 'Цена'}</th><th>${en ? 'Range' : 'Диапазон'}</th><th>${en ? 'Demand' : 'Спрос'}</th></tr></thead><tbody>${rolls}</tbody></table>
          </section>`;
      })
      .join('');
    rollsBlock = groups || `<section class="card"><h2>${en ? 'Rolls' : 'Роллы'}</h2><p>${en ? 'No roll data available.' : 'Нет данных о роллах.'}</p></section>`;
  }

  // Roll detail block — shown when a specific roll page is opened
  let rollDetailBlock = '';
  if (selectedRoll && isBeequip) {
    const rollDemandChip = { 'Хайп': 'c-red', 'Высокий': 'c-amber', 'Средний': 'c-blue' }[selectedRoll.demand] || 'c-gray';
    const rollSlug = slugify(selectedRoll.rollName);
    const rollUrl = `${en ? '/' : '/ru/'}item/${slugify(item.englishName || item.id || item.name)}/${rollSlug}/`;
    const copyBtn = `<button class="copy-link" data-url="${esc(rollUrl)}" data-text="${en ? 'Copy link' : 'Скопировать ссылку'}" data-copied="${en ? 'Copied!' : 'Скопировано!'}" title="${en ? 'Copy link' : 'Скопировать ссылку'}">${en ? 'Copy link' : 'Скопировать ссылку'}</button>`;
    rollDetailBlock = `
      <section class="card">
        <h2>${en ? 'Roll details' : 'Детали ролла'}</h2>
        <div class="stats">
          <div class="stat">
            <div class="stat-k">${en ? 'Roll' : 'Ролл'}</div>
            <div class="stat-v">${hb(selectedRoll.rollName)}</div>
            <div class="stat-n">${hb(selectedRoll.groupName || '')}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${en ? 'Price' : 'Цена'}</div>
            <div class="stat-v price">${esc(fmtValue(selectedRoll.value))}${selectedRoll.isFloor ? '+' : ''}★</div>
          </div>
          <div class="stat">
            <div class="stat-k">${en ? 'Range' : 'Диапазон'}</div>
            <div class="stat-v">${valueRangeOf(selectedRoll.valueLow, selectedRoll.valueHigh) ? `${esc(valueRangeOf(selectedRoll.valueLow, selectedRoll.valueHigh))}★` : ''}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${en ? 'Demand' : 'Спрос'}</div>
            <div class="stat-v"><span class="chip ${rollDemandChip}">${esc(en ? DEMAND_EN[selectedRoll.demand] || selectedRoll.demand : selectedRoll.demand)}</span></div>
          </div>
        </div>
        <div style="margin-top:12px">${copyBtn}</div>
      </section>`;
  }

  const demandChip = { 'Хайп': 'c-red', 'Высокий': 'c-amber', 'Средний': 'c-blue' }[item.demand] || 'c-green';
  const stabilityChip = { 'Растет': 'c-green', 'Падает': 'c-red' }[item.stability] || 'c-gray';

  // 7-day change from the price history, same rule as the catalog card badge.
  let changeChip = '';
  const hist = Array.isArray(item.historicalPrices) ? item.historicalPrices : [];
  if (hist.length >= 2 && hist[hist.length - 2] > 0) {
    const pct = ((hist[hist.length - 1] - hist[hist.length - 2]) / hist[hist.length - 2]) * 100;
    if (Math.abs(pct) >= 1) {
      const up = pct > 0;
      changeChip = `<span class="chip ${up ? 'c-green' : 'c-red'}">${up ? '↗ +' : '↘ '}${pct.toFixed(0)}%</span>`;
    }
  }

  const statsBlock = `
    <section class="card">
      <h2>${en ? 'Stats' : 'Характеристики'}</h2>
      <div class="stats">
        <div class="stat">
          <div class="stat-k">${en ? 'Value' : 'Ценность'}</div>
          <div class="stat-v price">${item.value > 0 ? esc(fmtValue(item.value)) + '★' : (en ? 'TBD' : '—')}</div>
          <div class="stat-n">${seo.valueLowText || '&nbsp;'}</div>
        </div>
        <div class="stat">
          <div class="stat-k">${en ? 'Demand' : 'Спрос'}</div>
          <div class="stat-v"><span class="chip ${demandChip}">${esc(seo.demand)}</span></div>
          <div class="stat-n">&nbsp;</div>
        </div>
        <div class="stat">
          <div class="stat-k">${en ? 'Trend' : 'Динамика'}</div>
          <div class="stat-v"><span class="chip ${stabilityChip}">${esc(seo.stability || '—')}</span></div>
          <div class="stat-n">${changeChip || '&nbsp;'}</div>
        </div>
      </div>
      <table class="meta"><tbody>
        <tr><th>${en ? 'Category' : 'Категория'}</th><td>${esc(seo.category)}</td></tr>
      </tbody></table>
    </section>`;

  // Related items — this is what gives the crawler a way into the other 329
  // pages. Without these links every item page was a dead end that only the
  // sitemap pointed at, and Google only ever indexed the home page.
  const relatedBlock = related && related.length
    ? `
      <section class="card">
        <h2>${en ? 'Related items' : 'Похожие предметы'}</h2>
        <div class="rel">
          ${related.map((r) => `<a class="relitem" href="${esc(r.url)}">${esc(r.name)}<span>${esc(r.value)}★</span></a>`).join('')}
        </div>
      </section>`
    : '';

  // The category owns the page accent: chart, price, links and CTAs all follow
  // it, so a Cub Skins page and a Flowers page do not look identical.
  const accent = (getCategoryStyles(item.category) || {}).hexColor || '#fbbf24';
  return `
  <main class="wrap" style="--accent:${esc(accent)}">
    <nav class="crumbs">
      <a href="${en ? '/' : '/ru/'}">← BSS Index</a> <span>/</span> <a href="${en ? '/' : '/ru/'}">${esc(seo.category)}</a>
      <span class="langswitch">
        ${en ? `<a href="${esc(altUrl)}">RU</a>` : `<a href="${esc(altUrl)}">EN</a>`}
      </span>
    </nav>

    <section class="hero-card" style="--glow:${esc(getCategoryStyles(item.category).glowColor)}">
      <div class="hero-top">
        ${
          item.image
            ? `<div class="iconbox">
                 <img class="icon" src="${esc(item.image)}" alt="${esc(en ? item.englishName : item.name)}" loading="eager" width="96" height="96">
               </div>`
            : ''
        }
        <div class="hero-id">
          <p class="tag">${esc(selectedRoll ? (en ? 'Beequip roll' : 'Ролл биквипа') : seo.category)}</p>
          <h1>${selectedRoll ? hb(selectedRoll.rollName) : esc(en ? item.englishName : item.name)}</h1>
          ${selectedRoll
            ? (en ? `<p class="alt">${esc(item.englishName || item.name)} — beequip</p>` : `<p class="alt">${esc(item.name || item.englishName)} — биквип</p>`)
            : (en
              ? (item.name && item.name !== item.englishName ? `<p class="alt">${esc(item.name)}</p>` : '')
              : (item.englishName && item.englishName !== item.name ? `<p class="alt">${esc(item.englishName)}</p>` : ''))}
        </div>
        <div class="hero-price">
          <div class="hp-v">${selectedRoll ? esc(fmtValue(selectedRoll.value)) : (item.value > 0 ? esc(fmtValue(item.value)) : (en ? 'TBD' : '—'))}<span>★</span></div>
          <div class="hp-n">${selectedRoll
            ? (valueRangeOf(selectedRoll.valueLow, selectedRoll.valueHigh) ? `${esc(valueRangeOf(selectedRoll.valueLow, selectedRoll.valueHigh))}★` : '&nbsp;')
            : (seo.valueLowText || '&nbsp;')}</div>
        </div>
      </div>

      <div class="hero-meta">
        <div class="hm">
          <span class="hm-k">${en ? 'Demand' : 'Спрос'}</span>
          <span class="chip ${demandChip}">${esc(seo.demand)}</span>
        </div>
        <div class="hm">
          <span class="hm-k">${en ? 'Trend' : 'Динамика'}</span>
          <span class="hm-row">
            <span class="chip ${stabilityChip}">${esc(seo.stability || '—')}</span>
            ${changeChip}
          </span>
        </div>
        <div class="hm">
          <span class="hm-k">${en ? 'Category' : 'Категория'}</span>
          <span class="hm-v">${esc(seo.category)}</span>
        </div>
        <div class="hm">
          <span class="hm-k">${en ? 'Snapshots' : 'Снимков'}</span>
          <span class="hm-v">${history.length || '—'}</span>
        </div>
      </div>

      <p class="lead">${esc(seo.description)}</p>

      <div class="cta">
        <a href="#app">${en
          ? (seo.isBeequip ? 'Open beequip in the app' : 'Open in the trade calculator')
          : (seo.isBeequip ? 'Открыть биквип в приложении' : 'Открыть в калькуляторе обменов')} ↓</a>
        <a href="${en ? '/' : '/ru/'}" class="ghost">${en ? 'All items' : 'Все предметы'}</a>
      </div>
    </section>

    ${rollsBlock}
    ${isBeequip ? statsBlock : ''}
    ${chartBlock}
    ${historyBlock}
    ${rollDetailBlock}
    ${relatedBlock}

    <footer class="foot">
      <p class="upd">${en ? 'Prices update daily' : 'Цены обновляются ежедневно'}</p>
      <p><a href="${en ? '/' : '/ru/'}">${en ? 'All items and the trade calculator →' : 'Все предметы и калькулятор обменов →'}</a></p>
    </footer>
  </main>

  <style>${ITEM_PAGE_CSS}</style>`;
}

/**
 * Inject item-specific SEO tags into the built index.html template.
 *
 * We keep the original app bundle (module script, stylesheet, analytics) so the
 * SPA still boots on item pages, but rewrite its asset paths to absolute ones:
 * `vite.config.ts` uses `base: './'` and item pages live one directory deeper.
 */
function injectIntoTemplate(template, item, seo, url, altUrl, related, selectedRoll) {
  const ogImage = item.image ? item.image : `${SITE_ORIGIN}/logo.png`;
  const jsonLd = buildJsonLd(item, url, seo);

  const { gtagLoader, gtagInline, moduleScript, cssLink } = headAssets(template);

  const absolutise = (tag) => tag.replace(/(src|href)="\.\//g, '$1="/');

  const headTags = `
    ${gtagLoader}
    ${gtagInline}
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />

    <link rel="icon" type="image/png" sizes="32x32" href="/favicon.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon.png" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />

    <title>${esc(seo.title)}</title>
    <meta name="description" content="${esc(seo.description)}" />
    <meta name="keywords" content="${esc(seo.keywords)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${esc(url)}" />
    <link rel="alternate" hreflang="ru" href="${esc(seo.en ? altUrl : url)}" />
    <link rel="alternate" hreflang="en" href="${esc(seo.en ? url : altUrl)}" />
    <link rel="alternate" hreflang="x-default" href="${esc(seo.en ? url : altUrl)}" />

    <meta property="og:type" content="${seo.isBeequip ? 'product' : 'website'}" />
    <meta property="og:site_name" content="BSS Index" />
    <meta property="og:locale" content="${seo.en ? 'en_US' : 'ru_RU'}" />
    <meta property="og:title" content="${esc(seo.title)}" />
    <meta property="og:description" content="${esc(seo.description)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:image" content="${esc(ogImage)}" />
    <meta property="og:image:width" content="512" />
    <meta property="og:image:height" content="512" />
    ${seo.isBeequip
      ? `
    <meta property="product:price:amount" content="${item.value}" />
    <meta property="product:price:currency" content="BSS" />
    <meta property="product:availability" content="https://schema.org/InStock" />
      `
      : ''
    }

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(seo.title)}" />
    <meta name="twitter:description" content="${esc(seo.description)}" />
    <meta name="twitter:image" content="${esc(ogImage)}" />

    <script type="application/ld+json">${escJson(jsonLd)}</script>

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap" rel="stylesheet">
    ${absolutise(cssLink)}
    ${absolutise(moduleScript)}
    ${THEME_BOOT}
    <link rel="preload" href="/stickers/files.json" as="fetch" crossorigin="anonymous">
    <script src="/sticker-wall.js" defer></script>
    <script>
      /* Static pages have no React, so the wall is mounted here. The engine
         itself checks the saved theme, the "sticker background" setting, the
         motion preference and data-saver connections. */
      document.addEventListener('DOMContentLoaded', function () {
        var root = document.getElementById('bss-sticker-bg');
        if (root && window.BSSStickerWall) window.BSSStickerWall.mount({ root: root });
      });
    </script>
`;

  // Replace the original <head>...</head> with our generated head.
  const html = template.replace(/<head>[\s\S]*?<\/head>/i, `<head>${headTags}  </head>`);

  // IMPORTANT: the static block is a SIBLING of #app, not a child.
  // React wipes #app on mount, so content inside it would be erased for crawlers
  // that execute JS. Outside it, the <h1>, price tables and internal links survive
  // for both visitors and Google.
  const body = renderBody(item, seo, url, altUrl, related, selectedRoll);
  return html.replace(
    '<div id="app"></div>',
    `<div class="sticker-bg" id="bss-sticker-bg" aria-hidden="true"></div>\n${STATIC_START}\n${body}\n${STATIC_END}\n<div id="app"></div>`
  );
}

/** Restore the visitor's saved theme / background before first paint. */
const THEME_BOOT = `
    <script>
      (function () {
        try {
          var r = document.documentElement;
          if (localStorage.getItem('bss_theme') === 'light') r.classList.add('light');
        } catch (e) {}
      })();
      /* Price chart hover: move along the line and read the exact snapshot.
         Plain DOM, no framework — these pages are prerendered HTML. */
      document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('.chartbox').forEach(function (box) {
          var svg = box.querySelector('svg.chart');
          var guide = box.querySelector('.chart-guide');
          var dot = box.querySelector('.chart-dot');
          var tip = box.querySelector('.chart-tip');
          var dataEl = box.querySelector('.chart-data');
          if (!svg || !guide || !dot || !tip || !dataEl) return;
          var data;
          try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }
          var n = (data.points || []).length;
          if (n < 2) return;
          var VB_W = 720, VB_H = 190;
          var dateEl = tip.querySelector('.tip-d');
          var valEl = tip.querySelector('.tip-v');

          function hide() { box.classList.remove('is-hover'); tip.hidden = true; }

          box.addEventListener('mouseleave', hide);
          box.addEventListener('mousemove', function (ev) {
            var r = svg.getBoundingClientRect();
            if (!r.width || !r.height) return;
            var idx = Math.round(((ev.clientX - r.left) / r.width) * (n - 1));
            idx = Math.max(0, Math.min(n - 1, idx));
            var pt = data.points[idx];
            var px = pt[0], py = pt[1];
            guide.setAttribute('x1', px); guide.setAttribute('x2', px);
            dot.setAttribute('cx', px); dot.setAttribute('cy', py);
            tip.style.left = (px / VB_W) * r.width + 'px';
            tip.style.top = (py / VB_H) * r.height + 'px';
            var parts = String(data.dates[idx] || '').split('-');
            dateEl.textContent = parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : '';
            valEl.textContent = (data.labels[idx] || '') + '★';
            tip.hidden = false;
            box.classList.add('is-hover');
          });
        });
      });

      function copyLink(url, btn) {
        navigator.clipboard.writeText(url).then(() => {
          btn.classList.add('copied');
          setTimeout(() => btn.classList.remove('copied'), 1500);
        });
      }
      document.querySelectorAll('.copy-link').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation(); // prevent navigating to the roll link
          navigator.clipboard.writeText(btn.dataset.url).then(() => {
            btn.classList.add('copied');
            btn.textContent = btn.dataset.copied || 'Copied!';
            setTimeout(() => { btn.classList.remove('copied'); btn.textContent = btn.dataset.text || 'Copy'; }, 1500);
          });
        });
      });
    <\/script>`;

/** Stylesheet shared by item pages and the English landing page. */
const ITEM_PAGE_CSS = `
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }

    /* Theme tokens — swapped wholesale for the light theme. */
    .wrap {
      --bg: #050506;
      --bg-img: none;
      --card: rgba(9, 9, 11, .7);
      --border: rgba(255, 255, 255, .07);
      --text: #e5e5e5;
      --muted: #a1a1aa;
      --faint: #71717a;
      --icon-bg: rgba(255, 255, 255, .04);
      /* Each category brings its own accent; pages override this inline. */
      --accent: #fbbf24;
    }
    html.light .wrap {
      --bg: #f4f5f7;
      --card: #ffffff;
      --border: rgba(15, 23, 42, .12);
      --text: #18181b;
      --muted: #52525b;
      --faint: #a1a1aa;
      --icon-bg: rgba(15, 23, 42, .04);
    }

    body {
      margin: 0;
      background: #050506;
      color: #e5e5e5;
      font-family: Inter, system-ui, -apple-system, sans-serif;
      line-height: 1.6;
    }
    html.light body { background: #f4f5f7; color: #18181b; }

    .wrap {
      max-width: 960px;
      margin: 0 auto;
      padding: 24px 20px 64px;
      background-color: var(--bg);
      background-image: var(--bg-img);
      color: var(--text);
    }

    /* One smooth surface, matching the app: a soft light from the top. */
    .wrap {
      background-image: radial-gradient(ellipse 120% 70% at 50% -25%, rgba(255,255,255,.04), transparent 70%);
      background-repeat: no-repeat;
    }
    html.light .wrap {
      background-image: radial-gradient(ellipse 120% 70% at 50% -25%, #ffffff, transparent 70%);
    }

    .crumbs { font-size: 13px; color: var(--muted); margin-bottom: 24px; display: flex; gap: 8px; align-items: center; }
    .crumbs a { color: var(--accent); text-decoration: none; font-weight: 700; display: inline-flex; align-items: center; gap: 7px; }
    .crumbs a:hover { text-decoration: underline; }
    .crumbs .brandlogo { height: 20px; width: auto; display: block; filter: drop-shadow(0 2px 6px rgba(245,158,11,.22)); }
    .hero { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; }

    /* ===== Product hero =====
       One card carries identity, the current price and the facts that matter,
       so the top of the page answers "what is it, and what is it worth"
       before anything else competes for attention. */
    /* The card carries the category's own colour as a soft wash from the top
       left, so two item pages never look identical without shouting. */
    .hero-card {
      position: relative;
      background-color: var(--card);
      background-image: radial-gradient(120% 130% at 0% 0%, var(--glow, transparent), transparent 58%);
      border: 1px solid var(--border);
      border-radius: 22px;
      padding: 26px;
      margin: 8px 0 22px;
      overflow: hidden;
    }
    /* A single hairline of light along the top edge: depth without haze. */
    .hero-card::before {
      content: "";
      position: absolute; inset: 0 0 auto;
      height: 1px;
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--accent) 45%, transparent), transparent);
    }
    .hero-top { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
    .hero-id { flex: 1 1 240px; min-width: 0; }
    .hero-id h1 { margin: 0; }
    .hero-price { margin-left: auto; text-align: right; flex-shrink: 0; }
    .hp-v {
      font-family: ui-monospace, monospace;
      font-size: clamp(34px, 5vw, 46px);
      font-weight: 900;
      line-height: 1;
      letter-spacing: -.02em;
      background: linear-gradient(135deg,
        color-mix(in srgb, var(--accent) 32%, white) 0%,
        var(--accent) 52%,
        color-mix(in srgb, var(--accent) 78%, black) 100%);
      -webkit-background-clip: text; background-clip: text;
      -webkit-text-fill-color: transparent; color: var(--accent);
    }
    .hp-v span { margin-left: 2px; font-size: .45em; color: color-mix(in srgb, var(--accent) 70%, transparent); }
    .hp-n { margin-top: 6px; font-family: ui-monospace, monospace; font-size: 12px; color: var(--faint); }
    .hero-meta {
      display: flex; flex-wrap: wrap; gap: 12px 34px;
      margin-top: 22px; padding-top: 18px;
      border-top: 1px solid var(--border);
    }
    .hm { display: flex; flex-direction: column; gap: 5px; }
    .hm-k {
      font-size: 10px; font-weight: 800; text-transform: uppercase;
      letter-spacing: .12em; color: var(--faint);
    }
    .hm-v { font-size: 14px; font-weight: 700; color: var(--text); }
    .hm-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .hm .chip { align-self: flex-start; }
    .hero-card .lead { margin: 18px 0 0; font-size: 15px; }
    .hero-card .cta { margin-top: 18px; }

    /* Every sticker gets the same hatched fill treatment, tinted per item. */
    .iconbox {
      position: relative;
      width: 96px; height: 96px;
      border-radius: 18px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--icon-bg);
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0;
    }
    .iconbox::before {
      content: "";
      position: absolute; inset: 0;
      background: radial-gradient(circle at 50% 38%, var(--glow), transparent 72%);
      opacity: .75;
    }
    .iconbox::after {
      content: "";
      position: absolute; inset: 0;
      background: linear-gradient(180deg, rgba(255,255,255,.05), transparent 55%);
      pointer-events: none;
    }
    .icon { position: relative; width: 74px; height: 74px; object-fit: contain; }
    /* color is set explicitly because the app's global stylesheet forces a
       fixed dark colour on every h1-h6, which breaks the light theme. */
    h1 { margin: 0; color: var(--text); font-size: clamp(26px, 5vw, 40px); font-weight: 900; line-height: 1.1; text-transform: uppercase; }
    .alt { margin: 4px 0 0; color: var(--faint); font-size: 14px; font-family: ui-monospace, monospace; }
    .tag { margin: 8px 0 0; color: var(--accent); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
    .lead { margin: 28px 0; font-size: 16px; color: var(--muted); }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 20px; margin: 20px 0; }
    .card h2 { margin: 0 0 14px; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: .12em; color: var(--accent); }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; padding: 9px 8px; border-bottom: 1px solid var(--border); }
    thead th { color: var(--accent); font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; }
    tbody th { font-weight: 700; color: var(--accent); width: 45%; }
    tbody td { font-family: ui-monospace, monospace; color: var(--text); font-weight: 700; }
    tbody td a { color: var(--accent); text-decoration: none; font-weight: 700; }
    tbody td a:hover { text-decoration: underline; }
    th.num, td.num { text-align: right; white-space: nowrap; }
    /* Snapshot delta: colour carries the direction, the arrow repeats it so the
       meaning survives greyscale and colour-blind reading. */
    .delta { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; }
    .delta.up { color: #34d399; }
    .delta.down { color: #f87171; }
    .delta.flat { color: var(--faint); }
    .foot { margin-top: 48px; padding-top: 20px; border-top: 1px solid var(--border); font-size: 13px; color: var(--faint); }
    .foot a { color: var(--accent); text-decoration: none; font-weight: 700; }
    .foot a:hover { text-decoration: underline; }

    /* Colour-coded stat tiles */
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .stat-k { font-size: 10px; text-transform: uppercase; letter-spacing: .12em; color: var(--accent); font-weight: 800; margin-bottom: 8px; }
    .stat-v { font-size: 20px; font-weight: 800; line-height: 1.1; }
    .stat-v.price { color: var(--accent); font-family: ui-monospace, monospace; }
    .stat-n { font-size: 11px; color: var(--faint); margin-top: 6px; font-family: ui-monospace, monospace; }
    /* "{HB}" placeholder in beequip rolls (HB = Hive Bonus) */
    .hb {
      display: inline-block; font-weight: 900; font-size: .92em; line-height: 1.15;
      letter-spacing: .06em; padding: .05em .34em; margin: 0 .12em; border-radius: .38em;
      color: #fde68a; background: linear-gradient(180deg, rgba(251,191,36,.24), rgba(245,158,11,.1));
      border: 1px solid rgba(251,191,36,.38);
      box-shadow: 0 0 10px rgba(251,191,36,.2), inset 0 0 6px rgba(251,191,36,.12);
      text-shadow: 0 0 8px rgba(251,191,36,.55); white-space: nowrap;
    }
    .chip { display: inline-block; font-size: 12px; font-weight: 800; padding: 3px 9px; border-radius: 6px; border: 1px solid; }
    .c-red { background: rgba(248,113,113,.12); color: #f87171; border-color: rgba(248,113,113,.25); }
    .c-amber { background: rgba(251,191,36,.12); color: #fbbf24; border-color: rgba(251,191,36,.25); }
    .c-blue { background: rgba(96,165,250,.12); color: #60a5fa; border-color: rgba(96,165,250,.25); }
    .c-green { background: rgba(52,211,153,.12); color: #34d399; border-color: rgba(52,211,153,.25); }
    .c-gray { background: rgba(161,161,170,.12); color: #a1a1aa; border-color: rgba(161,161,170,.25); }
    table.meta { margin-top: 4px; }
    table.meta tbody td { color: var(--text); font-weight: 600; }
    .langswitch { margin-left: auto; display: inline-flex; gap: 8px; }
    .langswitch a { padding: 2px 9px; border: 1px solid var(--border); border-radius: 6px; font-size: 11px; letter-spacing: .08em; }
    .langswitch a:hover { border-color: var(--accent); }

    .cta { margin-top: 28px; display: flex; gap: 10px; flex-wrap: wrap; }
    .cta a { display: inline-block; background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 80%, white), var(--accent)); color: #0b0f19; font-weight: 800; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; padding: 12px 20px; border-radius: 12px; text-decoration: none; }
    .cta a:hover { background: var(--accent); }
    .cta a.ghost { background: transparent; color: #d4d4d8; border: 1px solid rgba(255,255,255,.14); }
    .cta a.ghost:hover { background: rgba(255,255,255,.06); color: var(--accent); }
    html.light .cta a.ghost { color: #3f3f46; border-color: rgba(15,23,42,.16); }
    html.light .cta a.ghost:hover { background: rgba(15,23,42,.04); color: #b45309; }

    /* Category grid on the landing pages */
    .cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
    .cats a {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--icon-bg); text-decoration: none; color: var(--text);
      font-size: 13px; font-weight: 700; transition: border-color .15s, color .15s;
    }
    .cats a:hover { border-color: var(--accent); color: var(--accent); }
    .cats a em { font-style: normal; font-size: 11px; color: var(--faint); font-family: ui-monospace, monospace; }
    .upd { display: inline-flex; align-items: center; gap: 7px; color: var(--accent); font-weight: 700; font-size: 12px; margin: 0; }
    .upd::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #34d399; box-shadow: 0 0 8px #34d399; }

    /* Related items */
    .rel { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 8px; }
    .relitem {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border);
      background: rgba(255,255,255,.02); text-decoration: none; color: var(--text);
      font-size: 13px; font-weight: 600; transition: border-color .2s, background .2s;
    }
    .relitem:hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
    .relitem span { color: var(--accent); font-family: ui-monospace, monospace; font-size: 12px; white-space: nowrap; }

    /* Copy-link buttons on roll rows */
    .copy-link {
      display: inline-flex; align-items: center; justify-content: center;
      width: auto; min-width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--border);
      background: var(--icon-bg); color: var(--text); font-size: 11px;
      cursor: pointer; transition: all .15s; margin-left: 6px; line-height: 1; padding: 0 6px;
    }
    .copy-link:hover { border-color: var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
    .copy-link.copied { border-color: #34d399; color: #34d399; background: rgba(52,211,153,.1); }

    /* Price chart on item pages: an SVG with every label kept in HTML. */
    .chart-card { padding: 20px 20px 12px; }
    .chart-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
    .chart-head h2 { margin: 0; }
    .chart-span { font-size: 10px; color: var(--faint); font-family: ui-monospace, monospace; letter-spacing: .04em; white-space: nowrap; }
    .chartwrap { display: flex; gap: 10px; align-items: stretch; }
    .yaxis { display: flex; flex-direction: column; justify-content: space-between; padding: 4px 0; min-width: 38px; text-align: right; font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }
    .chartbox { position: relative; flex: 1; min-width: 0; }
    .chart { width: 100%; height: 180px; display: block; overflow: visible; }
    /* Hover: a vertical guide, a dot on the curve and a small price card.
       Everything is driven by the numbers already on the page, nothing is
       estimated. */
    .chart-guide, .chart-dot { opacity: 0; transition: opacity .12s ease; }
    .chartbox.is-hover .chart-guide, .chartbox.is-hover .chart-dot { opacity: 1; }
    .chart-tip {
      position: absolute; z-index: 3; pointer-events: none;
      transform: translate(-50%, -128%);
      padding: 7px 10px; border-radius: 10px;
      background: rgba(8, 8, 10, .96);
      border: 1px solid var(--border);
      box-shadow: 0 12px 28px rgba(0, 0, 0, .45);
      font-family: ui-monospace, monospace; white-space: nowrap;
      text-align: center;
    }
    .chart-tip[hidden] { display: none; }
    .chart-tip .tip-d { display: block; font-size: 10px; color: var(--muted); letter-spacing: .04em; }
    .chart-tip .tip-v { display: block; margin-top: 2px; font-size: 14px; font-weight: 800; color: var(--accent); }
    html.light .chart-tip { background: #fff; box-shadow: 0 12px 28px rgba(15, 23, 42, .18); }
    .xaxis { display: flex; justify-content: space-between; margin-top: 12px; padding: 8px 0 0 48px; border-top: 1px solid var(--border); font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }
    html.light .chart line { stroke: rgba(15, 23, 42, .10); }

    details.more { margin-top: 16px; border-top: 1px solid var(--border); padding-top: 4px; }
    details.more summary { cursor: pointer; list-style: none; padding: 8px 0; font-size: 12px; font-weight: 700; color: var(--accent); }
    details.more summary::-webkit-details-marker { display: none; }
    details.more summary::before { content: "+ "; }
    details.more[open] summary::before { content: "− "; }
    details.more table { margin-top: 6px; }

    /* Sticker wall behind the page (public/sticker-wall.js, the same engine the
       app uses). The sheet has to be see-through for the canvas to show; the
       body keeps the black fallback, so a disabled or failed wall still leaves
       a solid dark page. */
    .sticker-bg { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
    .sticker-bg canvas { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity 0.45s ease; filter: saturate(0.88) blur(0.4px); }
    .sticker-bg.is-ready canvas { opacity: 1; }
    html.light .sticker-bg canvas { filter: saturate(0.72) blur(0.4px); }
    .wrap { position: relative; z-index: 1; background-color: transparent; }
  `;

/**
 * The sitemap.
 *
 * Duplicate <loc> entries are dropped here rather than at each call site: the
 * item loop and the per-roll loop both enumerate the same beequip roll pages,
 * which put every roll URL in the file twice. Search Console tolerates that,
 * but a sitemap that claims more URLs than the site has is a quality signal
 * against us, and the count is what the checks compare against.
 */
function buildSitemap(urls) {
  const seen = new Set();
  const entries = [];
  for (const u of urls) {
    if (seen.has(u.loc)) continue;
    seen.add(u.loc);
    entries.push(
      `  <url><loc>${esc(u.loc)}</loc><changefreq>daily</changefreq><priority>${u.priority}</priority></url>`,
    );
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`;
}

/**
 * Pull the parts of the built <head> that must survive: the analytics
 * snippets, the stylesheet and the module script.
 *
 * The asset URLs are matched in both their relative and absolute form —
 * the template is rewritten by this script, so on a second run the paths are
 * already absolute, and a relative-only match would silently drop the
 * stylesheet. If the template no longer has them, the files are looked up in
 * dist/assets instead.
 */
function headAssets(template) {
  const gtagLoader =
    (template.match(/<script async src="https:\/\/www\.googletagmanager\.com[^>]*><\/script>/i) || [])[0] || '';
  const gtagInline =
    (template.match(/<script>\s*window\.dataLayer[\s\S]*?<\/script>/i) || [])[0] || '';
  const moduleScript =
    (template.match(/<script type="module"[^>]*><\/script>/i) || [])[0] || '';
  const cssLink =
    (template.match(/<link rel="stylesheet"[^>]*href="(?:\.\/|\/)assets\/[^"]*"[^>]*>/i) || [])[0] || '';

  let css = cssLink;
  let js = moduleScript;
  const assetsDir = path.join(DIST, 'assets');
  if (fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir);
    if (!css) {
      const file = files.find((f) => f.endsWith('.css'));
      if (file) css = `<link rel="stylesheet" href="/assets/${file}">`;
    }
    if (!js) {
      const file = files.find((f) => f.endsWith('.js'));
      if (file) js = `<script type="module" crossorigin src="/assets/${file}"></script>`;
    }
  }

  return { gtagLoader, gtagInline, moduleScript: js, cssLink: css };
}

/**
 * Build the landing page at / and /ru/.
 *
 * The app itself is a client-side rendered SPA, so without this block a
 * crawler that does not run JavaScript sees a page with a <title> and nothing
 * else — no heading, no links, no structured data. The static block below is
 * a SIBLING of #app, so React replaces only the app area and this content
 * stays in the document for both visitors and search engines.
 */
function buildLanding(template, items, isEn) {
  const { gtagLoader, gtagInline, moduleScript, cssLink } = headAssets(template);
  const absolutise = (tag) => tag.replace(/(src|href)="\.\//g, '$1="/');

  const prefix = isEn ? '' : '/ru';
  const origin = `${SITE_ORIGIN}${prefix}/`;

  const copy = isEn
    ? {
        title: 'BSS Index — Sticker, Voucher & Beequip Values in Bee Swarm Simulator',
        description:
          'Live prices for every sticker, voucher and beequip in Roblox Bee Swarm Simulator. Check values, compare demand and plan trades with the calculator.',
        h1: 'BSS VALUES',
        tag: 'Stickers · Vouchers · Beequips',
        open: 'Open the app ↓',
        allItems: 'All items',
        api: 'API',
        demo: 'Live demo',
        top: 'Most expensive items',
        item: 'Item',
        price: 'Price',
        cats: 'Categories',
        upd: 'Prices update daily',
        home: 'BSS Index home',
        lang: 'RU',
        langHref: '/ru/',
        itemCol: 'Item',
      }
    : {
        title: 'BSS Index — Ценность стикеров, ваучеров и биквипов в Bee Swarm Simulator',
        description:
          'Актуальные цены на все стикеры, ваучеры и биквипы в Roblox Bee Swarm Simulator. Проверяй ценность, сравнивай спрос и считай выгоду сделок в калькуляторе.',
        h1: 'ЦЕННОСТИ BSS',
        tag: 'Стикеры · Ваучеры · Биквипы',
        open: 'Открыть приложение ↓',
        allItems: 'Все предметы',
        api: 'API',
        demo: 'Живое демо',
        top: 'Самые дорогие предметы',
        item: 'Предмет',
        price: 'Цена',
        cats: 'Категории',
        upd: 'Цены обновляются ежедневно',
        home: 'На главную BSS Index',
        lang: 'EN',
        langHref: '/',
        itemCol: 'Предмет',
      };

  // A beequip has no price of its own — what it is worth depends on the roll
  // you got, so the totals and the "most expensive" list leave them out.
  const isBeequip = (item) => item.category === 'Биквипы';
  const priced = items.filter((i) => !isBeequip(i));

  // Top items, most valuable first.
  const topItems = [...priced]
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 24);

  const topRows = topItems
    .map((i) => {
      const label = isEn ? i.englishName || i.name : i.name;
      const slug = slugify(i.englishName || i.id || i.name);
      return `<tr><td><a href="${prefix}/item/${slug}/">${esc(label)}</a></td><td>${esc(fmtValue(i.value))}★</td></tr>`;
    })
    .join('');

  // Category links, pointing at the anchors of the static item index.
  const byCategory = new Map();
  for (const item of items) {
    if (!byCategory.has(item.category)) byCategory.set(item.category, []);
    byCategory.get(item.category).push(item);
  }
  const catLinks = [...byCategory.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([category, list]) => {
      const title = isEn ? CATEGORY_EN[category] || category : category;
      return `<a href="${prefix}/items/#cat-${slugify(category)}">${esc(title)} <em>${list.length}</em></a>`;
    })
    .join('');

  const totalValue = priced.reduce((sum, i) => sum + (Number(i.value) || 0), 0);
  const topItem = topItems[0];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${origin}#website`,
        name: 'BSS Index',
        url: origin,
        inLanguage: isEn ? 'en' : 'ru',
        description: copy.description,
      },
      {
        '@type': 'ItemList',
        '@id': `${origin}#items`,
        name: copy.top,
        numberOfItems: topItems.length,
        itemListElement: topItems.map((i, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: isEn ? i.englishName || i.name : i.name,
          url: `${SITE_ORIGIN}${prefix}/item/${slugify(i.englishName || i.id || i.name)}/`,
        })),
      },
    ],
  };

  const head = `
    ${gtagLoader}
    ${gtagInline}
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(copy.title)}</title>
    <meta name="description" content="${esc(copy.description)}" />
    <meta name="keywords" content="BSS, Bee Swarm Simulator, Roblox, trading, value list, sticker prices, trade calculator, beequips, beequip rolls, bee swarm values" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${esc(origin)}" />
    <link rel="alternate" hreflang="en" href="${esc(`${SITE_ORIGIN}/`)}" />
    <link rel="alternate" hreflang="ru" href="${esc(`${SITE_ORIGIN}/ru/`)}" />
    <link rel="alternate" hreflang="x-default" href="${esc(`${SITE_ORIGIN}/`)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="BSS Index" />
    <meta property="og:locale" content="${isEn ? 'en_US' : 'ru_RU'}" />
    <meta property="og:title" content="${esc(copy.title)}" />
    <meta property="og:description" content="${esc(copy.description)}" />
    <meta property="og:url" content="${esc(origin)}" />
    <meta property="og:image" content="${esc(`${SITE_ORIGIN}/logo.png`)}" />
    <meta property="og:image:width" content="512" />
    <meta property="og:image:height" content="512" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(copy.title)}" />
    <meta name="twitter:description" content="${esc(copy.description)}" />
    <meta name="twitter:image" content="${esc(`${SITE_ORIGIN}/logo.png`)}" />
    <script type="application/ld+json">${escJson(jsonLd)}</script>
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon.png" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="preload" href="/sticker-wall.js" as="script" />
    <link rel="preload" href="/stickers/files.json" as="fetch" crossorigin="anonymous" />
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,100..900&display=swap" rel="stylesheet">
    ${absolutise(cssLink)}
    ${absolutise(moduleScript)}
    ${THEME_BOOT}`;

  const body = `
  <main class="wrap">
    <nav class="crumbs">
      <a href="${isEn ? '/' : '/ru/'}"><img src="/logo-128.png" alt="BSS Index" width="22" height="19" class="brandlogo" />${esc(copy.home)}</a>
      <span class="langswitch"><a href="${copy.langHref}">${esc(copy.lang)}</a></span>
    </nav>
    <h1>${esc(copy.h1)}</h1>
    <p class="tag">${esc(copy.tag)}</p>
    <p class="lead">${esc(copy.description)}</p>
    <div class="cta">
      <a href="#app">${esc(copy.open)}</a>
      <a href="${prefix}/items/" class="ghost">${esc(copy.allItems)}</a>
      <a href="/api/" class="ghost">${esc(copy.api)}</a>
      <a href="/demo/" class="ghost">${esc(copy.demo)}</a>
    </div>

    <div class="stats">
      <div><div class="stat-k">${isEn ? 'Items' : 'Предметов'}</div><div class="stat-v">${items.length}</div></div>
      <div><div class="stat-k">${isEn ? 'Total value' : 'Общая ценность'}</div><div class="stat-v price">${esc(fmtValue(totalValue))}★</div><div class="stat-n">${esc(isEn ? 'excluding beequips' : 'без биквипов')}</div></div>
      <div><div class="stat-k">${isEn ? 'Most expensive' : 'Самый дорогой'}</div><div class="stat-v price">${esc(fmtValue(topItem.value))}★</div><div class="stat-n">${esc(isEn ? topItem.englishName || topItem.name : topItem.name)}</div></div>
    </div>

    <section class="card">
      <h2>${esc(copy.top)}</h2>
      <table><thead><tr><th>${esc(copy.item)}</th><th>${esc(copy.price)}</th></tr></thead><tbody>${topRows}</tbody></table>
    </section>

    <section class="card">
      <h2>${esc(copy.cats)}</h2>
      <div class="cats">${catLinks}</div>
    </section>

    <footer class="foot">
      <p class="upd">${esc(copy.upd)}</p>
      <p><a href="${prefix}/items/">${esc(copy.allItems)} →</a></p>
    </footer>
  </main>

  <style>${ITEM_PAGE_CSS}</style>`;

  // The English home page is the app and nothing else — no static block in
  // the body at all. Everything a crawler needs (title, description,
  // canonical, hreflang, Open Graph and the JSON-LD) lives in the head.
  // The Russian landing page has always been a landing page, so its block
  // stays on top of the app.
  if (!isEn) {
    return template
      .replace(/<html lang="[a-z]{2}">/i, '<html lang="ru">')
      .replace(/<head>[\s\S]*?<\/head>/i, `<head>${head}  </head>`)
      .replace(
        '<div id="app"></div>',
        `${STATIC_START}\n${body}\n${STATIC_END}\n<div id="app"></div>`
      );
  }

  return template
    .replace(/<html lang="[a-z]{2}">/i, '<html lang="en">')
    .replace(/<head>[\s\S]*?<\/head>/i, `<head>${head}  </head>`);
}

/**
 * Markers around the static block that gets injected into a page.
 *
 * The script rewrites dist/index.html, which it also reads as its template.
 * Without the markers a second run would inject a second copy of the block
 * into the already-injected file — so the template is always stripped of any
 * previous block before it is used.
 */
const STATIC_START = '<!--bss-static-->';
const STATIC_END = '<!--/bss-static-->';

/** Remove any previously injected static block from a template. */
function stripStatic(html) {
  return html.replace(
    new RegExp(`${STATIC_START}[\\s\\S]*?${STATIC_END}\\s*`, 'g'),
    ''
  );
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.warn('[prerender] dist/ not found — run vite build first. Skipping.');
    return;
  }
  if (!fs.existsSync(ITEMS_SRC)) {
    console.warn(`[prerender] ${ITEMS_SRC} not found. Skipping.`);
    return;
  }

  const template = stripStatic(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
  const items = JSON.parse(fs.readFileSync(ITEMS_SRC, 'utf8'));

  const urls = [
    { loc: `${SITE_ORIGIN}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${SITE_ORIGIN}/ru/`, changefreq: 'daily', priority: '1.0' },
  ];
  const usedSlugs = new Map();
  let written = 0;

  for (const item of items) {
    // Prefer the english name for readable URLs (it is unique across all items);
    // fall back to id only if something is off.
    let slug = slugify(item.englishName || item.id || item.name);

    // Safety net: if two different items slugify identically, append a counter.
    if (usedSlugs.has(slug)) {
      const n = usedSlugs.get(slug) + 1;
      usedSlugs.set(slug, n);
      slug = `${slug}-${n}`;
    } else {
      usedSlugs.set(slug, 0);
    }

    // English is the primary site and lives at the root; Russian mirrors under /ru/.
    const enUrl = `${SITE_ORIGIN}/item/${slug}`;
    const ruUrl = `${SITE_ORIGIN}/ru/item/${slug}`;
    const priority = item.category === 'Биквипы' ? '0.6' : '0.8';

    // Related items: same category first (by value), then the priciest items
    // overall so that every page has a way out towards the rest of the site.
    const sameCategory = items
      .filter((i) => i.id !== item.id && i.category === item.category)
      .sort((a, b) => b.value - a.value);
    const others = items
      .filter((i) => i.id !== item.id && i.category !== item.category && i.value > 0)
      .sort((a, b) => b.value - a.value);
    const relatedPool = [...sameCategory, ...others].slice(0, 12);

    for (const lang of ['en', 'ru']) {
      const isEn = lang === 'en';
      const url = isEn ? enUrl : ruUrl;
      const altUrl = isEn ? ruUrl : enUrl;
      const seo = buildSeoFields(item, lang);

      const related = relatedPool.map((r) => {
        const rSlug = slugify(r.englishName || r.id || r.name);
        return {
          name: isEn ? r.englishName : r.name,
          value: fmtValue(r.value),
          url: isEn ? `/item/${rSlug}/` : `/ru/item/${rSlug}/`,
        };
      });

      const html = injectIntoTemplate(template, item, seo, url, altUrl, related)
        // Match the document language so screen readers and Google agree.
        .replace(/<html lang="[a-z]{2}">/i, `<html lang="${isEn ? 'en' : 'ru'}">`);

      const dir = isEn ? path.join(DIST, 'item', slug) : path.join(DIST, 'ru', 'item', slug);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');

      urls.push({ loc: url, changefreq: 'weekly', priority });
      written++;

      // Generate per-roll pages for beequips: /item/<slug>/<roll-slug>/
      if (item.category === 'Биквипы' && Array.isArray(item.beequipData)) {
        const itemSlug = slug;
        for (const group of item.beequipData) {
          for (const roll of group.rolls || []) {
            const rollSlug = slugify(roll.rollName);
            for (const lang of ['en', 'ru']) {
              const isEn = lang === 'en';
              const rollUrl = isEn
                ? `${SITE_ORIGIN}/item/${itemSlug}/${rollSlug}/`
                : `${SITE_ORIGIN}/ru/item/${itemSlug}/${rollSlug}/`;
              const rollAltUrl = isEn
                ? `${SITE_ORIGIN}/ru/item/${itemSlug}/${rollSlug}/`
                : `${SITE_ORIGIN}/item/${itemSlug}/${rollSlug}/`;

              const rollSeo = {
                ...seo,
                lang,
                en: isEn,
                title: isEn
                  ? `${item.englishName} — ${roll.rollName} roll`
                  : `${item.name} — ролл ${roll.rollName}`,
                description: isEn
                  ? `${item.englishName} roll "${roll.rollName}": ${fmtValue(roll.value)}★${
                      roll.valueLow !== roll.valueHigh
                        ? ` (${fmtValue(roll.valueLow)}–${fmtValue(roll.valueHigh)})`
                        : ''
                    }. Demand: ${isEn ? DEMAND_EN[roll.demand] || roll.demand : roll.demand}.`
                  : `${item.name} ролл "${roll.rollName}": ${fmtValue(roll.value)}★${
                      roll.valueLow !== roll.valueHigh
                        ? ` (${fmtValue(roll.valueLow)}–${fmtValue(roll.valueHigh)})`
                        : ''
                    }. Спрос: ${roll.demand}.`,
                valueLowText: roll.valueLow !== roll.valueHigh ? `${fmtValue(roll.valueLow)} – ${fmtValue(roll.valueHigh)}★` : '',
              };

              const rollHtml = injectIntoTemplate(
                template,
                item,
                rollSeo,
                rollUrl,
                rollAltUrl,
                related,
                roll
              )
                .replace(/<html lang="[a-z]{2}">/i, `<html lang="${isEn ? 'en' : 'ru'}">`);

              const rollDir = isEn
                ? path.join(DIST, 'item', itemSlug, rollSlug)
                : path.join(DIST, 'ru', 'item', itemSlug, rollSlug);
              fs.mkdirSync(rollDir, { recursive: true });
              fs.writeFileSync(path.join(rollDir, 'index.html'), rollHtml, 'utf8');

              urls.push({ loc: rollUrl, changefreq: 'weekly', priority: '0.5' });
              written++;
            }
          }
        }
      }
    }
  }

  // Static item index at /items/ and /ru/items/ — a searchable catalogue of
  // every item, grouped by category. The catalog itself is rendered
  // client-side, so without this page there was not a single crawlable link
  // from the site to the 330 item pages.
  for (const lang of ['en', 'ru']) {
    const isEn = lang === 'en';
    const prefix = isEn ? '' : '/ru';
    const indexHtml = buildIndexPage(items, isEn, { slugify });

    const dir = isEn ? path.join(DIST, 'items') : path.join(DIST, 'ru', 'items');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), indexHtml, 'utf8');
    urls.push({ loc: `${SITE_ORIGIN}${prefix}/items/`, changefreq: 'weekly', priority: '0.9' });
  }

  // Sitemap last, so it includes the item index pages added above.
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), buildSitemap(urls), 'utf8');

  // Landing pages at / and /ru/. The app is a client-side rendered SPA, so
  // without the static block these pages are empty shells for any crawler
  // that does not run JavaScript — no heading, no links, no structured data.
  fs.writeFileSync(path.join(DIST, 'index.html'), buildLanding(template, items, true), 'utf8');
  const ruDir = path.join(DIST, 'ru');
  fs.mkdirSync(ruDir, { recursive: true });
  fs.writeFileSync(path.join(ruDir, 'index.html'), buildLanding(template, items, false), 'utf8');

  // Point robots.txt at the sitemap.
  const robotsPath = path.join(DIST, 'robots.txt');
  if (fs.existsSync(robotsPath)) {
    let robots = fs.readFileSync(robotsPath, 'utf8');
    robots = robots.replace(/^Sitemap:.*$/m, '').trimEnd();
    fs.writeFileSync(robotsPath, `${robots}\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`, 'utf8');
  }

  console.log(`[prerender] wrote ${written} item pages + sitemap.xml (${urls.length} urls)`);
}

main();
