/* ==========================================================================
   live-fx.js — 高性能坐标校准光效引擎（Sprite 预烘焙 + 分层批处理 + 智能帧控）
   RiNG Monitor · MyGO!!!!! Night Live
   --------------------------------------------------------------------------
   性能优化：
   · 预烘焙径向辉光离屏贴图（零每帧 createRadialGradient 分配）
   · 合理封顶画布 DPR（柔和光效无需 2x 超采样，像素填充量立降 75%）
   · 正常浏览 30fps（极大降低 backdrop-filter 合成重绘压力），壁纸模式自动满帧 60fps
   · 雨雪按 3 个景深层合并 Path 批量绘制，以距离平方替代 Math.sqrt
   · 视差仅在鼠标实际移动且未收敛时写入 CSS 变量，静止时零样式脏写
   ========================================================================== */
(function (global) {
  "use strict";

  var IMG = { w: 2000, h: 1144 };
  var OBJ_POS_X = 0.5;
  var OBJ_POS_Y = 0.38;

  var A = {
    phone: { x: 0.445, y: 0.618 },
    redA: { x: 0.088, y: 0.335 },
    redB: { x: 0.093, y: 0.472 },
    lamp: { x: 0.715, y: 0.098 }
  };

  /** 创建预烘焙径向辉光贴图（64x64 离屏 canvas） */
  function makeGlowSprite(stops) {
    var sz = 64;
    var c = document.createElement("canvas");
    c.width = sz;
    c.height = sz;
    var gctx = c.getContext("2d");
    var half = sz / 2;
    var grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    for (var i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, sz, sz);
    return c;
  }

  var FX = {
    cv: null,
    ctx: null,
    stage: null,
    photo: null,
    w: 0,
    h: 0,
    dpr: 1,
    ox: 0,
    oy: 0,
    dw: 0,
    dh: 0,
    t: 0,
    raf: 0,
    running: false,
    last: 0,
    lastRender: 0,
    scrollPauseUntil: 0,

    strength: 1,
    rainCount: 72,
    parallaxOn: true,
    reduced: false,

    /* 视差（收敛后停止写入 DOM） */
    px: 0, py: 0, tpx: 0, tpy: 0,
    lastPx: 999, lastPy: 999,

    /* 预烘焙贴图 */
    sprites: null,

    /* 粒子池 */
    drops: [],
    windows: [],
    bokeh: [],

    /* 缓存映射后的静态锚点 */
    posPhone: { x: 0, y: 0 },
    posRedA: { x: 0, y: 0 },
    posRedB: { x: 0, y: 0 },
    posLamp: { x: 0, y: 0 },

    init: function () {
      this.cv = document.getElementById("bg-fx");
      this.stage = document.getElementById("bg-stage");
      this.photo = document.getElementById("bg-photo");
      if (!this.cv || !this.stage) return this;

      this.ctx = this.cv.getContext("2d", { alpha: true, desynchronized: true }) || this.cv.getContext("2d", { alpha: true });
      this.reduced = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);

      this.buildSprites();
      this.resize();
      this.seed();
      this.bind();
      this.start();
      return this;
    },

    buildSprites: function () {
      if (this.sprites) return;
      this.sprites = {
        mistCyan: makeGlowSprite([
          [0, "rgba(86, 204, 242, 1)"],
          [0.5, "rgba(86, 204, 242, 0.28)"],
          [1, "rgba(86, 204, 242, 0)"]
        ]),
        mistViolet: makeGlowSprite([
          [0, "rgba(155, 93, 229, 1)"],
          [0.5, "rgba(155, 93, 229, 0.28)"],
          [1, "rgba(155, 93, 229, 0)"]
        ]),
        mistBlue: makeGlowSprite([
          [0, "rgba(120, 190, 255, 1)"],
          [0.55, "rgba(120, 190, 255, 0.24)"],
          [1, "rgba(120, 190, 255, 0)"]
        ]),
        win: makeGlowSprite([
          [0, "rgba(210, 234, 255, 1)"],
          [0.38, "rgba(150, 200, 255, 0.34)"],
          [1, "rgba(120, 180, 255, 0)"]
        ]),
        red: makeGlowSprite([
          [0, "rgba(255, 72, 88, 1)"],
          [0.24, "rgba(255, 62, 78, 0.55)"],
          [0.6, "rgba(255, 62, 78, 0.12)"],
          [1, "rgba(255, 62, 78, 0)"]
        ]),
        lamp: makeGlowSprite([
          [0, "rgba(220, 244, 255, 1)"],
          [0.28, "rgba(186, 226, 255, 0.4)"],
          [1, "rgba(160, 210, 255, 0)"]
        ]),
        phone: makeGlowSprite([
          [0, "rgba(255, 255, 255, 1)"],
          [0.45, "rgba(210, 240, 255, 0.55)"],
          [1, "rgba(180, 225, 255, 0)"]
        ]),
        bokehL: makeGlowSprite([
          [0, "rgba(150, 200, 255, 1)"],
          [0.7, "rgba(150, 200, 255, 0.35)"],
          [1, "rgba(150, 200, 255, 0)"]
        ]),
        bokehR: makeGlowSprite([
          [0, "rgba(190, 160, 255, 1)"],
          [0.7, "rgba(190, 160, 255, 0.35)"],
          [1, "rgba(190, 160, 255, 0)"]
        ])
      };
    },

    stamp: function (ctx, sprite, x, y, r, alpha) {
      if (alpha <= 0.004 || r <= 0.5) return;
      ctx.globalAlpha = alpha > 1 ? 1 : alpha;
      ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    },

    bind: function () {
      var self = this;
      var rt = 0;
      global.addEventListener("resize", function () {
        cancelAnimationFrame(rt);
        rt = requestAnimationFrame(function () {
          self.resize();
          self.seed();
        });
      });

      global.addEventListener("mousemove", function (e) {
        if (!self.parallaxOn) return;
        self.tpx = (e.clientX / global.innerWidth - 0.5) * 2;
        self.tpy = (e.clientY / global.innerHeight - 0.5) * 2;
      }, { passive: true });

      global.addEventListener("scroll", function () {
        self.scrollPauseUntil = performance.now() + 160;
      }, { passive: true });

      document.addEventListener("mouseleave", function () { self.tpx = 0; self.tpy = 0; });
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) self.stop(); else self.start();
      });
    },

    set: function (opts) {
      opts = opts || {};
      if (opts.strength != null) this.strength = Math.max(0, Math.min(1.4, opts.strength / 100));
      if (opts.rain != null) {
        var nextRain = Math.max(0, Math.min(150, opts.rain));
        if (nextRain !== this.rainCount) {
          this.rainCount = nextRain;
          this.seedRain();
        }
      }
      if (opts.parallax != null) {
        this.parallaxOn = !!opts.parallax;
        if (!this.parallaxOn) {
          this.tpx = 0; this.tpy = 0;
          this.px = 0; this.py = 0;
          this.lastPx = 0; this.lastPy = 0;
          if (this.photo) this.photo.style.transform = "";
          if (this.cv) this.cv.style.transform = "";
        }
      }
      if (this.strength <= 0 && this.rainCount <= 0 && this.ctx) {
        this.ctx.clearRect(0, 0, this.w, this.h);
      }
      return this;
    },

    resize: function () {
      if (!this.cv) return;
      /* 光效画布固定 1x DPR（柔和光晕与雨丝肉眼无差异，GPU 填充率降为 1/4） */
      this.dpr = 1;
      var cw = this.cv.clientWidth || global.innerWidth;
      var ch = this.cv.clientHeight || global.innerHeight;
      this.w = cw;
      this.h = ch;
      this.cv.width = Math.round(cw * this.dpr);
      this.cv.height = Math.round(ch * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      var s = Math.max(cw / IMG.w, ch / IMG.h);
      this.dw = IMG.w * s;
      this.dh = IMG.h * s;
      this.ox = (cw - this.dw) * OBJ_POS_X;
      this.oy = (ch - this.dh) * OBJ_POS_Y;

      this.posPhone = this.map(A.phone);
      this.posRedA = this.map(A.redA);
      this.posRedB = this.map(A.redB);
      this.posLamp = this.map(A.lamp);
    },

    map: function (p) {
      return { x: this.ox + p.x * this.dw, y: this.oy + p.y * this.dh };
    },

    rnd: (function () {
      var seed = 20230701;
      return function () {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
    })(),

    seedRain: function () {
      var n = this.rainCount;
      this.drops = [];
      for (var i = 0; i < n; i++) {
        var depth = i % 3;
        this.drops.push({
          x: Math.random() * this.w,
          y: Math.random() * this.h,
          z: depth,
          len: depth === 2 ? 16 + Math.random() * 16 : depth === 1 ? 9 + Math.random() * 10 : 5 + Math.random() * 6,
          sp: depth === 2 ? 4.4 + Math.random() * 2.4 : depth === 1 ? 2.3 + Math.random() * 1.4 : 1.1 + Math.random() * 0.8,
          drift: (Math.random() - 0.5) * 0.45,
          snow: Math.random() < 0.32,
          a: depth === 2 ? 0.48 : depth === 1 ? 0.3 : 0.16,
          ph: Math.random() * Math.PI * 2
        });
      }
    },

    seed: function () {
      this.seedRain();

      /* 远景摩天楼窗光（预计算屏幕坐标，避开人物区） */
      this.windows = [];
      var guard = 0;
      while (this.windows.length < 38 && guard++ < 3000) {
        var nx = this.rnd();
        var ny = this.rnd() * 0.30;
        if (ny > 0.10 && nx > 0.30 && nx < 0.80) continue;
        var pos = this.map({ x: nx, y: ny });
        var r = (0.9 + this.rnd() * 1.8) * (this.rnd() < 0.3 ? 2.4 : 2.0) * 3.2;
        this.windows.push({
          x: pos.x, y: pos.y, r: r,
          ph: this.rnd() * Math.PI * 2,
          sp: 0.5 + this.rnd() * 1.6
        });
      }

      /* 边缘散景 */
      this.bokeh = [];
      for (var i = 0; i < 8; i++) {
        var left = i < 4;
        this.bokeh.push({
          nx: left ? 0.02 + this.rnd() * 0.22 : 0.72 + this.rnd() * 0.26,
          ny: 0.30 + this.rnd() * 0.62,
          r: 22 + this.rnd() * 44,
          ph: this.rnd() * Math.PI * 2,
          sp: 0.16 + this.rnd() * 0.28,
          left: left,
          a: 0.05 + this.rnd() * 0.045
        });
      }
    },

    start: function () {
      if (this.running || !this.ctx || this.reduced) {
        if (this.reduced) this.renderStatic();
        return;
      }
      this.running = true;
      var self = this;
      this.last = performance.now();
      this.lastRender = 0;
      function loop(now) {
        if (!self.running) return;
        self.raf = requestAnimationFrame(loop);

        /* 滚动瞬间暂缓画布重绘，把 100% GPU 带宽留给丝滑滚动 */
        if (now < self.scrollPauseUntil) {
          self.last = now;
          return;
        }
        if (self.strength <= 0.01 && self.rainCount <= 0) {
          self.last = now;
          return;
        }

        /* 壁纸模式 60fps，正常界面 30fps（极大降低 backdrop-filter 合成开销） */
        var isWall = document.documentElement.dataset.wallpaper === "on";
        var minInterval = isWall ? 16 : 33;
        if (now - self.lastRender < minInterval) {
          /* 视差仍可平滑阻尼，但仅在未收敛时写入 */
          self.stepParallax(Math.min((now - self.last) / 16.667, 2.5));
          self.last = now;
          return;
        }
        var dt = Math.min((now - self.last) / 16.667, 3.2);
        self.last = now;
        self.lastRender = now;
        self.t += dt;
        self.stepParallax(dt);
        self.step(dt);
      }
      this.raf = requestAnimationFrame(loop);
    },

    stop: function () {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    },

    stepParallax: function (dt) {
      var isWall = document.documentElement.dataset.wallpaper === "on";
      if (!this.parallaxOn && !isWall) return;
      var dx = this.tpx - this.px;
      var dy = this.tpy - this.py;
      if (Math.abs(dx) < 0.0008 && Math.abs(dy) < 0.0008) return;
      this.px += dx * 0.06 * dt;
      this.py += dy * 0.06 * dt;
      var pxR = Math.round(this.px * 1000) / 1000;
      var pyR = Math.round(this.py * 1000) / 1000;
      if (pxR !== this.lastPx || pyR !== this.lastPy) {
        this.lastPx = pxR;
        this.lastPy = pyR;
        if (this.photo) {
          this.photo.style.transform = "translate3d(" + (pxR * -14).toFixed(2) + "px," + (pyR * -14).toFixed(2) + "px,0) scale(1.045)";
        }
        if (this.cv) {
          this.cv.style.transform = "translate3d(" + (pxR * -22).toFixed(2) + "px," + (pyR * -22).toFixed(2) + "px,0) scale(1.045)";
        }
      }
    },

    step: function (dt) {
      var ctx = this.ctx, w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);

      if (this.strength > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        this.layerMist(ctx, w, h);
        this.layerWindows(ctx);
        this.layerRedLights(ctx);
        this.layerLamp(ctx);
        this.layerPhone(ctx);
        this.layerBokeh(ctx);
        ctx.restore();
      }

      this.layerRain(ctx, w, h, dt);
    },

    renderStatic: function () {
      var ctx = this.ctx, w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);
      if (this.strength > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        this.layerMist(ctx, w, h);
        this.layerWindows(ctx);
        this.layerRedLights(ctx);
        this.layerLamp(ctx);
        this.layerPhone(ctx);
        ctx.restore();
      }
      this.layerRain(ctx, w, h, 0);
    },

    layerMist: function (ctx, w, h) {
      var t = this.t / 60;
      var s = this.strength;
      var maxD = Math.max(w, h) * 0.5;
      this.stamp(ctx, this.sprites.mistCyan, (0.24 + Math.sin(t * 0.31) * 0.05) * w, 0.16 * h, 0.52 * maxD, 0.15 * s);
      this.stamp(ctx, this.sprites.mistViolet, (0.72 + Math.cos(t * 0.24) * 0.05) * w, 0.10 * h, 0.46 * maxD, 0.13 * s);
      this.stamp(ctx, this.sprites.mistBlue, (0.50 + Math.sin(t * 0.19 + 1.6) * 0.07) * w, 0.42 * h, 0.40 * maxD, 0.065 * s);
    },

    layerWindows: function (ctx) {
      var t = this.t;
      var s = this.strength;
      var sp = this.sprites.win;
      for (var i = 0; i < this.windows.length; i++) {
        var p = this.windows[i];
        var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.02 * p.sp + p.ph));
        this.stamp(ctx, sp, p.x, p.y, p.r, 0.42 * tw * s);
      }
    },

    layerRedLights: function (ctx) {
      var t = this.t;
      var s = this.strength;
      var unit = Math.max(this.dw, this.dh);
      var phase = (t / 60) % 2.0;
      var pulse = phase < 1.4 ? 1 : 0.32;
      var sp = this.sprites.red;

      var a1 = 0.52 * pulse * (0.9 + 0.1 * Math.sin(t * 0.4)) * s;
      this.stamp(ctx, sp, this.posRedA.x, this.posRedA.y, unit * 0.070, a1);

      var a2 = 0.34 * pulse * (0.9 + 0.1 * Math.sin(t * 0.4 + 1)) * s;
      this.stamp(ctx, sp, this.posRedB.x, this.posRedB.y, unit * 0.055, a2);
    },

    layerLamp: function (ctx) {
      var t = this.t;
      var pos = this.posLamp;
      var flick = 0.86 + 0.14 * (0.5 + 0.5 * Math.sin(t * 0.017)) + 0.04 * Math.sin(t * 0.31);
      var a = 0.66 * flick * this.strength;
      var unit = Math.max(this.dw, this.dh);

      this.stamp(ctx, this.sprites.lamp, pos.x, pos.y, unit * 0.095, a * 0.95);

      var len = unit * 0.46;
      var spread = len * 0.46;
      ctx.save();
      ctx.globalAlpha = a * 0.28;
      ctx.translate(pos.x, pos.y);
      ctx.rotate(0.42);
      var lg = ctx.createLinearGradient(0, 0, 0, len);
      lg.addColorStop(0, "rgba(206, 236, 255, 1)");
      lg.addColorStop(0.45, "rgba(186, 220, 255, 0.34)");
      lg.addColorStop(1, "rgba(160, 200, 255, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.lineTo(spread, len);
      ctx.lineTo(-spread, len);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },

    layerPhone: function (ctx) {
      var t = this.t;
      var pos = this.posPhone;
      var pulse = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 0.035));
      var a = 1.0 * pulse * this.strength;
      var unit = Math.max(this.dw, this.dh);

      this.stamp(ctx, this.sprites.phone, pos.x, pos.y, unit * 0.024, a);

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(-0.17);

      var longR = unit * 0.26 * pulse;
      var shortR = unit * 0.105 * pulse;
      var s = ctx.createLinearGradient(-longR, 0, longR, 0);
      s.addColorStop(0, "rgba(200,236,255,0)");
      s.addColorStop(0.5, "rgba(240,250,255," + Math.min(1, a * 0.88) + ")");
      s.addColorStop(1, "rgba(200,236,255,0)");
      ctx.fillStyle = s;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(-longR, 0);
      ctx.quadraticCurveTo(0, -shortR * 0.13, longR, 0);
      ctx.quadraticCurveTo(0, shortR * 0.13, -longR, 0);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -shortR);
      ctx.quadraticCurveTo(longR * 0.09, 0, 0, shortR);
      ctx.quadraticCurveTo(-longR * 0.09, 0, 0, -shortR);
      ctx.fill();

      /* 宽银幕水平光条 */
      var hw = unit * 0.40 * (0.9 + 0.1 * Math.sin(t * 0.026));
      var hh = unit * 0.0075;
      var hg = ctx.createLinearGradient(-hw, 0, hw, 0);
      hg.addColorStop(0, "rgba(150,210,255,0)");
      hg.addColorStop(0.24, "rgba(180,226,255," + Math.min(1, a * 0.22) + ")");
      hg.addColorStop(0.5, "rgba(226,246,255," + Math.min(1, a * 0.68) + ")");
      hg.addColorStop(0.76, "rgba(180,226,255," + Math.min(1, a * 0.22) + ")");
      hg.addColorStop(1, "rgba(150,210,255,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(-hw, -hh * 2, hw * 2, hh * 4);
      ctx.restore();
    },

    layerBokeh: function (ctx) {
      var t = this.t;
      var s = this.strength;
      for (var i = 0; i < this.bokeh.length; i++) {
        var b = this.bokeh[i];
        var nx = b.nx + Math.sin(t * 0.006 * b.sp + b.ph) * 0.012;
        var ny = b.ny + Math.cos(t * 0.005 * b.sp + b.ph) * 0.014;
        var pos = this.map({ x: nx, y: ny });
        var a = b.a * (0.7 + 0.3 * Math.sin(t * 0.012 + b.ph)) * s;
        this.stamp(ctx, b.left ? this.sprites.bokehL : this.sprites.bokehR, pos.x, pos.y, b.r, a);
      }
    },

    /* 按景深分层批处理雨雪（3 次 stroke + 1 次 fill 替代 90 次独立绘制） */
    layerRain: function (ctx, w, h, dt) {
      var drops = this.drops;
      var len = drops.length;
      if (!len) return;

      var sMul = 0.6 + 0.4 * this.strength;
      var widths = [0.75, 1.1, 1.45];
      var alphas = [0.14 * sMul, 0.25 * sMul, 0.42 * sMul];

      /* 先更新坐标 */
      for (var i = 0; i < len; i++) {
        var d = drops[i];
        d.y += d.sp * dt * 1.55;
        d.x += d.drift * dt * 0.9;
        d.ph += 0.03 * dt;
        if (d.y > h + 30) { d.y = -30; d.x = Math.random() * w; }
        if (d.x < -30) d.x = w + 20;
        if (d.x > w + 30) d.x = -20;
      }

      ctx.lineCap = "round";
      for (var z = 0; z < 3; z++) {
        ctx.beginPath();
        ctx.strokeStyle = "rgba(194, 226, 255," + Math.min(0.85, alphas[z]).toFixed(3) + ")";
        ctx.lineWidth = widths[z];
        for (var j = 0; j < len; j++) {
          var r = drops[j];
          if (r.snow || r.z !== z) continue;
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x + r.drift * 3.2, r.y + r.len);
        }
        ctx.stroke();
      }

      /* 雪花/光尘批量绘制 */
      ctx.fillStyle = "rgba(226, 242, 255," + Math.min(0.75, 0.36 * sMul).toFixed(3) + ")";
      ctx.beginPath();
      for (var k = 0; k < len; k++) {
        var sn = drops[k];
        if (!sn.snow) continue;
        var rad = sn.z === 2 ? 2.0 : sn.z === 1 ? 1.45 : 1.05;
        var sx = sn.x + Math.sin(sn.ph) * 2;
        ctx.moveTo(sx + rad, sn.y);
        ctx.arc(sx, sn.y, rad, 0, Math.PI * 2);
      }
      ctx.fill();
    },

    debugAnchors: function () {
      var ctx = this.ctx;
      var list = [["phone", A.phone], ["redA", A.redA], ["redB", A.redB], ["lamp", A.lamp]];
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.font = "12px monospace";
      for (var i = 0; i < list.length; i++) {
        var p = this.map(list[i][1]);
        ctx.strokeStyle = "#ff4d6d";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
        ctx.moveTo(p.x - 20, p.y); ctx.lineTo(p.x + 20, p.y);
        ctx.moveTo(p.x, p.y - 20); ctx.lineTo(p.x, p.y + 20);
        ctx.stroke();
        ctx.fillStyle = "#ffd166";
        ctx.fillText(list[i][0], p.x + 16, p.y - 8);
      }
      ctx.restore();
    }
  };

  global.RiNGFX = FX;
})(window);
