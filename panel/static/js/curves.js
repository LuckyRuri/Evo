(function () {
  document.querySelectorAll("[data-curves]").forEach(function (plot) {
    var card = plot.closest(".curve-card");
    var data = JSON.parse(card.querySelector(".curve-data").textContent);
    var cross = plot.querySelector(".curve-cross"), tip = plot.querySelector(".curve-tip");
    var dots = data.series.map(function (s) {
      var dot = document.createElement("span");
      dot.className = "curve-dot series-" + s.slot;
      dot.hidden = true;
      plot.appendChild(dot);
      return dot;
    });
    var at = 0;

    function part(tag, cls, text) {  // 名字是识别出来的文字：用 textContent，不拼成 HTML
      var el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text) el.textContent = text;
      return el;
    }

    function show(i) {
      at = Math.max(1, Math.min(data.n, i));
      var left = at / data.n * 100;
      cross.style.left = left + "%";
      cross.hidden = false;
      tip.replaceChildren(part("div", "curve-tip-head", "一起打的第 " + at + " 局"));
      data.series.forEach(function (s, k) {
        var p = s.points[at - 1];  // 和这个人一起打的局比 at 少：这条线已经到头了，不列
        dots[k].hidden = !p;
        if (!p) return;
        dots[k].style.left = left + "%";
        dots[k].style.top = p[0] + "%";
        var row = part("div", "curve-tip-row series-" + s.slot);
        row.append(part("i"), part("span", "num", p[1]), part("span", "curve-tip-name", s.name),
                   part("span", "curve-tip-sub", "这局 " + p[2] + " · " + p[3]));
        tip.appendChild(row);
      });
      tip.classList.toggle("flip", left > 55);  // 靠右时提示框放到竖线左边
      tip.style.left = left + "%";
      tip.hidden = false;
    }

    function hide() {
      cross.hidden = tip.hidden = true;
      dots.forEach(function (dot) { dot.hidden = true; });
    }

    plot.addEventListener("pointermove", function (e) {
      var box = plot.getBoundingClientRect();
      show(Math.round((e.clientX - box.left) / box.width * data.n));
    });
    plot.addEventListener("pointerleave", function () { if (document.activeElement !== plot) hide(); });
    plot.addEventListener("focus", function () { show(at || data.n); });
    plot.addEventListener("blur", hide);
    plot.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        show((at || data.n) + (e.key === "ArrowRight" ? 1 : -1));
      } else if (e.key === "Escape") {
        hide();
      }
    });

    document.querySelectorAll("[data-hl]").forEach(function (el) {
      el.addEventListener("mouseenter", function () {
        card.classList.add("focusing");
        card.querySelectorAll("[data-line]").forEach(function (line) {
          line.classList.toggle("on", line.dataset.line === el.dataset.hl);
        });
      });
      el.addEventListener("mouseleave", function () { card.classList.remove("focusing"); });
    });
  });
})();
