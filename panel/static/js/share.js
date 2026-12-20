  (function () {
    var dialog = document.getElementById("share-dialog");
    var img = dialog.querySelector("[data-share-img]"), nameBox = dialog.querySelector("[data-share-name]");
    var status = dialog.querySelector("[data-share-status]"), review = dialog.querySelector("[data-share-review]");
    var actions = dialog.querySelectorAll("[data-share-copy], [data-share-save]");

    function option() { return dialog.querySelector("input[name=share-kind]:checked").dataset; }
    function cardUrl() {
      var url = option().url;
      return url + (url.indexOf("?") < 0 ? "?" : "&") + "name=" + (nameBox && !nameBox.checked ? "0" : "1");
    }
    function say(text, error) {
      status.textContent = text;
      status.classList.toggle("share-error", !!error);
    }
    function preview() {
      var o = option();
      img.width = o.w;  // 先占好位置：换一种卡片时，图片出来之前对话框不跳
      img.height = o.h;
      img.src = cardUrl();
      review.hidden = o.review === "0";
      dialog.querySelector("[data-share-review-count]").textContent = o.review;
      say("");
    }
    // 把卡片画成 2 倍大小的 PNG。SVG 要用 data: 网址载入：用 blob: 网址载入的话，浏览器不让把画好的图导出
    function render() {
      var o = option();
      return fetch(cardUrl(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
        .then(function (svg) {
          return new Promise(function (resolve, reject) {
            var pic = new Image();
            pic.onload = function () { resolve(pic); };
            pic.onerror = function () { reject(new Error("卡片画不出来")); };
            pic.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
          });
        })
        .then(function (pic) {
          var canvas = document.createElement("canvas");
          canvas.width = o.w * 2;
          canvas.height = o.h * 2;
          canvas.getContext("2d").drawImage(pic, 0, 0, canvas.width, canvas.height);
          return canvas;
        });
    }
    function busy(on) { actions.forEach(function (btn) { btn.disabled = on; }); }

    document.querySelectorAll("[data-share-open]").forEach(function (btn) {
      btn.addEventListener("click", function () { preview(); dialog.showModal(); });
    });
    dialog.querySelector("[data-share-close]").addEventListener("click", function () { dialog.close(); });
    dialog.querySelectorAll("input[name=share-kind]").forEach(function (radio) { radio.addEventListener("change", preview); });
    if (nameBox) nameBox.addEventListener("change", preview);

    // 复制图片：图片还在生成时就把"要写进剪贴板的东西"交出去（ClipboardItem 接受一个还没完成的 Promise），
    // 免得生成得慢、超过了"刚点过按钮"的时限，浏览器不让写剪贴板
    dialog.querySelector("[data-share-copy]").addEventListener("click", function () {
      busy(true);
      say("正在生成图片…");
      var png = render().then(function (canvas) {
        return new Promise(function (resolve) { canvas.toBlob(resolve, "image/png"); });
      });
      Promise.resolve()
        .then(function () { return navigator.clipboard.write([new ClipboardItem({ "image/png": png })]); })
        .then(function () { say("已复制。在微信、QQ 的聊天框里按 Ctrl+V 就能发出去。"); })
        .catch(function () { say("没能复制到剪贴板，可以点“保存图片…”存下来再发。", true); })
        .finally(function () { busy(false); });
    });

    // 保存图片：在 Evo 窗口里弹出 Windows 的"另存为"（app_window.py 的 save_image）；用浏览器打开的面板直接下载
    dialog.querySelector("[data-share-save]").addEventListener("click", function () {
      busy(true);
      say("正在生成图片…");
      var api = window.pywebview && window.pywebview.api, file = option().file;
      render()
        .then(function (canvas) {
          var data = canvas.toDataURL("image/png");
          if (api && api.save_image) {
            return api.save_image(file, data).then(function (path) { say(path ? "已保存到 " + path : ""); });
          }
          var link = document.createElement("a");
          link.href = data;
          link.download = file;
          document.body.appendChild(link);
          link.click();
          link.remove();
          say("已下载 " + file);
        })
        .catch(function () { say("没能保存，请再试一次。", true); })
        .finally(function () { busy(false); });
    });
  })();
