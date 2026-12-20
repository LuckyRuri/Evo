// 主题：记住上次的选择；没选过就跟随系统的深浅色
(function () {
  var scriptEl = document.currentScript;
  var settingsUrl = (scriptEl && scriptEl.dataset.settingsUrl) || "/settings";
  var theme = null;
  try { theme = localStorage.getItem("evo-theme"); } catch (e) {}
  if (theme !== "light" && theme !== "dark") {
    theme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.documentElement.dataset.theme = theme;
  // 侧边栏收起过：画页面之前就收起（每次换页都是重新打开一页，晚了会先展开再收起）。
  // 在设置页点分类时自动收起的（evo-side-auto，2026-11-21 用户要的）：离开设置页时首帧先保持收起态，再平滑展开回来（避免 0 帧瞬移）；
  // Windows 里关了"动画效果"时不做这段动画，直接画成展开的（不然先收起、再一下子跳成展开）
  try {
    var autoRestore = !!(localStorage.getItem("evo-side-auto") && location.pathname !== settingsUrl);
    if (autoRestore) {
      localStorage.removeItem("evo-side-auto");
      localStorage.removeItem("evo-side");
      window.__evoSideRestore = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    if (window.__evoSideRestore || localStorage.getItem("evo-side") === "collapsed") document.documentElement.classList.add("side-collapsed");
  } catch (e) {}
})();
