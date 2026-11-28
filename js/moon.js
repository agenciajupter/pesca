/* Renderizador da Lua: esfera iluminada por pixel.
   - mapa de albedo procedural com os mares lunares em suas posições selenográficas reais
   - crateras com relevo (sombras perto do terminador)
   - reflectância de Lommel-Seeliger (o disco não escurece na borda, como a Lua real)
   - luz cinérea fraca no lado noturno
   - orientação conforme o hemisfério do observador (no Sul a Lua aparece "de cabeça para baixo") */
(function (root) {
  // textura em alta: 1536×768 (cerca de 0,23° por pixel), feita uma vez
  const TW = 1536, TH = 768, LW = 256, LH = 128, NT = 256;
  let albedo = null, height = null, tint = null;

  function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const s = (t) => t * t * (3 - 2 * t);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * s(xf) + (c - a) * s(yf) + (a - b - c + d) * s(xf) * s(yf);
  }
  function fbm(x, y) { let v = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { v += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return v; }
  // ladrilho de ruído que se repete (barato de consultar em várias escalas)
  let tile = null;
  function makeTile() {
    tile = new Float32Array(NT * NT);
    const P = 16; // período do ruído = NT/P para emendar sem costura
    const vn = (x, y, per) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, s = (t) => t * t * (3 - 2 * t);
      const H = (i, j) => hash(((i % per) + per) % per, ((j % per) + per) % per + per * 7);
      const a = H(xi, yi), b = H(xi + 1, yi), c = H(xi, yi + 1), d = H(xi + 1, yi + 1);
      return a + (b - a) * s(xf) + (c - a) * s(yf) + (a - b - c + d) * s(xf) * s(yf); };
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) {
      let v = 0, amp = 0.5, f = P / NT, per = P;
      for (let o = 0; o < 4; o++) { v += amp * vn(x * f, y * f, per); f *= 2; per *= 2; amp *= 0.5; }
      tile[y * NT + x] = v / 0.9375;
    }
  }
  function tn(x, y) {
    x = ((x % NT) + NT) % NT; y = ((y % NT) + NT) % NT;
    const x0 = x | 0, y0 = y | 0, x1 = (x0 + 1) % NT, y1 = (y0 + 1) % NT, fx = x - x0, fy = y - y0;
    const a = tile[y0 * NT + x0], b = tile[y0 * NT + x1], c = tile[y1 * NT + x0], d = tile[y1 * NT + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  // mares lunares em posição selenográfica real: [longitude, latitude, raio lon, raio lat, escurecimento, tom (−1 azulado … +1 acastanhado)]
  const MARIA = [
    [-57, 20, 26, 28, 0.46, 0.2],   // Oceanus Procellarum
    [-16, 33, 17, 13, 0.48, 0.3],   // Mare Imbrium
    [17, 28, 10, 9, 0.46, 0.5],     // Mare Serenitatis (acastanhado)
    [31, 8.5, 13, 10, 0.5, -0.8],   // Mare Tranquillitatis (azulado)
    [59, 17, 7, 6, 0.5, 0],         // Mare Crisium
    [51, -7, 9, 10, 0.4, -0.3],     // Mare Fecunditatis
    [35, -15, 5, 5, 0.38, 0],       // Mare Nectaris
    [-17, -21, 11, 9, 0.38, 0.1],   // Mare Nubium
    [-39, -24, 5, 5, 0.42, 0],      // Mare Humorum
    [-12, 57, 19, 4.2, 0.3, 0.2],   // Mare Frigoris (oeste)
    [24, 58, 12, 3.2, 0.26, 0.2],   // Mare Frigoris (leste)
    [4, 13, 5, 4, 0.38, 0.2],       // Mare Vaporum
    [-31, 7, 9, 6, 0.36, 0],        // Mare Insularum
    [-23, -10, 6, 5, 0.34, 0],      // Mare Cognitum
    [2, 2, 4, 3, 0.3, 0],           // Sinus Medii
    [27, 20, 6, 5, 0.3, 0.3],       // Lacus Somniorum
    [87, 3, 6, 9, 0.3, 0],          // Mare Smythii
    [-48, -2, 14, 12, 0.36, 0.1],   // Procellarum sul
    [-68, -5, 2.6, 2.6, 0.5, 0],    // Grimaldi (fundo escuro)
    [-9.3, 51.6, 1.6, 1.4, 0.46, 0] // Platão (fundo escuro)
  ];
  // crateras marcantes: [lon, lat, raio em graus, jovem (raios claros)]
  const NAMED = [[-11.4, -43.3, 1.45, 1], [-20.1, 9.6, 1.55, 1], [-38, 8.1, 0.55, 1], [-47.4, 23.7, 0.65, 1], [-14.4, -58.4, 3.8, 0], [-3.1, -57.3, 1.7, 0], [61, -17, 0.7, 1],
    [-9.3, 51.6, 1.65, 0], [-1.9, -19.2, 2, 0], [-26, -11, 1.1, 0], [-1.6, 3.8, 1, 0], [9.6, -11.2, 1.7, 0], [39.6, 11.4, 0.6, 0], [5.6, -24.9, 1.6, 0]];

  function* buildGen() {
    if (!tile) makeTile();
    yield;
    // 1) albedo de baixa resolução com as formas dos mares
    const low = new Float32Array(LW * LH), lowT = new Float32Array(LW * LH), lowM = new Float32Array(LW * LH);
    for (let y = 0; y < LH; y++) {
      const lat = 90 - (y + 0.5) * 180 / LH, cl = Math.cos(lat * Math.PI / 180);
      for (let x = 0; x < LW; x++) {
        const lon = (x + 0.5) * 360 / LW - 180;
        let mare = 0, tone = 0;
        const e1 = (fbm(x / 6, y / 6) - 0.5) * 1.4 + (fbm(x / 2 + 50, y / 2) - 0.5) * 0.4;
        for (const [ml, mb, rl, rb, k, tt] of MARIA) {
          const dl = ((lon - ml + 540) % 360) - 180;
          const d = Math.hypot((dl * cl) / rl, (lat - mb) / rb);
          if (d > 2.2) continue;
          const edge = 1 + e1;
          if (d < edge) { const m = k * Math.min(1, (edge - d) * 1.8); if (m > mare) { mare = m; tone = tt; } }
        }
        low[y * LW + x] = 0.78 - lat * 0.0005 - mare * 0.9; lowM[y * LW + x] = mare; lowT[y * LW + x] = tone * Math.min(1, mare * 3);
      }
    }
    const sl = (arr, u, v) => { // bilinear na grade baixa, com longitude circular
      u = ((u % LW) + LW) % LW; v = Math.max(0, Math.min(LH - 1.001, v));
      const x0 = u | 0, y0 = v | 0, x1 = (x0 + 1) % LW, y1 = Math.min(LH - 1, y0 + 1), fx = u - x0, fy = v - y0;
      const a = arr[y0 * LW + x0], b = arr[y0 * LW + x1], c = arr[y1 * LW + x0], d = arr[y1 * LW + x1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
    // 2) alta resolução: relevo ondulado das terras altas + granulação
    albedo = new Float32Array(TW * TH); height = new Float32Array(TW * TH); tint = new Float32Array(TW * TH);
    const sc = LW / TW;
    for (let y = 0; y < TH; y++) { if (y % 48 === 0) yield; for (let x = 0; x < TW; x++) {
      const u = (x + 0.5) * sc - 0.5, v = (y + 0.5) * sc - 0.5, i = y * TW + x;
      const n1 = tn(x * 0.25, y * 0.25), n2 = tn(x * 1.1 + 31, y * 1.1 + 17), n3 = tn(x * 3.7 + 7, y * 3.7 + 91), n0 = tn(x * 0.09 + 60, y * 0.09 + 3);
      // bordas dos mares recortadas e orgânicas (distorção do domínio em alta resolução)
      const wu = u + (n1 - 0.5) * 2.2 + (n2 - 0.5) * 0.8, wv = v + (n0 - 0.5) * 2.2 + (n3 - 0.5) * 0.7;
      const mRaw = sl(lowM, wu, wv), mS = Math.min(1, Math.max(0, (mRaw - 0.02) / 0.42)), m = (mS * mS * (3 - 2 * mS) * 0.35 + Math.min(0.5, mRaw) * 0.3);
      const hl = 1 - Math.min(1, m * 2.4), lat = 90 - (y + 0.5) * 180 / TH;
      albedo[i] = 0.78 - lat * 0.0005 - m * (0.78 + (n0 - 0.5) * 0.45 + (n2 - 0.5) * 0.2) + (n1 - 0.5) * (0.05 + hl * 0.1) + (n2 - 0.5) * (0.03 + hl * 0.06) + (n3 - 0.5) * 0.035;
      height[i] = ((n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.45 + (n3 - 0.5) * 0.18) * (0.25 + hl * 0.75);
      tint[i] = sl(lowT, wu, wv);
    } }
    // 3) crateras (distribuição de tamanhos como a real: muitas pequenas, poucas grandes)
    const list = NAMED.map(([l, b, r, y]) => [l, b, r, y]);
    for (let k = 0; k < 22000; k++) {
      const r = Math.min(4, 0.17 / Math.sqrt(1 - hash(k, 11) * 0.9995)); // N(>r) ∝ r⁻², como na Lua
      const lon = hash(k, 12) * 360 - 180, lat = Math.asin(hash(k, 13) * 2 - 1) * 57.2958;
      const mareHere = sl(lowM, (lon + 180) / 360 * LW - 0.5, (90 - lat) / 180 * LH - 0.5);
      if (mareHere > 0.12 && hash(k, 14) < 0.88) continue; // mares são mais lisos (mais jovens)
      list.push([lon, lat, r, hash(k, 15) < 0.06 ? 1 : 0]);
    }
    let nC = 0;
    for (const [cl0, cb, r, young] of list) {
      if (++nC % 600 === 0) yield;
      const ry = r * TH / 180, cosb = Math.max(0.06, Math.cos(cb * Math.PI / 180)), rx = ry / cosb;
      const cx = (cl0 + 180) / 360 * TW, cy = (90 - cb) / 180 * TH, reach = young ? 3.2 : 1.6;
      const depth = Math.min(1.1, 0.18 + r * 0.3);
      const y0 = Math.max(0, Math.floor(cy - ry * reach)), y1 = Math.min(TH - 1, Math.ceil(cy + ry * reach));
      for (let y = y0; y <= y1; y++) {
        const dy = (y + 0.5 - cy) / ry;
        const xs = Math.floor(cx - rx * reach), xe = Math.ceil(cx + rx * reach);
        for (let xx = xs; xx <= xe; xx++) {
          const dx = (xx + 0.5 - cx) / rx, d = Math.hypot(dx, dy);
          if (d > reach) continue;
          const x = ((xx % TW) + TW) % TW, i = y * TW + x;
          let h = 0, al = 0;
          const wob = 1 + (tn(Math.atan2(dy, dx) * 6 + cl0, r * 9 + cb) - 0.5) * 0.5; // borda irregular
          if (d < 0.95) { h = (d * d - 0.9) * depth; al = r > 1.2 ? -0.025 : 0.004; if (r > 2 && d < 0.3) h += (0.3 - d) * depth * 1.2; } // bacia e pico central
          if (d > 0.75 && d < 1.6) { const t = (d - 1.02) / (0.16 * wob); h += Math.exp(-t * t) * depth * 0.45 * wob; al += Math.exp(-t * t) * (young ? 0.06 : 0.012); } // borda
          if (young && d > 1) { // material ejetado e raios claros
            const ang = Math.atan2(dy, dx);
            const ray = Math.pow(Math.max(0, Math.sin(ang * 7 + cl0) * Math.sin(ang * 11 + cb) * 0.5 + 0.5), 10);
            al += (Math.exp(-(d - 1) * 1.6) * 0.1 + ray * 0.22 * Math.max(0, 1 - d / reach)) * Math.min(1, r);
          }
          height[i] += h * Math.min(1, r * 0.8);
          albedo[i] += al;
        }
      }
    }
    for (let i = 0; i < albedo.length; i++) albedo[i] = Math.max(0.04, Math.min(1.15, albedo[i]));
    ready = true;
  }
  let ready = false, gen = null;
  const pending = new Map();
  // enquanto a textura é preparada: disco iluminado simples, trocado pela Lua detalhada em seguida
  function quick(cv, o) {
    const dpr = Math.min(2, root.devicePixelRatio || 1), N = Math.max(16, Math.round((cv.clientWidth || cv.width) * dpr));
    if (cv.width !== N) { cv.width = N; cv.height = N; }
    const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), px = img.data;
    const i = (o.phaseAngle ?? Math.abs(180 - o.elongation)) * Math.PI / 180, wax = (o.elongation ?? 90) < 180;
    const Lx = Math.sin(i) * (wax ? 1 : -1) * (o.south ? -1 : 1), Lz = Math.cos(i), R = N / 2 - 1;
    for (let py = 0; py < N; py++) for (let q = 0; q < N; q++) {
      const x = (q + 0.5 - N / 2) / R, y = -(py + 0.5 - N / 2) / R, r2 = x * x + y * y, k = (py * N + q) * 4;
      if (r2 > 1) { px[k + 3] = 0; continue; }
      const z = Math.sqrt(1 - r2), mu0 = x * Lx + z * Lz, lit = mu0 > 0 ? 2 * mu0 / (mu0 + z) * 0.62 : 0;
      px[k] = lit * 250; px[k + 1] = lit * 244; px[k + 2] = lit * 234; px[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  function build() { if (!gen) gen = buildGen(); while (!gen.next().done); }
  function warm() { if (ready) return; if (!gen) gen = buildGen(); const t0 = performance.now(); let r; while (!(r = gen.next()).done) if (performance.now() - t0 > 14) { setTimeout(warm, 0); return; } for (const [c, oo] of pending) if (c.isConnected) draw(c, oo); pending.clear(); }

  function sample(arr, u, v) {
    u = ((u % TW) + TW) % TW; const y = Math.min(TH - 1, Math.max(0, v));
    const x0 = u | 0, y0 = y | 0, x1 = (x0 + 1) % TW, y1 = Math.min(TH - 1, y0 + 1), fx = u - x0, fy = y - y0;
    const a = arr[y0 * TW + x0], b = arr[y0 * TW + x1], c = arr[y1 * TW + x0], d = arr[y1 * TW + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  /* draw(canvas, {elongation, phaseAngle, south, earthshine, libration})
     elongation: 0..360 (graus); phaseAngle: ângulo Sol-Lua-Terra (graus, 0 = cheia) */
  const cache = new Map();
  function draw(cv, o) {
    if (!ready) { pending.set(cv, o); warm(); quick(cv, o); return; }
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const css = cv.clientWidth || cv.width;
    const N = Math.max(16, Math.round(css * dpr));
    if (cv.width !== N) { cv.width = N; cv.height = N; }
    const ctx = cv.getContext('2d');
    // luas pequenas (calendário, faixa, linha do tempo) são reaproveitadas: mesma fase em 0,5° = mesma imagem
    const key = N <= 160 && !o.libration ? N + '|' + Math.round((o.elongation ?? 0) * 2) + '|' + (o.south ? 1 : 0) + '|' + Math.round(o.phaseAngle ?? -1) : null;
    if (key && cache.has(key)) { ctx.clearRect(0, 0, N, N); ctx.drawImage(cache.get(key), 0, 0); return; }
    const img = ctx.createImageData(N, N), px = img.data;
    const i = (o.phaseAngle ?? Math.abs(180 - o.elongation)) * Math.PI / 180;
    const waxing = (o.elongation ?? 90) < 180;
    // vetor da luz no referencial de visão (x direita, y cima, z para o observador), Norte para cima
    let Lx = Math.sin(i) * (waxing ? 1 : -1), Ly = 0, Lz = Math.cos(i);
    const flip = !!o.south;
    const R = N / 2 - 1, lib = (o.libration || 0);
    const bump = N > 240 ? 1 : N > 120 ? 0.7 : N > 60 ? 0.4 : 0.15;
    const step = Math.max(0.6, TW / (Math.PI * N));
    const relief = 0.22 + 0.78 * Math.sin(Math.min(Math.PI / 2, (o.phaseAngle ?? Math.abs(180 - (o.elongation ?? 90))) * Math.PI / 180 * 1.3));
    const es = o.earthshine ?? 0.05;
    for (let py = 0; py < N; py++) {
      for (let pxl = 0; pxl < N; pxl++) {
        let x = (pxl + 0.5 - N / 2) / R, y = -(py + 0.5 - N / 2) / R;
        const r2 = x * x + y * y, k = (py * N + pxl) * 4;
        if (r2 > 1) { px[k + 3] = 0; continue; }
        if (flip) { x = -x; y = -y; } // observador no hemisfério Sul
        const z = Math.sqrt(1 - r2);
        const lon = Math.atan2(x, z) * 57.2958 + lib, lat = Math.asin(y) * 57.2958;
        const u = (lon + 180) * TW / 360 - 0.5, v = (90 - lat) * TH / 180 - 0.5;
        const a = sample(albedo, u, v), tt = sample(tint, u, v);
        const hx = (sample(height, u + step, v) - sample(height, u - step, v)) / step, hy = (sample(height, u, v - step) - sample(height, u, v + step)) / step;
        let nx = x - Math.max(-.6, Math.min(.6, hx * bump * relief * 0.55)), ny = y + Math.max(-.6, Math.min(.6, hy * bump * relief * 0.55)), nz = z;
        const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        const mu0 = nx * Lx + ny * Ly + nz * Lz, mu = z;
        let lit = mu0 > 0 ? (2 * mu0 / (mu0 + mu)) * 0.98 : 0;
        const term = Math.max(0, Math.min(1, (mu0 + 0.015) / 0.05)); // terminador suave
        lit *= term;
        const night = es * (1 - term);
        const val = a * lit;
        // tom levemente quente na luz, azulado na luz cinérea
        const edge = Math.min(1, (1 - Math.sqrt(r2)) * R * 0.9);
        // cinza levemente quente; mares com leve tom azulado (Tranquilidade) ou acastanhado (Serenidade)
        const g = Math.pow(Math.max(0, val), 0.92);
        px[k] = Math.min(255, g * (250 + tt * 8) + a * night * 150);
        px[k + 1] = Math.min(255, g * (244 + tt * 2) + a * night * 165);
        px[k + 2] = Math.min(255, g * (234 - tt * 12) + a * night * 200);
        px[k + 3] = Math.round(255 * Math.max(0, Math.min(1, edge)));
      }
    }
    ctx.putImageData(img, 0, 0);
    if (key) { if (cache.size > 300) cache.clear(); const c = document.createElement('canvas'); c.width = c.height = N; c.getContext('2d').putImageData(img, 0, 0); cache.set(key, c); }
  }

  root.MoonRender = { draw, warm, isReady: () => ready };
})(window);
