// 账户页脚本（从 account.html 外置）
(function () {
  var cfgEl = document.getElementById("evo-account-cfg");
  var cfg = {};
  if (cfgEl) {
    try { cfg = JSON.parse(cfgEl.textContent || "{}") || {}; } catch (e) {}
  }
  var token = cfg.token || "";
  var urls = cfg.urls || {};

  // 用脚本提交（带口令），回 {ok, text, ...}；出错时 text 是给玩家看的一句话
  function post(url, fields) {
    var body = fields instanceof FormData ? fields : new FormData();
    if (!(fields instanceof FormData)) Object.keys(fields || {}).forEach(function (k) { body.append(k, fields[k]); });
    body.append("token", token);
    return fetch(url, { method: "POST", body: body, headers: { "X-Evo-Fetch": "1" } }).then(function (r) {
      return r.json().catch(function () {
        return { ok: false, text: r.status === 403 ? "Evo 重新打开过，请刷新这一页再试" : "Evo 没有回答" };
      });
    }, function () { return { ok: false, text: "Evo 没有回答" }; });
  }
  function say(el, text, error) {
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("update-error", !!error);
    el.setAttribute("role", error ? "alert" : "status");
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label || "请稍候…"; }
    else if (btn.dataset.label) btn.textContent = btn.dataset.label;
    btn.disabled = on;
    btn.setAttribute("aria-busy", on ? "true" : "false");
  }
  function dialog(id, opener) {
    var d = document.getElementById(id);
    if (!d) return null;
    d.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", function () { d.close(); }); });
    d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    d.addEventListener("close", function () { if (opener) opener.focus(); });
    return d;
  }
  function countdown(btn, seconds, label) {
    clearInterval(btn._timer);
    var left = seconds;
    btn.disabled = true;
    function tick() {
      if (left <= 0) { clearInterval(btn._timer); btn.disabled = false; btn.textContent = label; return; }
      btn.textContent = label + "（" + left + " 秒）";
      left -= 1;
    }
    tick();
    btn._timer = setInterval(tick, 1000);
  }

  // ---------- 登录：填邮箱发验证码 → 填验证码 ----------
  var emailForm = document.getElementById("login-email"), codeForm = document.getElementById("login-code");
  if (emailForm) {
    var emailInput = document.getElementById("acct-email"), codeInput = document.getElementById("acct-code");
    var resend = document.getElementById("code-resend"), emailStatus = document.getElementById("email-status");
    function sendCode(btn, status) {
      var email = emailInput.value.trim();
      if (!email) { say(status, "先填邮箱", true); emailInput.focus(); return; }
      busy(btn, true, "正在发送…");
      post(urls.sendCode, { email: email }).then(function (d) {
        busy(btn, false);
        if (!d.ok) { say(status, d.text, true); return; }
        emailForm.hidden = true;
        codeForm.hidden = false;
        document.getElementById("code-sent").textContent = "已发到 " + email + "，10 分钟内有效。没收到的话看看垃圾邮件";
        say(document.getElementById("code-status"), "");
        countdown(resend, d.wait || 60, "重新发送");
        codeInput.value = "";
        codeInput.focus();
      });
    }
    emailForm.addEventListener("submit", function (e) { e.preventDefault(); sendCode(emailForm.querySelector("button[type=submit]"), emailStatus); });
    resend.addEventListener("click", function () { sendCode(resend, document.getElementById("code-status")); });
    document.getElementById("code-back").addEventListener("click", function () {
      codeForm.hidden = true;
      emailForm.hidden = false;
      say(emailStatus, "不用密码，每次用邮箱收验证码登录；第一次登录就是注册");
      emailInput.focus();
    });
    codeForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = codeForm.querySelector("button[type=submit]"), status = document.getElementById("code-status");
      if (!/^\d{6}$/.test(codeInput.value.trim())) { say(status, "验证码是 6 位数字", true); codeInput.focus(); return; }
      busy(btn, true, "正在登录…");
      post(urls.login, { email: emailInput.value.trim(), code: codeInput.value.trim() }).then(function (d) {
        if (d.ok) { location.reload(); return; }
        busy(btn, false);
        say(status, d.text, true);
        codeInput.select();
      });
    });
  }

  // ---------- 昵称：改了"保存"才亮，点了先确认（30 天只能改一次） ----------
  var nickForm = document.getElementById("nick-form"), nickInput = document.getElementById("acct-nick"),
      nickSave = document.getElementById("nick-save"), nickDialog = dialog("nick-dialog", nickSave);
  if (nickForm && nickSave && nickDialog) {
    var nickNow = nickInput.value;
    var cleanNick = function () { return nickInput.value.split(/\s+/).filter(Boolean).join(" "); };
    nickInput.addEventListener("input", function () {
      nickSave.disabled = !cleanNick() || cleanNick() === nickNow;
      say(document.getElementById("nick-status"), "");
    });
    nickForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (nickSave.disabled) return;
      var until = new Date(Date.now() + 30 * 24 * 3600 * 1000);
      document.getElementById("nick-new").textContent = cleanNick();
      document.getElementById("nick-until").textContent = (until.getMonth() + 1) + "月" + until.getDate() + "日";
      nickDialog.showModal();
      document.getElementById("h-nick").focus();
    });
    document.getElementById("nick-ok").addEventListener("click", function () {
      var ok = this;
      busy(ok, true, "正在保存…");
      post(nickForm.action, { nickname: cleanNick() }).then(function (d) {
        if (d.ok) { location.reload(); return; }
        busy(ok, false);
        nickDialog.close();
        say(document.getElementById("nick-status"), d.text, true);
      });
    });
  }

  // ---------- 打开页面以后向服务器核对一次（别处改了昵称、邮箱，或者注销了：重新打开这一页） ----------
  if (cfg.signedIn && urls.refresh) {
    post(urls.refresh, {}).then(function (d) { if (d.ok && d.changed) location.reload(); });
  }

  var syncBtn = document.getElementById("match-sync-toggle");
  if (syncBtn) syncBtn.addEventListener("click", function () {
    var enabled = syncBtn.getAttribute("aria-pressed") !== "true";
    busy(syncBtn, true);
    post(urls.phoneSync, { enabled: enabled ? "1" : "0" }).then(function (d) {
      busy(syncBtn, false);
      if (d.ok) {
        syncBtn.setAttribute("aria-pressed", String(enabled));
        syncBtn.textContent = enabled ? "暂停同步" : "开启同步";
      }
      say(document.getElementById("match-sync-status"), d.text, !d.ok);
    });
  });

  // ---------- 云备份 ----------
  var backupBtn = document.getElementById("backup-now");
  if (backupBtn) backupBtn.addEventListener("click", function () {
    var status = document.getElementById("backup-status");
    busy(backupBtn, true, "正在备份…");
    say(status, "");
    post(urls.backup, {}).then(function (d) {
      if (d.ok) { location.reload(); return; }
      busy(backupBtn, false);
      say(status, d.text, true);
    });
  });

  var restoreOpen = document.getElementById("restore-open"), restoreDialog = dialog("restore-dialog", restoreOpen);
  if (restoreOpen) {
    var list = document.getElementById("restore-list"), restoreOk = document.getElementById("restore-ok");
    var mergeOk = document.getElementById("merge-ok"), restoreStatus = document.getElementById("restore-status");
    function ready(on) { restoreOk.disabled = !on; mergeOk.disabled = !on; }
    restoreOpen.addEventListener("click", function () {
      list.textContent = "";
      ready(false);
      say(restoreStatus, "正在问云端…");
      restoreDialog.showModal();
      document.getElementById("h-restore").focus();
      fetch(urls.backups, { headers: { "X-Evo-Fetch": "1" } }).then(function (r) { return r.json(); })
        .catch(function () { return { ok: false, text: "Evo 没有回答" }; })
        .then(function (d) {
          if (!d.ok) { say(restoreStatus, d.text, true); return; }
          if (!d.backups.length) { say(restoreStatus, "云端还没有备份：在有战绩的电脑上登录、点\"立即备份\""); return; }
          say(restoreStatus, "选一份，再选合并进来还是整份换成它");
          d.backups.forEach(function (b, i) {
            var li = document.createElement("li"), label = document.createElement("label");
            label.className = "restore-item";
            var input = document.createElement("input");
            input.type = "radio";
            input.name = "restore";
            input.value = b.device + "|" + b.day;
            input.addEventListener("change", function () { ready(true); });
            var main = document.createElement("span");
            main.className = "restore-main";
            var title = document.createElement("span");
            title.className = "restore-label";
            title.textContent = (b.label || "电脑") + (b.mine ? "（这台电脑）" : "");
            var desc = document.createElement("span");
            desc.className = "setting-desc";
            desc.style.display = "block";
            var when = b.at ? new Date(b.at).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : b.day;
            desc.textContent = when + " · " + (b.matches == null ? "?" : b.matches) + " 局 · " + b.size_text + (b.version ? " · Evo " + b.version : "");
            main.appendChild(title);
            main.appendChild(desc);
            label.appendChild(input);
            label.appendChild(main);
            li.appendChild(label);
            list.appendChild(li);
            if (i === 0) { input.checked = true; ready(true); }
          });
        });
    });
    // 合并进来（cloud_backup.merge）/ 整份换成这份（cloud_backup.restore）：换掉本机已有的战绩之前再确认一次
    [mergeOk, restoreOk].forEach(function (btn) {
      btn.addEventListener("click", function () {
        var picked = list.querySelector("input:checked");
        if (!picked) return;
        var merging = btn.dataset.way === "merge", total = Number(cfg.total) || 0;
        if (!merging && total > 0 && !confirm("整份换成这份备份吗？这台电脑现在的 " + total + " 局会被换掉（换之前先另存一份）。")) return;
        var parts = picked.value.split("|"), other = merging ? restoreOk : mergeOk;
        other.disabled = true;
        busy(btn, true, merging ? "正在合并…" : "正在恢复…");
        say(restoreStatus, merging ? "正在下载、核对、合并…" : "正在下载、核对、恢复…");
        post(merging ? urls.merge : urls.restore, { device: parts[0], day: parts[1] }).then(function (d) {
          if (d.ok) { location.reload(); return; }
          busy(btn, false);
          other.disabled = false;
          say(restoreStatus, d.text, true);
        });
      });
    });
  }

  // ---------- 换邮箱 ----------
  var emailOpen = document.getElementById("email-open"), emailDialog = dialog("email-dialog", emailOpen);
  if (emailOpen) {
    var newEmail = document.getElementById("new-email"), newCode = document.getElementById("new-code");
    var sendNew = document.getElementById("new-email-send"), okNew = document.getElementById("new-email-ok");
    var emailDialogStatus = document.getElementById("email-dialog-status");
    emailOpen.addEventListener("click", function () {
      say(emailDialogStatus, "");
      emailDialog.showModal();
      newEmail.focus();
    });
    sendNew.addEventListener("click", function () {
      if (!newEmail.value.trim()) { say(emailDialogStatus, "先填新邮箱", true); newEmail.focus(); return; }
      busy(sendNew, true, "正在发送…");
      post(urls.emailCode, { email: newEmail.value.trim() }).then(function (d) {
        busy(sendNew, false);
        if (!d.ok) { say(emailDialogStatus, d.text, true); return; }
        document.getElementById("new-code-row").hidden = false;
        okNew.disabled = false;
        say(emailDialogStatus, "验证码发到了新邮箱，10 分钟内有效");
        countdown(sendNew, d.wait || 60, "重新发送");
        newCode.focus();
      });
    });
    document.getElementById("email-form").addEventListener("submit", function (e) {
      e.preventDefault();
      busy(okNew, true, "正在换…");
      post(urls.changeEmail, { email: newEmail.value.trim(), code: newCode.value.trim() }).then(function (d) {
        if (d.ok) { location.reload(); return; }
        busy(okNew, false);
        say(emailDialogStatus, d.text, true);
      });
    });
  }

  // ---------- 注销 ----------
  var deleteOpen = document.getElementById("delete-open"), deleteDialog = dialog("delete-dialog", deleteOpen);
  if (deleteOpen) {
    deleteOpen.addEventListener("click", function () { say(document.getElementById("delete-status"), ""); deleteDialog.showModal(); document.getElementById("h-delete").focus(); });
    document.getElementById("delete-ok").addEventListener("click", function () {
      var btn = this;
      busy(btn, true, "正在注销…");
      post(urls.deleteAccount, {}).then(function (d) {
        if (d.ok) { location.reload(); return; }
        busy(btn, false);
        say(document.getElementById("delete-status"), d.text, true);
      });
    });
  }

  // ---------- 换头像：点一个就换好；关掉弹窗时重新打开这一页（侧边栏、菜单的头像跟着变） ----------
  var avOpen = document.getElementById("av-open"), avDialog = dialog("av-dialog", avOpen);
  if (avOpen) {
    var changed = false, preview = document.getElementById("av-preview");
    var colors = document.getElementById("av-colors"), hint = document.getElementById("av-hint"), avStatus = document.getElementById("av-status");
    avOpen.addEventListener("click", function () { avDialog.showModal(); document.getElementById("h-av").focus(); });
    document.getElementById("av-close").addEventListener("click", function () { avDialog.close(); });
    avDialog.addEventListener("close", function () { if (changed) location.reload(); });
    function showPick(pick) {
      avDialog.querySelectorAll(".av-pick[role=radio]").forEach(function (b) { b.setAttribute("aria-checked", b === pick ? "true" : "false"); });
      var src = pick.querySelector(".avatar"), target = preview.querySelector(".avatar");
      target.className = "avatar lg" + Array.prototype.filter.call(src.classList, function (c) { return c.indexOf("is-") === 0; })
        .map(function (c) { return " " + c; }).join("");
      target.innerHTML = src.innerHTML;
      var fixed = pick.dataset.kind === "rank" || pick.dataset.kind === "photo";
      colors.hidden = fixed;
      hint.hidden = !fixed;
    }
    avDialog.addEventListener("click", function (e) {
      var pick = e.target.closest(".av-pick[role=radio]");
      if (pick) {
        post(urls.setAvatar, { kind: pick.dataset.kind, value: pick.dataset.value || "" }).then(function (d) {
          if (!d.ok) { say(avStatus, d.text || "没换成", true); return; }
          changed = true;
          showPick(pick);
        });
        return;
      }
      var sw = e.target.closest(".av-swatch");
      if (sw) {
        post(urls.setAvatar, { color: sw.dataset.avcolor }).then(function (d) {
          if (!d.ok) return;
          changed = true;
          colors.querySelectorAll(".av-swatch").forEach(function (b) { b.setAttribute("aria-checked", b === sw ? "true" : "false"); });
          avDialog.dataset.avcolor = sw.dataset.avcolor;
          preview.querySelector(".avatar").dataset.avcolor = sw.dataset.avcolor;
        });
      }
    });
    document.getElementById("av-file").addEventListener("change", function () {
      var file = this.files[0];
      if (!file) return;
      var data = new FormData();
      data.append("photo", file);
      say(avStatus, "正在处理…");
      post(urls.uploadPhoto, data).then(function (d) {
        if (!d.ok) { say(avStatus, d.text, true); return; }
        changed = true;
        avDialog.close();
      });
      this.value = "";
    });
  }

  // ---------- 删除一个游戏账号：选了才能点；确认框写清楚删谁、几局 ----------
  var delForm = document.getElementById("delete-account-form");
  if (delForm) {
    var select = document.getElementById("delete-account-select"), delBtn = document.getElementById("delete-account-btn");
    function sync() { delBtn.disabled = !select.value; }
    select.addEventListener("change", sync);
    sync();
    delForm.addEventListener("submit", function (e) {
      var opt = select.options[select.selectedIndex];
      if (!select.value || !confirm("确定删除游戏账号 " + opt.dataset.name + " 的全部记录吗？\n"
          + opt.dataset.games + " 局战绩（连同队友、武器）、大厅段位、历史赛季数据、开箱记录和初始包数都会删掉。\n"
          + "删除前会自动备份数据库。该账号独有的开箱凭证"
          + (cfg.deleteShotsHint || "") + "删后无法恢复。")) {
        e.preventDefault();
        return;
      }
      delBtn.disabled = true;
      delBtn.setAttribute("aria-busy", "true");
      delBtn.textContent = "正在删除…";
    });
  }
})();
