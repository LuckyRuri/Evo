  // 积分榜横着滚过以后，固定的三列右边加一条线
  (function () {
    var box = document.querySelector(".sc-scroll");
    if (!box) return;
    function mark() { box.classList.toggle("scrolled", box.scrollLeft > 0); }
    box.addEventListener("scroll", mark, { passive: true });
    mark();
  })();
  // 点队名展开 / 收起这队的选手（几行一起），按钮上写着展开了没有
  document.querySelectorAll("[data-players]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") !== "true";
      btn.setAttribute("aria-expanded", String(open));
      btn.closest("tr").classList.toggle("open", open);
      document.querySelectorAll('tr[data-of="' + btn.dataset.players + '"]').forEach(function (row) { row.hidden = !open; });
    });
  });
