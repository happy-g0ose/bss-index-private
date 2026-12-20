import { useState } from 'react';
import type { MouseEvent } from 'react';
import { motion, type Variants } from 'framer-motion';
import { TrendingUp, TrendingDown, Minus, Plus, Star } from 'lucide-react';
import { transliterate, resolveQuery, getStatBadgesForGroup, RU_ABBR_MAP, STAT_ABBR_LABELS } from './BeequipsPage';
import RollText from './RollText';
import type { BSSItem } from '../data/items';
import { formatRollValue } from '../data/rollValue';
import type { Language } from '../locales';
import { t, translateDemand, translateCategory } from '../locales';

interface ItemCardProps {
  item: BSSItem;
  onClick: () => void;
  onAddToSideA: (item: BSSItem) => void;
  onAddToSideB: (item: BSSItem) => void;
  index: number;
  lang: Language;
  searchQuery?: string;
  showWeekBadge?: boolean;
  showSparkline?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
}

export default function ItemCard({ item, onClick, onAddToSideA, onAddToSideB, index: _index, lang, searchQuery, showWeekBadge = true, showSparkline = true, isFavorite = false, onToggleFavorite }: ItemCardProps) {
  const [coords, setCoords] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setCoords({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const getDemandColor = (demand: BSSItem['demand']) => {
    switch (demand) {
      case 'Хайп':
        return 'bg-red-500/15 text-red-400 border-red-500/30 animate-pulse';
      case 'Высокий':
        return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
      case 'Средний':
        return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
      case 'Низкий':
      default:
        return 'bg-neutral-800 text-neutral-400 border-neutral-700/50';
    }
  };

  const getStabilityIcon = (stability: BSSItem['stability']) => {
    switch (stability) {
      case 'Растет':
        return (
          <span className="flex items-center gap-1 text-emerald-400 text-xs font-semibold">
            <TrendingUp className="h-3.5 w-3.5" /> {t('item.stability.up', lang)}
          </span>
        );
      case 'Падает':
        return (
          <span className="flex items-center gap-1 text-red-400 text-xs font-semibold">
            <TrendingDown className="h-3.5 w-3.5" /> {t('item.stability.down', lang)}
          </span>
        );
      case 'Стабильно':
      default:
        return (
          <span className="flex items-center gap-1 text-neutral-400 text-xs font-semibold">
            <Minus className="h-3.5 w-3.5" /> {t('item.stability.stable', lang)}
          </span>
        );
    }
  };

  // Card staggered animation entrance
  const cardVariants: Variants = {
    hidden: { opacity: 0, y: 12 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.4,
        ease: [0.25, 0.46, 0.45, 0.94],
      },
    },
    exit: {
      opacity: 0,
      y: 8,
      transition: {
        duration: 0.18,
      },
    },
  };

  // Week-over-week price change.
  //
  // It used to be derived here, from the raw history, by taking the *nearest*
  // snapshot — which disagreed with the API (that one interpolates) and
  // produced figures like +180% where the API said +12.7%. The change is now
  // computed once at build time in scripts/lib/change.cjs and shipped with the
  // data, so every surface shows the same number.
  const weekChange = showWeekBadge ? (item.change7d ?? null) : null;

  // Tiny trend line for the card: the last 14 snapshots, min/max scaled.
  // It is decoration, not a precise chart — the modal has the real one — but
  // it lets the eye spot a spike while scrolling the grid.
  const spark = (() => {
    // Beequips are not priced like stickers (their value lives in the rolls),
    // so a price trend line there is noise — the user asked to drop it.
    if (!showSparkline || item.category === 'Биквипы') return null;
    const prices = (item.historicalPrices || []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    if (prices.length < 3) return null;
    const pts = prices.slice(-14);
    const lo = Math.min(...pts);
    const hi = Math.max(...pts);
    const span = hi - lo || 1;
    const path = pts
      .map((v, i) => {
        const x = (i / (pts.length - 1)) * 100;
        const y = 19 - ((v - lo) / span) * 16;
        return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
      })
      .join(' ');
    return { path, up: pts[pts.length - 1] >= pts[0] };
  })();

  // Custom vector background illustration matching categories
  const renderItemIllustration = () => {
    const iconColor = item.textColor;
    if (item.category === 'Звездные знаки') {
      return (
        <svg className={`h-12 w-12 ${iconColor} opacity-80`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m11.314 11.314l.707-.707M12 8a4 4 0 100 8 4 4 0 000-8z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 5.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13z" strokeDasharray="2 2" />
        </svg>
      );
    }
    if (item.category === 'Ваучеры') {
      return (
        <svg className={`h-12 w-12 ${iconColor} opacity-80`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
    }
    if (item.category === 'Скины на каба') {
      return (
        <svg className={`h-12 w-12 ${iconColor} opacity-80`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
        </svg>
      );
    }
    // Bee stickers or fields
    return (
      <svg className={`h-12 w-12 ${iconColor} opacity-85`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.003 9.003 0 008.361-5.638L19.45 13H4.55l-.911 2.362A9.003 9.003 0 0012 21zM20.5 10c0-1.657-1.343-3-3-3H12V3h-1v4H6.5c-1.657 0-3 1.343-3 3v2h17v-2z" />
      </svg>
    );
  };

  const [imageError, setImageError] = useState(false);

  return (
    <motion.div
      layout
      variants={cardVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      whileHover={{ y: -4, scale: 1.008 }}
      whileTap={{ scale: 0.99 }}
      onMouseMove={handleMouseMove}
      onClick={onClick}
      style={{ '--hover-glow': item.glowColor } as any}
      className={`break-inside-avoid mb-4 group relative rounded-2xl p-5 md:p-6 flex flex-col justify-between overflow-hidden cursor-pointer glass-card glass-card-hover border ${item.borderColor} ring-1 ring-black/10 dark:ring-white/15`}
    >
      {/* Dynamic mouse glow overlay */}
      <div
        className="absolute -inset-px opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-0"
        style={{
          background: `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, ${item.glowColor}, transparent 80%)`,
        }}
      />

      {/* Category Header */}
      <div className="relative z-10 flex justify-between items-center w-full gap-2">
        <span className={`text-[10px] uppercase font-extrabold tracking-wider px-2.5 py-0.5 rounded border ${item.badgeColor}`}>
          {translateCategory(item.category, lang)}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {weekChange !== null && Math.abs(weekChange) >= 1 && (
            <span
              title={t('item.change.week', lang)}
              className={`flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded border select-none ${
                weekChange > 0
                  ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/25'
                  : 'bg-red-500/10 text-red-500 border-red-500/25'
              }`}
            >
              {weekChange > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {weekChange > 0 ? '+' : ''}{weekChange.toFixed(0)}%
            </span>
          )}
          {onToggleFavorite && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(item.id);
              }}
              aria-label={t(isFavorite ? 'item.favorite.remove' : 'item.favorite.add', lang)}
              title={t(isFavorite ? 'item.favorite.remove' : 'item.favorite.add', lang)}
              aria-pressed={isFavorite}
              className={`h-6 w-6 shrink-0 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                isFavorite
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-400 hover:bg-amber-500/25'
                  : 'bg-neutral-900/50 border-white/5 text-neutral-500 hover:text-amber-400 hover:border-amber-500/30'
              }`}
            >
              <Star className="h-3.5 w-3.5" fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>
      </div>

      {/* Center Layout: Visual SVG + Info */}
      <div className="relative z-10 flex items-center gap-4 my-4 flex-1">
        <div className="h-16 w-16 rounded-xl bg-neutral-900/60 border border-white/5 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform duration-300 overflow-hidden shrink-0 select-none">
          {imageError ? (
            renderItemIllustration()
          ) : (
            <img
              src={item.image}
              alt={item.name}
              loading="lazy"
              onError={() => setImageError(true)}
              className="h-12 w-12 object-contain"
            />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-neutral-100 group-hover:text-white transition-colors truncate">
            {lang === 'ru' ? item.name : item.englishName}
          </h3>
          {lang === 'ru' && item.name !== item.englishName && (
            <span className="text-xs text-neutral-400 font-mono block">
              {item.englishName}
            </span>
          )}
        </div>
      </div>

      {/* Sparkline: last 14 snapshots */}
      {spark && (
        <div className="relative z-10 -mt-1 mb-1 select-none" aria-hidden="true">
          <svg viewBox="0 0 100 22" preserveAspectRatio="none" className="w-full h-[22px] opacity-75">
            <path
              d={spark.path}
              fill="none"
              stroke={spark.up ? '#34d399' : '#fb7185'}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      )}

      {/* Stats and Calculator triggers */}
      <div className="relative z-10 pt-4 border-t border-white/5 space-y-4">
        {/* Core details - hidden for Beequips since their base price is not important */}
        {item.category !== 'Биквипы' ? (
          <div className="flex justify-between items-center text-xs select-none">
            <div className="text-left">
              <div className="text-[10px] text-neutral-500 uppercase tracking-widest">{t('item.value', lang)}</div>
              <div className="flex flex-col items-start leading-none mt-1">
                <span className="text-base font-black text-amber-400 font-mono flex items-center gap-0.5">
                  {Number(item.value.toFixed(2))} <span className="text-[10px] font-normal text-amber-500">★</span>
                </span>
                {item.valueLow !== item.valueHigh && (
                  <span className="text-[10px] text-neutral-500 font-bold font-mono">
                    {Number(item.valueLow.toFixed(2))} - {Number(item.valueHigh.toFixed(2))}
                  </span>
                )}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] text-neutral-500 uppercase tracking-widest">{t('item.demand', lang)}</div>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border block mt-0.5 ${getDemandColor(item.demand)}`}>
                {translateDemand(item.demand, lang)}
              </span>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-neutral-500 uppercase tracking-widest">{t('item.stability', lang)}</div>
              <div className="mt-0.5 flex justify-end">
                {getStabilityIcon(item.stability)}
              </div>
            </div>
          </div>
        ) : (
          /* For Beequips, if there's a search query matching a roll, display the matched rolls */
          searchQuery && item.beequipData && (() => {
            const raw = searchQuery.trim().toLowerCase();
            const transRaw = transliterate(raw);
            const { statAbbr } = resolveQuery(raw);
            if (!raw) return null;
            
            const words = raw.split(/\s+/).filter(Boolean);
            const remainingWords = words.filter(word => {
              const upper = word.toUpperCase();
              return !RU_ABBR_MAP[word] && !STAT_ABBR_LABELS[upper];
            });

            const matches: any[] = [];
            item.beequipData.forEach(group => {
              const badges = getStatBadgesForGroup(group.groupName, group.rolls);
              const isStatMatch = statAbbr && badges.includes(statAbbr);
              const isGroupMatch = group.groupName.toLowerCase().includes(raw) || group.groupName.toLowerCase().includes(transRaw);

              if (isStatMatch || isGroupMatch) {
                if (remainingWords.length > 0) {
                  group.rolls.forEach(roll => {
                    const rollLower = roll.rollName.toLowerCase();
                    const groupLower = group.groupName.toLowerCase();
                    const matchesAllRemaining = remainingWords.every(w => {
                      const transW = transliterate(w);
                      return rollLower.includes(w) || rollLower.includes(transW) || groupLower.includes(w) || groupLower.includes(transW);
                    });
                    if (matchesAllRemaining) {
                      matches.push(roll);
                    }
                  });
                } else {
                  matches.push(...group.rolls);
                }
              } else {
                group.rolls.forEach(roll => {
                  const rollLower = roll.rollName.toLowerCase();
                  const matchesAll = words.every(w => {
                    const transW = transliterate(w);
                    return rollLower.includes(w) || rollLower.includes(transW);
                  });
                  if (matchesAll) {
                    matches.push(roll);
                  }
                });
              }
            });
            
            if (matches.length === 0) return null;
            
            return (
              <div className="space-y-2 mt-2">
                {matches.map((roll, rIdx) => {
                  let demandStyle = 'bg-neutral-800 text-neutral-400 border-neutral-700/20';
                  if (roll.demand === 'Хайп') demandStyle = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
                  else if (roll.demand === 'Высокий') demandStyle = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
                  else if (roll.demand === 'Средний') demandStyle = 'bg-blue-500/10 text-blue-400 border-blue-500/20';
                  else demandStyle = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';

                  const valueText = formatRollValue(roll);

                  return (
                    <div key={rIdx} className="flex items-center justify-between gap-2 text-xs p-1.5 rounded-lg bg-neutral-900/40 border border-white/5">
                      <span className="font-medium text-neutral-200 flex-1 break-words pr-1 leading-snug">
                        <RollText text={roll.rollName} />
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono font-bold text-amber-400 bg-amber-400/5 px-1.5 py-0.5 rounded border border-amber-400/10 whitespace-nowrap text-[10px]">
                          {valueText}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${demandStyle}`}>
                          {roll.demand}
                        </span>
                        <div className="flex items-center gap-0.5 ml-0.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              const rollItem = { ...item, id: `${item.id}-roll-${roll.rollName.replace(/\s+/g, '-')}`, name: `${item.name} (${roll.rollName})`, englishName: `${item.englishName} (${roll.rollName})`, value: roll.value, valueLow: roll.valueLow, valueHigh: roll.valueHigh, demand: roll.demand };
                              onAddToSideA(rollItem);
                            }}
                            className="w-5 h-5 flex items-center justify-center rounded bg-violet-600 hover:bg-violet-500 text-white font-bold cursor-pointer transition-colors"
                          >
                            <span className="text-[9px]">+A</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              const rollItem = { ...item, id: `${item.id}-roll-${roll.rollName.replace(/\s+/g, '-')}`, name: `${item.name} (${roll.rollName})`, englishName: `${item.englishName} (${roll.rollName})`, value: roll.value, valueLow: roll.valueLow, valueHigh: roll.valueHigh, demand: roll.demand };
                              onAddToSideB(rollItem);
                            }}
                            className="w-5 h-5 flex items-center justify-center rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer transition-colors"
                          >
                            <span className="text-[9px]">+B</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()
        )}

        {/* Quick Add buttons */}
        {item.category !== 'Биквипы' && (
          <div className="grid grid-cols-2 gap-2 select-none">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAddToSideA(item);
              }}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg border border-violet-500/25 bg-violet-600/10 hover:bg-violet-600/25 hover:border-violet-500/50 text-[10px] font-bold text-violet-300 transition-all duration-200 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              {t('item.addA', lang)}
            </button>
            
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAddToSideB(item);
              }}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg border border-emerald-500/25 bg-emerald-600/10 hover:bg-emerald-600/25 hover:border-emerald-500/50 text-[10px] font-bold text-emerald-300 transition-all duration-200 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              {t('item.addB', lang)}
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
