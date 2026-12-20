// 录像页和战绩页共用的收藏操作提示（从 _favorite_note.html 外置）
(function () {
  var cfgEl = document.getElementById("evo-fav-note-cfg");
  var cfg = {};
  if (cfgEl) {
    try { cfg = JSON.parse(cfgEl.textContent || "{}") || {}; } catch (e) {}
  }
  var note = document.getElementById("favorite-note"), timer;
  if (!note) return;
  function pause() { clearTimeout(timer); }
  function start() {
    pause();
    if (!note.matches(":hover, :focus-within")) timer = setTimeout(function () { note.hidden = true; }, 6000);
  }
  note.addEventListener("mouseenter", pause);
  note.addEventListener("focusin", pause);
  note.addEventListener("mouseleave", start);
  note.addEventListener("focusout", start);
  note.querySelector(".btn-text").addEventListener("click", function () { note.hidden = true; });
  window.addEventListener("pagehide", function () { note.hidden = true; });
  var watchBase = cfg.watchUrl || "/recordings/watch";
  window.favoriteNote = function (text, video) {
    note.querySelector("[role=status]").textContent = text;
    if (video) note.querySelector("a").href = watchBase + "?v=" + encodeURIComponent(video);
    note.hidden = false;
    start();
  };
  if (cfg.shortcut) {
    var sc = cfg.shortcut;
    window.favoriteNote(sc.enabled ? "录像已收藏" : "已取消录像收藏，战绩仍保留");
    var actionBtn = document.getElementById("favorite-action");
    if (actionBtn) {
      actionBtn.addEventListener("click", async function () {
        this.disabled = true;
        try {
          var body = new URLSearchParams({
            token: cfg.token || "",
            g: sc.group,
            match_id: sc.matchId,
            favorite: sc.enabled ? "1" : "0"
          });
          var response = await fetch(cfg.favoriteMatchUrl || "/recordings/favorite-match", { method: "POST", body: body });
          if (response.status !== 204) throw new Error();
          window.favoriteNote(sc.enabled ? "已同时收藏战绩" : "已同时取消战绩收藏");
        } catch (e) {
          window.favoriteNote("未能更新战绩收藏，请刷新后重试。");
        }
        this.remove();
      });
    }
  }
})();
