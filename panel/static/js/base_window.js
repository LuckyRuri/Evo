// Evo 窗口的标题栏按钮、拖动、改大小：交给 app_window.py 里的 WindowApi
(function () {
  function api() { return window.pywebview && window.pywebview.api; }
  function showMaximized(maximized) { document.documentElement.classList.toggle("win-maximized", !!maximized); }
  function toggleMaximize() { if (api()) api().toggle_maximize().then(showMaximized); }

  var lastDown = 0;
  var dragEl = document.getElementById("titlebar-drag");
  if (dragEl) {
    dragEl.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || !api()) return;
      var now = Date.now();
      if (now - lastDown < 400) { lastDown = 0; toggleMaximize(); return; }  // 双击标题栏：最大化 / 还原
      lastDown = now;
      api().begin_drag();
    });
  }
  document.querySelectorAll(".resize-edge").forEach(function (el) {
    el.addEventListener("mousedown", function (e) {
      if (e.button === 0 && api()) { e.preventDefault(); api().begin_resize(el.dataset.edge); }
    });
  });
  document.querySelectorAll(".win-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (!api()) return;
      var what = btn.dataset.win;
      if (what === "maximize") toggleMaximize();
      else if (what === "minimize") api().minimize();
      else if (what === "close") api().close();
    });
  });
  window.addEventListener("pywebviewready", function () {
    api().is_maximized().then(showMaximized);
    // 网页画出来了（再等两帧）才拿掉窗口的启动画面（splash.py），顺便告诉窗口现在选的主题，下次打开时启动画面用一样的颜色
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { if (api().page_shown) api().page_shown(evoTheme()); });
    });
  });
})();
