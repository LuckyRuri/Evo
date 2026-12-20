    // 剪高光：滑块一动，旁边的"前 N 秒 / 后 N 秒"、填色的那一段（--fill）跟着变（读屏软件念"N 秒"）；没勾的事件那一行变淡（照样能调）；
    // 录制模式、高光包括、高级选项秒数和"恢复默认的秒数"全部自动保存（不刷新页面，2026-11-26 用户要求）
    (function () {
      var form = document.getElementById("rec-highlights");
      if (!form) return;
      var status = document.getElementById("rec-hl-status");
      var timer = null, seq = 0, fade = null;
      function syncRange(r) {
        var out = document.getElementById(r.id + "-v");
        if (out) out.textContent = r.dataset.hlSide + " " + r.value + " 秒";
        r.setAttribute("aria-valuetext", r.value + " 秒");
        r.style.setProperty("--fill", (r.value / r.max * 100) + "%");
      }
      function say(text, isError) {
        if (!status) return;
        clearTimeout(fade);
        status.textContent = text;
        status.className = "setting-desc rec-note-line " + (isError ? "update-error" : "rec-saved");
        status.setAttribute("role", isError ? "alert" : "status");
        if (!isError && text) {
          fade = setTimeout(function () { status.textContent = ""; }, 2600);
        }
      }
      function save(reset) {
        clearTimeout(timer);
        var id = ++seq;
        var body = new FormData(form);
        if (reset) body.set("reset", "1");
        else body.delete("reset");
        fetch(form.action, { method: "POST", body: body, headers: { "X-Evo-Fetch": "1" } })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok && d.ok, data: d }; }); })
          .then(function (res) {
            if (id !== seq) return;
            if (!res.ok) { say(res.data.error || "没保存", true); return; }
            if (reset && res.data.picked) {
              Object.keys(res.data.picked).forEach(function (kind) {
                var item = res.data.picked[kind];
                ["before", "after"].forEach(function (side) {
                  var r = document.getElementById("hl-" + side + "-" + kind);
                  if (r && item[side] !== undefined) { r.value = String(item[side]); syncRange(r); }
                });
              });
            }
            say(res.data.text || "已保存", false);
          })
          .catch(function () { if (id === seq) say("没保存：Evo 没有回答", true); });
      }
      form.querySelectorAll(".rec-hl-row input[type=range]").forEach(function (r) {
        r.addEventListener("input", function () { syncRange(r); });
        r.addEventListener("change", function () {
          clearTimeout(timer);
          timer = setTimeout(function () { save(false); }, 250);
        });
      });
      form.querySelectorAll("[data-hl-on]").forEach(function (box) {
        var row = form.querySelector('[data-hl-row="' + box.dataset.hlOn + '"]');
        box.addEventListener("change", function () {
          if (row) row.classList.toggle("off", !box.checked);
          save(false);
        });
      });
      var modeSel = document.getElementById("rec-mode");
      var keepForm = document.getElementById("rec-keep-form");
      if (modeSel) modeSel.addEventListener("change", function () {
        if (keepForm) keepForm.hidden = modeSel.value !== "full";
        save(false);
      });
      var resetBtn = form.querySelector(".rec-hl-reset");
      if (resetBtn) resetBtn.addEventListener("click", function (e) { e.preventDefault(); save(true); });
    })();
    // 整局保留条件（2026-12-04）：切"只保留满足条件的局"露出条件勾选和最少击杀数，改了自动保存
    // 2026-12-08：「只保留吃鸡局」是个预设（只留吃鸡，不用勾），选它时条件勾选照样藏着
    (function () {
      var form = document.getElementById("rec-keep-form");
      if (!form) return;
      var modeSel = document.getElementById("rec-keep-mode");
      var opts = document.getElementById("rec-keep-options");
      var killBox = form.querySelector('[data-keep-on="kill"]');
      var killsWrap = document.getElementById("rec-keep-kills-wrap");
      var minKills = document.getElementById("rec-keep-min-kills");
      var status = document.getElementById("rec-keep-status");
      var seq = 0, fade = null;
      function say(text, isError) {
        if (!status) return;
        clearTimeout(fade);
        status.textContent = text;
        status.className = "setting-desc rec-note-line " + (isError ? "update-error" : "rec-saved");
        status.setAttribute("role", isError ? "alert" : "status");
        if (!isError && text) fade = setTimeout(function () { status.textContent = ""; }, 2600);
      }
      function syncUi() {
        if (opts && modeSel) opts.hidden = modeSel.value !== "filtered";
        if (killsWrap && killBox) killsWrap.hidden = !killBox.checked;
      }
      function syncRules(rules) {
        if (!rules || typeof rules !== "object") return;
        if (Array.isArray(rules.events)) {
          form.querySelectorAll("[data-keep-on]").forEach(function (box) {
            box.checked = rules.events.indexOf(box.dataset.keepOn) !== -1;
          });
        }
        if (minKills && rules.min_kills != null) minKills.value = String(rules.min_kills);
        syncUi();
      }
      function save() {
        var id = ++seq;
        fetch(form.action, { method: "POST", body: new FormData(form), headers: { "X-Evo-Fetch": "1" } })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok && d.ok, data: d }; }); })
          .then(function (res) {
            if (id !== seq) return;
            if (!res.ok) { say(res.data.error || "没保存", true); return; }
            syncRules(res.data.rules);
            say(res.data.text || "已保存", false);
          })
          .catch(function () { if (id === seq) say("没保存：Evo 没有回答", true); });
      }
      if (modeSel) modeSel.addEventListener("change", function () { syncUi(); save(); });
      form.querySelectorAll("[data-keep-on]").forEach(function (box) {
        box.addEventListener("change", function () { syncUi(); save(); });
      });
      if (minKills) minKills.addEventListener("change", save);
    })();
    // 画质那几项一改，下面那一行跟着换（每种组合的估算在 data-estimates 里，panel_recordings.estimate）；
    // 画质下拉框每一档后面的码率跟着分辨率、帧数、编码格式换（data-quality-labels）；选"自定义"才显示码率那一行（2026-11-28）
    (function () {
      var form = document.getElementById("rec-quality");
      if (!form) return;
      var table = JSON.parse(form.dataset.estimates || "{}"), out = document.getElementById("rec-estimate");
      var labels = JSON.parse(form.dataset.qualityLabels || "{}"), kbpsRow = document.getElementById("rec-kbps-row");
      var deviceRow = document.getElementById("rec-device-row");  // 录哪个播放设备：只在"电脑上所有的声音"时显示
      var av1Note = document.getElementById("rec-codec-av1-note");  // "AV1 发不了微信、QQ"那句：只在选着 AV1 时显示
      var hevcNote = document.getElementById("rec-codec-hevc-note");  // H.265 降级提示：只在选着 H.265 时显示
      form.addEventListener("change", function () {
        var f = form.elements, custom = f.quality.value === "custom";
        var names = labels[[f.size.value, f.fps.value, f.codec.value].join("|")] || {};
        Array.prototype.forEach.call(f.quality.options, function (o) { if (names[o.value]) o.textContent = names[o.value]; });
        if (kbpsRow) kbpsRow.hidden = !custom;
        if (deviceRow && f.audio_source) deviceRow.hidden = f.audio_source.value !== "system";
        if (av1Note && f.codec) av1Note.hidden = f.codec.value !== "av1";
        if (hevcNote && f.codec) hevcNote.hidden = f.codec.value !== "hevc";
        var text = table[custom ? "custom|" + f.kbps.value : [f.size.value, f.fps.value, f.quality.value, f.codec.value].join("|")];
        if (text) out.textContent = text;
      });
    })();
    // AV1 / H.265：显卡编得了，Evo 窗口（WebView2）也要放得了才能选（AV1 2026-11-26、H.265 2026-12-09）。
    // 两种都靠 Windows 的解码扩展：AV1 要"AV1 视频扩展"、H.265 要"HEVC 视频扩展"（Edge 走 MediaFoundation，
    // 和 Chrome 自己调 D3D11VA 不一样），所以按这台电脑的 WebView2 自己说的算。
    // 放不了：和显卡编不了一样变灰、标"不能选"，原因写在左边说明下面；本来选着它的换回第一种能选的
    (function () {
      var select = document.getElementById("rec-codec");
      if (!select) return;
      var video = document.createElement("video"), why = document.getElementById("rec-codec-why");
      // codec 串要写到 profile / level：只写 "hvc1" 时 Chromium 一律回 "no"，会把放得了的电脑判成放不了（2026-12-09 实测）
      [["av1", 'video/mp4; codecs="av01.0.08M.08"', "Evo 窗口放不了 AV1，可以装微软的“AV1 视频扩展”试试"],
       ["hevc", 'video/mp4; codecs="hvc1.1.6.L153.B0"', "Evo 窗口放不了 H.265，可以装微软的“HEVC 视频扩展”试试"]
      ].forEach(function (one) {
        if (video.canPlayType(one[1])) return;
        var option = select.querySelector('option[value="' + one[0] + '"]');
        if (!option || option.disabled) return;
        option.disabled = true;
        option.textContent = option.textContent + "（不能选）";
        if (why) why.textContent = [why.textContent, one[2]].filter(Boolean).join("；");
        if (select.value === one[0]) {
          var first = select.querySelector("option:not([disabled])");
          if (first) { select.value = first.value; select.dispatchEvent(new Event("change", {bubbles: true})); }
        }
      });
    })();
    // 麦克风音量：拖动时数字跟着变，松手 0.3 秒后保存（不刷新页面）；正在放测试录音时音量马上跟着变。
    // "测试"：录几秒（音量条跟着跳），录完取回来按滑块的音量放（Web Audio 增益，200% 能放大；放的时候音量条也跟着跳，
    // 拖滑块能看出大小）；"再听一遍"不重录
    (function () {
      var form = document.getElementById("rec-mic-form");
      if (!form) return;
      var slider = document.getElementById("rec-mic-volume"), shown = document.getElementById("rec-mic-volume-value");
      var status = document.getElementById("rec-mic-status"), level = document.getElementById("rec-mic-level");
      var meterBox = document.getElementById("rec-mic-meter") || form.querySelector(".rec-meter");
      var testBtn = document.getElementById("rec-mic-test"), replayBtn = document.getElementById("rec-mic-replay");
      var headers = { "X-Evo-Fetch": "1" }, timer = null, ctx = null, buffer = null, gain = null, playing = null;
      function say(text) { status.textContent = text; }
      function setMeterVisible(visible) {
        if (meterBox) meterBox.hidden = !visible;
        if (!visible) level.style.width = "0%";
      }
      // 音量条按分贝：-60 dB 到 0 dB 对应 0–100%（正常说话大约三分之二，安静时一小截），和 Zoom、Discord 的一样
      function show(peak) {
        var db = peak > 0 ? 20 * Math.log10(peak) : -60;
        level.style.width = Math.max(0, Math.min(100, Math.round((db + 60) / 60 * 100))) + "%";
      }
      slider.addEventListener("input", function () {
        shown.textContent = slider.value + "%";
        slider.setAttribute("aria-valuetext", slider.value + "%");
        if (gain) gain.gain.value = slider.value / 100;
      });
      slider.addEventListener("change", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          fetch(form.action, { method: "POST", body: new FormData(form), headers: headers })
            .then(function (r) { if (!r.ok) throw new Error(); })
            .catch(function () { shown.textContent = "没存上"; });
        }, 300);
      });
      function play() {
        if (!buffer) return;
        if (playing) { try { playing.stop(); } catch (e) {} }
        var src = ctx.createBufferSource();
        gain = ctx.createGain();
        gain.gain.value = slider.value / 100;
        src.buffer = buffer;
        var meter = ctx.createAnalyser(), samples = new Float32Array(meter.fftSize);
        src.connect(gain).connect(meter).connect(ctx.destination);
        src.onended = function () {
          if (playing === src) { playing = null; setMeterVisible(false); say("放完了。觉得小就往右拖，再点“再听一遍”"); }
        };
        playing = src;
        setMeterVisible(true);
        src.start();
        (function tick() {
          if (playing !== src) return;
          meter.getFloatTimeDomainData(samples);
          var peak = 0;
          for (var i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
          show(peak);
          requestAnimationFrame(tick);
        })();
        say("正在放刚才录的（按现在的音量 " + slider.value + "%）");
      }
      function poll() {
        fetch(form.dataset.status, { headers: headers }).then(function (r) { return r.json(); }).then(function (s) {
          // 内置 OBS 先启动约 1–2 秒（2026-11-30 改成用内置 OBS 录）：这段时间说的话录不进去，提示等一下再说
          form.setAttribute("aria-busy", s.state === "starting" || s.state === "recording" ? "true" : "false");
          if (s.state === "starting") {
            setMeterVisible(false);
            if (status.dataset.left !== "starting") { status.dataset.left = "starting"; say("正在准备麦克风，马上开始录…"); }
            setTimeout(poll, 150);
          } else if (s.state === "recording") {
            setMeterVisible(true);
            show(s.level);
            var left = Math.ceil(s.left);
            if (status.dataset.left !== String(left)) { status.dataset.left = String(left); say("正在录：说几句话，还剩 " + left + " 秒"); }
            setTimeout(poll, 120);
          } else if (s.state === "done") {
            setMeterVisible(false);
            fetch(form.dataset.audio + "?t=" + Date.now()).then(function (r) { return r.arrayBuffer(); })
              .then(function (data) { return ctx.decodeAudioData(data); })
              .then(function (decoded) { buffer = decoded; testBtn.disabled = false; replayBtn.hidden = false; play(); })
              .catch(function () { setMeterVisible(false); testBtn.disabled = false; say("录好了，但放不出来"); });
          } else {
            setMeterVisible(false);
            testBtn.disabled = false;
            say(s.error ? "测试不了：" + s.error : "没录到");
          }
        }).catch(function () { setMeterVisible(false); testBtn.disabled = false; say("测试不了：Evo 没有回答"); });
      }
      testBtn.addEventListener("click", function () {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (playing) { try { playing.stop(); } catch (e) {} playing = null; }
        setMeterVisible(false);
        testBtn.disabled = true;
        replayBtn.hidden = true;
        delete status.dataset.left;
        say("准备录音……");
        var body = new FormData(), pick = document.getElementById("rec-mic-device");
        body.append("token", form.elements.token.value);
        if (pick) body.append("device", pick.value);  // 录下拉框里现在选的那个麦克风（反馈版 #19）
        fetch(form.dataset.test, { method: "POST", body: body, headers: headers }).then(function (r) { return r.json(); })
          .then(function (r) {
            if (!r.ok) { setMeterVisible(false); testBtn.disabled = false; say(r.error || "测试不了"); return; }
            poll();
          })
          .catch(function () { setMeterVisible(false); testBtn.disabled = false; say("测试不了：Evo 没有回答"); });
      });
      replayBtn.addEventListener("click", play);
    })();
  
