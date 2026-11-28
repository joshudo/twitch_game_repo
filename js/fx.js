// Juice: particles, screen shake, hit-stop, slow-mo, floating text, announcer.
(function () {
  const W = 1920, H = 1080;
  const rand = (a, b) => a + Math.random() * (b - a);
  const ease = {
    outBack: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
    outElastic: t => t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    outCubic: t => 1 - Math.pow(1 - t, 3),
    inCubic: t => t * t * t,
  };

  const fx = {
    W, H, rand, ease,
    particles: [], texts: [], rings: [], flashes: 0, flashColor: '#fff',
    trauma: 0, hitstop: 0, slowmo: 0, slowmoScale: 1,
    shakeX: 0, shakeY: 0, time: 0,
    announce: [], // queue of big center messages
    current: null,

    shake(amount) { this.trauma = Math.min(1, this.trauma + amount); },
    stop(sec) { this.hitstop = Math.max(this.hitstop, sec); },
    slow(sec, scale = 0.3) { this.slowmo = sec; this.slowmoScale = scale; },
    flash(a = 0.6, color = '#fff') { this.flashes = Math.max(this.flashes, a); this.flashColor = color; },

    burst(x, y, n, opt = {}) {
      const { color = '#fff', speed = 400, size = 6, life = 0.6, gravity = 900, spread = Math.PI * 2, angle = 0, shape = 'circle', drag = 2 } = opt;
      if (this.particles.length > 2500) n = Math.min(n, 4);
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const s = speed * rand(0.3, 1);
        const c = Array.isArray(color) ? color[(Math.random() * color.length) | 0] : color;
        this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * rand(0.6, 1.2), max: 0, size: size * rand(0.6, 1.3), color: c, gravity, shape, drag, rot: rand(0, 6), vr: rand(-10, 10) });
        this.particles[this.particles.length - 1].max = this.particles[this.particles.length - 1].life;
      }
    },
    confetti(x, y, n = 80) {
      this.burst(x, y, n, { color: ['#ff3b6b', '#ffd23f', '#3bceac', '#4d9fff', '#b46bff', '#fff'], speed: 1100, size: 10, life: 2.5, gravity: 700, shape: 'rect', spread: Math.PI * 0.9, angle: -Math.PI / 2, drag: 1.5 });
    },
    ring(x, y, r, color = '#fff', life = 0.4, width = 10, flat = false) { this.rings.push({ x, y, r, color, life, max: life, width, flat }); },
    text(x, y, str, opt = {}) {
      this.texts.push({ x, y, str, color: opt.color || '#fff', size: opt.size || 40, life: opt.life || 0.9, max: opt.life || 0.9, vy: opt.vy ?? -160 });
    },
    // Big center-screen callouts ("FIRST BLOOD", "FIGHT!")
    shout(str, opt = {}) {
      const item = { str, color: opt.color || '#fff', sub: opt.sub || '', size: opt.size || 150, dur: opt.dur || 1.3, t: 0 };
      if (opt.now) { this.current = item; this.announce.length = 0; } else this.announce.push(item);
    },

    update(dt) {
      this.time += dt;
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
      const s = this.trauma * this.trauma * 38;
      this.shakeX = (Math.random() * 2 - 1) * s;
      this.shakeY = (Math.random() * 2 - 1) * s;
      this.flashes = Math.max(0, this.flashes - dt * 3);

      for (const p of this.particles) {
        p.vy += p.gravity * dt;
        p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * 0.3 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt;
      }
      this.particles = this.particles.filter(p => p.life > 0);
      for (const t of this.texts) { t.y += t.vy * dt; t.vy *= 1 - 2 * dt; t.life -= dt; }
      this.texts = this.texts.filter(t => t.life > 0);
      for (const r of this.rings) r.life -= dt;
      this.rings = this.rings.filter(r => r.life > 0);

      if (!this.current && this.announce.length) this.current = this.announce.shift();
      if (this.current) {
        this.current.t += dt;
        if (this.current.t > this.current.dur) this.current = null;
      }
    },

    drawWorld(g) {
      for (const r of this.rings) {
        const k = 1 - r.life / r.max;
        g.globalAlpha = 1 - k;
        g.strokeStyle = r.color; g.lineWidth = r.width * (1 - k) + 1;
        const rad = r.r * ease.outCubic(k);
        g.beginPath(); g.ellipse(r.x, r.y, rad, r.flat ? rad * 0.5 : rad, 0, 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
      for (const p of this.particles) {
        const k = p.life / p.max;
        g.globalAlpha = Math.min(1, k * 2);
        g.fillStyle = p.color;
        if (p.shape === 'rect') {
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
          g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); g.restore();
        } else if (p.shape === 'star') {
          drawStar(g, p.x, p.y, p.size * k + 2, p.rot);
        } else {
          g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + 0.6 * k), 0, Math.PI * 2); g.fill();
        }
      }
      g.globalAlpha = 1;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const t of this.texts) {
        const k = 1 - t.life / t.max;
        const sc = k < 0.15 ? ease.outBack(k / 0.15) : 1;
        g.globalAlpha = t.life / t.max < 0.3 ? t.life / t.max / 0.3 : 1;
        g.font = `900 ${t.size * sc}px "Lilita One", "Arial Black", sans-serif`;
        g.lineWidth = t.size * 0.16; g.strokeStyle = '#1a1030'; g.lineJoin = 'round';
        g.strokeText(t.str, t.x, t.y); g.fillStyle = t.color; g.fillText(t.str, t.x, t.y);
      }
      g.globalAlpha = 1;
    },

    drawScreen(g) {
      const c = this.current;
      if (c) {
        const t = c.t, inT = 0.35, outT = 0.25;
        let sc = t < inT ? ease.outElastic(t / inT) : 1;
        let a = 1;
        if (t > c.dur - outT) { const k = (t - (c.dur - outT)) / outT; a = 1 - k; sc = 1 + k * 0.4; }
        g.save(); g.globalAlpha = a; g.translate(W / 2, H * 0.36); g.scale(sc, sc);
        g.rotate(Math.sin(this.time * 3) * 0.02);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `${c.size}px "Lilita One", "Arial Black", sans-serif`;
        g.lineJoin = 'round';
        g.lineWidth = c.size * 0.2; g.strokeStyle = '#1a1030'; g.strokeText(c.str, 0, 8);
        g.fillStyle = '#1a1030'; g.fillText(c.str, 0, 14);
        g.fillStyle = c.color; g.fillText(c.str, 0, 0);
        if (c.sub) {
          g.font = `${c.size * 0.32}px "Lilita One", "Arial Black", sans-serif`;
          g.lineWidth = 10; g.strokeText(c.sub, 0, c.size * 0.72);
          g.fillStyle = '#fff'; g.fillText(c.sub, 0, c.size * 0.72);
        }
        g.restore();
      }
      if (this.flashes > 0) {
        g.globalAlpha = this.flashes; g.fillStyle = this.flashColor; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      }
    },
  };

  function drawStar(g, x, y, r, rot) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, a = rot + i * Math.PI / 5;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  }
  fx.drawStar = drawStar;
  BB.fx = fx;
})();
