// 反馈页脚本（从 feedback.html 外置）
(function () {
  var cfgEl = document.getElementById("evo-feedback-cfg");
  var cfg = {};
  if (cfgEl) {
    try { cfg = JSON.parse(cfgEl.textContent || "{}") || {}; } catch (e) {}
  }
  var TOKEN = cfg.token || "";
  var URLS = cfg.urls || {};
  var KINDS = cfg.kinds || {}, STATUSES = cfg.statuses || {};
  var QQ_GROUP = cfg.qqGroup || "", TITLE_MIN = Number(cfg.titleMin) || 2;
  var OPEN = { open: 1, doing: 1 };
  var PLACEHOLDER = { bug: "什么时候出现的、怎么操作的、看到了什么。比如：昨晚 10 点那局排位打完，录像页里那局没有声音",
                      idea: "想要什么功能、用来做什么", other: "想说的话" };

  var list = document.getElementById("fb-list"), countEl = document.getElementById("fb-count");
  var state = document.getElementById("fb-state"), tpl = document.getElementById("fb-item-tpl");
  var qInput = document.getElementById("fb-q"), filterSel = document.getElementById("fb-filter");
  var data = null;  // {posts, voted, mine, reported}
  var voted = {}, mine = {}, reported = {};
  var view = { sort: "hot", kind: "", status: "", q: "" };

  // ---------- 网址里的排法、筛选 ----------
  (function () {
    var p = new URLSearchParams(location.search);
    if (p.get("sort") === "new") view.sort = "new";
    if (KINDS[p.get("kind")]) view.kind = p.get("kind");
    if (["open", "closed", "mine", "voted"].indexOf(p.get("status")) >= 0) view.status = p.get("status");
    view.q = (p.get("q") || "").slice(0, 40);
  })();
  function saveView() {
    var p = new URLSearchParams();
    if (view.sort !== "hot") p.set("sort", view.sort);
    if (view.kind) p.set("kind", view.kind);
    if (view.status) p.set("status", view.status);
    if (view.q) p.set("q", view.q);
    var s = p.toString();
    history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash);
  }
  function syncControls() {
    document.querySelectorAll("[data-sort]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.sort === view.sort)); });
    document.querySelectorAll("[data-kind]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.kind === view.kind)); });
    filterSel.value = view.status;
    if (qInput.value !== view.q) qInput.value = view.q;
  }

  // ---------- 小工具 ----------
  function post(url, fields) {
    var body = new FormData();
    body.append("token", TOKEN);
    Object.keys(fields).forEach(function (k) { body.append(k, fields[k]); });
    return fetch(url, { method: "POST", body: body }).then(function (r) { return r.json(); });
  }
  var msgTimer = null;
  function say(text) {
    var box = document.getElementById("fb-msg");
    document.getElementById("fb-msg-text").textContent = text;
    box.hidden = false;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(function () { box.hidden = true; }, 5000);
  }
  function ago(iso) {
    var t = Date.parse(iso);
    if (!t) return "";
    var m = Math.floor((Date.now() - t) / 60000);
    if (m < 2) return "刚刚";
    if (m < 60) return m + " 分钟前";
    if (m < 48 * 60) return Math.floor(m / 60) + " 小时前";
    if (m < 30 * 1440) return Math.floor(m / 1440) + " 天前";
    var d = new Date(t);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function setOf(arr) { var o = {}; (arr || []).forEach(function (n) { o[n] = true; }); return o; }

  // ---------- 画列表 ----------
  function matches(p) {
    if (view.kind && p.kind !== view.kind) return false;
    if (view.status === "open" && !OPEN[p.status]) return false;
    if (view.status === "closed" && OPEN[p.status]) return false;
    if (view.status === "mine" && !mine[p.n]) return false;
    if (view.status === "voted" && !voted[p.n]) return false;
    var q = view.q.trim().toLowerCase();
    if (q) {
      if (/^#?\d+$/.test(q)) return String(p.n) === q.replace("#", "");
      return (p.title + "\n" + p.body).toLowerCase().indexOf(q) >= 0;
    }
    return true;
  }
  function ordered(posts) {
    var out = posts.slice();
    if (view.sort === "new") return out.sort(function (a, b) { return b.n - a.n; });
    return out.sort(function (a, b) {  // 最热：没解决的在前，再按顶的人数，一样多的新的在前
      var oa = OPEN[a.status] ? 0 : 1, ob = OPEN[b.status] ? 0 : 1;
      return oa - ob || b.votes - a.votes || b.n - a.n;
    });
  }
  function fillItem(li, p) {
    li.id = "fb-" + p.n;
    li.dataset.n = p.n;
    li.classList.toggle("fb-closed", !OPEN[p.status]);
    var vote = li.querySelector(".fb-vote");
    vote.setAttribute("aria-pressed", String(!!voted[p.n]));
    vote.setAttribute("aria-label", (voted[p.n] ? "取消顶" : "顶") + "第 " + p.n + " 条（现在 " + p.votes + " 人顶了）");
    vote.title = voted[p.n] ? "已经顶了，再点一次取消" : "顶一下";
    li.querySelector(".fb-vote-n").textContent = p.votes;
    var kind = li.querySelector(".fb-kind");
    kind.textContent = KINDS[p.kind];
    kind.className = "fb-kind fb-kind-" + p.kind;
    var st = li.querySelector(".fb-status");
    st.textContent = STATUSES[p.status];
    st.className = "fb-status fb-st-" + p.status;
    li.querySelector(".fb-mine").hidden = !mine[p.n];
    li.querySelector(".fb-title").textContent = p.title;
    var body = li.querySelector(".fb-body");
    body.textContent = p.body;
    body.hidden = !p.body;
    var dup = li.querySelector(".fb-dup");
    dup.hidden = !(p.status === "duplicate" && p.dup);
    if (!dup.hidden) {
      var link = li.querySelector(".fb-dup-link");
      link.textContent = "#" + p.dup;
      link.href = "#fb-" + p.dup;
      link.dataset.jump = p.dup;
    }
    var reply = li.querySelector(".fb-reply");
    reply.hidden = !p.reply;
    if (p.reply) {
      li.querySelector(".fb-reply-who").textContent = "开发者" + (p.reply_by ? " · " + p.reply_by : "") + " 回复";
      li.querySelector(".fb-reply-at").textContent = p.replied_at ? " · " + ago(p.replied_at) : "";
      li.querySelector(".fb-reply-text").textContent = p.reply;
    }
    li.querySelector(".fb-n").textContent = "#" + p.n;
    li.querySelector(".fb-meta-text").textContent = (p.version ? "· Evo " + p.version + " " : "") + "· " + ago(p.at);
    li.querySelector(".fb-report").hidden = !!mine[p.n] || !!reported[p.n];
    li.querySelector(".fb-reported").hidden = !!mine[p.n] || !reported[p.n];
    li.querySelector(".fb-delete").hidden = !mine[p.n];
  }
  function showState(title, text, button, action) {
    state.hidden = false;
    document.getElementById("fb-state-title").textContent = title;
    document.getElementById("fb-state-text").textContent = text;
    var btn = document.getElementById("fb-state-btn");
    btn.hidden = !button;
    btn.textContent = button || "";
    btn.onclick = action || null;
  }
  function render() {
    list.setAttribute("aria-busy", "false");
    document.getElementById("fb-loading").textContent = "";
    var shown = ordered(data.posts.filter(matches));
    list.textContent = "";
    shown.forEach(function (p) {
      var li = tpl.content.firstElementChild.cloneNode(true);
      fillItem(li, p);
      list.appendChild(li);
    });
    // 内容超过 5 行的先收起来，给"展开全文"
    shown.length && requestAnimationFrame(function () {
      list.querySelectorAll(".fb-body:not([hidden])").forEach(function (b) {
        b.classList.add("fb-clamp");
        var more = b.parentNode.querySelector(".fb-more");
        more.hidden = b.scrollHeight <= b.clientHeight + 2;
        if (more.hidden) b.classList.remove("fb-clamp");
      });
    });
    var filtered = view.kind || view.status || view.q.trim();
    countEl.textContent = data.posts.length ? (filtered ? "找到 " + shown.length + " 条（共 " + data.posts.length + " 条）" : "共 " + data.posts.length + " 条") : "";
    state.hidden = true;
    if (!data.posts.length) showState("还没有人发过反馈", "遇到问题、想要什么功能，发第一条吧。", "发反馈", openDialog);
    else if (!shown.length) showState("没有找到符合的反馈", "换个词，或者看看全部。", "看全部", function () {
      view.kind = ""; view.status = ""; view.q = ""; syncControls(); saveView(); render();
    });
  }
  function load(force, then) {
    return fetch(URLS.list + (force ? "?force=1&t=" + encodeURIComponent(TOKEN) : "")).then(function (r) { return r.json(); }).then(function (res) {
      if (!res.ok) throw res;
      data = res;
      voted = setOf(res.voted); mine = setOf(res.mine); reported = setOf(res.reported);
      render();
      if (then) then();
    }).catch(function (err) {
      list.setAttribute("aria-busy", "false");
      list.textContent = "";
      countEl.textContent = "";
      document.getElementById("fb-loading").textContent = "";
      var reason = err && err.error ? err.error : "Evo 的后台没有回答";
      showState(err && err.offline ? "连不上反馈版的服务器" : "反馈没有读到",
                reason + "。" + (err && err.offline ? "有的网络连不上它，" : "") + "可以过一会儿再试，或者加 QQ 群 " + QQ_GROUP + " 反馈。", "再试一次", function () {
        state.hidden = true;
        load(true);
      });
    });
  }
  function jump(n) {
    var li = document.getElementById("fb-" + n);
    if (!li && data && data.posts.some(function (p) { return p.n === n; })) {  // 被筛掉了：先看全部
      view.kind = ""; view.status = ""; view.q = ""; syncControls(); saveView(); render();
      li = document.getElementById("fb-" + n);
    }
    if (!li) return say("第 " + n + " 条不在列表里了（可能被删了）");
    li.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    li.classList.remove("fb-flash");
    void li.offsetWidth;
    li.classList.add("fb-flash");
    li.querySelector(".fb-vote").focus({ preventScroll: true });
  }

  // ---------- 列表上的按钮 ----------
  list.addEventListener("click", function (e) {
    var li = e.target.closest(".fb-item");
    if (!li || !data) return;
    var n = Number(li.dataset.n), p = data.posts.filter(function (x) { return x.n === n; })[0];
    if (!p) return;
    var link = e.target.closest(".fb-dup-link");
    if (link) { e.preventDefault(); return jump(Number(link.dataset.jump)); }
    if (e.target.closest(".fb-more")) {
      var b = li.querySelector(".fb-body"), more = li.querySelector(".fb-more");
      var open = b.classList.toggle("fb-clamp") === false;
      more.textContent = open ? "收起" : "展开全文";
      more.setAttribute("aria-expanded", String(open));
      return;
    }
    if (e.target.closest(".fb-vote")) {
      var on = !voted[n], before = p.votes;
      voted[n] = on; p.votes = Math.max(0, before + (on ? 1 : -1));  // 先变，没成功再改回来
      fillItem(li, p);
      post(URLS.act + "vote", { post: n, on: on ? "1" : "0" }).then(function (res) {
        if (!res.ok) throw res;
        p.votes = res.votes;
        fillItem(li, p);
      }).catch(function (err) {
        voted[n] = !on; p.votes = before;
        fillItem(li, p);
        say((on ? "没顶上：" : "没取消成：") + (err && err.error ? err.error : "Evo 的后台没有回答"));
      });
      return;
    }
    if (e.target.closest(".fb-report")) {
      return ask("举报第 " + n + " 条？", "这是广告、骂人、恶意灌水的内容", "举报", function () {
        return post(URLS.act + "report", { post: n }).then(function (res) {
          if (!res.ok) throw res;
          reported[n] = true;
          fillItem(li, p);
          say("举报了第 " + n + " 条，谢谢");
        });
      });
    }
    if (e.target.closest(".fb-delete")) {
      return ask("删掉你发的第 " + n + " 条？", "删了找不回来，大家的顶也一起没了。", "删除", function () {
        return post(URLS.act + "delete", { post: n }).then(function (res) {
          if (!res.ok) throw res;
          data.posts = data.posts.filter(function (x) { return x.n !== n; });
          delete mine[n];
          render();
          say("删掉了第 " + n + " 条");
        });
      });
    }
  });

  // ---------- 举报、删除前问一句 ----------
  var confirmBox = document.getElementById("fb-confirm"), confirmAction = null, confirmFrom = null;
  function ask(title, text, yes, action) {
    confirmFrom = document.activeElement;
    confirmAction = action;
    document.getElementById("h-fb-confirm").textContent = title;
    document.getElementById("fb-confirm-text").textContent = text;
    confirmBox.querySelector("[data-fb-confirm-yes]").textContent = yes;
    confirmBox.showModal();
    confirmBox.querySelector("[data-fb-confirm-no]").focus();
  }
  confirmBox.querySelector("[data-fb-confirm-no]").addEventListener("click", function () { confirmBox.close(); });
  confirmBox.querySelector("[data-fb-confirm-yes]").addEventListener("click", function () {
    var action = confirmAction;
    confirmBox.close();
    action().catch(function (err) { say("没成功：" + (err && err.error ? err.error : "Evo 的后台没有回答")); });
  });
  confirmBox.addEventListener("click", function (e) { if (e.target === confirmBox) confirmBox.close(); });
  confirmBox.addEventListener("close", function () { if (confirmFrom && document.contains(confirmFrom)) confirmFrom.focus(); });

  // ---------- 排序、筛选、搜索 ----------
  document.querySelectorAll("[data-sort]").forEach(function (b) {
    b.addEventListener("click", function () { view.sort = b.dataset.sort; syncControls(); saveView(); data && render(); });
  });
  document.querySelectorAll("[data-kind]").forEach(function (b) {
    b.addEventListener("click", function () { view.kind = b.dataset.kind; syncControls(); saveView(); data && render(); });
  });
  filterSel.addEventListener("change", function () { view.status = filterSel.value; saveView(); data && render(); });
  var qTimer = null;
  qInput.addEventListener("input", function () {
    clearTimeout(qTimer);
    qTimer = setTimeout(function () { view.q = qInput.value; saveView(); data && render(); }, 200);
  });

  // ---------- 发反馈 ----------
  var dialog = document.getElementById("fb-dialog"), form = document.getElementById("fb-form");
  var titleIn = document.getElementById("fb-title"), bodyIn = document.getElementById("fb-body");
  var contactIn = document.getElementById("fb-contact"), QQ_RE = /^[1-9][0-9]{4,11}$/;
  var logBox = document.getElementById("fb-log"), attach = document.getElementById("fb-attach");
  var busy = false, logCode = null;
  function kind() { return form.querySelector("input[name=kind]:checked").value; }
  function step(name, focus) {
    dialog.querySelectorAll("[data-fb-step]").forEach(function (el) { el.hidden = el.dataset.fbStep !== name; });
    var target = focus && dialog.querySelector(focus);
    (target || document.getElementById("h-fb-dialog")).focus();
  }
  function syncKind() {
    var k = kind();
    attach.hidden = k !== "bug";
    bodyIn.placeholder = PLACEHOLDER[k];
  }
  function counters() {
    document.getElementById("fb-title-n").textContent = titleIn.value.length + "/" + titleIn.maxLength;
    document.getElementById("fb-body-n").textContent = bodyIn.value.length + "/" + bodyIn.maxLength;
  }
  function fieldError(id, text) {
    var el = document.getElementById(id);
    el.textContent = text || "";
    var input = { "fb-title-err": titleIn, "fb-body-err": bodyIn, "fb-contact-err": contactIn }[id] || null;
    if (input) input.setAttribute("aria-invalid", text ? "true" : "false");
  }
  // 标题相近的已有反馈：按两个字两个字地比（中文不用分词），最像的 3 条
  function pairs(s) {
    var t = s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, ""), out = {};
    for (var i = 0; i < t.length - 1; i++) out[t.slice(i, i + 2)] = true;
    return out;
  }
  function similar() {
    var box = document.getElementById("fb-similar"), ul = document.getElementById("fb-similar-list");
    var mineP = pairs(titleIn.value), keys = Object.keys(mineP);
    if (!data || keys.length < 2) { box.hidden = true; return; }
    var found = data.posts.map(function (p) {
      var theirs = pairs(p.title), n = 0, total = Object.keys(theirs).length;
      keys.forEach(function (k) { if (theirs[k]) n++; });
      return { p: p, score: total ? 2 * n / (keys.length + total) : 0 };
    }).filter(function (x) { return x.score >= 0.3; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
    ul.textContent = "";
    found.forEach(function (x) {
      var li = document.createElement("li"), a = document.createElement("a");
      a.href = "#fb-" + x.p.n;
      a.className = "text-link";
      a.textContent = "#" + x.p.n + " " + x.p.title;
      a.addEventListener("click", function (e) { e.preventDefault(); dialog.close(); jump(x.p.n); });
      var meta = document.createElement("span");
      meta.className = "muted";
      meta.textContent = "  " + STATUSES[x.p.status] + " · " + x.p.votes + " 人顶了";
      li.appendChild(a); li.appendChild(meta);
      ul.appendChild(li);
    });
    box.hidden = !found.length;
  }
  function openDialog() {
    fieldError("fb-title-err"); fieldError("fb-body-err"); fieldError("fb-contact-err"); fieldError("fb-form-err");
    syncKind(); counters(); similar();
    step("form");
    dialog.showModal();
    titleIn.focus();
  }
  document.getElementById("fb-new").addEventListener("click", openDialog);
  form.querySelectorAll("input[name=kind]").forEach(function (r) { r.addEventListener("change", syncKind); });
  titleIn.addEventListener("input", function () { counters(); similar(); if (titleIn.value.trim().length >= TITLE_MIN) fieldError("fb-title-err"); });
  bodyIn.addEventListener("input", counters);
  function contactError() {
    var v = contactIn.value.replace(/\s+/g, "");
    return v && !QQ_RE.test(v) ? "QQ 号要写 5–12 位数字" : "";
  }
  contactIn.addEventListener("blur", function () { fieldError("fb-contact-err", contactError()); });
  contactIn.addEventListener("input", function () { if (!contactError()) fieldError("fb-contact-err"); });
  titleIn.addEventListener("blur", function () {
    var n = titleIn.value.trim().length;
    if (n && n < TITLE_MIN) fieldError("fb-title-err", "标题至少 " + TITLE_MIN + " 个字");
  });

  function finish(res) {
    busy = false;
    if (!res.ok) {
      step("form", "#fb-submit");
      fieldError("fb-form-err", "没发出去：" + res.error);
      return;
    }
    titleIn.value = ""; bodyIn.value = ""; contactIn.value = ""; logBox.checked = false; logCode = null;
    dialog.close();
    load(true, function () {
      jump(res.post);
      say("发出去了（第 " + res.post + " 条）" + (res.log ? "，日志也带上了" : ""));
    });
  }
  function send(withLog) {
    var fields = { kind: kind(), title: titleIn.value, body: bodyIn.value, contact: contactIn.value.replace(/\s+/g, "") };
    if (withLog && logCode) fields.log = logCode;
    document.getElementById("fb-busy-text").textContent = "正在发送…";
    step("busy");
    return post(URLS.post, fields).then(finish, function () { finish({ ok: false, error: "Evo 的后台没有回答" }); });
  }
  function sendWithLog() {
    busy = true;
    if (logCode) return send(true);
    document.getElementById("fb-busy-text").textContent = "正在打包日志、发送…";
    step("busy");
    post(URLS.logs, { note: "[反馈] " + titleIn.value + "\n" + bodyIn.value }).then(function (res) {
      if (!res.ok) throw res;
      logCode = res.code;
      return send(true);
    }).catch(function (err) {
      busy = false;
      document.getElementById("fb-logfail-text").textContent = "日志没发出去：" + (err && err.error ? err.error : "Evo 的后台没有回答");
      step("logfail", "[data-fb-nolog]");
    });
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    fieldError("fb-form-err");
    var t = titleIn.value.trim();
    if (t.length < TITLE_MIN) { fieldError("fb-title-err", "标题至少 " + TITLE_MIN + " 个字"); titleIn.focus(); return; }
    var qqError = contactError();
    if (qqError) { fieldError("fb-contact-err", qqError); contactIn.focus(); return; }
    if (kind() === "bug" && logBox.checked) return sendWithLog();
    busy = true;
    send(false);
  });
  dialog.querySelector("[data-fb-retry]").addEventListener("click", sendWithLog);
  dialog.querySelector("[data-fb-nolog]").addEventListener("click", function () { busy = true; send(false); });
  dialog.querySelector("[data-fb-back]").addEventListener("click", function () { step("form", "#fb-submit"); });
  dialog.querySelectorAll("[data-fb-close]").forEach(function (b) { b.addEventListener("click", function () { dialog.close(); }); });
  dialog.addEventListener("cancel", function (e) { if (busy) e.preventDefault(); });  // 正在发送时按 Esc 不关
  dialog.addEventListener("click", function (e) { if (e.target === dialog && !busy) dialog.close(); });
  dialog.addEventListener("close", function () { if (!document.activeElement || document.activeElement === document.body) document.getElementById("fb-new").focus(); });

  syncControls();
  load(false, function () {
    var m = location.hash.match(/^#fb-(\d+)$/);
    if (m) jump(Number(m[1]));
  });
})();
