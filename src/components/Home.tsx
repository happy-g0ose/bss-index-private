import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, TrendingUp, Calculator, Layers, Search, ArrowRight } from 'lucide-react';
import type { Language } from '../locales';
import { t, translateDemand } from '../locales';
import { useItems } from '../data/itemsStore';

interface HomeProps {
  onNavigate: (tab: 'catalog' | 'calculator') => void;
  onSearchClick: () => void;
  lang: Language;
}

// Popular display stickers with real details
/**
 * The four stickers featured on the home page.
 *
 * Only the names live here — the price, demand and colours are read from the
 * live item data. They used to be hardcoded in this file, which meant the
 * home page kept showing prices that no longer matched the catalogue
 * (Stick Cub at 23.50 while the catalogue said 15.5).
 */
const FEATURED_STICKERS = ['Stick Cub', 'Robo Cub', 'Star Cub', 'Leo Star Sign'];

export default function Home({ onNavigate, onSearchClick, lang }: HomeProps) {
  const items = useItems();
  const [stickers, setStickers] = useState(() =>
    FEATURED_STICKERS.map((name, index) => ({
      name,
      keyId: `sticker-${index}`,
    }))
  );

  /**
   * Merge a featured sticker with the live item data. A sticker whose name is
   * not in the catalogue (or a catalogue that has not loaded yet) falls back
   * to an empty card rather than showing a made-up price.
   */
  const resolveSticker = (sticker: { name: string; keyId: string }) => {
    const live = items.find((i) => i.englishName === sticker.name || i.name === sticker.name);
    if (!live) {
      return {
        ...sticker,
        value: '—',
        demand: '—',
        demandEn: '—',
        image: '',
        glow: 'rgba(255,255,255,.06)',
        borderColor: 'border-white/10',
        badge: 'bg-white/5 text-neutral-300 border-white/10',
      };
    }
    return {
      ...sticker,
      value: Number(live.value.toFixed(2)).toString(),
      demand: live.demand,
      demandEn: translateDemand(live.demand, 'en'),
      image: live.image,
      glow: live.glowColor,
      borderColor: live.borderColor,
      badge: live.badgeColor,
    };
  };

  const handleStickerClick = (index: number) => {
    if (items.length === 0) return;
    const randomIndex = Math.floor(Math.random() * items.length);
    const randomItem = items[randomIndex];

    setStickers(prev => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        name: randomItem.englishName || randomItem.name,
      };
      return updated;
    });
  };

  return (
    <div className="space-y-16 animate-in fade-in duration-500">
      {/* Hero Section */}
      <section className="relative rounded-3xl p-8 md:p-12 overflow-hidden border border-white/10 bg-[#0d1220]/70 backdrop-blur-xl min-h-[460px] flex flex-col justify-center">
        {/* A single hairline of light along the top edge — depth without haze. */}
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-500/45 to-transparent pointer-events-none" />
        {/* One warm light on the left only. There used to be an indigo field
            on the right, but on a near-black page it read as a blue stain. */}
        <div className="pointer-events-none absolute -left-24 -top-32 h-[420px] w-[420px] rounded-full bg-amber-500/[0.06] blur-3xl" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
          {/* Text Content */}
          <div className="lg:col-span-7 space-y-6 text-left">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-500/20 bg-amber-500/5 text-[10px] font-extrabold tracking-widest uppercase text-amber-400 select-none">
              <Sparkles className="h-3 w-3" />
              {t('hero.badge', lang)}
            </span>
            <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black tracking-tight text-white uppercase leading-tight font-sans">
              {t('home.hero.title1', lang)} <br />
              <span className="bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 bg-clip-text text-transparent">
                {t('home.hero.title2', lang)}
              </span>
            </h1>
            <p className="text-neutral-400 text-sm md:text-base max-w-xl leading-relaxed font-medium">
              {t('home.hero.desc', lang)}
            </p>

            {/* CTA Buttons */}
            <div className="flex flex-wrap gap-4 pt-2">
              <button
                onClick={() => onNavigate('catalog')}
                className="group px-6 py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:from-amber-300 hover:via-amber-400 hover:to-yellow-400 text-neutral-950 font-extrabold text-xs tracking-wider uppercase transition-all duration-300 flex items-center gap-2 shadow-lg shadow-amber-500/25 hover:shadow-amber-400/35 hover:scale-[1.02] cursor-pointer"
              >
                <span>{t('home.btn.values', lang)}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>

              <button
                onClick={() => onNavigate('calculator')}
                className="px-6 py-3.5 rounded-xl bg-neutral-900/60 border border-white/10 hover:border-white/20 text-neutral-200 hover:text-white font-extrabold text-xs tracking-wider uppercase transition-all duration-300 flex items-center gap-2 hover:bg-neutral-900/80 cursor-pointer"
              >
                <Calculator className="h-4 w-4 text-amber-500" />
                <span>{t('home.btn.calc', lang)}</span>
              </button>
            </div>

            {/* A quiet line of facts instead of more decoration. */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-6 text-[11px] font-semibold text-neutral-500">
              <span><b className="font-mono text-sm text-neutral-200">{items.length}</b> {lang === 'ru' ? 'предметов' : 'items'}</span>
              <span className="h-3 w-px bg-white/10" />
              <span><b className="font-mono text-sm text-neutral-200">{new Set(items.map((i) => i.category)).size || 18}</b> {lang === 'ru' ? 'категорий' : 'categories'}</span>
              <span className="h-3 w-px bg-white/10" />
              <span className="text-emerald-400/90">{lang === 'ru' ? 'обновляется ежедневно' : 'updated daily'}</span>
            </div>
          </div>

          {/* Animated Float Stickers Side */}
          <div className="lg:col-span-5 hidden lg:grid grid-cols-2 gap-4 content-center">
            <div className="col-span-2 mb-1 flex items-center gap-3">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-neutral-500">
                {lang === 'ru' ? 'Сейчас в тренде' : 'Trending now'}
              </span>
              <span className="h-px flex-1 bg-white/[0.07]" />
            </div>
            <div className="contents">
              {stickers.map((raw, idx) => {
                const sticker = resolveSticker(raw);
                return (
                  <motion.div
                    key={sticker.keyId}
                    className="cursor-pointer select-none"
                    whileHover={{ y: -3 }}
                  >
                    <AnimatePresence mode="popLayout">
                      <motion.div 
                        key={sticker.name}
                        initial={{ scale: 0.85, y: 15, opacity: 0 }}
                        animate={{ scale: 1, y: 0, opacity: 1 }}
                        exit={{ scale: 0.85, y: -15, opacity: 0 }}
                        transition={{ 
                          type: 'spring', 
                          stiffness: 260, 
                          damping: 20 
                        }}
                        className="p-5 bg-white/[0.025] rounded-2xl border border-white/[0.07] flex flex-col items-center text-center gap-2.5 w-full transition-all duration-300 hover:border-amber-500/30 hover:bg-white/[0.04] hover:-translate-y-1"
                                                onClick={() => handleStickerClick(idx)}
                      >
                        {sticker.image ? (
                          <img
                            src={sticker.image}
                            alt={sticker.name}
                            className="h-16 w-16 object-contain"
                          />
                        ) : (
                          <div className="h-16 w-16 rounded-lg bg-white/5" />
                        )}
                        <div className="leading-tight">
                          <div className="font-mono text-base font-black text-amber-400">{sticker.value}<span className="ml-0.5 text-[9px] text-amber-500/70">★</span></div>
                          <div className="mt-1 text-[10px] font-semibold text-neutral-400 truncate w-28">{sticker.name}</div>
                          <span className={`inline-block text-[8px] font-bold px-1.5 py-0.5 rounded border mt-1 ${sticker.badge}`}>
                            {lang === 'ru' ? sticker.demand : sticker.demandEn}
                          </span>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Feature Showcase Grid */}
      <section className="space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h2 className="text-xl md:text-2xl font-black uppercase tracking-wider text-white">
            {t('home.features.title', lang)}
          </h2>
          <p className="text-xs md:text-sm text-neutral-400 font-medium">
            {t('home.features.desc', lang)}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Feature 1: Database */}
          <div className="p-6 rounded-2xl bg-neutral-900/40 border border-white/5 flex flex-col items-start text-left space-y-4 hover:border-amber-500/25 hover:-translate-y-1 transition-all duration-300">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-black uppercase text-white tracking-wider">
              {t('home.features.catalog.title', lang)}
            </h3>
            <p className="text-xs text-neutral-400 leading-relaxed font-medium">
              {t('home.features.catalog.desc', lang)}
            </p>
            <button
              onClick={() => onNavigate('catalog')}
              className="text-[10px] font-extrabold text-amber-400 hover:text-amber-300 uppercase tracking-widest flex items-center gap-1 transition-colors cursor-pointer pt-2 mt-auto"
            >
              <span>{lang === 'ru' ? 'Перейти' : 'Explore'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* Feature 2: Calculator */}
          <div className="p-6 rounded-2xl bg-neutral-900/40 border border-white/5 flex flex-col items-start text-left space-y-4 hover:border-amber-500/25 hover:-translate-y-1 transition-all duration-300">
            <div className="h-10 w-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Calculator className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-black uppercase text-white tracking-wider">
              {t('home.features.calc.title', lang)}
            </h3>
            <p className="text-xs text-neutral-400 leading-relaxed font-medium">
              {t('home.features.calc.desc', lang)}
            </p>
            <button
              onClick={() => onNavigate('calculator')}
              className="text-[10px] font-extrabold text-amber-400 hover:text-amber-300 uppercase tracking-widest flex items-center gap-1 transition-colors cursor-pointer pt-2 mt-auto"
            >
              <span>{lang === 'ru' ? 'Открыть' : 'Open'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* Feature 3: Search */}
          <div className="p-6 rounded-2xl bg-neutral-900/40 border border-white/5 flex flex-col items-start text-left space-y-4 hover:border-amber-500/25 hover:-translate-y-1 transition-all duration-300">
            <div className="h-10 w-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Search className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-black uppercase text-white tracking-wider">
              {t('home.features.search.title', lang)}
            </h3>
            <p className="text-xs text-neutral-400 leading-relaxed font-medium">
              {t('home.features.search.desc', lang)}
            </p>
            <button
              onClick={onSearchClick}
              className="text-[10px] font-extrabold text-amber-400 hover:text-amber-300 uppercase tracking-widest flex items-center gap-1 transition-colors cursor-pointer pt-2 mt-auto"
            >
              <span>{lang === 'ru' ? 'Искать' : 'Search'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </section>

      {/* Popular Items Showcase */}
      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-amber-500" />
            <span>{t('home.popular.title', lang)}</span>
          </h2>
          <button
            onClick={() => onNavigate('catalog')}
            className="text-[10px] font-bold text-neutral-400 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
          >
            <span>{lang === 'ru' ? 'Показать все' : 'Show all'}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {stickers.map((raw) => {
            const sticker = resolveSticker(raw);
            return (
            <div
              key={`pop-${sticker.name}`}
              onClick={() => onNavigate('catalog')}
              className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] hover:border-amber-500/25 hover:bg-white/[0.04] transition-all duration-300 cursor-pointer flex flex-col items-center text-center space-y-3 relative group"
            >
              <div 
                className="h-16 w-16 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 duration-300"
                style={{ background: sticker.glow }}
              >
                {sticker.image ? (
                  <img
                    src={sticker.image}
                    alt={sticker.name}
                    className="h-12 w-12 object-contain drop-shadow-[_4px_10px_rgba(0,0,0,0.3)]"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-lg bg-white/5" />
                )}
              </div>

              <div className="w-full">
                <p className="font-mono text-base font-black text-amber-400 leading-none">
                  {sticker.value}<span className="ml-0.5 text-[10px] font-bold text-amber-500/70">★</span>
                </p>
                <h4 className="mt-1.5 text-[11px] font-semibold text-neutral-300 truncate w-32 mx-auto">
                  {sticker.name}
                </h4>
              </div>

              <span className={`text-[8px] font-bold px-2 py-0.5 rounded-full border ${sticker.badge}`}>
                {lang === 'ru' ? sticker.demand : sticker.demandEn}
              </span>
            </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
