/* ==========================================================================
   charts.js — 详情页轻量级交互式 Canvas 折线图
   RiNG Monitor · MyGO!!!!! Night Live
   --------------------------------------------------------------------------
   · 零依赖，高 DPI 自适应
   · 鼠标悬停十字准星 + 精确数值 Tooltip（自动吸附最近采样点）
   · 渐变面积填充、末点高亮、时间轴与自适应 Y 轴
   ========================================================================== */
(function (global) {
  "use strict";

  var PAD = { l: 42, r: 12, t: 14, b: 22 };

  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function hexToRgb(hex) {
    hex = String(hex || "").trim();
    if (hex.charAt(0) !== "#") return [120, 160, 220];
    hex = hex.slice(1);
    if (hex.length === 3) hex = hex.split("").map(function (c) { return c + c; }).join("");
    var n = parseInt(hex, 16);
    if (!isFinite(n)) return [120, 160, 220];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(color, a) {
    var c = hexToRgb(color);
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
  }

  function fmtTime(ts, spanMs) {
    var d = new Date(ts);
    var p = function (n) { return n < 10 ? "0" + n : "" + n; };
    if (spanMs > 1000 * 60 * 60 * 30) return (d.getMonth() + 1) + "/" + d.getDate();
    return p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function fmtAxis(v, unit) {
    if (unit === "%") return v.toFixed(0) + "%";
    if (v >= 1048576 * 0.94) return (v / 1048576).toFixed(1) + "M";
    if (v >= 1024) return (v / 1024).toFixed(0) + "K";
    if (unit === "ms") return Math.round(v) + "ms";
    return v.toFixed(v < 10 ? 1 : 0);
  }

  var Chart = {

    /**
     * @param cv    canvas 元素
     * @param opts  { series:[{key,color,label,unit,fmt}], points:[{t,k1,k2}], yMax=null, hours }
     */
    draw: function (cv, opts) {
      if (!cv) return;
      cv.__ring = cv.__ring || { hover: -1, bound: false };
      cv.__ring.opts = opts || { series: [], points: [] };
      this._resize(cv);
      this._render(cv);
      if (!cv.__ring.bound) this._bind(cv);
    },

    _resize: function (cv) {
      var dpr = Math.min(global.devicePixelRatio || 1, 2);
      var w = cv.clientWidth || 320;
      var h = cv.clientHeight || 180;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      var ctx = cv.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cv.__w = w;
      cv.__h = h;
    },

    _geom: function (cv) {
      return {
        iw: Math.max(20, cv.__w - PAD.l - PAD.r),
        ih: Math.max(20, cv.__h - PAD.t - PAD.b)
      };
    },

    _render: function (cv) {
      var st = cv.__ring, o = st.opts;
      var ctx = cv.getContext("2d");
      var w = cv.__w, h = cv.__h;
      var g = this._geom(cv);
      var pts = (o.points || []).filter(function (p) { return isFinite(p.t); });
      var series = o.series || [];

      ctx.clearRect(0, 0, w, h);

      /* --- Y 轴范围 --- */
      var yMax = o.yMax;
      if (yMax == null) {
        var mx = 0;
        for (var i = 0; i < pts.length; i++) {
          for (var s = 0; s < series.length; s++) {
            var v = Number(pts[i][series[s].key]);
            if (isFinite(v) && v > mx) mx = v;
          }
        }
        yMax = mx > 0 ? mx * 1.16 : 1;
      }
      var yMin = o.yMin || 0;

      /* --- 网格 --- */
      ctx.strokeStyle = "rgba(140,160,200,.14)";
      ctx.lineWidth = 1;
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "rgba(140,160,200,.72)";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var k = 0; k <= 4; k++) {
        var yy = PAD.t + (g.ih / 4) * k;
        ctx.beginPath();
        ctx.moveTo(PAD.l, yy);
        ctx.lineTo(PAD.l + g.iw, yy);
        ctx.stroke();
        var val = yMax - ((yMax - yMin) / 4) * k;
        ctx.fillText(fmtAxis(val, series[0] && series[0].unit), PAD.l - 7, yy);
      }

      if (!pts.length) {
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(140,160,200,.6)";
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillText("暂无数据", PAD.l + g.iw / 2, PAD.t + g.ih / 2);
        return;
      }

      var t0 = pts[0].t, t1 = pts[pts.length - 1].t;
      if (t1 === t0) t1 = t0 + 1;
      var X = function (t) { return PAD.l + ((t - t0) / (t1 - t0)) * g.iw; };
      var Y = function (v) {
        var n = (Math.max(yMin, Math.min(yMax, Number(v) || 0)) - yMin) / (yMax - yMin || 1);
        return PAD.t + g.ih - n * g.ih;
      };

      /* --- 曲线 --- */
      for (var si = 0; si < series.length; si++) {
        var se = series[si];
        var color = se.color || cssVar("--accent", "#56ccf2");
        var drawn = 0, path = new Path2D();

        for (var pi = 0; pi < pts.length; pi++) {
          var vv = Number(pts[pi][se.key]);
          if (!isFinite(vv)) continue;
          var x = X(pts[pi].t), y = Y(vv);
          if (drawn === 0) path.moveTo(x, y); else path.lineTo(x, y);
          drawn++;
        }
        if (!drawn) continue;

        /* 面积 */
        var area = new Path2D(path);
        area.lineTo(X(pts[pts.length - 1].t), PAD.t + g.ih);
        area.lineTo(X(pts[0].t), PAD.t + g.ih);
        area.closePath();
        var grad = ctx.createLinearGradient(0, PAD.t, 0, PAD.t + g.ih);
        grad.addColorStop(0, rgba(color, .3));
        grad.addColorStop(1, rgba(color, .015));
        ctx.fillStyle = grad;
        ctx.fill(area);

        /* 线 */
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.shadowColor = rgba(color, .6);
        ctx.shadowBlur = 8;
        ctx.stroke(path);
        ctx.shadowBlur = 0;

        /* 末点 */
        var lastV = null, lastT = null;
        for (var q = pts.length - 1; q >= 0; q--) {
          var nv = Number(pts[q][se.key]);
          if (isFinite(nv)) { lastV = nv; lastT = pts[q].t; break; }
        }
        if (lastV != null) {
          var lx = X(lastT), ly = Y(lastV);
          ctx.beginPath();
          ctx.arc(lx, ly, 3, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(lx, ly, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = rgba(color, .18);
          ctx.fill();
        }
      }

      /* --- 时间轴 --- */
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(140,160,200,.72)";
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      for (var ti = 0; ti <= 3; ti++) {
        var tt = t0 + ((t1 - t0) / 3) * ti;
        var tx = PAD.l + (g.iw / 3) * ti;
        var label = fmtTime(tt, t1 - t0);
        ctx.fillText(label, Math.max(PAD.l + 12, Math.min(PAD.l + g.iw - 12, tx)), PAD.t + g.ih + 6);
      }

      /* --- 悬停十字准星 --- */
      if (st.hover >= 0 && st.hover < pts.length) {
        var hp = pts[st.hover];
        var hx = X(hp.t);
        ctx.save();
        ctx.strokeStyle = "rgba(150,190,255,.42)";
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, PAD.t);
        ctx.lineTo(hx, PAD.t + g.ih);
        ctx.stroke();
        ctx.restore();

        for (var hs = 0; hs < series.length; hs++) {
          var hse = series[hs];
          var hv = Number(hp[hse.key]);
          if (!isFinite(hv)) continue;
          var hy = Y(hv);
          ctx.beginPath();
          ctx.arc(hx, hy, 4, 0, Math.PI * 2);
          ctx.fillStyle = hse.color || cssVar("--accent", "#56ccf2");
          ctx.fill();
          ctx.beginPath();
          ctx.arc(hx, hy, 8, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(hse.color || "#56ccf2", .5);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        this._tip(cv, hp, hx, w, pts, series);
      } else {
        this._tip(cv, null);
      }
    },

    _tip: function (cv, point, x, w, pts, series) {
      var wrap = cv.parentElement;
      if (!wrap) return;
      var tip = wrap.querySelector(".ctip");
      if (!tip) {
        tip = document.createElement("div");
        tip.className = "ctip";
        wrap.appendChild(tip);
      }
      if (!point) { tip.classList.remove("show"); return; }

      var html = '<div style="opacity:.7">' + new Date(point.t).toLocaleString() + "</div>";
      for (var i = 0; i < series.length; i++) {
        var s = series[i];
        var v = Number(point[s.key]);
        if (!isFinite(v)) continue;
        var txt = s.fmt ? s.fmt(v) : (v.toFixed(s.unit === "%" ? 1 : 2) + (s.unit || ""));
        html += '<span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:' +
          (s.color || "#56c") + '"></span>' + (s.label || s.key) + ' <b style="color:' + (s.color || "#56c") + '">' + txt + "</b><br>";
      }
      tip.innerHTML = html;
      tip.classList.add("show");

      var tw = tip.offsetWidth || 140;
      var left = x + 12;
      if (left + tw > cv.clientWidth - 6) left = x - tw - 12;
      tip.style.left = Math.max(2, left) + "px";
      tip.style.top = "10px";
    },

    _bind: function (cv) {
      var st = cv.__ring;
      st.bound = true;
      var self = this;

      function nearest(evt) {
        var o = st.opts;
        var pts = (o.points || []).filter(function (p) { return isFinite(p.t); });
        if (!pts.length) return -1;
        var rect = cv.getBoundingClientRect();
        var mx = evt.clientX - rect.left;
        var g = self._geom(cv);
        var t0 = pts[0].t, t1 = pts[pts.length - 1].t;
        var ratio = Math.max(0, Math.min(1, (mx - PAD.l) / g.iw));
        var target = t0 + ratio * (t1 - t0);
        var best = 0, bd = Infinity;
        for (var i = 0; i < pts.length; i++) {
          var d = Math.abs(pts[i].t - target);
          if (d < bd) { bd = d; best = i; }
        }
        return best;
      }

      cv.addEventListener("mousemove", function (e) {
        var i = nearest(e);
        if (i !== st.hover) {
          st.hover = i;
          self._render(cv);
        }
      }, { passive: true });

      cv.addEventListener("mouseleave", function () {
        st.hover = -1;
        self._render(cv);
      });

      cv.addEventListener("touchstart", function (e) {
        if (e.touches && e.touches[0]) {
          var i = nearest(e.touches[0]);
          if (i !== st.hover) { st.hover = i; self._render(cv); }
        }
      }, { passive: true });
    },

    /** 重新计算并重绘（容器尺寸变化时调用） */
    refresh: function (cv) {
      if (!cv || !cv.__ring) return;
      this._resize(cv);
      this._render(cv);
    }
  };

  global.RiNGChart = Chart;
})(window);
