  // 「帮 Evo 变得更准」：点卡片展开浮层（再点、点外面、Esc 收起）
  (function () {
    var box = document.getElementById("pool-top");
    if (!box) return;
    var btn = document.getElementById("pool-open"), panel = document.getElementById("pool-panel");
    function setOpen(open) {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    btn.addEventListener("click", function () { setOpen(panel.hidden); });
    document.addEventListener("click", function (e) {
      if (!panel.hidden && !box.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) { setOpen(false); btn.focus(); }
    });
  })();
