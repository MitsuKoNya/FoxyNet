'use strict';
/* FoxyNet — Particle Assembly.
   Пиксели разлетаются по экрану и собираются в готовый интерфейс (или логотип).
   Умеет рисовать «постер» из готовой картинки (заставка) и из DOM-элементов (интерфейс). */
(() => {
  const logoImg = window.FOXYNET_LOGO_DATA ? new Image() : null;
  if (logoImg) logoImg.src = window.FOXYNET_LOGO_DATA;
  const markImg = window.FOXYNET_MARK_DATA ? new Image() : null;
  if (markImg) markImg.src = window.FOXYNET_MARK_DATA;
  let active = null;

  const imgReady = (im) => !im ? Promise.resolve(null) : (im.complete && im.naturalWidth)
    ? Promise.resolve(im)
    : new Promise((res) => { im.onload = () => res(im); im.onerror = () => res(null); });
  const ready = () => Promise.all([imgReady(logoImg), imgReady(markImg)]);
  const clamp01 = (t) => t < 0 ? 0 : t > 1 ? 1 : t;
  const ease = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const rr = (ctx, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };
  const parseColor = (s) => {
    const m = String(s || '').match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\)/);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  };

  // ---------- рисование постера из DOM ----------
  function paintDOM(ctx, root, W, H) {
    const all = [...root.querySelectorAll('*')];
    for (const el of all) {
      if (el.closest('svg')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.right < 0 || r.bottom < 0 || r.left > W || r.top > H) continue;
      const tag = el.tagName;
      const x = r.left, y = r.top, w = r.width, h = r.height, rad = parseFloat(cs.borderTopLeftRadius) || 0;
      if (el.classList.contains('fx-skip') || el.classList.contains('adminbar')) continue;

      if (tag === 'IMG') {
        const im = el.classList.contains('fx-logo') ? logoImg : (markImg && /foxynet-mark/.test(el.getAttribute('src') || '') ? markImg : null);
        if (im && im.naturalWidth) {
          const ratio = Math.min(w / im.naturalWidth, h / im.naturalHeight);
          // object-fit: contain внутри своего бокса
          const dw = im.naturalWidth * Math.min(ratio, w / im.naturalWidth), dh = im.naturalHeight * Math.min(ratio, h / im.naturalHeight);
          ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        } else { ctx.fillStyle = 'rgba(255,255,255,.16)'; rr(ctx, x, y, w, h, 8); ctx.fill(); }
        continue;
      }

      // фон
      let fill = parseColor(cs.backgroundColor);
      const bg = cs.backgroundColor;
      const grad = cs.backgroundImage && cs.backgroundImage.includes('gradient') ? cs.backgroundImage : '';
      if (el.classList.contains('power')) {
        if (el.closest('.home')?.classList.contains('active')) {
          const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#c4c4c4');
          ctx.fillStyle = g; rr(ctx, x, y, w, h, w / 2); ctx.fill();
        } else {
          const g = ctx.createRadialGradient(x + w * .35, y + h * .28, 2, x + w / 2, y + h / 2, w * .6);
          g.addColorStop(0, '#1d1d1d'); g.addColorStop(1, '#0a0a0a');
          ctx.fillStyle = g; rr(ctx, x, y, w, h, w / 2); ctx.fill();
        }
      } else if (grad) {
        const cols = grad.match(/rgba?\([^)]+\)/g) || [];
        const opaque = cols.filter(c => (parseColor(c)?.a || 0) > .15);
        if (opaque.length >= 2) {
          const g = ctx.createLinearGradient(x, y, x + w, y + h);
          opaque.forEach((c, i) => g.addColorStop(i / (opaque.length - 1), c));
          ctx.fillStyle = g; rr(ctx, x, y, w, h, Math.min(rad, w / 2, h / 2)); ctx.fill();
        } else if (fill && fill.a > .02) { ctx.fillStyle = cs.backgroundColor; rr(ctx, x, y, w, h, Math.min(rad, w / 2, h / 2)); ctx.fill(); }
      } else if (fill && fill.a > .02) {
        ctx.fillStyle = cs.backgroundColor; rr(ctx, x, y, w, h, Math.min(rad, w / 2, h / 2)); ctx.fill();
      }

      // рамка
      const bw = parseFloat(cs.borderTopWidth) || 0;
      const bc = parseColor(cs.borderTopColor);
      if (bw > 0 && bc && bc.a > .03) {
        ctx.strokeStyle = cs.borderTopColor; ctx.lineWidth = Math.max(.8, bw);
        rr(ctx, x + bw / 2, y + bw / 2, w - bw, h - bw, Math.max(0, rad - bw / 2)); ctx.stroke();
      }
      if (el.classList.contains('power-ring')) {
        ctx.strokeStyle = el.classList.contains('r1') ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.35)';
        ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2 - 1, 0, Math.PI * 2); ctx.stroke();
      }

      // иконки
      if (el.classList.contains('gear')) {
        ctx.strokeStyle = cs.color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 4.2, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4; ctx.beginPath();
          ctx.moveTo(x + w / 2 + Math.cos(a) * 6.2, y + h / 2 + Math.sin(a) * 6.2);
          ctx.lineTo(x + w / 2 + Math.cos(a) * 8.3, y + h / 2 + Math.sin(a) * 8.3); ctx.stroke();
        }
      }
      if (el.classList.contains('power')) {
        ctx.strokeStyle = el.closest('.home')?.classList.contains('active') ? '#0a0a0a' : '#9a9a9a';
        ctx.lineWidth = 2.1; ctx.lineCap = 'round';
        const cx = x + w / 2, cy = y + h / 2 - 3, R = 11.5;
        ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy - 1); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI * .32, Math.PI * 1.32); ctx.stroke();
      }
      if (el.classList.contains('set-back')) {
        ctx.strokeStyle = cs.color; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(x + w * .56, y + h * .32); ctx.lineTo(x + w * .38, y + h * .5); ctx.lineTo(x + w * .56, y + h * .68); ctx.stroke();
      }
      if (el.classList.contains('sw')) {
        const on = el.classList.contains('on');
        ctx.fillStyle = on ? '#f0f0f0' : '#2c2c2c'; rr(ctx, x, y, w, h, h / 2); ctx.fill();
        ctx.fillStyle = on ? '#0a0a0a' : '#f5f5f5'; ctx.beginPath(); ctx.arc(x + (on ? w - h / 2 : h / 2), y + h / 2, h / 2 - 3, 0, Math.PI * 2); ctx.fill();
      }
      if (tag === 'SELECT') {
        ctx.fillStyle = parseColor(cs.color) ? cs.color : '#f5f5f5';
        ctx.font = `600 ${parseFloat(cs.fontSize) || 11}px ${cs.fontFamily}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const txt = el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].textContent.trim() : '';
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w - 22, h); ctx.clip(); ctx.fillText(txt, x + 10, y + h / 2 + 1); ctx.restore();
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        const txt = el.value || el.placeholder || '';
        if (txt) {
          ctx.fillStyle = el.value ? (cs.color || '#f5f5f5') : '#666666';
          ctx.font = `500 ${parseFloat(cs.fontSize) || 11}px ${cs.fontFamily}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.save(); ctx.beginPath(); ctx.rect(x + 8, y, w - 16, h); ctx.clip();
          ctx.fillText(String(txt).split('\n')[0].slice(0, 70), x + 10, y + Math.min(h / 2, 16)); ctx.restore();
        }
      }
    }

    // текст (по текстовым узлам, с реальными координатами Range)
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = node.nodeValue;
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('svg,script,style,select,option,textarea')) continue;
      const cs = getComputedStyle(parent);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      if (!rects.length) continue;
      const box = range.getBoundingClientRect();
      if (box.right < 0 || box.bottom < 0 || box.left > W || box.top > H) continue;
      const fs = parseFloat(cs.fontSize) || 12;
      const weight = cs.fontWeight || '500';
      const lh = parseFloat(cs.lineHeight) || fs * 1.35;
      ctx.font = `${weight} ${fs}px ${cs.fontFamily}`;
      ctx.fillStyle = cs.color || '#f5f5f5';
      ctx.textBaseline = 'middle';
      const align = cs.textAlign === 'center' ? 'center' : cs.textAlign === 'right' ? 'right' : 'left';
      ctx.textAlign = align;
      const tx = align === 'center' ? box.left + box.width / 2 : align === 'right' ? box.right : box.left;
      if (rects.length <= 1) {
        ctx.fillText(text, tx, box.top + box.height / 2 + .5);
      } else {
        // многострочный текст: переносим по словам в ширину блока
        const maxW = box.width;
        const words = text.split(' ');
        let line = '', yy = box.top + lh / 2;
        const flush = () => { if (line) { ctx.fillText(line, tx, yy); yy += lh; line = ''; } };
        for (const w of words) {
          const test = line ? line + ' ' + w : w;
          if (ctx.measureText(test).width > maxW && line) { flush(); line = w; } else line = test;
        }
        flush();
      }
    }
  }

  // ---------- сборка частиц ----------
  function sample(painter, W, H, opts) {
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const octx = off.getContext('2d', { willReadFrequently: true });
    painter(octx, W, H);
    const data = octx.getImageData(0, 0, W, H).data;
    const step = Math.max(2, opts.step || 4);
    const minA = opts.minAlpha ?? 26;
    const minLum = opts.minLum ?? 8;
    const pts = [];
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) {
        const px = Math.min(W - 1, x + (step >> 1)), py = Math.min(H - 1, y + (step >> 1));
        const i = (py * W + px) * 4;
        const a = data[i + 3];
        if (a < minA) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r * .3 + g * .6 + b * .1 < minLum) continue;
        pts.push({ x: px, y: py, c: `rgba(${r},${g},${b},${(a / 255).toFixed(2)})` });
      }
    }
    return { pts, step };
  }

  async function run(painter, opts = {}) {
    await ready();
    if (active) active.cancel();
    const W = window.innerWidth, H = window.innerHeight;
    const { pts, step } = sample(painter, W, H, opts);
    if (!pts.length) { if (opts.onFinish) opts.onFinish(); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas'); canvas.id = 'fxCanvas';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = '100vw'; canvas.style.height = '100vh';
    if (opts.background) canvas.style.background = opts.background;
    document.documentElement.appendChild(canvas);
    if (opts.onStart) { try { opts.onStart(); } catch {} }
    const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
    const size = Math.max(1.8, step * (opts.size || .82));
    // стартовые позиции: из разных частей экрана
    for (const p of pts) {
      const mode = Math.random();
      let sx, sy;
      if (mode < .45) { sx = Math.random() * W; sy = Math.random() * H; }
      else if (mode < .72) { // с краёв
        const side = (Math.random() * 4) | 0;
        if (side === 0) { sx = Math.random() * W; sy = -20 - Math.random() * 140; }
        else if (side === 1) { sx = W + 20 + Math.random() * 140; sy = Math.random() * H; }
        else if (side === 2) { sx = Math.random() * W; sy = H + 20 + Math.random() * 140; }
        else { sx = -20 - Math.random() * 140; sy = Math.random() * H; }
      } else { // с противоположной части экрана
        sx = p.x < W / 2 ? W * (.65 + Math.random() * .35) : -W * (.03 + Math.random() * .28);
        sy = p.y < H / 2 ? H * (.65 + Math.random() * .35) : -H * (.03 + Math.random() * .28);
      }
      p.sx = sx; p.sy = sy;
      const dx = p.x - sx, dy = p.y - sy, len = Math.hypot(dx, dy) || 1;
      const off = (Math.random() - .5) * Math.min(120, len * .28);
      p.cx = (sx + p.x) / 2 + (-dy / len) * off;
      p.cy = (sy + p.y) / 2 + (dx / len) * off;
      p.delay = Math.random() * .18;
      p.span = .68 + Math.random() * .14;
    }
    const duration = opts.duration || 1400;
    return new Promise((resolve) => {
      let raf = 0, finished = false, holding = false, t0 = performance.now(), skip = false;
      const cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('pointerdown', onSkip, true);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        if (active && active.canvas === canvas) active = null;
        resolve();
      };
      const finish = () => {
        if (finished) return; finished = true;
        if (opts.onFinish) { try { opts.onFinish(); } catch {} }
        canvas.style.transition = 'opacity .24s ease';
        canvas.style.opacity = '0';
        setTimeout(cleanup, 260);
      };
      const onSkip = () => { if (opts.skipOnClick) { skip = true; } };
      if (opts.skipOnClick) window.addEventListener('pointerdown', onSkip, true);
      const frame = (now) => {
        if (finished) return;
        const elapsed = (skip ? duration : now - t0);
        const p = clamp01(elapsed / duration);
        ctx.clearRect(0, 0, W, H);
        let allDone = true;
        for (const q of pts) {
          const t = ease((p - q.delay) / q.span);
          if (p < q.delay + q.span) allDone = false;
          const u = 1 - t;
          const x = u * u * q.sx + 2 * u * t * q.cx + t * t * q.x;
          const y = u * u * q.sy + 2 * u * t * q.cy + t * t * q.y;
          ctx.fillStyle = q.c;
          ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
        }
        if (p >= 1 || allDone) {
          if (!holding) {
            holding = true;
            if (opts.hold > 0) { setTimeout(finish, opts.hold); return; }
          }
          finish(); return;
        }
        raf = requestAnimationFrame(frame);
      };
      active = { canvas, cancel() { if (!finished) { finished = true; cleanup(); } } };
      raf = requestAnimationFrame(frame);
    });
  }

  async function runImage(dataUrl, opts = {}) {
    const im = new Image();
    im.src = dataUrl;
    await new Promise((res) => { if (im.complete && im.naturalWidth) res(); else { im.onload = res; im.onerror = res; } });
    return run((ctx, W, H) => ctx.drawImage(im, 0, 0, W, H), opts);
  }

  window.ParticleFX = { ready, run, runImage, paintDOM, sample };
})();
