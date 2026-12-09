import { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Search, ChevronLeft, LayoutGrid } from 'lucide-react';
import { transliterate } from './BeequipsPage';
import type { BSSItem } from '../data/items';
import { formatRollValue } from '../data/rollValue';
import { useItems } from '../data/itemsStore';
import type { Language } from '../locales';
import { t, translateCategory } from '../locales';
import { CATEGORY_ICON_ORDER, categoryIcon } from '../data/categoryIcons';
import RollText from './RollText';

interface ItemPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (item: BSSItem) => void;
  lang: Language;
  /** Category to start on, e.g. the filter chosen on the trade page. */
  initialCategory?: string;
}

export default function ItemPickerModal({ isOpen, onClose, onSelect, lang, initialCategory }: ItemPickerModalProps) {
  const items = useItems();
  const [searchQuery, setSearchQuery] = useState('');
  // null = the category grid; a string = the item grid for that category.
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [selectedBeequip, setSelectedBeequip] = useState<BSSItem | null>(null);

  // Reset state when opened. The trade page can hand us a category it has
  // already filtered by, so "vouchers" stays "vouchers" when the picker opens.
  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setSelectedCategory(initialCategory || null);
      setSelectedBeequip(null);
    }
  }, [isOpen, initialCategory]);

  // Lock body scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  // The card grid: one card per category, trade-relevant ones first, with a
  // live count. Icons are the same sticker images the catalogue uses, so the
  // grid reads like the item catalogue instead of a text menu.
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach(item => counts.set(item.category, (counts.get(item.category) || 0) + 1));
    const present = Array.from(counts.keys());
    const ordered = CATEGORY_ICON_ORDER.filter(cat => counts.has(cat));
    const rest = present.filter(cat => !CATEGORY_ICON_ORDER.includes(cat));
    return [...ordered, ...rest].map(name => ({
      name,
      count: counts.get(name) || 0,
      icon: categoryIcon(name),
    }));
  }, [items]);

  // Every view switch starts at the top; otherwise opening a long category
  // would land the user halfway down the list.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [selectedCategory]);

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      if (selectedCategory && selectedCategory !== 'Все' && item.category !== selectedCategory) return false;
      const query = searchQuery.toLowerCase();
      if (!query) return true;
      const transQ = transliterate(query);
      return (
        item.name.toLowerCase().includes(query) ||
        item.englishName.toLowerCase().includes(query) ||
        item.name.toLowerCase().includes(transQ) ||
        item.englishName.toLowerCase().includes(transQ)
      );
    });
  }, [items, searchQuery, selectedCategory]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-4xl max-h-[85vh] bg-[#0e1220] rounded-2xl border border-white/10 shadow-2xl overflow-hidden flex flex-col z-10"
        >
          {selectedBeequip ? (
            <>
              {/* Header for Beequip Roll Selection */}
              <div className="flex items-center justify-between p-4 border-b border-white/10 bg-neutral-900/50">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedBeequip(null)}
                    className="p-1.5 rounded-lg border border-white/5 bg-neutral-900/40 hover:bg-neutral-900/80 transition-all text-neutral-400 hover:text-neutral-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="flex items-center gap-2">
                    <div className="h-6 w-6 rounded bg-neutral-950/50 flex items-center justify-center p-0.5">
                      <img src={selectedBeequip.image} alt={selectedBeequip.name} className="w-full h-full object-contain" />
                    </div>
                    <h2 className="text-sm font-bold text-neutral-200">
                      {lang === 'ru' ? selectedBeequip.name : selectedBeequip.englishName}
                    </h2>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg border border-white/5 bg-neutral-900/40 hover:bg-neutral-900/80 transition-all text-neutral-400 hover:text-neutral-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              
              {/* Rolls List */}
              <div className="flex-1 overflow-y-auto p-4 bg-[#0b0f19] space-y-4">
                <p className="text-xs text-neutral-400 mb-2 font-medium px-1">
                  {lang === 'ru' ? 'Выберите конкретный ролл для обмена:' : 'Select a specific roll to trade:'}
                </p>
                {selectedBeequip.beequipData?.map((group, gIdx) => (
                  <div key={gIdx} className="rounded-xl border border-white/5 bg-neutral-950/60 p-3 space-y-2">
                    <h5 className="text-[10px] uppercase font-mono font-black text-neutral-500 tracking-wider select-none border-b border-white/5 pb-1">
                      <RollText text={group.groupName} />
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {group.rolls.map((roll, rIdx) => {
                        const valueText = formatRollValue(roll);
                        
                        let demandStyle = 'bg-neutral-800 text-neutral-400 border-neutral-700/20';
                        if (roll.demand === 'Хайп') demandStyle = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
                        else if (roll.demand === 'Высокий') demandStyle = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
                        else if (roll.demand === 'Средний') demandStyle = 'bg-blue-500/10 text-blue-400 border-blue-500/20';
                        else demandStyle = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';

                        return (
                          <button
                            key={rIdx}
                            onClick={() => {
                              const rollItem: BSSItem = {
                                ...selectedBeequip,
                                id: `${selectedBeequip.id}-roll-${roll.rollName.replace(/\s+/g, '-')}`,
                                name: `${selectedBeequip.name} (${roll.rollName})`,
                                englishName: `${selectedBeequip.englishName} (${roll.rollName})`,
                                value: roll.value,
                                valueLow: roll.valueLow,
                                valueHigh: roll.valueHigh,
                                demand: roll.demand,
                              };
                              onSelect(rollItem);
                            }}
                            className="flex flex-col text-left p-2.5 rounded-lg bg-neutral-900/40 hover:bg-neutral-900/80 hover:border-amber-500/30 transition-all border border-white/5 cursor-pointer group"
                          >
                            <span className="text-xs font-bold text-neutral-200 group-hover:text-amber-400 truncate mb-1 w-full" title={roll.rollName}>
                              <RollText text={roll.rollName} />
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-amber-400 bg-amber-400/5 px-1.5 py-0.5 rounded border border-amber-400/10 text-[10px]">
                                {valueText}
                              </span>
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${demandStyle}`}>
                                {roll.demand}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {/* Header */}
              <div className="flex items-center justify-between p-4 border-b border-white/10 bg-neutral-900/50">
                <h2 className="text-sm font-bold text-neutral-200 uppercase tracking-wider">
                  {lang === 'ru' ? 'Выберите предмет' : 'Select an item'}
                </h2>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg border border-white/5 bg-neutral-900/40 hover:bg-neutral-900/80 transition-all text-neutral-400 hover:text-neutral-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Search stays on top, like the reference site: typing jumps
                  straight to a flat list across every category. */}
              <div className="px-4 py-3 border-b border-white/10 bg-neutral-900/30">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('catalog.search.placeholder', lang)}
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-neutral-950/50 border border-white/10 text-neutral-200 text-sm outline-none focus:border-amber-500/50 transition-colors"
                    autoFocus
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      aria-label={lang === 'ru' ? 'Очистить' : 'Clear'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-500 hover:text-neutral-200 hover:bg-white/5 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Body: category cards first, then the items of the chosen one. */}
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 bg-[#0b0f19]">
                {selectedCategory === null && !searchQuery.trim() ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    <button
                      onClick={() => setSelectedCategory('Все')}
                      className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/10 bg-neutral-900/30 p-3 min-h-[134px] hover:border-amber-500/40 hover:bg-neutral-900/60 transition-all"
                    >
                      <span className="relative h-14 w-14 rounded-xl bg-amber-500/10 flex items-center justify-center overflow-hidden">
                        <LayoutGrid className="absolute h-7 w-7 text-amber-400" />
                        <img
                          src="/stickers/cat/all-categories.webp"
                          alt=""
                          loading="lazy"
                          className="relative h-14 w-14 object-contain group-hover:scale-105 transition-transform duration-300"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      </span>
                      <span className="text-[11px] font-bold text-neutral-300 group-hover:text-amber-400 text-center leading-tight">
                        {lang === 'ru' ? 'Все предметы' : 'All items'}
                      </span>
                      <span className="text-[9px] font-mono text-neutral-500">{items.length}</span>
                    </button>

                    {categories.map(cat => (
                      <button
                        key={cat.name}
                        onClick={() => setSelectedCategory(cat.name)}
                        title={translateCategory(cat.name, lang)}
                        className="group flex flex-col items-center gap-2 rounded-2xl border border-white/5 bg-[#0e1220]/60 p-3 min-h-[134px] hover:border-amber-500/40 hover:bg-neutral-900/70 transition-all"
                      >
                        <span className="h-16 w-16 rounded-xl bg-neutral-950/50 flex items-center justify-center overflow-hidden">
                          {cat.icon ? (
                            <img
                              src={cat.icon.src}
                              alt=""
                              loading="lazy"
                              className="h-14 w-14 object-contain group-hover:scale-105 transition-transform duration-300"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                          ) : (
                            <LayoutGrid className="h-6 w-6 text-neutral-500" />
                          )}
                        </span>
                        <span className="text-[11px] font-bold text-neutral-300 group-hover:text-amber-400 text-center leading-tight line-clamp-2">
                          {translateCategory(cat.name, lang)}
                        </span>
                        <span className="text-[9px] font-mono text-neutral-500">{cat.count}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    {/* Breadcrumb back to the grid, with the chosen category. */}
                    <div className="flex items-center gap-2 mb-3">
                      <button
                        onClick={() => { setSelectedCategory(null); setSearchQuery(''); }}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/5 bg-neutral-900/50 hover:bg-neutral-900/80 text-neutral-400 hover:text-neutral-200 transition-all"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">
                          {lang === 'ru' ? 'Категории' : 'Categories'}
                        </span>
                      </button>
                      <div className="flex items-center gap-2 ml-1 min-w-0">
                        {selectedCategory === 'Все' && (
                          <img
                            src="/stickers/cat/all-categories.webp"
                            alt=""
                            className="h-6 w-6 object-contain shrink-0"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        {selectedCategory && selectedCategory !== 'Все' && categoryIcon(selectedCategory) && (
                          <img
                            src={categoryIcon(selectedCategory)!.src}
                            alt=""
                            className="h-6 w-6 object-contain shrink-0"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        <span className="text-xs font-bold text-neutral-200 truncate">
                          {selectedCategory === null
                            ? (lang === 'ru' ? 'Результаты поиска' : 'Search results')
                            : selectedCategory === 'Все'
                              ? (lang === 'ru' ? 'Все предметы' : 'All items')
                              : translateCategory(selectedCategory, lang)}
                        </span>
                        <span className="text-[10px] font-mono text-neutral-500 shrink-0">{filteredItems.length}</span>
                      </div>
                    </div>

                    {filteredItems.length > 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {filteredItems.map((item) => (
                          <button
                            key={item.id}
                            onClick={() => {
                              if (item.category === 'Биквипы' && item.beequipData) {
                                setSelectedBeequip(item);
                              } else {
                                onSelect(item);
                              }
                            }}
                            className="flex flex-col items-center p-3 rounded-xl bg-neutral-900/40 border border-white/5 hover:bg-neutral-900/80 hover:border-amber-500/30 transition-all cursor-pointer group text-center"
                          >
                            <div className="h-12 w-12 rounded-lg bg-neutral-950/50 mb-3 flex items-center justify-center overflow-hidden shrink-0">
                              <img
                                src={item.image}
                                alt={item.name}
                                className="h-10 w-10 object-contain group-hover:scale-110 transition-transform duration-300"
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                            </div>
                            <span className="text-[10px] sm:text-xs font-bold text-neutral-300 group-hover:text-amber-400 line-clamp-2 leading-tight">
                              {lang === 'ru' ? item.name : item.englishName}
                            </span>
                            {(selectedCategory === 'Все' || selectedCategory === null) && (
                              <span className="text-[9px] text-neutral-500 font-bold mt-0.5 truncate max-w-full">
                                {translateCategory(item.category, lang)}
                              </span>
                            )}
                            {item.category !== 'Биквипы' && (
                              <div className="flex flex-col items-center mt-1">
                                <span className="text-xs font-black text-amber-400 font-mono">
                                  {Number(item.value.toFixed(2))}★
                                </span>
                                {item.valueLow !== item.valueHigh && (
                                  <span className="text-[9px] text-neutral-500 font-bold font-mono leading-none mt-0.5">
                                    {Number(item.valueLow.toFixed(2))} - {Number(item.valueHigh.toFixed(2))}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center h-44 gap-3 text-neutral-500 text-sm">
                        <span>{t('catalog.empty', lang)}</span>
                        {selectedCategory && selectedCategory !== 'Все' && searchQuery.trim() && (
                          <button
                            onClick={() => setSelectedCategory(null)}
                            className="px-3 py-1.5 rounded-lg border border-white/10 bg-neutral-900/60 hover:border-amber-500/40 hover:text-amber-400 text-xs font-bold transition-all"
                          >
                            {lang === 'ru' ? 'Искать во всех категориях' : 'Search all categories'}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
