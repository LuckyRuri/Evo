// 总览页脚本（从 overview.html 外置）：副屏/窗口化检测、猎杀线、今日统计轮询、地图轮换与时间表、数字滚动
(function () {
  var cfgEl = document.getElementById("evo-overview-cfg");
  var cfg = {};
  if (cfgEl) {
    try { cfg = JSON.parse(cfgEl.textContent || "{}") || {}; } catch (e) {}
  }

  // Apex 开在副屏上、开成窗口模式的提示条（data-game-screen、data-game-windowed）：页面看得见时每 10 秒问一次，
  // 切回来时马上问；问不到就先不动。字没变不重写（免得读屏软件再念一遍）
  (function () {
    const bar = document.querySelector('[data-game-screen]');
    const small = document.querySelector('[data-game-windowed]');
    if (!bar || !small) return;
    const hint = bar.querySelector('[data-game-screen-hint]');
    const smallHint = small.querySelector('[data-game-windowed-hint]');
    async function check() {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch(cfg.gameScreenUrl || '/game/screen', { cache: 'no-store' });
        if (!r.ok) return;
        const s = await r.json();
        if (hint.textContent !== s.hint) hint.textContent = s.hint;
        if (smallHint.textContent !== s.windowed_hint) smallHint.textContent = s.windowed_hint;
        bar.hidden = !s.off_primary;
        small.hidden = !s.windowed;
      } catch (e) { /* 面板正在重启等：下次再问 */ }
    }
    setInterval(check, 10000);
    document.addEventListener('visibilitychange', check);
  })();

  // 猎杀线（_predator.html）：页面打开时还没下载过、或者离上次超过 30 分钟（data-fetch）马上下载（POST /predator/refresh），
  // 用服务器重画的卡片换掉；页面一直开着时每分钟看一眼过没过 30 分钟（只在看得见时）。没下载到的 5 分钟后再试
  if (cfg.predatorAuto) {
    (function () {
      var busy = false, waitUntil = 0;
      function refresh() {
        busy = true;
        var body = new FormData();
        body.append("token", cfg.token || "");
        fetch(cfg.refreshPredatorUrl || "/predator/refresh", { method: "POST", body: body })
          .then(function (r) { return r.json(); })
          .then(function (r) {
            var card = document.getElementById("predator-card");
            if (card && r.html) card.outerHTML = r.html;
            waitUntil = Date.now() + (r.ok ? 60000 : 300000);
          })
          .catch(function () { waitUntil = Date.now() + 300000; })
          .finally(function () { busy = false; });
      }
      function tick() {
        var card = document.getElementById("predator-card");
        if (!card || card.dataset.ask || document.visibilityState !== "visible") return;
        var fetched = Number(card.dataset.fetched || 0);
        var due = card.dataset.fetch === "1" || (fetched && Date.now() / 1000 - fetched >= 1800);
        if (due && !busy && Date.now() >= waitUntil) refresh();
      }
      tick();
      setInterval(tick, 60000);
      document.addEventListener("visibilitychange", tick);
    })();
  }

  // 今日统计自动刷新
  (function () {
    const shown = cfg.today;
    if (!shown) return;
    let busy = false;

    // 玩家正在用页面上的东西时先不刷新，等关了、下一次检查再刷（整页刷新会把它们关掉，填了一半的日期也会丢）：
    // 弹窗、展开的"自选日期"（details）、打开的菜单和小面板（aria-expanded，如侧边栏的账号菜单、Evo 占用）、光标在输入框里。
    // 侧边栏的"收起侧边栏"按钮（#side-toggle）展开着时一直是 aria-expanded="true"，不是弹出来的东西，不算
    function canRefresh() {
      if (document.visibilityState !== "visible") return false;
      if (document.querySelector("dialog[open], details[open], [aria-expanded='true']:not(#side-toggle)")) return false;
      const focused = document.activeElement;
      return !(focused && focused.matches("input, select, textarea"));
    }

    async function checkToday() {
      if (busy || !canRefresh()) return;
      busy = true;
      try {
        const response = await fetch(cfg.todayUrl || "/overview/today", { cache: "no-store" });
        if (!response.ok) return;
        const latest = await response.json();
        // 今日统计变动时一起更新最近对局、段位和分享入口。
        if (canRefresh() && (latest.records !== shown.records || latest.games !== shown.games ||
            latest.rp.text !== shown.rp.text ||
            latest.review !== shown.review || latest.account !== shown.account)) {
          location.reload();
        }
      } catch (error) {
        // 面板还在重启等情况，等下次检查。
      } finally {
        busy = false;
      }
    }

    setInterval(checkToday, 10000);
    window.addEventListener("focus", checkToday);
    document.addEventListener("visibilitychange", checkToday);
  })();

  // 地图轮换（_maps.html）：倒计时每秒走。到点了先把下一张挪上来，再下载一次（POST /maps/refresh），用服务器重画的卡片换掉；
  // 页面打开时还没下载过、或者过了点的（data-fetch）马上下载。两次下载至少隔 30 秒，没下载到的一分钟后再试
  if (cfg.mapsAuto) {
    (function () {
      var busy = false, waitUntil = 0;
      function pad(n) { return (n < 10 ? "0" : "") + n; }
      function leftText(s) {  // 和 map_rotation.left_text 一样："13:05:42"、"08:31"
        s = Math.max(0, Math.floor(s));
        var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
        return h ? h + ":" + pad(m) + ":" + pad(s % 60) : pad(m) + ":" + pad(s % 60);
      }
      function atText(sec) {  // 换图的时刻，和 map_rotation.at_text 一样："20:00"、"明天 03:00"、"11-15 20:00"
        var when = new Date(sec * 1000), today = new Date();
        var days = Math.round((new Date(when.getFullYear(), when.getMonth(), when.getDate())
                               - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
        var hm = pad(when.getHours()) + ":" + pad(when.getMinutes());
        return days <= 0 ? hm : days === 1 ? "明天 " + hm : pad(when.getMonth() + 1) + "-" + pad(when.getDate()) + " " + hm;
      }
      function refresh() {
        busy = true;
        var body = new FormData();
        body.append("token", cfg.token || "");
        fetch(cfg.refreshMapsUrl || "/maps/refresh", { method: "POST", body: body })
          .then(function (r) { return r.json(); })
          .then(function (r) {
            var card = document.getElementById("maps-card");
            if (card && r.html) card.outerHTML = r.html;
            waitUntil = Date.now() + (r.ok ? 30000 : 60000);
          })
          .catch(function () { waitUntil = Date.now() + 60000; })
          .finally(function () { busy = false; tick(); });
      }
      function tick() {
        var card = document.getElementById("maps-card");
        if (!card) return;
        var now = Date.now() / 1000, due = card.dataset.fetch === "1";
        card.querySelectorAll(".maps-slot[data-end]").forEach(function (slot) {
          var end = Number(slot.dataset.end);
          if (end <= now && slot.dataset.nextEnd) {  // 到点了：下一张挪上来（再下一张要等下载）
            slot.querySelector("[data-title]").textContent = slot.dataset.next;
            var sub = slot.querySelector("[data-sub]");
            if (sub) sub.remove();
            slot.querySelector("[data-next-name]").textContent = "…";
            end = Number(slot.dataset.nextEnd);
            slot.dataset.end = end;
            delete slot.dataset.nextEnd;
            due = true;
          }
          if (end <= now) due = true;
          slot.querySelector("[data-left]").textContent = leftText(end - now);
          var at = slot.querySelector("[data-at]");  // 到点换了图、过了半夜（"明天"变成今天）都跟着变
          if (at) at.textContent = atText(end);
        });
        // 48 小时时间表开着时不重画卡片（弹窗在卡片里面，重画会把它关掉），关了下一秒再说
        if (due && !busy && Date.now() >= waitUntil && !document.querySelector("#maps-sched[open]")) refresh();
      }
      tick();
      setInterval(tick, 1000);

      // 「当前地图」卡片的"48 小时时间表"（_maps.html 的 #maps-sched）：卡片会被重画，所以都用事件委托。
      // 打开时、开着每 30 秒，按电脑的时间更新"现在"那条线和哪张正在打；今天那一页打开时滚到"现在"
      function schedUpdate(dialog) {
        var now = Date.now() / 1000, px = Number(dialog.dataset.hourPx) || 22;
        dialog.querySelectorAll(".sched-blk").forEach(function (b) {
          var start = Number(b.dataset.start), end = Number(b.dataset.end);
          b.classList.toggle("past", end <= now);
          b.classList.toggle("now", start <= now && now < end);
        });
        dialog.querySelectorAll(".sched-page").forEach(function (page) {
          var line = page.querySelector(".sched-now"), start = Number(page.dataset.start), end = Number(page.dataset.end);
          var on = start <= now && now < end;
          line.hidden = !on;
          if (!on) return;
          line.style.top = ((now - start) / 3600 * px).toFixed(1) + "px";
          var d = new Date();
          line.querySelector("time").textContent = pad(d.getHours()) + ":" + pad(d.getMinutes());
        });
      }
      function schedTab(tab, focus) {
        var dialog = tab.closest("dialog");
        dialog.querySelectorAll("[role=tab]").forEach(function (t) {
          var on = t === tab;
          t.setAttribute("aria-selected", on ? "true" : "false");
          t.tabIndex = on ? 0 : -1;
          document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
        });
        dialog.querySelector(".sched-scroll").scrollTop = 0;
        if (focus) tab.focus();
      }
      document.addEventListener("click", function (e) {
        var dialog = document.getElementById("maps-sched");
        if (!dialog) return;
        if (e.target.closest("[data-maps-sched-open]")) {
          schedTab(dialog.querySelector("[role=tab]"), false);
          schedUpdate(dialog);
          dialog.showModal();
          var line = dialog.querySelector(".sched-page:not([hidden]) .sched-now:not([hidden])");
          if (line) dialog.querySelector(".sched-scroll").scrollTop = Math.max(0, line.offsetTop - 60);
          dialog.querySelector("#h-maps-sched").focus();
          return;
        }
        if (e.target.closest("[data-maps-sched-close]") || e.target === dialog) { dialog.close(); return; }  // 点弹窗外面（背景）也关
        var tab = e.target.closest("#maps-sched [role=tab]");
        if (tab) schedTab(tab, false);
      });
      document.addEventListener("keydown", function (e) {  // 日子之间用左右键换（标签页的常规按法）
        var tab = e.target.closest && e.target.closest("#maps-sched [role=tab]");
        if (!tab) return;
        var tabs = Array.prototype.slice.call(tab.parentNode.querySelectorAll("[role=tab]")), i = tabs.indexOf(tab);
        var to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        schedTab(tabs[(to + tabs.length) % tabs.length], true);
      });
      setInterval(function () {
        var dialog = document.querySelector("#maps-sched[open]");
        if (dialog) schedUpdate(dialog);
      }, 30000);
    })();
  }

  // 打开总览页时，标了 data-count 的数字从 0 滚动到实际值。只是显示效果：格式（逗号、小数、+/−、%）
  // 和服务器给的一样，最后一帧换回原文。"—" 这种没有数字的不动
  (function () {
    if (reduceMotion.matches) return;
    var DURATION = 800;
    var items = [];
    document.querySelectorAll("[data-count]").forEach(function (el) {
      var text = el.textContent.trim();
      var m = text.match(/^(\D*)(\d[\d,]*(?:\.\d+)?)(\D*)$/);  // 前缀（+ −）、数字、后缀（%）
      if (!m) return;
      items.push({ el: el, text: text, before: m[1], after: m[3], value: parseFloat(m[2].replace(/,/g, "")),
                   decimals: (m[2].split(".")[1] || "").length, comma: m[2].indexOf(",") >= 0 });
    });
    function show(item, value) {
      var digits = item.comma
        ? value.toLocaleString("en-US", { minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals })
        : value.toFixed(item.decimals);
      item.el.textContent = item.before + digits + item.after;
    }
    var start = null, done = false;
    function finish() {
      done = true;
      items.forEach(function (item) { item.el.textContent = item.text; });
    }
    function frame(now) {
      if (done) return;
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / DURATION);
      if (t === 1) return finish();
      var eased = 1 - Math.pow(1 - t, 3);  // 先快后慢
      items.forEach(function (item) { show(item, item.value * eased); });
      requestAnimationFrame(frame);
    }
    if (items.length) {
      items.forEach(function (item) { show(item, 0); });
      requestAnimationFrame(frame);
      setTimeout(finish, DURATION + 400);  // 保险：窗口被最小化等情况下逐帧动画不跑，也一定显示原文
    }
  })();
})();
