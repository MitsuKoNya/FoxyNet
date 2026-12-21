(() => {
  'use strict';

  const stage = document.getElementById('assembly-stage');
  const canvas = document.getElementById('logo-canvas');
  const asciiArt = document.getElementById('ascii-art');
  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion) {
    // Static logo and static ASCII art are already in the markup; no animation loops are started.
    return;
  }

  const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
  const easeOut = (value) => 1 - Math.pow(1 - clamp01(value), 3);
  const rand = (min, max) => min + Math.random() * (max - min);

  // ---------- Pixel logo assembly ----------

  function initLogoScene() {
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
    let autoStarted = false;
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
          // Dust already drifting inside the stage.
          sx = rand(0, width);
          sy = rand(0, height);
        } else if (mode < 0.72) {
          // Fly in from outside the frame.
          const side = (Math.random() * 4) | 0;
          const margin = rand(16, 90);
          if (side === 0) { sx = rand(0, width); sy = -margin; }
          else if (side === 1) { sx = width + margin; sy = rand(0, height); }
          else if (side === 2) { sx = rand(0, width); sy = height + margin; }
          else { sx = -margin; sy = rand(0, height); }
        } else {
          // Fly in from the opposite half toward the logo.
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

          // Every fresh entry into the viewport naturally rebuilds the logo — no controls needed.
          if (sceneReady) playAssembly();
          else autoStarted = true;
        }
      }, { threshold: 0.3 });

      stageObserver.observe(stage);
    } else {
      stageVisible = true;
      autoStarted = true;
    }

    setup().then((ready) => {
      if (ready && autoStarted) playAssembly();
    });
  }

  // ---------- ASCII terminal wave ----------

  function initAsciiScene() {
    if (!asciiArt) return;

    const LETTERS = [
      ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '],
      [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
      ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
      ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
      ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
      ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
      ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ']
    ];
    const MASK = Array.from({ length: 7 }, (_, row) => LETTERS.map((letter) => letter[row]).join(' '));
    const COLS = MASK[0].length;
    const WAVE = ' .:-=+*';
    const SHADE = ['+', '*', '#', '%', '@'];
    const FRAME_INTERVAL = 55; // ~18 fps

    function waveLine(time, offset) {
      let line = '';
      for (let col = 0; col < COLS; col++) {
        const envelope = Math.sin(((col + 0.5) / COLS) * Math.PI);
        const ripple = 0.5 + 0.5 * Math.sin(col * 0.42 - time * 2.4 + offset);
        const level = Math.min(0.999, envelope * (0.22 + 0.78 * ripple));
        line += WAVE[Math.floor(level * WAVE.length)];
      }
      return line;
    }

    function buildFrame(time) {
      const rows = [waveLine(time, 0), waveLine(time, 1.35)];

      for (let row = 0; row < 7; row++) {
        let line = '';
        for (let col = 0; col < COLS; col++) {
          if (MASK[row][col] !== '#') {
            line += ' ';
            continue;
          }

          const wave = 0.5 + 0.5 * Math.sin(col * 0.48 + row * 0.42 - time * 2.3);
          const scan = Math.pow(0.5 + 0.5 * Math.cos(col * 0.34 - row * 0.62 - time * 1.7), 5);
          const level = Math.min(0.999, 0.38 + wave * 0.34 + scan * 0.42);
          line += SHADE[Math.floor(level * SHADE.length)];
        }
        rows.push(line);
      }

      rows.push(waveLine(time, 1.6), waveLine(time, 2.95));
      return rows.join('\n');
    }

    let raf = 0;
    let visible = false;
    let lastPaint = 0;
    let timeOrigin = 0;
    let hasPainted = false;

    function tick(now) {
      raf = 0;
      if (!visible) return;

      if (!hasPainted) {
        hasPainted = true;
        timeOrigin = now;
        lastPaint = now - FRAME_INTERVAL;
      }

      if (now - lastPaint >= FRAME_INTERVAL) {
        lastPaint = now;
        asciiArt.textContent = buildFrame((now - timeOrigin) / 1000);
      }

      raf = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (!raf && visible) raf = requestAnimationFrame(tick);
    }

    if ('IntersectionObserver' in window) {
      const asciiObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target !== asciiArt) continue;
          visible = entry.isIntersecting;
          if (visible) startLoop();
        }
      }, { threshold: 0.15 });

      asciiObserver.observe(asciiArt);
    } else {
      visible = true;
      startLoop();
    }
  }

  initLogoScene();
  initAsciiScene();
})();
