  (function () {
    var cfg = JSON.parse(document.getElementById("rec-data").textContent);
    var dialog = document.getElementById("rec-dialog"), form = document.getElementById("rec-form");
    var urlIn = document.getElementById("rec-url"), reasonIn = document.getElementById("rec-reason");
    var names = {};
    cfg.platforms.forEach(function (p) { names[p[0]] = p[1]; });
    var busy = false, opener = null;
    // 挑出网址：同 recommend.py 的 find_link（App 分享复制的是一段话，网址在中间）
    var STOP = "\\s\"'<>，。！？、；：（）【】《》「」";
    var LINK = new RegExp("https?://[^" + STOP + "]+", "i");
    var BARE = new RegExp("(?<![\\w.])(?:[a-z0-9-]+\\.)+(?:com|tv)(?:/[^" + STOP + "]*)?", "i");
    function findLink(text) {
      text = (text || "").trim();
      var m = text.match(LINK), link = m ? m[0] : null;
      if (!link) {
        var b = text.match(BARE);
        if (!b) return null;
        link = "https://" + b[0];
      }
      link = link.replace(/[.,;:!?)\]}…]+$/, "");
      return link.length <= cfg.url_max ? link : null;
    }
    function linkPlatform(link) {
      var host;
      try { host = new URL(link).hostname.toLowerCase(); } catch (e) { return null; }
      for (var key in cfg.hosts) {
        var rule = cfg.hosts[key];
        if ((rule.exact || []).indexOf(host) >= 0) return key;
        if ((rule.domain || []).some(function (d) { return host === d || host.slice(-d.length - 1) === "." + d; })) return key;
      }
      return null;
    }
    function checked(name) {
      var el = form.querySelector("input[name=" + name + "]:checked");
      return el ? el.value : "";
    }
    function step(name, focus) {
      dialog.querySelectorAll("[data-rec-step]").forEach(function (el) { el.hidden = el.dataset.recStep !== name; });
      (focus || document.getElementById("h-rec-dialog")).focus();
    }
    var FIELDS = { url: urlIn, platform: null, reason: reasonIn, kind: null, form: null };
    function fieldError(field, text) {
      var el = document.getElementById("rec-" + (FIELDS.hasOwnProperty(field) && field !== "kind" ? field : "form") + "-err");
      el.textContent = text || "";
      var input = FIELDS[field];
      if (input) input.setAttribute("aria-invalid", text ? "true" : "false");
    }
    function clearErrors() { ["url", "platform", "reason", "form"].forEach(function (f) { fieldError(f); }); }
    function counter() {
      document.getElementById("rec-reason-n").textContent = Array.from(reasonIn.value).length + "/" + cfg.reason_max;
    }
    // 地址的问题：返回 [格子, 话]，没问题返回 null
    function urlProblem() {
      if (!urlIn.value.trim()) return ["url", "贴一个直播间地址"];
      var link = findLink(urlIn.value), found = link && linkPlatform(link);
      if (!found) return ["url", "认不出这个地址：要斗鱼、虎牙、B站、抖音或 Twitch 的直播间地址"];
      var platform = checked("platform");
      if (!platform) return ["platform", "选一下在哪个平台直播"];
      if (platform !== found) return ["platform", "这是" + names[found] + "的地址，平台选的是" + names[platform]];
      return null;
    }
    // 地址一改，照它选好平台
    urlIn.addEventListener("input", function () {
      var link = findLink(urlIn.value), found = link && linkPlatform(link);
      if (found) {
        form.querySelector('input[name=platform][value="' + found + '"]').checked = true;
        fieldError("url"); fieldError("platform");
      }
    });
    urlIn.addEventListener("blur", function () {
      var p = urlIn.value.trim() ? urlProblem() : null;
      if (p && p[0] === "url") fieldError("url", p[1]);
    });
    form.querySelectorAll("input[name=platform]").forEach(function (r) {
      r.addEventListener("change", function () {
        var p = urlProblem();
        fieldError("platform", p && p[0] === "platform" ? p[1] : "");
      });
    });
    reasonIn.addEventListener("input", function () { counter(); if (reasonIn.value.trim()) fieldError("reason"); });

    function open(e) {
      opener = e.currentTarget;
      clearErrors();
      counter();
      step("form");
      dialog.showModal();
      urlIn.focus();
    }
    function close() { if (!busy) dialog.close(); }
    document.querySelectorAll("[data-recommend]").forEach(function (b) { b.addEventListener("click", open); });
    dialog.querySelectorAll("[data-rec-close]").forEach(function (b) { b.addEventListener("click", close); });
    dialog.addEventListener("cancel", function (e) { if (busy) e.preventDefault(); });  // 正在提交时按 Esc 不关
    dialog.addEventListener("click", function (e) { if (e.target === dialog) close(); });
    dialog.addEventListener("close", function () {
      if (!document.getElementById("rec-ok").closest("[hidden]")) {  // 提交成功以后关掉：下次打开是空的表单
        form.reset();
        step("form");
      }
      if (opener && document.contains(opener)) opener.focus();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      clearErrors();
      var p = urlProblem();
      if (p) { fieldError(p[0], p[1]); (p[0] === "url" ? urlIn : form.querySelector("input[name=platform]")).focus(); return; }
      if (!reasonIn.value.trim()) { fieldError("reason", "写一句推荐理由"); reasonIn.focus(); return; }
      busy = true;
      step("busy");
      var body = new URLSearchParams({ token: cfg.token, url: urlIn.value, kind: checked("kind"), platform: checked("platform"), reason: reasonIn.value });
      fetch(cfg.url, { method: "POST", body: body }).then(function (r) { return r.json(); })
        .catch(function () { return { ok: false, error: "Evo 的后台没有回答" }; })
        .then(function (res) {
          busy = false;
          if (res.ok) { step("done", document.getElementById("rec-ok")); return; }
          var field = res.field && FIELDS.hasOwnProperty(res.field) ? res.field : "form";
          step("form");
          fieldError(field, field === "form" ? "没提交上：" + res.error : res.error);
          (FIELDS[field] || form.querySelector("button[type=submit]")).focus();
        });
    });
  })();
