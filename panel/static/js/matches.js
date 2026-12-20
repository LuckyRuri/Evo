// 战绩页脚本（从 matches.html 外置）：从看录像返回原位、收藏星标、整行展开、展开后平滑滚动
(function () {
  var scriptEl = document.currentScript;
  var token = (scriptEl && scriptEl.dataset.token) || "";
  var favoritesOnly = !!(scriptEl && scriptEl.dataset.favoritesOnly === "1");

  // 直接更新星标，保留正在修改的战绩。只看收藏时取消收藏才需要重新分页。
  var favoriteDialog = document.getElementById("match-unfavorite");
  var matchEdit = document.querySelector(".edit .form-grid");
  if (matchEdit) matchEdit.addEventListener("input", function () { matchEdit.dataset.changed = "1"; });
  function showKept(video) {
    if (window.favoriteNote) window.favoriteNote("已取消战绩收藏，手动收藏的录像已保留", video);
  }
  try {
    var kept = sessionStorage.getItem("evo-kept-video");
    sessionStorage.removeItem("evo-kept-video");
    if (kept) showKept(kept);
  } catch (e) {}
  async function changeMatchFavorite(btn, resume) {
    if (btn.getAttribute("aria-busy") === "true") return;
    var save = btn.getAttribute("aria-pressed") !== "true";
    var refresh = !save && favoritesOnly;
    var body = new URLSearchParams({ token: token, favorite: save ? "1" : "0" });
    var link = btn.closest("tr").querySelector("a.rec-link");
    async function post() {
      var response = await fetch(btn.dataset.favorite, { method: "POST", body: body });
      if (!response.ok) throw new Error();
      return response.json();
    }
    if (refresh && matchEdit && matchEdit.dataset.changed && !confirm("取消收藏会刷新列表，放弃未保存的修改吗？")) return;
    btn.setAttribute("aria-busy", "true");
    try {
      var video = link && new URL(link.href).searchParams.get("v");
      var result = resume ? { confirm: video } : await post();
      if (result.confirm) {
        if (result.confirm !== video) return alert("对应录像已变化，请刷新后重试。");
        favoriteDialog.returnValue = "";
        favoriteDialog.showModal();
        await new Promise(function (resolve) { favoriteDialog.addEventListener("close", resolve, { once: true }); });
        var choice = favoriteDialog.returnValue;
        if (choice === "watch") {
          if (matchEdit && matchEdit.dataset.changed && !confirm("观看录像会离开战绩页，放弃未保存的修改吗？")) return;
          link.dataset.resumeFavorite = "1";
          link.click();
          delete link.dataset.resumeFavorite;
          return;
        }
        if (choice !== "keep" && choice !== "remove") return;
        body.set("recording", choice);
        body.set("video", video);
        result = await post();
      }
      btn.setAttribute("aria-pressed", String(save));
      btn.title = save ? "取消战绩收藏" : "收藏战绩（有录像时一并收藏）";
      if (result.warning) alert(result.warning);
      if (result.kept) {
        if (refresh) {
          try { sessionStorage.setItem("evo-kept-video", result.kept); } catch (e) {}
        } else showKept(result.kept);
      }
      if (refresh) location.reload();
    } catch (e) {
      alert("没能保存收藏状态，请刷新后重试。");
    } finally {
      btn.removeAttribute("aria-busy");
    }
  }
  document.querySelectorAll("button[data-favorite]").forEach(function (btn) {
    btn.addEventListener("click", function () { changeMatchFavorite(btn, false); });
  });

  // 从战绩页点"看录像"过去，看完切回战绩页（点侧边栏"战绩"、后退）时回到原来的那一页、筛选条件和滚动位置（2026-12-04）
  (function () {
    var inApp = document.documentElement.classList.contains("in-app");
    var scroller = inApp ? document.body : document.scrollingElement;
    document.querySelectorAll("a.rec-link").forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        try {
          sessionStorage.setItem("evo-matches-back", JSON.stringify({
            url: location.pathname + location.search,
            top: scroller.scrollTop,
            resume: a.dataset.resumeFavorite ? { row: a.closest("tr").id, video: a.href } : null
          }));
        } catch (err) {}
      });
    });
    var saved = null, fromWatch = false;
    var here = location.pathname + location.search;
    try {
      var prev = JSON.parse(sessionStorage.getItem("evo-scroll") || "null");
      fromWatch = !!(prev && typeof prev[0] === "string" && prev[0].indexOf("/recordings/watch?") === 0);
      saved = JSON.parse(sessionStorage.getItem("evo-matches-back") || "null");
    } catch (e) {}
    window.addEventListener("pageshow", function (e) {
      if (e.persisted) {  // 后退恢复缓存时，脚本不会重跑，重新取这次看录像的记号
        try {
          saved = JSON.parse(sessionStorage.getItem("evo-matches-back") || "null");
          sessionStorage.removeItem("evo-matches-back");
        } catch (err) { return; }
      }
      if (!saved || !saved.resume || document.querySelector(".flash")) return;
      if (!e.persisted && !fromWatch && !saved.pending) return;
      var row = document.getElementById(saved.resume.row);
      if (!row || (saved.url !== here && !row.classList.contains("open"))) return;
      var link = row.querySelector("a.rec-link");
      var star = row.querySelector('button[data-favorite][aria-pressed="true"]');
      if (star && link && link.href === saved.resume.video) changeMatchFavorite(star, true);
    });
    if (!saved || typeof saved.url !== "string" || !(saved.url === "/matches" || saved.url.indexOf("/matches?") === 0)) return;
    if (saved.pending && here === saved.url) {
      try {
        sessionStorage.removeItem("evo-matches-back");
        sessionStorage.removeItem("evo-scroll");
      } catch (e) {}
      if (!document.querySelector(".flash")) scroller.scrollTop = Number(saved.top) || 0;
      return;
    }
    try { sessionStorage.removeItem("evo-matches-back"); } catch (e) {}
    if (!fromWatch || document.querySelector(".flash")) return;
    if (!location.search && saved.url !== here) {
      try { sessionStorage.setItem("evo-matches-back", JSON.stringify({ url: saved.url, top: saved.top, resume: saved.resume, pending: 1 })); } catch (e) {}
      location.replace(saved.url);
    } else if (saved.url === here) {
      scroller.scrollTop = Number(saved.top) || 0;
    }
  })();

  // 点整行也能展开/收起（点到行里的链接、按钮、输入框时除外）
  document.querySelectorAll("tr.row[data-href]").forEach(function (tr) {
    tr.addEventListener("click", function (e) {
      if (e.target.closest("a, button, input, select, label")) return;
      window.location = tr.dataset.href;
    });
  });
  // 展开了某一局：截图加载完后，平滑地滚动到刚好能看到展开的全部内容（队友，和打开了的详情；已经看得到就不动）
  var expanded = document.querySelectorAll(".mate-row, .mate-foot, .detail-row");
  if (expanded.length && !document.querySelector(".flash")) {
    window.addEventListener("load", function () {
      expanded[expanded.length - 1].scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
    });
  }
})();
