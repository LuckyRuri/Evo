// 六维图后台刷新脚本（从 _radar.html 外置）
(() => {
  const scriptEl = document.currentScript;
  const token = scriptEl?.dataset.token || "";
  const refreshUrl = scriptEl?.dataset.refreshUrl || "/stats/everyone/refresh";
  const card = document.getElementById("radar-card");
  if (!card || card.dataset.fetch !== "1") return;
  const body = new FormData();
  body.append("token", token);
  const status = card.querySelector(".radar-status");
  let reason = "Evo 的面板没有回应";
  fetch(refreshUrl, { method: "POST", body })
    .then((reply) => reply.json())
    .then(async (result) => {
      if (!result.ok) { reason = result.error; throw new Error(reason); }
      const html = await (await fetch(card.dataset.src)).text();
      const fresh = new DOMParser().parseFromString(html, "text/html").getElementById("radar-card");
      if (fresh) card.replaceWith(fresh);
    })
    .catch(() => {
      if (status) status.textContent = `没下载到全体玩家的数据：${reason}。下次打开时再试`;
    });
})();
