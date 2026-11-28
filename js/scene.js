/* Cardume · cena do mar ao vivo (canvas)
   Céu pela altura real do sol, sol/lua na posição real, mar animado com brilho do sol,
   um barco de pescador pintado balançando e a régua de maré marcando a altura calculada da água. */
(function (root) {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const hex = (h) => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const lerpC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

  // paleta do céu por altura do sol (graus)
  const SKY = [
    [-18, '#050F22', '#0A1A36', '#12294B'],
    [-8, '#0B1C3B', '#1B3462', '#2F4E7E'],
    [-3, '#22396E', '#7E5F8E', '#E58F72'],
    [1, '#3C67A8', '#F09A73', '#FFC27A'],
    [6, '#4D8ED6', '#9CC7EC', '#FFD9A0'],
    [15, '#3D8FE0', '#86C3F2', '#D6EEFB'],
    [40, '#2E86E0', '#73BBF3', '#C8E8FA'],
  ];
  function skyAt(alt) {
    let i = 0; while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
    const a = SKY[i], b = SKY[i + 1], t = clamp((alt - a[0]) / (b[0] - a[0]), 0, 1);
    return [1, 2, 3].map((k) => lerpC(hex(a[k]), hex(b[k]), t));
  }
  // pseudoaleatório estável
  const rnd = (s) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  // barco desenhado uma vez num canvas próprio (proa à direita)
  function paintBoat(scale, night) {
    const W = Math.round(150 * scale), H = Math.round(92 * scale), c = document.createElement('canvas');
    c.width = W; c.height = H; const g = c.getContext('2d'); g.scale(scale, scale);
    const shade = night ? 0.78 : 1;
    const col = (h) => { const v = hex(h); return rgb([v[0] * shade, v[1] * shade, v[2] * shade]); };
    // mastro e vela recolhida
    g.strokeStyle = col('#5B3A22'); g.lineWidth = 2.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(62, 58); g.lineTo(62, 8); g.stroke();
    g.beginPath(); g.moveTo(62, 14); g.lineTo(96, 50); g.lineWidth = 1.2; g.stroke();
    g.fillStyle = col('#F2E6CF'); g.beginPath(); g.moveTo(63, 12); g.quadraticCurveTo(80, 26, 92, 48); g.lineTo(64, 48); g.closePath(); g.fill();
    // cabine
    g.fillStyle = col('#F7F3EA'); g.fillRect(34, 40, 22, 16);
    g.fillStyle = col('#1E47A8'); g.fillRect(34, 38, 23, 4);
    g.fillStyle = col('#9CC7EC'); g.fillRect(38, 45, 6, 5); g.fillRect(47, 45, 6, 5);
    // casco
    const hull = new Path2D('M8 56 L142 52 C138 62 130 74 116 80 L30 80 C20 76 12 68 8 56 Z');
    g.fillStyle = col('#FBFAF6'); g.fill(hull);
    g.save(); g.clip(hull);
    g.fillStyle = col('#1E47A8'); g.fillRect(0, 50, 150, 8);   // borda azul-cobalto
    g.fillStyle = col('#D63A2F'); g.fillRect(0, 58, 150, 4);   // faixa zarcão
    g.fillStyle = col('#F6B91A'); g.fillRect(0, 62, 150, 2.5); // filete girassol
    g.fillStyle = col('#138A7A'); g.fillRect(0, 73, 150, 10);  // obras vivas verde-mar
    g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(0, 66, 150, 7); // sombra do bojo
    g.restore();
    // olho de proa e nome
    g.fillStyle = col('#10233A'); g.beginPath(); g.arc(128, 60, 2.6, 0, TAU); g.fill();
    g.fillStyle = col('#F6B91A'); g.beginPath(); g.arc(128, 60, 1.1, 0, TAU); g.fill();
    g.fillStyle = col('#10233A'); g.font = '700 7.5px "Bricolage Grotesque Variable", sans-serif'; g.fillText('CARDUME', 78, 70.5);
    // contorno leve
    g.strokeStyle = 'rgba(16,35,58,.35)'; g.lineWidth = 1; g.stroke(hull);
    return { c, W, H, water: 74 * scale };
  }

  function Scene(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.t0 = performance.now(); this.data = null; this.raf = 0; this.last = 0;
    this.moonCv = document.createElement('canvas'); this.moonCv.width = this.moonCv.height = 96;
  }
  Scene.prototype.set = function (d) { this.data = d; this.boat = null; this.moonKey = null; this.resize(); this.frame(performance.now(), true); this.loop(); };
  Scene.prototype.resize = function () {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width); this.H = Math.max(1, r.height); this.dpr = dpr;
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    this.boat = null;
  };
  Scene.prototype.still = function () { const m = document.documentElement.dataset.motion; return m === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches; };
  Scene.prototype.loop = function () {
    cancelAnimationFrame(this.raf);
    if (this.still()) return;
    const step = (t) => {
      if (!this.cv.isConnected) return;
      if (!document.hidden && this.cv.offsetParent !== null && t - this.last > 40) { this.last = t; this.frame(t); }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  };
  Scene.prototype.stop = function () { cancelAnimationFrame(this.raf); };

  Scene.prototype.frame = function (now) {
    const d = this.data; if (!d) return;
    const g = this.ctx, W = this.W, H = this.H, t = (now - this.t0) / 1000;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const hz = Math.round(H * 0.56); // linha do horizonte
    const [top, mid, low] = skyAt(d.sunAlt);
    const night = d.sunAlt < -4;

    // céu
    let gr = g.createLinearGradient(0, 0, 0, hz);
    gr.addColorStop(0, rgb(top)); gr.addColorStop(0.62, rgb(mid)); gr.addColorStop(1, rgb(low));
    g.fillStyle = gr; g.fillRect(0, 0, W, hz + 1);

    // estrelas
    if (d.sunAlt < -5) {
      const a = clamp((-d.sunAlt - 5) / 8, 0, 1);
      for (let i = 0; i < 70; i++) {
        const x = rnd(i) * W, y = rnd(i + 99) * hz * 0.85, tw = 0.55 + 0.45 * Math.sin(t * (0.8 + rnd(i + 7) * 1.6) + i);
        g.fillStyle = `rgba(255,255,255,${(0.25 + rnd(i + 3) * 0.6) * a * tw})`;
        g.fillRect(x, y, rnd(i + 5) > 0.9 ? 1.8 : 1.1, rnd(i + 5) > 0.9 ? 1.8 : 1.1);
      }
    }

    // astro: x pelo azimute (leste à esquerda), y pela altura
    const body = d.sunAlt > -3 ? { alt: d.sunAlt, az: d.sunAz, kind: 'sun' } : { alt: d.moonAlt, az: d.moonAz, kind: 'moon' };
    const bx = W * 0.5 - Math.sin(body.az * Math.PI / 180) * W * 0.42;
    const by = hz - clamp(body.alt, -6, 75) / 75 * (hz * 0.78) - 6;
    if (body.kind === 'sun') {
      const warm = clamp(1 - d.sunAlt / 25, 0, 1);
      const glow = g.createRadialGradient(bx, by, 0, bx, by, W * (0.35 + warm * 0.2));
      glow.addColorStop(0, `rgba(255,${mix(246, 196, warm) | 0},${mix(214, 120, warm) | 0},${0.75})`);
      glow.addColorStop(0.18, `rgba(255,${mix(236, 170, warm) | 0},${mix(190, 100, warm) | 0},.28)`);
      glow.addColorStop(1, 'rgba(255,220,160,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, hz);
      g.fillStyle = `rgb(255,${mix(250, 214, warm) | 0},${mix(232, 150, warm) | 0})`;
      g.beginPath(); g.arc(bx, by, 13, 0, TAU); g.fill();
    } else if (body.alt > -3 && root.MoonRender) {
      const key = Math.round(d.moonEl);
      if (this.moonKey !== key) { if (!MoonRender.isReady || MoonRender.isReady()) this.moonKey = key; MoonRender.draw(this.moonCv, { elongation: d.moonEl, phaseAngle: d.moonPhaseAngle, south: d.south }); }
      const glow = g.createRadialGradient(bx, by, 0, bx, by, 70);
      glow.addColorStop(0, `rgba(220,230,255,${0.22 * d.moonFrac + 0.04})`); glow.addColorStop(1, 'rgba(220,230,255,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, hz);
      g.drawImage(this.moonCv, bx - 15, by - 15, 30, 30);
    }

    // nuvens (cobertura real ou simulada)
    const nCl = Math.round(clamp(d.cloud, 0, 100) / 14);
    for (let i = 0; i < nCl; i++) {
      const sp = 4 + rnd(i + 40) * 6, cx = ((rnd(i + 20) * (W + 260) + t * sp) % (W + 260)) - 130, cy = hz * (0.12 + rnd(i + 30) * 0.5), s = 0.7 + rnd(i + 50) * 0.9;
      const lit = night ? [70, 86, 118] : lerpC(hex('#FFFFFF'), low, 0.35);
      for (let k = 0; k < 5; k++) {
        const ox = (k - 2) * 26 * s, oy = -Math.abs(k - 2) * -4 * s - (k % 2) * 8 * s, rr = (30 - Math.abs(k - 2) * 6) * s;
        const cg = g.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, rr);
        cg.addColorStop(0, rgb(lit, night ? 0.35 : 0.85)); cg.addColorStop(1, rgb(lit, 0));
        g.fillStyle = cg; g.beginPath(); g.arc(cx + ox, cy + oy, rr, 0, TAU); g.fill();
      }
    }

    // morros ao fundo (perspectiva aérea)
    const hillFar = lerpC(low, night ? hex('#0B1A30') : hex('#5D7F9C'), night ? 0.7 : 0.45);
    const hillNear = lerpC(low, night ? hex('#081426') : hex('#2F5D63'), night ? 0.85 : 0.68);
    const ridge = (col, pts, base) => { g.fillStyle = rgb(col); g.beginPath(); g.moveTo(0, base); pts.forEach(([x, y], i) => i ? g.quadraticCurveTo(pts[i - 1][0] * W + (x - pts[i - 1][0]) * W / 2, Math.min(y, pts[i - 1][1]) * hz - 4, x * W, y * hz) : g.lineTo(x * W, y * hz)); g.lineTo(W, base); g.closePath(); g.fill(); };
    ridge(hillFar, [[0, .9], [.08, .82], [.2, .86], [.34, .78], [.44, .84], [.6, .8], [.74, .9], [1, .87]], hz + 1);
    // morro em forma de pão de açúcar à direita
    g.fillStyle = rgb(hillNear); g.beginPath(); g.moveTo(W * 0.62, hz + 1);
    g.bezierCurveTo(W * 0.66, hz - hz * 0.10, W * 0.70, hz - hz * 0.34, W * 0.755, hz - hz * 0.355);
    g.bezierCurveTo(W * 0.80, hz - hz * 0.36, W * 0.83, hz - hz * 0.15, W * 0.86, hz - hz * 0.07);
    g.bezierCurveTo(W * 0.90, hz - hz * 0.10, W * 0.95, hz - hz * 0.12, W, hz - hz * 0.08); g.lineTo(W, hz + 1); g.closePath(); g.fill();

    // mar: cor do fundo + reflexo do céu perto do horizonte
    const deep = night ? hex('#04122A') : lerpC(hex('#0B4F78'), hex('#0F6E86'), clamp(d.sunAlt / 40, 0, 1));
    const near = night ? hex('#0A2547') : lerpC(low, hex('#3FA9C9'), 0.55);
    gr = g.createLinearGradient(0, hz, 0, H);
    gr.addColorStop(0, rgb(near)); gr.addColorStop(0.35, rgb(lerpC(near, deep, 0.6))); gr.addColorStop(1, rgb(deep));
    g.fillStyle = gr; g.fillRect(0, hz, W, H - hz);

    // ondas em perspectiva (mais altas e espaçadas perto de quem olha); vento mexe a velocidade
    const wind = clamp(d.wind, 0, 50), amp0 = 0.6 + wind / 22, spd = 0.6 + wind / 18, dir = Math.cos((d.windDir || 0) * Math.PI / 180) >= 0 ? 1 : -1;
    for (let i = 1; i <= 26; i++) {
      const p = Math.pow(i / 26, 1.75), y = hz + p * (H - hz), amp = amp0 * (0.35 + p * 4), wl = 18 + p * 120, a = 0.05 + p * 0.16;
      g.beginPath();
      for (let x = -10; x <= W + 10; x += 6) {
        const yy = y + Math.sin((x / wl) * TAU + t * spd * dir + i * 1.7) * amp + Math.sin((x / (wl * 0.43)) * TAU - t * spd * 0.7 + i) * amp * 0.35;
        x === -10 ? g.moveTo(x, yy) : g.lineTo(x, yy);
      }
      g.strokeStyle = night ? `rgba(150,180,230,${a * 0.55})` : `rgba(255,255,255,${a})`; g.lineWidth = 0.8 + p * 1.4; g.stroke();
      g.strokeStyle = `rgba(0,20,40,${a * 0.6})`; g.lineWidth = 0.6 + p; g.save(); g.translate(0, 1.5 + p * 3); g.stroke(); g.restore();
    }

    // brilho do sol (ou da lua) na água, na coluna do astro
    if (body.alt > -2) {
      const bright = body.kind === 'sun' ? 1 : 0.35 * d.moonFrac + 0.1;
      const warm = body.kind === 'sun' ? clamp(1 - d.sunAlt / 25, 0, 1) : 0;
      for (let i = 0; i < 140; i++) {
        const p = Math.pow(rnd(i + 200), 1.4), y = hz + 2 + p * (H - hz), spread = 8 + p * W * 0.22 * (body.kind === 'sun' ? 1 : 0.6);
        const x = bx + (rnd(i + 300) - 0.5) * 2 * spread + Math.sin(t * 1.3 + i) * 2;
        const f = Math.max(0, Math.sin(t * (2 + rnd(i) * 4) + i * 3.1));
        const al = f * bright * (0.35 + (1 - p) * 0.5) * (1 - Math.abs(x - bx) / (spread + 1));
        if (al <= 0.02) continue;
        g.fillStyle = body.kind === 'sun' ? `rgba(255,${mix(250, 214, warm) | 0},${mix(225, 150, warm) | 0},${al})` : `rgba(225,235,255,${al})`;
        g.fillRect(x, y, 2 + p * 9, 0.8 + p * 1.6);
      }
    }

    // barco pintado com reflexo, balançando
    if (!this.boat || this.boatNight !== night) { this.boat = paintBoat(Math.max(0.9, Math.min(1.5, W / 330)) * this.dpr, night); this.boatNight = night; }
    const B = this.boat, bw = B.W / this.dpr, bh = B.H / this.dpr, wl = B.water / this.dpr;
    const bxp = W * 0.62 + Math.sin(t * 0.07) * 6, byp = hz + (H - hz) * 0.5;
    const bob = Math.sin(t * 1.25) * (1 + wind / 20), roll = Math.sin(t * 0.9 + 1) * (0.018 + wind / 1600);
    // reflexo: linhas do casco lidas da linha d'água para cima, com ondulação
    g.globalAlpha = night ? 0.16 : 0.24; if ('filter' in g) g.filter = 'blur(1.2px)';
    for (let k = 0; k < wl - 2; k += 2) {
      const off = Math.sin(t * 2.2 + k * 0.5) * (0.8 + k * 0.07);
      g.drawImage(B.c, 0, (wl - k - 2) * this.dpr, B.W, 2 * this.dpr, bxp - bw / 2 + off, byp + bob + k, bw, 2);
    }
    g.globalAlpha = 1; if ('filter' in g) g.filter = 'none';
    // casco acima da água
    g.save(); g.translate(bxp, byp + bob); g.rotate(roll);
    g.drawImage(B.c, 0, 0, B.W, B.water, -bw / 2, -wl, bw, wl);
    g.restore();
    // espuma na linha d'água
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.beginPath();
    for (let x = -bw / 2 - 6; x <= bw / 2 + 6; x += 4) { const yy = byp + bob + Math.sin(x * 0.3 + t * 3) * 0.8; x === -bw / 2 - 6 ? g.moveTo(bxp + x, yy) : g.lineTo(bxp + x, yy); }
    g.stroke();

    // régua de maré num poste à esquerda: a água fica na altura calculada
    if (d.tideH != null) {
      const px = Math.round(W * 0.1), top0 = hz - 18, base = H - 44, span = base - top0 - 18; // 0 a 1,6 m
      const lv = clamp(d.tideH, 0, 1.6), wy = base - 10 - (lv / 1.6) * span + Math.sin(t * 1.25) * 1.2;
      // poste de madeira
      g.fillStyle = night ? '#3A2A1E' : '#6E4A2E'; g.fillRect(px - 9, top0, 18, H - top0);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(px - 9, top0, 4, H - top0);
      // régua pintada
      g.fillStyle = night ? '#C9CED6' : '#FBFAF6'; g.fillRect(px - 6, top0 + 8, 12, base - top0 - 8);
      g.font = `600 ${8.5}px Rubik Variable, Rubik, sans-serif`; g.textAlign = 'left';
      for (let m = 0; m <= 16; m++) {
        const y = base - 10 - (m / 16) * span; const major = m % 5 === 0;
        g.fillStyle = m % 2 ? '#D63A2F' : '#1E47A8'; g.fillRect(px - 6, y - 1, major ? 12 : 7, major ? 2.4 : 1.4);
        if (major) { g.fillStyle = night ? '#E7EEF7' : '#10233A'; g.fillText((m / 10).toFixed(1).replace('.', ','), px + 12, y + 3); }
      }
      // água cobrindo a parte de baixo do poste
      g.fillStyle = night ? 'rgba(6,24,52,.78)' : 'rgba(12,92,128,.62)'; g.fillRect(px - 10, wy, 20, H - wy);
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(px, wy, 14, 2.6, 0, 0, TAU); g.stroke();
      // etiqueta da maré
      const lab = `${d.tideH.toFixed(2).replace('.', ',')} m ${d.tideRate > 0.04 ? '↑' : d.tideRate < -0.04 ? '↓' : '·'}`;
      g.font = '600 11px Rubik Variable, Rubik, sans-serif'; const tw = g.measureText(lab).width;
      const lx = px + 14, ly = wy - 20;
      g.fillStyle = 'rgba(16,35,58,.82)'; g.beginPath(); g.roundRect ? g.roundRect(lx, ly, tw + 14, 18, 9) : g.rect(lx, ly, tw + 14, 18); g.fill();
      g.fillStyle = '#fff'; g.fillText(lab, lx + 7, ly + 13);
    }

    // véu para leitura do texto sobre a cena
    gr = g.createLinearGradient(0, 0, 0, H * 0.5);
    gr.addColorStop(0, night ? 'rgba(4,12,28,.55)' : d.sunAlt < 8 ? 'rgba(30,20,40,.30)' : 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H * 0.5);
    gr = g.createLinearGradient(0, H * 0.7, 0, H); gr.addColorStop(0, 'rgba(3,18,34,0)'); gr.addColorStop(1, 'rgba(3,18,34,.55)');
    g.fillStyle = gr; g.fillRect(0, H * 0.7, W, H * 0.3);
  };

  // tinta do texto sobre a cena: escuro de dia com sol alto, claro no resto
  Scene.inkFor = (alt) => alt > 14 ? 'dark' : 'light';
  root.SeaScene = Scene;
})(window);
