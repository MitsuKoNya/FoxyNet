'use strict';
/* FoxyNet — заставка из частиц.
   Сначала пиксели слетаются в логотип, затем те же частицы перелетают
   в готовый главный экран (точный снимок интерфейса), а снимок проявляется под ними. */
(() => {
  const noop = async () => {};
  let seen = false;
  try { seen = sessionStorage.getItem('foxynet.splash') === '1'; } catch {}
  const api = { canStart: !seen && !!window.FOXYNET_LOGO_DATA && !!window.ParticleFX, start: null, morph: async () => false, finish: noop, hide() {}, show() {} };
  window.FoxySplash = api;
  window.__foxySplashDone = Promise.resolve();
  if (!api.canStart) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth, H = window.innerHeight;
  let canvas, ctx;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const clamp = (t) => t < 0 ? 0 : t > 1 ? 1 : t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOut = (t) => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const rnd = (a, b) => a + Math.random() * (b - a);

  let particles = [];
  let raf = 0, phase = 'idle', phaseStart = 0, skipping = false;
  let morphResolve = null, morphTarget = null;
  let logoResolve;
  const logoReady = new Promise(r => { logoResolve = r; });
  let logoDone = false;

  function makeCanvasForImage(img) {
    return new Promise((res) => { if (img.complete && img.naturalWidth) res(); else { img.onload = res; img.onerror = res; } });
  }

  function frame(now) {
    if (phase !== 'toLogo' && phase !== 'morph') return;
    const elapsed = skipping ? 1e9 : now - phaseStart;
    if (phase === 'toLogo') {
      const dur = 1500;
      const p = clamp(elapsed / dur);
      ctx.clearRect(0, 0, W, H);
      for (const q of particles) {
        const t = easeOut((p - q.delay) / q.span);
        const u = 1 - t;
        const x = u * u * q.sx + 2 * u * t * q.cx + t * t * q.lx;
        const y = u * u * q.sy + 2 * u * t * q.cy + t * t * q.ly;
        ctx.fillStyle = `rgba(${q.r},${q.g},${q.b},${q.a})`;
        ctx.fillRect(Math.round(x - 1.1), Math.round(y - 1.1), 2.6, 2.6);
      }
      if (p >= 1) {
        phase = 'logo'; skipping = false;
        setTimeout(() => { if (!logoDone) { logoDone = true; logoResolve(true); } }, 220);
      } else raf = requestAnimationFrame(frame);
      return;
    }
    if (phase === 'morph') {
      const dur = morphTarget ? morphTarget.duration : 1000;
      const p = clamp(elapsed / dur);
      const imgAlpha = clamp((p - .68) / .32);
      ctx.clearRect(0, 0, W, H);
      if (morphTarget && morphTarget.img && imgAlpha > 0) {
        ctx.globalAlpha = imgAlpha;
        ctx.drawImage(morphTarget.img, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
      if (p < 1) {
        for (const q of particles) {
          const t = easeInOut((p - q.mDelay) / q.mSpan);
          const u = 1 - t;
          const x = u * u * q.lx + 2 * u * t * q.mcx + t * t * q.tx;
          const y = u * u * q.ly + 2 * u * t * q.mcy + t * t * q.ty;
          const r = Math.round(q.r + (q.tr - q.r) * t), g = Math.round(q.g + (q.tg - q.g) * t), b = Math.round(q.b + (q.tb - q.b) * t);
          const sz = 2.6 + (q.tsize - 2.6) * t;
          ctx.fillStyle = `rgba(${r},${g},${b},${q.a})`;
          ctx.fillRect(Math.round(x - sz / 2), Math.round(y - sz / 2), sz, sz);
        }
      }
      if (p >= 1) {
        phase = 'done'; skipping = false;
        if (morphTarget && morphTarget.img) ctx.drawImage(morphTarget.img, 0, 0, W, H);
        const r = morphResolve; morphResolve = null;
        if (r) r(true);
      } else raf = requestAnimationFrame(frame);
    }
  }

  async function boot() {
    const im = new Image(); im.src = window.FOXYNET_LOGO_DATA;
    await makeCanvasForImage(im);
    const lw = Math.min(W * .74, 400), lh = lw * im.naturalHeight / im.naturalWidth;
    const lx = (W - lw) / 2, ly = H * .43 - lh / 2;
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const oc = off.getContext('2d', { willReadFrequently: true });
    const g = oc.createRadialGradient(W / 2, H * .42, 8, W / 2, H * .42, Math.min(W, H) * .55);
    g.addColorStop(0, 'rgba(255,255,255,.05)'); g.addColorStop(.55, 'rgba(255,255,255,.015)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    oc.fillStyle = g; oc.fillRect(0, 0, W, H);
    oc.save(); oc.shadowColor = 'rgba(255,255,255,.28)'; oc.shadowBlur = 22;
    oc.drawImage(im, lx, ly, lw, lh); oc.restore();
    const data = oc.getImageData(0, 0, W, H).data;
    const pts = [];
    const step = 3;
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const px = Math.min(W - 1, x + 1), py = Math.min(H - 1, y + 1), i = (py * W + px) * 4;
      const a = data[i + 3]; if (a < 28) continue;
      const r = data[i], gr = data[i + 1], b = data[i + 2];
      if (r * .3 + gr * .6 + b * .1 < 10) continue;
      pts.push({ x: px, y: py, r, g: gr, b, a: a / 255 });
    }
    particles = pts.map(p => {
      const mode = Math.random();
      let sx, sy;
      if (mode < .45) { sx = Math.random() * W; sy = Math.random() * H; }
      else if (mode < .72) {
        const side = (Math.random() * 4) | 0;
        if (side === 0) { sx = Math.random() * W; sy = -20 - Math.random() * 140; }
        else if (side === 1) { sx = W + 20 + Math.random() * 140; sy = Math.random() * H; }
        else if (side === 2) { sx = Math.random() * W; sy = H + 20 + Math.random() * 140; }
        else { sx = -20 - Math.random() * 140; sy = Math.random() * H; }
      } else {
        sx = p.x < W / 2 ? W * (.65 + Math.random() * .35) : -W * (.03 + Math.random() * .28);
        sy = p.y < H / 2 ? H * (.65 + Math.random() * .35) : -H * (.03 + Math.random() * .28);
      }
      const dx = p.x - sx, dy = p.y - sy, len = Math.hypot(dx, dy) || 1;
      const off2 = rnd(-1, 1) * Math.min(100, len * .28);
      return {
        lx: p.x, ly: p.y, r: p.r, g: p.g, b: p.b, a: p.a,
        sx, sy, cx: (sx + p.x) / 2 + (-dy / len) * off2, cy: (sy + p.y) / 2 + (dx / len) * off2,
        delay: rnd(0, .18), span: rnd(.68, .82),
      };
    });
    phase = 'toLogo'; phaseStart = performance.now(); skipping = false;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  api.start = () => {
    if (canvas) return logoReady;
    try { sessionStorage.setItem('foxynet.splash', '1'); } catch {}
    canvas = document.createElement('canvas');
    canvas.id = 'fxSplash';
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:auto;display:block;background:#000;';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
    canvas.addEventListener('pointerdown', () => { if (phase === 'toLogo' || phase === 'morph') skipping = true; });
    document.documentElement.appendChild(canvas);
    boot().catch(() => { if (!logoDone) { logoDone = true; logoResolve(true); } });
    return logoReady;
  };

  function sampleTarget(img, step) {
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const c = off.getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0, W, H);
    const data = c.getImageData(0, 0, W, H).data;
    const pts = [];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const px = Math.min(W - 1, x + (step >> 1)), py = Math.min(H - 1, y + (step >> 1)), i = (py * W + px) * 4;
      const a = data[i + 3]; if (a < 22) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r * .3 + g * .6 + b * .1 < 22) continue;
      pts.push({ x: px, y: py, r, g, b });
    }
    return pts;
  }

  api.morph = async (dataUrl, opts = {}) => {
    if (canvas) await logoReady;
    if (!canvas || !particles.length) return false;
    const im = new Image(); im.src = dataUrl;
    await makeCanvasForImage(im);
    if (!im.naturalWidth) return false;
    let tStep = 4, tPts = [];
    for (; tStep <= 12; tStep++) {
      tPts = sampleTarget(im, tStep);
      if (tPts.length <= particles.length) break;
    }
    if (!tPts.length) tPts = sampleTarget(im, 10);
    if (!tPts.length) return false;
    for (let i = tPts.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [tPts[i], tPts[j]] = [tPts[j], tPts[i]]; }
    const targetSize = Math.max(2.8, tStep * .85);
    particles.forEach((q, i) => {
      const t = tPts[i % tPts.length];
      const dx = t.x - q.lx, dy = t.y - q.ly, len = Math.hypot(dx, dy) || 1;
      const curve = rnd(-.22, .22) * Math.min(len, 260);
      q.tx = t.x; q.ty = t.y; q.tr = t.r; q.tg = t.g; q.tb = t.b; q.tsize = targetSize;
      q.mcx = (q.lx + t.x) / 2 + (-dy / len) * curve;
      q.mcy = (q.ly + t.y) / 2 + (dx / len) * curve;
      q.mDelay = rnd(0, .16);
      q.mSpan = rnd(.72, .84);
    });
    morphTarget = { duration: opts.duration || 1000, img: im };
    phase = 'morph'; phaseStart = performance.now(); skipping = false;
    const done = new Promise(res => { morphResolve = res; });
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    return done;
  };

  let finished = false;
  api.finish = () => {
    if (finished) return Promise.resolve();
    finished = true;
    cancelAnimationFrame(raf);
    if (!logoDone) { logoDone = true; logoResolve(true); }
    if (morphResolve) { const r = morphResolve; morphResolve = null; r(false); }
    if (!canvas) return Promise.resolve();
    return new Promise(res => {
      canvas.style.transition = 'opacity .26s ease';
      canvas.style.opacity = '0';
      setTimeout(() => { try { canvas.remove(); } catch {} res(true); }, 290);
    });
  };
  api.hide = () => { if (canvas) canvas.style.visibility = 'hidden'; };
  api.show = () => { if (canvas) canvas.style.visibility = ''; };
})();
