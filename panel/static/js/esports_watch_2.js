  (function () {
    var data = JSON.parse(document.getElementById("watch-data").textContent);
    var byId = {};
    data.players.forEach(function (p) { byId[p.id] = p; });
    function $(id) { return document.getElementById(id); }
    var noun = data.noun || "选手";  // 页面上怎么称呼名单里的人：赛事是"选手"，主播名单是"主播"
    // status：上次问到的 {选手 id: {state, title, avatar, since}}，还没问到是 null；sel：正在看的选手；
    // closed：点了"关闭直播"；apexOk：点了"继续看"（Apex 关掉以后重新算）
    var st = {status: null, platforms: data.platforms, sel: data.selected, closed: false, filter: "all", failed: false,
              apex: false, apexOk: false, lastTry: 0,
              layout: 1, focus: 0,  // 多屏同看：几格、选中的是第几格（播放器在各自的格子里，见 makeCell）
              grid: false,  // 4 格时：是不是四宫格（2×2，四格一样大）；不是就是四屏（一大三小）
              mainOpen: false,  // 主舞台那一栏里没开播的几路：点开了没有
              playFailed: {},  // Evo 自己的播放器：哪些人没播成
              unreachable: {},  // 哪些人是连不上平台（现在只有 Twitch：在国内要能访问国外网站）
              quality: {},  // 内存兜底记录每个平台选中的清晰度（localStorage 不可用时也能切）
              embedHintClosed: {},  // 关掉过"未登录无法切换清晰度"提示条的平台
              accounts: data.accounts || {}};  // 要登录才能看高画质的平台：{平台: {logged_in, name}}
    function saved(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } }
    function save(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
    function wantedQuality(platform) {
      return Object.prototype.hasOwnProperty.call(st.quality, platform) ? st.quality[platform] : saved("evo-watch-q-" + platform, "");
    }
    function setWantedQuality(platform, qid) {
      st.quality[platform] = qid;
      save("evo-watch-q-" + platform, qid);
    }

    function info(id) { return st.status ? st.status[id] : null; }
    function isLive(id) { var s = info(id); return !!s && s.state === "live"; }
    // ---------- 名单按名字排（2026-12-08 用户要的："按照队伍/选手的首字母排序……如果是中文id，就按照中文的拼音的首字母排序"） ----------
    // 英文字母不分大小写；汉字换成拼音的首字母，和英文名排在一起（"毛毛"排在 M 里）；数字、符号开头的排在 Z 后面；
    // 首字母一样的再比后面的字。拼音首字母靠浏览器自带的中文排序规则（拼音序）：规则里每个字母打头的地方有一个记号
    // （"\uFDD0" + 大写字母），汉字和这些记号比一下就知道是哪个字母，不另带拼音表。多音字按那套规则认的读音（"长"算 Z）。
    // 浏览器没有这套规则时，汉字开头的名字当成符号，排在后面
    var zhSort = window.Intl && Intl.Collator ? new Intl.Collator("zh-Hans-CN", { sensitivity: "base" }) : null;
    var PINYIN_INITIALS = "abcdefghjklmnopqrstwxyz";  // 拼音没有 i、u、v 打头的
    function pinyinInitial(ch) {
      if (!zhSort) return "";
      for (var i = PINYIN_INITIALS.length - 1; i >= 0; i--) {
        if (zhSort.compare(ch, "\uFDD0" + PINYIN_INITIALS[i].toUpperCase()) >= 0) return PINYIN_INITIALS[i];
      }
      return "";
    }
    if (pinyinInitial("吧") !== "b" || pinyinInitial("在") !== "z") zhSort = null;  // 规则对不上就不用
    var sortKeys = {};
    function sortKey(name) {
      if (sortKeys[name] === undefined) {
        var key = "";
        for (var i = 0; i < name.length; i++) {
          var ch = name.charAt(i).toLowerCase();
          key += /[\u3400-\u9fff\uf900-\ufaff]/.test(ch) ? pinyinInitial(ch) || "~" : ch;
        }
        sortKeys[name] = (/^[a-z]/.test(key) ? "0" : "1") + key;  // 字母开头的在前
      }
      return sortKeys[name];
    }
    function byName(a, b) {
      var ka = sortKey(a), kb = sortKey(b);
      if (ka !== kb) return ka < kb ? -1 : 1;
      return zhSort ? zhSort.compare(a, b) : a < b ? -1 : a > b ? 1 : 0;
    }
    function nameOf(id) { return byId[id] ? byId[id].name : ""; }
    // 一栏里的几行（主播名单、每支队）：在播的在前，再按名字（2026-12-08 起；原来在播的后面照名单的顺序）。
    // 顺序没变就不动，动了把键盘选中的按钮的焦点还回去
    function sortRows(list, rows) {
      var focused = document.activeElement;
      rows.forEach(function (row, i) { if (!row.dataset.order) row.dataset.order = String(i); });
      var order = rows.slice().sort(function (a, b) {
        return (isLive(a.dataset.row) ? 0 : 1) - (isLive(b.dataset.row) ? 0 : 1)
          || byName(nameOf(a.dataset.row), nameOf(b.dataset.row)) || a.dataset.order - b.dataset.order;
      });
      if (order.some(function (row, i) { return row !== rows[i]; })) {
        order.forEach(function (row) { list.appendChild(row); });
        if (focused && list.contains(focused)) focused.focus();
      }
    }
    function canEmbed(p) { return !!p.embed && st.platforms[p.platform] !== false; }  // 平台官方的嵌入播放器，平台开关也开着
    // Evo 自己的播放器：平台开关开着、刚才没播砸；要登录的平台（B站）还得登录了。
    // 登录是可选的平台（斗鱼，data.login[平台].window）不登录也照样播，登录了才有原画
    function optionalLogin(platform) { return !!(data.login[platform] && data.login[platform].window); }
    function canPlay(p) {
      return !!p.play && st.platforms[p.platform] !== false && !st.playFailed[p.id]
        && (!data.login[p.platform] || optionalLogin(p.platform) || !!(st.accounts[p.platform] && st.accounts[p.platform].logged_in));
    }
    function minutes(since) { return since ? Math.max(0, Math.floor((Date.now() / 1000 - since) / 60)) : null; }
    function clock(since) {  // "2:14" = 开播 2 小时 14 分
      var m = minutes(since);
      return m === null ? "在播" : Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
    }
    function spoken(since) {
      var m = minutes(since);
      if (m === null) return "在播";
      return "开播 " + (m >= 60 ? Math.floor(m / 60) + " 小时 " : "") + (m % 60) + " 分";
    }
    function el(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    }
    // 头像：平台给了就用（不带来源页），没有、加载不了就用名字的第一个字。地址没变不重画，免得每分钟闪一下
    function setAvatar(node, p, s) {
      var src = s && s.avatar ? s.avatar : "";
      if (node.dataset.src === src) return;
      node.dataset.src = src;
      node.textContent = "";
      if (!src) { node.textContent = p.initial; return; }
      var img = document.createElement("img");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", function () { node.dataset.src = ""; node.textContent = p.initial; });
      img.src = src;
      node.appendChild(img);
    }

    var MAIN_FOLD = 4;  // 主舞台多于这么多路时，没开播的收起来（一两路的官方直播照旧都列着）
    function renderList() {
      var liveTotal = 0, shown = 0;
      document.querySelectorAll(".watch-team-box").forEach(function (box) {
        var n = 0;
        box.querySelectorAll(".watch-p").forEach(function (btn) {
          var id = btn.dataset.player, p = byId[id], s = info(id), live = isLive(id);
          if (live) n++;
          btn.disabled = !live;
          btn.classList.toggle("live", live);
          btn.classList.toggle("sel", id === st.sel);
          btn.setAttribute("aria-pressed", id === st.sel ? "true" : "false");
          setAvatar(btn.querySelector("[data-avatar]"), p, live ? s : null);
          var time = btn.querySelector("[data-time]");
          // Twitch 连不上（在国内要能访问国外网站）：写"连不上"（悬停说明），别的没查到照旧写"没查到"
          time.textContent = p.off ? p.platform_name : !st.status ? "…" : live ? clock(s.since)
            : s && s.unreachable ? "连不上" : s && s.state === "error" ? "没查到" : "未开播";
          if (s && s.unreachable) time.title = "Twitch 在国内要能访问国外网站";
          else if (live) time.title = spoken(s.since);
          else time.removeAttribute("title");
        });
        var main = box.hasAttribute("data-main"), fav = box.hasAttribute("data-fav");  // "我关注的"一组是抄上来的，不重复数
        if (!main && !fav) liveTotal += n;
        var list = box.querySelector(".watch-players"), rows = Array.prototype.slice.call(list.querySelectorAll(":scope > .watch-p-row"));
        if (box.hasAttribute("data-solo")) {
          // 主播名单：在播的在前、再按名字（sortRows）；"在播的"只留在播的那几位。一行 = 选人的按钮 + 星星（data-row 是这位的 id）
          rows.forEach(function (row) { row.hidden = st.filter === "live" && !!st.status && !isLive(row.dataset.row); });
          sortRows(list, rows);
        } else {
          if (!main && !fav) sortRows(list, rows);  // 每支队里的选手也一样（主舞台的几路照下面自己的排法）
          var tag = box.querySelector("[data-team-live]");
          tag.textContent = "";
          tag.classList.toggle("on", n > 0);
          if (!st.status) tag.textContent = "…";
          else if (n > 0) tag.append(el("span", "es-live-dot"), el("span", "num", n), main ? " 路在播" : " 人在播");
          else tag.textContent = main ? "没在播" : "没人在播";
        }
        if (main) {
          // 主舞台最多 24 路（2026-11-21 用户定的）：在播的排前面、一行一路；多于 MAIN_FOLD 路时没开播的收成最下面一行
          // "没开播的 N 路"，点了才列出来（都列出来队伍就被挤到很下面）。还没查到谁在播时先只列前几路
          var mainList = box.querySelector(".watch-players"), more = box.querySelector("[data-main-more]"), held = document.activeElement;
          var mainRows = Array.prototype.slice.call(mainList.querySelectorAll(".watch-p-row")), quiet = 0;
          var fold = mainRows.length > MAIN_FOLD;
          mainRows.forEach(function (row, i) { if (!row.dataset.order) row.dataset.order = String(i); });
          mainRows.sort(function (a, b) {
            return (isLive(a.dataset.row) ? 0 : 1) - (isLive(b.dataset.row) ? 0 : 1) || a.dataset.order - b.dataset.order;
          });
          mainRows.forEach(function (row, i) {
            var on = isLive(row.dataset.row);
            if (!on) quiet++;
            row.hidden = fold && !on && !st.mainOpen && (!!st.status || i >= MAIN_FOLD);
          });
          var placed = mainList.querySelectorAll(".watch-p-row");
          if (mainRows.some(function (row, i) { return row !== placed[i]; })) {
            mainRows.forEach(function (row) { mainList.insertBefore(row, more); });
            if (held && mainList.contains(held)) held.focus();
          }
          more.hidden = !fold || !st.status || quiet === 0;
          more.querySelector("[data-more-text]").textContent = (st.mainOpen ? "收起没开播的 " : "没开播的 ") + quiet + " 路";
          more.setAttribute("aria-expanded", st.mainOpen ? "true" : "false");
        }
        box.hidden = (st.filter === "live" && !!st.status && n === 0) || (fav && !box.querySelector(".watch-p"));
        if (!box.hidden && !fav) shown++;
      });
      $("watch-none").hidden = shown > 0;
      // Twitch 连不上（网络层失败：未开独立代理时提示在国内要能访问国外网站；开了独立代理时明确提示代理不可用）
      var downBar = $("watch-unreachable");
      downBar.hidden = !data.players.some(function (x) {
        var s = info(x.id);
        return x.platform === "twitch" && !!s && !!s.unreachable;
      });
      if (!downBar.hidden && data.proxy && data.proxy.enabled) {
        downBar.textContent = data.proxy.valid
          ? "直播代理不可用（" + data.proxy.display + "），连不上 Twitch，请检查代理软件或在设置 → 电竞修改代理"
          : "已开启直播独立代理但未填写有效地址，无法连接 Twitch，请到设置 → 电竞填写代理地址";
      }
      var count = $("watch-count");
      count.textContent = "";
      if (st.status) count.append("在播 ", el("span", "num watch-count-live", liveTotal), " / ", el("span", "num", data.players.filter(function (x) { return !x.main && !x.off; }).length), data.solo ? " 位" : " 人");
      else count.textContent = st.failed ? "没查到谁在播" : "正在看谁在播…";
    }

    // ---------- 关注（2026-11-20 用户要的；window.evoFollow 在 _esports_follow.html）----------
    // 名单最上面"我关注的"一组：把名单里关注的那几行抄一份上来（主舞台的直播间不算）；关注、取消以后重画
    function renderFav() {
      var list = $("watch-fav-list"), rows = [];
      // 按名字排（2026-12-08 用户要的，和下面的名单一样认拼音首字母；原来是关注的先后）
      window.evoFollow.state.ids.slice().sort(function (a, b) { return byName(nameOf(a), nameOf(b)); }).forEach(function (id) {
        var p = byId[id];
        var from = p && !p.main ? document.querySelector('#watch-list > :not(#watch-fav) .watch-p-row[data-row="' + CSS.escape(id) + '"]') : null;
        if (!from) return;
        var row = from.cloneNode(true);
        row.hidden = false;
        delete row.dataset.order;
        row.querySelector(".watch-p").addEventListener("click", function () { select(id); });
        var avatar = row.querySelector("[data-avatar]");
        delete avatar.dataset.src;  // 头像让 renderList 重新放一遍（抄过来的图片没有"加载不出来换成名字"那一步）
        avatar.textContent = p.initial;
        rows.push(row);
      });
      list.replaceChildren.apply(list, rows);
      window.evoFollow.paintAll();
    }

    // ---------- 播放器那一块：1 / 2 / 3 / 4 格（多屏同看，2026-11-19 用户要的），每格一路 ----------
    // 3 格、4 格是一个大的 + 右边一列小的（三屏 2026-11-20；四屏 2026-11-21 从 2×2 改成一大三小，赛管提的）：
    // 选中的那一格是大的（只换样式，不动格子本身，画面不会重新加载）。
    // 4 格还有一种"四宫格"（st.grid，2×2 四格一样大：原来的四屏，2026-11-21 用户要留着），没有大屏
    // 格子：{index: 现在排第几, slot: 后台的第几路中转, id: 这一格放的是谁, key: 现在显示的是什么, player, seq, video, showSound,
    //       node, body, chips, dot, text, pick, close}
    // 选中的那一格（st.focus）有声音，别的格子静音；右边点一位在播的，就放进选中的那一格。st.sel 一直是选中那一格里的人
    // slot：问播放地址、弹幕时带的 s（后台每路一格，同一个 s 开新的一路就停掉上一路）。格子一直用自己那一路，
    // 换成更少的格子、留下的往前挪时也不变（2026-12-08），免得以后新开的格子把它正在放的那一路停掉
    var stageBox = document.querySelector(".watch-stage-box"), screen = $("watch-screen"), watchBox = $("watch");
    var cells = [];
    var recent = [];  // 当过选中那一格（主屏、有声音）的格子，最近的在前：换成更少的格子时先留它们
    function multi() { return st.layout > 1; }
    function big() { return st.layout === 3 || (st.layout === 4 && !st.grid); }  // 三屏、四屏：有一个大屏，点小格子就把它换到大屏
    function freeSlot() {
      for (var s = 0; s < 4; s++) {
        if (!cells.some(function (cell) { return cell.slot === s; })) return s;
      }
      return 0;
    }
    function noteFocus() {
      var now = cells[st.focus];
      if (now) recent = [now].concat(recent.filter(function (cell) { return cell !== now && cells.indexOf(cell) >= 0; }));
    }
    function makeCell(index) {
      var cell = { index: index, slot: freeSlot(), id: null, key: null, player: null, seq: 0, video: null, showSound: null };
      cell.node = el("div", "watch-cell");
      // 画面左上角的平台和房间号（用户定的底线：不藏平台）。2026-11-21 用户要的：去掉"直播中"三个字；
      // 单屏时平台和房间号写在播放器下面主播名字那一块（renderInfo），画面上不再标（样式表里藏起来）。
      // 多屏（下面那一块只写选中的那一格）和全屏（下面那一块看不到）时每格照旧标着
      cell.chips = el("div", "watch-chips");
      cell.chips.hidden = true;
      var chip = el("span", "watch-chip");
      cell.dot = el("span", "es-dot");
      cell.text = el("span");
      chip.append(cell.dot, cell.text);
      cell.chips.append(chip);
      cell.body = el("div", "watch-cell-screen");
      // 多屏时每格右上角两个小按钮：选中这一格（官方嵌入播放器的画面点不到，靠它）、清空这一格
      cell.pick = control("选中这一格（声音跟着这一格）", "target");
      cell.pick.classList.add("watch-cell-btn");
      cell.pick.addEventListener("click", function (e) { e.stopPropagation(); focusCell(cell.index); });
      cell.close = control("清空这一格", "close");
      cell.close.classList.add("watch-cell-btn");
      cell.close.addEventListener("click", function (e) { e.stopPropagation(); clearCell(cell); });
      var tools = el("div", "watch-cell-tools");
      tools.append(cell.pick, cell.close);
      cell.node.append(cell.body, cell.chips, tools);
      cell.node.addEventListener("click", function (e) {
        // 三屏、四屏：点小格子的画面就把它换到大屏；点它控制条上的按钮（暂停、清晰度……）不换，免得画面跳走
        if (big() && e.target.closest && e.target.closest(".watch-controls")) return;
        if (multi() && st.focus !== cell.index) focusCell(cell.index);
      });
      return cell;
    }
    function stopCell(cell) {
      cell.seq++;  // 晚到的回包、事件都不算数了
      stopDanmaku(cell);
      if (cell.onDocClick) {
        document.removeEventListener("click", cell.onDocClick);
        cell.onDocClick = null;
      }
      var player = cell.player, video = cell.video;
      cell.player = null;
      cell.video = null;
      cell.showSound = null;
      cell.layer = null;
      cell.danmakuBtn = null;
      if (player) {
        try { player.pause(); } catch (e) {}
        try { player.unload(); } catch (e) {}
        try { player.detachMediaElement(); } catch (e) {}
        try { player.destroy(); } catch (e) {}
      }
      if (video) {
        try { video.pause(); video.removeAttribute("src"); video.load(); } catch (e) {}
      }
      var frame = cell.body && cell.body.querySelector("iframe");
      if (frame) {
        try { frame.src = "about:blank"; } catch (e) {}
      }
    }
    function stopAll() { cells.forEach(stopCell); }

    // 匿名统计开着时（2026-11-30，base.html 的 evoActivity）：每 5 秒看一眼哪些平台在播——Evo 自己的播放器真的在放、
    // 或者摆着官方嵌入播放器（看不出放没放，摆着就算）；窗口最小化时不算。同一个平台几格一起放只算一份时间。
    // 只记平台和秒数，不记看的是谁。跳到浏览器（去 X 看、发弹幕、送礼物、打开直播间）记一次
    if (window.evoActivity) {
      var liveSeconds = {};
      setInterval(function () {
        if (document.visibilityState !== "visible") return;
        var on = {};
        cells.forEach(function (cell) {
          var p = cell.id ? byId[cell.id] : null;
          if (!p || !cell.key) return;
          var playing = cell.key.indexOf("play:") === 0 && cell.video && !cell.video.paused && cell.video.readyState >= 3;
          if (playing || cell.key.indexOf("embed:") === 0) on[p.platform] = true;
        });
        Object.keys(on).forEach(function (platform) { liveSeconds[platform] = (liveSeconds[platform] || 0) + 5; });
      }, 5000);
      window.evoLiveSeconds = function () {  // base.html 报的时候来拿，拿走就清零
        var out = Object.keys(liveSeconds).length ? liveSeconds : null;
        liveSeconds = {};
        return out;
      };
      document.addEventListener("click", function (e) {
        var link = e.target.closest && e.target.closest("a[data-jump]");
        if (link) window.evoActivity.jump(link.dataset.jump);
      }, true);
    }
    // 声音：玩家没点静音时，只有选中的那一格出声
    function applyAudio() {
      var off = saved("evo-watch-muted", "0") === "1";
      cells.forEach(function (cell) {
        if (!cell.video) return;
        cell.video.muted = off || (multi() && cell.index !== st.focus);
        if (cell.showSound) cell.showSound();
      });
      syncAllDanmaku();  // 弹幕跟着选中的那一格
    }
    function focusCell(index) {
      st.focus = index;
      st.sel = cells[index].id;
      try { history.replaceState(null, "", st.sel ? "?p=" + encodeURIComponent(st.sel) : location.pathname); } catch (e) {}
      render();
      applyAudio();
    }
    function clearCell(cell) {
      cell.id = null;
      if (cell.index === st.focus) st.sel = null;
      render();
    }
    function setLayout(count, grid) {
      while (cells.length < count) {
        var cell = makeCell(cells.length);
        cells.push(cell);
        screen.appendChild(cell.node);
      }
      // 换成更少的格子（2026-12-08 用户要的："优先保留最近切换到主屏的窗口，比如从三屏切换到单屏，肯定是要切换到目前有声音的那个屏幕"）：
      // 先留放着人的格子，按最近当过主屏的先后（现在有声音的那一格最先）；没当过主屏的按原来的先后；空格子最后。
      // 留下的照原来的先后排、不挪动（挪了嵌入的平台播放器会重新加载），画面接着播；别的停掉
      if (cells.length > count) {
        noteFocus();
        var rank = function (cell) {
          var r = recent.indexOf(cell);
          return (cell.id ? 0 : 2000) + (r >= 0 ? r : 1000 + cell.index);
        };
        var keep = cells.slice().sort(function (a, b) { return rank(a) - rank(b); }).slice(0, count);
        var was = cells[st.focus];
        cells.forEach(function (cell) {
          if (keep.indexOf(cell) < 0) { stopCell(cell); cell.node.remove(); }
        });
        cells = cells.filter(function (cell) { return keep.indexOf(cell) >= 0; });
        cells.forEach(function (cell, i) { cell.index = i; });
        recent = recent.filter(function (cell) { return cells.indexOf(cell) >= 0; });
        st.focus = cells.indexOf(keep.indexOf(was) >= 0 ? was : keep[0]);  // 选中的那一格留下了就还是它
        st.sel = cells[st.focus].id;
        try { history.replaceState(null, "", st.sel ? "?p=" + encodeURIComponent(st.sel) : location.pathname); } catch (e) {}
      }
      st.layout = count;
      st.grid = count === 4 && !!grid;
      document.querySelectorAll("[data-layout]").forEach(function (btn) {
        var on = btn.dataset.layout === String(count) && !!btn.dataset.grid === st.grid;
        btn.classList.toggle("on", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      render();
      applyAudio();
    }

    function message(title, text) {
      var box = el("div", "watch-msg");
      box.append(el("p", "watch-msg-title", title));
      if (text) box.append(el("p", "watch-msg-text", text));
      return box;
    }
    // 连不上 Twitch（未开独立代理时的文字是用户 2026-11-25 定的；开启直播独立代理时明确提示代理不可用）和一个"重试"按钮：onRetry(按钮)
    function twitchDown(onRetry, detail) {
      var box;
      if (data.proxy && data.proxy.enabled) {
        var fallbackText = data.proxy.valid
          ? "已开启直播独立代理（" + data.proxy.display + "），请确认代理软件已启动且节点可用。"
          : "已开启直播独立代理，但还没有填写有效的代理地址。";
        box = message("直播代理不可用，连不上 Twitch", detail || fallbackText);
      } else {
        box = message("啊哦，看起来你不具备看Twitch的“环境”，重试一下吧", "你知道怎么做的，对吧");
      }
      var again = el("button", "watch-primary", "重试");
      again.type = "button";
      again.addEventListener("click", function () { onRetry(again); });
      box.append(again);
      if (data.proxy && data.proxy.enabled && data.proxy.settings_url) {
        var cfg = el("a", "watch-secondary", "检查代理设置");
        cfg.href = data.proxy.settings_url;
        box.append(cfg);
      }
      return box;
    }

    // 一格里显示什么。只在"该显示什么"变了的时候重画：每分钟刷新状态时不能把正在播的画面重新加载一遍
    function renderCell(cell) {
      var p = cell.id ? byId[cell.id] : null, s = p ? info(p.id) : null, live = !!p && isLive(p.id);
      var focused = cell.index === st.focus;
      var anyLive = data.players.some(function (x) { return isLive(x.id); });
      var key, build;
      if (!st.status) {
        key = st.failed ? "failed" : "loading";
        build = function () { return st.failed ? message("没查到谁在播", "可能是网络连不上，一分钟后会再试。") : message("正在看谁在播…"); };
      } else if (st.closed) {
        key = "closed:" + (p ? p.id : "") + ":" + live;
        build = function () {
          var box = message("直播已关闭", p ? "想接着看，点下面的按钮，或者在右边换一位" + noun + "。" : "在右边选一位在播的" + noun + "可以重新看。");
          if (p && live) {
            var again = el("button", "watch-primary", "继续看 " + p.name);
            again.type = "button";
            again.addEventListener("click", function () { st.closed = false; render(); });
            box.append(again);
          }
          return box;
        };
      } else if (!p && multi()) {
        // 多屏时空着的格子：选中的那一格等着右边点人，别的格子给一个"选这一格"的按钮
        key = "empty:" + focused + ":" + anyLive + ":" + st.layout + ":" + st.grid;
        build = function () {
          if (focused) return message("这一格是空的", anyLive ? "在右边点一位在播的" + noun + "，就放进这一格。" : "现在没有" + noun + "在播。");
          var box = message("这一格是空的");
          var pick = el("button", "watch-secondary", big() ? "换到大屏" : "选这一格");
          pick.type = "button";
          pick.addEventListener("click", function (e) { e.stopPropagation(); focusCell(cell.index); });
          box.append(pick);
          return box;
        };
      } else if (!p) {
        key = anyLive ? "pick" : "nobody";
        build = function () {
          return anyLive ? message("在右边选一位在播的" + noun) : message("现在没有" + noun + "在播", "有" + noun + "开播以后，右边的名单会亮起来，最慢 2 分钟。");
        };
      } else if (!live) {
        key = "offline:" + p.id + ":" + (s ? s.state : "") + (s && s.unreachable ? ":down" : "");
        build = function () {
          // 连不上 Twitch（在国内要能访问国外网站）：不说"没查到"。文字是用户 2026-11-25 定的；点"重试"马上重查
          if (s && s.unreachable) return twitchDown(function (btn) {
            btn.disabled = true;
            btn.textContent = "正在重试…";
            refresh(true);
          });
          return message(p.name + (s && s.state === "error" ? " 的直播间没查到" : " 现在没有开播"),
                         anyLive ? "在右边选一位在播的" + noun + "。" : "有" + noun + "开播以后，右边的名单会亮起来，最慢 2 分钟。");
        };
      } else if (!canPlay(p) && canEmbed(p)) {  // 能用 Evo 自己的播放器就不用嵌入的（B站登录了以后）
        key = "embed:" + p.id;
        build = function () {
          var frame = el("iframe", "watch-frame");
          frame.title = p.name + " 的" + p.platform_name + "直播";
          frame.allow = "autoplay; fullscreen";
          frame.referrerPolicy = "no-referrer";
          frame.src = p.embed;
          return frame;
        };
      } else if (canPlay(p)) {
        // 清晰度是玩家自己选的（记在这台电脑上，每个平台记一个）；换了清晰度要重新开播
        // 斗鱼登录、退出以后也要重新开播（登录了才有原画）
        key = "play:" + p.id + ":" + wantedQuality(p.platform) + (optionalLogin(p.platform) && loggedIn(p.platform) ? ":in" : "");
        build = function () { return buildPlayer(p, cell); };
      } else {
        // 退路：平台开关关了、这个平台还不能在窗口里播，或者刚才没播成。按钮用玩家自己的默认浏览器打开直播间（2026-11-17 用户定的）
        key = "fallback:" + p.id + ":" + (st.playFailed[p.id] ? "failed" : "") + (st.unreachable[p.id] ? ":down" : "");
        build = function () {
          // 连不上 Twitch（在国内要能访问国外网站，或独立代理不可用）：和名单上连不上时一样的说法，点"重试"再要一次地址
          if (st.unreachable[p.id]) return twitchDown(function () { delete st.playFailed[p.id]; delete st.unreachable[p.id]; render(); }, st.playFailed[p.id]);
          var box = message(p.platform_name + "的直播暂时不能在 Evo 里直接播放", "可以去" + p.platform_name + "看 " + p.name + " 的直播，会用你的浏览器打开。");
          var link = el("a", "watch-primary", "打开" + p.platform_name + "直播间");
          link.href = p.url;
          link.dataset.jump = p.platform;  // 匿名统计：跳到浏览器去哪个平台看（下面"看直播的时长"那一段）
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          box.append(link);
          if (st.playFailed[p.id]) {  // 刚才试过没播成（没取到地址、连不上视频服务器……）：可以再试一次
            var retry = el("button", "watch-secondary", "再试一次");
            retry.type = "button";
            retry.addEventListener("click", function () { delete st.playFailed[p.id]; delete st.unreachable[p.id]; render(); });
            box.append(retry);
          }
          return box;
        };
      }
      if (key !== cell.key) {
        cell.key = key;
        stopCell(cell);
        cell.body.replaceChildren(build());
      }
      cell.node.classList.toggle("focus", multi() && focused);
      cell.chips.hidden = !(live && !st.closed);
      if (!cell.chips.hidden) {
        cell.dot.className = "es-dot pf-" + p.platform;
        // 写主播的名字（名单里给他留的那个）和平台，不写房间号（2026-11-21 用户要的：多屏时一眼看出哪一格是谁；
        // 房间号在下面那一行，选中这一格就看得到）
        cell.text.textContent = p.name + " · " + (canEmbed(p) && !canPlay(p) ? p.platform_name + "官方播放器" : p.platform_name);
      }
      cell.pick.hidden = !multi() || focused;
      cell.pick.title = big() ? "换到大屏（声音跟着这一格）" : "选中这一格（声音跟着这一格）";
      cell.pick.setAttribute("aria-label", cell.pick.title);
      cell.close.hidden = !multi() || !cell.id;
    }

    // 播放器下面那一行（名字、登录、三个去平台的按钮）和同队视角：跟着选中的那一格
    function renderInfo() {
      var p = st.sel ? byId[st.sel] : null, s = p ? info(p.id) : null, live = !!p && isLive(p.id);
      $("watch-info").hidden = !p;
      $("watch-mates").hidden = !p || !!data.solo;  // 主播名单没有"同队"
      if (!p) return;
      setAvatar($("watch-avatar"), p, live ? s : null);
      $("watch-name").textContent = p.name;
      $("watch-team").textContent = p.team;
      $("watch-live-title").textContent = live ? (s.title || "") : s && s.unreachable ? "连不上" : "未开播";
      $("watch-room-dot").className = "es-dot pf-" + p.platform;
      $("watch-room-text").textContent = canEmbed(p) && !canPlay(p) ? p.platform_name + "官方播放器 · 房间 " + p.room : p.platform_name + " 房间 " + p.room;
      [["watch-danmu", "发弹幕"], ["watch-gift", "送礼物"], ["watch-go", "看直播"]].forEach(function (pair) {
        var link = $(pair[0]);
        link.href = p.url;
        link.dataset.jump = p.platform;
        link.title = "用浏览器打开 " + p.name + " 的" + p.platform_name + "直播间" + pair[1];
      });
      $("watch-go-text").textContent = "去" + p.platform_name + "看";
      var followBtn = $("watch-follow");  // 主舞台的直播间不能关注
      followBtn.hidden = !!p.main;
      followBtn.dataset.follow = p.main ? "" : p.id;
      followBtn.dataset.name = p.name;
      if (!p.main) window.evoFollow.paint(followBtn);
      var loginBtn = $("watch-login"), account = st.accounts[p.platform];
      loginBtn.hidden = !data.login[p.platform];
      if (!loginBtn.hidden) {
        loginBtn.textContent = account && account.logged_in ? p.platform_name + "：" + (account.name || "已登录") : "登录" + p.platform_name + "看原画";
        if (optionalLogin(p.platform)) {
          loginBtn.title = account && account.logged_in ? "已经登录" + p.platform_name + "，点开可以退出登录" : p.platform_name + "不登录最高只有蓝光4M（30 帧），登录以后能看原画（主播推 60 帧就是 60 帧）";
        } else {
          loginBtn.title = account && account.logged_in ? "已经登录" + p.platform_name + "，点开可以退出登录" : p.platform_name + "不登录最高只有 720p，用手机扫码登录以后能看原画";
        }
      }

      $("watch-mates-label").textContent = p.main ? "主舞台" : "同队视角";
      // 主舞台最多 24 路：这一行只列在播的（没开播的在右边那一栏里收着）；队伍照旧把同队的都列出来
      var mates = data.players.filter(function (x) {
        return x.team === p.team && !!x.main === !!p.main && (!p.main || isLive(x.id));
      }).map(function (m) {
        if (!isLive(m.id)) {
          var off = el("span", "watch-mate dis");
          var ms = info(m.id);
          off.append(m.name, el("span", "watch-mate-sub", m.off ? m.platform_name : !st.status ? "…" : ms && ms.unreachable ? "连不上" : "未开播"));
          return off;
        }
        var btn = el("button", "watch-mate" + (m.id === p.id ? " on" : ""));
        btn.type = "button";
        btn.setAttribute("aria-pressed", m.id === p.id ? "true" : "false");
        btn.append(el("span", "es-dot pf-" + m.platform), m.name, el("span", "watch-mate-sub", m.platform_name));
        btn.addEventListener("click", function () { select(m.id); });
        return btn;
      });
      $("watch-mates-list").replaceChildren.apply($("watch-mates-list"), mates);
      if (!mates.length) $("watch-mates").hidden = true;
    }

    function renderStage() {
      noteFocus();
      stageBox.className = "watch-stage-box n" + st.layout + (multi() ? " multi" : "") + (st.grid ? " grid" : "");
      $("watch-wall-row").hidden = !multi();
      cells.forEach(renderCell);
      renderInfo();
    }

    // ---------- 弹幕（只看不发，2026-11-19 用户要的）：页面直接连平台的弹幕服务器，文字从右往左飘过画面 ----------
    // 只有用 Evo 自己的播放器、这个平台的弹幕做了（p.danmaku）才有；多屏时只连选中的那一格。开关记在这台电脑上，默认开；
    // 系统设置了"减少动态效果"时默认关。弹幕只当纯文字显示
    var DOUYU_COLORS = { 1: "#FF5A5A", 2: "#58A6FF", 3: "#7AC84B", 4: "#FF9F40", 5: "#B77BFF", 6: "#FF8FC7" };
    // 弹幕的样子（2026-11-20 用户要的，和各直播平台一样能调）：不透明度、字号、速度、显示区域。记在这台电脑上，所有格子共用。
    // 不透明度马上生效（整层一起变），别的三样从下一条弹幕起生效
    var DM_SPEEDS = [14000, 11000, 9000, 7000, 5000], DM_SPEED_NAMES = ["很慢", "慢", "适中", "快", "很快"];  // 飘过画面要几毫秒
    var DM_AREAS = [25, 50, 75, 100], DM_AREA_NAMES = ["1/4 屏", "半屏", "3/4 屏", "满屏"];  // 从上往下占画面的百分之几
    var DM_FIELDS = [
      { key: "opacity", label: "不透明度", min: 20, max: 100, step: 5, initial: 100, show: function (v) { return v + "%"; } },
      { key: "size", label: "字号", min: 60, max: 160, step: 10, initial: 100, show: function (v) { return v + "%"; } },
      { key: "speed", label: "速度", min: 1, max: 5, step: 1, initial: 3, show: function (v) { return DM_SPEED_NAMES[v - 1]; } },
      { key: "area", label: "显示区域", min: 1, max: 4, step: 1, initial: 2, show: function (v) { return DM_AREA_NAMES[v - 1]; } }
    ];
    var dm = {};
    DM_FIELDS.forEach(function (f) {
      var v = parseInt(saved("evo-watch-dm-" + f.key, ""), 10);
      dm[f.key] = v >= f.min && v <= f.max ? v : f.initial;
    });
    function applyDanmakuLook() {
      cells.forEach(function (cell) { if (cell.layer) cell.layer.style.opacity = String(dm.opacity / 100); });
    }
    // 设置面板：四行滑杆（名字、滑杆、现在的值）和"恢复默认"。panel.sync() 把滑杆对到现在的设置（别的格子里可能改过）
    function buildDanmakuLook() {
      var panel = el("div", "watch-dm-panel"), rows = [];
      panel.setAttribute("role", "group");
      panel.setAttribute("aria-label", "弹幕设置");
      panel.append(el("div", "watch-dm-head", "弹幕设置"));
      DM_FIELDS.forEach(function (f) {
        var row = el("label", "watch-dm-row"), range = el("input", "watch-dm-range"), value = el("span", "watch-dm-value");
        range.type = "range";
        range.min = String(f.min);
        range.max = String(f.max);
        range.step = String(f.step);
        function show() {
          range.value = String(dm[f.key]);
          value.textContent = f.show(dm[f.key]);
          range.setAttribute("aria-valuetext", f.show(dm[f.key]));
        }
        range.addEventListener("input", function () {
          dm[f.key] = parseInt(range.value, 10);
          save("evo-watch-dm-" + f.key, String(dm[f.key]));
          show();
          applyDanmakuLook();
        });
        row.append(el("span", "watch-dm-label", f.label), range, value);
        panel.append(row);
        rows.push(show);
      });
      var reset = el("button", "watch-dm-reset", "恢复默认");
      reset.type = "button";
      reset.addEventListener("click", function () {
        DM_FIELDS.forEach(function (f) { dm[f.key] = f.initial; save("evo-watch-dm-" + f.key, String(f.initial)); });
        panel.sync();
        applyDanmakuLook();
      });
      panel.append(reset);
      panel.sync = function () { rows.forEach(function (show) { show(); }); };
      panel.sync();
      return panel;
    }
    function danmakuOn() {
      var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      return saved("evo-watch-danmaku", calm ? "0" : "1") === "1";
    }
    // 一条弹幕飘过去：分几行，挑一行前一条已经走远了的；都占着就不显示这一条（太密了看不清）
    function shoot(cell, text, color) {
      var layer = cell.layer;
      if (!layer || !text) return;
      // 窗口最小化、切走时动画是停着的，飘不完的弹幕会越攒越多：看不见就不放；同时在飘的也有上限
      if (document.visibilityState !== "visible" || layer.childElementCount >= 80) return;
      var width = layer.clientWidth, height = layer.clientHeight;
      if (!width || !height) return;
      // 字号跟着画面宽度（14–24），再乘玩家调的百分比，最小 12；显示区域：从上往下占画面的几分之几
      var size = Math.max(12, Math.round(Math.max(14, Math.min(24, Math.round(width / 40))) * dm.size / 100)), line = Math.round(size * 1.45);
      var rows = Math.max(1, Math.floor((height * DM_AREAS[dm.area - 1] / 100 - 8) / line)), now = performance.now();
      cell.rows = cell.rows || [];
      var row = -1;
      for (var i = 0; i < rows; i++) { if (!(cell.rows[i] > now)) { row = i; break; } }
      if (row < 0) return;
      var item = el("span", "watch-danmaku-item", String(text).slice(0, 60));
      item.style.fontSize = size + "px";
      item.style.top = (8 + row * line) + "px";
      if (color) item.style.color = color;
      layer.appendChild(item);
      var own = item.offsetWidth, duration = DM_SPEEDS[dm.speed - 1], speed = (width + own) / duration;
      cell.rows[row] = now + (own + 24) / speed;  // 这一条的尾巴进了画面、再留一点空，这一行才能放下一条
      var run = item.animate([{ transform: "translateX(" + width + "px)" }, { transform: "translateX(" + (-own) + "px)" }],
                             { duration: duration, easing: "linear" });
      run.onfinish = run.oncancel = function () { item.remove(); };
    }
    function douyuPacket(text) {
      var body = new TextEncoder().encode(text), length = body.length + 9;  // 长度不算自己那 4 个字节
      var packet = new Uint8Array(length + 4), view = new DataView(packet.buffer);
      view.setUint32(0, length, true);
      view.setUint32(4, length, true);
      view.setUint16(8, 689, true);  // 客户端发的包
      packet.set(body, 12);  // 最后一个字节是 0
      return packet;
    }
    function douyuValue(text) { return text.replace(/@S/g, "/").replace(/@A/g, "@"); }
    function douyuRead(cell, buffer) {  // 一帧里可能有几个包
      var view = new DataView(buffer), bytes = new Uint8Array(buffer), offset = 0, decoder = new TextDecoder();
      while (offset + 12 <= bytes.length) {
        var length = view.getUint32(offset, true);
        if (length < 9 || offset + 4 + length > bytes.length) break;
        var text = decoder.decode(bytes.subarray(offset + 12, offset + 4 + length - 1));
        offset += 4 + length;
        if (text.indexOf("type@=chatmsg/") !== 0) continue;
        var fields = {};
        text.split("/").forEach(function (part) {
          var at = part.indexOf("@=");
          if (at > 0) fields[part.slice(0, at)] = part.slice(at + 2);
        });
        if (fields.txt) shoot(cell, douyuValue(fields.txt), DOUYU_COLORS[fields.col] || "");
      }
    }
    // B站：包头 16 个字节（大端）：总长 4、头长 2（= 16）、版本 2、操作 4、序号 4。先发认证（操作 7），每 30 秒发心跳（操作 2）；
    // 收到操作 5 是通知：版本 2 的正文是 zlib 压过的（里面又是一个个包），版本 0 是 JSON，cmd 是 DANMU_MSG 的就是一条弹幕
    function biliPacket(op, text) {
      var body = new TextEncoder().encode(text || ""), packet = new Uint8Array(16 + body.length), view = new DataView(packet.buffer);
      view.setUint32(0, packet.length);
      view.setUint16(4, 16);
      view.setUint16(6, 1);
      view.setUint32(8, op);
      view.setUint32(12, 1);
      packet.set(body, 16);
      return packet;
    }
    function biliRead(cell, chat, bytes, depth) {
      var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), offset = 0, decoder = new TextDecoder();
      while (offset + 16 <= bytes.length) {
        var length = view.getUint32(offset), head = view.getUint16(offset + 4), version = view.getUint16(offset + 6), op = view.getUint32(offset + 8);
        if (length < head || head < 16 || offset + length > bytes.length) break;
        var body = bytes.subarray(offset + head, offset + length);
        offset += length;
        if (op !== 5) continue;
        if (version === 2 && depth < 2 && window.DecompressionStream) {
          (function (packed) {
            new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()
              .then(function (plain) { if (cell.chat === chat) biliRead(cell, chat, new Uint8Array(plain), depth + 1); })
              .catch(function () {});
          })(body.slice());
        } else if (version === 0 || version === 1) {
          try {
            var note = JSON.parse(decoder.decode(body));
            if (typeof note.cmd === "string" && note.cmd.indexOf("DANMU_MSG") === 0 && Array.isArray(note.info)) {
              var color = Array.isArray(note.info[0]) ? note.info[0][3] : 0;
              shoot(cell, String(note.info[1] || ""), color > 0 && color !== 16777215 ? "#" + ("000000" + Number(color).toString(16)).slice(-6) : "");
            }
          } catch (e) {}
        }
      }
    }
    function stopDanmaku(cell) {
      var live = cell.chat;
      cell.chat = null;
      cell.rows = [];
      if (cell.layer) cell.layer.replaceChildren();
      if (!live) return;
      clearInterval(live.beat);
      clearTimeout(live.retry);
      try { if (live.socket) { live.socket.onclose = null; live.socket.close(); } } catch (e) {}
    }
    // Twitch：IRC over WebSocket，匿名只读（2026-11-25，协议照 PureLive 读来的）。一帧可能有好几行（按 \r\n 分）：
    // PING 要回 PONG；含 " PRIVMSG #" 的是一句聊天，文字在 " PRIVMSG #频道 :" 后面；开头 @ 到第一个空格是标签，
    // color=#RRGGBB 是名字的颜色；/me 的文字包在 \x01ACTION …\x01 里，去掉包装。表情就显示成文字，不加载表情图
    function twitchRead(cell, chat, socket, text) {
      String(text || "").split(/\r?\n/).forEach(function (line) {
        if (line.indexOf("PING") === 0) {
          try { socket.send(line.replace("PING", "PONG").trim()); } catch (e) {}
          return;
        }
        var msg = line.indexOf(" PRIVMSG #");
        if (msg < 0) return;
        var at = line.indexOf(" :", msg);
        if (at < 0) return;
        var content = line.slice(at + 2), color = "";
        if (line.charAt(0) === "@") {
          line.slice(1, line.indexOf(" ")).split(";").forEach(function (tag) {
            if (tag.indexOf("color=") === 0 && /^#[0-9A-Fa-f]{6}$/.test(tag.slice(6))) color = tag.slice(6);
          });
        }
        var action = /^\x01ACTION ([\s\S]*?)\x01?$/.exec(content);
        if (action) content = action[1];
        if (content) shoot(cell, content, color);
      });
    }
    // 这一格现在该不该连着弹幕：开关开着、是 Evo 自己的播放器在播、（多屏时）是选中的那一格
    function syncDanmaku(cell) {
      var p = cell.id ? byId[cell.id] : null;
      var want = !!p && !!p.danmaku && !!cell.layer && /^play:/.test(cell.key || "") && danmakuOn() && (!multi() || cell.index === st.focus);
      if (cell.danmakuBtn) {
        cell.danmakuBtn.setAttribute("aria-pressed", danmakuOn() ? "true" : "false");
        cell.danmakuBtn.title = danmakuOn() ? "关掉弹幕" : "打开弹幕";
        cell.danmakuBtn.classList.toggle("off", !danmakuOn());
      }
      if (!want) { stopDanmaku(cell); return; }
      if (cell.chat && cell.chat.id === p.id) return;
      stopDanmaku(cell);
      var chat = cell.chat = { id: p.id, socket: null, beat: null, retry: null, tries: 0 };
      function connect(found) {
        if (cell.chat !== chat) return;
        if (found.feed) {  // 抖音 / 开启独立代理的 Twitch：由 Evo 的后台去连，这里收它转过来的（一行一条）
          var source = chat.socket = new EventSource(found.feed);
          source.onmessage = function (e) {
            if (cell.chat !== chat) return;
            chat.tries = 0;
            try {
              var dmMsg = JSON.parse(e.data);
              shoot(cell, String(dmMsg.text || ""), String(dmMsg.color || ""));
            } catch (err) {}
          };
          source.onerror = function () { if (cell.chat !== chat || ++chat.tries > 5) source.close(); };  // 浏览器自己会重连，连着不行就算了
          return;
        }
        var bili = found.platform === "bilibili";
        var twitch = found.platform === "twitch";
        // B站给了几个弹幕服务器：连不上就换下一个
        var socket = chat.socket = new WebSocket(bili ? found.urls[chat.tries % found.urls.length] : found.url);
        if (!twitch) socket.binaryType = "arraybuffer";  // Twitch 收到的是文本帧
        socket.onopen = function () {
          if (bili) {
            // 游客身份（uid 0）；protover 2 = 压过的通知用 zlib（浏览器自己能解），不要 3（brotli）
            socket.send(biliPacket(7, JSON.stringify({ uid: 0, roomid: found.room, protover: 2, buvid: found.buvid, platform: "web", type: 2, key: found.token })));
            socket.send(biliPacket(2, ""));
            chat.beat = setInterval(function () { if (socket.readyState === 1) socket.send(biliPacket(2, "")); }, 30000);
          } else if (twitch) {
            // 匿名只读：不要登录，justinfan 是一个随机游客编号；每行一帧
            socket.send("CAP REQ :twitch.tv/tags");
            socket.send("PASS SCHMOOPIIE");
            socket.send("NICK justinfan" + (1000 + Math.floor(Math.random() * 99000)));
            socket.send("JOIN #" + found.room);
          } else {
            socket.send(douyuPacket("type@=loginreq/roomid@=" + found.room + "/"));
            socket.send(douyuPacket("type@=joingroup/rid@=" + found.room + "/gid@=-9999/"));
            chat.beat = setInterval(function () { if (socket.readyState === 1) socket.send(douyuPacket("type@=mrkl/")); }, 45000);
          }
        };
        socket.onmessage = function (e) {
          if (cell.chat !== chat) return;
          if (typeof e.data === "string") {  // Twitch：一帧文本里可能有好几行
            chat.tries = 0;
            twitchRead(cell, chat, socket, e.data);
            return;
          }
          if (!(e.data instanceof ArrayBuffer)) return;
          chat.tries = 0;  // 收到过东西才算连上了
          if (bili) biliRead(cell, chat, new Uint8Array(e.data), 0); else douyuRead(cell, e.data);
        };
        socket.onclose = function () {  // 断了：过一会儿再连，最多连 5 次（弹幕连不上不影响看直播，不提示）
          clearInterval(chat.beat);
          if (cell.chat !== chat || ++chat.tries > 5) return;
          chat.retry = setTimeout(function () { connect(found); }, 2000 * chat.tries);
        };
      }
      fetch(p.danmaku + "?s=" + cell.slot, { cache: "no-store" }).then(function (r) { return r.json(); })
        .then(function (found) {
          if (found.ok && (found.platform === "douyu" || found.platform === "twitch" || found.feed || (found.platform === "bilibili" && found.urls && found.urls.length))) connect(found);
        })
        .catch(function () {});
    }
    function syncAllDanmaku() { cells.forEach(syncDanmaku); }

    // ---------- Evo 自己的播放器：mpegts.js 连面板的本机中转（斗鱼），或者直接连平台的视频服务器（抖音、登录了的 B站）----------
    var ICONS = {
      play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"></path>',
      pause: '<path d="M9 6v12M15 6v12"></path>',
      sound: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"></path><path d="M16 9a4 4 0 0 1 0 6"></path>',
      muted: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"></path><path d="M16 9.5l5 5M21 9.5l-5 5"></path>',
      full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>',
      close: '<path d="M6 6l12 12M18 6L6 18"></path>',
      sliders: '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"></path><circle cx="15" cy="7" r="2.5"></circle><circle cx="9" cy="17" r="2.5"></circle>',
      refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5"></path><path d="M20 4v4.5h-4.5"></path>',
      target: '<circle cx="12" cy="12" r="7"></circle><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"></circle>'
    };
    function icon(name) {
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "16");
      svg.setAttribute("height", "16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = ICONS[name];  // 只放上面写死的图形，不放任何外来的字
      return svg;
    }
    function control(label, name) {
      var btn = el("button", "watch-ctl");
      btn.type = "button";
      btn.setAttribute("aria-label", label);
      btn.title = label;
      btn.append(icon(name));
      return btn;
    }
    var mpegtsLoading = null;
    function loadMpegts() {  // 用到的时候才加载（270 KB）
      if (!mpegtsLoading) {
        mpegtsLoading = new Promise(function (resolve, reject) {
          var script = document.createElement("script");
          script.src = data.mpegts_url;
          script.onload = resolve;
          script.onerror = function () { mpegtsLoading = null; reject(new Error("播放器没加载出来")); };
          document.head.appendChild(script);
        });
      }
      return mpegtsLoading;
    }
    function buildPlayer(p, cell) {
      var box = el("div", "watch-player");
      var video = el("video", "watch-video");
      video.playsInline = true;
      video.volume = Math.min(1, Math.max(0, parseInt(saved("evo-watch-volume", "70"), 10) / 100 || 0));
      video.muted = saved("evo-watch-muted", "0") === "1" || (multi() && cell.index !== st.focus);  // 多屏：没选中的格子静音
      var wait = el("div", "watch-wait", "正在连接" + p.platform_name + "…");
      wait.setAttribute("role", "status");
      var hint = el("button", "watch-hint");  // 一句提示：自动播放没有声音、有点卡
      hint.type = "button";
      hint.hidden = true;

      var playBtn = control("暂停", "pause"), muteBtn = control("静音", "sound"), fullBtn = control("全屏", "full");
      // 刷新（2026-11-22 用户要的，照 PureLive 放在播放 / 暂停旁边）：这一格重新取地址、重新连，清晰度不变。画面卡住、延迟越拖越大时用
      var reloadBtn = control("刷新（重新连接这一路直播）", "refresh");
      reloadBtn.classList.add("watch-reload-btn");
      muteBtn.classList.add("watch-mute-btn");
      var volume = el("input", "watch-volume");
      volume.type = "range";
      volume.min = "0";
      volume.max = "100";
      volume.setAttribute("aria-label", "音量");
      var quality = el("div", "watch-quality");
      var qualityBtn = el("button", "watch-ctl watch-quality-btn", "清晰度");
      qualityBtn.type = "button";
      qualityBtn.setAttribute("aria-haspopup", "true");
      qualityBtn.setAttribute("aria-expanded", "false");
      qualityBtn.disabled = true;
      var menu = el("div", "watch-quality-menu");
      menu.setAttribute("role", "group");
      menu.setAttribute("aria-label", "清晰度");
      menu.hidden = true;
      quality.append(qualityBtn, menu);
      var bar = el("div", "watch-controls");
      // 弹幕：一层盖在画面上（不挡点击），控制条上一个开关。这个平台的弹幕没做就没有这个按钮
      var layer = el("div", "watch-danmaku");
      layer.setAttribute("aria-hidden", "true");
      layer.style.opacity = String(dm.opacity / 100);
      cell.layer = layer;
      var danmakuBtn = null, lookBtn = null, look = null;  // 开关、"弹幕设置"的按钮、设置面板
      if (p.danmaku) {
        danmakuBtn = cell.danmakuBtn = el("button", "watch-ctl watch-danmaku-btn", "弹");
        danmakuBtn.type = "button";
        danmakuBtn.setAttribute("aria-label", "弹幕");
        danmakuBtn.addEventListener("click", function () {
          save("evo-watch-danmaku", danmakuOn() ? "0" : "1");
          syncAllDanmaku();
        });
        lookBtn = control("弹幕设置", "sliders");
        lookBtn.classList.add("watch-dm-btn");
        lookBtn.setAttribute("aria-haspopup", "true");
        lookBtn.setAttribute("aria-expanded", "false");
        look = buildDanmakuLook();
        look.hidden = true;
      }
      bar.append(playBtn, reloadBtn, muteBtn, volume, el("span", "grow"));
      if (danmakuBtn) bar.append(danmakuBtn, lookBtn);
      bar.append(quality, fullBtn);
      box.append(video, layer, wait, hint, bar);
      if (look) box.append(look);

      function showSound() {
        var off = video.muted || video.volume === 0;
        muteBtn.replaceChildren(icon(off ? "muted" : "sound"));
        muteBtn.setAttribute("aria-label", off ? "打开声音" : "静音");
        muteBtn.title = off ? "打开声音" : "静音";
        volume.value = String(Math.round((video.muted ? 0 : video.volume) * 100));
      }
      function showPlay() {
        playBtn.replaceChildren(icon(video.paused ? "play" : "pause"));
        playBtn.setAttribute("aria-label", video.paused ? "播放" : "暂停");
        playBtn.title = video.paused ? "播放" : "暂停";
      }
      function say(text, onClick) {
        hint.textContent = text;
        hint.hidden = !text;
        hint.onclick = onClick || function () { hint.hidden = true; };
      }
      function setMenu(open) {
        menu.hidden = !open;
        qualityBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) setLook(false);  // 两个弹出来的面板一次只开一个
      }
      function setLook(open) {
        if (!look) return;
        if (open) { look.sync(); setMenu(false); }
        look.hidden = !open;
        lookBtn.setAttribute("aria-expanded", open ? "true" : "false");
      }
      // 浏览器不让带声音自动播放时：先静音播，提示点一下打开声音
      function tryPlay() {
        var started = video.play();
        if (started && started.catch) {
          started.catch(function () {
            video.muted = true;
            showSound();
            var again = video.play();
            if (again && again.catch) again.catch(function () {});
            say("点这里打开声音", function () { video.muted = false; save("evo-watch-muted", "0"); showSound(); hint.hidden = true; });
          });
        }
      }

      // 控制条平时藏着（2026-11-22 用户要的，和各直播平台一样；做法照 PureLive）：鼠标在画面上一动就出来，
      // 4 秒没动或者鼠标移出画面就淡出去，鼠标指针也跟着藏起来（样式表的 .ui-on）。
      // 暂停了、还没连上或者断了、清晰度菜单或弹幕设置开着、鼠标停在控制条上、用键盘选到了控制条上的按钮时一直显示
      var idle = null;
      function holdBar() {
        return video.paused || !wait.hidden || !menu.hidden || (!!look && !look.hidden)
          || bar.matches(":hover") || !!bar.querySelector(":focus-visible");
      }
      function hideBar() {
        clearTimeout(idle);
        if (!box.isConnected) return;  // 这一格换了人、换了清晰度：这个播放器已经拆掉了
        if (holdBar()) { idle = setTimeout(hideBar, 1000); return; }  // 等这些情况过去再藏
        box.classList.remove("ui-on");
      }
      function showBar() {
        box.classList.add("ui-on");
        clearTimeout(idle);
        idle = setTimeout(hideBar, 4000);
      }
      box.addEventListener("mousemove", showBar);
      box.addEventListener("mouseleave", hideBar);
      bar.addEventListener("focusin", showBar);
      video.addEventListener("playing", showBar);  // 刚播起来时露 4 秒，让人知道控制条在哪
      showBar();

      reloadBtn.addEventListener("click", function () { cell.key = null; render(); });
      playBtn.addEventListener("click", function () { if (video.paused) tryPlay(); else video.pause(); });
      muteBtn.addEventListener("click", function () {
        video.muted = !(video.muted || video.volume === 0);
        if (!video.muted && video.volume === 0) video.volume = 0.5;
        save("evo-watch-muted", video.muted ? "1" : "0");
        showSound();
      });
      volume.addEventListener("input", function () {
        video.volume = parseInt(volume.value, 10) / 100;
        video.muted = video.volume === 0;
        save("evo-watch-volume", volume.value);
        save("evo-watch-muted", video.muted ? "1" : "0");
        showSound();
      });
      // 全屏：多屏时只放大点的这一格（2026-11-22 用户要的，原来是几格一起全屏），
      // 声音和弹幕也跟到这一格（选中它；三屏、四屏退出全屏以后它就是大屏）。
      // 单屏是整个看直播区（#watch）全屏，和"多屏全屏"一样：鼠标移到屏幕最右边能拉出名单换人
      // （2026-12-08 用户要的："单屏全屏的时候应该也可以在通过把鼠标放到右边来实现切换"；原来全屏的是播放器那一块）。
      // 整个多屏一起全屏的是播放器下面的"多屏全屏"（2026-12-08）；已经全屏时点格子上的全屏是退出全屏
      fullBtn.addEventListener("click", function () {
        if (document.fullscreenElement) { document.exitFullscreen(); return; }
        var target = multi() ? cell.node : watchBox;
        if (!target.requestFullscreen) return;
        target.requestFullscreen();
        if (multi() && st.focus !== cell.index) focusCell(cell.index);
      });
      qualityBtn.addEventListener("click", function () { setMenu(menu.hidden); });
      if (lookBtn) lookBtn.addEventListener("click", function () { setLook(look.hidden); });
      box.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        if (!menu.hidden) { setMenu(false); qualityBtn.focus(); }
        else if (look && !look.hidden) { setLook(false); lookBtn.focus(); }
      });
      var onDocClick = function (e) {
        if (!menu.hidden && !quality.contains(e.target)) setMenu(false);
        if (look && !look.hidden && !look.contains(e.target) && !lookBtn.contains(e.target)) setLook(false);
      };
      document.addEventListener("click", onDocClick);
      cell.onDocClick = onDocClick;
      video.addEventListener("play", showPlay);
      video.addEventListener("pause", showPlay);
      video.addEventListener("playing", function () { wait.hidden = true; syncDanmaku(cell); });
      // 连着卡了几次：提示可以换低一档（不替玩家改清晰度）
      var stalls = [];
      video.addEventListener("waiting", function () {
        if (video.currentTime < 3) return;
        var now = Date.now();
        stalls = stalls.filter(function (t) { return now - t < 60000; });
        stalls.push(now);
        if (stalls.length >= 3 && menu.querySelectorAll("button").length > 1) {
          stalls = [];
          say("有点卡？右下角可以换低一档的清晰度");
          setTimeout(function () { if (hint.textContent.indexOf("有点卡") === 0) hint.hidden = true; }, 10000);
        }
      });
      showSound();
      showPlay();

      cell.video = video;
      cell.showSound = showSound;
      var seq = cell.seq;  // 这一格这次开播的编号：换了人、换了清晰度以后，晚到的回包和事件都不算数
      function failed(detail, reason) {
        if (seq !== cell.seq) return;
        st.playFailed[p.id] = failText(detail);
        // 连不上平台（现在只有 Twitch：在国内要能访问国外网站）：退路里单独说明白
        if (reason === "unreachable") st.unreachable[p.id] = true; else delete st.unreachable[p.id];
        // 告诉后台一声，写进运行记录（玩家反馈"播不了"时好查）
        post(data.failed_url + encodeURIComponent(p.id), { reason: String(detail || "") }).catch(function () {});
        render();
      }
      function fillMenu(info) {
        var wanted = wantedQuality(p.platform);
        var names = {};
        info.qualities.forEach(function (q) { names[q.id] = q.name; });
        qualityBtn.textContent = names[info.applied] || "清晰度";
        // 只有一档的直播间（主播只推了一种清晰度）：按钮照样能点，点开写明白只有这一档。
        // 原来是灰着点不动，2026-11-21 用户登录斗鱼以后正好在看这样的房间，以为是"调不了画质"
        var single = info.qualities.length < 2;
        qualityBtn.disabled = false;
        qualityBtn.title = single ? "这个直播间只有这一档" : "换清晰度";
        menu.replaceChildren.apply(menu, info.qualities.map(function (q) {
          var item = el("button", "watch-quality-item" + (q.id === info.applied ? " on" : ""), q.name);
          item.type = "button";
          item.setAttribute("aria-pressed", q.id === info.applied ? "true" : "false");
          item.addEventListener("click", function () {
            setMenu(false);
            if (q.id === info.applied) return;
            setWantedQuality(p.platform, q.id);
            cell.key = null;  // 即使选中的和上次记下的一样（如上次被平台降档），也要重新向平台请求这一档
            render();  // 清晰度变了 → 播放器那一块重画、重新开播
          });
          return item;
        }));
        // 选了一档、平台给的却是另一档（斗鱼不登录不给原画）：说明白，不让人以为选了没反应。
        // 选的那一档这个房间根本没有（抖音有的房间没有蓝光）：不说，按钮上写着现在是哪一档
        if (single) menu.append(el("p", "watch-quality-note", "这个直播间只有这一档：主播只推了这一种清晰度，没有别的可以换。"));
        // 斗鱼没选过清晰度时要的是原画（编号 0），B站没选过时要的是原画（编号 10000）
        var asked = wanted || (optionalLogin(p.platform) ? "0" : (p.platform === "bilibili" ? "10000" : ""));
        if (asked && names[asked] && asked !== info.applied) {
          var isLogged = loggedIn(p.platform) || !!info.logged;
          var why = isLogged ? "这次没给「" + names[asked] + "」（可能登录已失效）"
            : optionalLogin(p.platform) ? "不登录不给「" + names[asked] + "」（播放器下面可以登录" + p.platform_name + "）"
            : "没给「" + names[asked] + "」（多半要登录）";
          menu.append(el("p", "watch-quality-note", p.platform_name + why + "，现在是「" + (names[info.applied] || "默认") + "」。"));
        }
      }

      loadMpegts().then(function () {
        if (!window.mpegts || !mpegts.getFeatureList().mseLivePlayback) throw new Error("这个窗口放不了这种视频");
        var wanted = wantedQuality(p.platform);
        // s：第几格（后台每格一路中转，这一格开新的一路才停它上一路）
        return fetch(p.play + "?s=" + cell.slot + (wanted ? "&q=" + encodeURIComponent(wanted) : "") + "&t=" + encodeURIComponent(data.token), { cache: "no-store" }).then(function (r) { return r.json(); });
      }).then(function (info) {
        if (seq !== cell.seq) return;
        if (!info.ok) {
          var problem = new Error(info.detail || "没取到播放地址");
          problem.reason = info.reason;  // "unreachable"：连不上平台（Twitch 在国内要能访问国外网站）
          throw problem;
        }
        delete st.unreachable[p.id];  // 这次取到地址了
        fillMenu(info);
        // 斗鱼、抖音是 FLV；B站经本机中转来的是接好的 TS 流（info.kind 是 "mpegts"）
        var player = mpegts.createPlayer({ type: info.kind === "mpegts" ? "mpegts" : "flv", isLive: true, url: info.stream },
          { enableWorker: false, lazyLoad: false, liveBufferLatencyChasing: false, autoCleanupSourceBuffer: true,
            autoCleanupMaxBackwardDuration: 30, autoCleanupMinBackwardDuration: 15, stashInitialSize: 128 });
        cell.player = player;
        player.on(mpegts.Events.ERROR, function (type, detail) { failed(detail || type); });
        // 视频那头结束了（中转接不上了、平台断开了，或者主播下播）：不自动重连，写明白，给一个按钮
        player.on(mpegts.Events.LOADING_COMPLETE, function () {
          if (seq !== cell.seq) return;
          wait.hidden = false;
          wait.textContent = "直播断了。";
          var again = el("button", "watch-primary", "重新连接");
          again.type = "button";
          again.addEventListener("click", function () { cell.key = null; render(); });
          wait.append(again);
        });
        player.attachMediaElement(video);
        player.load();
        tryPlay();
      }).catch(function (e) { failed(e && e.message, e && e.reason); });
      return box;
    }

    // ---------- 平台的扫码登录（B站：登录了才能看原画）----------
    function loggedIn(platform) { return !!(st.accounts[platform] && st.accounts[platform].logged_in); }
    function post(url, fields) {  // 改东西的请求都要带面板的口令
      return fetch(url, { method: "POST", body: new URLSearchParams(Object.assign({ token: data.token }, fields || {})) })
        .then(function (r) { return r.json(); });
    }
    var login = { platform: null, name: "", key: null, timer: null };
    var loginDialog = $("login-dialog");
    function loginShow(text, opts) {
      opts = opts || {};
      $("login-status").textContent = text;
      $("login-qr-box").hidden = !opts.qr;
      $("login-refresh").hidden = !opts.refresh;
      $("login-logout").hidden = !opts.logout;
    }
    function loginAccount() {
      loginShow("已登录：" + (st.accounts[login.platform].name || login.name + "用户") + "。播放器右下角可以选原画了。", { logout: true });
    }
    function loginPoll() {
      if (!loginDialog.open || !login.key) return;
      var key = login.key;
      post(data.login[login.platform].poll, { key: key }).then(function (r) {
        if (!loginDialog.open || login.key !== key) return;
        if (r.state === "ok") {
          login.key = null;
          st.accounts[login.platform] = { logged_in: true, name: r.name };
          delete st.playFailed[st.sel];
          loginAccount();
          render();  // 正在看这个平台的选手：马上换成 Evo 自己的播放器
        } else if (r.state === "waiting" || r.state === "scanned") {
          if (r.state === "scanned") loginShow("扫到了，请在手机上点确认。", { qr: true });
          login.timer = setTimeout(loginPoll, 2000);
        } else {
          login.key = null;
          loginShow(r.state === "expired" ? "二维码过期了，换一个再扫。" : "登录没成功，换一个二维码再试。", { refresh: true });
        }
      }).catch(function () { login.timer = setTimeout(loginPoll, 3000); });
    }
    function loginQr() {
      clearTimeout(login.timer);
      login.key = null;
      loginShow("正在向" + login.name + "要二维码…");
      post(data.login[login.platform].start).then(function (r) {
        if (!loginDialog.open) return;
        if (!r.ok) { loginShow("没要到二维码：" + (r.detail || "连不上"), { refresh: true }); return; }
        login.key = r.key;
        $("login-qr").src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(r.svg);  // 当图片显示，不当网页的一部分
        loginShow("请用" + login.name + " App 扫码：打开手机" + login.name + " → 我的 → 扫一扫。", { qr: true });
        login.timer = setTimeout(loginPoll, 2000);
      }).catch(function () { loginShow("没要到二维码：连不上 Evo。", { refresh: true }); });
    }
    // 斗鱼：不是扫码，是在 Evo 窗口另开的小窗口里打开斗鱼官方的登录页（app_window.py 的 platform_login）。
    // 账号、密码、验证码都在斗鱼自己的网页上填；这一页只隔两秒问一次后台"登录好了没有"，登录凭证不经过这里
    function loginWaitWindow() {
      if (!loginDialog.open || login.key !== "window") return;
      var platform = login.platform;
      fetch(data.login[platform].state, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (r) {
        if (!loginDialog.open || login.key !== "window" || login.platform !== platform) return;
        if (r.logged_in) {
          login.key = null;
          st.accounts[platform] = { logged_in: true, name: r.name };
          loginAccount();
          render();  // 正在看这个平台的选手：重新开播，这次带着登录要原画
        } else {
          login.timer = setTimeout(loginWaitWindow, 2000);
        }
      }).catch(function () { login.timer = setTimeout(loginWaitWindow, 3000); });
    }
    function loginWindow() {
      clearTimeout(login.timer);
      login.key = null;
      var api = window.pywebview && window.pywebview.api;
      if (!api || !api.platform_login) {
        loginShow("要在 Evo 的窗口里才能登录" + login.name + "（现在是用浏览器打开的）。");
        return;
      }
      loginShow("正在打开" + login.name + "的登录窗口…");
      Promise.resolve(api.platform_login(login.platform, data.token)).then(function (opened) {
        if (!loginDialog.open) return;
        if (!opened) { loginShow("登录窗口没有打开，再试一次。", { refresh: true }); return; }
        loginShow("请在弹出来的小窗口里登录" + login.name + "（是" + login.name + "官方的登录页）。登录好了这里会自己变。", { refresh: true });
        login.key = "window";
        login.timer = setTimeout(loginWaitWindow, 2000);
      }).catch(function () { loginShow("登录窗口没有打开，再试一次。", { refresh: true }); });
    }
    function openLogin(platform, name) {
      var inWindow = optionalLogin(platform);
      login.platform = platform;
      login.name = name;
      $("h-login").textContent = name + (inWindow ? "登录" : "扫码登录");
      $("login-refresh").textContent = inWindow ? "重新打开登录窗口" : "换一个二维码";
      $("login-note").textContent = "登录以后能在 Evo 里看" + name + "的原画。登录信息只存在这台电脑上（加密保存），Evo 只用它向" + name + "要播放地址。";
      loginDialog.showModal();
      if (loggedIn(platform)) loginAccount(); else if (inWindow) loginWindow(); else loginQr();
    }
    $("login-close").addEventListener("click", function () { loginDialog.close(); });
    $("login-refresh").addEventListener("click", function () { if (optionalLogin(login.platform)) loginWindow(); else loginQr(); });
    $("login-logout").addEventListener("click", function () {
      post(data.login[login.platform].logout).catch(function () { return null; }).then(function () {
        st.accounts[login.platform] = { logged_in: false, name: "" };
        loginDialog.close();
        render();  // 回到平台官方的播放器
      });
    });
    loginDialog.addEventListener("close", function () { clearTimeout(login.timer); login.key = null; });
    loginDialog.addEventListener("click", function (e) { if (e.target === loginDialog) loginDialog.close(); });  // 点弹窗外面
    $("watch-login").addEventListener("click", function () {
      var p = st.sel ? byId[st.sel] : null;
      if (p && data.login[p.platform]) openLogin(p.platform, p.platform_name);
    });

    // 播放器报的原因写成看得懂的话（原样的那句写进运行记录）
    function failText(detail) {
      var text = String(detail || "");
      if (/HttpStatusCodeInvalid/i.test(text)) return "没取到视频";
      if (/Exception|Timeout|EarlyEof|Network/i.test(text)) return "连不上视频服务器或中途断了";
      if (/Format|Codec|Media|MSE/i.test(text)) return "这种视频放不了";
      return text || "没播成";
    }
    // 登录了、却退回了官方播放器：在播放器上面说明
    function renderFailed() {
      var p = st.sel ? byId[st.sel] : null;
      var show = !!p && /^embed:/.test(cells[st.focus].key || "") && !!st.playFailed[p.id] && !!data.login[p.platform] && loggedIn(p.platform);
      $("watch-failed").hidden = !show;
      if (show) $("watch-failed-text").textContent = p.platform_name + "原画没播成（" + st.playFailed[p.id] + "），现在用的是" + p.platform_name + "官方播放器，最高 720p。";
    }
    // 未登录需要登录才能换清晰度的平台（B站）：官方嵌入播放器无法切换清晰度，在播放器上方说明并给扫码登录按钮。
    // 点过"知道了"就记在这台电脑上（localStorage 的 evo-watch-embed-hint-平台），以后不再出现（2026-12-03 用户定的：免得每次都提醒，下面的登录按钮照旧在）
    function embedHintClosed(platform) {
      return !!st.embedHintClosed[platform] || saved("evo-watch-embed-hint-" + platform, "") === "closed";
    }
    function renderEmbedLogin() {
      var p = st.sel ? byId[st.sel] : null;
      var show = !!p && /^embed:/.test(cells[st.focus].key || "") && !!data.login[p.platform] && !loggedIn(p.platform) && !embedHintClosed(p.platform);
      $("watch-embed-login").hidden = !show;
      if (show) {
        $("watch-embed-login-text").textContent = "未登录" + p.platform_name + "时用的是官方播放器，无法切换清晰度（最高 720p）。扫码登录后即可切原画和清晰度。";
        $("watch-embed-login-go").textContent = "扫码登录" + p.platform_name;
      }
    }

    function renderApex() {
      var playing = cells.some(function (cell) { return /^(embed|play):/.test(cell.key || ""); });
      $("watch-apex").hidden = !(st.apex && !st.apexOk && playing);
    }

    function render() { renderList(); renderStage(); renderApex(); renderFailed(); renderEmbedLogin(); }

    function select(id) {
      var shown = cells.findIndex(function (cell) { return cell.id === id; });
      if (shown >= 0) st.focus = shown;  // 已经在别的格子里放着：选中那一格，不放两遍
      else cells[st.focus].id = id;
      st.sel = id;
      st.closed = false;
      var box = document.querySelector('.watch-p[data-player="' + CSS.escape(id) + '"]');
      if (box && box.closest("details")) box.closest("details").open = true;
      try { history.replaceState(null, "", "?p=" + encodeURIComponent(id)); } catch (e) {}
      render();
      applyAudio();
    }

    // 还没选人（也没点"关闭直播"）：自动选第一位在播的，先挑能在窗口里播的
    function autoSelect() {
      if (st.sel || st.closed || !st.status) return;
      var live = data.players.filter(function (p) { return isLive(p.id); });
      var pick = live.filter(function (p) { return canPlay(p) || canEmbed(p); })[0] || live[0];
      if (pick) select(pick.id);
    }

    // retry：Twitch 连不上时玩家点了"重试"（2026-11-25）：服务器忘掉刚才的"连不上"、马上重查，不用 50 秒内查过的
    function refresh(retry) {
      st.lastTry = Date.now();
      fetch(data.status_url + (retry ? (data.status_url.indexOf("?") < 0 ? "?" : "&") + "retry=1" : ""), { cache: "no-store" })
        .then(function (r) {
          if (r.status === 404) { location.reload(); throw new Error("gone"); }  // 这场赛事（主播名单）从赛程里拿掉了：回电竞页
          return r.json();
        })
        .then(function (r) {
          st.status = r.players;
          st.platforms = r.platforms;
          st.failed = false;
          if (retry) redrawDown();
          autoSelect();
          render();
        })
        .catch(function () { st.failed = true; if (retry) redrawDown(); render(); });
    }
    // 重试完了：显示"连不上 Twitch"的那几格重画（还是连不上时"正在重试…"的按钮要变回来），正在播的格子不动
    function redrawDown() {
      cells.forEach(function (c) { if (/:down$/.test(c.key || "")) c.key = null; });
    }
    function checkGame() {
      fetch(data.game_url, { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          st.apex = !!r.running;
          if (!st.apex) st.apexOk = false;
          renderApex();
        })
        .catch(function () {});
    }
    // 页面看不见时（最小化、切到别的程序）不问；回来以后超过 60 秒没问过就马上问一次
    function tick() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - st.lastTry >= 60000) refresh();
    }

    document.querySelectorAll(".watch-p").forEach(function (btn) {
      btn.addEventListener("click", function () { select(btn.dataset.player); });
    });
    // 队徽加载不出来（没连上、文件没了）：换回队名的第一个字。脚本运行以前就失败了的也算
    document.querySelectorAll(".watch-team-logo img").forEach(function (img) {
      function fallback() {
        var box = img.parentNode;
        if (!box) return;
        box.classList.remove("has-img");
        box.textContent = box.dataset.initial || "";
      }
      img.addEventListener("error", fallback);
      if (img.complete && img.naturalWidth === 0) fallback();
    });
    document.querySelectorAll("[data-layout]").forEach(function (btn) {
      btn.addEventListener("click", function () { setLayout(parseInt(btn.dataset.layout, 10), !!btn.dataset.grid); });
    });
    // 多屏全屏（2026-12-08 用户要的）：整个看直播区（#watch）全屏，屏幕上只有多屏那一块，格子照原来的摆法放大
    // （样式表 .watch:fullscreen）。单屏点控制条上的全屏也是这样全屏（2026-12-08）。
    // 右边一栏藏在屏幕右边外面：鼠标移到屏幕最右边就滑出来，像平时一样点人换直播；
    // 鼠标离开这一栏（或者用键盘离开）就收回去，退出全屏时也收好
    var side = $("watch-side"), sideTimer = 0;
    function wallFull() { return document.fullscreenElement === watchBox; }
    function slideSide(on) { clearTimeout(sideTimer); side.classList.toggle("open", on); }
    $("watch-wall-full").addEventListener("click", function () {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (multi() && watchBox.requestFullscreen) watchBox.requestFullscreen();
    });
    $("watch-edge").addEventListener("mouseenter", function () { if (wallFull()) slideSide(true); });
    side.addEventListener("mouseenter", function () { clearTimeout(sideTimer); });
    function hideSideSoon() {
      if (!wallFull() || !side.classList.contains("open")) return;
      clearTimeout(sideTimer);
      sideTimer = setTimeout(function () { slideSide(false); }, 300);
    }
    side.addEventListener("mouseleave", hideSideSoon);
    // 两道保险：鼠标从这一栏直接移到嵌进来的平台播放器（B站官方播放器）上时，这一栏有时收不到"离开"：
    // 鼠标进了播放器那一块就收（这一栏盖在上面，碰到播放器那一块说明已经不在这一栏上），点进嵌入的播放器（页面失去焦点）也收
    stageBox.addEventListener("mouseover", hideSideSoon);
    window.addEventListener("blur", function () { if (wallFull()) slideSide(false); });
    side.addEventListener("focusin", function () { if (wallFull()) slideSide(true); });
    side.addEventListener("focusout", function (e) {
      if (wallFull() && !side.contains(e.relatedTarget) && !side.matches(":hover")) slideSide(false);
    });
    document.addEventListener("fullscreenchange", function () { if (!wallFull()) slideSide(false); });
    document.querySelectorAll("[data-main-more]").forEach(function (btn) {  // 主舞台里"没开播的 N 路"
      btn.addEventListener("click", function () { st.mainOpen = !st.mainOpen; renderList(); });
    });
    document.querySelectorAll("[data-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        st.filter = btn.dataset.filter;
        document.querySelectorAll("[data-filter]").forEach(function (other) {
          other.classList.toggle("on", other === btn);
          other.setAttribute("aria-pressed", other === btn ? "true" : "false");
        });
        renderList();
      });
    });
    // 收起 / 展开右边那一栏（2026-11-22 用户要的）：记在这台电脑上，下次打开照旧
    var sideToggle = $("watch-side-toggle");
    function showSide(on) {
      $("watch").classList.toggle("side-off", !on);
      var label = (on ? "收起" : "展开") + "右边的" + sideToggle.dataset.name;
      sideToggle.title = label;
      sideToggle.setAttribute("aria-label", label);
      sideToggle.setAttribute("aria-expanded", on ? "true" : "false");
    }
    sideToggle.addEventListener("click", function () {
      var on = $("watch").classList.contains("side-off");
      save("evo-watch-side", on ? "1" : "0");
      showSide(on);
    });
    showSide(saved("evo-watch-side", "1") !== "0");
    $("watch-failed-retry").addEventListener("click", function () { if (st.sel) { delete st.playFailed[st.sel]; delete st.unreachable[st.sel]; render(); } });
    $("watch-embed-login-go").addEventListener("click", function () {
      var p = st.sel ? byId[st.sel] : null;
      if (p && data.login[p.platform]) openLogin(p.platform, p.platform_name);
    });
    $("watch-embed-login-close").addEventListener("click", function () {
      var p = st.sel ? byId[st.sel] : null;
      if (p) {
        st.embedHintClosed[p.platform] = true;  // 存不了 localStorage 时，至少这次打开不再出现
        save("evo-watch-embed-hint-" + p.platform, "closed");
      }
      renderEmbedLogin();
    });
    $("watch-apex-keep").addEventListener("click", function () { st.apexOk = true; renderApex(); });
    $("watch-apex-close").addEventListener("click", function () { st.closed = true; render(); });
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pagehide", stopAll);  // 离开这一页：播放器停下，中转那头跟着断开
    window.evoFollow.onChange(function () { renderFav(); renderList(); renderInfo(); });
    window.evoFollow.onFail(function (text) {  // 没保存上、满了：用播放器上面那条提示说一句
      $("watch-failed-text").textContent = text;
      $("watch-failed-retry").hidden = true;
      $("watch-failed").hidden = false;
      setTimeout(function () { $("watch-failed-retry").hidden = false; renderFailed(); }, 8000);
    });
    // 赛事的看直播页：队伍按队名排（2026-12-08 用户要的，原来照赛程里的顺序；服务器画的还是赛程的顺序）。
    // 主舞台那一栏照旧在最前面；队伍的先后不随开播变
    Array.prototype.slice.call(document.querySelectorAll("#watch-list > details[data-team]:not([data-main])")).sort(function (a, b) {
      return byName(a.querySelector(".watch-team-name").textContent.trim(), b.querySelector(".watch-team-name").textContent.trim());
    }).forEach(function (box) { $("watch-list").insertBefore(box, $("watch-none")); });
    renderFav();
    cells.push(makeCell(0));
    screen.appendChild(cells[0].node);
    cells[0].id = st.sel;
    if (st.sel) {
      var first = document.querySelector('.watch-p[data-player="' + CSS.escape(st.sel) + '"]');
      if (first && first.closest("details")) first.closest("details").open = true;
    }
    render();
    refresh();
    checkGame();
    setInterval(tick, 5000);
    setInterval(function () { if (document.visibilityState === "visible") checkGame(); }, 10000);
  })();
