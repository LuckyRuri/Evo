  // 两页共用：window.evoFollow。cfg = {ids: 关注的 id, notify: 开播通知（null 还没问过）, events、idle: 电竞页那一块用的,
  // url: 关注的接口（后面接 id）, notify_url, token, max}
  window.evoFollow = (function () {
    var cfg = JSON.parse(document.getElementById("follow-data").textContent);
    var dialog = document.getElementById("follow-dialog");
    var changed = [], failed = [], asked = false;
    function post(url, fields) {  // 改东西的请求都要带面板的口令
      return fetch(url, { method: "POST", body: new URLSearchParams(Object.assign({ token: cfg.token }, fields)) })
        .then(function (r) { return r.json(); });
    }
    function has(id) { return cfg.ids.indexOf(id) >= 0; }
    function take(r) {
      ["ids", "notify", "events", "idle"].forEach(function (key) { if (key in r) cfg[key] = r[key]; });
      paintAll();
      changed.forEach(function (fn) { fn(cfg); });
    }
    function fail(text) { failed.forEach(function (fn) { fn(text); }); }
    // 一个星星按钮现在该是什么样：实心 / 空心、读屏软件念什么；里面有 data-follow-text 的（看直播页那个带字的按钮）改字
    function paint(btn) {
      var on = has(btn.dataset.follow), name = btn.dataset.name || "";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", (on ? "取消关注 " : "关注 ") + name);
      btn.title = on ? "取消关注" : "关注（开播时可以通知你）";
      var text = btn.querySelector("[data-follow-text]");
      if (text) text.textContent = on ? "已关注" : "关注";
    }
    function paintAll() { document.querySelectorAll("[data-follow]").forEach(paint); }
    function star(id, name, cls) {  // 画一个新的星星按钮
      var btn = document.getElementById("follow-star").content.firstElementChild.cloneNode(true);
      btn.dataset.follow = id;
      btn.dataset.name = name;
      if (cls) btn.classList.add(cls);
      paint(btn);
      return btn;
    }
    function toggle(id) {
      var on = !has(id);
      return post(cfg.url + encodeURIComponent(id), { on: on ? "1" : "0" }).then(function (r) {
        take(r);
        if (r.full) fail("最多关注 " + cfg.max + " 位，先取消几位再关注。");
        else if (!r.ok) fail("没有关注上：名单里现在没有这位了，重新打开这一页试试。");
        else if (on && cfg.notify === null && !asked) { asked = true; dialog.showModal(); }
      }).catch(function () { fail("没有保存上，再点一次试试。"); });
    }
    function setNotify(on) {
      return post(cfg.notify_url, { on: on ? "1" : "0" }).then(take).catch(function () { fail("没有保存上，再点一次试试。"); });
    }
    // 星星按钮可能在链接、别的按钮旁边，也可能是后来才画出来的：统一在这里接
    document.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-follow]") : null;
      if (!btn || !btn.dataset.follow) return;
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      toggle(btn.dataset.follow).then(function () { btn.disabled = false; });
    });
    document.getElementById("follow-dialog-yes").addEventListener("click", function () { dialog.close(); setNotify(true); });
    document.getElementById("follow-dialog-no").addEventListener("click", function () { dialog.close(); setNotify(false); });
    paintAll();
    return { state: cfg, has: has, toggle: toggle, setNotify: setNotify, paint: paint, paintAll: paintAll, star: star,
             onChange: function (fn) { changed.push(fn); }, onFail: function (fn) { failed.push(fn); } };
  })();
