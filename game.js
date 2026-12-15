// Windshield mini game: the man from the "Windshield" cover jumps over oncoming cars.
(() => {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = 900, H = 260, GROUND = 214, PX = 110;
  const PAPER = '#efe4d2', INK = '#8a5a34', FAINT = 'rgba(138,90,52,.22)';
  const GRAVITY = 2300, JUMP_V = 720;
  const HI_KEY = 'windshieldHi';

  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }
  resize();
  window.addEventListener('resize', resize);

  let state, hi = +(localStorage.getItem(HI_KEY) || 0);
  const rain = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * GROUND, l: 6 + Math.random() * 8 }));

  function reset(mode) {
    state = {
      mode,                 // 'ready' | 'run' | 'over'
      t: 0, score: 0, speed: 330,
      y: 0, vy: 0, air: false,
      cars: [], spawnIn: 1.2, dash: 0, overAt: 0, cleared: 0, quip: 0
    };
  }
  reset('ready');

  // Car shapes, all facing left (driving toward him). h is roof height above the road.
  const TYPES = [
    { kind: 'sedan', w: 74, h: 34 },
    { kind: 'compact', w: 54, h: 31 },
    { kind: 'pickup', w: 84, h: 36 },
    { kind: 'van', w: 70, h: 44 }
  ];

  function spawnCar() {
    const type = TYPES[Math.floor(Math.random() * TYPES.length)];
    // Most cars range from crawling to fast; now and then one comes screaming in.
    // Slowest cars still pass under him within one jump (about half a second above car height).
    const minV = Math.max(state.speed * 0.75, (type.w + 45) / 0.45);
    const normal = Math.max(minV, state.speed * (0.75 + Math.random() * 1.0));
    let scare = state.t > 1.2 && Math.random() < 0.14;
    let v = scare ? Math.min(Math.max(state.speed * (2.6 + Math.random() * 0.8), 950), 1500) : normal;
    const dist = W + 10 - PX;
    // Keep enough time after the previous car so every car can be cleared.
    const prev = state.cars[state.cars.length - 1];
    if (prev && prev.x + prev.w > PX) {
      const gap = 0.75 + Math.random() * 0.5;
      const prevArrive = Math.max(0, (prev.x + prev.w - PX) / prev.v);
      const vMax = dist / (prevArrive + gap);
      if (v > vMax) { scare = false; v = Math.min(normal, vMax); }
      if (v < minV) { state.spawnIn = 0.15; return; }
    }
    state.cars.push({ ...type, x: W + 10, v, wheel: 0, scare });
    state.spawnIn = 0.55 + Math.random() * 1.1 - Math.min(state.t / 120, 0.25);
  }

  function jump() {
    if (state.mode === 'ready') { reset('run'); }
    else if (state.mode === 'over') {
      if (performance.now() - state.overAt < 400) return;
      reset('run');
    }
    if (!state.air) { state.vy = -JUMP_V; state.air = true; }
  }

  canvas.addEventListener('blur', () => canvas.classList.remove('tapped'));
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.classList.add('tapped'); canvas.focus({ preventScroll: true }); jump(); });
  canvas.addEventListener('keydown', e => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) jump();
    }
  });
  // Also listen on the page while a run is in progress, so space works without clicking first.
  window.addEventListener('keydown', e => {
    if (document.activeElement === canvas) return;
    if (state.mode !== 'run') return;
    if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (!e.repeat) jump(); }
  });

  function update(dt) {
    if (state.mode !== 'run') return;
    state.t += dt;
    state.speed = Math.min(330 + state.t * 9, 700);
    state.score += dt * state.speed / 30;
    state.dash = (state.dash + state.speed * dt) % 40;

    if (state.air) {
      state.vy += GRAVITY * dt;
      state.y += state.vy * dt;
      if (state.y >= 0) { state.y = 0; state.vy = 0; state.air = false; }
    }

    state.spawnIn -= dt;
    if (state.spawnIn <= 0) spawnCar();

    for (const c of state.cars) {
      c.x -= c.v * dt; c.wheel += c.v * dt / 9;
      // Count each car he clears; he speaks up after the first and then every 7th.
      if (!c.passed && c.x + c.w < PX - 12) {
        c.passed = true;
        state.cleared++;
        if (state.cleared % 7 === 1) state.quip = 1.6;
      }
    }
    if (state.quip > 0) state.quip -= dt;
    state.cars = state.cars.filter(c => c.x + c.w > -20);

    // Hitbox: his body and legs, a bit forgiving.
    const px1 = PX - 12, px2 = PX + 15, pyBottom = GROUND + state.y, pyTop = pyBottom - 80;
    for (const c of state.cars) {
      const cx1 = c.x + 6, cx2 = c.x + c.w - 6, cyTop = GROUND - c.h + 5;
      if (px2 > cx1 && px1 < cx2 && pyBottom > cyTop && pyTop < GROUND) {
        state.mode = 'over';
        state.hit = c;
        state.overAt = performance.now();
        const s = Math.floor(state.score);
        if (s > hi) { hi = s; try { localStorage.setItem(HI_KEY, String(hi)); } catch (_) {} }
      }
    }
  }

  // ---------- drawing ----------
  function line(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.stroke();
  }

  function drawMan(x, groundY, t, airborne, crashed, still) {
    ctx.save();
    ctx.translate(x, groundY);
    ctx.scale(1.3, 1.3);
    ctx.strokeStyle = INK;
    ctx.fillStyle = PAPER;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (crashed) { ctx.rotate(-0.35); }

    const run = airborne || crashed || still ? 0 : Math.sin(t * 18);
    const flap = airborne ? Math.sin(t * 40) * 0.35 : 0;

    // wings (behind body), swept down and back like the cover
    for (const [ang, len] of [[1.95 - flap, 34], [2.25 - flap * 0.7, 29]]) {
      ctx.save();
      ctx.translate(-6, -46);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.45, -6, len, 0);
      ctx.quadraticCurveTo(len * 0.45, 6, 0, 0);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // legs: a single line each, with a small foot
    const leg = (phase) => {
      const s = airborne ? (phase > 0 ? 0.5 : -0.3) : run * phase * 0.55 + phase * 0.07;
      ctx.save();
      ctx.translate(-3.5, -24);
      ctx.rotate(s);
      line([0, 0, 0, 23, 6, 23]);
      ctx.restore();
    };
    leg(-1);

    // torso (suit jacket) with a rounded, slouched back
    ctx.beginPath();
    ctx.moveTo(2, -46);
    ctx.quadraticCurveTo(2.5, -37, -0.5, -24);
    ctx.lineTo(-7, -24);
    ctx.lineTo(-7.5, -37);
    ctx.quadraticCurveTo(-9, -50.5, -1.5, -50);
    ctx.quadraticCurveTo(1, -49.5, 2, -46);
    ctx.fill(); ctx.stroke();
    // tie
    ctx.lineWidth = 1.2;
    line([1, -45, -0.5, -33]);
    ctx.lineWidth = 1.6;

    leg(1);

    // arm with briefcase swinging
    const sw = airborne ? -0.6 : run * -0.5;
    ctx.save();
    ctx.translate(-4, -44);
    ctx.rotate(sw);
    line([0, 0, 0, 16]);
    ctx.beginPath();
    ctx.rect(-7, 16, 14, 10);
    ctx.fill(); ctx.stroke();
    line([-2, 16, -2, 14, 2, 14, 2, 16]);
    ctx.restore();

    // other arm holding the coffee mug out front
    line([0, -44, 7, -36, 12, -38]);
    ctx.beginPath();
    ctx.rect(12, -43, 7, 8);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.arc(19.5, -39, 2.5, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();

    // head hangs low and forward
    ctx.save();
    ctx.translate(3, 4);
    ctx.beginPath();
    ctx.arc(2, -57, 7, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // long nose
    line([8, -56, 30, -50]);
    // sad eye: brow raised toward the nose, lid drooping at the outer corner
    ctx.lineWidth = 1.3;
    if (crashed) { line([2, -61, 6, -57]); line([6, -61, 2, -57]); }
    else {
      line([1.8, -59.9, 5.4, -61.9]); // brow tilted up toward the nose
      ctx.beginPath(); ctx.arc(4.4, -57, 2, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); // heavy lid
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(4.4, -56.4, 1, 0, Math.PI * 2); ctx.fill(); // pupil looking down
      ctx.fillStyle = PAPER;
    }
    // antennae
    ctx.lineWidth = 1.2;
    const wob = Math.sin(t * 10) * (airborne ? 3 : 1);
    ctx.beginPath(); ctx.moveTo(0, -63); ctx.quadraticCurveTo(-4, -74, -11 + wob, -76); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3, -62); ctx.quadraticCurveTo(-10, -70, -16 + wob, -69); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function wheel(x, y, r, spin) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.38, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;
    line([x + Math.cos(spin) * r * 0.4, y + Math.sin(spin) * r * 0.4, x + Math.cos(spin) * r * 0.9, y + Math.sin(spin) * r * 0.9]);
    ctx.lineWidth = 2;
  }

  function drawCar(c) {
    const { x, w, h, kind } = c;
    const g = GROUND;
    ctx.save();
    ctx.strokeStyle = INK; ctx.fillStyle = PAPER; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const bodyTop = kind === 'van' ? g - h : g - h * 0.55;
    const r = kind === 'compact' ? 7 : 8;

    ctx.beginPath();
    if (kind === 'van') {
      ctx.moveTo(x + 2, g - 6);
      ctx.lineTo(x + 2, g - h * 0.55);
      ctx.lineTo(x + 14, g - h);
      ctx.lineTo(x + w - 3, g - h);
      ctx.lineTo(x + w - 2, g - 6);
    } else if (kind === 'pickup') {
      ctx.moveTo(x + 2, g - 6);
      ctx.lineTo(x + 3, bodyTop);
      ctx.lineTo(x + 20, bodyTop);
      ctx.lineTo(x + 27, g - h);
      ctx.lineTo(x + 46, g - h);
      ctx.lineTo(x + 48, bodyTop);
      ctx.lineTo(x + w - 2, bodyTop);
      ctx.lineTo(x + w - 2, g - 6);
    } else {
      const roofA = kind === 'compact' ? 0.22 : 0.27, roofB = kind === 'compact' ? 0.82 : 0.7;
      ctx.moveTo(x + 2, g - 6);
      ctx.lineTo(x + 3, bodyTop + 2);
      ctx.lineTo(x + w * 0.2, bodyTop);
      ctx.lineTo(x + w * roofA + 6, g - h);
      ctx.lineTo(x + w * roofB, g - h);
      ctx.lineTo(x + w * (roofB + 0.1), bodyTop);
      ctx.lineTo(x + w - 2, bodyTop + 2);
      ctx.lineTo(x + w - 2, g - 6);
    }
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // windows
    ctx.lineWidth = 1.5;
    if (kind === 'van') {
      line([x + 6, g - h * 0.58, x + 15, g - h + 5, x + 26, g - h + 5, x + 26, g - h * 0.58, x + 6, g - h * 0.58]);
      line([x + 31, g - h + 5, x + w - 8, g - h + 5, x + w - 8, g - h * 0.58, x + 31, g - h * 0.58, x + 31, g - h + 5]);
    } else if (kind === 'pickup') {
      line([x + 23, bodyTop - 1, x + 29, g - h + 4, x + 43, g - h + 4, x + 44, bodyTop - 1]);
    } else {
      const roofA = kind === 'compact' ? 0.22 : 0.27, roofB = kind === 'compact' ? 0.82 : 0.7;
      const mid = x + w * 0.5;
      line([x + w * 0.24, bodyTop - 1, x + w * roofA + 8, g - h + 4, x + w * roofB - 2, g - h + 4, x + w * (roofB + 0.06), bodyTop - 1]);
      line([mid, g - h + 4, mid, bodyTop - 1]);
    }
    // headlight + door line
    ctx.beginPath(); ctx.arc(x + 5, bodyTop + 6, 2, 0, Math.PI * 2); ctx.stroke();
    line([x + w * 0.5, bodyTop + 2, x + w * 0.5, g - 8]);
    ctx.lineWidth = 2;

    const spin = -c.wheel;
    wheel(x + 15, g - r, r, spin);
    wheel(x + w - 15, g - r, r, spin);
    ctx.restore();
  }

  // Speech bubble pointing at (tipX, tipY): from the car that hit him, or from him.
  function bubble(text, tipX, tipY) {
    ctx.font = '600 22px "Cormorant Garamond", Georgia, serif';
    const tw = ctx.measureText(text).width, bw = tw + 32, bh = 44;
    const bx = Math.max(12, Math.min(W - bw - 12, tipX + 40 - bw * 0.25)), by = Math.max(8, tipY - bh - 34);
    ctx.save();
    ctx.fillStyle = PAPER; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 18);
    ctx.fill(); ctx.stroke();
    // tail pointing down at the car
    const baseX = Math.max(bx + 24, Math.min(bx + bw - 40, tipX + 34));
    ctx.beginPath();
    ctx.moveTo(baseX - 10, by + bh - 1);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(baseX + 8, by + bh - 1);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 1);
    ctx.restore();
  }

  function drawScene(now) {
    const t = state.t + (state.mode === 'ready' ? now / 1000 : 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);

    // rain
    ctx.strokeStyle = FAINT; ctx.lineWidth = 1;
    const fall = state.mode === 'over' ? 0 : 1;
    for (const d of rain) {
      if (fall) {
        d.y += 7; d.x -= 1.6 + (state.mode === 'run' ? state.speed / 220 : 0);
        if (d.y > GROUND) { d.y = -10; d.x = Math.random() * (W + 80); }
        if (d.x < -10) d.x += W + 20;
      }
      line([d.x, d.y, d.x - 2, d.y + d.l]);
    }

    // road
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
    line([0, GROUND, W, GROUND]);
    ctx.lineWidth = 2; ctx.strokeStyle = FAINT;
    for (let x = -state.dash; x < W; x += 40) line([x, GROUND + 14, x + 18, GROUND + 14]);

    for (const c of state.cars) {
      if (c.scare && state.mode === 'run') {
        ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
        for (const [dy, len] of [[-0.75, 26], [-0.45, 40], [-0.18, 30]]) line([c.x + c.w + 8, GROUND + c.h * dy, c.x + c.w + 8 + len, GROUND + c.h * dy]);
      }
      drawCar(c);
    }
    drawMan(PX, GROUND + state.y, t, state.air, state.mode === 'over', state.mode === 'ready');

    if (state.mode === 'run' && state.quip > 0) bubble("I'm lucky to be alive!", PX + 14, GROUND - 98);

    // score
    ctx.fillStyle = INK;
    ctx.font = '600 16px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    const pad = n => String(Math.floor(n)).padStart(5, '0');
    ctx.fillText(`HI ${pad(hi)}   ${pad(state.score)}`, W - 20, 32);

    ctx.textAlign = 'center';
    if (state.mode === 'ready') {
      ctx.font = '600 30px "Cormorant Garamond", Georgia, serif';
      ctx.fillText('Windshield', W / 2, 92);
      ctx.font = '500 15px Inter, system-ui, sans-serif';
      ctx.fillText('Press space or tap to jump', W / 2, 120);
    } else if (state.mode === 'over') {
      ctx.font = '500 15px Inter, system-ui, sans-serif';
      ctx.fillText('Press space or tap to try again', W / 2, 40);
      if (state.hit) bubble("There's a bug on my windshield", state.hit.x + state.hit.w * 0.35, GROUND - state.hit.h - 4);
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    update(dt);
    drawScene(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
