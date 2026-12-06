/**
 * Draws the trade as a shareable 1200×630 card.
 *
 * The DOM-capture libraries (html2canvas / modern-screenshot) hang on this
 * page because the calculator is cloned together with the whole stylesheet
 * pipeline, so the card is painted straight onto a canvas instead: no cloning,
 * no external CSS, works offline and gives a consistent image for sharing.
 */
import type { BSSItem } from './data/items';

const W = 1200;
const H = 630;
const PAD = 56;

const C = {
  bg: '#0b0f19',
  panel: '#12151f',
  line: 'rgba(255,255,255,0.08)',
  white: '#f4f4f5',
  dim: '#a1a1aa',
  faint: '#52525b',
  amber: '#f59e0b',
  violet: '#a78bfa',
  sky: '#38bdf8',
  emerald: '#34d399',
  rose: '#fb7185',
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmt(v: number) {
  if (!Number.isFinite(v)) return '0';
  if (v >= 10000) return Math.round(v).toLocaleString('en-US');
  if (v >= 100) return v.toFixed(0);
  return v.toFixed(2).replace(/\.?0+$/, '');
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function verdictFor(a: number, b: number) {
  if (a === 0 && b === 0) return { label: 'EMPTY TRADE', color: C.dim, diff: '', note: '' };
  if (a === 0) return { label: 'HUGE WIN', color: C.violet, diff: '', note: 'free gain' };
  if (b === 0) return { label: 'HUGE LOSS', color: C.rose, diff: '', note: 'nothing in return' };
  const d = ((b - a) / a) * 100;
  const diff = (d > 0 ? '+' : '') + d.toFixed(1) + '%';
  if (d < -15) return { label: 'HUGE LOSS', color: C.rose, diff, note: 'you lose' };
  if (d < -5) return { label: 'LOSS', color: C.amber, diff, note: 'you lose' };
  if (d <= 5) return { label: 'FAIR', color: C.emerald, diff, note: 'fair deal' };
  if (d <= 15) return { label: 'WIN', color: C.sky, diff, note: 'you win' };
  return { label: 'HUGE WIN', color: C.violet, diff, note: 'you win' };
}

export async function drawTradeCard(sideA: BSSItem[], sideB: BSSItem[]): Promise<HTMLCanvasElement> {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const totalA = sideA.reduce((s, i) => s + i.value, 0);
  const totalB = sideB.reduce((s, i) => s + i.value, 0);
  const verdict = verdictFor(totalA, totalB);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // Soft amber glow in the top-left corner, mirrors the site hero.
  const glow = ctx.createRadialGradient(90, 40, 10, 90, 40, 520);
  glow.addColorStop(0, 'rgba(245,158,11,0.14)');
  glow.addColorStop(1, 'rgba(245,158,11,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.amber;
  ctx.font = '800 22px Inter, system-ui, sans-serif';
  ctx.fillText('BSS INDEX', PAD, 74);
  ctx.fillStyle = C.faint;
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.fillText('TRADE CARD', PAD + 158, 73);

  const date = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  ctx.textAlign = 'right';
  ctx.fillStyle = C.faint;
  ctx.fillText(date.toUpperCase(), W - PAD, 73);
  ctx.textAlign = 'left';

  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(PAD, 98);
  ctx.lineTo(W - PAD, 98);
  ctx.stroke();

  // Panels
  const panelW = 512;
  const panelH = 330;
  const panelY = 126;
  const ax = PAD;
  const bx = W - PAD - panelW;

  const sides = [
    { x: ax, label: 'SIDE A', note: 'YOU GIVE', items: sideA.slice(0, 5), total: totalA, color: C.violet },
    { x: bx, label: 'SIDE B', note: 'YOU GET', items: sideB.slice(0, 5), total: totalB, color: C.sky },
  ];

  const images = await Promise.all(sides.flatMap((s) => s.items.map((i) => loadImage(i.image))));

  let imgIdx = 0;
  for (const side of sides) {
    ctx.fillStyle = C.panel;
    roundRect(ctx, side.x, panelY, panelW, panelH, 18);
    ctx.fill();
    ctx.strokeStyle = C.line;
    roundRect(ctx, side.x + 0.5, panelY + 0.5, panelW - 1, panelH - 1, 18);
    ctx.stroke();

    ctx.fillStyle = side.color;
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillText(side.label, side.x + 26, panelY + 36);
    ctx.fillStyle = C.faint;
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    ctx.fillText(side.note, side.x + 26 + ctx.measureText(side.label).width + 10, panelY + 36);

    // Total
    ctx.fillStyle = side.color;
    ctx.font = '800 38px Inter, system-ui, sans-serif';
    const totalText = fmt(side.total) + '\u2605';
    ctx.fillText(totalText, side.x + 26, panelY + 88);
    ctx.fillStyle = C.faint;
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    const count = side.items.length === 1 ? '1 item' : side.items.length + ' items';
    ctx.fillText(count, side.x + 28 + ctx.measureText(totalText).width, panelY + 86);

    // Item rows
    let ry = panelY + 128;
    for (const item of side.items) {
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      roundRect(ctx, side.x + 18, ry - 22, panelW - 36, 44, 10);
      ctx.fill();

      const img = images[imgIdx++];
      const ix = side.x + 34;
      if (img && img.width) {
        const s = Math.min(30 / img.width, 30 / img.height);
        const iw = img.width * s;
        const ih = img.height * s;
        ctx.drawImage(img, ix + (30 - iw) / 2, ry - ih / 2, iw, ih);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.beginPath();
        ctx.arc(ix + 15, ry, 15, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = C.white;
      ctx.font = '600 15px Inter, system-ui, sans-serif';
      const name = item.englishName || item.name;
      const maxName = panelW - 150;
      let shown = name;
      while (ctx.measureText(shown).width > maxName && shown.length > 4) shown = shown.slice(0, -2);
      if (shown !== name) shown = shown.trimEnd() + '…';
      ctx.fillText(shown, ix + 42, ry + 5);

      ctx.textAlign = 'right';
      ctx.fillStyle = C.dim;
      ctx.font = '600 14px Inter, system-ui, sans-serif';
      ctx.fillText(fmt(item.value) + '\u2605', side.x + panelW - 34, ry + 5);
      ctx.textAlign = 'left';

      ry += 50;
    }

    if (side.items.length === 0) {
      ctx.fillStyle = C.faint;
      ctx.font = '600 14px Inter, system-ui, sans-serif';
      ctx.fillText('Nothing yet', side.x + 34, panelY + 140);
    }
  }

  // Arrow between the panels
  const arrowX = (ax + panelW + bx) / 2;
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.arc(arrowX, panelY + panelH / 2, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(arrowX - 9, panelY + panelH / 2);
  ctx.lineTo(arrowX + 9, panelY + panelH / 2);
  ctx.moveTo(arrowX + 3, panelY + panelH / 2 - 6);
  ctx.lineTo(arrowX + 9, panelY + panelH / 2);
  ctx.lineTo(arrowX + 3, panelY + panelH / 2 + 6);
  ctx.stroke();

  // Verdict bar
  const vy = 486;
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  roundRect(ctx, PAD, vy, W - PAD * 2, 76, 16);
  ctx.fill();
  ctx.fillStyle = verdict.color;
  ctx.fillRect(PAD, vy + 14, 4, 48);

  ctx.fillStyle = verdict.color;
  ctx.font = '800 26px Inter, system-ui, sans-serif';
  ctx.fillText(verdict.label, PAD + 26, vy + 36);
  ctx.fillStyle = C.dim;
  ctx.font = '600 14px Inter, system-ui, sans-serif';
  ctx.fillText(verdict.note, PAD + 26, vy + 58);

  ctx.textAlign = 'right';
  ctx.fillStyle = verdict.color;
  ctx.font = '800 26px Inter, system-ui, sans-serif';
  if (verdict.diff) ctx.fillText(verdict.diff, W - PAD - 26, vy + 46);
  ctx.textAlign = 'left';

  // Footer
  ctx.fillStyle = C.faint;
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.fillText('bss index \u00b7 bee swarm simulator values', PAD, H - 34);
  ctx.textAlign = 'right';
  ctx.fillText('happy goose', W - PAD, H - 34);
  ctx.textAlign = 'left';

  return canvas;
}
