// 匿名统计开着时（2026-11-30）：这一页在前台的秒数——窗口在最前面、没最小化才算（document.hasFocus、visibilityState），
// 每分钟报一次、离开这一页时报一次，托盘进程按天累加，跟日活一起发（telemetry.add_activity）。只报页面名和秒数。
// "打开次数"：从别的页面换过来才算一次（同一页里的操作也会重新打开这一页，那些不算）。
// 看直播页另外报各平台播了几秒（window.evoLiveSeconds）、跳到浏览器的次数（evoActivity.jump）；
// 赞助位报每一条的 [侧边栏展示, 侧边栏点击, 总览页展示, 总览页点击, 关掉] 次数（evoActivity.promo，2026-12-03）
(function () {
  var s = document.currentScript;
  if (!s) return;
  var page = s.dataset.page || "", url = s.dataset.url || "", token = s.dataset.token || "";
  if (!page || !url) return;
  var opened = true;
  try {
    opened = sessionStorage.getItem("evo-act-page") !== page;
    sessionStorage.setItem("evo-act-page", page);
  } catch (e) {}
  var spent = 0, since = null, jumps = {}, promos = {};
  function active() { return document.visibilityState === "visible" && document.hasFocus(); }
  function tick() {
    var now = Date.now();
    if (since !== null) spent += now - since;
    since = active() ? now : null;
  }
  function flush(leaving) {
    tick();
    var seconds = Math.floor(spent / 1000), live = window.evoLiveSeconds ? window.evoLiveSeconds() : null;
    var hasJump = Object.keys(jumps).length > 0, hasPromo = Object.keys(promos).length > 0;
    if (!seconds && !opened && !live && !hasJump && !hasPromo) return;
    spent -= seconds * 1000;
    var form = new FormData();
    form.append("token", token);
    form.append("page", page);
    form.append("seconds", String(seconds));
    form.append("open", opened ? "1" : "0");
    if (live) form.append("live", JSON.stringify(live));
    if (hasJump) form.append("jump", JSON.stringify(jumps));
    if (hasPromo) form.append("promo", JSON.stringify(promos));
    opened = false;
    jumps = {};
    promos = {};
    if (leaving && navigator.sendBeacon) navigator.sendBeacon(url, form);
    else fetch(url, { method: "POST", body: form, keepalive: true }).catch(function () {});
  }
  window.addEventListener("focus", tick);
  window.addEventListener("blur", tick);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("pagehide", function () { flush(true); });
  setInterval(function () { flush(false); }, 60000);
  tick();
  window.evoActivity = {
    jump: function (platform) { jumps[platform] = (jumps[platform] || 0) + 1; },
    promo: function (id, at) {  // 编号是清单里写的（如 "constructor" 也合写法），不借用对象自带的属性
      if (!Object.prototype.hasOwnProperty.call(promos, id)) promos[id] = [0, 0, 0, 0, 0];
      promos[id][at] += 1;
    }
  };
})();
