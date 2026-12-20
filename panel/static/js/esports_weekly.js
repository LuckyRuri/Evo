  // 榜横着滚过以后，固定的两列右边加一条线（和训练赛积分一样）
  (function () {
    var box = document.querySelector(".sc-scroll");
    if (!box) return;
    function mark() { box.classList.toggle("scrolled", box.scrollLeft > 0); }
    box.addEventListener("scroll", mark, { passive: true });
    mark();
  })();
