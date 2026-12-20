  // 自选日期：点别的地方、按 Esc 收起；"从"改到"到"后面时，"到"跟着挪过去（反过来也一样），免得选出一段倒着的日期
  (function () {
    var box = document.currentScript.previousElementSibling;
    var from = box.querySelector('input[name="from"]'), to = box.querySelector('input[name="to"]');
    document.addEventListener('click', function (e) { if (box.open && !box.contains(e.target)) box.open = false; });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box.open) { box.open = false; box.querySelector('summary').focus(); }
    });
    box.addEventListener('toggle', function () { if (box.open) from.focus(); });
    from.addEventListener('change', function () { if (from.value && to.value && from.value > to.value) to.value = from.value; });
    to.addEventListener('change', function () { if (from.value && to.value && to.value < from.value) from.value = to.value; });
  })();
