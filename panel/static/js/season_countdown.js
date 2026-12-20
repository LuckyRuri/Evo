  // 每秒走（2026-12-03 跟着卡片从 base.html 挪到这里，只有总览页加载）：
  // 纯本地时钟每秒更新（不联网），Split 1 到点自动切到 Split 2，过了结束时刻写"已结束"
  (function () {
    var card = document.getElementById("season-cd");
    if (!card) return;

    function pad(n) { return (n < 10 ? "0" : "") + n; }
    function leftText(sec) {
      var s = Math.floor(sec);
      if (s <= 0) return "已结束";
      if (s >= 86400) return Math.floor(s / 86400) + " 天 " + Math.floor((s % 86400) / 3600) + " 小时";
      return pad(Math.floor(s / 3600)) + ":" + pad(Math.floor((s % 3600) / 60)) + ":" + pad(s % 60);
    }
    function atText(ts, now) {
      var d = new Date(ts * 1000);
      var md = pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
      return d.getFullYear() === now.getFullYear() ? md : d.getFullYear() + "-" + md;
    }
    function tick() {
      var now = new Date(), nowSec = now.getTime() / 1000;
      card.querySelectorAll(".season-cd-slot").forEach(function (slot) {
        var start = Number(slot.dataset.start), end = Number(slot.dataset.end);
        var est = slot.dataset.estimated === "1";
        if (end <= nowSec && slot.dataset.nextEnd) {
          start = Number(slot.dataset.nextStart);
          end = Number(slot.dataset.nextEnd);
          est = slot.dataset.nextEstimated === "1";
          slot.dataset.start = String(start);
          slot.dataset.end = String(end);
          slot.dataset.estimated = est ? "1" : "0";
          delete slot.dataset.nextStart;
          delete slot.dataset.nextEnd;
          var name = slot.querySelector("[data-cd-name]");
          if (name) name.textContent = "排位 · Split 2";
          var barEl = slot.querySelector("[data-cd-bar]");
          if (barEl) barEl.setAttribute("aria-label", "排位 · Split 2进度");
          var badge = slot.querySelector("[data-cd-badge]");
          if (badge) {
            badge.textContent = est ? "预计" : "第 2 赛段";
            badge.className = "season-cd-badge " + (est ? "is-warn" : "is-info");
          }
        }
        var left = end - nowSec, ended = left <= 0, urgent = !ended && left <= 3 * 86400;
        var span = end - start;
        var pct = span <= 0 ? 100 : Math.round(Math.max(0, Math.min(1, (nowSec - start) / span)) * 100);
        slot.classList.toggle("is-ended", ended);
        slot.classList.toggle("is-urgent", urgent);
        var prefix = slot.querySelector(".season-cd-prefix");
        if (prefix) prefix.hidden = ended;
        var leftEl = slot.querySelector("[data-cd-left]");
        if (leftEl) leftEl.textContent = leftText(left);
        var fill = slot.querySelector("[data-cd-fill]");
        if (fill) fill.style.width = pct + "%";
        var bar = slot.querySelector("[data-cd-bar]");
        if (bar) bar.setAttribute("aria-valuenow", String(pct));
        var pctEl = slot.querySelector("[data-cd-pct]");
        if (pctEl) pctEl.textContent = pct + "%";
        var atEl = slot.querySelector("[data-cd-at]");
        if (atEl) atEl.textContent = (est && !ended ? "预计 " : "") + atText(end, now) + (ended ? " 已结束" : " 结束");
        if (ended) {
          var badgeEl = slot.querySelector("[data-cd-badge]");
          if (badgeEl) { badgeEl.textContent = "已结束"; badgeEl.className = "season-cd-badge is-muted"; badgeEl.removeAttribute("title"); }
          var noteEl = slot.querySelector("[data-cd-note]");
          if (noteEl) noteEl.remove();
        }
      });
    }
    tick();
    setInterval(tick, 1000);
  })();
