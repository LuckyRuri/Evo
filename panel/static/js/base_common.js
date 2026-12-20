// 面板各页共用脚本（从 base.html 外置）：占用轮询、弹窗、主题、侧边栏、滚动记忆、更新/搬迁轮询、目录选择、赞助位、声明式事件委托
var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");  // Windows 设置里关了"动画效果"

(function () {
  var cfgEl = document.getElementById("evo-base-cfg");
  var cfg = {};
  if (cfgEl) {
    try { cfg = JSON.parse(cfgEl.textContent || "{}") || {}; } catch (e) {}
  }

  // 声明式确认 / 自动提交 / 缺图标记委托（替代内联 onsubmit / onchange / onerror 以满足严格 CSP）
  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form || !form.dataset) return;
    var msg = form.dataset.confirmSubmit;
    if (!msg && form.dataset.confirmFrom) {
      var src = document.getElementById(form.dataset.confirmFrom);
      msg = src && src.dataset ? src.dataset.confirm : "";
    }
    if (msg && !confirm(msg)) e.preventDefault();
  });
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el && el.hasAttribute && el.hasAttribute("data-auto-submit") && el.form) {
      el.form.submit();
    }
  });
  document.addEventListener("error", function (e) {
    var el = e.target;
    if (el && el.tagName === "IMG" && el.dataset && el.dataset.missingClass) {
      el.classList.add(el.dataset.missingClass);
    }
  }, true);
  document.querySelectorAll("img[data-missing-class]").forEach(function (img) {
    if (img.complete && img.naturalWidth === 0) img.classList.add(img.dataset.missingClass);
  });

  // 侧边栏下面的「Evo 占用」（_usage.html）：点了在侧边栏右边展开（再点、点外面、Esc 收起）；每 2 秒问一次 /usage 换上新的数字，
  // 窗口最小化、切到别的程序时不问。第一次打开时 CPU 要和一秒前比才有，所以一秒后先问一次
  (function () {
    var box = document.getElementById("usage-top");
    if (!box) return;
    var btn = document.getElementById("usage-open"), panel = document.getElementById("usage-panel");
    function setOpen(open) {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    btn.addEventListener("click", function () { setOpen(panel.hidden); });
    document.addEventListener("click", function (e) { if (!panel.hidden && !box.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) { setOpen(false); btn.focus(); }
    });
    var busy = false;
    function update() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      fetch(cfg.usageUrl || "/usage")
        .then(function (r) { return r.json(); })
        .then(function (r) {
          ["cpu", "memory", "parts"].forEach(function (key) {
            box.querySelectorAll('[data-usage="' + key + '"]').forEach(function (el) { if (r[key]) el.textContent = r[key]; });
          });
        })
        .catch(function () {})
        .finally(function () { busy = false; });
    }
    setTimeout(update, 1000);
    setInterval(update, 2000);
  })();

  // 合作小程序码弹窗（#partner-dialog）
  (function () {
    var dialog = document.getElementById("partner-dialog");
    if (!dialog) return;
    document.querySelectorAll("[data-partner-open]").forEach(function (btn) {
      btn.addEventListener("click", function () { dialog.showModal(); });
    });
    var closeBtn = dialog.querySelector("[data-partner-close]");
    if (closeBtn) closeBtn.addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  })();

  // 多账号新玩家名确认弹窗（#name-dialog）
  (function () {
    var dialog = document.getElementById("name-dialog");
    if (!dialog) return;
    dialog.showModal();
    // 按 Esc：和点"稍后再问"一样（只是关掉的话，换个页面又会弹出来）
    dialog.addEventListener("cancel", function (e) {
      e.preventDefault();
      var later = document.getElementById("name-later");
      if (later) later.click();
    });
  })();

  // 主题选择："dark" / "light"（记住你的选择），或 "system"（跟随 Windows 的深浅色）
  window.evoTheme = function () {
    try { return localStorage.getItem("evo-theme") || "system"; } catch (e) { return "system"; }
  };
  function applyTheme() {
    var theme = evoTheme();
    if (theme !== "light" && theme !== "dark") {
      theme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    if (document.documentElement.dataset.theme === theme) return;
    if (!document.startViewTransition || reduceMotion.matches) {
      document.documentElement.dataset.theme = theme;
      return;
    }
    // 整页从旧颜色柔和地淡到新颜色（theme-fade 期间按钮等不再各自慢慢变色，见 style.css）
    document.documentElement.classList.add("theme-fade");
    document.startViewTransition(function () { document.documentElement.dataset.theme = theme; })
      .finished.finally(function () { document.documentElement.classList.remove("theme-fade"); });
  }
  window.evoSetTheme = function (choice) {
    try {
      if (choice === "system") localStorage.removeItem("evo-theme");
      else localStorage.setItem("evo-theme", choice);
    } catch (e) {}
    applyTheme();
    document.dispatchEvent(new CustomEvent("evo-theme"));  // 通知设置页的下拉框同步
    var winApi = window.pywebview && window.pywebview.api;  // Evo 窗口：记下来，下次打开时启动画面用这个主题（app_window.py）
    if (winApi && winApi.remember_theme) winApi.remember_theme(choice);
  };
  // 跟随系统时：Windows 切换深浅色，面板立即跟着变
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", applyTheme);
  // 视频全屏时按 Esc 退出（录像、看直播；2026-11-21）：浏览器自己会这样做，Evo 窗口（WebView2）里不一定，这里补上。
  // 窗口跟着撑满屏幕、退出后回到原来的大小见 app_window.py 的 _set_fullscreen
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  });
  // 主题按钮：侧边栏展开时在标志右边，收起时在最下面（两个按钮，同一时间只显示一个）；看直播页没有侧边栏，也就没有
  document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      evoSetTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    });
  });

  // 侧边栏展开 / 收起（_side.html）：记在 localStorage，换页、重新打开窗口都保持。
  // 点按钮时侧边栏的宽度和右边的内容一起平滑过渡（startViewTransition：浏览器先拍下前后两张图再过渡，页面本身只排一次版）；
  // Windows 设置里关了"动画效果"时直接切换
  (function () {
    var toggle = document.getElementById("side-toggle");
    if (!toggle) return;
    var root = document.documentElement;
    function collapsed() { return root.classList.contains("side-collapsed"); }
    function sync() {
      var label = collapsed() ? "展开侧边栏" : "收起侧边栏";
      toggle.setAttribute("aria-expanded", collapsed() ? "false" : "true");
      toggle.setAttribute("aria-label", label);
      toggle.dataset.tip = label;
    }
    // auto：设置页点分类时自动收起的（离开设置页会展开回来）；自己点按钮展开、收起的不算，记住自己选的。
    // 返回 Promise：过渡动画播完时 resolve（设置页等收好了再滚到那一栏，不然内容区宽度在滚的时候变）
    function setCollapsed(on, then, auto) {
      try {
        if (on) localStorage.setItem("evo-side", "collapsed");
        else localStorage.removeItem("evo-side");
        if (auto) localStorage.setItem("evo-side-auto", "1");
        else localStorage.removeItem("evo-side-auto");
      } catch (e) {}
      function apply() { root.classList.toggle("side-collapsed", on); sync(); if (then) then(); }
      if (collapsed() === on) { if (then) then(); return Promise.resolve(); }
      if (!document.startViewTransition || reduceMotion.matches) { apply(); return Promise.resolve(); }
      root.classList.add("side-moving");  // 只在这时给侧边栏和内容起名字（style.css），切换主题时还是整页淡入淡出
      return document.startViewTransition(apply).finished.finally(function () { root.classList.remove("side-moving"); });
    }
    toggle.addEventListener("click", function () {
      // 鼠标点展开按钮后的焦点不阻止计时；键盘操作留下的焦点会暂停计时。
      if (!keyboardFocus) toggle.blur();
      setCollapsed(!collapsed()).then(armAutoCollapse);
    });
    // 设置页点分类时调用：展开着就收起（记作自动收起的）；已经收起的不动，也不改成"自动"
    window.evoAutoCollapseSide = function () {
      return collapsed() ? Promise.resolve() : setCollapsed(true, null, true);
    };

    // 只有图标的地方（收起时的每一项，和展开时标志右边的主题按钮）：鼠标指上去、用键盘移过去时在右边显示名字。
    // 一块 fixed 的提示放到那一项右边（挂在每一项上会被会滚动的侧边栏裁掉）；点了、移开、滚动时收起
    var side = document.getElementById("side"), tip = document.getElementById("side-tip");
    // 只设一个定时器；鼠标在侧边栏里、键盘正在操作、占用弹层打开时不打断操作。
    var autoSeconds = Number(cfg.sidebarAutoSeconds) || 0, autoTimer = null, keyboardFocus = false;
    function clearAutoCollapse() { clearTimeout(autoTimer); autoTimer = null; }
    function armAutoCollapse() {
      clearAutoCollapse();
      var poolOpen = document.getElementById("pool-open");
      if (!autoSeconds || collapsed() || document.hidden || side.matches(":hover") ||
          (keyboardFocus && side.contains(document.activeElement)) ||
          document.getElementById("usage-open").getAttribute("aria-expanded") === "true" ||
          (poolOpen && poolOpen.getAttribute("aria-expanded") === "true")) return;
      autoTimer = setTimeout(function () { hideTip(); setCollapsed(true); }, autoSeconds * 1000);
    }
    window.evoSetAutoSeconds = function (seconds) { autoSeconds = seconds; armAutoCollapse(); };  // 设置页改了秒数，存好了马上按新的算
    side.addEventListener("pointerenter", clearAutoCollapse);
    side.addEventListener("pointerleave", armAutoCollapse);
    document.addEventListener("keydown", function () { keyboardFocus = true; armAutoCollapse(); });
    document.addEventListener("pointerdown", function () { keyboardFocus = false; armAutoCollapse(); }, true);
    side.addEventListener("focusin", armAutoCollapse);
    side.addEventListener("focusout", function () { setTimeout(armAutoCollapse, 0); });
    document.addEventListener("visibilitychange", armAutoCollapse);
    new MutationObserver(armAutoCollapse).observe(document.getElementById("usage-open"), { attributes: true, attributeFilter: ["aria-expanded"] });
    var poolBtn = document.getElementById("pool-open");  // 「帮 Evo 变得更准」的浮层开着时也不自动收起（_pool.html）
    if (poolBtn) new MutationObserver(armAutoCollapse).observe(poolBtn, { attributes: true, attributeFilter: ["aria-expanded"] });
    armAutoCollapse();
    function hideTip() { tip.hidden = true; }
    function showTip(el) {
      if (!el || !(collapsed() || el.hasAttribute("data-tip-always"))) { hideTip(); return; }
      var r = el.getBoundingClientRect();
      tip.textContent = el.dataset.tip;
      tip.style.left = (r.right + 14) + "px";
      tip.style.top = (r.top + r.height / 2) + "px";
      tip.hidden = false;
    }
    side.addEventListener("mouseover", function (e) { showTip(e.target.closest("[data-tip]")); });
    side.addEventListener("mouseleave", hideTip);
    side.addEventListener("focusin", function (e) {
      if (e.target.matches(":focus-visible")) showTip(e.target.closest("[data-tip]"));
    });
    side.addEventListener("focusout", hideTip);
    side.addEventListener("click", hideTip);
    side.addEventListener("scroll", hideTip);
    var sideNav = side.querySelector(".nav-main");
    if (sideNav) sideNav.addEventListener("scroll", hideTip);
    sync();
    if (window.__evoSideRestore) {
      window.__evoSideRestore = false;
      var runRestore = function () {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            if (collapsed()) setCollapsed(false).then(armAutoCollapse);
          });
        });
      };
      if (document.readyState === "complete") runRestore();
      else window.addEventListener("load", runRestore, { once: true });
    }
    // 侧边栏与子导航点击后立即给出加载态反馈，避免等待网络响应页（如电竞/训练赛）时误以为点击无反应。
    // 只留最后点的那一项；20 秒还没打开新页面（没跳过去、被打断了）就自己清掉，不一直挂着
    var pendingTimer = null;
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var link = e.target.closest(".nav a, .es-nav a");
      if (!link || link.target === "_blank" || !link.href) return;
      var url;
      try { url = new URL(link.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      document.querySelectorAll(".nav-pending").forEach(function (el) { el.classList.remove("nav-pending"); });
      link.classList.add("nav-pending");
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(function () { link.classList.remove("nav-pending"); }, 20000);
    });
    window.addEventListener("pageshow", function () {
      document.querySelectorAll(".nav-pending").forEach(function (el) { el.classList.remove("nav-pending"); });
    });
  })();

  // 同一页里的操作（展开某一局、筛选、保存……）会重新打开这一页：停在原来的滚动位置，不跳回顶部
  (function () {
    var scroller = document.documentElement.classList.contains("in-app") ? document.body : document.scrollingElement;
    function spot(href) {  // "同一页" = 路径和页码都相同（翻页后从顶部看起）
      var url = new URL(href);
      return url.pathname + "?page=" + (url.searchParams.get("page") || "1");
    }
    window.addEventListener("pagehide", function () {
      try { sessionStorage.setItem("evo-scroll", JSON.stringify([spot(location.href), scroller.scrollTop])); } catch (e) {}
    });
    try {
      var saved = JSON.parse(sessionStorage.getItem("evo-scroll") || "null");
      sessionStorage.removeItem("evo-scroll");
      // 有提示消息（如"已保存"）时照旧从顶部看起，免得看不到提示
      if (saved && saved[0] === spot(location.href) && !document.querySelector(".flash")) scroller.scrollTop = saved[1];
    } catch (e) {}
  })();

  // 要等一会儿的按钮（检查更新、立即更新、安装并重新启动）：点下去先变灰、写"正在…"，免得以为没反应或点两次
  document.querySelectorAll("form[data-busy]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      if (e.defaultPrevented) return;
      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      btn.textContent = form.dataset.busy;
    });
  });

  // 刷新按钮（_page_refresh.html）：重新打开这一页（网址不变，筛选留着；滚动位置由上面的同页滚动记忆还回去）。
  // Evo 窗口没有浏览器的转圈，点下去图标先转起来（aria-busy），转着时再点不算
  document.querySelectorAll("[data-page-refresh]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (btn.getAttribute("aria-busy") === "true") return;
      btn.setAttribute("aria-busy", "true");
      location.reload();
    });
  });
  window.addEventListener("pageshow", function () {  // 从后退缓存里回来的页面不该还在转
    document.querySelectorAll("[data-page-refresh][aria-busy]").forEach(function (btn) { btn.removeAttribute("aria-busy"); });
  });

  // 数据页可以点整张卡片或地图行，键盘和读屏软件用里面的链接
  document.querySelectorAll(".peek-more, .map-match-link").forEach(function (link) {
    link.closest(".peek-card, tr").addEventListener("click", function (e) {
      if (!e.target.closest("a")) link.click();
    });
  });

  // 安装并重新启动：先让窗口告诉 Windows"允许接下来打开的程序到最前面"，装好后新窗口才不会被别的程序挡住（app_window.py）
  document.querySelectorAll("form[data-allow-foreground]").forEach(function (form) {
    form.addEventListener("submit", function () {
      var api = window.pywebview && window.pywebview.api;
      if (api && api.allow_foreground) api.allow_foreground();
    });
  });

  // 一键更新正在下载 / 解压（或已下载好但因 Apex 运行暂时不能装）：定时问进度；阶段、版本或拦住状态变了就重新打开这一页
  (function () {
    var box = document.querySelector("[data-update-poll]");
    if (!box) return;
    var phase = box.dataset.updatePoll;
    var version = box.dataset.updateVersion;  // 点了立即更新后可能改下更新的版本：版本变了也重新打开页面
    var blocked = box.dataset.updateBlocked === "1";
    var interval = phase === "ready" ? 2000 : 500;
    var timer = 0, busy = false;
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }
    function tick() {
      if (busy) return;
      busy = true;
      fetch(cfg.updateProgressUrl || "/update/progress", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          busy = false;
          if (s.phase !== phase || s.version !== version || (phase === "ready" && Boolean(s.blocked) !== blocked)) {
            location.reload();
            return;
          }
          if (s.phase === "downloading") {
            document.querySelectorAll("[data-progress]").forEach(function (bar) {
              bar.setAttribute("aria-valuenow", s.percent);
              bar.firstElementChild.style.width = s.percent + "%";
            });
            document.querySelectorAll("[data-progress-text]").forEach(function (el) {
              // 刚开始先重新查最新版本；国内渠道接着问 Mirror酱 要下载地址（还不知道多大）
              el.textContent = s.checking ? "正在查最新版本…" : (s.asking ? "正在向 Mirror酱 要下载地址…" : s.percent + "% · " + s.done_mb + " / " + s.total_mb + " MB");
            });
            document.querySelectorAll("[data-progress-line]").forEach(function (el) {
              var line = s.mirror ? "备用线路" : "";  // 换了线路才改，读屏软件只念一次
              if (el.textContent !== line) el.textContent = line;
            });
          }
          schedule(interval);
        })
        .catch(function () { busy = false; schedule(2000); });
    }
    if (phase === "ready") {
      // 关掉 Apex 切回 Evo 窗口时立刻再查一次，不用等下一个轮询周期
      window.addEventListener("focus", tick);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
    }
    schedule(interval);
  })();

  // 正在搬数据文件夹：每半秒问一次进度；阶段变了就重新打开这一页。快要重新打开 Evo 时，先让窗口允许新窗口到最前面
  (function () {
    var box = document.querySelector("[data-move-poll]");
    if (!box) return;
    var phase = box.dataset.movePoll;
    function tick() {
      fetch(cfg.dataMoveProgressUrl || "/data/move/progress", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          if (s.phase === "restarting") {
            var api = window.pywebview && window.pywebview.api;
            if (api && api.allow_foreground) api.allow_foreground();
          }
          if (s.phase !== phase) { location.reload(); return; }
          if (s.phase === "copying") {
            document.querySelectorAll("[data-move-progress]").forEach(function (bar) {
              bar.setAttribute("aria-valuenow", s.percent);
              bar.firstElementChild.style.width = s.percent + "%";
            });
            document.querySelectorAll("[data-move-progress-text]").forEach(function (el) {
              el.textContent = s.percent + "% · " + s.done_mb + " / " + s.total_mb + " MB";
            });
          }
          setTimeout(tick, 500);
        })
        .catch(function () { setTimeout(tick, 2000); });  // Evo 正在重新打开时连不上，等它关掉窗口
    }
    setTimeout(tick, 500);
  })();

  // 设置页"更改数据位置"和"录像目录"的"浏览…"：优先调 Evo 窗口原生对话框，独立应用窗/浏览器下走本机受口令保护的接口
  document.querySelectorAll("[data-pick-folder]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var form = btn.closest("form"), input = form && form.querySelector("input[name=folder]");
      if (!form || !input) return;
      var api = window.pywebview && window.pywebview.api;
      function apply(folder) {
        if (!folder) return;
        input.value = folder;
        form.requestSubmit();
      }
      if (api && api.pick_folder) {
        api.pick_folder(input.value).then(apply);
        return;
      }
      btn.disabled = true;
      var body = new FormData();
      body.append("token", cfg.token || "");
      body.append("start", input.value || "");
      fetch(cfg.pickFolderUrl || "/data/pick-folder", {
        method: "POST", body: body, headers: { "X-Evo-Fetch": "1" }
      })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.ok) apply(d.folder); })
        .catch(function () {})
        .finally(function () { btn.disabled = false; });
    });
  });

  // 赞助位（_promo.html、panel_promo.py；2026-12-03）：页面画好几秒以后读一次清单（"自动检查新版本"开着时；
  // 读到的新内容下次打开页面才显示，不往这一页插东西）。展示（看得见才算：侧边栏收起时小卡藏着）、点击、关掉都记一次，
  // 开着匿名统计时跟页面时长一起报（evoActivity.promo）。总览页卡片点 × 只拿掉那张卡片，7 天里不再显示（侧边栏小卡常驻，没有 ×）
  (function () {
    var token = cfg.token || "";
    function post(url, extra) {
      var form = new FormData();
      form.append("token", token);
      Object.keys(extra || {}).forEach(function (k) { form.append(k, extra[k]); });
      return fetch(url, { method: "POST", body: form }).catch(function () {});
    }
    if (cfg.promoAuto && cfg.promoRefreshUrl) {
      setTimeout(function () { post(cfg.promoRefreshUrl); }, 3000);
    }
    var FIRST = { side: 0, card: 2 };
    function count(id, at) { if (window.evoActivity && window.evoActivity.promo) window.evoActivity.promo(id, at); }
    document.querySelectorAll("[data-promo]").forEach(function (box) {
      var id = box.dataset.promo, at = FIRST[box.dataset.promoSlot];
      if (at === undefined) return;
      if (box.getClientRects().length) count(id, at);
      box.querySelectorAll("[data-promo-link]").forEach(function (link) {
        link.addEventListener("click", function () { count(id, at + 1); });
      });
      var x = box.querySelector("[data-promo-close]");
      if (x) x.addEventListener("click", function () {
        count(id, 4);
        post(cfg.promoCloseUrl || "/promo/close", { id: id });
        box.remove();
      });
    });
  })();
})();
