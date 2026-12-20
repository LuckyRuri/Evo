// 电竞页脚本（从 esports.html 外置）：我关注的、正在进行的赛事开播人数、主播开播状态与分组
(function () {
  var scriptEl = document.currentScript;
  if (!scriptEl) return;
  var loaded = scriptEl.dataset.loaded === "1";
  var hasLive = scriptEl.dataset.live === "1";
  var hasStreamers = scriptEl.dataset.streamers === "1";
  var liveUrl = scriptEl.dataset.liveUrl || "/esports/live";

  if (loaded) {
    // "我关注的"一块：照 window.evoFollow 的数据画（关注的主播的卡片由下面"主播"的脚本挪上来，window.esRegroup）
    (function () {
      var F = window.evoFollow, cfg = F.state;
      function $(id) { return document.getElementById(id); }
      function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
      var section = $("es-fav"), idle = $("es-fav-idle"), box = $("es-fav-events-box"), list = $("es-fav-events");
      var sw = $("es-fav-notify"), msg = $("es-fav-msg"), hideMsg = null;
      function eventRow(e) {
        var live = e.state === "live", li = el("li", "es-row es-fav-row");
        var when = el("div"), time = el("time", "es-row-time num", e.time);
        time.dateTime = e.start;
        if (live) {
          var tag = el("span", "es-live-tag");
          tag.append(el("span", "es-live-dot"), "进行中");
          when.append(tag);
        } else {
          when.append(el("div", "es-row-day", e.day + " " + e.weekday), time);
        }
        var main = el("div", "es-row-main");
        main.append(el("div", "es-row-name es-ell", e.name), el("div", "es-row-sub es-ell", e.type + (e.stage ? " · " + e.stage : "")));
        var who = el("div", "es-fav-who es-ell", "关注的：" + e.names.join("、"));
        who.title = e.names.join("、");
        var note = el("div", "es-row-note"), go = el("a", live ? "watch-btn" : "btn es-row-btn", live ? "看直播" : "看名单和直播");
        go.href = e.watch;
        go.setAttribute("aria-label", (live ? "看直播：" : "看名单和直播：") + e.name + "，有你关注的 " + e.names.join("、")
                                      + (live ? "，进行中" : "，" + e.day + " " + e.time + " 开始"));
        note.append(go);
        li.append(when, main, who, note);
        return li;
      }
      function render() {
        section.hidden = cfg.ids.length === 0;
        var on = cfg.notify === true;
        sw.setAttribute("aria-checked", on ? "true" : "false");
        sw.querySelector(".switch-state").textContent = on ? "已开启" : "已关闭";
        idle.replaceChildren.apply(idle, cfg.idle.map(function (p) {
          var li = el("li", "es-fav-chip");
          li.append(el("span", "es-fav-chip-name", p.name));
          if (p.team) li.append(el("span", "es-fav-chip-team", p.team));
          li.append(el("span", "es-fav-chip-note", "不直播"), F.star(p.id, p.name));
          return li;
        }));
        idle.hidden = cfg.idle.length === 0;
        list.replaceChildren.apply(list, cfg.events.map(eventRow));
        box.hidden = cfg.events.length === 0;
        if (window.esRegroup) window.esRegroup();
        var shown = document.querySelectorAll("#es-fav-grid > li").length + cfg.idle.length;
        $("es-fav-count").textContent = shown ? "关注了 " + shown + " 位" : "";
        $("es-fav-hint").hidden = cfg.ids.length === 0 || shown > 0;
      }
      sw.addEventListener("click", function () {
        sw.disabled = true;
        F.setNotify(cfg.notify !== true).then(function () { sw.disabled = false; });
      });
      F.onChange(render);
      F.onFail(function (text) {
        $("es-fav-msg-text").textContent = text;
        msg.hidden = false;
        clearTimeout(hideMsg);
        hideMsg = setTimeout(function () { msg.hidden = true; }, 8000);
      });
      window.esFavRender = render;
      render();
    })();
  }

  if (hasLive) {
    // 正在进行的赛事有几位选手在播：页面画好以后问一次（查直播间要几秒），并与下方主播区块共用单次请求。没查到就写"没查到谁在播"，不写 0
    (function () {
      function show(el, info) {
        el.textContent = "";
        if (info && info.live > 0) {
          var n = document.createElement("span");
          n.className = "num";
          n.textContent = info.live;
          el.append(n, " 位选手在播");
        } else if (info && info.unknown === 0) {
          el.textContent = "现在没人在播";
        } else {
          el.textContent = "没查到谁在播";
        }
      }
      var slots = document.querySelectorAll("[data-es-count]");
      var req = window.__esLivePromise || (window.__esLivePromise = fetch(liveUrl, { cache: "no-store" })
        .then(function (r) { return r.json(); }));
      req.then(function (r) { slots.forEach(function (el) { show(el, r.events[el.dataset.esCount]); }); })
        .catch(function () { slots.forEach(function (el) { show(el, null); }); });
    })();
  }

  if (hasStreamers) {
    // 主播一块里谁在播：页面画好以后问一次，点"刷新"再问（服务器 60 秒内查过就用上次的）。在播的放上面、点了在 Evo 里看；
    // 没开播、没查到的收在下面一栏，点了用浏览器打开直播间
    (function () {
      var grid = document.getElementById("es-st-grid"), offGrid = document.getElementById("es-st-off");
      var favGrid = document.getElementById("es-fav-grid");  // "我关注的"一块：关注的主播的卡片挪到那里
      var last = null;  // 上次问到的（关注、取消以后照它重新分堆，不用再问一次）
      function followed(card) { return !!window.evoFollow && window.evoFollow.has(card.dataset.streamer); }
      var more = document.getElementById("es-st-more"), none = document.getElementById("es-st-none");
      var count = document.getElementById("es-st-count"), button = document.getElementById("es-st-refresh");
      var cards = Array.prototype.slice.call(grid.querySelectorAll(".es-st"));
      var opened = false;  // 下面那一栏默认开不开只在第一次定，以后听玩家的
      var EXTERNAL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9"></path><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"></path></svg>';
      function minutes(since) { return since ? Math.max(0, Math.floor((Date.now() / 1000 - since) / 60)) : null; }
      function el(cls, text) { var n = document.createElement("span"); n.className = cls; if (text !== undefined) n.textContent = text; return n; }
      function avatar(node, card, src) {  // 平台给的头像（不带来源页）；没有、加载不了用名字的第一个字。地址没变不重画
        if (node.dataset.src === src) return;
        node.dataset.src = src;
        node.textContent = "";
        if (!src) { node.textContent = card.dataset.initial; return; }
        var img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.addEventListener("error", function () { node.dataset.src = ""; node.textContent = card.dataset.initial; });
        img.src = src;
        node.appendChild(img);
      }
      function paint(card, info) {
        var live = !!info && info.state === "live", known = !!info && info.state !== "error";
        var state = card.querySelector("[data-state]"), title = card.querySelector("[data-title]");
        var name = card.dataset.name + (card.dataset.team ? "（" + card.dataset.team + "）" : ""), platform = card.dataset.platform;
        var m = live ? minutes(info.since) : null;
        card.classList.toggle("live", live);
        card.classList.toggle("off", !live);
        avatar(card.querySelector("[data-avatar]"), card, live && info.avatar ? info.avatar : "");
        title.textContent = live ? (info.title || "直播中") : known ? "未开播" : "没查到";
        state.textContent = "";
        if (live) {
          card.href = card.dataset.watch;
          card.removeAttribute("target");
          card.removeAttribute("rel");
          state.append(el("es-live-dot"), el("num", m === null ? "在播" : Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0")));
          card.setAttribute("aria-label", "看 " + name + " 的直播，" + platform + (m === null ? "，在播" : "，开播 " + (m >= 60 ? Math.floor(m / 60) + " 小时 " : "") + (m % 60) + " 分") + (info.title ? "：" + info.title : ""));
          card.title = info.title || "";
        } else {
          card.href = card.dataset.room;
          card.target = "_blank";
          card.rel = "noopener noreferrer";
          state.innerHTML = EXTERNAL;  // 写死的图形，不放外来的字
          card.setAttribute("aria-label", name + (known ? "，未开播" : "，没查到在不在播") + "，用浏览器打开" + platform + "直播间");
          card.title = "用浏览器打开 " + card.dataset.name + " 的" + platform + "直播间";
        }
        return live ? "live" : known ? "offline" : "error";
      }
      function fill(list, wanted) {  // 这一堆里该有哪几格、照名单的顺序；本来就对就不动，批量经 DocumentFragment 挂载减少重排
        var now = Array.prototype.map.call(list.children, function (li) { return li.firstElementChild; });
        if (now.length === wanted.length && wanted.every(function (card, i) { return card === now[i]; })) return;
        var frag = document.createDocumentFragment();
        wanted.forEach(function (card) { frag.appendChild(card.parentNode); });
        list.appendChild(frag);
      }
      function show(found, checked) {
        var focused = document.activeElement, on = [], rest = [], mine = [], mineOff = [], unknown = 0, liveCount = 0;
        last = { found: found, checked: checked };
        cards.forEach(function (card) {
          var state = paint(card, found ? found[card.dataset.streamer] : null);
          if (state === "live") liveCount++;
          if (followed(card)) { (state === "live" ? mine : mineOff).push(card); return; }  // 关注的：挪到"我关注的"，在播的排前面
          (state === "live" ? on : rest).push(card);
          if (state === "error") unknown++;
        });
        fill(favGrid, mine.concat(mineOff));
        favGrid.hidden = mine.length + mineOff.length === 0;
        fill(grid, on);
        fill(offGrid, rest);
        grid.hidden = on.length === 0;
        none.hidden = !found || liveCount > 0;
        more.hidden = rest.length === 0;
        if (!opened) { more.open = rest.length <= 12; opened = true; }
        document.getElementById("es-st-more-text").textContent =
          (!found ? "没查到的 " : unknown && unknown < rest.length ? "没开播、没查到的 " : unknown ? "没查到的 " : "没开播的 ") + rest.length + " 位";
        if (focused && (grid.contains(focused) || offGrid.contains(focused) || favGrid.contains(focused)) && focused.offsetParent) focused.focus();  // 挪了位置以后焦点还在原来那一位上
        count.textContent = "";
        if (found) {
          var at = new Date(checked * 1000);
          count.append("在播 ", el("num", liveCount), " / ", String(cards.length), " 位，",
                       el("num", String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0")), " 查的");
        } else {
          count.textContent = "没查到谁在播，可能是网络连不上";
        }
        button.hidden = false;
        button.disabled = false;
      }
      function ask(fresh) {
        button.disabled = true;
        var req = (!fresh && window.__esLivePromise)
          || (window.__esLivePromise = fetch(liveUrl, { cache: "no-store" })
            .then(function (r) { return r.json(); }));
        req.then(function (r) { show(r.streamers || {}, r.checked); })
          .catch(function () { show(null); });
      }
      button.addEventListener("click", function () { count.textContent = "正在看谁在播…"; ask(true); });
      // 关注、取消以后重新分堆。还没问到谁在播时只把关注的挪上去
      window.esRegroup = function () {
        if (last) { show(last.found, last.checked); return; }
        var mine = cards.filter(followed);
        fill(favGrid, mine);
        favGrid.hidden = mine.length === 0;
        fill(grid, cards.filter(function (card) { return !followed(card); }));
      };
      window.esRegroup();
      if (window.esFavRender) window.esFavRender();
      ask();
    })();
  }
})();
