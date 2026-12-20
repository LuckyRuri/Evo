  (function () {
    var dlg = document.getElementById("msg-clear");
    document.getElementById("msg-clear-open").addEventListener("click", function () {
      dlg.showModal();
      document.getElementById("h-msg-clear").focus();
    });
    dlg.querySelector("[data-close]").addEventListener("click", function () { dlg.close(); });
  })();
