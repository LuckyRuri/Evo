// 全体玩家汇总刷新脚本（从 stats_all.html 外置）
(() => {
  const scriptEl = document.currentScript;
  const token = scriptEl?.dataset.token || "";
  const refreshUrl = scriptEl?.dataset.refreshUrl || "/stats/everyone/refresh";
  const fetchNow = scriptEl?.dataset.fetchNow === "1";
  const btn = document.getElementById("everyone-refresh");
  if (!btn) return;
  const status = document.getElementById("everyone-status");
  const loading = document.getElementById("everyone-loading");
  const say = (text) => { status.textContent = text; if (loading) loading.textContent = text; };
  async function refresh() {
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    say("正在下载…");
    try {
      const body = new FormData();
      body.append("token", token);
      const reply = await fetch(refreshUrl, { method: "POST", body });
      const result = await reply.json();
      if (result.ok) { location.reload(); return; }
      say(`没下载到：${result.error}。稍后点右上角的刷新再试`);
    } catch (e) {
      say("没下载到，稍后点右上角的刷新再试");
    }
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }
  btn.addEventListener("click", refresh);
  if (fetchNow) refresh();
})();
