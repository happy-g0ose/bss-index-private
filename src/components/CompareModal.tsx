/**
 * Compare up to three items on one chart.
 *
 * The items do not share a snapshot grid: every item has its own
 * historicalDates. So the x axis is the union of all their dates, a missing
 * snapshot is step-filled with the last known price (never interpolated), and
 * each series is normalised to the percent change from its own first snapshot.
 * That makes a 9000-star cub and a 0.2-star sticker readable on one scale.
 */
import { useEffect, useMemo, useState } from 'react';
import { X, Search, Plus } from 'lucide-react';
import { useItems } from '../data/itemsStore';
import type { BSSItem } from '../data/items';
import { t } from '../locales';
import type { Language } from '../locales';

interface CompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  initialIds?: string[];
}

const SERIES_COLORS = ['#f59e0b', '#22d3ee', '#a78bfa'];
const MAX_ITEMS = 3;

const CHART_W = 760;
const CHART_H = 300;
const PAD_L = 46;
const PAD_R = 16;
const PAD_T = 16;
const PAD_B = 28;

function toTs(date: string) {
  const clean = date.length > 10 ? date.slice(0, 10) : date;
  return Date.parse(clean + 'T00:00:00Z');
}

/**
 * Catmull-Rom spline as cubic Beziers, the same helper the item chart uses.
 * The real points stay untouched; only the line between two of them bends.
 */
function smoothPath(pts: { x: number; y: number }[], tension = 0.16) {
  if (!pts.length) return '';
  if (pts.length < 3) {
    return 'M ' + pts.map((q) => q.x.toFixed(1) + ' ' + q.y.toFixed(1)).join(' L ');
  }
  let d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) * tension;
    const c1y = p1.y + (p2.y - p0.y) * tension;
    const c2x = p2.x - (p3.x - p1.x) * tension;
    const c2y = p2.y - (p3.y - p1.y) * tension;
    d += ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
  }
  return d;
}

/** Round axis ticks to 1 / 2 / 2.5 / 5 x 10^n so the labels read cleanly. */
function niceTicks(lo: number, hi: number, target = 4) {
  const span = hi - lo || 1;
  const raw = span / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = 10 * mag;
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * mag >= raw) { step = m * mag; break; }
  }
  const build = (s: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(Number(v.toFixed(6)));
    return out;
  };
  let ticks = build(step);
  if (ticks.length < 2) ticks = build(step / 2);
  return ticks.length >= 2 ? ticks : [lo, hi];
}

function fmtPrice(v: number) {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1000) return (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k';
  return Number(v.toFixed(v < 10 ? 2 : 1)).toString();
}

function fmtPct(v: number | null) {
  if (v === null || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : '';
  return sign + v.toFixed(1) + '%';
}

export default function CompareModal({ isOpen, onClose, lang, initialIds }: CompareModalProps) {
  const items = useItems();
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [hover, setHover] = useState<number | null>(null);
  // What the chart measures: 'price' = real price in ★ at that moment, 'pct' = % change from each item's first snapshot.
  const [mode, setMode] = useState<'price' | 'pct'>('price');

  // Reset every time the window opens so it never shows a stale comparison.
  useEffect(() => {
    if (!isOpen) return;
    setSelected(initialIds && initialIds.length ? initialIds.slice(0, MAX_ITEMS) : []);
    setQuery('');
    setHover(null);
  }, [isOpen, initialIds]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const picked = useMemo(
    () => selected.map((id) => items.find((i) => i.id === id)).filter((x): x is BSSItem => !!x),
    [selected, items]
  );

  /**
   * Union of all snapshot dates -> one shared x axis. Each series keeps its own
   * prices, step-filled forward; the baseline is its own first snapshot.
   */
  const chart = useMemo(() => {
    if (!picked.length) return null;

    const dated = picked.map((it) => {
      const hasDates = !!it.historicalDates && it.historicalDates.length === it.historicalPrices.length;
      const pairs = hasDates
        ? it.historicalDates!.map((d, i) => ({ t: toTs(d), p: it.historicalPrices[i] }))
        : [];
      return { item: it, pairs, hasDates };
    });

    const stamps = new Set<number>();
    dated.forEach((s) => s.pairs.forEach((pair) => stamps.add(pair.t)));
    const times = [...stamps].sort((a, b) => a - b);
    if (times.length < 2) return null;

    const first = times[0];
    const last = times[times.length - 1];

    const series = dated.map((s, index) => {
      const pairs = s.hasDates
        ? s.pairs.slice().sort((a, b) => a.t - b.t)
        : s.item.historicalPrices.map((p, i) => ({
            t: first + (i / Math.max(1, s.item.historicalPrices.length - 1)) * (last - first),
            p,
          }));

      const base = pairs[0].p;
      const vals: (number | null)[] = [];
      const prices: (number | null)[] = [];
      let k = 0;
      let known: number | null = null;
      for (const tt of times) {
        while (k < pairs.length && pairs[k].t <= tt) {
          known = pairs[k].p;
          k += 1;
        }
        const started = tt >= pairs[0].t && known !== null;
        prices.push(started ? known : null);
        vals.push(started && base ? ((known! - base) / base) * 100 : null);
      }

      return {
        item: s.item,
        color: SERIES_COLORS[index % SERIES_COLORS.length],
        vals,
        prices,
      };
    });

    const activeOf = (s: { vals: (number | null)[]; prices: (number | null)[] }) => (mode === 'price' ? s.prices : s.vals);
    const flat = series.flatMap((s) => activeOf(s).filter((v): v is number => v !== null));
    let lo = mode === 'price' ? Math.min(...flat) : Math.min(0, ...flat);
    let hi = mode === 'price' ? Math.max(...flat) : Math.max(0, ...flat);
    if (!Number.isFinite(lo)) lo = 0;
    if (!Number.isFinite(hi)) hi = 1;
    if (hi - lo < (mode === 'price' ? hi * 0.02 + 0.01 : 2)) {
      if (mode === 'price') { const d = (hi * 0.05 + 0.01); lo -= d; hi += d; }
      else { lo -= 1; hi += 1; }
    }
    const pad = (hi - lo) * 0.12;
    lo -= pad;
    hi += pad;

    const plotW = CHART_W - PAD_L - PAD_R;
    const plotH = CHART_H - PAD_T - PAD_B;
    const xAt = (tt: number) => PAD_L + ((tt - first) / Math.max(1, last - first)) * plotW;
    const yAt = (v: number) => PAD_T + plotH - ((v - lo) / (hi - lo)) * plotH;

    const paths = series.map((s) => {
      const segments: { x: number; y: number }[][] = [];
      let run: { x: number; y: number }[] = [];
      activeOf(s).forEach((v, i) => {
        if (v === null) {
          if (run.length) segments.push(run);
          run = [];
        } else {
          run.push({ x: xAt(times[i]), y: yAt(v) });
        }
      });
      if (run.length) segments.push(run);
      return segments.filter((seg) => seg.length > 1).map((seg) => smoothPath(seg)).join(' ');
    });

    const ticks = niceTicks(lo, hi, 4).map((v) => ({ v, y: yAt(v) }));

    const xTicks = [0, 1 / 3, 2 / 3, 1].map((f) => {
      const idx = Math.round(f * (times.length - 1));
      return { x: xAt(times[idx]), label: new Date(times[idx]).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' }) };
    });

    return { series, paths, ticks, xTicks, times, xAt, yAt, plotW, plotH, zeroY: yAt(0), lo, hi };
  }, [picked, lang, mode]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items
      .filter((it) => !selected.includes(it.id))
      .filter((it) => it.name.toLowerCase().includes(q) || it.englishName.toLowerCase().includes(q))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [items, query, selected]);

  if (!isOpen) return null;

  const add = (id: string) => {
    if (selected.length >= MAX_ITEMS || selected.includes(id)) return;
    setSelected([...selected, id]);
    setQuery('');
  };

  const remove = (id: string) => setSelected(selected.filter((s) => s !== id));

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chart) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const rel = (svgX - PAD_L) / chart.plotW;
    const idx = Math.max(0, Math.min(chart.times.length - 1, Math.round(rel * (chart.times.length - 1))));
    setHover(idx);
  };

  const hovered = chart && hover !== null ? hover : null;
  const hoverTime = chart && hovered !== null ? chart.times[hovered] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0b0f19] border border-white/5 shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-4 border-b border-white/5">
          <div>
            <h2 className="text-lg font-black text-white tracking-tight">{t('compare.title', lang)}</h2>
            <p className="text-[11px] text-neutral-500 mt-1">{t('compare.subtitle', lang)}</p>
          </div>
          <button
            onClick={onClose}
            aria-label={t('compare.close', lang)}
            className="h-8 w-8 shrink-0 rounded-lg bg-neutral-900/60 border border-white/5 flex items-center justify-center text-neutral-400 hover:text-white hover:border-white/15 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Selected slots + search */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2].map((slot) => {
                const it = picked[slot];
                if (!it) {
                  return (
                    <div
                      key={'slot-' + slot}
                      className="flex items-center gap-2 h-11 px-3 rounded-xl border border-dashed border-white/10 text-[11px] font-bold text-neutral-600"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t('compare.slot', lang)}
                    </div>
                  );
                }
                const color = SERIES_COLORS[slot % SERIES_COLORS.length];
                return (
                  <div
                    key={it.id}
                    className="flex items-center gap-2 h-11 pl-2 pr-1.5 rounded-xl border border-white/10 bg-neutral-900/50"
                  >
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <img src={it.image} alt="" className="h-7 w-7 object-contain" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                    <span className="text-[11px] font-bold text-neutral-200 max-w-[130px] truncate">{lang === 'ru' ? it.name : it.englishName}</span>
                    <span className="text-[10px] font-mono text-amber-400 ml-auto">{fmtPrice(it.value)}★</span>
                    <button
                      onClick={() => remove(it.id)}
                      aria-label={t('compare.remove', lang)}
                      className="h-6 w-6 rounded-md flex items-center justify-center text-neutral-500 hover:text-rose-400 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={selected.length >= MAX_ITEMS ? t('compare.limit', lang) : t('compare.search', lang)}
                disabled={selected.length >= MAX_ITEMS}
                className="w-full h-11 pl-9 pr-3 rounded-xl bg-neutral-900/50 border border-white/5 text-xs text-neutral-100 placeholder-neutral-500 outline-none focus:border-amber-500/40 focus:ring-1 focus:ring-amber-500/20 disabled:opacity-50 transition-all"
              />
              {results.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-10 rounded-xl border border-white/10 bg-[#0b0f19] shadow-2xl overflow-hidden">
                  {results.map((it) => (
                    <button
                      key={it.id}
                      onClick={() => add(it.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <img src={it.image} alt="" className="h-7 w-7 object-contain shrink-0" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                      <span className="flex-1 min-w-0 text-[11px] font-bold text-neutral-200 truncate">{lang === 'ru' ? it.name : it.englishName}</span>
                      <span className="text-[10px] font-mono text-amber-400">{fmtPrice(it.value)}★</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Chart */}
          <div className="flex items-center justify-between -mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">{mode === 'price' ? (lang === 'ru' ? 'Цена' : 'Price') : (lang === 'ru' ? 'Изменение %' : '% change')}</span>
            <button
              onClick={() => setMode(mode === 'price' ? 'pct' : 'price')}
              className="h-7 px-2.5 rounded-lg border border-white/10 bg-neutral-900/50 text-[10px] font-bold text-neutral-300 hover:text-amber-400 hover:border-amber-500/30 transition-colors cursor-pointer"
            >
              {mode === 'price' ? '★ → %' : '% → ★'}
            </button>
          </div>
          {!chart ? (
            <div className="h-[280px] rounded-xl border border-white/5 bg-neutral-900/30 flex flex-col items-center justify-center gap-2 text-center px-6">
              <p className="text-xs font-bold text-neutral-400">{t('compare.hint', lang)}</p>
              <p className="text-[10px] text-neutral-600">{t('compare.hint2', lang)}</p>
            </div>
          ) : (
            <div className="relative">
              <svg
                viewBox={'0 0 ' + CHART_W + ' ' + CHART_H}
                className="w-full h-auto select-none"
                onMouseMove={onMove}
                onMouseLeave={() => setHover(null)}
              >
                {/* Horizontal grid + percent labels */}
                {chart.ticks.map((tick) => (
                  <g key={'tick-' + tick.v}>
                    <line x1={PAD_L} x2={CHART_W - PAD_R} y1={tick.y} y2={tick.y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                    <text x={PAD_L - 8} y={tick.y + 3.5} textAnchor="end" className="chart-label-lg" fontSize="9" fill="#71717a" fontFamily="ui-monospace, monospace">
                      {mode === 'price' ? fmtPrice(tick.v) + '★' : (tick.v > 0 ? '+' : '') + tick.v.toFixed(0) + '%'}
                    </text>
                  </g>
                ))}

                {/* Zero line is the baseline every series is measured from */}
                {mode === 'pct' && (
                <line x1={PAD_L} x2={CHART_W - PAD_R} y1={chart.zeroY} y2={chart.zeroY} stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="3 4" />
                )}

                {/* X labels */}
                {chart.xTicks.map((tick) => (
                  <text key={'x-' + tick.x} x={tick.x} y={CHART_H - 8} textAnchor="middle" className="chart-label-lg" fontSize="9" fill="#71717a" fontFamily="ui-monospace, monospace">
                    {tick.label}
                  </text>
                ))}

                {/* Series */}
                {chart.series.map((s) => (
                  <path
                    key={'path-' + s.item.id}
                    d={chart.paths[chart.series.indexOf(s)]}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}

                {/* Hover guide + dots */}
                {hovered !== null && (
                  <g>
                    <line
                      x1={chart.xAt(chart.times[hovered])}
                      x2={chart.xAt(chart.times[hovered])}
                      y1={PAD_T}
                      y2={CHART_H - PAD_B}
                      stroke="rgba(255,255,255,0.25)"
                      strokeWidth="1"
                    />
                    {chart.series.map((s) => {
                      const v = s.vals[hovered];
                      if (v === null) return null;
                      return (
                        <circle
                          key={'dot-' + s.item.id}
                          cx={chart.xAt(chart.times[hovered])}
                          cy={chart.yAt(v)}
                          r="3.5"
                          fill={s.color}
                          stroke="#050506"
                          strokeWidth="2"
                        />
                      );
                    })}
                  </g>
                )}
              </svg>

              {hovered !== null && hoverTime !== null && (
                <div
                  className="pointer-events-none absolute top-2 z-10 min-w-[170px] rounded-lg border border-white/10 bg-[#08080a]/95 backdrop-blur px-3 py-2 shadow-xl"
                  style={{ left: ((chart.xAt(hoverTime) / CHART_W) * 100) + '%', transform: 'translateX(-50%)' }}
                >
                  <div className="text-[9px] font-mono text-neutral-500 mb-1.5">
                    {new Date(hoverTime).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </div>
                  <div className="space-y-1">
                    {chart.series.map((s) => (
                      <div key={'tip-' + s.item.id} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                        <span className="flex-1 text-[10px] text-neutral-300 truncate max-w-[120px]">{lang === 'ru' ? s.item.name : s.item.englishName}</span>
                        <span className="text-[10px] font-mono font-bold" style={{ color: s.color }}>{fmtPct(s.vals[hovered])}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Legend: current price and change over the whole window */}
          {chart && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {chart.series.map((s) => {
                const lastVal = [...s.vals].reverse().find((v) => v !== null) ?? null;
                const up = (lastVal ?? 0) >= 0;
                return (
                  <div key={'legend-' + s.item.id} className="flex items-center gap-2.5 rounded-xl border border-white/5 bg-neutral-900/40 px-3 py-2">
                    <img src={s.item.image} alt="" className="h-8 w-8 object-contain shrink-0" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-neutral-200 truncate">{lang === 'ru' ? s.item.name : s.item.englishName}</div>
                      <div className="text-[10px] font-mono text-neutral-500">{fmtPrice(s.item.value)}★</div>
                    </div>
                    <span className={'text-[11px] font-mono font-bold ' + (up ? 'text-emerald-400' : 'text-rose-400')}>
                      {fmtPct(lastVal)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
