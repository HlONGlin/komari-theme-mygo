/* ==========================================================================
   app.js — RiNG Monitor · MyGO!!!!! Night Live
   状态管理 / 路由 / Komari API+WS 对接 / Mock 降级 / 渲染 / 交互
   ========================================================================== */
(function () {
  "use strict";

  /* ======================================================================
     0. 常量
     ====================================================================== */
  var LS_KEY = "ring_monitor_prefs_v1";

  var DEFAULTS = {
    appearance: "dark",     // dark | light | system
    char: "night",          // 8 套配色
    density: "comfy",
    radius: 18,
    cardAlpha: 0.76,
    glass: true,
    bgCustom: "",           // dataURL / URL
    fxStrength: 100,
    rain: 72,
    scrim: 100,
    bgBlur: 0,
    parallax: false,
    sound: false,
    quotes: true,
    sort: "default",
    onlineOnly: false,
    pinned: [],
    probesOpen: {},
    probesAllOpen: true,
    hours: 4,
    heroQuote: "「迷子でもいい、迷子でも進め。」"
  };

  var CHARS = [
    { key: "night", name: "迷途夜色", c1: "#56ccf2", c2: "#9b5de5" },
    { key: "mygo", name: "MyGO!!!!!", c1: "#3388bb", c2: "#77bbdd" },
    { key: "tomori", name: "高松燈", c1: "#77bbdd", c2: "#a6d8f2" },
    { key: "anon", name: "千早愛音", c1: "#ff8899", c2: "#ffb4bf" },
    { key: "rana", name: "要楽奈", c1: "#77dd77", c2: "#4fc48a" },
    { key: "soyo", name: "長崎そよ", c1: "#ffdd88", c2: "#e8b85a" },
    { key: "taki", name: "椎名立希", c1: "#7777aa", c2: "#b3a6e6" },
    { key: "sakiko", name: "豊川祥子", c1: "#7799cc", c2: "#4d6fb3" }
  ];

  var EGGS = [
    "……为什么。",
    "为什么要演奏春日影……",
    "……ここにいるよ。",
    "迷子は、置いていかない。",
    "なんで春日影やったの。",
    "この音、止めないで。"
  ];
  var FOOT_QUOTES = [
    "迷子でもいい、迷子でも進め。",
    "一生、バンドしてくれる？",
    "傷だらけの、叫び。",
    "「なんで春日影やったの！」",
    "春日影は、まだ鳴っている。",
    "ここが、私たちの居場所。"
  ];

  /* ======================================================================
     1. 工具
     ====================================================================== */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function debounce(fn, ms) {
    var t = 0;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
  }
  function hashIdx(str, mod) {
    var h = 2166136261;
    str = String(str || "");
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h % mod;
  }
  function fmtBytes(v, d) {
    v = num(v);
    if (v <= 0) return "0 B";
    var u = ["B", "KB", "MB", "GB", "TB", "PB"];
    var i = clamp(Math.floor(Math.log(v) / Math.log(1024)), 0, u.length - 1);
    return (v / Math.pow(1024, i)).toFixed(d == null ? (i >= 3 ? 2 : 1) : d) + " " + u[i];
  }
  function fmtSpeed(v) {
    v = num(v);
    return v <= 0 ? "0 B/s" : fmtBytes(v, 1) + "/s";
  }
  function fmtUptime(sec) {
    sec = num(sec);
    if (sec <= 0) return "—";
    var d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    if (d > 0) return d + "天" + (h ? h + "时" : "");
    if (h > 0) return h + "时" + (m ? m + "分" : "");
    return m + "分";
  }
  function pct(u, t) { t = num(t); u = num(u); return t <= 0 ? 0 : clamp((u / t) * 100, 0, 100); }
  function hhmm(s) {
    var d = new Date(s);
    if (isNaN(d.getTime())) return "";
    var p = function (n) { return n < 10 ? "0" + n : "" + n; };
    return p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function tone(v) { return v >= 90 ? "crit" : v >= 70 ? "warn" : ""; }

  /* ======================================================================
     2. 偏好持久化
     ====================================================================== */
  var P = Object.assign({}, DEFAULTS);
  var hasLocal = false;

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) { Object.assign(P, JSON.parse(raw) || {}); hasLocal = true; }
    } catch (e) {}
    if (!Array.isArray(P.pinned)) P.pinned = [];
    if (!P.probesOpen || typeof P.probesOpen !== "object") P.probesOpen = {};
  }
  var savePrefs = debounce(function () {
    try {
      var copy = Object.assign({}, P);
      /* 自定义背景过大时单独存，避免主键膨胀 */
      localStorage.setItem(LS_KEY, JSON.stringify(copy));
    } catch (e) {
      try {
        var slim = Object.assign({}, P, { bgCustom: "" });
        localStorage.setItem(LS_KEY, JSON.stringify(slim));
        toast("背景图过大，已跳过保存");
      } catch (e2) {}
    }
  }, 300);

  /* ======================================================================
     3. 运行时状态
     ====================================================================== */
  var S = {
    apiBase: "/",
    settings: {},
    nodes: [],
    live: {},
    online: {},
    tasks: [],
    pings: {},          // uuid -> {ts, rows}
    cpuHist: {},        // uuid -> [..16]
    mock: false,
    ws: null,
    wsOk: false,
    wsTry: 0,
    wsTimer: null,
    pollTimer: null,
    mockTimer: null,
    route: "/",
    detail: null,
    query: "",
    group: "",
    charts: {}
  };

  /* ======================================================================
     4. Mock 数据层（无后端时的完整预览）
     ====================================================================== */
  var MOCK_NODES = [
    { uuid: "a1000000-0000-4000-8000-000000000001", name: "HK-01 羽丘", group: "香港", region: "HK", tags: "ssd;cn2", os: "Debian 13", kernel_version: "6.12.9", arch: "x86_64", virtualization: "kvm", cpu_name: "AMD EPYC 7B13", cpu_cores: 4, mem_total: 8589934592, disk_total: 128849018880, weight: 1, price: 6.9, billing_cycle: 30, currency: "USD", expired_at: "2027-02-11T00:00:00Z", traffic_limit: 1099511627776, ipv4: "203.0.113.11", public_remark: "主力落地" },
    { uuid: "a1000000-0000-4000-8000-000000000002", name: "JP-02 RiNG", group: "东京", region: "JP", tags: "nvme;cn2", os: "Ubuntu 24.04", kernel_version: "6.8.0", arch: "x86_64", virtualization: "kvm", cpu_name: "Intel Xeon Platinum 8375C", cpu_cores: 8, mem_total: 17179869184, disk_total: 214748364800, weight: 2, price: 12.0, billing_cycle: 30, currency: "USD", expired_at: "2027-05-01T00:00:00Z", traffic_limit: 2199023255552, ipv4: "203.0.113.22", public_remark: "" },
    { uuid: "a1000000-0000-4000-8000-000000000003", name: "DE-03 月ノ森", group: "法兰克福", region: "DE", tags: "hdd;backup", os: "Alpine 3.20", kernel_version: "6.6.7", arch: "arm64", virtualization: "lxc", cpu_name: "Ampere Altra", cpu_cores: 2, mem_total: 4294967296, disk_total: 85899345920, weight: 3, price: 3.5, billing_cycle: 30, currency: "USD", expired_at: "2026-12-24T00:00:00Z", traffic_limit: 549755813888, ipv4: "203.0.113.33", public_remark: "" },
    { uuid: "a1000000-0000-4000-8000-000000000004", name: "SG-04 迷子", group: "新加坡", region: "SG", tags: "ssd", os: "CentOS 9", kernel_version: "5.14.0", arch: "x86_64", virtualization: "kvm", cpu_name: "AMD Ryzen 9 7950X", cpu_cores: 6, mem_total: 12884901888, disk_total: 161061273600, weight: 4, price: 9.9, billing_cycle: 30, currency: "USD", expired_at: "2027-01-09T00:00:00Z", traffic_limit: 0, ipv4: "203.0.113.44", public_remark: "", offline: true },
    { uuid: "a1000000-0000-4000-8000-000000000005", name: "US-05 春日影", group: "洛杉矶", region: "US", tags: "ssd;cn2gia", os: "Debian 12", kernel_version: "6.1.0", arch: "x86_64", virtualization: "kvm", cpu_name: "AMD EPYC 7763", cpu_cores: 4, mem_total: 8589934592, disk_total: 107374182400, weight: 5, price: 8.5, billing_cycle: 30, currency: "USD", expired_at: "2027-03-20T00:00:00Z", traffic_limit: 2199023255552, ipv4: "203.0.113.55", public_remark: "解锁" },
    { uuid: "a1000000-0000-4000-8000-000000000006", name: "NL-06 野良猫", group: "阿姆斯特丹", region: "NL", tags: "nvme", os: "Debian 13", kernel_version: "6.12.9", arch: "x86_64", virtualization: "kvm", cpu_name: "Intel Xeon Gold 6338", cpu_cores: 2, mem_total: 4294967296, disk_total: 64424509440, weight: 6, price: 4.2, billing_cycle: 30, currency: "USD", expired_at: "2027-04-02T00:00:00Z", traffic_limit: 1099511627776, ipv4: "203.0.113.66", public_remark: "" }
  ];

  var MOCK_BASE = [37.2, 68.4, 12.1, 54.9, 41.5, 78.3];
  var MOCK_RAM = [0.41, 0.71, 0.23, 0.62, 0.5, 0.66];
  var MOCK_DISK = [0.38, 0.52, 0.27, 0.68, 0.44, 0.31];
  var MOCK_UP = [1258291, 3774873, 245760, 2097152, 3221225, 891289];
  var MOCK_DOWN = [8808038, 22020096, 1153433, 13631488, 28311552, 5976883];
  var MOCK_TUP = [3, 9, 1, 5, 7, 2].map(function (x) { return x * 1073741824; });
  var MOCK_TDOWN = [21, 44, 6, 33, 51, 12].map(function (x) { return x * 1073741824; });
  var MOCK_UP_T = [12, 34, 3, 21, 27, 9].map(function (x) { return x * 3628800; });

  function mockLive() {
    var t = Date.now() / 1000;
    var data = {}, online = [];
    MOCK_NODES.forEach(function (n, i) {
      if (n.offline) return;
      online.push(n.uuid);
      var wob = Math.sin(t / 22 + i * 1.7) * 9 + Math.sin(t / 7 + i) * 3;
      var cpu = clamp(MOCK_BASE[i] + wob, 2, 99);
      var ram = clamp(MOCK_RAM[i] + wob / 400, .05, .98);
      var disk = clamp(MOCK_DISK[i] + wob / 2000, .02, .99);
      data[n.uuid] = {
        cpu: { name: n.cpu_name, cores: n.cpu_cores, arch: n.arch, usage: cpu },
        ram: { total: n.mem_total, used: Math.round(n.mem_total * ram) },
        swap: { total: 2147483648, used: 214748364 },
        load: { load1: (cpu / 100) * 3.2, load5: 1.1, load15: 0.9 },
        disk: { total: n.disk_total, used: Math.round(n.disk_total * disk) },
        network: {
          up: Math.round(MOCK_UP[i] * (0.7 + 0.5 * Math.abs(Math.sin(t / 9 + i)))),
          down: Math.round(MOCK_DOWN[i] * (0.7 + 0.5 * Math.abs(Math.cos(t / 11 + i)))),
          totalUp: MOCK_TUP[i], totalDown: MOCK_TDOWN[i]
        },
        connections: { tcp: 120 + i * 13, udp: 8 + i },
        uptime: MOCK_UP_T[i],
        process: 128 + i * 9,
        temp: 42 + i * 2,
        message: "",
        updated_at: new Date().toISOString()
      };
    });
    return { online: online, data: data };
  }

  function mockRecords(hours) {
    var out = [];
    var now = Date.now();
    var span = (hours || 4) * 3600 * 1000;
    var step = span / 120;
    for (var k = 0; k < 120; k++) {
      var t = now - span + k * step;
      out.push({
        time: new Date(t).toISOString(),
        cpu: 30 + 24 * (0.5 + 0.5 * Math.sin(k / 7)),
        ram: 8589934592 * (0.42 + 0.16 * Math.sin(k / 11)),
        ram_total: 8589934592,
        disk: 48000000000, disk_total: 128849018880,
        net_in: 4 * 1048576 * (0.55 + 0.45 * Math.abs(Math.sin(k / 9))),
        net_out: 1048576 * (0.55 + 0.45 * Math.abs(Math.cos(k / 6))),
        load: 0.4, process: 120, swap: 0, swap_total: 0, temp: 45,
        connections: 130, connections_udp: 10,
        net_total_up: 3 * 1073741824, net_total_down: 21 * 1073741824
      });
    }
    return out;
  }

  /* ======================================================================
     5. API 层
     ====================================================================== */
  function guessBase() {
    var p = location.pathname || "/";
    if (p.charAt(p.length - 1) !== "/") p = p.replace(/[^/]*$/, "");
    return p || "/";
  }
  function api(path) {
    return S.apiBase.replace(/\/$/, "") + "/" + String(path).replace(/^\//, "");
  }
  function getJSON(path, timeout) {
    return new Promise(function (resolve, reject) {
      var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var to = setTimeout(function () { if (ctl) ctl.abort(); reject(new Error("timeout")); }, timeout || 12000);
      fetch(api(path), {
        credentials: "same-origin",
        signal: ctl ? ctl.signal : undefined,
        headers: { Accept: "application/json" }
      }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (j) {
        clearTimeout(to);
        if (j && j.status === "error") throw new Error(j.message || "api error");
        resolve(j && j.data !== undefined ? j.data : j);
      }).catch(function (e) { clearTimeout(to); reject(e); });
    });
  }

  function probeApi() {
    var tries = [guessBase()];
    if (tries[0] !== "/") tries.push("/");
    var i = 0;
    function next() {
      if (i >= tries.length) return Promise.resolve(null);
      var base = tries[i++];
      return fetch(base.replace(/\/$/, "") + "/api/public", {
        credentials: "same-origin", headers: { Accept: "application/json" }
      }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (j) {
        S.apiBase = base;
        return j && j.data ? j.data : j;
      }).catch(next);
    }
    return next();
  }

  /* ======================================================================
     6. 数据流
     ====================================================================== */
  function applyThemeSettings(t) {
    if (!t || hasLocal) return;
    var map = {
      char: "char", hero_quote: "heroQuote", fx_strength: "fxStrength",
      rain: "rain", scrim: "scrim", card_alpha: "cardAlpha",
      quotes: "quotes", sound: "sound", hours: "hours", appearance: "appearance"
    };
    Object.keys(map).forEach(function (k) {
      var v = t[k];
      if (v == null || v === "") return;
      var target = map[k];
      if (target === "quotes" || target === "sound") P[target] = (v === true || v === "true");
      else P[target] = v;
    });
  }

  function loadPublic() {
    return getJSON("api/public").then(function (d) {
      S.settings = (d && d.theme_settings) || {};
      S.siteName = (d && (d.sitename || d.site_name)) || "RiNG Monitor";
      return d;
    });
  }

  function loadNodes() {
    return getJSON("api/nodes").then(function (arr) {
      S.nodes = (Array.isArray(arr) ? arr : []).filter(function (n) { return n && !n.hidden; });
      return S.nodes;
    });
  }

  function loadTasks() {
    return getJSON("api/task/ping", 9000).then(function (arr) {
      S.tasks = Array.isArray(arr) ? arr : [];
      return S.tasks;
    }).catch(function () { S.tasks = []; });
  }

  var PROBE_TTL = 8000;   /* 探针实时刷新间隔 */

  function loadPings(uuid, hours) {
    var cached = S.pings[uuid];
    var force = !!hours;    /* 显式传 hours = 详情页/强制刷新 */
    if (!force && cached && Date.now() - cached.ts < PROBE_TTL) return Promise.resolve(cached.rows);
    /* 实时模式：只取最近 1 小时，尾部 20 点做脉冲，数值用最新一次采样 */
    var h = hours || 1;
    return getJSON("api/records/ping?uuid=" + encodeURIComponent(uuid) + "&hours=" + h, 9000)
      .then(function (d) {
        var recs = (d && d.records) || [];
        var tasks = (d && d.tasks && d.tasks.length) ? d.tasks : S.tasks;
        var knownOnline = Object.keys(S.online).length > 0;
        var isOff = knownOnline ? !S.online[uuid] : false;
        var rows = window.RiNGProbe
          ? window.RiNGProbe.fromRecords(tasks, recs, uuid, isOff, { realtime: true })
          : [];
        S.pings[uuid] = { ts: Date.now(), rows: rows };
        return rows;
      })
      .catch(function () { return (S.pings[uuid] || {}).rows || []; });
  }

  function applyLive(msg) {
    if (!msg || !msg.data) return;
    var d = msg.data;
    if (d.online) {
      S.online = {};
      d.online.forEach(function (u) { S.online[u] = true; });
    }
    if (d.data) {
      Object.keys(d.data).forEach(function (u) {
        S.live[u] = d.data[u];
        pushHist(u, num(d.data[u].cpu ? d.data[u].cpu.usage : 0));
      });
    }
  }

  function pushHist(uuid, cpu) {
    var arr = S.cpuHist[uuid] || (S.cpuHist[uuid] = []);
    arr.push(cpu);
    if (arr.length > 16) arr.shift();
  }

  /* ---- WebSocket ---- */
  function connectWS() {
    if (S.mock) return;
    if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; }
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    var ws;
    try { ws = new WebSocket(proto + "//" + location.host + api("api/clients")); }
    catch (e) { scheduleReconnect(); return; }
    S.ws = ws;

    ws.onopen = function () { S.wsTry = 0; ws.send("get"); renderStatusPill(); };
    ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      S.wsOk = true;
      applyLive(msg);
      renderLive();
    };
    ws.onclose = function () { S.wsOk = false; S.ws = null; renderStatusPill(); scheduleReconnect(); };
    ws.onerror = function () {};
  }

  function scheduleReconnect() {
    if (S.mock || S.wsTimer) return;
    var delay = Math.min(30000, 1500 * Math.pow(1.6, S.wsTry++));
    S.wsTimer = setTimeout(function () {
      S.wsTimer = null;
      connectWS();
      if (!S.wsOk) pollRecent();
      schedulePoll();
    }, delay);
  }

  function schedulePoll() {
    if (S.pollTimer) return;
    S.pollTimer = setInterval(function () {
      if (document.hidden || S.mock) return;
      if (!S.wsOk) pollRecent();
    }, 20000);
  }

  function pollRecent() {
    var list = S.nodes.slice(0, 24);
    var i = 0;
    (function next() {
      if (i >= list.length) return;
      var n = list[i++];
      getJSON("api/recent/" + encodeURIComponent(n.uuid), 8000).then(function (arr) {
        if (Array.isArray(arr) && arr.length) {
          var r = arr[arr.length - 1];
          S.online[n.uuid] = true;
          S.live[n.uuid] = recToLive(r, n);
          pushHist(n.uuid, num(r.cpu));
          renderLive();
        }
      }).catch(function () {}).then(next, next);
    })();
  }

  function recToLive(r, n) {
    return {
      cpu: { name: n.cpu_name, cores: n.cpu_cores, arch: n.arch, usage: num(r.cpu) },
      ram: { total: num(r.ram_total) || num(n.mem_total), used: num(r.ram) },
      swap: { total: num(r.swap_total), used: num(r.swap) },
      load: { load1: num(r.load), load5: 0, load15: 0 },
      disk: { total: num(r.disk_total) || num(n.disk_total), used: num(r.disk) },
      network: { up: num(r.net_out), down: num(r.net_in), totalUp: num(r.net_total_up), totalDown: num(r.net_total_down) },
      connections: { tcp: num(r.connections), udp: num(r.connections_udp) },
      process: num(r.process), temp: num(r.temp), uptime: num(r.uptime),
      message: "", updated_at: r.time
    };
  }

  /* ---- Mock 循环 ---- */
  function startMock() {
    if (S.mock) return;
    S.mock = true;
    S.nodes = MOCK_NODES.slice();
    var tick = function () {
      var d = mockLive();
      applyLive({ data: d });
      renderLive();
    };
    tick();
    S.mockTimer = setInterval(tick, 2400);
    var src = $("#val-source");
    if (src) src.textContent = "Demo 模拟（未连接后端）";
  }

  /* ======================================================================
     7. WebAudio 音效（五声音阶拨弦）
     ====================================================================== */
  var Sfx = {
    ctx: null,
    scale: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
    pluck: function (freq) {
      if (!P.sound) return;
      try {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        var ac = this.ctx;
        if (ac.state === "suspended") ac.resume();
        var o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
        o.type = "triangle";
        o.frequency.value = freq || 523.25;
        lp.type = "lowpass"; lp.frequency.value = 2600;
        g.gain.setValueAtTime(0.0001, ac.currentTime);
        g.gain.exponentialRampToValueAtTime(0.1, ac.currentTime + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.4);
        o.connect(lp); lp.connect(g); g.connect(ac.destination);
        o.start(); o.stop(ac.currentTime + 0.44);
      } catch (e) {}
    },
    random: function () { this.pluck(this.scale[Math.floor(Math.random() * this.scale.length)]); }
  };

  /* ======================================================================
     8. 渲染：顶栏 / KPI
     ====================================================================== */
  function renderStatusPill() {
    var on = 0, total = S.nodes.length, rate = 0;
    Object.keys(S.live).forEach(function (u) {
      if (S.online[u]) on++;
      var l = S.live[u];
      if (l && l.network) rate += num(l.network.up) + num(l.network.down);
    });
    var a = $("#pill-online"), b = $("#pill-rate");
    if (a) a.textContent = on + "/" + total;
    if (b) b.textContent = (!S.mock && !S.wsOk && S.wsTry > 0) ? "重连中…" : fmtSpeed(rate);
    var dot = $("#status-pill .pill-dot");
    var pill = $("#status-pill");
    if (dot) dot.classList.toggle("warn", !S.mock && !S.wsOk && S.wsTry > 0);
    if (pill) pill.title = S.mock ? "Demo 演示数据" : (S.wsOk ? "WebSocket 实时推送中" : "正在连接实时推送…");
  }

  function renderKpi() {
    var box = $("#kpi");
    if (!box) return;
    var total = S.nodes.length;
    var on = S.nodes.filter(function (n) { return S.online[n.uuid]; }).length;
    if (!on && S.mock) on = S.nodes.filter(function (n) { return !n.offline; }).length;

    var rate = 0, up = 0, down = 0;
    Object.keys(S.live).forEach(function (u) {
      var l = S.live[u];
      if (!l) return;
      if (l.network) {
        rate += num(l.network.up) + num(l.network.down);
        up += num(l.network.totalUp);
        down += num(l.network.totalDown);
      }
    });

    /* 三网平均延迟 */
    var latSum = 0, latN = 0;
    Object.keys(S.pings).forEach(function (u) {
      (S.pings[u].rows || []).forEach(function (r) {
        if (r.latency > 0) { latSum += r.latency; latN++; }
      });
    });
    var latTxt = latN ? Math.round(latSum / latN) + "<em>ms</em>" : "—";

    renderPulse();

    var bs = box.querySelectorAll("li > b");
    if (bs.length === 4) {
      var v0 = on + "<em>/" + total + "</em>";
      var v1 = fmtSpeed(rate);
      var v3 = fmtBytes(up + down);
      if (bs[0].innerHTML !== v0) bs[0].innerHTML = v0;
      if (bs[1].textContent !== v1) bs[1].textContent = v1;
      if (bs[2].innerHTML !== latTxt) bs[2].innerHTML = latTxt;
      if (bs[3].textContent !== v3) bs[3].textContent = v3;
      return;
    }

    box.innerHTML =
      "<li><b>" + on + "<em>/" + total + "</em></b><span>在线节点</span></li>" +
      "<li><b>" + fmtSpeed(rate) + "</b><span>实时总吞吐</span></li>" +
      "<li><b>" + latTxt + "</b><span>三网平均延迟</span></li>" +
      "<li><b>" + fmtBytes(up + down) + "</b><span>累计总流量</span></li>";
  }

  /* ---- Site Pulse 浮层 ---- */
  function latClassOf(v, offline) {
    if (offline || v == null || v < 0) return "lat-off";
    if (v < 165) return "lat-good";
    if (v <= 220) return "lat-mid";
    return "lat-bad";
  }

  function renderPulse() {
    var ring = $("#pulse-ring");
    if (!ring) return;
    var total = S.nodes.length;
    var on = S.nodes.filter(function (n) { return S.online[n.uuid]; }).length;
    if (!on && S.mock) on = S.nodes.filter(function (n) { return !n.offline; }).length;
    ring.style.setProperty("--p", total ? ((on / total) * 100).toFixed(1) : 0);
    var onEl = $("#pulse-online");
    if (onEl) onEl.textContent = on + "/" + total;

    /* 三网延迟（按任务名聚合所有节点的最新值） */
    var byName = {};
    Object.keys(S.pings).forEach(function (u) {
      ((S.pings[u] || {}).rows || []).forEach(function (r) {
        if (!r || !r.name) return;
        (byName[r.name] = byName[r.name] || []).push(r.latency);
      });
    });
    var names = Object.keys(byName).slice(0, 3);
    var box = $("#pulse-lat");
    if (box) {
      if (!names.length) {
        box.innerHTML = '<div class="row-lat"><span>探针</span><b class="lat-off">待接入</b></div>' +
          '<div class="row-lat"><span>在 Komari 后台添加 Ping 任务</span><b class="lat-off">—</b></div>';
      } else {
        box.innerHTML = names.map(function (nm) {
          var arr = byName[nm].filter(function (v) { return v > 0; });
          var avg = arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : -1;
          var cls = latClassOf(avg, !arr.length);
          var w = avg > 0 ? clamp((avg / 300) * 100, 6, 100) : 4;
          return '<div class="row-lat"><span>' + esc(nm) + "</span>" +
            '<b class="' + cls + '">' + (avg > 0 ? Math.round(avg) + "ms" : "超时") + "</b>" +
            '<div class="meter ' + cls + '"><i style="width:' + w.toFixed(0) + '%"></i></div></div>';
        }).join("");
      }
    }

    var foot = $("#pulse-foot");
    if (foot) {
      var rate = 0, up = 0, down = 0;
      Object.keys(S.live).forEach(function (u) {
        var l = S.live[u];
        if (l && l.network) {
          rate += num(l.network.up) + num(l.network.down);
          up += num(l.network.totalUp);
          down += num(l.network.totalDown);
        }
      });
      var tm = $("#pulse-time");
      if (tm) tm.textContent = hhmm(new Date().toISOString()) || "--:--";
      foot.innerHTML = "<span>吞吐 <b>" + fmtSpeed(rate) + "</b></span><span>累计 <b>" + fmtBytes(up + down) + "</b></span>";
    }
  }

  /* ======================================================================
     9. 渲染：工具栏
     ====================================================================== */
  function renderChips() {
    var box = $("#chips");
    if (!box) return;
    var groups = {};
    S.nodes.forEach(function (n) { if (n.group) groups[n.group] = (groups[n.group] || 0) + 1; });
    var html = '<button class="chip' + (S.group === "" ? " on" : "") + '" data-g="" type="button">全部 <em>' + S.nodes.length + "</em></button>";
    Object.keys(groups).sort().forEach(function (g) {
      html += '<button class="chip' + (S.group === g ? " on" : "") + '" data-g="' + esc(g) + '" type="button">' +
        esc(g) + " <em>" + groups[g] + "</em></button>";
    });
    box.innerHTML = html;
  }

  /* ======================================================================
     10. 渲染：节点卡片
     ====================================================================== */
  function visibleNodes() {
    var q = S.query.trim().toLowerCase();
    var out = S.nodes.filter(function (n) {
      if (S.group && (n.group || "") !== S.group) return false;
      if (P.onlineOnly && !S.online[n.uuid]) return false;
      if (!q) return true;
      var hay = [n.name, n.group, n.region, n.tags, n.os, n.public_remark, n.cpu_name, n.ipv4]
        .filter(Boolean).join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    var pinned = P.pinned || [];
    var bySort = {
      name: function (a, b) { return String(a.name).localeCompare(String(b.name)); },
      cpu: function (a, b) { return cpuOf(b) - cpuOf(a); },
      ram: function (a, b) { return ramOf(b) - ramOf(a); },
      net: function (a, b) { return netOf(b) - netOf(a); },
      uptime: function (a, b) { return num((S.live[b.uuid] || {}).uptime) - num((S.live[a.uuid] || {}).uptime); },
      default: function (a, b) { return num(a.weight) - num(b.weight); }
    };
    out.sort(bySort[P.sort] || bySort.default);
    out.sort(function (a, b) {
      var pa = pinned.indexOf(a.uuid) >= 0 ? 0 : 1;
      var pb = pinned.indexOf(b.uuid) >= 0 ? 0 : 1;
      return pa - pb;
    });
    return out;
  }

  function cpuOf(n) { var l = S.live[n.uuid]; return l && l.cpu ? num(l.cpu.usage) : 0; }
  function ramOf(n) { var l = S.live[n.uuid]; return l && l.ram ? pct(l.ram.used, l.ram.total) : 0; }
  function netOf(n) {
    var l = S.live[n.uuid];
    return l && l.network ? num(l.network.up) + num(l.network.down) : 0;
  }

  function probeOpen(uuid) {
    if (Object.prototype.hasOwnProperty.call(P.probesOpen, uuid)) return !!P.probesOpen[uuid];
    return P.probesAllOpen !== false;
  }

  function sparkSVG(uuid) {
    var vals = S.cpuHist[uuid] || [];
    if (vals.length < 2) vals = [0, 0];
    var w = 100, h = 22, n = vals.length;
    var d = "", area = "";
    for (var i = 0; i < n; i++) {
      var x = (i / (n - 1)) * w;
      var y = h - (clamp(vals[i], 0, 100) / 100) * (h - 2) - 1;
      d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }
    area = d + "L" + w + " " + h + "L0 " + h + "Z";
    return '<svg class="spark" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="area" d="' + area + '" fill="currentColor" opacity=".16"/>' +
      '<path class="line" d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>' +
      "</svg>";
  }

  function cardHTML(n) {
    var l = S.live[n.uuid] || {};
    var online = !!S.online[n.uuid];
    var cpu = l.cpu ? num(l.cpu.usage) : 0;
    var ramUsed = l.ram ? num(l.ram.used) : 0, ramTot = l.ram ? num(l.ram.total) : num(n.mem_total);
    var diskUsed = l.disk ? num(l.disk.used) : 0, diskTot = l.disk ? num(l.disk.total) : num(n.disk_total);
    var ramP = pct(ramUsed, ramTot), diskP = pct(diskUsed, diskTot);
    var net = l.network || {};
    var isPinned = (P.pinned || []).indexOf(n.uuid) >= 0;

    var badges = "";
    if (n.group) badges += '<i class="badge accent">' + esc(n.group) + "</i>";
    if (n.region) badges += '<i class="badge">' + esc(n.region) + "</i>";
    if (n.tags) String(n.tags).split(/[;,]/).filter(Boolean).slice(0, 2).forEach(function (tg) {
      badges += '<i class="badge">' + esc(tg.trim()) + "</i>";
    });

    var quota = "";
    if (num(n.traffic_limit) > 0) {
      var used = num(net.totalUp) + num(net.totalDown);
      var qp = pct(used, n.traffic_limit);
      quota = '<div class="nc-quota"><div class="qline"><span>月流量 ' + fmtBytes(used) + " / " + fmtBytes(n.traffic_limit) +
        "</span><span>" + qp.toFixed(0) + '%</span></div><div class="qtrack"><i style="width:' + qp.toFixed(1) + '%"></i></div></div>';
    }

    var billing = "";
    if (num(n.price) > 0 || n.expired_at) {
      var exp = n.expired_at ? new Date(n.expired_at) : null;
      var left = exp && !isNaN(exp.getTime()) ? Math.ceil((exp.getTime() - Date.now()) / 86400000) : null;
      billing = '<span><i class="k">计费</i> ' +
        (num(n.price) > 0 ? esc(n.currency || "USD") + " " + Number(n.price).toFixed(2) : "") +
        (left != null ? " · " + (left < 0 ? "已过期" : left + "天") : "") + "</span>";
    }

    var egg = (!online && P.quotes) ? '<div class="nc-egg">' + esc(EGGS[hashIdx(n.uuid, EGGS.length)]) + "</div>" : "";
    var open = probeOpen(n.uuid);

    return '<article class="node-card km-node-card' + (online ? "" : " offline") + (isPinned ? " pinned" : "") +
      '" data-uuid="' + esc(n.uuid) + '">' +
      '<div class="nc-head">' +
        '<i class="nc-live ' + (online ? "on" : "off") + '" title="' + (online ? "在线" : "离线") + '"></i>' +
        '<div class="nc-titles">' +
          '<a class="nc-name" href="#/node/' + esc(n.uuid) + '" title="' + esc(n.name) + '">' + esc(n.name || "node") + "</a>" +
          '<div class="nc-badges">' + badges + "</div>" +
        "</div>" +
        '<div class="nc-acts">' +
          '<button class="act star' + (isPinned ? " on" : "") + '" data-act="pin" title="置顶收藏" type="button">' + (isPinned ? "★" : "☆") + "</button>" +
          '<button class="act" data-act="ssh" title="复制 SSH" type="button">' +
            '<svg viewBox="0 0 24 24"><path d="M9 7H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4h-2v4H5V9h4Zm4-3h8v8h-2V6.4l-7.3 7.3-1.4-1.4L17.6 5H13Z"/></svg>' +
          "</button>" +
          '<button class="act act-txt probe' + (open ? " on" : "") + '" data-act="probe" title="展开/收起探针" type="button">探针<i class="chev">▾</i></button>' +
        "</div>" +
      "</div>" +
      '<div class="nc-body">' +
        '<div class="ring" style="--p:' + cpu.toFixed(1) + '"><div><b>' + cpu.toFixed(0) + "<small>%</small></b><em>CPU</em></div></div>" +
        '<div class="bars">' +
          '<div class="bar"><label>内存</label><div class="track"><i class="' + tone(ramP) + '" style="width:' + ramP.toFixed(1) + '%"></i></div><span>' +
            fmtBytes(ramUsed, 1) + " / " + fmtBytes(ramTot, 1) + "</span></div>" +
          '<div class="bar"><label>硬盘</label><div class="track"><i class="' + tone(diskP) + '" style="width:' + diskP.toFixed(1) + '%"></i></div><span>' +
            fmtBytes(diskUsed, 1) + " / " + fmtBytes(diskTot, 1) + "</span></div>" +
          '<div class="nc-net"><span class="up">↑ ' + fmtSpeed(net.up) + '</span><span class="down">↓ ' + fmtSpeed(net.down) + "</span>" +
            '<span class="tm">' + (l.updated_at ? hhmm(l.updated_at) : "") + "</span></div>" +
          '<div class="spark-wrap">' + sparkSVG(n.uuid) + "</div>" +
        "</div>" +
      "</div>" +
      '<div class="probe' + (open ? "" : " collapsed") + '" data-probe-for="' + esc(n.uuid) + '"></div>' +
      egg +
      quota +
      '<div class="nc-foot">' +
        (l.load ? '<span><i class="k">L</i> ' + num(l.load.load1).toFixed(2) + "</span>" : "") +
        (l.uptime ? '<span><i class="k">UP</i> ' + fmtUptime(l.uptime) + "</span>" : "") +
        billing +
        '<a class="go" href="#/node/' + esc(n.uuid) + '">详情 →</a>' +
      "</div>" +
      "</article>";
  }

  function renderCards() {
    var box = $("#grid");
    if (!box) return;
    var list = visibleNodes();

    if (!S.nodes.length) {
      box.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
      $("#empty").hidden = true;
      return;
    }
    if (!list.length) {
      box.innerHTML = "";
      var em = $("#empty");
      em.hidden = false;
      em.innerHTML = "<b>!!!!!</b>这里一片寂静。<br><span>没有匹配的节点，换个关键词试试。</span>";
      return;
    }
    $("#empty").hidden = true;

    var html = "";
    list.forEach(function (n) { html += cardHTML(n); });
    box.innerHTML = html;
    paintProbes(box);
  }

  function paintProbes(scope) {
    var host = scope || $("#grid");
    if (!host) return;
    $$("[data-probe-for]", host).forEach(function (el) {
      var uuid = el.getAttribute("data-probe-for");
      if (!uuid) return;
      var node = S.nodes.filter(function (n) { return n.uuid === uuid; })[0] || {};
      var cached = S.pings[uuid];
      var rows;
      if (S.mock) {
        rows = window.RiNGProbe.demoRows(hashIdx(uuid, 40), !S.online[uuid], Math.floor(Date.now() / 8000));
      } else if (cached && cached.rows) {
        rows = cached.rows;
      } else {
        rows = [];
      }
      if (!S.mock && !cached) ensurePing(uuid);
      window.RiNGProbe.render(el, rows, { interval: 60 });
    });
  }

  var pingQueue = [], pingBusy = 0;
  function ensurePing(uuid, force) {
    if (S.mock) return;
    if (pingQueue.indexOf(uuid) >= 0) return;
    if (force) { delete S.pings[uuid]; }
    pingQueue.push(uuid);
    drainPing();
  }

  /* 探针实时循环：每 8 秒刷新可见节点的探针 + Site Pulse */
  var probeTimer = null;
  function startProbeLoop() {
    if (probeTimer) return;
    probeTimer = setInterval(function () {
      if (document.hidden) return;
      if (S.mock) {
        $$("[data-probe-for]").forEach(function (el) {
          var uuid = el.getAttribute("data-probe-for");
          if (!uuid) return;
          window.RiNGProbe.render(el, window.RiNGProbe.demoRows(
            hashIdx(uuid, 40), !S.online[uuid], Math.floor(Date.now() / 8000)), { interval: 60 });
        });
        renderPulse();
        return;
      }
      var list = visibleNodes().slice(0, 12);
      list.forEach(function (n) {
        ensurePing(n.uuid, true);
      });
      renderPulse();
    }, 8000);
  }
  function drainPing() {
    while (pingBusy < 3 && pingQueue.length) {
      var uuid = pingQueue.shift();
      pingBusy++;
      loadPings(uuid, 1).then(function () {
        pingBusy--;
        var el = $('[data-probe-for="' + uuid + '"]');
        if (el) {
          var node = S.nodes.filter(function (n) { return n.uuid === uuid; })[0] || {};
          var rows = (S.pings[uuid] || {}).rows || [];
          window.RiNGProbe.render(el, rows, { interval: 60 });
        }
        renderKpi();
        drainPing();
      });
    }
  }

  /* ======================================================================
     11. 渲染：增量更新
     ====================================================================== */
  function renderLive() {
    renderStatusPill();
    renderKpi();
    if (S.route.indexOf("/node/") === 0) {
      if (S.detail) renderDetailLive();
      return;
    }
    /* 只更新数值，避免整卡重建导致动画重置 */
    var cards = $$(".node-card");
    var vis = visibleNodes();
    if (!cards.length || cards.length !== vis.length) {
      renderCards();
      return;
    }
    var byUuid = {};
    for (var ni = 0; ni < S.nodes.length; ni++) byUuid[S.nodes[ni].uuid] = S.nodes[ni];
    cards.forEach(function (card) {
      var uuid = card.dataset.uuid;
      var n = byUuid[uuid];
      if (!n) return;
      var l = S.live[uuid] || {};
      var online = !!S.online[uuid];

      card.classList.toggle("offline", !online);
      var dotEl = $(".nc-live", card);
      if (dotEl) { dotEl.classList.toggle("on", online); dotEl.classList.toggle("off", !online); }

      var cpu = l.cpu ? num(l.cpu.usage) : 0;
      var ringEl = $(".ring", card);
      if (ringEl) {
        ringEl.style.setProperty("--p", cpu.toFixed(1));
        var bEl = $("b", ringEl);
        if (bEl) bEl.innerHTML = cpu.toFixed(0) + "<small>%</small>";
      }

      var bars = $$(".bar .track i", card);
      if (bars[0] && l.ram) {
        var rp = pct(l.ram.used, l.ram.total);
        bars[0].style.width = rp.toFixed(1) + "%";
        bars[0].className = tone(rp);
        var span0 = $("span", bars[0].closest(".bar"));
        if (span0) span0.textContent = fmtBytes(l.ram.used, 1) + " / " + fmtBytes(l.ram.total, 1);
      }
      if (bars[1] && l.disk) {
        var dp = pct(l.disk.used, l.disk.total);
        bars[1].style.width = dp.toFixed(1) + "%";
        bars[1].className = tone(dp);
        var span1 = $("span", bars[1].closest(".bar"));
        if (span1) span1.textContent = fmtBytes(l.disk.used, 1) + " / " + fmtBytes(l.disk.total, 1);
      }

      var netEl = $(".nc-net", card);
      if (netEl && l.network) {
        var u = $(".up", netEl), d = $(".down", netEl), tm = $(".tm", netEl);
        if (u) u.textContent = "↑ " + fmtSpeed(l.network.up);
        if (d) d.textContent = "↓ " + fmtSpeed(l.network.down);
        if (tm) tm.textContent = l.updated_at ? hhmm(l.updated_at) : "";
      }

      /* 流量配额条（初始渲染时 live 还没到，需要在这里补） */
      var qEl = $(".nc-quota", card);
      if (qEl && l.network && num(n.traffic_limit) > 0) {
        var usedQ = num(l.network.totalUp) + num(l.network.totalDown);
        var qp = pct(usedQ, n.traffic_limit);
        var qSpans = $$(".qline span", qEl);
        if (qSpans[0]) qSpans[0].textContent = "月流量 " + fmtBytes(usedQ) + " / " + fmtBytes(n.traffic_limit);
        if (qSpans[1]) qSpans[1].textContent = qp.toFixed(0) + "%";
        var qBar = $(".qtrack i", qEl);
        if (qBar) qBar.style.width = qp.toFixed(1) + "%";
      }

      /* 离线台词彩蛋：按实时状态增删，避免在线卡片残留 */
      var eggEl = $(".nc-egg", card);
      if (!online && !eggEl && P.quotes) {
        var anchorEl = $(".probe", card);
        var eggHTML = '<div class="nc-egg">' + esc(EGGS[hashIdx(uuid, EGGS.length)]) + "</div>";
        if (anchorEl) anchorEl.insertAdjacentHTML("afterend", eggHTML);
        else card.insertAdjacentHTML("beforeend", eggHTML);
      } else if (online && eggEl) {
        eggEl.remove();
      }
      card.classList.toggle("pinned", (P.pinned || []).indexOf(uuid) >= 0);

      var spark = $(".spark-wrap", card);
      if (spark) {
        var lineP = spark.querySelector("path.line");
        var areaP = spark.querySelector("path.area");
        if (lineP && areaP) {
          var vals = S.cpuHist[uuid] || [];
          if (vals.length < 2) vals = [0, 0];
          var sw = 100, sh = 22, sn = vals.length, sd = "";
          for (var si = 0; si < sn; si++) {
            var sx = (si / (sn - 1)) * sw;
            var sy = sh - (clamp(vals[si], 0, 100) / 100) * (sh - 2) - 1;
            sd += (si ? "L" : "M") + sx.toFixed(1) + " " + sy.toFixed(1);
          }
          lineP.setAttribute("d", sd);
          areaP.setAttribute("d", sd + "L" + sw + " " + sh + "L0 " + sh + "Z");
        } else {
          spark.innerHTML = sparkSVG(uuid);
        }
      }

      var foot = $(".nc-foot", card);
      if (foot) {
        var spans = $$("span", foot);
        if (spans[0] && l.load) spans[0].innerHTML = '<i class="k">L</i> ' + num(l.load.load1).toFixed(2);
        if (spans[1] && l.uptime) spans[1].innerHTML = '<i class="k">UP</i> ' + fmtUptime(l.uptime);
      }
    });
  }

  /* ======================================================================
     12. 详情页
     ====================================================================== */
  function openDetail(uuid) {
    var node = S.nodes.filter(function (n) { return n.uuid === uuid; })[0];
    if (!node) {
      toast("节点不存在 · " + uuid);
      location.hash = "#/";
      return;
    }
    S.detail = node;
    $("#view-home").hidden = true;
    var view = $("#view-node");
    view.hidden = false;
    var online = !!S.online[uuid];
    var isPinned = (P.pinned || []).indexOf(uuid) >= 0;

    view.innerHTML =
      '<div class="np-head">' +
        '<a class="np-back" href="#/">← 返回</a>' +
        '<div class="np-title">' +
          "<h1><i class=\"nc-live " + (online ? "on" : "off") + "\"></i>" + esc(node.name || "node") + "</h1>" +
          '<div class="np-meta">' +
            (node.group ? '<i class="badge accent">' + esc(node.group) + "</i>" : "") +
            (node.region ? '<i class="badge">' + esc(node.region) + "</i>" : "") +
            (node.os ? '<i class="badge">' + esc(node.os) + "</i>" : "") +
            (node.virtualization ? '<i class="badge">' + esc(node.virtualization) + "</i>" : "") +
            '<i class="badge">' + esc(node.uuid.slice(0, 8)) + "</i>" +
          "</div>" +
        "</div>" +
        '<div class="np-acts">' +
          '<button class="ghost-btn" id="np-ssh" type="button">复制 SSH</button>' +
          '<button class="ghost-btn' + (isPinned ? " on" : "") + '" id="np-pin" type="button">' + (isPinned ? "★ 已收藏" : "☆ 收藏") + "</button>" +
        "</div>" +
      "</div>" +
      '<section class="np-summary" id="np-summary"></section>' +
      '<section class="panel">' +
        "<h2>三网脉冲探针</h2>" +
        '<div class="probe probe-full" id="np-probe"></div>' +
      "</section>" +
      '<section class="panel">' +
        "<h2>硬件与遥测</h2>" +
        '<dl class="kv" id="np-kv"></dl>' +
      "</section>" +
      '<section class="panel">' +
        '<h2>历史曲线<span class="panel-tools" id="np-hours">' +
          [1, 4, 12, 24].map(function (h) {
            return '<button type="button" data-h="' + h + '" class="' + (h === num(P.hours) ? "on" : "") + '">' + h + "h</button>";
          }).join("") +
        "</span></h2>" +
        '<div class="chart-row">' +
          '<div><div class="chart-wrap"><canvas id="cv-cpu"></canvas></div>' +
            '<div class="chart-legend"><span><i style="background:var(--accent)"></i>CPU %</span><span><i style="background:var(--accent-2)"></i>RAM %</span></div></div>' +
          '<div><div class="chart-wrap"><canvas id="cv-net"></canvas></div>' +
            '<div class="chart-legend"><span><i style="background:var(--accent)"></i>上行</span><span><i style="background:var(--accent-2)"></i>下行</span></div></div>' +
        "</div>" +
        '<div class="chart-wrap" style="height:186px;margin-top:16px"><canvas id="cv-ping"></canvas></div>' +
        '<div class="chart-legend" id="cv-ping-legend"></div>' +
      "</section>";

    renderDetailLive();
    loadDetailProbes(uuid);
    loadDetailCharts(uuid, num(P.hours) || 4);

    $("#np-ssh").addEventListener("click", function () { copySSH(node); });
    $("#np-pin").addEventListener("click", function () { togglePin(uuid); openDetail(uuid); });
    $$("#np-hours button").forEach(function (b) {
      b.addEventListener("click", function () {
        $$("#np-hours button").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        P.hours = num(b.dataset.h);
        savePrefs();
        loadDetailCharts(uuid, P.hours);
      });
    });
  }

  function renderDetailLive() {
    if (!S.detail) return;
    var node = S.detail, l = S.live[node.uuid] || {};
    var sum = $("#np-summary");
    if (sum) {
      var cpu = l.cpu ? num(l.cpu.usage) : 0;
      var ramU = l.ram ? num(l.ram.used) : 0, ramT = l.ram ? num(l.ram.total) : num(node.mem_total);
      var ramP = pct(ramU, ramT);
      var diskU = l.disk ? num(l.disk.used) : 0, diskT = l.disk ? num(l.disk.total) : num(node.disk_total);
      var diskP = pct(diskU, diskT);
      var net = l.network || {};
      sum.innerHTML =
        '<div class="np-stat"><span>CPU 负载</span><b>' + cpu.toFixed(1) + '%</b>' +
          '<small>' + (l.load ? 'Load ' + num(l.load.load1).toFixed(2) + ' · ' : '') + (node.cpu_cores ? node.cpu_cores + ' 核' : '—') + '</small>' +
          '<div class="np-bar"><i class="' + tone(cpu) + '" style="width:' + clamp(cpu, 0, 100).toFixed(1) + '%"></i></div></div>' +
        '<div class="np-stat"><span>内存占用</span><b>' + ramP.toFixed(1) + '%</b>' +
          '<small>' + fmtBytes(ramU, 1) + ' / ' + fmtBytes(ramT, 1) + '</small>' +
          '<div class="np-bar"><i class="' + tone(ramP) + '" style="width:' + ramP.toFixed(1) + '%"></i></div></div>' +
        '<div class="np-stat"><span>硬盘空间</span><b>' + diskP.toFixed(1) + '%</b>' +
          '<small>' + fmtBytes(diskU, 1) + ' / ' + fmtBytes(diskT, 1) + '</small>' +
          '<div class="np-bar"><i class="' + tone(diskP) + '" style="width:' + diskP.toFixed(1) + '%"></i></div></div>' +
        '<div class="np-stat"><span>实时吞吐</span><b>' + fmtSpeed(num(net.up) + num(net.down)) + '</b>' +
          '<small>↑ ' + fmtSpeed(net.up) + ' · ↓ ' + fmtSpeed(net.down) + '</small>' +
          '<div class="np-bar"><i style="width:' + (num(net.up) + num(net.down) > 0 ? 100 : 0) + '%"></i></div></div>';
    }
    var kv = $("#np-kv");
    if (!kv) return;
    var rows = [];
    function add(k, v) {
      if (v === undefined || v === null || v === "") return;
      rows.push("<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>");
    }
    add("系统", node.os);
    add("内核", node.kernel_version);
    add("架构", node.arch);
    add("虚拟化", node.virtualization);
    add("CPU", node.cpu_name);
    add("核心", node.cpu_cores);
    add("内存", fmtBytes(node.mem_total, 1));
    add("硬盘", fmtBytes(node.disk_total, 1));
    if (l.cpu) add("当前 CPU", num(l.cpu.usage).toFixed(1) + " %");
    if (l.ram) add("当前内存", fmtBytes(l.ram.used, 1) + " / " + fmtBytes(l.ram.total, 1));
    if (l.load) add("负载", num(l.load.load1).toFixed(2) + " / " + num(l.load.load5).toFixed(2) + " / " + num(l.load.load15).toFixed(2));
    if (l.uptime) add("运行时长", fmtUptime(l.uptime));
    if (l.process) add("进程数", l.process);
    if (l.connections) add("连接数", "TCP " + num(l.connections.tcp) + " / UDP " + num(l.connections.udp));
    if (l.temp) add("温度", num(l.temp).toFixed(1) + " °C");
    if (l.network) add("上行", fmtSpeed(l.network.up) + " · " + fmtBytes(l.network.totalUp));
    if (l.network) add("下行", fmtSpeed(l.network.down) + " · " + fmtBytes(l.network.totalDown));
    add("IPv4", node.ipv4);
    add("IPv6", node.ipv6);
    add("价格", num(node.price) > 0 ? (node.currency || "USD") + " " + num(node.price).toFixed(2) + " / " + num(node.billing_cycle) + "天" : "");
    add("到期", node.expired_at ? new Date(node.expired_at).toLocaleDateString() : "");
    add("备注", node.public_remark);
    add("更新时间", l.updated_at ? new Date(l.updated_at).toLocaleString() : "");
    kv.innerHTML = rows.join("") || "<div><dt>暂无数据</dt><dd>—</dd></div>";

    var live = $(".np-title .nc-live");
    if (live) {
      var on = !!S.online[node.uuid];
      live.classList.toggle("on", on);
      live.classList.toggle("off", !on);
    }
  }

  function loadDetailProbes(uuid) {
    var el = $("#np-probe");
    if (!el) return;
    function paint(rows) {
      window.RiNGProbe.render(el, rows, { interval: 60 });
    }
    if (S.mock) {
      paint(window.RiNGProbe.demoRows(hashIdx(uuid, 30), false, Math.floor(Date.now() / 8000)));
      return;
    }
    var cached = S.pings[uuid];
    if (cached && cached.rows) paint(cached.rows);
    getJSON("api/records/ping?uuid=" + encodeURIComponent(uuid) + "&hours=1", 12000)
      .then(function (d) {
        var recs = (d && d.records) || [];
        var tasks = (d && d.tasks && d.tasks.length) ? d.tasks : S.tasks;
        var rows = window.RiNGProbe.fromRecords(tasks, recs, uuid, false, { realtime: true });
        S.pings[uuid] = { ts: Date.now(), rows: rows };
        paint(rows);
      })
      .catch(function () { if (!cached) paint([]); });
  }

  var chartsPromise = null;
  function ensureCharts() {
    if (window.RiNGChart) return Promise.resolve(window.RiNGChart);
    if (chartsPromise) return chartsPromise;
    chartsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "assets/js/charts.js?v=2.2.0";
      s.onload = function () { resolve(window.RiNGChart); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return chartsPromise;
  }

  function loadDetailCharts(uuid, hours) {
    ensureCharts().then(function () {
      _loadDetailCharts(uuid, hours);
    }).catch(function () {});
  }

  function _loadDetailCharts(uuid, hours) {
    function paint(records) {
      var pts = records.map(function (r) {
        return {
          t: new Date(r.time).getTime(),
          cpu: num(r.cpu),
          ram: pct(num(r.ram), num(r.ram_total) || num((S.detail || {}).mem_total)),
          up: num(r.net_out),
          down: num(r.net_in)
        };
      }).filter(function (p) { return isFinite(p.t); });

      window.RiNGChart.draw($("#cv-cpu"), {
        yMax: 100, yMin: 0,
        points: pts,
        series: [
          { key: "cpu", label: "CPU", unit: "%", color: cssVar("--accent", "#56ccf2") },
          { key: "ram", label: "RAM", unit: "%", color: cssVar("--accent-2", "#9b5de5"), fmt: function (v) { return v.toFixed(1) + "%"; } }
        ]
      });
      window.RiNGChart.draw($("#cv-net"), {
        yMax: null, yMin: 0,
        points: pts,
        series: [
          { key: "up", label: "上行", color: cssVar("--accent", "#56ccf2"), fmt: function (v) { return fmtSpeed(v); } },
          { key: "down", label: "下行", color: cssVar("--accent-2", "#9b5de5"), fmt: function (v) { return fmtSpeed(v); } }
        ]
      });
    }

    if (S.mock) {
      paint(mockRecords(hours));
      paintPingChart(uuid);
      return;
    }

    getJSON("api/records/load?uuid=" + encodeURIComponent(uuid) + "&load_type=all&hours=" + hours, 20000)
      .then(function (d) { paint((d && d.records) || []); })
      .catch(function () { paint([]); });
    paintPingChart(uuid);
  }

  function paintPingChart(uuid) {
    function render(recs, tasks) {
      var byTask = {};
      recs.forEach(function (r) {
        (byTask[r.task_id] = byTask[r.task_id] || []).push({
          t: new Date(r.time).getTime(),
          v: num(r.value) >= 0 ? num(r.value) : null
        });
      });
      var keys = Object.keys(byTask).slice(0, 3);
      var colors = [cssVar("--accent", "#56ccf2"), cssVar("--accent-2", "#9b5de5"), "#e6c268"];
      var names = keys.map(function (k) {
        var t = (tasks || []).filter(function (x) { return String(x.id) === String(k); })[0];
        return t ? t.name : "Ping " + k;
      });
      var series = keys.map(function (k, i) {
        return { key: "v" + k, label: names[i], color: colors[i % 3], unit: "ms", fmt: function (v) { return Math.round(v) + " ms"; } };
      });
      /* 合并成统一时间轴 */
      var map = {};
      keys.forEach(function (k, i) {
        (byTask[k] || []).forEach(function (p) {
          if (p.v == null) return;
          var key = p.t;
          map[key] = map[key] || { t: key };
          map[key]["v" + k] = p.v;
        });
      });
      var pts = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.t - b.t; });

      window.RiNGChart.draw($("#cv-ping"), { points: pts, series: series });
      var lg = $("#cv-ping-legend");
      if (lg) lg.innerHTML = series.map(function (s) {
        return '<span><i style="background:' + s.color + '"></i>' + esc(s.label) + "</span>";
      }).join("");
    }

    if (S.mock) {
      var recs = [], now = Date.now();
      for (var k = 0; k < 60; k++) {
        recs.push({ task_id: 1, time: new Date(now - (60 - k) * 120000).toISOString(), value: 26 + (k % 9) * 4 });
        recs.push({ task_id: 2, time: new Date(now - (60 - k) * 120000).toISOString(), value: 38 + (k % 6) * 6 });
      }
      render(recs, [{ id: 1, name: "广东电信" }, { id: 2, name: "广东联通" }]);
      return;
    }

    getJSON("api/records/ping?uuid=" + encodeURIComponent(uuid) + "&hours=4", 12000)
      .then(function (d) { render((d && d.records) || [], (d && d.tasks) || S.tasks); })
      .catch(function () { render([], []); });
  }

  function cssVar(name, fb) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fb;
  }

  /* ======================================================================
     13. 交互：置顶 / SSH / 探针 / 背景 / 设置
     ====================================================================== */
  function togglePin(uuid) {
    var i = (P.pinned || []).indexOf(uuid);
    if (i >= 0) P.pinned.splice(i, 1);
    else P.pinned.unshift(uuid);
    savePrefs();
    Sfx.pluck(783.99);
    renderCards();
    toast(i >= 0 ? "已取消置顶" : "已置顶");
  }

  function copySSH(node) {
    var ip = node.ipv4 || node.ipv6 || "";
    if (!ip) { toast("该节点没有公开 IP"); return; }
    var cmd = "ssh root@" + ip;
    var done = function () { toast("已复制：" + cmd); Sfx.pluck(659.25); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(cmd).then(done).catch(function () { fallbackCopy(cmd, done); });
    } else fallbackCopy(cmd, done);
  }
  function fallbackCopy(text, cb) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      cb();
    } catch (e) { toast("复制失败"); }
  }

  function toast(msg) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add("show"); });
    clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.classList.remove("show");
      setTimeout(function () { el.hidden = true; }, 300);
    }, 2000);
  }

  /* ---- 外观应用 ---- */
  function applyAppearance() {
    var mode = P.appearance || "dark";
    var html = document.documentElement;
    var dark = mode === "dark" || (mode !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    html.dataset.mode = dark ? "dark" : "light";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#060913" : "#edf2fa");
    syncDrawer();
    /* 主题色变化后重绘图表，保证曲线颜色跟上 */
    if (S.detail) repaintCharts();
  }

  function repaintCharts() {
    if (!S.detail || !window.RiNGChart) return;
    $$("canvas").forEach(function (cv) { window.RiNGChart.refresh(cv); });
  }

  function applyLook() {
    var html = document.documentElement;
    html.dataset.char = P.char || "night";
    html.dataset.density = P.density || "comfy";
    html.dataset.glass = P.glass ? "on" : "off";
    html.style.setProperty("--radius", clamp(num(P.radius), 0, 32) + "px");
    html.style.setProperty("--card-alpha", clamp(num(P.cardAlpha), .2, 1).toFixed(2));
    html.style.setProperty("--scrim", (clamp(num(P.scrim), 0, 100) / 100).toFixed(2));

    var fx = clamp(num(P.fxStrength), 0, 140);
    html.style.setProperty("--fx-strength", (fx / 100).toFixed(2));

    var blur = clamp(num(P.bgBlur), 0, 16);
    var photo = document.getElementById("bg-photo");
    var filt = blur > 0 ? "blur(" + blur + "px) saturate(1.05)" : "";
    if (photo) photo.style.filter = filt;
    if (filt) html.style.setProperty("--bg-filter", filt);
    else html.style.removeProperty("--bg-filter");

    if (P.bgCustom) {
      html.style.setProperty("--bg-custom", 'url("' + String(P.bgCustom).replace(/"/g, '\\"') + '")');
      html.dataset.bgcustom = "on";
    } else {
      html.dataset.bgcustom = "off";
    }

    if (window.RiNGFX) {
      window.RiNGFX.set({ strength: fx, rain: num(P.rain), parallax: !!P.parallax });
    }
  }

  /* ---- 抽屉 ---- */
  function openDrawer() {
    $("#drawer").hidden = false;
    $("#drawer-mask").hidden = false;
    syncDrawer();
  }
  function closeDrawer() {
    $("#drawer").hidden = true;
    $("#drawer-mask").hidden = true;
  }
  function syncDrawer() {
    $$("#seg-mode button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === (P.appearance || "dark")); });
    $$("#seg-density button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === (P.density || "comfy")); });
    $$("#swatches .swatch").forEach(function (s) { s.classList.toggle("on", s.dataset.v === P.char); });
    setRange("#rg-radius", P.radius);
    setRange("#rg-alpha", P.cardAlpha);
    setRange("#rg-scrim", P.scrim);
    setRange("#rg-blur", P.bgBlur);
    if ($("#ck-glass")) $("#ck-glass").checked = !!P.glass;
    if ($("#ck-sound")) $("#ck-sound").checked = !!P.sound;
    if ($("#ck-quotes")) $("#ck-quotes").checked = !!P.quotes;
    var src = $("#val-source");
    if (src) src.textContent = S.mock ? "Demo 模拟（未连接后端）" : "Komari API · " + S.apiBase;
  }
  function setRange(sel, v) {
    var el = $(sel);
    if (el) el.value = v;
  }

  function buildSwatches() {
    var box = $("#swatches");
    if (!box) return;
    box.innerHTML = CHARS.map(function (c) {
      return '<button class="swatch" data-v="' + c.key + '" title="' + esc(c.name) +
        '" type="button" style="background:linear-gradient(135deg,' + c.c1 + "," + c.c2 + ')"></button>';
    }).join("");
  }

  /* ---- 壁纸纯享 ---- */
  var wallpaperExit = null;
  function toggleWallpaper(force) {
    var on = force == null ? document.documentElement.dataset.wallpaper !== "on" : !!force;
    document.documentElement.dataset.wallpaper = on ? "on" : "off";
    if (on) {
      if (!wallpaperExit) {
        wallpaperExit = document.createElement("button");
        wallpaperExit.className = "wallpaper-exit";
        wallpaperExit.textContent = "退出壁纸模式 · Esc";
        wallpaperExit.addEventListener("click", function () { toggleWallpaper(false); });
        document.body.appendChild(wallpaperExit);
      }
      wallpaperExit.hidden = false;
      toast("壁纸纯享 · 按 Z 或 Esc 退出");
    } else if (wallpaperExit) {
      wallpaperExit.hidden = true;
    }
  }

  /* ---- 自定义背景 ---- */
  function setBgFromFile(file) {
    if (!file || !/^image\//.test(file.type)) { toast("请选择图片文件"); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var maxW = 2560;
        var scale = Math.min(1, maxW / img.width);
        var cv = document.createElement("canvas");
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        try {
          P.bgCustom = cv.toDataURL("image/jpeg", 0.92);
          savePrefs();
          applyLook();
          toast("背景已更换（本地保存）");
        } catch (e) { toast("图片处理失败"); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function setBgFromURL() {
    var url = window.prompt("输入背景图 URL（留空恢复默认）", P.bgCustom && P.bgCustom.indexOf("data:") !== 0 ? P.bgCustom : "");
    if (url == null) return;
    P.bgCustom = url.trim();
    savePrefs();
    applyLook();
    toast(P.bgCustom ? "背景已更换" : "已恢复默认背景");
  }

  /* ======================================================================
     14. 路由
     ====================================================================== */
  function route() {
    var h = (location.hash || "#/").replace(/^#/, "") || "/";
    S.route = h;
    var m = /^\/node\/([^/?#]+)/.exec(h);
    if (m) {
      openDetail(decodeURIComponent(m[1]));
      window.scrollTo(0, 0);
    } else {
      S.detail = null;
      var vn = $("#view-node");
      if (vn) { vn.hidden = true; vn.innerHTML = ""; }
      $("#view-home").hidden = false;
      renderCards();
    }
  }

  /* ======================================================================
     15. 事件绑定
     ====================================================================== */
  function bindUI() {
    /* 卡片委托 */
    $("#grid").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-act]") : null;
      var card = e.target.closest ? e.target.closest(".node-card") : null;
      if (!card) return;
      var uuid = card.dataset.uuid;
      if (!btn) { Sfx.random(); return; }
      var act = btn.dataset.act;
      if (act === "pin") { e.preventDefault(); togglePin(uuid); }
      else if (act === "ssh") {
        e.preventDefault();
        var node = S.nodes.filter(function (n) { return n.uuid === uuid; })[0];
        if (node) copySSH(node);
      } else if (act === "probe") {
        e.preventDefault();
        var open = probeOpen(uuid);
        P.probesOpen[uuid] = !open;
        savePrefs();
        btn.classList.toggle("on", !open);
        var probeEl = $('[data-probe-for="' + uuid + '"]', card);
        if (probeEl) probeEl.classList.toggle("collapsed", open);
        Sfx.pluck(open ? 523.25 : 880);
      }
    });

    $("#chips").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".chip") : null;
      if (!b) return;
      S.group = b.dataset.g || "";
      renderChips();
      renderCards();
    });

    var q = $("#q");
    q.addEventListener("input", debounce(function () {
      S.query = q.value;
      renderCards();
    }, 150));

    $("#sort").addEventListener("change", function () {
      P.sort = this.value;
      savePrefs();
      renderCards();
    });

    $("#btn-online-only").addEventListener("click", function () {
      P.onlineOnly = !P.onlineOnly;
      savePrefs();
      this.classList.toggle("on", P.onlineOnly);
      renderCards();
    });

    $("#btn-all-probes").addEventListener("click", function () {
      P.probesAllOpen = !P.probesAllOpen;
      P.probesOpen = {};
      savePrefs();
      this.classList.toggle("on", P.probesAllOpen);
      var bp = $("#btn-probes");
      if (bp) bp.textContent = P.probesAllOpen ? "收起探针" : "展开探针";
      renderCards();
      toast(P.probesAllOpen ? "已展开全部探针" : "已收起全部探针");
    });

    $("#btn-probes").addEventListener("click", function () { $("#btn-all-probes").click(); });

    $("#btn-appearance").addEventListener("click", function () {
      P.appearance = (P.appearance === "dark") ? "light" : "dark";
      savePrefs();
      applyAppearance();
      toast(P.appearance === "dark" ? "深色 · Obsidian Night" : "浅色 · Cool Mist");
    });

    $("#btn-wallpaper").addEventListener("click", function () { toggleWallpaper(); });
    var bw2 = $("#btn-wall-2");
    if (bw2) bw2.addEventListener("click", function () { toggleWallpaper(); });
    $("#btn-pen").addEventListener("click", function () { toggleWallpaper(true); });

    $("#btn-refresh").addEventListener("click", function () {
      var b = this;
      b.style.opacity = ".5";
      boot().then(function () {
        b.style.opacity = "";
        toast("遥测已刷新");
      });
    });

    $("#btn-tune").addEventListener("click", openDrawer);
    $("#drawer-close").addEventListener("click", closeDrawer);
    $("#drawer-mask").addEventListener("click", closeDrawer);

    /* 抽屉控件 */
    $$("#seg-mode button").forEach(function (b) {
      b.addEventListener("click", function () {
        P.appearance = b.dataset.v;
        savePrefs();
        applyAppearance();
      });
    });
    $$("#seg-density button").forEach(function (b) {
      b.addEventListener("click", function () {
        P.density = b.dataset.v;
        savePrefs();
        applyLook();
        if (S.detail) repaintCharts();
      });
    });
    $("#swatches").addEventListener("click", function (e) {
      var s = e.target.closest ? e.target.closest(".swatch") : null;
      if (!s) return;
      P.char = s.dataset.v;
      savePrefs();
      applyLook();
      syncDrawer();
      Sfx.random();
      var c = CHARS.filter(function (x) { return x.key === P.char; })[0];
      toast("配色 · " + (c ? c.name : P.char));
    });

    var bindRange = function (sel, key, fn) {
      var el = $(sel);
      if (!el) return;
      el.addEventListener("input", function () {
        P[key] = Number(this.value);
        savePrefs();
        (fn || applyLook)();
      });
    };
    bindRange("#rg-radius", "radius");
    bindRange("#rg-alpha", "cardAlpha");
    bindRange("#rg-scrim", "scrim");
    bindRange("#rg-blur", "bgBlur");

    if ($("#ck-glass")) $("#ck-glass").addEventListener("change", function () { P.glass = this.checked; savePrefs(); applyLook(); });
    if ($("#ck-sound")) $("#ck-sound").addEventListener("change", function () {
      P.sound = this.checked; savePrefs();
      if (this.checked) Sfx.pluck(659.25);
    });
    if ($("#ck-quotes")) $("#ck-quotes").addEventListener("change", function () { P.quotes = this.checked; savePrefs(); renderCards(); });

    $("#btn-bg-file").addEventListener("click", function () { $("#file-bg").click(); });
    $("#file-bg").addEventListener("change", function () {
      if (this.files && this.files[0]) setBgFromFile(this.files[0]);
    });
    $("#btn-bg-url").addEventListener("click", setBgFromURL);
    $("#btn-bg-reset").addEventListener("click", function () {
      P.bgCustom = "";
      savePrefs();
      applyLook();
      toast("已恢复默认背景");
    });

    /* 拖拽背景 */
    window.addEventListener("dragover", function (e) { e.preventDefault(); });
    window.addEventListener("drop", function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) { setBgFromFile(f); openDrawer(); }
    });

    /* 快捷键 */
    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select" || (e.target && e.target.isContentEditable);
      if (e.key === "Escape") {
        if (document.documentElement.dataset.wallpaper === "on") { toggleWallpaper(false); return; }
        closeDrawer();
        window.RiNGProbe && window.RiNGProbe.hideTip();
        return;
      }
      if (typing) return;
      if (e.key === "/") { e.preventDefault(); q.focus(); }
      else if (e.key === "z" || e.key === "Z") { toggleWallpaper(); }
      else if (e.key === "t" || e.key === "T") { $("#btn-appearance").click(); }
      else if (e.key === "r" || e.key === "R") { $("#btn-refresh").click(); }
    });

    window.addEventListener("hashchange", route);
    window.addEventListener("resize", debounce(function () {
      if (S.detail) repaintCharts();
    }, 260));

    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
      if (P.appearance === "system") applyAppearance();
    });
  }

  /* ======================================================================
     16. 启动
     ====================================================================== */
  function applyText() {
    var fq = $("#foot-quote");
    if (fq) fq.textContent = FOOT_QUOTES[hashIdx(new Date().toDateString(), FOOT_QUOTES.length)];
    var hq = $("#hero-quote");
    if (hq && P.heroQuote) hq.textContent = P.heroQuote;
    var bv = $("#btn-online-only");
    if (bv) bv.classList.toggle("on", !!P.onlineOnly);
    var ba = $("#btn-all-probes");
    if (ba) ba.classList.toggle("on", P.probesAllOpen !== false);
    var bp = $("#btn-probes");
    if (bp) bp.textContent = P.probesAllOpen !== false ? "收起探针" : "展开探针";
    $("#sort").value = P.sort || "default";
  }

  function boot() {
    return Promise.resolve()
      .then(function () {
        if (location.protocol === "file:") return null;
        /* 并行拉取 public / nodes / tasks，节省一整轮 RTT */
        S.apiBase = guessBase();
        return Promise.all([
          getJSON("api/public", 8000).catch(function () { return null; }),
          loadNodes().catch(function () { return []; }),
          loadTasks().catch(function () { return []; })
        ]).then(function (arr) {
          if (arr[0] != null) return arr[0];
          /* 若子路径失败则回退到根路径探测 */
          return probeApi().then(function (pub) {
            if (pub == null) return null;
            return Promise.all([
              loadNodes().catch(function () { return []; }),
              loadTasks().catch(function () { return []; })
            ]).then(function () { return pub; });
          });
        });
      })
      .then(function (pub) {
        if (pub == null) return null;
        S.settings = pub.theme_settings || {};
        applyThemeSettings(S.settings);
        S.siteName = pub.sitename || pub.site_name || "RiNG Monitor";
        return true;
      })
      .then(function (ok) {
        if (!ok || !S.nodes.length) {
          /* 没有后端或没有节点 → Demo */
          startMock();
        } else {
          connectWS();
          schedulePoll();
          setTimeout(function () {
            if (!S.wsOk) pollRecent();
          }, 1200);
        }
        var src = $("#val-source");
        if (src) src.textContent = S.mock ? "Demo 模拟（未连接后端）" : "Komari API · " + S.apiBase;
      })
      .catch(function (e) {
        console.warn("[RiNG]", e);
        startMock();
      })
      .then(function () {
        applyAppearance();
        applyLook();
        applyText();
        if (window.RiNGFX) window.RiNGFX.init().set({ strength: num(P.fxStrength), rain: num(P.rain), parallax: !!P.parallax });
        renderStatusPill();
        renderKpi();
        renderChips();
        route();
        startProbeLoop();
        if (urlParams && (urlParams.get("wallpaper") === "1" || urlParams.get("wallpaper") === "on")) {
          toggleWallpaper(true);
        }
      });
  }

  var urlParams = null;
  function readURLParams() {
    try {
      urlParams = new URLSearchParams(location.search);
      var ap = urlParams.get("appearance");
      if (ap === "dark" || ap === "light" || ap === "system") P.appearance = ap;
      var ch = urlParams.get("char");
      if (ch && CHARS.some(function (c) { return c.key === ch; })) P.char = ch;
      var de = urlParams.get("density");
      if (de === "comfy" || de === "compact") P.density = de;
    } catch (e) {}
  }

  function init() {
    loadPrefs();
    readURLParams();
    buildSwatches();
    bindUI();
    applyAppearance();
    applyLook();
    applyText();
    boot();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
