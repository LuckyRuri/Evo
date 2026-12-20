  (function () {
    var box = document.getElementById("season-import");
    if (!box || !box.dataset.active) return;
    var left = parseInt(box.dataset.remaining, 10) || 0;
    var shown = parseInt(box.dataset.pending, 10) || 0;
    var latest = parseInt(box.dataset.latestPending, 10) || 0;
    var clock = box.querySelector(".season-clock");
    var count = document.getElementById("season-import-count");
    var dirty = false;
    document.addEventListener("input", function (e) { if (e.target.closest("form")) dirty = true; });
    function mmss(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
    var tick = setInterval(function () {
      left = Math.max(0, left - 1);
      if (clock) clock.textContent = mmss(left);
      if (left === 0) { clearInterval(tick); if (!dirty) window.location.reload(); }
    }, 1000);
    setInterval(function () {
      fetch(box.dataset.status, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (s) {
        left = s.remaining;
        if (!s.active && !dirty) { window.location.reload(); return; }
        if (s.pending !== shown || s.latest_pending !== latest) {
          if (!dirty) { window.location.reload(); return; }
          if (count) count.textContent = "当前有 " + s.pending + " 项待核对（修改完成后刷新页面，查看最新读数）";
          shown = s.pending;
          latest = s.latest_pending;
        }
      }).catch(function () {});
    }, 3000);
  })();
