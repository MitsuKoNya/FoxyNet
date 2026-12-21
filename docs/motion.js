(() => {
  'use strict';

  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
  const easeOut = (value) => 1 - Math.pow(1 - clamp01(value), 3);
  const rand = (min, max) => min + Math.random() * (max - min);

  // ---------- Pixel logo assembly ----------

  function initLogoScene() {
    if (reduceMotion) return;

    const stage = document.getElementById('assembly-stage');
    const canvas = document.getElementById('logo-canvas');
    if (!stage || !canvas || typeof canvas.getContext !== 'function') return;

    const ctx = canvas.getContext('2d');
    const fallbackImage = stage.querySelector('.assembly-fallback');
    if (!ctx || !fallbackImage) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let step = 3;
    let particleSize = 2;
    let particles = [];
    let phase = 'idle'; // idle | gather | assembled
    let raf = 0;
    let gatherStart = 0;
    let lastHoldDraw = 0;
    let sceneReady = false;
    let pendingStart = false;
    let stageVisible = false;

    const ASSEMBLE_DURATION = 1750;

    function waitForImage(image) {
      if (image.complete && image.naturalWidth) return Promise.resolve(image.naturalWidth > 0);

      return new Promise((resolve) => {
        image.addEventListener('load', () => resolve(image.naturalWidth > 0), { once: true });
        image.addEventListener('error', () => resolve(false), { once: true });
      });
    }

    function buildParticles(image) {
      const rect = stage.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const logoWidth = Math.min(width * 0.78, height * 1.12, 430);
      const ratio = (image.naturalHeight / image.naturalWidth) || 0.79;
      const logoHeight = logoWidth * ratio;
      const logoX = (width - logoWidth) / 2;
      const logoY = (height - logoHeight) / 2;

      step = Math.max(3, Math.round(logoWidth / 108));
      particleSize = Math.max(2, step - 0.9);

      const offscreen = document.createElement('canvas');
      offscreen.width = Math.max(1, Math.ceil(logoWidth));
      offscreen.height = Math.max(1, Math.ceil(logoHeight));
      const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
      offCtx.clearRect(0, 0, offscreen.width, offscreen.height);
      offCtx.drawImage(image, 0, 0, offscreen.width, offscreen.height);

      const pixels = offCtx.getImageData(0, 0, offscreen.width, offscreen.height).data;
      const points = [];

      for (let y = 0; y < offscreen.height; y += step) {
        for (let x = 0; x < offscreen.width; x += step) {
          const px = Math.min(offscreen.width - 1, x + (step >> 1));
          const py = Math.min(offscreen.height - 1, y + (step >> 1));
          const index = (py * offscreen.width + px) * 4;
          const alpha = pixels[index + 3];
          if (alpha < 42) continue;

          const luminance = Math.round(
            pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114
          );
          if (luminance < 28) continue;

          points.push({
            x: logoX + x + step / 2,
            y: logoY + y + step / 2,
            lum: Math.min(255, Math.round(luminance * 1.08 + 42)),
            alpha: Math.min(1, (alpha / 255) * 1.12 + 0.04)
          });
        }
      }

      particles = points.map((point) => {
        const mode = Math.random();
        let sx;
        let sy;

        if (mode < 0.42) {
          sx = rand(0, width);
          sy = rand(0, height);
        } else if (mode < 0.72) {
          const side = (Math.random() * 4) | 0;
          const margin = rand(16, 90);
          if (side === 0) { sx = rand(0, width); sy = -margin; }
          else if (side === 1) { sx = width + margin; sy = rand(0, height); }
          else if (side === 2) { sx = rand(0, width); sy = height + margin; }
          else { sx = -margin; sy = rand(0, height); }
        } else {
          sx = point.x < width / 2 ? width * rand(0.62, 1.02) : width * rand(-0.02, 0.38);
          sy = point.y < height / 2 ? height * rand(0.62, 1.02) : height * rand(-0.02, 0.38);
        }

        const dx = point.x - sx;
        const dy = point.y - sy;
        const length = Math.hypot(dx, dy) || 1;
        const bend = rand(-1, 1) * Math.min(92, length * 0.26);

        return {
          tx: point.x,
          ty: point.y,
          lum: point.lum,
          alpha: point.alpha,
          sx,
          sy,
          cx: (sx + point.x) / 2 + (-dy / length) * bend,
          cy: (sy + point.y) / 2 + (dx / length) * bend,
          delay: rand(0, 0.22),
          span: rand(0.64, 0.8),
          twinkle: rand(0, Math.PI * 2),
          dust: rand(0.14, 0.4)
        };
      });
    }

    function drawIdle() {
      ctx.clearRect(0, 0, width, height);
      const size = particleSize * 0.82;
      for (const particle of particles) {
        ctx.fillStyle = `rgba(${particle.lum},${particle.lum},${particle.lum},${particle.dust.toFixed(3)})`;
        ctx.fillRect(particle.sx - size / 2, particle.sy - size / 2, size, size);
      }
    }

    function drawGather(progress) {
      ctx.clearRect(0, 0, width, height);

      for (const particle of particles) {
        const t = easeOut((progress - particle.delay) / particle.span);
        const u = 1 - t;
        const x = u * u * particle.sx + 2 * u * t * particle.cx + t * t * particle.tx;
        const y = u * u * particle.sy + 2 * u * t * particle.cy + t * t * particle.ty;
        const alpha = particle.alpha * (0.4 + 0.6 * t);

        ctx.fillStyle = `rgba(${particle.lum},${particle.lum},${particle.lum},${alpha.toFixed(3)})`;
        ctx.fillRect(x - particleSize / 2, y - particleSize / 2, particleSize, particleSize);
      }
    }

    function drawHolding(now) {
      ctx.clearRect(0, 0, width, height);
      const breathe = 0.84 + 0.16 * Math.sin(now * 0.0022);

      for (const particle of particles) {
        const shimmer = 0.88 + 0.12 * Math.sin(now * 0.0028 + particle.twinkle);
        const alpha = particle.alpha * breathe * shimmer;

        ctx.fillStyle = `rgba(${particle.lum},${particle.lum},${particle.lum},${alpha.toFixed(3)})`;
        ctx.fillRect(particle.tx - particleSize / 2, particle.ty - particleSize / 2, particleSize, particleSize);
      }
    }

    function stopLoop() {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function loop(now) {
      raf = 0;

      if (phase === 'gather') {
        const progress = clamp01((now - gatherStart) / ASSEMBLE_DURATION);
        drawGather(progress);

        if (progress >= 1) {
          phase = 'assembled';
          lastHoldDraw = 0;
          stage.classList.add('is-assembled');
        }
      } else if (phase === 'assembled') {
        if (now - lastHoldDraw >= 50) {
          drawHolding(now);
          lastHoldDraw = now;
        }
      } else {
        return;
      }

      if (phase === 'gather' || (phase === 'assembled' && stageVisible)) {
        raf = requestAnimationFrame(loop);
      }
    }

    function startLoop() {
      if (!raf) raf = requestAnimationFrame(loop);
    }

    function playAssembly() {
      if (!sceneReady) return;

      phase = 'gather';
      gatherStart = performance.now();
      stage.classList.remove('is-assembled');
      stopLoop();
      startLoop();
    }

    function refreshGeometry() {
      if (!sceneReady) return;

      try {
        buildParticles(fallbackImage);
      } catch (error) {
        return;
      }

      if (phase === 'assembled') {
        drawHolding(performance.now());
        if (stageVisible) startLoop();
      } else if (phase === 'gather') {
        gatherStart = performance.now();
        startLoop();
      } else {
        drawIdle();
      }
    }

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      if (!sceneReady) return;

      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const rect = stage.getBoundingClientRect();
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (Math.abs(rect.width - width) < 1 && Math.abs(rect.height - height) < 1 && nextDpr === dpr) return;
        refreshGeometry();
      }, 150);
    }, { passive: true });

    async function setup() {
      const loaded = await waitForImage(fallbackImage);
      if (!loaded) return false;

      try {
        buildParticles(fallbackImage);
      } catch (error) {
        // If the canvas is unavailable (for example, a tainted file:// context), keep the static image.
        return false;
      }

      sceneReady = true;
      drawIdle();
      stage.classList.add('is-ready');
      return true;
    }

    if ('IntersectionObserver' in window) {
      const stageObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target !== stage) continue;

          stageVisible = entry.isIntersecting;
          if (!stageVisible) continue;

          // Every fresh entry into the viewport rebuilds the logo automatically.
          if (sceneReady) playAssembly();
          else pendingStart = true;
        }
      }, { threshold: 0.3 });

      stageObserver.observe(stage);
    } else {
      stageVisible = true;
      pendingStart = true;
    }

    setup().then((ready) => {
      if (ready && pendingStart) playAssembly();
    });
  }

  // ---------- ASCII wave background (hero) ----------

  function initHeroAscii() {
    const canvas = document.getElementById('ascii-bg');
    if (!canvas || typeof canvas.getContext !== 'function') return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const RAMP = ' .:-=+*#';
    const FRAME_INTERVAL = 66; // ~15 fps, light enough for phones

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let fontSize = 12;
    let lineHeight = 19;
    let raf = 0;
    let visible = false;
    let painted = false;
    let lastPaint = 0;
    let timeOrigin = 0;
    let resizeTimer = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      fontSize = width < 640 ? 10 : width < 1024 ? 11 : 12;
      lineHeight = Math.round(fontSize * 1.55);
      ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace`;
      ctx.textBaseline = 'top';

      const charWidth = Math.max(1, ctx.measureText('M').width || fontSize * 0.6);
      cols = Math.ceil(width / charWidth) + 1;
      rows = Math.ceil(height / lineHeight) + 1;
    }

    function buildLines(time) {
      const lines = new Array(rows);

      for (let row = 0; row < rows; row++) {
        const v = rows > 1 ? row / (rows - 1) : 0;
        let line = '';

        for (let col = 0; col < cols; col++) {
          const u = cols > 1 ? col / (cols - 1) : 0;
          const w1 = Math.sin(u * 12.6 + v * 4.8 - time * 0.62);
          const w2 = Math.sin(u * 21.5 - v * 6.6 + time * 0.46 + 1.2);
          const w3 = Math.sin(v * 11.0 - time * 0.8 + u * 3.4);
          const wave = w1 * 0.5 + w2 * 0.32 + w3 * 0.18;
          const level = Math.max(0, wave);
          const index = Math.min(RAMP.length - 1, Math.floor(level * RAMP.length));

          line += index > 0 ? RAMP[index] : ' ';
        }

        lines[row] = line;
      }

      return lines;
    }

    function draw(time) {
      if (!width || !height) return;

      const lines = buildLines(time);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';

      for (let row = 0; row < rows; row++) {
        ctx.fillText(lines[row], 0, row * lineHeight);
      }
    }

    function tick(now) {
      raf = 0;
      if (!visible) return;

      if (!painted) {
        painted = true;
        timeOrigin = now;
        lastPaint = now - FRAME_INTERVAL;
      }

      if (now - lastPaint >= FRAME_INTERVAL) {
        lastPaint = now;
        draw((now - timeOrigin) / 1000);
      }

      raf = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (!raf && visible) raf = requestAnimationFrame(tick);
    }

    try {
      resize();
    } catch (error) {
      return;
    }

    draw(1.4);

    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        try {
          resize();
        } catch (error) {
          return;
        }

        if (reduceMotion) {
          draw(1.4);
        } else {
          draw(painted ? (performance.now() - timeOrigin) / 1000 : 1.4);
        }
      }, 150);
    }, { passive: true });

    if (reduceMotion) return;

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target !== canvas) continue;

          visible = entry.isIntersecting;
          if (visible) startLoop();
        }
      }, { threshold: 0.01 });

      observer.observe(canvas);
    } else {
      visible = true;
      startLoop();
    }
  }

  initLogoScene();
  initHeroAscii();
})();
