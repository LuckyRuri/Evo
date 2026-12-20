// 侧边栏脚本（从 _side.html 外置）：账户菜单、导航滚动渐隐、选中项滑块、铃铛未读数轮询
(function () {
  var scriptEl = document.currentScript;
  var unreadUrl = (scriptEl && scriptEl.dataset.unreadUrl) || "/messages/unread";

  // 账户菜单：点账户块开 / 关；点外面、按 Esc 关（焦点回到账户块）；上下键在菜单里移动。
  // 展开时菜单在账户块下面，收起时在头像右边（菜单是 fixed 的，侧边栏滚动、窗口变大小时重新放）
  (function () {
    var chip = document.getElementById("acct-chip"), menu = document.getElementById("acct-menu");
    if (!chip || !menu) return;
    function items() { return Array.prototype.slice.call(menu.querySelectorAll('[role^="menuitem"]')); }
    function place() {
      var r = chip.getBoundingClientRect();
      if (document.documentElement.classList.contains("side-collapsed")) {
        menu.style.left = (r.right + 10) + "px";
        menu.style.top = r.top + "px";
      } else {
        menu.style.left = r.left + "px";
        menu.style.top = (r.bottom + 6) + "px";
      }
    }
    function open(on, focus) {
      menu.hidden = !on;
      chip.setAttribute("aria-expanded", on ? "true" : "false");
      if (!on) return;
      place();
      if (focus) {
        var list = items(), checked = menu.querySelector('[aria-checked="true"]');
        (checked || list[0]).focus();
      }
    }
    chip.addEventListener("click", function (e) { open(menu.hidden, e.detail === 0); });  // 键盘打开时焦点进菜单
    chip.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); open(true, true); }
    });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !menu.contains(e.target) && !chip.contains(e.target)) open(false);
    });
    menu.addEventListener("keydown", function (e) {
      var list = items(), at = list.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); open(false); chip.focus(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); list[(at + 1) % list.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); list[(at - 1 + list.length) % list.length].focus(); }
      else if (e.key === "Tab") open(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) { open(false); chip.focus(); }
    });
    window.addEventListener("resize", function () { if (!menu.hidden) place(); });
    var sideEl = document.getElementById("side");
    sideEl.addEventListener("scroll", function () { if (!menu.hidden) place(); });
    var navEl = sideEl.querySelector(".nav-main");
    if (navEl) navEl.addEventListener("scroll", function () { if (!menu.hidden) place(); });
    new MutationObserver(function () { if (!menu.hidden) place(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  })();

  // 上面几项放不下时：这一页的那一项被挡住就滚到看得见；还能往上、往下滚时那一边渐隐（滚动条藏着，靠它看出下面还有）
  (function () {
    var main = document.querySelector(".nav-main");
    if (!main) return;
    var cur = main.querySelector("a.active");
    if (cur && main.scrollHeight > main.clientHeight) {
      var top = cur.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      var pad = 28;  // 和 .nav-main 的 scroll-padding 一样：别停在渐隐里
      if (top + cur.offsetHeight > main.scrollTop + main.clientHeight - pad) main.scrollTop = top + cur.offsetHeight - main.clientHeight + pad;
      else if (top < main.scrollTop + pad) main.scrollTop = Math.max(0, top - pad);
    }
    function edges() {
      main.classList.toggle("more-above", main.scrollTop > 1);
      main.classList.toggle("more-below", main.scrollTop + main.clientHeight < main.scrollHeight - 1);
    }
    main.addEventListener("scroll", edges, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(edges).observe(main);
    window.addEventListener("resize", edges);
    edges();
  })();

  // 选中那一项的底色从上一页的那一项滑过来：量出两项在屏幕上隔多远（"反馈""设置"和上面几项隔着一段空白，上面几项还可能滚过，不能按格数算）
  (function () {
    var pill = document.querySelector(".nav-pill.slide");
    if (!pill) return;
    var items = Array.prototype.slice.call(document.querySelectorAll(".nav a"));
    var here = pill.parentNode, from = items[items.indexOf(here) + Number(pill.dataset.shift)];
    if (from) pill.style.setProperty("--from", (from.getBoundingClientRect().top - here.getBoundingClientRect().top) + "px");
    else pill.classList.remove("slide");
  })();

  // 铃铛上的数：页面开着、窗口在前面时每 30 秒问一次（托盘在后台记了新消息时跟着变；只读本机文件，不联网）
  (function () {
    var bells = document.querySelectorAll("[data-bell]");
    if (!bells.length) return;
    function show(n) {
      Array.prototype.forEach.call(bells, function (a) {
        var badge = a.querySelector("[data-bell-n]");
        badge.hidden = !n;
        badge.textContent = n > 99 ? "99+" : String(n);
        a.setAttribute("aria-label", n ? "消息，" + n + " 条没读" : "消息");
        a.setAttribute("data-tip", n ? "消息（" + n + " 条没读）" : "消息");
      });
    }
    function check() {
      if (document.hidden) return;
      fetch(unreadUrl).then(function (r) { return r.json(); })
        .then(function (d) { if (typeof d.unread === "number") show(d.unread); }).catch(function () {});
    }
    setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
  })();
})();
