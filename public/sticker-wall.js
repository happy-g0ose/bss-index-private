/**
 * The sticker wall behind the site.
 *
 * Plain JavaScript on purpose: the catalogue and the app already use it
 * (src/components/StickerBackground.tsx loads this file), and the prerendered
 * item pages are static HTML with no React, so the same engine has to run
 * without a framework. One implementation, two surfaces.
 *
 * Usage:
 *   const wall = window.BSSStickerWall.mount({ root: el, theme: 'dark' });
 *   wall.destroy();
 *
 * Behaviour:
 *  - stickers sweep in diagonally from the top-left corner, like the printed
 *    poster (same layout rules, same seed), then the canvas goes still;
 *  - the sweep starts as soon as the first couple of dozen images are decoded,
 *    not after all 330, so the wall is already moving while the page is still
 *    settling. Images are fetched in the same order the sweep reveals them;
 *  - a heavy dark scrim plus a vignette keep text readable;
 *  - light theme, "reduced motion" and data-saver connections are respected:
 *    reduced motion draws the finished wall immediately, data-saver skips it.
 */
(function () {
  'use strict';

  var DIR = '/stickers/';
  var ATLAS_META = '/stickers/atlas.json';
  var SEED = 7;
  var OVERLAP = 1.55;
  var ROTATION = 11;
  var SWEEP_MS = 4200;
  var FADE_MS = 520;
  // After the reveal the wall stays: stickers never fade out. They only keep
  // a slow live-wallpaper drift once they have all arrived.
  var DELAY_MS = 40;
  var SCRIM = 0.87;
  // Light theme: the same wall, washed towards the white surface instead of
  // black, so it reads as a pale texture rather than a dark stain.
  var LIGHT_BASE = '#f3f4f6';
  var LIGHT_SCRIM = 0.6;
  var LOAD_CONCURRENCY = 20;
  // Enough decoded stickers to fill the top-left corner: the sweep can begin.
  var START_AFTER = 16;

  function makeRng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function easeOut(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function clamp01(t) {
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  function stored(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function reducedMotion() {
    if (stored('bss_motion') === 'reduced') return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function saveData() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!c) return false;
    if (c.saveData) return true;
    return /(^|-)(slow-)?2g$/.test(c.effectiveType || '');
  }

  /** Should the wall run at all on this visit? */
  function isEnabled(theme) {
    if (stored('bss_sticker_bg') === 'off') return false;
    if (saveData()) return false;
    return true;
  }

  /** Light theme paints the wall pale instead of dark. */
  function isLight(theme) {
    return theme === 'light' || document.documentElement.classList.contains('light');
  }

  function makeSprite(img, side, angle, rect) {
    // rect = [x, y, w, h] inside the atlas image; absent when the old
    // per-file fallback loaded a standalone sticker.
    var sw = rect ? rect[2] : (img.naturalWidth || img.width);
    var sh = rect ? rect[3] : (img.naturalHeight || img.height);
    var k = side / Math.max(sw, sh);
    var w = Math.max(1, Math.round(sw * k));
    var h = Math.max(1, Math.round(sh * k));
    var diag = Math.ceil(Math.hypot(w, h)) + 2;
    var canvas = document.createElement('canvas');
    canvas.width = diag;
    canvas.height = diag;
    var g = canvas.getContext('2d');
    if (!g) return canvas;
    g.translate(diag / 2, diag / 2);
    g.rotate((angle * Math.PI) / 180);
    if (rect) g.drawImage(img, rect[0], rect[1], sw, sh, -w / 2, -h / 2, w, h);
    else g.drawImage(img, -w / 2, -h / 2, w, h);
    return canvas;
  }

  /**
   * Same placement rules as scripts/make_a4_sheet.py, scaled to the viewport.
   *
   * Only positions are computed here: each slot points at a file index and its
   * image/canvas are filled in later, so the layout can be built before a single
   * sticker has downloaded.
   */
  function layoutSlots(count, w, h) {
    var rng = makeRng(SEED);
    var cols = Math.max(6, Math.round(Math.sqrt(count * (w / h))));
    var rows = Math.ceil(count / cols);
    var cellW = w / cols;
    var cellH = h / rows;
    var side = Math.max(cellW, cellH) * OVERLAP;

    var order = [];
    for (var i = 0; i < count; i += 1) order.push(i);
    for (var j = order.length - 1; j > 0; j -= 1) {
      var k = Math.floor(rng() * (j + 1));
      var swap = order[j];
      order[j] = order[k];
      order[k] = swap;
    }

    var out = [];
    var placed = 0;
    for (var row = 0; row < rows && placed < count; row += 1) {
      var offset = row % 2 ? cellW / 2 : 0;
      for (var col = 0; col < cols && placed < count; col += 1) {
        var cx = col * cellW + offset + cellW / 2 + (rng() - 0.5) * 16;
        var cy = row * cellH + cellH / 2 + (rng() - 0.5) * 16;
        out.push({
          file: order[placed],
          x: cx,
          y: cy,
          angle: (rng() * 2 - 1) * ROTATION,
          side: side,
          t: (cx / w + cy / h) / 2,
          img: null,
          canvas: null,
        });
        placed += 1;
      }
    }

    out.sort(function (a, b) {
      return a.t - b.t;
    });
    var first = out[0] ? out[0].t : 0;
    var span = (out[out.length - 1] ? out[out.length - 1].t : 1) - first || 1;
    out.forEach(function (s) {
      s.t = (s.t - first) / span;
    });
    return out;
  }

  /** Blurred collage of the same stickers: fills the gaps with colour, not paper. */
  function makeBackdrop(images, rng, w, h) {
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    var g = canvas.getContext('2d');
    if (!g) return canvas;
    g.fillStyle = '#0e0e10';
    g.fillRect(0, 0, w, h);
    var tile = Math.max(w, h) * 0.5;
    var step = Math.round(tile * 0.8);
    for (var x = -tile / 3; x < w; x += step) {
      for (var y = -tile / 3; y < h; y += step) {
        var cell = images[Math.floor(rng() * images.length)];
        if (!cell || !cell.img) continue;
        var img = cell.img;
        var rect = cell.rect;
        var nw = rect ? rect[2] : (img.naturalWidth || img.width);
        var nh = rect ? rect[3] : (img.naturalHeight || img.height);
        var k = tile / Math.min(nw, nh);
        var dx = x + (tile - nw * k) / 2;
        var dy = y + (tile - nh * k) / 2;
        if (rect) g.drawImage(img, rect[0], rect[1], nw, nh, dx, dy, nw * k, nh * k);
        else g.drawImage(img, dx, dy, nw * k, nh * k);
      }
    }
    return canvas;
  }

  /**
   * Fetch stickers in reveal order, so whatever is about to be shown arrives
   * first. onProgress(loaded, settled) fires after every image.
   */
  function loadImages(files, slots, onProgress) {
    var cursor = 0;
    var active = 0;
    var loaded = 0;
    var settled = 0;
    var cancelled = false;

    function pump() {
      if (cancelled) return;
      while (active < LOAD_CONCURRENCY && cursor < slots.length) {
        var slot = slots[cursor];
        cursor += 1;
        active += 1;
        (function (s) {
          var img = new Image();
          img.decoding = 'async';
          img.onload = function () {
            if (cancelled) return;
            s.img = img;
            active -= 1;
            loaded += 1;
            settled += 1;
            onProgress(loaded, settled);
            pump();
          };
          img.onerror = function () {
            if (cancelled) return;
            s.failed = true;
            active -= 1;
            settled += 1;
            onProgress(loaded, settled);
            pump();
          };
          img.src = DIR + files[s.file];
        })(slot);
      }
    }

    pump();

    return function cancel() {
      cancelled = true;
    };
  }

  /**
   * Load the whole wall as one atlas image: two requests (metadata + webp)
   * instead of one request per sticker (~330). If the atlas is missing or
   * broken, fall back to the old per-file loader without changing the layout.
   */
  function loadAtlas(files, rects, slots, onProgress) {
    var cancelled = false;
    var fallbackCancel = null;
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      if (cancelled) return;
      for (var i = 0; i < slots.length; i += 1) {
        var s = slots[i];
        s.img = img;
        s.rect = rects && rects[s.file] ? rects[s.file] : null;
      }
      onProgress(slots.length, slots.length);
    };
    img.onerror = function () {
      if (cancelled) return;
      fallbackCancel = loadImages(files, slots, onProgress);
    };
    img.src = DIR + 'atlas.webp';
    return function cancel() {
      cancelled = true;
      if (fallbackCancel) fallbackCancel();
    };
  }

  function createRoot(root) {
    if (root) return root;
    var el = document.createElement('div');
    el.className = 'sticker-bg';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    return el;
  }

  function mount(options) {
    options = options || {};
    var theme = options.theme;
    var light = isLight(theme);
    var root = createRoot(options.root);
    var canvas = root.querySelector('canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      root.appendChild(canvas);
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) return { destroy: function () {} };

    if (!isEnabled(theme)) {
      root.classList.remove('is-ready');
      return { destroy: function () {} };
    }

    var cancelled = false;
    var raf = 0;
    var resizeTimer = 0;
    var cancelLoading = null;
    var slots = [];
    var files = [];
    var started = false;
    var dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2);

    /**
     * Phones get fewer stickers on the canvas: the wall looks the same, but it
     * downloads and composites a fraction of the images, which is the
     * difference between a fast first paint and a janky one on mobile data.
     */
    function tileBudget() {
      var w = window.innerWidth;
      if (w < 640) return 80;
      if (w < 1024) return 140;
      return files.length;
    }

    function size() {
      return {
        w: Math.round((root.clientWidth || window.innerWidth) * dpr),
        h: Math.round((root.clientHeight || window.innerHeight) * dpr),
      };
    }

    function loadedImages() {
      var out = [];
      for (var i = 0; i < slots.length; i += 1) {
        if (slots[i].img) out.push({ img: slots[i].img, rect: slots[i].rect || null });
      }
      return out;
    }

    /** Prepare the canvas: blurred backdrop plus an empty foreground. */
    function prepare(list, w, h) {
      var rng = makeRng(SEED + 1);
      var committed = document.createElement('canvas');
      committed.width = w;
      committed.height = h;
      var cctx = committed.getContext('2d');
      if (!cctx) return null;

      cctx.fillStyle = light ? LIGHT_BASE : '#08080a';
      cctx.fillRect(0, 0, w, h);
      var imgs = loadedImages();
      if (imgs.length > 0) {
        var backdrop = makeBackdrop(imgs, rng, w, h);
        cctx.filter = 'blur(' + Math.round(Math.max(8, Math.min(42, w * 0.012))) + 'px)';
        cctx.drawImage(backdrop, 0, 0, w, h);
        cctx.filter = 'none';
      }

      canvas.width = w;
      canvas.height = h;
      return { slots: list, committed: committed, w: w, h: h };
    }

    function paintScrim(cw, ch) {
      ctx.fillStyle = light
        ? 'rgba(247, 248, 250, ' + LIGHT_SCRIM + ')'
        : 'rgba(5, 5, 6, ' + SCRIM + ')';
      ctx.fillRect(0, 0, cw, ch);
      var g = ctx.createRadialGradient(cw / 2, ch * 0.42, 0, cw / 2, ch * 0.42, Math.max(cw, ch) * 0.75);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(1, light ? 'rgba(255, 255, 255, 0.45)' : 'rgba(0, 0, 0, 0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    }

    function drawCompleted(list, committed, w, h) {
      var cctx = committed.getContext('2d');
      if (!cctx) return;
      list.forEach(function (s) {
        if (!s.img) return;
        if (!s.canvas) s.canvas = makeSprite(s.img, s.side, s.angle, s.rect);
        cctx.drawImage(s.canvas, s.x - s.canvas.width / 2, s.y - s.canvas.height / 2);
      });
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(committed, 0, 0);
      paintScrim(w, h);
      root.classList.add('is-ready');
    }

    /**
     * Live wallpaper: the wall sweeps in, then holds forever with a slow
     * breathing drift. Nothing dissolves or disappears after the reveal.
     */
    function runLoop(list, committed, w, h) {
      var startedAt = performance.now();

      var frame = function (now) {
        if (cancelled) return;
        var loopT = now - startedAt;

        ctx.drawImage(committed, 0, 0);

        for (var i = 0; i < list.length; i += 1) {
          var s = list[i];
          if (!s.img) continue;
          if (!s.canvas) s.canvas = makeSprite(s.img, s.side, s.angle, s.rect);

          var alpha = 0;
          var ox = 0;
          var oy = 0;
          var sc = 1;

          if (loopT < SWEEP_MS) {
            // Reveal: same diagonal sweep as before.
            var k = clamp01((loopT - s.t * (SWEEP_MS - FADE_MS)) / FADE_MS);
            if (k <= 0) continue;
            var e = easeOut(k);
            alpha = e;
            oy = (1 - e) * 22;
          } else {
            // Hold: barely-there floating movement, like a live wallpaper.
            // Runs indefinitely — the stickers stay on screen.
            // Frequencies are whole cycles per 20 s, so the drift is exactly
            // periodic and can be looped seamlessly in a live-wallpaper capture.
            var ht = (loopT - SWEEP_MS) / 1000;
            var dw = (Math.PI * 2) / 20;
            alpha = 1;
            oy = Math.sin(ht * dw * 3 + s.t * 12) * 3.5;
            ox = Math.sin(ht * dw * 2 + s.t * 7) * 2.5;
            sc = 1 + Math.sin(ht * dw * 3 + s.t * 9) * 0.006;
          }

          ctx.globalAlpha = alpha;
          if (sc !== 1) {
            ctx.save();
            ctx.translate(s.x + ox, s.y + oy);
            ctx.scale(sc, sc);
            ctx.drawImage(s.canvas, -s.canvas.width / 2, -s.canvas.height / 2);
            ctx.restore();
          } else {
            ctx.drawImage(s.canvas, s.x - s.canvas.width / 2 + ox, s.y - s.canvas.height / 2 + oy);
          }
        }

        ctx.globalAlpha = 1;
        paintScrim(w, h);
        root.classList.add('is-ready');
        raf = window.requestAnimationFrame(frame);
      };

      raf = window.requestAnimationFrame(frame);
    }

    function start() {
      if (cancelled || started) return;
      started = true;
      var dim = size();
      var built = prepare(slots, dim.w, dim.h);
      if (!built) return;
      // Fade the canvas in now, not when the sweep ends: the first stickers are
      // already visible while the rest of the wall is still arriving.
      root.classList.add('is-ready');
      if (reducedMotion()) {
        drawCompleted(built.slots, built.committed, built.w, built.h);
        return;
      }
      raf = window.requestAnimationFrame(function () {
        runLoop(built.slots, built.committed, built.w, built.h);
      });
    }

    fetch(ATLAS_META)
      .then(function (res) {
        return res.ok ? res.json() : Promise.reject(new Error('no list'));
      })
      .then(function (meta) {
        var list = meta && meta.files;
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        files = list;
        var rects = meta.rects || null;
        var dim = size();
        slots = layoutSlots(Math.min(files.length, tileBudget()), dim.w, dim.h);

        var staticOnly = reducedMotion();
        cancelLoading = loadAtlas(files, rects, slots, function (loaded, settled) {
          if (cancelled) return;
          if (staticOnly) {
            // No animation: one finished frame, as soon as everything is here.
            if (settled >= slots.length) start();
            return;
          }
          // Start on the first batch. The extra allowance for settled covers a
          // broken file or two, so one 404 cannot hold the whole wall back.
          if (loaded >= START_AFTER || settled >= START_AFTER + 8) start();
        });
      })
      .catch(function () {
        // No sticker wall is a fine outcome: the page keeps its normal surface.
      });

    var onResize = function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        if (cancelled || slots.length === 0) return;
        window.cancelAnimationFrame(raf);
        var dim = size();
        // Carry decoded images over to the new layout so the wall does not
        // turn blank for a moment after a resize or phone rotation.
        var keep = {};
        slots.forEach(function (s) { if (s.img) keep[s.file] = { img: s.img, rect: s.rect || null }; });
        slots = layoutSlots(Math.min(files.length, tileBudget()), dim.w, dim.h);
        slots.forEach(function (s) { if (keep[s.file]) { s.img = keep[s.file].img; s.rect = keep[s.file].rect; } });
        var built = prepare(slots, dim.w, dim.h);
        if (!built) return;
        if (reducedMotion()) drawCompleted(built.slots, built.committed, built.w, built.h);
        else raf = window.requestAnimationFrame(function () {
          runLoop(built.slots, built.committed, built.w, built.h);
        });
      }, 220);
    };
    window.addEventListener('resize', onResize);

    return {
      destroy: function () {
        cancelled = true;
        if (cancelLoading) cancelLoading();
        window.cancelAnimationFrame(raf);
        window.clearTimeout(resizeTimer);
        window.removeEventListener('resize', onResize);
        root.classList.remove('is-ready');
        var c = root.querySelector('canvas');
        if (c) c.width = c.height = 0;
      },
    };
  }

  window.BSSStickerWall = {
    mount: mount,
    isEnabled: isEnabled,
  };
})();
