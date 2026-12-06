import { useEffect, useRef } from 'react';

/**
 * The sticker wall behind the app.
 *
 * The engine itself lives in `public/sticker-wall.js`, because the prerendered
 * item pages are plain HTML with no React and need exactly the same wall. This
 * component only mounts that engine into its holder and tears it down again.
 *
 * Rules the engine enforces on its own: light theme gets the same wall painted
 * pale, "Reduce Motion" draws it finished instead of animating, data-saver
 * connections skip it, and localStorage `bss_sticker_bg = 'off'` disables it.
 */

type WallHandle = { destroy: () => void };
type WallApi = { mount: (opts: { root?: HTMLElement; theme?: string }) => WallHandle };

function wallApi(): WallApi | undefined {
  return (window as unknown as { BSSStickerWall?: WallApi }).BSSStickerWall;
}

export default function StickerBackground({
  theme,
  enabled = true,
}: {
  theme?: string;
  enabled?: boolean;
}) {
  const holder = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = holder.current;
    if (!root || !enabled) return;

    let cancelled = false;
    let handle: WallHandle | null = null;
    let injected: HTMLScriptElement | null = null;

    const mount = () => {
      if (cancelled || !holder.current) return;
      const api = wallApi();
      if (!api) return;
      handle = api.mount({ root: holder.current, theme });
    };

    if (wallApi()) {
      mount();
    } else {
      injected = document.createElement('script');
      injected.src = '/sticker-wall.js';
      injected.async = true;
      injected.onload = mount;
      document.head.appendChild(injected);
    }

    return () => {
      cancelled = true;
      if (handle) handle.destroy();
      if (injected) injected.remove();
      root.classList.remove('is-ready');
    };
  }, [theme, enabled]);

  return <div ref={holder} className="sticker-bg" aria-hidden="true" />;
}
