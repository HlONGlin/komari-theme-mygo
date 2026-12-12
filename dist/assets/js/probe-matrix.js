/* ==========================================================================
   probe-matrix.js — 三网 20 段脉冲探针矩阵
   RiNG Monitor · MyGO!!!!! Night Live
   --------------------------------------------------------------------------
   行结构：[探测目标 64/110px] [光速延迟 1fr] [信号损失 1fr]
   每格：上方等宽数字 + 下方 20 段圆角竖条
   阈值（PRD 6.2）：
     延迟 < 165ms → #9b5de5 / 165~220 → #e6c268 / > 220 → #e85d88 / 离线 → rgba(130,145,178,.22)
     丢包 0% → #4cc3e8 / > 0% → #e85d88
   ========================================================================== */
(function (global) {
  "use strict";

  var SEG = 20;
  var LAT_GOOD = 165;
  var LAT_MID = 220;

  function latClass(v, offline) {
    if (offline || v == null || v < 0) return "lat-off";
    if (v < LAT_GOOD) return "lat-good";
    if (v <= LAT_MID) return "lat-mid";
    return "lat-bad";
  }
  function lossClass(loss, offline) {
    if (offline) return "lat-off";
    return loss > 0 ? "loss-bad" : "loss-ok";
  }
  function segClass(v, offline) {
    if (offline || v == null || v < 0) return "off";
    if (v < LAT_GOOD) return "on";
    if (v <= LAT_MID) return "mid";
    return "bad";
  }
  function lossSegClass(dropped, offline) {
    if (offline) return "off";
    return dropped ? "bad" : "on";
  }

  /** 采样序列 → {avg, loss, max, min} */
  function summarize(samples) {
    var ok = [], dropped = 0;
    for (var i = 0; i < samples.length; i++) {
      var v = samples[i];
      if (v == null || v < 0) dropped++;
      else ok.push(v);
    }
    var sum = 0, mx = 0, mn = Infinity;
    for (var j = 0; j < ok.length; j++) {
      sum += ok[j];
      if (ok[j] > mx) mx = ok[j];
      if (ok[j] < mn) mn = ok[j];
    }
    var n = samples.length || 1;
    return {
      avg: ok.length ? sum / ok.length : -1,
      min: ok.length ? mn : -1,
      max: ok.length ? mx : -1,
      loss: (dropped / n) * 100,
      dropped: dropped,
      samples: samples
    };
  }

  var Probe = {
    tip: null,
    tipShown: false,

    ensureTip: function () {
      if (this.tip) return this.tip;
      var el = document.createElement("div");
      el.className = "probe-tip";
      document.body.appendChild(el);
      this.tip = el;

      var self = this;
      var rafPending = false;
      var lastEv = null;
      document.addEventListener("mousemove", function (e) {
        var t = e.target;
        if (!t || t.tagName !== "I" || !t.parentNode || !t.parentNode.classList || !t.parentNode.classList.contains("segs")) {
          lastEv = null;
          if (self.tipShown) self.hideTip();
          return;
        }
        lastEv = e;
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(function () {
          rafPending = false;
          var ev = lastEv;
          if (!ev) return;
          var seg = ev.target;
          var host = seg.closest ? seg.closest("[data-probe-name]") : null;
          if (!host) { if (self.tipShown) self.hideTip(); return; }
          var idx = Number(seg.dataset.idx || 0);
          var offset = Number(seg.dataset.off || 0);
          var name = host.dataset.probeName;
          var kind = seg.dataset.kind;
          var v = Number(seg.dataset.v);
          var dropped = seg.dataset.dropped === "1";

          var txt = name + " · -" + (offset * (SEG - 1 - idx)) + "s · ";
          if (kind === "loss") {
            txt += "丢包 " + (dropped ? "100%" : "0%");
          } else {
            txt += (v > 0 ? v + " ms" : "超时");
          }
          if (el.textContent !== txt) el.textContent = txt;
          el.style.transform = "translate3d(" + ev.clientX + "px," + ev.clientY + "px,0) translate(-50%,-125%)";
          if (!self.tipShown) {
            el.classList.add("show");
            self.tipShown = true;
          }
        });
      }, { passive: true });
      return el;
    },

    hideTip: function () {
      if (this.tip && this.tipShown) {
        this.tip.classList.remove("show");
        this.tipShown = false;
      }
    },

    segsHTML: function (values, kind, offline, offset) {
      var out = "";
      for (var i = 0; i < SEG; i++) {
        var v = values[i];
        var dropped = v == null || v < 0;
        var cls = kind === "loss"
          ? lossSegClass(dropped, offline)
          : segClass(v, offline);
        var pct = dropped ? 30 : Math.max(34, Math.min(100, kind === "loss" ? 100 : 108 - (v || 0) * 0.22));
        out += '<i class="' + cls + '" data-idx="' + i + '" data-kind="' + kind + '"' +
          ' data-v="' + (v == null ? -1 : v) + '" data-dropped="' + (dropped ? 1 : 0) + '"' +
          ' data-off="' + (offset || 0) + '" style="height:' + pct.toFixed(0) + '%"></i>';
      }
      return out;
    },

    rowHTML: function (row, i, opts) {
      var offline = !!row.offline;
      var lat = row.latency;
      var loss = row.loss;
      var latVals = row.samples || [];
      var lossVals = row.samples || [];

      var latTxt = offline ? "—" : (lat == null || lat < 0 ? "超时" : Math.round(lat) + " ms");
      var lossTxt = offline ? "—" : loss.toFixed(1) + "%";

      return '<div class="probe-row" data-probe-name="' + escapeAttr(row.name) + '">' +
        '<div class="probe-target" title="' + escapeAttr(row.name) + '">' + escapeHTML(row.name) + '</div>' +
        '<div class="probe-col">' +
        '<span class="probe-val ' + latClass(lat, offline) + '">' + latTxt + '</span>' +
        '<div class="segs" data-kind="lat">' + this.segsHTML(latVals, "lat", offline, opts.interval) + '</div>' +
        '</div>' +
        '<div class="probe-col">' +
        '<span class="probe-val ' + lossClass(loss, offline) + '">' + lossTxt + '</span>' +
        '<div class="segs loss" data-kind="loss">' + this.segsHTML(lossVals, "loss", offline, opts.interval) + '</div>' +
        '</div>' +
        '</div>';
    },

    /**
     * 渲染探针矩阵
     * @param el      容器
     * @param rows    [{name, latency, loss, samples[], offline}]
     * @param opts    {interval=60, full=false, emptyText}
     */
    render: function (el, rows, opts) {
      if (!el) return;
      opts = opts || {};
      var interval = opts.interval || 60;
      this.ensureTip();

      if (!rows || !rows.length) {
        el.innerHTML = '<div class="probe-empty"><b>···</b><span>' +
          (opts.emptyText || "未配置 Ping 任务 · 在 Komari 后台添加探测目标后自动出现") + "</span></div>";
        return;
      }

      var sig = "";
      var namesKey = "";
      for (var s = 0; s < rows.length; s++) {
        namesKey += rows[s].name + "|";
        sig += rows[s].name + "|" + Math.round(rows[s].latency || 0) + "|" + (rows[s].loss || 0).toFixed(1) + "|" +
          (rows[s].offline ? 1 : 0) + "|" + (rows[s].samples ? rows[s].samples.join(",") : "") + ";";
      }
      if (el._probeSig === sig) return;
      el._probeSig = sig;

      /* 若结构未变，原地更新文本与柱条属性，零 DOM 销毁重建 */
      if (el._probeKey === namesKey && el.children.length === rows.length + 1) {
        for (var rIdx = 0; rIdx < rows.length; rIdx++) {
          var row = rows[rIdx];
          var rowEl = el.children[rIdx + 1];
          var offline = !!row.offline;
          var lat = row.latency;
          var loss = row.loss;
          var vals = row.samples || [];
          var cols = rowEl.querySelectorAll(".probe-col");
          if (cols.length === 2) {
            var latValEl = cols[0].firstElementChild;
            var latTxt = offline ? "—" : (lat == null || lat < 0 ? "超时" : Math.round(lat) + " ms");
            if (latValEl) {
              latValEl.textContent = latTxt;
              latValEl.className = "probe-val " + latClass(lat, offline);
            }
            var lossValEl = cols[1].firstElementChild;
            var lossTxt = offline ? "—" : loss.toFixed(1) + "%";
            if (lossValEl) {
              lossValEl.textContent = lossTxt;
              lossValEl.className = "probe-val " + lossClass(loss, offline);
            }
            var latBars = cols[0].lastElementChild.children;
            var lossBars = cols[1].lastElementChild.children;
            for (var b = 0; b < SEG; b++) {
              var v = vals[b];
              var dropped = v == null || v < 0;
              if (latBars[b]) {
                var lc = segClass(v, offline);
                if (latBars[b].className !== lc) latBars[b].className = lc;
                var lp = (dropped ? 30 : Math.max(34, Math.min(100, 108 - (v || 0) * 0.22))).toFixed(0) + "%";
                if (latBars[b].style.height !== lp) latBars[b].style.height = lp;
                latBars[b].dataset.v = v == null ? -1 : v;
                latBars[b].dataset.dropped = dropped ? "1" : "0";
              }
              if (lossBars[b]) {
                var sc = lossSegClass(dropped, offline);
                if (lossBars[b].className !== sc) lossBars[b].className = sc;
                var sp = (dropped ? 30 : 100) + "%";
                if (lossBars[b].style.height !== sp) lossBars[b].style.height = sp;
                lossBars[b].dataset.v = v == null ? -1 : v;
                lossBars[b].dataset.dropped = dropped ? "1" : "0";
              }
            }
          }
        }
        return;
      }

      el._probeKey = namesKey;
      var live = (opts.realtime === false) ? "" : '<i class="live-mark">LIVE</i>';
      var head = '<div class="probe-head"><span>探测目标</span>' +
        "<span>光速延迟" + live + "</span>" +
        "<span>信号损失" + live + "</span></div>";
      var body = "";
      for (var i = 0; i < rows.length; i++) {
        body += this.rowHTML(rows[i], i, { interval: interval });
      }
      el.innerHTML = head + body;
    },

    /** 由 Komari ping 记录构造探针行 */
    fromRecords: function (taskList, records, nodeUuid, offline, opts) {
      var rows = [];
      var byTask = {};
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (nodeUuid && r.client && r.client !== nodeUuid) continue;
        var k = r.task_id;
        (byTask[k] = byTask[k] || []).push(r);
      }
      var tasks = (taskList || []).slice();
      var keys = Object.keys(byTask);

      /* 既没有任务定义也没有数据 → 无探针 */
      if (!tasks.length && !keys.length) return [];

      var list = tasks.length ? tasks : keys.map(function (k) { return { id: Number(k), name: "Ping " + k }; });
      for (var j = 0; j < list.length; j++) {
        var t = list[j];
        if (t.clients && nodeUuid && t.clients.indexOf(nodeUuid) < 0) continue;
        var recsAll = (byTask[t.id] || []).slice();
        /* 兼容 Komari 降序返回（最新在前）：统一转为时间升序（左旧右新）再取尾部 20 点 */
        if (recsAll.length > 1 && String(recsAll[0].time || "") > String(recsAll[recsAll.length - 1].time || "")) {
          recsAll.reverse();
        }
        var recs = recsAll.slice(-SEG);
        var vals = [];
        for (var k2 = 0; k2 < recs.length; k2++) {
          var v = Number(recs[k2].value);
          vals.push(isFinite(v) && v >= 0 ? v : -1);
        }
        /* 不足 20 点时左侧补 null（显示为暗格），保证 20 段结构 */
        while (vals.length < SEG) vals.unshift(null);
        if (vals.length > SEG) vals = vals.slice(-SEG);

        var s = summarize(vals);
        /* realtime：用最近一次有效采样，而不是窗口均值 */
        var lastV = null;
        for (var q = vals.length - 1; q >= 0; q--) {
          if (vals[q] == null) continue;
          lastV = vals[q];
          break;
        }
        var realtime = !(opts && opts.realtime === false);
        var latVal = offline ? -1 : (realtime ? (lastV == null ? -1 : lastV) : s.avg);
        rows.push({
          name: t.name || ("Ping " + t.id),
          latency: latVal,
          loss: offline ? 100 : s.loss,
          avg: s.avg,
          samples: vals,
          offline: !!offline,
          taskId: t.id
        });
      }
      /* 只保留前 3 行（三网） */
      return rows.slice(0, 3);
    },

    /** 无真实数据时的演示序列（Mock 降级用） */
    demoRows: function (seed, offline, tick) {
      var names = ["广东电信", "广东联通", "广东移动"];
      var rows = [];
      var t = Number(tick) || 0;
      for (var i = 0; i < 3; i++) {
        var base = 120 + ((seed + i * 37) % 130);
        var vals = [];
        for (var k = 0; k < SEG; k++) {
          var phase = t + seed + k;
          var jitter = Math.sin(phase / 4.1 + i) * 26 + Math.cos(phase / 2.7 + i * 2) * 12;
          var v = Math.round(base + jitter);
          vals.push(((phase + i) % 41 === 0) ? -1 : Math.max(8, v));
        }
        var s = summarize(vals);
        var lastD = null;
        for (var q = vals.length - 1; q >= 0; q--) {
          if (vals[q] == null) continue;
          lastD = vals[q];
          break;
        }
        rows.push({
          name: names[i],
          latency: offline ? -1 : (lastD == null ? -1 : lastD),
          loss: offline ? 100 : s.loss,
          avg: s.avg,
          samples: vals,
          offline: !!offline
        });
      }
      return rows;
    }
  };

  function escapeHTML(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function escapeAttr(s) { return escapeHTML(s).replace(/"/g, "&quot;"); }

  global.RiNGProbe = Probe;
})(window);
