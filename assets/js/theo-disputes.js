/**
 * The O — report a problem — assets/js/theo-disputes.js
 * Any element with [data-report-app="<applicationId>"] opens a small form that files a dispute
 * (MadaDB.disputes.open → open_dispute() in the database, which checks the caller is a party to the application).
 */
(function () {
  "use strict";
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-report-app]");
    if (!btn || !window.MadaDB || !window.MadaUI) return;
    e.preventDefault();
    var appId = btn.getAttribute("data-report-app");
    var dialog = MadaUI.openDialog({
      title: "الإبلاغ عن مشكلة",
      render: function (body) {
        body.innerHTML = '<form class="form" novalidate>' +
          '<div class="field"><label for="dispSubject">عنوان المشكلة</label><input id="dispSubject" maxlength="120" autocomplete="off"></div>' +
          '<div class="field"><label for="dispDetails">التفاصيل</label><textarea id="dispDetails" rows="4" maxlength="1500"></textarea></div>' +
          '<button class="btn violet full" type="submit">إرسال البلاغ</button></form>';
        body.querySelector("form").addEventListener("submit", function (ev) {
          ev.preventDefault();
          var subject = body.querySelector("#dispSubject").value.trim(), details = body.querySelector("#dispDetails").value.trim();
          if (!subject) { MadaUI.toast("اكتب عنوانًا للمشكلة", "warning"); body.querySelector("#dispSubject").focus(); return; }
          var submit = body.querySelector("button[type=submit]"); submit.disabled = true;
          MadaDB.disputes.open(subject, details, appId).then(function () {
            MadaUI.toast("تم إرسال البلاغ إلى فريق المنصة", "success"); dialog.close();
          }).catch(function (err) { submit.disabled = false; MadaUI.toast(MadaAuthApi.errorMessage(err), "error"); });
        });
      }
    });
  });
})();
