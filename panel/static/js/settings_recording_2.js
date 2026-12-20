    (function () {
      var form = document.getElementById("rec-test-form");
      var button = document.getElementById("rec-test-button");
      var save = document.getElementById("rec-test-save"), discard = document.getElementById("rec-test-discard");
      var busy = document.getElementById("rec-test-busy");
      var openBtn = document.getElementById("rec-test-open"), deleteBtn = document.getElementById("rec-test-delete");
      var status = document.getElementById("rec-test-status");
      var video = document.getElementById("rec-test-video");
      var seq = 0, phase = "idle", videoLoaded = false;

      function say(message, error) {
        status.classList.toggle("update-error", !!error);
        if (status.textContent !== message) status.textContent = message;
      }
      function clearVideo() {
        videoLoaded = false;
        if (video.getAttribute("src") || !video.hidden) {
          video.pause();
          video.removeAttribute("src");
          video.load();
          video.hidden = true;
        }
      }
      function controls(state, busyText) {
        phase = state;
        var isIdle = state === "idle" || state === "discarded" || state === "error";
        var isStarting = state === "starting";
        var isRecording = state === "recording";
        var isSaving = state === "saving";
        var isDone = state === "done";

        button.hidden = !(isIdle || isDone);
        button.disabled = false;
        button.textContent = isDone ? "重新试录" : "开始试录";

        save.hidden = !isRecording;
        save.disabled = false;

        discard.hidden = !(isStarting || isRecording);
        discard.disabled = false;
        discard.textContent = isStarting ? "取消试录" : "取消";

        busy.hidden = !isSaving;
        busy.disabled = true;
        if (busyText) busy.textContent = busyText;
        else if (!isSaving) busy.textContent = "正在处理…";

        openBtn.hidden = !isDone;
        openBtn.disabled = false;
        deleteBtn.hidden = !isDone;
        deleteBtn.disabled = false;

        form.setAttribute("aria-busy", String(isStarting || isSaving));
        if (!isDone) clearVideo();
      }
      function unavailable(run) {
        if (run !== seq) return;
        say("试录状态读取失败", true);
        if (phase === "starting" || phase === "saving" || phase === "recording") {
          setTimeout(function () { if (run === seq) poll(run); }, 1000);
        }
      }
      function poll(run, keepNotice) {
        fetch(form.dataset.status, {cache: "no-store"}).then(function (r) {
          if (!r.ok) throw new Error();
          return r.json();
        }).then(function (s) {
          if (run !== seq) return;
          var active = ["starting", "recording", "saving"].includes(s.state);
          controls(s.state);
          if (!keepNotice) {
            if (s.state === "starting") say("正在准备试录…");
            else if (s.state === "recording") say("正在录制，已录 " + Math.floor(s.elapsed) + " 秒");
            else if (s.state === "saving") say("正在处理试录视频…");
            else if (s.state === "error") say("试录失败：" + s.error, true);
            else if (s.state === "discarded") say("试录已丢弃");
            else if (s.state === "done") say("试录完成 · " + s.summary);
          }
          if (s.state === "done" && !videoLoaded) {
            video.src = form.dataset.video + "?t=" + Date.now();
            video.hidden = false;
            videoLoaded = true;
          }
          if (active) setTimeout(function () { if (run === seq) poll(run); }, 250);
        }).catch(function () { unavailable(run); });
      }
      function submit(url, data) {
        var run = ++seq;
        fetch(url, {method: "POST", body: data, headers: {"X-Evo-Fetch": "1"}})
          .then(function (r) { return r.json(); })
          .then(function (r) {
            if (run !== seq) return;
            if (!r.ok) {
              say(r.error, true);
              poll(run, true);
              return;
            }
            poll(run);
          }).catch(function () { unavailable(run); });
      }
      button.addEventListener("click", function () {
        clearVideo();
        controls("starting");
        say("正在准备试录…");
        submit(form.action, new FormData(form));
      });
      function stop(keep, busyText, statusText) {
        var data = new FormData(form);
        data.set("keep", keep);
        controls("saving", busyText);
        say(statusText);
        submit(form.dataset.stop, data);
      }
      save.addEventListener("click", function () { stop("1", "正在处理…", "正在结束试录…"); });
      discard.addEventListener("click", function () { stop("0", "正在取消…", "正在取消试录…"); });
      openBtn.addEventListener("click", function () {
        openBtn.disabled = true;
        fetch(form.dataset.openFolder, {method: "POST", body: new FormData(form), headers: {"X-Evo-Fetch": "1"}})
          .then(function (r) { return r.json(); })
          .then(function (r) {
            if (phase === "done") openBtn.disabled = false;
            if (!r.ok) say(r.error || "无法打开试录所在目录", true);
          })
          .catch(function () {
            if (phase === "done") openBtn.disabled = false;
            say("无法打开试录所在目录", true);
          });
      });
      deleteBtn.addEventListener("click", function () {
        var run = ++seq;
        button.disabled = openBtn.disabled = deleteBtn.disabled = true;
        video.pause();
        video.removeAttribute("src");
        video.load();
        video.hidden = true;
        videoLoaded = false;
        fetch(form.dataset.delete, {method: "POST", body: new FormData(form), headers: {"X-Evo-Fetch": "1"}})
          .then(function (r) { return r.json(); })
          .then(function (r) {
            if (run !== seq) return;
            if (!r.ok) {
              say(r.error || "删除试录失败", true);
              poll(run, true);
              return;
            }
            controls("idle");
            say("已删除试录");
          })
          .catch(function () {
            if (run !== seq) return;
            say("删除试录失败", true);
            poll(run, true);
          });
      });
      video.addEventListener("error", function () {
        if (!video.hidden) say("试录已完成，视频无法回放", true);
      });
      poll(seq);
    })();
  
