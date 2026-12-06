/**
 * Category icons are collages, not single stickers.
 *
 * Each card shows several real items from its own category stacked together,
 * so "Star Signs" reads as the whole set of signs rather than one zodiac
 * sticker. Built by scripts/make_category_icons.py from stickers/manifest.json
 * and written to public/stickers/cat/, so they load instantly.
 *
 * The order below is tuned so the categories people trade most (vouchers, bee
 * stickers, cub skins) come first.
 */
export interface CategoryIcon {
  /** Local image path. */
  src: string;
  /** Short description for alt text, e.g. "12 items". */
  sample: string;
}

export const CATEGORY_ICONS: Record<string, CategoryIcon> = {
  "Ваучеры": { src: '/stickers/cat/vouchers.webp', sample: "6 items" },
  "Стикеры пчел": { src: '/stickers/cat/bee-stickers.webp', sample: "17 items" },
  "Скины на каба": { src: '/stickers/cat/cub-skins.webp', sample: "12 items" },
  "Скины на улей": { src: '/stickers/cat/hive-skins.webp', sample: "12 items" },
  "Биквипы": { src: '/stickers/cat/beequips.webp', sample: "41 items" },
  "Стикеры медведей": { src: '/stickers/cat/bear-stickers.webp', sample: "14 items" },
  "Стикеры мобов": { src: '/stickers/cat/mob-stickers.webp', sample: "18 items" },
  "Искусство": { src: '/stickers/cat/art.webp', sample: "12 items" },
  "Драгоценности": { src: '/stickers/cat/gems.webp', sample: "16 items" },
  "Иконки нектара": { src: '/stickers/cat/nectar-icons.webp', sample: "5 items" },
  "Цветы": { src: '/stickers/cat/flowers.webp', sample: "5 items" },
  "Грибы": { src: '/stickers/cat/mushrooms.webp', sample: "10 items" },
  "Листья": { src: '/stickers/cat/leaves.webp', sample: "11 items" },
  "Инструменты": { src: '/stickers/cat/tools.webp', sample: "19 items" },
  "Марки": { src: '/stickers/cat/stamps.webp', sample: "19 items" },
  "Стикеры Пчелождества": { src: '/stickers/cat/beesmas-stickers.webp', sample: "11 items" },
  "Звездные знаки": { src: '/stickers/cat/star-signs.webp', sample: "12 items" },
  "Разное": { src: '/stickers/cat/misc.webp', sample: "90 items" },
};

/** Categories in display order, with "Все" already handled by the UI. */
export const CATEGORY_ICON_ORDER: string[] = ["Ваучеры","Стикеры пчел","Скины на каба","Скины на улей","Биквипы","Стикеры медведей","Стикеры мобов","Искусство","Драгоценности","Иконки нектара","Цветы","Грибы","Листья","Инструменты","Марки","Стикеры Пчелождества","Звездные знаки","Разное"];

export function categoryIcon(category: string): CategoryIcon | undefined {
  return CATEGORY_ICONS[category];
}
