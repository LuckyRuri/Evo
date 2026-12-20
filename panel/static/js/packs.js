// 开箱页脚本（从 packs.html 外置）
(() => {
  const scriptEl = document.currentScript;
  const bulkLimit = Number(scriptEl?.dataset.bulkLimit) || 50;
  const unknownType = scriptEl?.dataset.unknownType || "";
  const manual = document.getElementById("pack-manual-dialog");
  const manualNext = manual.querySelector('input[name="next"]');
  const shot = document.getElementById("pack-shot-dialog");
  const shotImage = shot.querySelector("img");
  const reviewBanner = document.querySelector("[data-pack-review]");
  const review = document.getElementById("pack-review-dialog");
  const reviewBody = review.querySelector(".packs-review-body");
  const reviewClose = review.querySelector("[data-pack-review-close]");
  const reviewList = review.querySelector(".packs-review-nav a");
  const reviewForm = document.getElementById("pack-review-form");
  const token = reviewForm.elements.token.value;
  const reviewProgress = document.getElementById("pack-review-progress");
  const reviewTime = document.getElementById("pack-review-time");
  const reviewPlayerRow = document.getElementById("pack-review-player-row");
  const reviewPlayer = document.getElementById("pack-review-player");
  const reviewReason = document.getElementById("pack-review-reason");
  const reviewQuantity = document.getElementById("pack-review-quantity");
  const reviewType = document.getElementById("pack-review-type");
  const reviewCustom = document.getElementById("pack-review-custom");
  const reviewHeirloom = document.getElementById("pack-review-heirloom");
  const reviewError = document.getElementById("pack-review-error");
  const reviewBulk = document.getElementById("pack-review-bulk");
  const reviewBulkLabel = document.getElementById("pack-review-bulk-label");
  const reviewBulkType = document.getElementById("pack-review-bulk-type");
  const reviewBulkCustom = document.getElementById("pack-review-bulk-custom");
  const reviewBulkConfirm = document.getElementById("pack-review-bulk-confirm");
  const reviewDelete = document.getElementById("pack-review-delete");
  const reviewSubmit = review.querySelector('button[type="submit"][form="pack-review-form"]');
  const reviewPrev = document.getElementById("pack-review-prev");
  const reviewNext = document.getElementById("pack-review-next");
  const table = document.querySelector(".packs-table");
  const inApp = document.documentElement.classList.contains("in-app");
  const scroller = inApp ? document.body : document.scrollingElement;
  let latestToggle = 0;
  let reviewItems = [];
  let reviewIndex = 0;
  let reviewDirty = false;
  let reviewBusy = false;
  let reviewLoading = false;
  let reviewRequestSeq = 0;
  let reviewTotal = 0;
  let reviewHasMore = false;
  let reviewDone = "";  // 批量确认了几条，写在进度前面，点下一步就清掉

  function bulkItems() {
    return reviewItems.filter(item => item.quantity >= 1).slice(0, bulkLimit);
  }

  function updateReviewControls() {
    const disabled = reviewBusy || reviewLoading || !reviewItems.length;
    reviewClose.disabled = reviewBusy;
    reviewList.setAttribute("aria-disabled", String(reviewBusy));
    reviewBody.inert = reviewBulk.inert = reviewBusy;
    reviewSubmit.disabled = reviewDelete.disabled = reviewBulkConfirm.disabled = disabled;
    reviewPrev.disabled = disabled || reviewIndex === 0;
    reviewNext.disabled = disabled || (!reviewHasMore && reviewIndex === reviewItems.length - 1);
    const count = bulkItems().length;
    const more = reviewHasMore || reviewItems.filter(item => item.quantity >= 1).length > count;
    reviewBulk.hidden = count < 2;
    reviewBulkLabel.textContent = (more ? "前 " : "") + count + " 条有数量的都记成";
    const progress = reviewItems.length ? "第 " + (reviewIndex + 1) + " 条 / 共 " + reviewTotal + " 条" : "暂无待核对记录";
    reviewProgress.textContent = reviewBusy ? "正在提交…" : reviewLoading ? "正在加载…" : reviewDone + progress;
  }

  function resetBulk() {
    reviewBulkType.selectedIndex = 0;
    reviewBulkCustom.value = "";
    reviewBulkCustom.hidden = true;
  }

  function recordUrl(template, batchId) {
    return template.replace("/0/", "/" + batchId + "/");
  }

  function showReviewError(message) {
    reviewError.textContent = message || "操作失败，请重试。";
    reviewError.hidden = false;
  }

  function clearReviewError() {
    reviewError.textContent = "";
    reviewError.hidden = true;
  }

  function renderReceipt(kind, url, other) {
    const slot = review.querySelector('[data-review-receipt="' + kind + '"]');
    slot.hidden = !url && Boolean(other);  // 连开的单包只有奖励截图：整块让给它，看得清是什么箱子
    const link = slot.querySelector("a");
    const image = link.querySelector("img");
    const empty = slot.querySelector(".evidence-empty");
    link.hidden = !url;
    empty.hidden = Boolean(url);
    if (url) {
      link.href = url;
      image.src = url;
    } else {
      link.removeAttribute("href");
      image.removeAttribute("src");
    }
  }

  function renderReview(message = "") {
    reviewBody.hidden = !reviewItems.length;
    if (message) showReviewError(message);
    else clearReviewError();
    if (!reviewItems.length) {
      updateReviewControls();
      if (!message) review.close();
      return;
    }
    reviewIndex = Math.max(0, Math.min(reviewIndex, reviewItems.length - 1));
    const item = reviewItems[reviewIndex];
    reviewTime.textContent = item.recorded_at || "—";
    reviewPlayer.textContent = item.player_name || "";
    reviewPlayerRow.hidden = !item.player_name;
    reviewReason.textContent = item.reason || "";
    reviewReason.hidden = !item.reason;
    reviewQuantity.value = item.quantity == null ? "" : String(item.quantity);
    reviewType.value = item.pack_type;
    const custom = reviewType.selectedIndex < 0;
    if (custom) reviewType.value = "";
    reviewCustom.value = custom ? item.pack_type : "";
    reviewCustom.closest("label").hidden = reviewCustom.disabled = !custom;
    reviewCustom.required = custom;
    reviewHeirloom.checked = Boolean(item.heirloom);
    reviewForm.elements.expected_heirloom.value = item.heirloom ? "1" : "0";
    reviewForm.action = recordUrl(review.dataset.editUrl, item.batch_id);
    renderReceipt("qty", item.qty_shot_url, item.reward_shot_url);
    renderReceipt("reward", item.reward_shot_url, item.qty_shot_url);
    updateReviewControls();
    reviewBody.scrollTop = 0;
    if (item.quantity == null) reviewQuantity.focus({ preventScroll: true });
    else if (item.pack_type === unknownType) reviewType.focus({ preventScroll: true });
    if (reviewHasMore && reviewIndex === reviewItems.length - 1) loadReview({ append: true });
  }

  async function reviewPage(offset) {
    const response = await fetch(reviewBanner.dataset.pendingUrl + "?offset=" + offset, {
      credentials: "same-origin", headers: { "X-Evo-Token": token },
    });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data.items) || data.offset !== offset) throw new Error();
    return data;
  }

  async function loadReview({ append = false, message = "", currentId } = {}) {
    if (reviewLoading) return;
    reviewLoading = true;
    const seq = ++reviewRequestSeq;
    if (message) showReviewError(message);
    updateReviewControls();
    try {
      let data = await reviewPage(append ? reviewItems.length : 0);
      if (seq !== reviewRequestSeq) return;
      const items = data.items;
      // 冲突可能发生在第二页以后，重新取到原位置，优先让玩家核对同一条。
      while (currentId && data.has_more && data.items.length && items.length <= reviewIndex) {
        data = await reviewPage(items.length);
        if (seq !== reviewRequestSeq) return;
        items.push(...data.items);
      }
      reviewLoading = false;
      reviewTotal = data.pending_count;
      reviewHasMore = data.has_more;
      if (append) {
        // 预加载只追加，不覆盖正在填写的单卡。
        const loaded = new Set(reviewItems.map(item => item.batch_id));
        reviewItems.push(...items.filter(item => !loaded.has(item.batch_id)));
        updateReviewControls();
        return;
      }
      if (!review.open) {
        if (!items.length) return window.location.reload();
        review.showModal();
      }
      reviewItems = items;
      const found = reviewItems.findIndex(item => item.batch_id === currentId);
      if (found >= 0) reviewIndex = found;
      else if (!currentId) reviewIndex = 0;  // 这条已经不在了就停在原来的位置
      renderReview(message);
    } catch {
      if (seq !== reviewRequestSeq) return;
      reviewLoading = false;
      if (!review.open) {
        window.location.href = reviewBanner.href;
        return;
      }
      if (!append) {
        reviewItems = [];
        renderReview(message + "待核对记录加载失败，请关闭后重试。");
      } else {
        updateReviewControls();
        showReviewError("下一页加载失败，请点击下一条重试。");
      }
    }
  }

  // 新填的活动名加进箱型选项，下一条不用再打一遍
  function rememberType(name) {
    for (const select of [reviewType, reviewBulkType]) {
      if (!name || Array.from(select.options).some(option => option.value === name)) continue;
      select.add(new Option(name, name), select.options.length - 1);
    }
  }

  function removeReviewed(ids, warning) {
    const removed = new Set(ids);
    reviewItems = reviewItems.filter(item => !removed.has(item.batch_id));
    reviewTotal -= removed.size;
    if (!reviewItems.length && (reviewHasMore || reviewTotal > 0)) {
      // 已确认的记录不再占用待核对列表的偏移量。
      loadReview({ message: warning });
      return;
    }
    renderReview(warning);
  }

  async function submitReview(url, form) {
    if (reviewBusy || reviewLoading) return;
    const currentId = reviewItems[reviewIndex].batch_id;
    clearReviewError();
    reviewDone = "";
    reviewBusy = true;
    updateReviewControls();
    let response, data;
    try {
      response = await fetch(url, {
        method: "POST", credentials: "same-origin", headers: { "X-Evo-Fetch": "1" }, body: form,
      });
      data = await response.json();
    } catch {
      showReviewError("提交失败，请重新加载待核对列表后再试。");
      return;
    } finally {
      reviewBusy = false;
      updateReviewControls();
    }
    const stale = response.status === 409 || response.status === 404;
    const refresh = stale || data.skipped > 0;
    if (!refresh && (!response.ok || !data.ok)) {
      showReviewError(data.error || data.text);
      return;
    }
    reviewDirty = true;
    if (!review.open) return window.location.reload();
    if (!stale) rememberType((form.get("custom_type") || "").trim());
    if (data.confirmed) resetBulk();
    if (refresh) {
      const message = stale ? data.error :
        "已确认 " + data.confirmed + " 条，另有 " + data.skipped + " 条已变更或无数量。";
      loadReview({ message, currentId });
    } else {
      if (data.confirmed) reviewDone = "已确认 " + data.confirmed + " 条 · ";
      removeReviewed(data.confirmed_ids || [currentId], data.warning);
    }
  }

  function openShot(link, title) {
    document.getElementById("pack-shot-title").textContent = title;
    shotImage.src = link.href;
    shot.showModal();
  }

  function revealDetail(detail, row) {
    const top = inApp ? scroller.getBoundingClientRect().top + scroller.clientTop : 0;
    const bottom = top + scroller.clientHeight;
    const rect = detail.getBoundingClientRect();
    if (rect.bottom <= bottom) return false;
    if (rect.height < scroller.clientHeight) {
      detail.scrollIntoView({ block: "nearest" });
    } else if (rect.top >= bottom) {
      // 一屏放不下时，只露出详情的开头，避免 nearest 把整块详情顶到顶部。
      scroller.scrollTop += rect.top - bottom + row.offsetHeight;
    }
    return true;
  }

  document.querySelector("[data-pack-manual]").addEventListener("click", () => manual.showModal());

  reviewBanner?.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (reviewBusy || reviewLoading || review.open) return;
    reviewDirty = false;
    reviewDone = "";
    resetBulk();
    loadReview();
  });

  const pityToggle = document.getElementById("pity-toggle");
  if (pityToggle) {
    const pityForm = document.getElementById("pity-form");
    const hiddenKey = "evo-pity-hidden-" + pityForm.dataset.account;
    const showPity = on => {
      pityForm.hidden = !on;
      pityToggle.setAttribute("aria-expanded", String(on));
    };
    // 没填过、但自己点齿轮收起来过的，以后打开也不再自动展开
    try { if (localStorage.getItem(hiddenKey)) showPity(false); } catch (e) {}
    pityToggle.addEventListener("click", () => {
      showPity(pityForm.hidden);
      if (!pityForm.hidden) return pityForm.elements.pity_base.focus();
      try { localStorage.setItem(hiddenKey, "1"); } catch (e) {}
    });
  }

  table.addEventListener("click", async event => {
    const link = event.target.closest("a");
    if (!link) return;
    if (link.matches("[data-pack-shot]")) {
      event.preventDefault();
      openShot(link, link.textContent.trim());
      return;
    }
    if (!link.matches(".detail-toggle") || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    const request = ++latestToggle;
    const rowId = link.closest(".pack-row").id;
    const opening = link.getAttribute("aria-expanded") === "false";
    try {
      const response = await fetch(link.href, { credentials: "same-origin" });
      if (!response.ok) throw new Error("开箱记录加载失败");
      const html = await response.text();
      if (request !== latestToggle) return;
      const page = new DOMParser().parseFromString(html, "text/html");
      const tbody = page.querySelector(".packs-table tbody");
      const next = page.querySelector('#pack-manual-dialog input[name="next"]');
      if (!tbody || !next) throw new Error("开箱记录页面不完整");

      const scrollTop = scroller.scrollTop;
      const hadFocus = document.activeElement === link;
      table.tBodies[0].replaceWith(tbody);
      manualNext.value = next.value;
      history.replaceState(null, "", link.href);
      const row = document.getElementById(rowId);
      if (hadFocus) row?.querySelector(".detail-toggle")?.focus({ preventScroll: true });
      scroller.scrollTop = scrollTop;

      const detail = opening && tbody.querySelector(".detail-row");
      if (!detail || revealDetail(detail, row)) return;

      const images = Array.from(detail.querySelectorAll("img")).filter(img => !img.complete);
      if (!images.length) return;
      const restoredTop = scroller.scrollTop;
      await Promise.all(images.map(img => img.decode().catch(() => {})));
      if (request === latestToggle && scroller.scrollTop === restoredTop) revealDetail(detail, row);
    } catch {
      if (request === latestToggle) window.location.href = link.href;
    }
  });

  review.addEventListener("click", event => {
    if (reviewBusy) {
      event.preventDefault();
      return;
    }
    const shotLink = event.target.closest("[data-pack-review-shot]");
    if (shotLink) {
      event.preventDefault();
      openShot(shotLink, shotLink.dataset.shotLabel);
      return;
    }
    if (event.target === review) {
      const rect = review.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) review.close();
    }
  });
  reviewClose.addEventListener("click", () => review.close());
  review.addEventListener("cancel", event => {
    if (reviewBusy) event.preventDefault();
  });
  review.addEventListener("close", () => {
    ++reviewRequestSeq;
    reviewLoading = false;
    if (reviewDirty) window.location.reload();
  });
  reviewPrev.addEventListener("click", () => {
    if (reviewIndex > 0) {
      reviewIndex -= 1;
      reviewDone = "";
      renderReview();
    }
  });
  reviewNext.addEventListener("click", () => {
    if (reviewIndex < reviewItems.length - 1) {
      reviewIndex += 1;
      reviewDone = "";
      renderReview();
    } else if (reviewHasMore) {
      loadReview({ append: true });
    }
  });
  reviewForm.addEventListener("submit", event => {
    event.preventDefault();
    if (reviewBusy || reviewLoading || !reviewItems.length) return;
    clearReviewError();
    if (reviewType.value === unknownType) {
      showReviewError("请选择箱型，或填写活动箱名称。");
      reviewType.focus();
      return;
    }
    if (reviewType.value === "" && !reviewCustom.value.trim()) {
      showReviewError("请填写活动箱名称。");
      reviewCustom.focus();
      return;
    }
    submitReview(reviewForm.action, new FormData(reviewForm));
  });
  reviewDelete.addEventListener("click", () => {
    if (reviewBusy || reviewLoading) return;
    if (!confirm("确定删除这次开箱记录吗？删除后无法恢复。")) return;
    const item = reviewItems[reviewIndex];
    const form = new FormData();
    form.append("token", token);
    submitReview(recordUrl(review.dataset.deleteUrl, item.batch_id), form);
  });
  reviewBulkType.addEventListener("change", () => {
    const custom = reviewBulkType.value === "";
    reviewBulkCustom.hidden = !custom;
    if (!custom) reviewBulkCustom.value = "";
    if (custom) reviewBulkCustom.focus();
  });
  reviewBulkConfirm.addEventListener("click", () => {
    if (reviewBusy || reviewLoading) return;
    clearReviewError();
    if (reviewBulkType.selectedIndex === 0) {
      showReviewError("请先选择箱型。");
      reviewBulkType.focus();
      return;
    }
    if (reviewBulkType.value === "" && !reviewBulkCustom.value.trim()) {
      showReviewError("请填写活动箱名称。");
      reviewBulkCustom.focus();
      return;
    }
    const item = reviewItems[reviewIndex];
    const changed = reviewQuantity.value !== String(item.quantity ?? "") ||
      (reviewType.value || reviewCustom.value) !== item.pack_type || reviewHeirloom.checked !== item.heirloom;
    const rows = bulkItems();
    const kind = reviewBulkType.value || reviewBulkCustom.value.trim();
    const heirlooms = rows.filter(row => row.heirloom).length;
    const names = new Set(rows.map(row => row.player_name).filter(Boolean));
    // 批量没有撤销：先写清几条、哪段时间、有没有碎片、是不是几个账号的
    let question = "把这 " + rows.length + " 条都记成「" + kind + "」吗？\n" +
      rows[rows.length - 1].recorded_at + " 到 " + rows[0].recorded_at;
    if (names.size > 1) question += "\n有 " + names.size + " 个账号的：" + Array.from(names).join("、");
    if (heirlooms) question += "\n其中 " + heirlooms + " 条开出传家宝碎片";
    if (changed) question += "\n当前这条填了还没保存，不会一起存";
    if (!confirm(question)) return;
    const form = new FormData();
    form.append("token", token);
    form.append("pack_type", reviewBulkType.value);
    form.append("custom_type", reviewBulkCustom.value.trim());
    for (const row of rows) form.append("batch_id", row.batch_id);
    submitReview(review.dataset.bulkUrl, form);
  });
  shot.addEventListener("close", () => shotImage.removeAttribute("src"));
  for (const dialog of [manual, shot]) {
    dialog.querySelector("[data-pack-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }
  document.addEventListener("change", event => {
    const select = event.target;
    if (!select.matches('[data-pack-fields] select[name="pack_type"]')) return;
    const group = select.closest("[data-pack-fields]");
    const input = group.querySelector("[name=custom_type]");
    const custom = select.value === "";
    input.closest("label").hidden = !custom;
    input.disabled = !custom;
    input.required = custom;
    if (custom) input.focus();
  });
})();
