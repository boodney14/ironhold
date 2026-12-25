/*!
 * ZoeGaming studio intro v4 (charge-up, then ONE detonation that reveals the logo), framework-free, no network, no files.
 *
 *   ZoeIntro.play({ onDone, theme, sound, startColor, once, volume, reducedMotion }) -> Promise<{skipped, shown}>
 *
 * Same API as v1. One canvas, everything pre-rendered once into sprites (bevelled mark and letters, glows,
 * light rays), so a frame is only drawImage / short strokes: no per-frame blur filters.
 * Particles are analytic functions of time (seeded), so any frame can be rendered exactly (preview capture).
 *
 * Options: onDone, theme 'zoe'|'ember'|'persimmon', sound (bool), startColor (CSS colour of the native splash),
 * once (once per page session), volume 0..1 (default 0.9), reducedMotion (force on/off).
 * Tap / click / any key skips. Nothing throws to the caller: onDone always runs.
 */
(function (root) {
  'use strict';

  var DUR = 3350, DUR_RM = 1300, SKIP_FADE = 240, ID = 'zoe-intro';
  var T_HIT = 1.30, T_WORD = 1.30, T_SWEEP = 2.15, T_EXP = 1.30, T_STAR = 2.60, T_OUT = 2.95;

  var THEMES = {
    //          bg         bloom      accent A   accent B   ink        spark      hot        fire
    zoe:       ['#05060b', '#1e2452', '#6ff2d8', '#8b7bff', '#eef1f8', '#ffffff', '#a8fbff', '#7a5cff'],
    ember:     ['#090604', '#40190a', '#ffc35c', '#ff5a1f', '#f6e9d2', '#fff1cc', '#ffd27a', '#ff4a10'],
    persimmon: ['#0f0d24', '#35285f', '#ffb985', '#e8683c', '#f6ecd8', '#fff6e4', '#ffd6b0', '#e8583c']
  };

  // ------------------------------------------------------------ colour helpers
  function rgb(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return 'rgb(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' + Math.round(x[1] + (y[1] - x[1]) * t) + ',' + Math.round(x[2] + (y[2] - x[2]) * t) + ')'; }
  function mixHex(a, b, t) { var x = rgb(a), y = rgb(b), o = '#'; for (var i = 0; i < 3; i++) { var v = Math.round(x[i] + (y[i] - x[i]) * t); o += (v < 16 ? '0' : '') + v.toString(16); } return o; }
  function rgba(h, a) { var x = rgb(h); return 'rgba(' + x[0] + ',' + x[1] + ',' + x[2] + ',' + a + ')'; }

  // ------------------------------------------------------------ easing
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function eIn(x) { return x * x; }
  function eOut(x) { return 1 - (1 - x) * (1 - x); }
  function eOut3(x) { return 1 - Math.pow(1 - x, 3); }
  function eIO(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // ------------------------------------------------------------ geometry (composition units)
  // Composition: 800 x 450 units. Mark centre (400,128). Heavy monoline wordmark, cap 100, x-height 64.
  var VB_W = 800, VB_H = 450, MARK_X = 400, MARK_Y = 128, MARK_S = 1.6, WORD_Y = 286, GAP = 28;
  var RING_W = 15, Z_W = 19, WORD_SW = 17;
  function circ(cx, cy, r) { return 'M' + (cx - r) + ' ' + cy + 'A' + r + ' ' + r + ' 0 1 1 ' + (cx + r) + ' ' + cy + 'A' + r + ' ' + r + ' 0 1 1 ' + (cx - r) + ' ' + cy; }
  var GLYPHS = {
    Z: { w: 60, p: ['M0 0H60L0 100H60'] },
    o: { w: 64, p: [circ(32, 68, 32)] },
    e: { w: 64, p: ['M0 68H64A32 32 0 1 0 56.5 88.6'] },
    G: { w: 100, p: ['M88.3 17.9A50 50 0 1 0 100 50H60'] },
    a: { w: 64, p: [circ(32, 68, 32), 'M64 36V100'] },
    m: { w: 64, p: ['M0 36V100', 'M0 52A16 16 0 0 1 32 52V100', 'M32 52A16 16 0 0 1 64 52V100'] },
    i: { w: 0, p: ['M0 42V100'], dot: [0, 14, 10] },
    n: { w: 56, p: ['M0 36V100', 'M0 64A28 28 0 0 1 56 64V100'] },
    g: { w: 64, p: [circ(32, 68, 32), 'M64 36V110C64 131 49 137 33 137C20 137 10 132 4 123'] }
  };
  var WORD = 'ZoeGaming';
  function arcPath(r, a0, a1) {
    var d = Math.PI / 180;
    return 'M' + (r * Math.cos(a0 * d)).toFixed(2) + ' ' + (r * Math.sin(a0 * d)).toFixed(2) + 'A' + r + ' ' + r + ' 0 ' + ((a1 - a0) > 180 ? 1 : 0) + ' 1 ' +
      (r * Math.cos(a1 * d)).toFixed(2) + ' ' + (r * Math.sin(a1 * d)).toFixed(2);
  }
  var RING_R = 60;
  var MARK_PATHS = [[arcPath(RING_R, -27, 117), RING_W], [arcPath(RING_R, 153, 297), RING_W], ['M-27 -27H27L-27 27H27', Z_W]];

  function letters() {
    var total = 0, i, x, out = [];
    for (i = 0; i < WORD.length; i++) total += GLYPHS[WORD[i]].w + (i ? GAP : 0);
    x = (VB_W - total) / 2;
    for (i = 0; i < WORD.length; i++) { var g = GLYPHS[WORD[i]]; out.push({ ch: WORD[i], g: g, x: x, cx: x + g.w / 2, zoe: i < 3 }); x += g.w + GAP; }
    return out;
  }

  // ------------------------------------------------------------ seeded random
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ------------------------------------------------------------ sprites
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  // sprite in composition units: box (x0,y0,w,h) rendered at res px/unit
  function sprite(x0, y0, w, h, res, draw) {
    var c = canvas(w * res, h * res), g = c.getContext('2d');
    g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
    draw(g, res);
    return { c: c, x0: x0, y0: y0, w: w, h: h };
  }
  function blit(ctx, sp, ox, oy, u, alpha, scale, ax, ay) {
    // ox,oy: css px of composition origin; u: css px per unit; scale about anchor (ax,ay) in units
    if (alpha <= 0.002) return;
    var s = scale == null ? 1 : scale;
    var x = ox + (ax + (sp.x0 - ax) * s) * u, y = oy + (ay + (sp.y0 - ay) * s) * u;
    ctx.globalAlpha = alpha > 1 ? 1 : alpha;
    ctx.drawImage(sp.c, x, y, sp.w * s * u, sp.h * s * u);
  }
  function strokePaths(g, list, widthMul, dx, dy) {
    for (var i = 0; i < list.length; i++) {
      g.save(); g.translate(dx || 0, dy || 0);
      g.lineWidth = list[i][1] * widthMul; g.stroke(list[i][2] || (list[i][2] = new Path2D(list[i][0]))); g.restore();
    }
  }
  function fillDots(g, dots, mul, dx, dy) { for (var i = 0; i < dots.length; i++) { g.beginPath(); g.arc(dots[i][0] + (dx || 0), dots[i][1] + (dy || 0), dots[i][2] * mul, 0, 7); g.fill(); } }

  // bevelled, extruded, glossy shape: extrusion + soft shadow, chrome-like face gradient, top highlight, lower shade
  function bevel(g, res, list, dots, face, deep, depth, box) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = 14 * res; g.shadowOffsetY = 8 * res;
    g.strokeStyle = deep; g.fillStyle = deep;
    strokePaths(g, list, 1, 0, depth); fillDots(g, dots, 1, 0, depth);
    g.restore();
    g.strokeStyle = deep; g.fillStyle = deep;
    for (var d = depth - 1; d > 0; d -= 1) { strokePaths(g, list, 1, 0, d); fillDots(g, dots, 1, 0, d); }
    // face on its own layer so the highlights can be clipped to it
    var L = canvas(g.canvas.width, g.canvas.height), h = L.getContext('2d');
    h.setTransform(g.getTransform()); h.lineCap = 'round'; h.lineJoin = 'round';
    h.strokeStyle = face; h.fillStyle = face; strokePaths(h, list, 1); fillDots(h, dots, 1);
    // bevel rims: the shape minus itself shifted gives a crescent on the top (light) and bottom (shade) edge
    var w0 = list[0][1], dotR = dots.length ? dots[0][2] : 0;
    function rim(color, alpha, dy) {
      var M = canvas(L.width, L.height), m = M.getContext('2d');
      m.setTransform(g.getTransform()); m.lineCap = 'round'; m.lineJoin = 'round'; m.strokeStyle = '#fff'; m.fillStyle = '#fff';
      strokePaths(m, list, 1); fillDots(m, dots, 1);
      m.globalCompositeOperation = 'destination-out'; strokePaths(m, list, 1, 0, dy * w0); fillDots(m, dots, 1, 0, dy * dotR * 2);
      m.globalCompositeOperation = 'source-in'; m.setTransform(1, 0, 0, 1, 0, 0); m.fillStyle = color; m.fillRect(0, 0, M.width, M.height);
      h.save(); h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'source-atop'; h.globalAlpha = alpha; h.drawImage(M, 0, 0); h.restore();
    }
    rim('#ffffff', 0.7, 0.2);
    rim('#000000', 0.35, -0.2);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(L, 0, 0); g.restore();
  }
  function chromeGrad(g, y0, y1, top, mid, bot) {
    var gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, mix(top, '#ffffff', 0.55)); gr.addColorStop(0.44, top); gr.addColorStop(0.5, mid); gr.addColorStop(1, bot);
    return gr;
  }
  function blurred(src, px) { // glow sprite: blur once at creation time
    var c = canvas(src.c.width, src.c.height), g = c.getContext('2d');
    if ('filter' in g) { g.filter = 'blur(' + px + 'px)'; g.drawImage(src.c, 0, 0); g.filter = 'none'; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.6; g.filter = 'blur(' + (px * 0.35) + 'px)'; g.drawImage(src.c, 0, 0); }
    else { g.shadowColor = '#fff'; g.shadowBlur = px * 2; g.drawImage(src.c, 0, 0); }
    return { c: c, x0: src.x0, y0: src.y0, w: src.w, h: src.h };
  }
  function tint(src, color) {
    var c = canvas(src.c.width, src.c.height), g = c.getContext('2d');
    g.drawImage(src.c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return { c: c, x0: src.x0, y0: src.y0, w: src.w, h: src.h };
  }
  function radial(size, stops) {
    var c = canvas(size, size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (var i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = gr; g.fillRect(0, 0, size, size); return c;
  }

  // ------------------------------------------------------------ renderer
  function Renderer(el, cv, th, reduced) {
    this.el = el; this.cv = cv; this.ctx = cv.getContext('2d'); this.th = th; this.rm = reduced;
    this.layout();
  }
  Renderer.prototype.layout = function () {
    var W = Math.max(1, root.innerWidth || document.documentElement.clientWidth), H = Math.max(1, root.innerHeight || document.documentElement.clientHeight);
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    this.W = W; this.H = H; this.dpr = dpr;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    var u = Math.min(0.86 * W / VB_W, 0.80 * H / VB_H, 760 / VB_W);
    this.u = u; this.ox = W / 2 - VB_W / 2 * u; this.oy = H / 2 - VB_H / 2 * u;
    this.build();
  };
  Renderer.prototype.build = function () {
    var th = this.th, u = this.u, dpr = this.dpr, res = u * dpr, self = this;
    var A = th[2], B = th[3], INK = th[4], SP = th[5], deep = mixHex(B, '#000000', 0.68);
    this.deep = deep;
    // mark sprite (1.35x resolution: it slams in from 1.45x scale)
    var mres = res * 1.35, pad = 34;
    var mx0 = MARK_X - (RING_R + 30) * MARK_S - pad, my0 = MARK_Y - (RING_R + 30) * MARK_S - pad, mw = 2 * ((RING_R + 30) * MARK_S + pad);
    var mlist = MARK_PATHS.map(function (p) { return [p[0], p[1]]; });
    this.mark = sprite(mx0, my0, mw, mw, mres, function (g, r) {
      g.translate(MARK_X, MARK_Y); g.scale(MARK_S, MARK_S);
      bevel(g, r * MARK_S, mlist, [], chromeGrad(g, -RING_R - 8, RING_R + 8, A, mixHex(A, B, 0.5), B), deep, 5, null);
    });
    this.markFlat = sprite(mx0, my0, mw, mw, mres * 0.5, function (g) {
      g.translate(MARK_X, MARK_Y); g.scale(MARK_S, MARK_S); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = A; strokePaths(g, mlist, 1.25);
    });
    this.markGlow = blurred(this.markFlat, Math.max(4, 16 * res * 0.5));
    this.markR = tint(this.mark, 'rgba(255,40,60,1)'); this.markC = tint(this.mark, 'rgba(40,230,255,1)');
    // letters
    this.lets = letters().map(function (L) {
      var list = L.g.p.map(function (d) { return [d, WORD_SW]; });
      var dots = L.g.dot ? [[L.g.dot[0], L.g.dot[1], L.g.dot[2]]] : [];
      var x0 = L.x - 22, y0 = WORD_Y - 22, w = L.g.w + 44, h = 137 + 44;
      var sp = sprite(x0, y0, w, h, res * 1.15, function (g, r) {
        g.translate(L.x, WORD_Y);
        var face = L.zoe ? chromeGrad(g, -6, 106, A, mixHex(A, B, 0.45), B) : chromeGrad(g, -6, 106, INK, mixHex(INK, B, 0.08), mixHex(INK, B, 0.35));
        bevel(g, r, list, dots, face, L.zoe ? deep : mixHex(INK, '#000000', 0.72), 4, null);
      });
      return { sp: sp, ax: L.cx, ay: WORD_Y + 50 };
    });
    this.wordGlow = blurred(sprite(-60, WORD_Y - 70, VB_W + 120, 290, res * 0.5, function (g) {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = A; g.fillStyle = A;
      letters().forEach(function (L) { g.save(); g.translate(L.x, WORD_Y); strokePaths(g, L.g.p.map(function (d) { return [d, WORD_SW * 1.2]; }), 1); if (L.g.dot) fillDots(g, [[L.g.dot[0], L.g.dot[1], L.g.dot[2]]], 1.2); g.restore(); });
    }), Math.max(3, 12 * res * 0.5));
    // the whole logo at rest (mask for the specular sweep)
    this.all = sprite(0, 0, VB_W, VB_H, res, function (g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      var put = function (sp) { g.drawImage(sp.c, sp.x0 * res, sp.y0 * res, sp.w * res, sp.h * res); };
      put(self.mark); self.lets.forEach(function (l) { put(l.sp); });
    });
    this.allW = sprite(0, 0, VB_W, VB_H, res, function (g) { // white silhouette (no shadow) for the sweep
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.fillStyle = '#fff';
      g.save(); g.translate(MARK_X, MARK_Y); g.scale(MARK_S, MARK_S); strokePaths(g, mlist, 1); g.restore();
      letters().forEach(function (L) { g.save(); g.translate(L.x, WORD_Y); strokePaths(g, L.g.p.map(function (d) { return [d, WORD_SW]; }), 1); if (L.g.dot) fillDots(g, [[L.g.dot[0], L.g.dot[1], L.g.dot[2]]], 1); g.restore(); });
    });
    // shared sprites
    this.dot = radial(64, [[0, 'rgba(255,255,255,1)'], [0.25, rgba(SP, 0.9)], [0.55, rgba(A, 0.35)], [1, rgba(A, 0)]]);
    this.core = radial(256, [[0, 'rgba(255,255,255,1)'], [0.18, rgba(SP, 0.95)], [0.45, rgba(A, 0.45)], [1, rgba(B, 0)]]);
    this.bloom = radial(128, [[0, rgba(th[1], 1)], [0.55, rgba(th[1], 0.55)], [1, rgba(th[1], 0)]]);
    this.rays = (function () {
      var S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rng(7), i;
      var gr = g.createRadialGradient(0, 0, 0, 0, 0, S / 2); // centred after the translate below
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.3, rgba(SP, 0.5)); gr.addColorStop(0.7, rgba(A, 0.14)); gr.addColorStop(1, rgba(A, 0));
      g.fillStyle = gr; g.translate(S / 2, S / 2);
      for (i = 0; i < 28; i++) {
        var a = i / 28 * Math.PI * 2 + r() * 0.2, hw = 0.012 + r() * 0.05, len = S / 2;
        g.globalAlpha = 0.35 + r() * 0.65; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - hw) * len, Math.sin(a - hw) * len); g.lineTo(Math.cos(a + hw) * len, Math.sin(a + hw) * len); g.closePath(); g.fill();
      }
      var c2 = canvas(S, S), g2 = c2.getContext('2d');
      if ('filter' in g2) { g2.filter = 'blur(2px)'; } g2.drawImage(c, 0, 0);
      return c2;
    })();
    // particles (positions are pure functions of time)
    var R = rng(20261225), i;
    this.conv = []; for (i = 0; i < 70; i++) { var s0 = R() * 0.5; this.conv.push({ s: s0, d: 0.22 + R() * 0.14 + (0.5 - s0) * 0.15, r0: 0.35 + R() * 0.5, a: R() * 6.283, spin: (R() - 0.5) * 1.8, w: 1 + R() * 2.2, c: R() < 0.35 }); }
    this.streaks = []; for (i = 0; i < 9; i++) this.streaks.push({ s: 0.36 + R() * 0.3, d: 0.13 + R() * 0.08, a: R() * 6.283, len: 0.25 + R() * 0.25, w: 1 + R() * 1.5 });
    var KC = T_HIT / 0.8; this.conv.concat(this.streaks).forEach(function (q) { q.s *= KC; q.d *= KC; });
    this.sparks = []; for (i = 0; i < 90; i++) { var a = R() * 6.283; this.sparks.push({ a: a, v: 380 + R() * 1150, L: 0.35 + R() * 0.8, w: 1.2 + R() * 2.6, c: R() < 0.5, delay: R() * 0.04 }); }
    var HOT = th[6], FIRE = th[7];
    this.fire = radial(256, [[0, 'rgba(255,255,255,1)'], [0.12, rgba(HOT, 1)], [0.38, rgba(FIRE, 0.75)], [0.7, rgba(FIRE, 0.22)], [1, rgba(FIRE, 0)]]);
    this.smoke = radial(128, [[0, 'rgba(6,5,8,0.62)'], [0.55, 'rgba(6,5,8,0.3)'], [1, 'rgba(6,5,8,0)']]);
    this.allHot = tint(this.allW, HOT);
    // explosion debris, grouped by colour and width so each group is one path and one stroke per frame
    this.debris = [[], [], [], [], [], []];
    for (i = 0; i < 240; i++) {
      var ang = R() * 6.283, grp = Math.floor(R() * 3) * 2 + (R() < 0.35 ? 1 : 0);
      this.debris[grp].push({ a: ang, v: 450 + R() * 1900, L: 0.45 + R() * 1.0, x: 400 + Math.cos(ang) * R() * 250, y: 225 + Math.sin(ang) * R() * 120, d: R() * 0.05 });
    }
    this.debrisStyle = [[SP, 1.6], [SP, 3.2], [HOT, 1.6], [HOT, 3.4], [FIRE, 1.8], [FIRE, 3.6]];
    this.smokes = []; for (i = 0; i < 14; i++) this.smokes.push({ b: 0.06 + R() * 0.3, x: 140 + R() * 520, y: 90 + R() * 260, vx: (R() - 0.5) * 90, vy: -(20 + R() * 50), s0: 70 + R() * 60, s1: 220 + R() * 160, L: 0.9 + R() * 0.5 });
    this.embers2 = []; for (i = 0; i < 70; i++) this.embers2.push({ b: T_EXP + 0.05 + R() * 0.9, L: 0.7 + R() * 0.8, x: 60 + R() * 680, y: 30 + R() * 400, vy: 40 + R() * 90, amp: 6 + R() * 16, f: 0.6 + R(), ph: R() * 6.283, s: 0.8 + R() * 1.8 });
    this.embers = []; for (i = 0; i < 46; i++) this.embers.push({ b: T_HIT + 0.08 + R() * 1.7, L: 0.9 + R() * 1.1, x: 40 + R() * 720, y: 40 + R() * 380, vy: 14 + R() * 36, amp: 5 + R() * 12, f: 0.5 + R(), ph: R() * 6.283, s: 0.7 + R() * 1.6 });
  };

  Renderer.prototype.render = function (t, fade) {
    var c = this.ctx, th = this.th, u = this.u, dpr = this.dpr, W = this.W, H = this.H, ox = this.ox, oy = this.oy;
    var mcx = ox + MARK_X * u, mcy = oy + MARK_Y * u, maxD = Math.max(W, H), i, p, x, y, a;
    var A = th[2], B = th[3], SP = th[5];
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.clearRect(0, 0, W, H);

    // overlay opacity and background (start colour -> theme bg)
    var op = this.rm ? (t < 0.2 ? t / 0.2 * 0 + 1 : t > 1.05 ? 1 - clamp((t - 1.05) / 0.25) : 1) : (t < T_OUT ? 1 : 1 - eIO(clamp((t - T_OUT) / 0.35)));
    this.el.style.opacity = String(op * (fade == null ? 1 : fade));
    this.el.style.backgroundColor = mix(this.start, th[0], clamp(t / (this.rm ? 0.2 : 0.35)));

    if (this.rm) { this.still(c, 1); return; }

    var tau = t - T_HIT;
    // screen shake (impact, then a lighter one when the wordmark lands)
    var sx = 0, sy = 0;
    if (tau > 0 && tau < 0.45) { var A1 = 6 * u * Math.exp(-tau / 0.05); sx += A1 * Math.sin(tau * 2 * Math.PI * 27); sy += A1 * Math.cos(tau * 2 * Math.PI * 23 + 1); }
    var tw = t - (T_WORD + 0.09);
    if (tw > 0 && tw < 0.3) { var A2 = 0; sy += A2 * Math.sin(tw * 2 * Math.PI * 31); }
    var te = t - T_EXP;
    if (te > 0 && te < 0.5) { var A3 = 30 * u * Math.exp(-te / 0.11); sx += A3 * Math.sin(te * 2 * Math.PI * 19 + 0.5); sy += A3 * 0.8 * Math.cos(te * 2 * Math.PI * 23); }
    c.translate(sx, sy);

    // background bloom
    var bl = tau < 0 ? 0.35 * eIn(clamp(t / T_HIT)) : 0.55 + 0.45 * Math.exp(-tau / 0.35);
    if (te > 0) bl += 0.9 * Math.exp(-te / 0.5);
    var bs = maxD * (tau < 0 ? 0.9 : 1.25 + 0.15 * clamp(tau));
    c.globalAlpha = bl; c.drawImage(this.bloom, mcx - bs / 2, mcy - bs / 2, bs, bs);

    c.globalCompositeOperation = 'lighter';
    // god rays bursting from behind the mark
    if (tau > 0) {
      var ra = clamp(tau / 0.035) * (0.1 + 0.9 * Math.exp(-tau / 0.45));
      var rs = maxD * (0.9 + 0.5 * eOut(clamp(tau / 1.2)));
      c.save(); c.translate(mcx, mcy); c.rotate(0.25 + tau * 0.16); c.globalAlpha = ra; c.drawImage(this.rays, -rs / 2, -rs / 2, rs, rs);
      c.rotate(-0.5 - tau * 0.3); c.globalAlpha = ra * 0.4; c.drawImage(this.rays, -rs * 0.35, -rs * 0.35, rs * 0.7, rs * 0.7); c.restore();
    }

    // charge: imploding rings, converging sparks, light streaks, growing core
    if (t < T_HIT + 0.02) {
      c.lineCap = 'round';
      for (i = 0; i < 2; i++) {
        var s0 = 0.18 + i * 0.16, q = clamp((t - s0) / (T_HIT - 0.02 - s0));
        if (q > 0 && q < 1) {
          var rr = lerp(maxD * 0.62, RING_R * MARK_S * u, eIn(q));
          c.globalAlpha = 0.55 * Math.sin(q * Math.PI * 0.95) + 0.1; c.strokeStyle = i ? B : A; c.lineWidth = (1.2 + 2.6 * q) * Math.max(1, u * 1.4);
          c.beginPath(); c.arc(mcx, mcy, rr, 0, 7); c.stroke();
        }
      }
      for (i = 0; i < this.conv.length; i++) {
        p = this.conv[i]; q = (t - p.s) / p.d; if (q <= 0 || q >= 1) continue;
        var e = eIn(q), e2 = eIn(Math.max(0, q - 0.14));
        var r1 = p.r0 * maxD * (1 - e) + 8 * u, r2 = p.r0 * maxD * (1 - e2) + 8 * u;
        var a1 = p.a + p.spin * e, a2 = p.a + p.spin * e2;
        c.globalAlpha = clamp(q * 3) * 0.95; c.strokeStyle = p.c ? A : SP; c.lineWidth = p.w * Math.max(1, u * 1.3);
        c.beginPath(); c.moveTo(mcx + Math.cos(a2) * r2, mcy + Math.sin(a2) * r2); c.lineTo(mcx + Math.cos(a1) * r1, mcy + Math.sin(a1) * r1); c.stroke();
      }
      for (i = 0; i < this.streaks.length; i++) {
        p = this.streaks[i]; q = (t - p.s) / p.d; if (q <= 0 || q >= 1) continue;
        var hr = maxD * 0.75 * (1 - eIn(q)), tr = Math.min(maxD * 0.75, hr + p.len * maxD);
        c.globalAlpha = 0.9 * Math.sin(q * Math.PI); c.strokeStyle = SP; c.lineWidth = p.w * Math.max(1, u * 1.2);
        c.beginPath(); c.moveTo(mcx + Math.cos(p.a) * tr, mcy + Math.sin(p.a) * tr); c.lineTo(mcx + Math.cos(p.a) * hr, mcy + Math.sin(p.a) * hr); c.stroke();
      }
      var cq = clamp((t - 0.08) / (T_HIT - 0.08)), ca = eIn(cq) * (0.85 + 0.15 * Math.sin(t * 61));
      var cs = RING_R * MARK_S * u * (0.4 + 2.4 * eIn(cq));
      c.globalAlpha = ca; c.drawImage(this.core, mcx - cs, mcy - cs, cs * 2, cs * 2);
    }

    // impact: white-hot core and shockwaves
    if (tau > 0 && tau < 0.7) {
      var ks = RING_R * MARK_S * u * (1.8 + 1.6 * eOut(clamp(tau / 0.25)));
      c.globalAlpha = Math.exp(-tau / 0.06); c.drawImage(this.core, mcx - ks, mcy - ks, ks * 2, ks * 2);
      c.lineCap = 'round';
      for (i = 0; i < 2; i++) {
        var qq = clamp((tau - i * 0.06) / (0.62 - i * 0.1)); if (qq <= 0 || qq >= 1) continue;
        var R2 = RING_R * MARK_S * u * 1.05 + maxD * 0.62 * eOut3(qq);
        c.globalAlpha = (1 - qq) * (i ? 0.55 : 0.95); c.strokeStyle = i ? A : SP; c.lineWidth = Math.max(1, (i ? 4 : 9) * u * (1 - qq) + 1);
        c.beginPath(); c.arc(mcx, mcy, R2, 0, 7); c.stroke();
      }
    }

    // EXPLOSION (behind the logo): rays, fireball, thick shockwave with a refraction edge, smoke
    var LX = ox + 400 * u, LY = oy + 225 * u;
    if (te > 0 && te < 1.6) {
      c.globalCompositeOperation = 'lighter';
      var xr = clamp(te / 0.03) * Math.exp(-te / 0.45), xs = maxD * (1.3 + 1.2 * eOut(clamp(te / 1.4)));
      c.save(); c.translate(LX, LY); c.rotate(-0.4 - te * 0.25); c.globalAlpha = xr; c.drawImage(this.rays, -xs / 2, -xs / 2, xs, xs);
      c.rotate(0.9 + te * 0.4); c.globalAlpha = xr * 0.7; c.drawImage(this.rays, -xs * 0.4, -xs * 0.4, xs * 0.8, xs * 0.8); c.restore();
      var fs = maxD * (0.3 + 2.1 * eOut3(clamp(te / 0.75))), fa = Math.pow(1 - clamp(te / 0.85), 1.4);
      c.globalAlpha = fa; c.drawImage(this.fire, LX - fs / 2, LY - fs / 2, fs, fs);
      c.globalAlpha = fa * 0.8; c.drawImage(this.fire, LX - fs * 0.25, LY - fs * 0.25, fs * 0.5, fs * 0.5);
      for (i = 0; i < 2; i++) {
        var sq2 = clamp((te - i * 0.07) / (0.6 - i * 0.1)); if (sq2 <= 0 || sq2 >= 1) continue;
        var SR = 150 * u + maxD * 1.05 * eOut3(sq2), lw = Math.max(1.5, (i ? 8 : 38) * u * (1 - sq2));
        c.lineWidth = lw; c.globalAlpha = (1 - sq2) * (i ? 0.7 : 1);
        if (!i) { // colour fringes for a lens-distortion feel
          c.strokeStyle = 'rgba(255,60,60,0.7)'; c.beginPath(); c.arc(LX - 5 * u, LY, SR, 0, 7); c.stroke();
          c.strokeStyle = 'rgba(60,220,255,0.7)'; c.beginPath(); c.arc(LX + 5 * u, LY, SR, 0, 7); c.stroke();
        }
        c.strokeStyle = i ? '#ffffff' : th[6]; c.beginPath(); c.arc(LX, LY, SR, 0, 7); c.stroke();
        if (!i) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = (1 - sq2) * 0.45; c.strokeStyle = '#000000'; c.lineWidth = lw * 0.55; c.beginPath(); c.arc(LX, LY, Math.max(1, SR - lw * 0.9), 0, 7); c.stroke(); c.globalCompositeOperation = 'lighter'; }
      }
      c.globalCompositeOperation = 'source-over';
      for (i = 0; i < this.smokes.length; i++) {
        p = this.smokes[i]; var sm = (te - p.b) / p.L; if (sm <= 0 || sm >= 1) continue;
        var ss = lerp(p.s0, p.s1, eOut(sm)) * u;
        c.globalAlpha = Math.sin(sm * Math.PI) * 0.8;
        c.drawImage(this.smoke, ox + (p.x + p.vx * te) * u - ss / 2, oy + (p.y + p.vy * te) * u - ss / 2, ss, ss);
      }
    }

    // logo group scale: a small inhale before the detonation, then a punch
    var gs = te < -0.14 ? 1 : te < 0 ? 1 - 0.05 * eIO((te + 0.14) / 0.14) : te < 0.09 ? lerp(0.95, 1.1, eOut(te / 0.09)) : te < 0.45 ? lerp(1.1, 1, eIO((te - 0.09) / 0.36)) : 1;
    c.save(); c.translate(LX, LY); c.scale(gs, gs); c.translate(-LX, -LY);

    // mark: glow, slam with overshoot, chromatic split for ~3 frames
    if (tau > 0) {
      var ms = tau < 0.07 ? lerp(1.45, 0.93, eIn(tau / 0.07)) : tau < 0.17 ? lerp(0.93, 1.035, eOut((tau - 0.07) / 0.1)) : tau < 0.34 ? lerp(1.035, 1, eIO((tau - 0.17) / 0.17)) : 1;
      var mg = tau < 0.5 ? 1 - 0.62 * (tau / 0.5) : 0.38 + 0.25 * Math.max(0, Math.sin(clamp((t - T_SWEEP) / 0.5) * Math.PI));
      blit(c, this.markGlow, ox, oy, u, mg, ms * 1.04, MARK_X, MARK_Y);
      c.globalCompositeOperation = 'source-over';
      blit(c, this.mark, ox, oy, u, clamp(tau / 0.025), ms, MARK_X, MARK_Y);
      if (tau < 0.085) {
        var dx = 7 * u * (1 - tau / 0.085);
        c.globalCompositeOperation = 'lighter';
        blit(c, this.markR, ox - dx, oy, u, 0.75, ms, MARK_X, MARK_Y);
        blit(c, this.markC, ox + dx, oy + dx * 0.3, u, 0.75, ms, MARK_X, MARK_Y);
      }
    }

    // wordmark: fast staggered slam
    c.globalCompositeOperation = 'lighter';
    var wg = clamp((t - T_WORD - 0.05) / 0.3);
    if (wg > 0) blit(c, this.wordGlow, ox, oy, u, wg * (0.55 - 0.3 * clamp((t - T_WORD - 0.35) / 0.6)) + 0.18 * Math.max(0, Math.sin(clamp((t - T_SWEEP - 0.1) / 0.5) * Math.PI)), 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    for (i = 0; i < this.lets.length; i++) {
      var L = this.lets[i], lt = t - (T_WORD + i * 0.015);
      if (lt <= 0) continue;
      var ls = lt < 0.09 ? lerp(1.3, 0.95, eIn(lt / 0.09)) : lt < 0.21 ? lerp(0.95, 1, eOut((lt - 0.09) / 0.12)) : 1;
      blit(c, L.sp, ox, oy, u, clamp(lt / 0.05), ls, L.ax, L.ay);
    }

    // specular sweep across the logo
    var sw = (t - T_SWEEP) / 0.40;
    if (sw > 0 && sw < 1) {
      // soft band = three nested clipped draws of a white copy of the logo (no per-frame offscreen work)
      var bx = ox + lerp(-0.25, 1.15, eIO(sw)) * VB_W * u, bw = VB_W * u * 0.15, sk = VB_H * u * 0.42, top = oy, bot = oy + VB_H * u;
      c.globalCompositeOperation = 'lighter';
      for (i = 0; i < 3; i++) {
        var hw = bw * [0.5, 0.3, 0.12][i];
        c.save(); c.beginPath(); c.moveTo(bx - hw + sk, top); c.lineTo(bx + hw + sk, top); c.lineTo(bx + hw - sk, bot); c.lineTo(bx - hw - sk, bot); c.closePath(); c.clip();
        c.globalAlpha = [0.22, 0.28, 0.4][i]; c.drawImage(this.allW.c, ox, oy, VB_W * u, VB_H * u); c.restore();
      }
    }

    // the logo glows white-hot at the detonation and cools through the hot colour back to its own
    if (te > -0.7 && te < 1.3) {
      var aw = te < 0 ? 0.3 * eIn(clamp((te + 0.7) / 0.7)) * (0.7 + 0.3 * Math.sin(t * 47)) : Math.exp(-te / 0.16), ah = te < 0 ? 0 : 0.9 * Math.pow(1 - clamp(te / 0.85), 1.3);
      c.globalCompositeOperation = 'lighter';
      blit(c, this.markGlow, ox, oy, u, 1.2 * Math.max(aw, ah), 1.08, MARK_X, MARK_Y); blit(c, this.wordGlow, ox, oy, u, Math.max(aw, ah), 1, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = ah; c.drawImage(this.allHot.c, ox, oy, VB_W * u, VB_H * u);
      c.globalAlpha = Math.min(1, aw); c.drawImage(this.allW.c, ox, oy, VB_W * u, VB_H * u);
    }
    c.restore();

    // explosion debris (batched) and its embers
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    if (te > 0 && te < 1.5) {
      var kd = 2.6, gd = 560;
      for (var gi = 0; gi < 6; gi++) {
        var grpL = this.debris[gi], sty = this.debrisStyle[gi];
        // two alpha passes per group (young and old particles) keep it to 12 strokes per frame
        for (var pass = 0; pass < 2; pass++) {
          c.beginPath(); var any = false;
          for (i = 0; i < grpL.length; i++) {
            p = grpL[i]; var dt = te - p.d; if (dt <= 0 || dt >= p.L) continue;
            if ((dt / p.L < 0.5) !== (pass === 0)) continue;
            var dd1 = p.v * (1 - Math.exp(-kd * dt)) / kd, dt2 = Math.max(0, dt - 0.05), dd2 = p.v * (1 - Math.exp(-kd * dt2)) / kd;
            var ca2 = Math.cos(p.a), sa2 = Math.sin(p.a);
            c.moveTo(ox + (p.x + ca2 * dd2) * u, oy + (p.y + sa2 * dd2 + 0.5 * gd * dt2 * dt2) * u);
            c.lineTo(ox + (p.x + ca2 * dd1) * u, oy + (p.y + sa2 * dd1 + 0.5 * gd * dt * dt) * u); any = true;
          }
          if (!any) continue;
          c.strokeStyle = sty[0]; c.lineWidth = sty[1] * Math.max(1, u * 1.2) * (pass ? 0.7 : 1); c.globalAlpha = pass ? 0.45 : 1; c.stroke();
        }
      }
    }
    for (i = 0; i < this.embers2.length; i++) {
      p = this.embers2[i]; var et2 = t - p.b; if (et2 <= 0 || et2 >= p.L) continue;
      var ea2 = clamp(et2 / 0.1) * (1 - clamp((et2 - p.L * 0.5) / (p.L * 0.5))) * (0.55 + 0.45 * Math.sin(t * 23 + p.ph));
      var es2 = p.s * 8 * Math.max(0.8, u);
      c.globalAlpha = ea2; c.drawImage(this.dot, ox + (p.x + p.amp * Math.sin(et2 * p.f * 6.283 + p.ph)) * u - es2 / 2, oy + (p.y - p.vy * et2) * u - es2 / 2, es2, es2);
    }

    // sparks bursting from the ring, then embers drifting up
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    if (tau > 0 && tau < 1.3) {
      for (i = 0; i < this.sparks.length; i++) {
        p = this.sparks[i]; var st = tau - p.delay; if (st <= 0 || st >= p.L) continue;
        var k = 3.6, gv = 240, rr0 = RING_R * MARK_S * u;
        var f = function (tt) { return p.v * u * (1 - Math.exp(-k * tt)) / k; };
        var d1 = f(st), d2 = f(Math.max(0, st - 0.03));
        var cx = Math.cos(p.a), cy = Math.sin(p.a);
        var g1 = 0.5 * gv * u * st * st, g2 = 0.5 * gv * u * Math.pow(Math.max(0, st - 0.03), 2);
        c.globalAlpha = Math.pow(1 - st / p.L, 1.4); c.strokeStyle = p.c ? SP : A; c.lineWidth = p.w * Math.max(1, u * 1.2) * (1 - st / p.L * 0.6);
        c.beginPath(); c.moveTo(mcx + cx * (rr0 + d2), mcy + cy * (rr0 + d2) + g2); c.lineTo(mcx + cx * (rr0 + d1), mcy + cy * (rr0 + d1) + g1); c.stroke();
      }
    }
    for (i = 0; i < this.embers.length; i++) {
      p = this.embers[i]; var et = t - p.b; if (et <= 0 || et >= p.L) continue;
      var ea = clamp(et / 0.15) * (1 - clamp((et - p.L * 0.55) / (p.L * 0.45))) * (0.6 + 0.4 * Math.sin(t * 17 + p.ph));
      x = ox + (p.x + p.amp * Math.sin(et * p.f * 6.283 + p.ph)) * u; y = oy + (p.y - p.vy * et) * u;
      var es = p.s * 7 * Math.max(0.8, u);
      c.globalAlpha = ea; c.drawImage(this.dot, x - es / 2, y - es / 2, es, es);
    }

    // star glint at the ring gap
    var sq = (t - T_STAR) / 0.5;
    if (sq > 0 && sq < 1) {
      var sz = (sq < 0.3 ? eOut(sq / 0.3) * 1.15 : lerp(1.15, 0, eIn((sq - 0.3) / 0.7))) * 24 * u;
      x = mcx + 70 * u; y = mcy - 70 * u;
      c.globalAlpha = 1; c.drawImage(this.dot, x - sz * 1.6, y - sz * 1.6, sz * 3.2, sz * 3.2);
      c.save(); c.translate(x, y); c.rotate(sq * 1.4); c.fillStyle = '#ffffff'; c.beginPath();
      for (i = 0; i < 4; i++) { var an = i * Math.PI / 2; c.lineTo(Math.cos(an) * sz, Math.sin(an) * sz); c.lineTo(Math.cos(an + Math.PI / 4) * sz * 0.16, Math.sin(an + Math.PI / 4) * sz * 0.16); }
      c.closePath(); c.fill(); c.restore();
    }

    // full-screen flash on the hit
    if (tau > 0 && tau < 0.12) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalCompositeOperation = 'source-over';
      c.globalAlpha = Math.pow(1 - tau / 0.12, 1.6); c.fillStyle = mixHex(SP, '#ffffff', 0.6); c.fillRect(0, 0, W, H);
    }
    // the closing detonation: white flash, then a hot-coloured one
    var tf = t - T_EXP;
    if (tf > 0 && tf < 0.26) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 0.85 * Math.pow(1 - clamp(tf / 0.26), 1.5); c.fillStyle = th[6]; c.fillRect(0, 0, W, H);
      if (tf < 0.09) { c.globalAlpha = Math.pow(1 - tf / 0.09, 1.4); c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  };
  Renderer.prototype.still = function (c) { // reduced motion: the logo at rest, no particles
    var ox = this.ox, oy = this.oy, u = this.u, maxD = Math.max(this.W, this.H), mcx = ox + MARK_X * u, mcy = oy + MARK_Y * u, bs = maxD * 1.3;
    c.globalAlpha = 0.75; c.drawImage(this.bloom, mcx - bs / 2, mcy - bs / 2, bs, bs);
    c.globalCompositeOperation = 'lighter'; blit(c, this.markGlow, ox, oy, u, 0.38, 1.04, MARK_X, MARK_Y); blit(c, this.wordGlow, ox, oy, u, 0.25, 1, 0, 0);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.drawImage(this.all.c, ox, oy, VB_W * u, VB_H * u);
  };

  // ------------------------------------------------------------ sound
  // Cinematic sting: riser (noise sweep + rising saw) with a reverse cymbal, a short vacuum, then the hit:
  // sub drop with a pitch envelope (+ saturated harmonics so phone speakers carry it), a noise/click transient,
  // a detuned-saw "braam" in fifths through a moving low-pass, a metallic shimmer tail, a second thud when the
  // wordmark lands, and a bell sparkle on the star. Master: compressor -> soft clipper capped at -1 dBFS.
  function buildSting(ac, t0, vol, reduced) {
    var sr = ac.sampleRate, i, d;
    var master = ac.createGain(); master.gain.value = vol;
    var comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.1;
    var drive = ac.createGain(); drive.gain.value = 1.4;
    var clip = ac.createWaveShaper(), N = 2048, curve = new Float32Array(N), K = 1.6, cap = 0.72; // ceiling -2.9 dBFS; the 4x oversampling filters overshoot it on the explosion, measured true peak stays under -1 dBTP
    for (i = 0; i < N; i++) { var x = i / (N - 1) * 2 - 1; curve[i] = cap * Math.tanh(K * x) / Math.tanh(K); }
    clip.curve = curve; clip.oversample = '4x'; // without oversampling the hard clip gave +1.6 dBTP intersample peaks (measured)
    master.connect(comp); comp.connect(drive); drive.connect(clip); clip.connect(ac.destination);

    var len = Math.floor(sr * 2.4), ir = ac.createBuffer(2, len, sr), c;
    for (c = 0; c < 2; c++) { d = ir.getChannelData(c); for (i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.6); }
    var verb = ac.createConvolver(); verb.buffer = ir;
    var wet = ac.createGain(); wet.gain.value = 0.38; verb.connect(wet); wet.connect(master);
    function out(node, rev, pan) {
      var n = node;
      if (pan && ac.createStereoPanner) { var pn = ac.createStereoPanner(); pn.pan.value = pan; node.connect(pn); n = pn; }
      n.connect(master); if (rev) { var g = ac.createGain(); g.gain.value = rev; n.connect(g); g.connect(verb); }
    }
    function noiseBuf(sec) { var b = ac.createBuffer(1, Math.floor(sr * sec), sr), x = b.getChannelData(0); for (var j = 0; j < x.length; j++) x[j] = Math.random() * 2 - 1; return b; }
    function env(g, t, pts) { g.gain.setValueAtTime(0.0001, t); for (var j = 0; j < pts.length; j++) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, pts[j][1]), t + pts[j][0]); }

    var H = t0 + (reduced ? 0.06 : T_HIT);

    // the closing detonation: reverse swell and vacuum, burst, low-passed rumble, sub boom, distorted mid,
    // crackle grains, long reverb
    function explosion(E) {
      var j;
      var sw0 = ac.createBufferSource(); sw0.buffer = nb;
      var swf = ac.createBiquadFilter(); swf.type = 'highpass'; swf.frequency.setValueAtTime(1500, E - 0.6); swf.frequency.exponentialRampToValueAtTime(6000, E - 0.04);
      var swg = ac.createGain(); env(swg, E - 0.6, [[0.56, 0.4]]); swg.gain.linearRampToValueAtTime(0.0001, E - 0.025);
      sw0.connect(swf); swf.connect(swg); out(swg, 0.2); sw0.start(E - 0.6, 2.0); sw0.stop(E);
      // burst
      var bs = ac.createBufferSource(); bs.buffer = nb;
      var bhp = ac.createBiquadFilter(); bhp.type = 'highpass'; bhp.frequency.value = 60;
      var bg = ac.createGain(); env(bg, E, [[0.002, 1.5], [0.07, 0.55], [0.4, 0.0001]]);
      bs.connect(bhp); bhp.connect(bg); out(bg, 0.5); bs.start(E, 0.1); bs.stop(E + 0.45);
      // rumble: noise through a low-pass sweeping down 3 kHz -> 200 Hz
      var rb = ac.createBufferSource(); rb.buffer = nb;
      var rlp = ac.createBiquadFilter(); rlp.type = 'lowpass'; rlp.Q.value = 0.8;
      rlp.frequency.setValueAtTime(3000, E); rlp.frequency.exponentialRampToValueAtTime(200, E + 1.2); rlp.frequency.exponentialRampToValueAtTime(110, E + 2.2);
      var rbg = ac.createGain(); env(rbg, E, [[0.008, 1.0], [0.5, 0.45], [2.2, 0.0001]]);
      rb.connect(rlp); rlp.connect(rbg); out(rbg, 0.6); rb.start(E, 0.4); rb.stop(E + 2.3);
      // sub boom 90 -> 30 Hz, plus saturated harmonics for small speakers
      var bo = ac.createOscillator(); bo.type = 'sine';
      bo.frequency.setValueAtTime(90, E); bo.frequency.exponentialRampToValueAtTime(30, E + 0.8); bo.frequency.exponentialRampToValueAtTime(25, E + 1.8);
      var bog = ac.createGain(); env(bog, E, [[0.005, 1.2], [0.45, 0.75], [1.9, 0.0001]]);
      bo.connect(bog); out(bog, 0.08);
      var bsat = ac.createWaveShaper(); bsat.curve = sc;
      var bsh = ac.createBiquadFilter(); bsh.type = 'highpass'; bsh.frequency.value = 120;
      var bsl = ac.createBiquadFilter(); bsl.type = 'lowpass'; bsl.frequency.value = 2200;
      var bsg = ac.createGain(); bsg.gain.value = 0.4;
      bog.connect(bsat); bsat.connect(bsh); bsh.connect(bsl); bsl.connect(bsg); out(bsg, 0.1);
      bo.start(E); bo.stop(E + 2.0);
      // distorted mid layer
      var md = ac.createBufferSource(); md.buffer = nb;
      var mbp = ac.createBiquadFilter(); mbp.type = 'bandpass'; mbp.frequency.setValueAtTime(1400, E); mbp.frequency.exponentialRampToValueAtTime(500, E + 0.6); mbp.Q.value = 0.9;
      var mds = ac.createWaveShaper(), mc = new Float32Array(1024);
      for (j = 0; j < 1024; j++) { var xm = j / 1023 * 2 - 1; mc[j] = Math.tanh(xm * 9); }
      mds.curve = mc;
      var mlp = ac.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 3800;
      var mdg = ac.createGain(); env(mdg, E, [[0.004, 0.42], [0.25, 0.2], [0.8, 0.0001]]);
      md.connect(mbp); mbp.connect(mds); mds.connect(mlp); mlp.connect(mdg); out(mdg, 0.35); md.start(E, 0.7); md.stop(E + 0.85);
      // crackle / debris: sparse short noise grains, denser at the start
      var rr = rng(4242);
      for (j = 0; j < 70; j++) {
        var q = Math.pow(rr(), 1.7), tg = E + 0.03 + q * 0.85, dur = 0.003 + rr() * 0.01;
        var gr = ac.createBufferSource(); gr.buffer = nb;
        var ghp = ac.createBiquadFilter(); ghp.type = 'highpass'; ghp.frequency.value = 1500 + rr() * 3500;
        var gg = ac.createGain(), lv = (0.15 + rr() * 0.45) * (1 - q * 0.7);
        gg.gain.setValueAtTime(0.0001, tg); gg.gain.exponentialRampToValueAtTime(lv, tg + 0.001); gg.gain.exponentialRampToValueAtTime(0.0001, tg + dur);
        gr.connect(ghp); ghp.connect(gg); out(gg, 0.3, (rr() - 0.5) * 1.6); gr.start(tg, rr() * 2.5); gr.stop(tg + dur + 0.01);
      }
    }
    var nb = noiseBuf(3);

    if (!reduced) {
      // riser: band-passed noise sweeping up + a rising saw, both cut just before the hit (vacuum)
      var rs = ac.createBufferSource(); rs.buffer = nb;
      var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
      bp.frequency.setValueAtTime(220, t0); bp.frequency.exponentialRampToValueAtTime(7000, H - 0.04);
      var rg = ac.createGain(); env(rg, t0, [[0.5, 0.18], [T_HIT - 0.06, 0.7]]); rg.gain.linearRampToValueAtTime(0.0001, H - 0.02);
      rs.connect(bp); bp.connect(rg); out(rg, 0.3); rs.start(t0); rs.stop(H);
      [-1, 1].forEach(function (side) {
        var o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t0); o.frequency.exponentialRampToValueAtTime(420, H - 0.03); o.detune.value = side * 9;
        var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t0); lp.frequency.exponentialRampToValueAtTime(3500, H - 0.03);
        var g = ac.createGain(); env(g, t0, [[0.35, 0.02], [T_HIT - 0.05, 0.12]]); g.gain.linearRampToValueAtTime(0.0001, H - 0.015);
        o.connect(lp); lp.connect(g); out(g, 0.2, side * 0.5); o.start(t0); o.stop(H);
      });
      // reverse cymbal into the hit
      var rc = ac.createBufferSource(); rc.buffer = nb;
      var hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5500;
      var rcg = ac.createGain(); env(rcg, t0 + 0.2, [[T_HIT - 0.24, 0.32]]); rcg.gain.linearRampToValueAtTime(0.0001, H - 0.01);
      rc.connect(hp); hp.connect(rcg); out(rcg, 0.25); rc.start(t0 + 0.2, 0.5); rc.stop(H);
    }

    // sub drop with pitch envelope, plus a saturated copy (harmonics for small speakers)
    var so = ac.createOscillator(); so.type = 'sine';
    so.frequency.setValueAtTime(160, H); so.frequency.exponentialRampToValueAtTime(52, H + 0.06); so.frequency.exponentialRampToValueAtTime(38, H + 1.0);
    var sg = ac.createGain(); env(sg, H, [[0.006, reduced ? 0.6 : 0.7], [0.25, 0.55], [1.3, 0.0001]]);
    so.connect(sg); out(sg, 0.05);
    var sat = ac.createWaveShaper(), sc = new Float32Array(1024);
    for (i = 0; i < 1024; i++) { var xx = i / 1023 * 2 - 1; sc[i] = Math.tanh(xx * 6); }
    sat.curve = sc;
    var shp = ac.createBiquadFilter(); shp.type = 'highpass'; shp.frequency.value = 140;
    var slp = ac.createBiquadFilter(); slp.type = 'lowpass'; slp.frequency.value = 1800;
    var shg = ac.createGain(); shg.gain.value = 0.32;
    sg.connect(sat); sat.connect(shp); shp.connect(slp); slp.connect(shg); out(shg, 0.05);
    so.start(H); so.stop(H + 1.4);

    // transient: noise burst + click
    var tn = ac.createBufferSource(); tn.buffer = nb;
    var tf = ac.createBiquadFilter(); tf.type = 'highpass'; tf.frequency.value = 1200;
    var tg = ac.createGain(); env(tg, H, [[0.002, 0.7], [0.09, 0.0001]]);
    tn.connect(tf); tf.connect(tg); out(tg, 0.35); tn.start(H, 1.0); tn.stop(H + 0.12);
    var ck = ac.createOscillator(); ck.type = 'square'; ck.frequency.setValueAtTime(2400, H); ck.frequency.exponentialRampToValueAtTime(300, H + 0.012);
    var ckg = ac.createGain(); env(ckg, H, [[0.001, 0.35], [0.018, 0.0001]]); ck.connect(ckg); out(ckg, 0); ck.start(H); ck.stop(H + 0.03);

    // braam: detuned saws (E2 B2 E3 B3 + G#3 colour) through an opening-then-closing low-pass
    var notes = reduced ? [82.41, 123.47, 164.81, 246.94] : [82.41, 123.47, 164.81, 246.94, 207.65];
    notes.forEach(function (f, n) {
      var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3.5;
      lp.frequency.setValueAtTime(260, H); lp.frequency.exponentialRampToValueAtTime(2600, H + 0.09); lp.frequency.exponentialRampToValueAtTime(700, H + 0.9); lp.frequency.exponentialRampToValueAtTime(300, H + 1.9);
      var g = ac.createGain(), lvl = n === 4 ? 0.025 : 0.06; // tonal body under the detonation
      env(g, H, [[0.018, lvl], [0.45, lvl * 0.55], [1.25, lvl * 0.15]]); g.gain.exponentialRampToValueAtTime(0.0001, H + (reduced ? 1.6 : 1.2));
      [-14, 0, 14].forEach(function (cents, k) {
        var o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents + (n * 3);
        var pg = ac.createGain(); pg.gain.value = 0.6; o.connect(pg);
        if (ac.createStereoPanner) { var pn = ac.createStereoPanner(); pn.pan.value = (k - 1) * 0.6; pg.connect(pn); pn.connect(lp); } else pg.connect(lp);
        o.start(H); o.stop(H + 1.7);
      });
      lp.connect(g); out(g, 0.35);
    });

    // metallic shimmer tail: high noise through inharmonic resonators
    var mn = ac.createBufferSource(); mn.buffer = nb;
    var mhp = ac.createBiquadFilter(); mhp.type = 'highpass'; mhp.frequency.value = 3000;
    var mg = ac.createGain(); env(mg, H, [[0.01, 0.0001 + 0.5], [1.6, 0.0001]]);
    mn.connect(mhp);
    [3150, 4720, 6310, 8420, 10900].forEach(function (f, n) {
      var b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 26;
      var bg = ac.createGain(); bg.gain.value = 1.2; mhp.connect(b); b.connect(bg); bg.connect(mg);
    });
    var air = ac.createGain(); air.gain.value = 0.05; mhp.connect(air); air.connect(mg);
    out(mg, 0.6); mn.start(H, 0.2); mn.stop(H + 1.8);

    if (!reduced) {
      explosion(t0 + T_EXP);
      // sparkle on the star (after the blast, quieter)
      [1318.5, 1975.5, 2637.0, 3135.9].forEach(function (f, n) {
        var t = t0 + T_STAR + 0.02 + n * 0.055;
        [[1, 0.07], [2.76, 0.018], [5.4, 0.008]].forEach(function (pp) {
          var o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f * pp[0];
          env(g, t, [[0.004, pp[1]], [0.7, 0.0001]]); o.connect(g); out(g, 0.9, (n - 1.5) * 0.4); o.start(t); o.stop(t + 0.75);
        });
      });
    }
    var tEnd = t0 + (reduced ? DUR_RM : DUR) / 1000;
    master.gain.setValueAtTime(vol, tEnd - 0.4); master.gain.linearRampToValueAtTime(0.0001, tEnd + 0.6);
    return master;
  }

  // ------------------------------------------------------------ play
  var lastDone = Promise.resolve({ skipped: false, shown: false });
  var active = null, capture = null;
  function now() { return (root.performance && performance.now) ? performance.now() : Date.now(); }
  function prefersReduced() { try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }

  function startAudio(o, reduced) {
    if (o.sound === false) return null;
    var C = root.AudioContext || root.webkitAudioContext; if (!C) return null;
    var ac, master = null, dead = false, started = false, t0 = now();
    try { ac = new C({ latencyHint: 'interactive' }); } catch (e) { try { ac = new C(); } catch (e2) { return null; } }
    var h = {
      latency: 0,
      start: function () { // called on the first visual frame; returns ms until the sound's time zero
        if (started || dead) return 0; started = true;
        var vol = o.volume == null ? 0.9 : o.volume;
        try {
          if (ac.state === 'running') {
            // schedule 120 ms ahead so building the graph cannot make the sound lag the picture
            var tS = ac.currentTime + 0.12;
            try { master = buildSting(ac, tS, vol, reduced); } catch (e) { master = null; return 0; }
            return Math.max(0, (tS - ac.currentTime) * 1000);
          }
          if (ac.resume) {
            var p = ac.resume();
            if (p && p.then) p.then(function () { if (ac.state !== 'running' || dead) return; var late = (now() - t0) / 1000; if (late > 0.3) return; try { master = buildSting(ac, ac.currentTime + 0.01, vol, reduced); } catch (e) { master = null; } }, function () {});
          }
        } catch (e) { /* blocked: silent */ }
        return 0;
      },
      fade: function (ms) {
        dead = true;
        try { if (master) { var n = ac.currentTime; master.gain.cancelScheduledValues(n); master.gain.setValueAtTime(master.gain.value, n); master.gain.linearRampToValueAtTime(0, n + ms / 1000); } } catch (e) { /* ignore */ }
        setTimeout(function () { try { ac.close(); } catch (e) { /* ignore */ } }, ms + 80);
      },
      release: function () { dead = true; setTimeout(function () { try { ac.close(); } catch (e) { /* ignore */ } }, 900); }
    };
    try { h.latency = Math.min(0.15, (ac.outputLatency || ac.baseLatency || 0)); } catch (e) { h.latency = 0; }
    return h;
  }

  function play(opts) {
    var o = opts || {}, resolveP, doneCalled = false, me = {};
    var p = new Promise(function (r) { resolveP = r; });
    function done(res) {
      if (doneCalled) return; doneCalled = true;
      if (active === me) active = null;
      try { if (typeof o.onDone === 'function') o.onDone(res); } catch (e) { try { console.error(e); } catch (_) { /* ignore */ } }
      resolveP(res);
    }
    var el = null;
    try {
      if (o.once) { try { if (sessionStorage.getItem('zoeintro-shown') === '1') { done({ skipped: false, shown: false }); return p; } sessionStorage.setItem('zoeintro-shown', '1'); } catch (e) { /* storage blocked */ } }
      lastDone = p;
      if (active) active.finish(true);
      var reduced = o.reducedMotion != null ? !!o.reducedMotion : prefersReduced();
      var th = THEMES[o.theme] || THEMES.zoe;
      el = document.createElement('div'); el.id = ID;
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'ZoeGaming');
      var s = el.style;
      s.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;overflow:hidden;cursor:pointer;touch-action:none;' +
        '-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;background:' + (o.startColor || th[0]);
      var vig = document.createElement('div');
      vig.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 40%,rgba(0,0,0,.6) 100%)';
      var cv = document.createElement('canvas');
      cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
      el.appendChild(cv); el.appendChild(vig);
      (document.body || document.documentElement).appendChild(el);
      var R = new Renderer(el, cv, th, reduced);
      R.start = o.startColor || th[0];
      R.render(0);

      function remove() { if (el.parentNode) el.parentNode.removeChild(el); detach(); }
      if (o._capture) { capture = R; me.finish = function () { remove(); done({ skipped: false, shown: true }); }; active = me; return p; }

      var total = (reduced ? DUR_RM : DUR) / 1000, audio = startAudio(o, reduced), t0 = null, finished = false, skipAt = null, raf = 0, stats = [];
      var safety = setTimeout(function () { finish(false); }, (reduced ? DUR_RM : DUR) + 2500);
      function frame() {
        raf = 0; if (finished && skipAt == null) return;
        var n = now();
        if (t0 == null) { var lead = audio ? audio.start() : 0; t0 = now() + lead + (audio ? audio.latency * 1000 : 0); n = now(); }
        var t = Math.max(0, (n - t0) / 1000), fade = 1;
        if (skipAt != null) { fade = 1 - (n - skipAt) / SKIP_FADE; if (fade <= 0) { remove(); done({ skipped: true, shown: true }); return; } }
        else if (t >= total) { finish(false); return; }
        var a = now(); try { R.render(Math.min(t, total), fade); } catch (e) { finish(false); return; } stats.push(now() - a);
        raf = root.requestAnimationFrame(frame);
      }
      function finish(skipped) {
        if (finished) return; finished = true; clearTimeout(safety);
        ZoeIntro._lastStats = stats;
        if (skipped) { if (audio) audio.fade(SKIP_FADE); el.style.pointerEvents = 'none'; skipAt = now(); if (!raf) raf = root.requestAnimationFrame(frame); setTimeout(function () { if (!doneCalled) { remove(); done({ skipped: true, shown: true }); } }, SKIP_FADE + 400); }
        else { if (audio) audio.release(); if (raf) root.cancelAnimationFrame(raf); remove(); done({ skipped: false, shown: true }); }
      }
      function onSkip(e) { try { e.preventDefault(); e.stopPropagation(); } catch (_) { /* ignore */ } finish(true); }
      function onResize() { try { R.layout(); } catch (e) { /* ignore */ } }
      function detach() {
        el.removeEventListener('pointerdown', onSkip, true); el.removeEventListener('touchstart', onSkip, true); el.removeEventListener('mousedown', onSkip, true);
        document.removeEventListener('keydown', onSkip, true); root.removeEventListener('resize', onResize);
      }
      if (root.PointerEvent) el.addEventListener('pointerdown', onSkip, true);
      else { el.addEventListener('touchstart', onSkip, true); el.addEventListener('mousedown', onSkip, true); }
      document.addEventListener('keydown', onSkip, true);
      root.addEventListener('resize', onResize);
      me.finish = finish; active = me;
      raf = root.requestAnimationFrame(frame);
    } catch (err) {
      try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (_) { /* ignore */ }
      done({ skipped: false, shown: false, error: String(err && err.message || err) });
    }
    return p;
  }

  function seek(ms) { if (!capture) return 0; capture.render(ms / 1000); return 1; }

  function renderStingWav(seconds, reduced) {
    var sr = 48000, n = Math.ceil(sr * (seconds || 4.2));
    var Off = root.OfflineAudioContext || root.webkitOfflineAudioContext, ac = new Off(2, n, sr);
    buildSting(ac, 0.0, 0.9, !!reduced);
    return ac.startRendering().then(function (buf) {
      var L = buf.getChannelData(0), Rr = buf.getChannelData(1), len = buf.length, ab = new ArrayBuffer(44 + len * 4), v = new DataView(ab), i, off = 44;
      function w(o2, s) { for (var k = 0; k < s.length; k++) v.setUint8(o2 + k, s.charCodeAt(k)); }
      w(0, 'RIFF'); v.setUint32(4, 36 + len * 4, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len * 4, true);
      for (i = 0; i < len; i++) { v.setInt16(off, Math.max(-1, Math.min(1, L[i])) * 32767, true); off += 2; v.setInt16(off, Math.max(-1, Math.min(1, Rr[i])) * 32767, true); off += 2; }
      var bytes = new Uint8Array(ab), bin = '', CH = 0x8000;
      for (i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
      return btoa(bin);
    });
  }

  // time one render() call per frame of the whole intro (performance check), in ms
  function bench() { if (!capture) return null; var out = [], t, a; for (t = 0; t <= DUR; t += 1000 / 60) { a = now(); capture.render(t / 1000); out.push(now() - a); } return out; }

  var ZoeIntro = root.ZoeIntro = {
    play: play,
    skip: function () { if (active) active.finish(true); },
    whenDone: function () { return lastDone; },
    themes: Object.keys(THEMES),
    duration: DUR,
    version: 4,
    _seek: seek, _renderStingWav: renderStingWav, _bench: bench, _lastStats: null
  };
})(typeof window !== 'undefined' ? window : this);
