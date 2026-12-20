  (function () {
    var list = document.getElementById("rec-list");
    var start = document.getElementById("rec-select-btn");
    var bar = document.getElementById("rec-bulk-bar");
    var count = document.getElementById("rec-bulk-count");
    var all = document.getElementById("rec-bulk-all");
    var del = document.getElementById("rec-bulk-delete");
    var exp = document.getElementById("rec-bulk-export");
    var dialog = document.getElementById("rec-bulk-dialog");
    var title = document.getElementById("h-rec-bulk");
    var desc = document.getElementById("rec-bulk-desc");
    var go = document.getElementById("rec-bulk-go");
    var boxes = Array.prototype.slice.call(list.querySelectorAll(".rec-check"));
    var links = list.querySelectorAll(".rec-title a");
    var last = null, shift = false;

    function sizeText(n) {  // 和 panel_recordings.size_text 一样
      return n >= 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : Math.round(n / 1048576) + " MB";
    }
    function picked() { return boxes.filter(function (b) { return b.checked; }); }
    function sum(items, key) { return items.reduce(function (s, b) { return s + Number(b.dataset[key] || 0); }, 0); }
    function update() {
      var on = picked();
      count.textContent = on.length ? "已选 " + on.length + " 局 · 共 " + sizeText(sum(on, "size"))
                                    : "点卡片选择录像，按住 Shift 可以连着选";
      del.disabled = !on.length;
      exp.disabled = !on.length;
      all.textContent = on.length === boxes.length ? "全不选" : "全选";
    }
    function setMode(on) {
      list.classList.toggle("selecting", on);
      bar.hidden = !on;
      start.hidden = on;
      Array.prototype.forEach.call(links, function (a) {  // 多选时 Tab 只走勾选框，不跑到"打开播放"的链接上
        if (on) a.setAttribute("tabindex", "-1"); else a.removeAttribute("tabindex");
      });
      if (on) { update(); boxes[0].focus(); }
      else { boxes.forEach(function (b) { b.checked = false; }); last = null; start.focus(); }
    }

    start.hidden = false;
    start.addEventListener("click", function () { setMode(true); });
    document.getElementById("rec-bulk-cancel").addEventListener("click", function () { setMode(false); });
    all.addEventListener("click", function () {
      var every = picked().length !== boxes.length;
      boxes.forEach(function (b) { b.checked = every; });
      update();
    });
    // 按住 Shift 点：从上一次点的那张到这张都变成和这张一样
    list.addEventListener("click", function (e) { shift = e.shiftKey; }, true);
    boxes.forEach(function (b, i) {
      b.addEventListener("change", function () {
        if (shift && last !== null) {
          var lo = Math.min(last, i), hi = Math.max(last, i);
          for (var k = lo; k <= hi; k++) boxes[k].checked = b.checked;
        }
        last = i; shift = false;
        update();
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && list.classList.contains("selecting") && !dialog.open) setMode(false);
    });

    del.addEventListener("click", function () {
      var on = picked(), clips = sum(on, "clips"), edits = sum(on, "edits"), extra = [];
      if (clips) extra.push(clips + " 段高光");
      if (edits) extra.push(edits + " 个快速剪辑");
      title.textContent = "删除 " + on.length + " 局录像？";
      desc.textContent = "一共 " + sizeText(sum(on, "size")) + (extra.length ? "（包括 " + extra.join("、") + "）" : "")
        + "，会从电脑上删掉，不能恢复。";
      dialog.showModal();
    });
    document.getElementById("rec-bulk-back").addEventListener("click", function () { dialog.close(); });
    dialog.querySelector("form").addEventListener("submit", function () {
      go.disabled = true;
      go.textContent = "正在删除…";
    });
    // 多选里的"导出 JSON"（PR #120）：只导出勾的几局（g），和上面"导出 JSON"是同一个下载链接
    exp.addEventListener("click", function () {
      var query = new URLSearchParams();
      picked().forEach(function (b) { query.append("g", b.value); });
      location.href = exp.dataset.href + "?" + query.toString();
    });
  })();

  // "删除筛选结果…"（PR #120）：确认框里的局数、大小是服务端算好的，这里只管打开、关上
  (function () {
    var button = document.getElementById("rec-filter-delete");
    var dialog = document.getElementById("rec-purge-dialog");
    if (!button || !dialog) return;
    var go = document.getElementById("rec-purge-go");
    button.hidden = false;
    button.addEventListener("click", function () { dialog.showModal(); });
    document.getElementById("rec-purge-back").addEventListener("click", function () { dialog.close(); });
    dialog.querySelector("form").addEventListener("submit", function () {
      stayPut();
      go.disabled = true;
      go.textContent = "正在删除…";
    });
  })();

  // 删完刷新列表以后停在原来的滚动位置：提交前记下这一页的网址（下面那段比一比，列表换了就不停在旧位置），
  // 位置在离开这一页时记好（evo-rec-top）。base.html 只在没有提示消息时回到原位，删完有一条提示，所以这里单独记
  // （反馈版 #87、#209、#224、#228；2026-12-08 审 PR #103）
  function stayPut() {
    try { sessionStorage.setItem("evo-rec-keep", location.pathname + location.search); } catch (e) {}
  }

  // 右键卡片弹菜单（反馈版 #87、#209、#224、#228）：自己写的一层 div，绝对定位在鼠标那里；Esc、点别处、滚动都关掉。
  // 菜单项是按钮，"删除这个录像"点了先弹确认框（文件名、多大、不能恢复），确认以后照原来的删除接口提交（一局全删）
  (function () {
    var list = document.getElementById("rec-list");
    var menu = document.getElementById("rec-menu");
    var dialog = document.getElementById("rec-del-dialog");
    if (!list || !menu || !dialog) return;
    var item = menu.querySelector('.rec-menu-item[data-act="delete"]');
    var items = Array.prototype.slice.call(menu.querySelectorAll(".rec-menu-item"));
    var showForm = document.getElementById("rec-show-file");
    var trigger = null;  // 从"…"按钮打开时是那个按钮，关掉以后焦点回到它
    var desc = document.getElementById("rec-del-desc");
    var field = dialog.querySelector('input[name="g"]');
    var go = document.getElementById("rec-del-go");
    var card = null;

    function close(refocus) {
      menu.hidden = true;
      if (card) card.classList.remove("menu-open");
      card = null;
      if (trigger) {
        trigger.setAttribute("aria-expanded", "false");
        if (refocus) trigger.focus({ preventScroll: true });
      }
      trigger = null;
    }
    function open(on, x, y, from) {
      close();
      card = on;
      card.classList.add("menu-open");
      var box = list.getBoundingClientRect();
      menu.hidden = false;  // 先显示才量得到宽高
      if (from) {  // 从"…"打开：右边和按钮对齐，摆在按钮下面
        trigger = from;
        from.setAttribute("aria-expanded", "true");
        x = from.getBoundingClientRect().right - menu.offsetWidth;
      }
      var left = Math.max(0, Math.min(x - box.left, list.clientWidth - menu.offsetWidth - 4));
      menu.style.left = left + "px";
      menu.style.top = Math.max(0, y - box.top) + "px";
      items[0].focus({ preventScroll: true });
    }
    list.querySelectorAll(".rec-more").forEach(function (more) {
      more.hidden = false;
      more.addEventListener("click", function () {
        if (trigger === more) { close(true); return; }
        open(more.closest(".rec-card"), 0, more.getBoundingClientRect().bottom + 4, more);
      });
    });
    menu.addEventListener("keydown", function (e) {  // 上下键、Home、End 在菜单项之间移
      var i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") i = (i + 1) % items.length;
      else if (e.key === "ArrowUp") i = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") i = 0;
      else if (e.key === "End") i = items.length - 1;
      else if (e.key === "Tab") { close(true); return; }
      else return;
      e.preventDefault();
      items[i].focus({ preventScroll: true });  // 不滚动：一滚动菜单就关了
    });
    menu.querySelector('.rec-menu-item[data-act="show"]').addEventListener("click", function () {
      if (!card) return;
      showForm.elements.v.value = card.dataset.video;
      close(true);
      showForm.submit();
    });
    list.addEventListener("contextmenu", function (e) {
      var on = e.target.closest ? e.target.closest(".rec-card") : null;
      if (!on) return;  // 只有卡片上有菜单
      e.preventDefault();
      var x = e.clientX, y = e.clientY;
      if (!x && !y) {  // 键盘按出来的（Shift+F10、菜单键）：摆在卡片左上角
        var box = on.getBoundingClientRect();
        x = box.left + 12;
        y = box.top + 12;
      }
      open(on, x, y);
    });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !menu.contains(e.target) && !(e.target.closest && e.target.closest(".rec-more"))) close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden && !dialog.open) {
        e.preventDefault();  // 别把 Evo 的窗口一起关掉
        close(true);
      }
    });
    window.addEventListener("scroll", function () { if (!menu.hidden) close(); }, true);
    window.addEventListener("resize", function () { if (!menu.hidden) close(); });

    item.addEventListener("click", function () {
      if (!card) return;
      var d = card.dataset, extra = [];
      if (Number(d.clips)) extra.push(d.clips + " 段高光");
      if (Number(d.edits)) extra.push(d.edits + " 个快速剪辑");
      desc.textContent = d.file + "（共 " + d.size + (extra.length ? "，包括 " + extra.join("、") : "")
        + "），会从电脑上删掉，不能恢复。";
      field.value = d.group;
      close();
      dialog.showModal();
    });
    document.getElementById("rec-del-back").addEventListener("click", function () { dialog.close(); });
    dialog.querySelector("form").addEventListener("submit", function () {
      stayPut();
      go.disabled = true;
      go.textContent = "正在删除…";
    });
  })();

  // 按日期清理（反馈版 #87、#209、#224、#228）：选一个区间，先问服务端会删掉哪几局、共多大（dry=1），
  // 预览回来把那几局的 id 放进表单（#rec-range-ids），确认时只删这几个 id——预览以后刚录完的一局不会被删
  (function () {
    var button = document.getElementById("rec-range-btn");
    var dialog = document.getElementById("rec-range-dialog");
    if (!button || !dialog) return;
    button.hidden = false;
    var form = document.getElementById("rec-range-form");
    var desc = document.getElementById("rec-range-desc");
    var check = document.getElementById("rec-range-check");
    var go = document.getElementById("rec-range-go");
    var idBox = document.getElementById("rec-range-ids");
    var hint = desc.textContent;

    function clearIds() { idBox.innerHTML = ""; }  // 删的一直是刚才算出来的那几局，换了日期就作废
    function setIds(list) {
      clearIds();
      (list || []).forEach(function (gid) {
        var input = document.createElement("input");
        input.type = "hidden";
        input.name = "id";
        input.value = gid;
        idBox.appendChild(input);
      });
    }

    button.addEventListener("click", function () {
      form.reset();
      clearIds();
      desc.textContent = hint;
      check.disabled = false;
      check.textContent = "查看会删掉什么";
      go.disabled = true;
      go.textContent = "删除";
      dialog.showModal();
    });
    document.getElementById("rec-range-back").addEventListener("click", function () {
      clearIds();
      dialog.close();
    });
    form.addEventListener("input", function () {  // 换了日期：要重新算一次才让删
      clearIds();
      go.disabled = true;
      desc.textContent = hint;
      if (!check.disabled) check.textContent = "查看会删掉什么";
    });
    check.addEventListener("click", function () {
      if (!form.reportValidity()) return;
      var body = new FormData(form);
      body.append("dry", "1");  // 只看，不删
      check.disabled = true;
      check.textContent = "正在算…";
      go.disabled = true;
      desc.textContent = "正在算这段时间会删掉多少…";
      fetch(form.action, { method: "POST", body: body, headers: { "X-Evo-Fetch": "1" } })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          desc.textContent = data.text;
          setIds(data.ids);
          check.disabled = false;
          check.textContent = "重新算";
          go.disabled = !(data.ok && (data.ids || []).length);
        })
        .catch(function () {
          desc.textContent = "没算成：Evo 没有回应，再试一次。";
          clearIds();
          check.disabled = false;
          check.textContent = "查看会删掉什么";
        });
    });
    form.addEventListener("submit", function (e) {
      if (go.disabled) {  // 没算过、或者算出来没有可删的：不让提交
        e.preventDefault();
        return;
      }
      stayPut();
      go.disabled = true;
      go.textContent = "正在删除…";
    });
  })();

  // 从播放页回来（点"‹ 录像"、侧边栏的"录像"、后退）：停在原来翻到的地方，刚看的那局不在眼前时滚到它（2026-12-04）。
  // base.html 的滚动记忆只记上一页，看完一局它记的是播放页，列表会跳回顶部。播放页把这一局的 id 记在 evo-rec-watched
  (function () {
    var inApp = document.documentElement.classList.contains("in-app");
    var scroller = inApp ? document.body : document.scrollingElement;
    var watched = null, top = 0, fromWatch = false, keep = false;
    try {
      var prev = JSON.parse(sessionStorage.getItem("evo-scroll") || "null");
      fromWatch = !!(prev && typeof prev[0] === "string" && prev[0].indexOf("/recordings/watch?") === 0);
      watched = sessionStorage.getItem("evo-rec-watched");
      top = Number(sessionStorage.getItem("evo-rec-top")) || 0;
      keep = sessionStorage.getItem("evo-rec-keep") === location.pathname + location.search;  // 刚删完（右键删除、按日期清理）而且还是同一页：提示在最上面，列表照样停在原来的位置
      sessionStorage.removeItem("evo-rec-watched");
      sessionStorage.removeItem("evo-rec-keep");
    } catch (e) {}
    window.addEventListener("pagehide", function () {
      try { sessionStorage.setItem("evo-rec-top", String(scroller.scrollTop)); } catch (e) {}
    });
    window.addEventListener("pageshow", function (e) {  // 后退时整页从缓存里拿回来：位置本来就在，记号用掉
      if (e.persisted) try { sessionStorage.removeItem("evo-rec-watched"); } catch (err) {}
    });
    if (keep) { scroller.scrollTop = top; return; }
    if (!fromWatch || !watched || document.querySelector(".flash")) return;  // 有提示消息（如刚删掉）时照旧从顶部看起，和 base.html 一样
    scroller.scrollTop = top;
    var card = Array.prototype.filter.call(document.querySelectorAll(".rec-grid > li"), function (li) {
      return li.dataset.group === watched;
    })[0];
    if (card) {
      var r = card.getBoundingClientRect();
      var viewTop = inApp ? scroller.getBoundingClientRect().top : 0;
      if (r.top < viewTop || r.bottom > window.innerHeight) card.scrollIntoView({ block: "center" });
    }
  })();
