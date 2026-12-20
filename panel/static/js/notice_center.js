// 公告卡片脚本（从 _notice_center.html 外置）
(function () {
  var scriptEl = document.currentScript;
  var token = (scriptEl && scriptEl.dataset.token) || "";
  var seenUrl = (scriptEl && scriptEl.dataset.seenUrl) || "/notice-center/seen";
  var closedUrl = (scriptEl && scriptEl.dataset.closedUrl) || "/notice-center/closed";
  var dialog = document.getElementById("nc-dialog");
  if (!dialog || !dialog.showModal) return;
  var tabs = Array.prototype.slice.call(dialog.querySelectorAll('[role="tab"]'));
  var title = document.getElementById("nc-title"), body = document.getElementById("nc-body"), keep = document.getElementById("nc-keep");
  var wasClosed = dialog.dataset.closed === "1", told = {};
  function send(url, fields) {
    var form = new FormData();
    form.append("token", token);
    Object.keys(fields).forEach(function (k) { form.append(k, fields[k]); });
    fetch(url, { method: "POST", body: form, keepalive: true }).catch(function () {});
  }
  // 看了这一栏：告诉面板一次。公告 → 这几条不再标"新"；更新日志 → 这一版看过了（这一页里还照样标着，下次打开才没有）
  function seen(key) {
    if (told[key]) return;
    told[key] = true;
    if (key === "log") {
      if (dialog.querySelector(".nc-tag-new")) send(seenUrl, { what: "log" });
    } else {
      var list = dialog.querySelector("[data-new-ids]");
      if (list && list.dataset.newIds) send(seenUrl, { what: "notices", ids: list.dataset.newIds });
    }
  }
  // 更新日志：第一次打开这一栏时取来换上（取不到写一句，下次打开卡片再取）
  function loadLog(panel) {
    if (!panel.dataset.src || panel.dataset.loading) return;
    panel.dataset.loading = "1";
    fetch(panel.dataset.src)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (html) { panel.innerHTML = html; delete panel.dataset.src; })
      .catch(function () { panel.querySelector(".nc-empty-title").textContent = "没读到更新日志"; })
      .finally(function () { delete panel.dataset.loading; });
  }
  function select(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    if (tab.dataset.key === "log") loadLog(document.getElementById("nc-p-log"));
    title.textContent = tab.querySelector(".nc-tab-label").textContent;
    body.scrollTop = 0;
    if (focus) tab.focus();
    if (dialog.open) seen(tab.dataset.key);
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { select(t); });
    t.addEventListener("keydown", function (e) {
      var n = tabs.length;
      var j = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i - 1 + n) % n, ArrowLeft: (i - 1 + n) % n,
                Home: 0, End: n - 1 }[e.key];
      if (j !== undefined) { e.preventDefault(); select(tabs[j], true); }
    });
  });
  function open(key) {
    select(tabs.filter(function (t) { return t.dataset.key === key; })[0] || tabs[0]);
    if (!dialog.open) dialog.showModal();
    seen(key);
    dialog.querySelector('[aria-selected="true"]').focus();
  }
  dialog.addEventListener("close", function () {
    if (keep.checked !== wasClosed) {
      wasClosed = keep.checked;
      send(closedUrl, { keep: keep.checked ? "1" : "0" });
    }
  });
  dialog.querySelectorAll("[data-nc-close]").forEach(function (b) { b.addEventListener("click", function () { dialog.close(); }); });
  dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });  // 点卡片外面（背景）
  document.querySelectorAll("[data-notice-center-open]").forEach(function (b) {
    b.addEventListener("click", function () { open(dialog.dataset.tab); });
  });
  if (dialog.hasAttribute("data-auto-open") || location.hash === "#notice-center") open(dialog.dataset.tab);
})();
