// 设置页交互脚本（从 settings.html 外置）：自定义分辨率、快捷键状态同步、开关动效与忙态、鸣谢聚光灯
(function () {
  var form = document.getElementById("resolution-form");
  var select = document.getElementById("resolution-select");
  var customBox = document.getElementById("resolution-custom");
  var widthInput = document.getElementById("resolution-width");
  var heightInput = document.getElementById("resolution-height");
  var status = document.getElementById("resolution-status");
  if (!form || !select || !customBox || !widthInput || !heightInput) return;
  form.noValidate = true;
  function setCustom(on) {
    customBox.hidden = !on;
    widthInput.disabled = !on;
    heightInput.disabled = !on;
  }
  function hasBoth() {
    return widthInput.value.trim() !== "" && heightInput.value.trim() !== "";
  }
  setCustom(select.value === "custom");
  select.addEventListener("change", function (e) {
    var isCustom = select.value === "custom";
    setCustom(isCustom);
    if (isCustom) {
      e.stopPropagation();
      if (status) {
        status.textContent = "";
        status.classList.remove("update-error", "rec-saved");
      }
      widthInput.focus();
    }
  });
  [widthInput, heightInput].forEach(function (input) {
    input.addEventListener("change", function (e) { e.stopPropagation(); });
    input.addEventListener("input", function (e) { e.stopPropagation(); });
  });
  customBox.addEventListener("focusout", function (e) {
    if (select.value !== "custom" || !hasBoth()) return;
    if (!document.hasFocus()) return;
    var next = e.relatedTarget;
    if (next && (customBox.contains(next) || next === select)) return;
    if (form.requestSubmit) form.requestSubmit();
    else form.dispatchEvent(new Event("submit", { cancelable: true }));
  });
})();

(function () {
  var form = document.getElementById("open-hotkey-form");
  var input = document.getElementById("open-hotkey");
  var clearBtn = document.getElementById("open-hotkey-clear");
  if (!form || !input) return;
  form.addEventListener("evo-autosaved", function (e) {
    if (!e.detail || typeof e.detail.combo !== "string") return;
    input.value = e.detail.combo;
    if (clearBtn) clearBtn.disabled = !e.detail.combo;
  });
})();

// 开关（开机自动启动、提示音、保留全部截图、自动检查）：点下去先把圆点滑过去，再提交保存（页面会重新打开）；
// 带 data-switch-busy 的开关（如「录下每一局」）不抢先翻蓝，提交期间圆点直接变转圈、字换成 data-switch-busy（检测中等），并防连点
document.querySelectorAll(".switch").forEach(function (sw) {
  if (sw.hasAttribute("data-switch-busy")) return;
  sw.addEventListener("click", function () {
    var on = sw.getAttribute("aria-checked") !== "true";
    sw.setAttribute("aria-checked", on ? "true" : "false");
    sw.querySelector(".switch-state").textContent = on ? "已开启" : "已关闭";
  });
});
document.querySelectorAll("form[data-switch-busy]").forEach(function (form) {
  form.addEventListener("submit", function (e) {
    var btn = form.querySelector(".switch[type=submit]");
    if (e.defaultPrevented || !btn) return;
    if (btn.getAttribute("aria-busy") === "true") { e.preventDefault(); return; }
    btn.dataset.wasDisabled = btn.disabled ? "1" : "";
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    var spin = btn.querySelector(".switch-spinner");
    if (spin) spin.hidden = false;
    var state = btn.querySelector(".switch-state");
    if (state && form.dataset.switchBusy) { btn.dataset.stateText = state.textContent; state.textContent = form.dataset.switchBusy; }
    var live = form.querySelector("[data-switch-live]");
    if (live) live.textContent = form.dataset.switchBusy || "";
  });
});
window.addEventListener("pageshow", function (e) {
  if (!e.persisted) return;
  document.querySelectorAll('form[data-switch-busy] .switch[aria-busy="true"]').forEach(function (btn) {
    btn.removeAttribute("aria-busy");
    btn.disabled = btn.dataset.wasDisabled === "1";
    var spin = btn.querySelector(".switch-spinner");
    if (spin) spin.hidden = true;
    var state = btn.querySelector(".switch-state");
    if (state && btn.dataset.stateText) state.textContent = btn.dataset.stateText;
    var live = btn.form && btn.form.querySelector("[data-switch-live]");
    if (live) live.textContent = "";
  });
});

// 鸣谢卡片：鼠标在哪一行，哪一行亮一圈光（只改两个 CSS 变量，样子在 style.css 的 .credit-spot）
(function () {
  var card = document.querySelector(".credits-card");
  if (!card) return;
  card.addEventListener("pointermove", function (e) {
    var row = e.target.closest(".credit-spot");
    if (!row) return;
    var box = row.getBoundingClientRect();
    row.style.setProperty("--mx", (e.clientX - box.left) + "px");
    row.style.setProperty("--my", (e.clientY - box.top) + "px");
  });
})();
