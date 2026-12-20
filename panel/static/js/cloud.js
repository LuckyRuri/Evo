// 微信小程序绑定脚本（从 _cloud.html 外置）
(function () {
  var s = document.currentScript;
  if (!s) return;
  var token = s.dataset.token || "", headers = { "X-Evo-Fetch": "1" }, miniName = s.dataset.miniName || "";
  var refreshUrl = s.dataset.refreshUrl || "", checkUrl = s.dataset.checkUrl || "";
  var bindUrl = s.dataset.bindUrl || "", oldUrl = s.dataset.oldUrl || "";

  function post(url, fields) {
    var body = new FormData();
    body.append("token", token);
    Object.keys(fields || {}).forEach(function (k) { body.append(k, fields[k]); });
    return fetch(url, { method: "POST", body: body, headers: headers }).then(function (r) {
      if (!r.ok) throw new Error();
      return r.json();
    });
  }

  var unbindBtn = document.getElementById("cloud-unbind-btn");
  if (unbindBtn) {
    // 打开账户页时问一次云端：在手机上解绑了，就重新打开页面，这一块显示"没绑定"
    post(refreshUrl).then(function (res) { if (res.bound === false) location.reload(); }).catch(function () {});
    var unbindDialog = document.getElementById("cloud-unbind-dialog");
    unbindBtn.addEventListener("click", function () { unbindDialog.showModal(); });
    unbindDialog.querySelector("[data-cloud-close]").addEventListener("click", function () { unbindDialog.close(); });
  }

  var bindBtn = document.getElementById("cloud-bind-btn");
  var dialog = document.getElementById("cloud-bind-dialog");
  if (!bindBtn || !dialog) return;
  var qrBox = document.getElementById("cloud-qr"), wait = document.getElementById("cloud-wait");
  var countdown = document.getElementById("cloud-countdown"), error = document.getElementById("cloud-error");
  var status = document.getElementById("cloud-status"), closeBtn = dialog.querySelector("[data-cloud-close]");
  var title = document.getElementById("h-cloud-bind");
  var pollTimer = null, tickTimer = null, endAt = 0, bound = false, run = 0;

  function say(text) { status.textContent = text; }
  function step(name, actions) {
    dialog.querySelectorAll("[data-step]").forEach(function (el) { el.hidden = el.dataset.step !== name; });
    dialog.querySelectorAll("[data-cloud-action]").forEach(function (el) {
      el.hidden = (actions || []).indexOf(el.dataset.cloudAction) < 0;
    });
    closeBtn.textContent = name === "qr" || name === "expired" ? "取消" : "以后再说";
    closeBtn.hidden = name === "done";
  }
  function stop() { clearTimeout(pollTimer); clearInterval(tickTimer); run += 1; }
  function fail(message) { error.textContent = message; error.hidden = false; }

  function tick() {
    var left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    countdown.textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
    if (left === 0) {
      stop();
      step("expired", ["retry"]);
      say("二维码过期了，可以重新获取");
    }
  }
  function poll(mine) {
    pollTimer = setTimeout(function () {
      post(checkUrl).then(function (res) {
        if (mine !== run) return;
        if (!res.ok) { fail(res.error + "，正在重试…"); return poll(mine); }
        error.hidden = true;
        if (!res.bound) return poll(mine);
        stop();
        bound = true;
        if (res.old_count) {
          document.getElementById("cloud-old-count").textContent = res.old_count;
          step("old", ["old-no", "old-yes"]);
          say("绑定成功。绑定前记录的 " + res.old_count + " 局要不要也传上去？");
        } else {
          step("done", ["done"]);
          say("绑定成功");
        }
      }).catch(function () {
        if (mine !== run) return;
        fail("连不上 Evo，正在重试…");
        poll(mine);
      });
    }, 2000);
  }
  function start() {
    stop();
    var mine = run;
    step("qr", []);
    title.textContent = "绑定微信";
    dialog.querySelectorAll("[data-howto]").forEach(function (el) { el.hidden = true; });
    qrBox.innerHTML = '<span class="cloud-qr-wait">正在生成二维码…</span>';
    wait.hidden = true;
    error.hidden = true;
    post(bindUrl).then(function (res) {
      if (mine !== run) return;
      if (!res.ok) {
        qrBox.innerHTML = '<span class="cloud-qr-wait">没有生成二维码</span>';
        fail(res.error);
        step("qr", ["retry"]);
        return;
      }
      if (res.image) {
        var img = document.createElement("img");
        img.src = "data:image/png;base64," + res.image;
        img.alt = "小程序码，用微信扫一扫";
        qrBox.replaceChildren(img);
      } else {
        qrBox.innerHTML = res.svg;
      }
      title.textContent = res.image ? "用微信扫一扫绑定" : "在「" + miniName + "」里扫码绑定";
      dialog.querySelectorAll("[data-howto]").forEach(function (el) {
        el.hidden = el.dataset.howto !== (res.image ? "wxcode" : "qr");
      });
      endAt = Date.now() + res.expires_in * 1000;
      wait.hidden = false;
      tick();
      tickTimer = setInterval(tick, 1000);
      say(res.image ? "小程序码已生成，5 分钟内有效。用微信扫一扫"
        : "二维码已生成，5 分钟内有效。要在小程序「" + miniName + "」里点扫码绑定，微信的扫一扫扫不了");
      poll(mine);
    }).catch(function () {
      if (mine !== run) return;
      qrBox.innerHTML = '<span class="cloud-qr-wait">没有生成二维码</span>';
      fail("连不上 Evo，请稍后再试");
      step("qr", ["retry"]);
    });
  }
  function answer(upload) {
    post(oldUrl, { upload: upload ? "1" : "0" }).finally(function () { location.reload(); });
  }

  bindBtn.addEventListener("click", function () {
    dialog.showModal();
    document.getElementById("h-cloud-bind").focus();
    start();
  });
  dialog.addEventListener("close", function () {
    stop();
    if (bound) location.reload();  // 绑定成功：重新打开页面，这一块显示"已绑定"
  });
  closeBtn.addEventListener("click", function () { dialog.close(); });
  dialog.querySelector('[data-cloud-action="retry"]').addEventListener("click", start);
  dialog.querySelector('[data-cloud-action="old-no"]').addEventListener("click", function () { answer(false); });
  dialog.querySelector('[data-cloud-action="old-yes"]').addEventListener("click", function () { answer(true); });
  dialog.querySelector('[data-cloud-action="done"]').addEventListener("click", function () { dialog.close(); });
})();
