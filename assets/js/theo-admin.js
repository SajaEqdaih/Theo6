/**
 * The O — admin dashboards — assets/js/theo-admin.js
 * Renders live data into the existing admin pages (same markup/classes as the static mock-ups).
 * Everything here is UX: the database only lets accounts with role 'admin' read/write this data (RLS + SECURITY DEFINER RPCs).
 */
(function () {
  "use strict";
  var PAGE = (location.pathname.split("/").pop() || "").toLowerCase();
  if (PAGE.indexOf("admin-") !== 0 || PAGE === "admin-login.html") return;
  var U = function () { return MadaDB.util; };
  var esc = function (s) { return MadaDB.util.escapeHtml(s); };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var ROLE_AR = { influencer: "مؤثر", business: "صاحب نشاط", admin: "إدارة" };
  function when(iso) { try { return new Date(iso).toLocaleString("ar-OM-u-nu-latn", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch (e) { return iso || ""; } }
  function fail(err) { MadaUI.toast(MadaAuthApi.errorMessage(err), "error"); }
  function empty(msg) { return '<p class="muted">' + esc(msg) + "</p>"; }
  function names() { return MadaDB.admin.users().then(function (list) { var m = {}; list.forEach(function (u) { m[u.uid] = u; }); return { list: list, by: m }; }); }

  var pages = {
    "admin-overview.html": function () {
      Promise.all([MadaDB.getPlatformStats(), MadaDB.admin.verifications(), MadaDB.admin.disputes()]).then(function (r) {
        var s = r[0].raw || {}, pendingV = r[1].filter(function (v) { return v.status === "pending_review"; }).length, openD = r[2].filter(function (d) { return d.status !== "resolved"; }).length;
        var stats = document.querySelectorAll(".stats .stat strong");
        if (stats[0]) stats[0].textContent = s.creators; if (stats[1]) stats[1].textContent = s.businesses; if (stats[2]) stats[2].textContent = s.offers;
        if (stats[3]) { stats[3].textContent = s.completed; var p = stats[3].parentNode.querySelector("p"); if (p) p.textContent = "تعاونات مكتملة"; }
        var panel = document.querySelectorAll(".grid.cols2 .panel")[0];
        if (panel) panel.innerHTML = "<h2>أولوية اليوم</h2><p>" + pendingV + " طلبات توثيق للمراجعة</p><p>" + openD + " شكاوى مفتوحة</p><p>" + s.applications + " طلبات تعاون إجمالًا</p>";
      }).catch(fail);
      Promise.all([MadaDB.admin.subscriptions(), names()]).then(function (r) {
        var pend = r[0].filter(function (x) { return x.status === "pending"; });
        if (!pend.length) return;
        var panel = document.querySelectorAll(".grid.cols2 .panel")[0];
        panel.insertAdjacentHTML("beforeend", pend.map(function (x) { var u = r[1].by[x.user_id] || {}; return '<p><span data-i18n-skip>' + esc(u.name || "") + " — " + esc(x.plan_id) + '</span> <button class="btn green" data-activate="' + esc(x.id) + '">تفعيل الباقة</button></p>'; }).join(""));
        panel.addEventListener("click", function (e) {
          var b = e.target.closest("[data-activate]"); if (!b) return;
          MadaDB.admin.activateSubscription(b.getAttribute("data-activate")).then(function () { MadaUI.toast("تم تفعيل الباقة", "success"); b.parentNode.remove(); }).catch(fail);
        });
      }).catch(function () {});
      MadaDB.admin.activity().then(function (rows) {
        var panel = document.querySelectorAll(".grid.cols2 .panel")[1];
        if (!panel) return;
        panel.innerHTML = "<h2>النشاط المباشر</h2>" + (rows.slice(0, 4).map(function (a) { return "<p>" + esc(actionLabel(a.action)) + " · " + esc(when(a.created_at)) + "</p>"; }).join("") || empty("لا يوجد نشاط بعد"));
      }).catch(function () {});
    },

    "admin-users.html": function () {
      var tbody = $(".table tbody"), me = MadaSession.get().uid;
      function draw() {
        MadaDB.admin.users().then(function (list) {
          tbody.innerHTML = list.map(function (u) {
            var st = u.isSuspended ? '<span class="badge red">معلّق</span>' : u.verificationStatus === "verified" ? '<span class="badge green">موثّق</span>' : '<span class="badge green">نشط</span>';
            var act = u.uid === me ? "—" : u.isSuspended
              ? '<button class="btn green" data-unsuspend="' + esc(u.uid) + '">إلغاء التعليق</button>'
              : '<button class="btn red" data-suspend="' + esc(u.uid) + '">تعليق</button>';
            return "<tr><td data-i18n-skip>" + esc(u.name || u.contact) + "</td><td>" + (ROLE_AR[u.role] || u.role) + "</td><td data-i18n-skip>" + esc(u.city || u.governorate) + "</td><td>" + st + "</td><td>" + (u.isSuspended ? "مرتفع" : "—") + "</td><td>" + act + "</td></tr>";
          }).join("") || '<tr><td colspan="6">' + esc("لا يوجد مستخدمون") + "</td></tr>";
        }).catch(fail);
      }
      tbody.addEventListener("click", function (e) {
        var s = e.target.closest("[data-suspend]"), r = e.target.closest("[data-unsuspend]");
        if (!s && !r) return;
        var id = (s || r).getAttribute(s ? "data-suspend" : "data-unsuspend");
        MadaUI.confirm(s ? { title: "تعليق الحساب", body: "سيتم تعليق هذا الحساب مؤقتًا ومنعه من استخدام المنصة.", danger: true, confirmLabel: "تعليق" } : { title: "إلغاء تعليق الحساب", body: "سيتمكن هذا الحساب من استخدام المنصة مجددًا." }).then(function (ok) {
          if (!ok) return;
          MadaDB.admin.setUser(id, { suspended: !!s }).then(function () { MadaUI.toast(s ? "تم تعليق الحساب" : "تم إلغاء التعليق", s ? "warning" : "success"); draw(); }).catch(fail);
        });
      });
      draw();
    },

    "admin-offers.html": function () {
      var tbody = $(".table tbody");
      function draw() {
        Promise.all([MadaDB.admin.offers(), window.sb.from("applications").select("offer_id")]).then(function (r) {
          var counts = {}; ((r[1] && r[1].data) || []).forEach(function (a) { counts[a.offer_id] = (counts[a.offer_id] || 0) + 1; });
          tbody.innerHTML = r[0].map(function (o) {
            var st = U().offerStatusInfo(o);
            return "<tr><td data-i18n-skip>" + esc(o.businessName) + "</td><td data-i18n-skip>" + esc(o.title) + "</td><td data-i18n-skip>" + esc([o.area, o.city].filter(Boolean).join("، ")) + '</td><td><span class="badge ' + st.color + '">' + esc(st.label) + "</span></td><td>" + (counts[o.offerId] || 0) +
              '</td><td><button class="btn green" data-offer-status="published" data-id="' + esc(o.offerId) + '">موافقة</button> <button class="btn red" data-offer-status="paused" data-id="' + esc(o.offerId) + '">إيقاف</button></td></tr>';
          }).join("") || '<tr><td colspan="6">' + esc("لا توجد عروض") + "</td></tr>";
        }).catch(fail);
      }
      tbody.addEventListener("click", function (e) {
        var b = e.target.closest("[data-offer-status]"); if (!b) return;
        MadaDB.admin.setOffer(b.getAttribute("data-id"), { status: b.getAttribute("data-offer-status") }).then(function () { MadaUI.toast("تم التحديث", "success"); draw(); }).catch(fail);
      });
      draw();
    },

    "admin-verifications.html": function () {
      var panel = $("main.content .panel");
      function draw() {
        Promise.all([MadaDB.admin.verifications(), names()]).then(function (r) {
          var pending = r[0].filter(function (v) { return v.status === "pending_review"; });
          panel.innerHTML = pending.map(function (v) {
            var u = r[1].by[v.user_id] || {};
            var docs = (v.doc_paths || []).map(function (p, i) { return '<button class="btn light" data-doc="' + esc(p) + '">فتح المستند ' + (i + 1) + "</button>"; }).join(" ");
            return '<p data-v="' + esc(v.id) + '"><strong data-i18n-skip>' + esc(u.name || u.contact || "") + "</strong> — " + (ROLE_AR[u.role] || "") + " " + (v.note ? '<span data-i18n-skip>· ' + esc(v.note) + "</span>" : "") + "<br/>" + docs +
              ' <button class="btn green" data-approve="' + esc(v.id) + '">موافقة</button> <button class="btn red" data-reject="' + esc(v.id) + '">رفض</button></p>';
          }).join("") || empty("لا توجد طلبات توثيق معلّقة");
        }).catch(fail);
      }
      panel.addEventListener("click", function (e) {
        var d = e.target.closest("[data-doc]"), a = e.target.closest("[data-approve]"), x = e.target.closest("[data-reject]");
        if (d) { var w = window.open("", "_blank"); MadaDB.verification.signedUrl(d.getAttribute("data-doc")).then(function (url) { if (w) { w.opener = null; w.location = url; } }).catch(function (err) { if (w) w.close(); fail(err); }); return; }
        if (!a && !x) return;
        var id = (a || x).getAttribute(a ? "data-approve" : "data-reject");
        MadaUI.confirm(a ? { title: "اعتماد التوثيق", body: "سيتم منح هذا الحساب علامة موثّق ✓ ويصبح ظاهرًا للجميع." } : { title: "رفض طلب التوثيق", body: "سيتم إشعار صاحب الطلب بعدم قبول التوثيق.", danger: true, confirmLabel: "رفض" }).then(function (ok) {
          if (!ok) return;
          MadaDB.admin.reviewVerification(id, !!a, "").then(function () { MadaUI.toast(a ? "تم اعتماد التوثيق بنجاح" : "تم رفض الطلب", a ? "success" : "warning"); draw(); }).catch(fail);
        });
      });
      draw();
    },

    "admin-disputes.html": function () {
      var grid = document.getElementById("disputesGrid");
      var badge = { open: "red", in_review: "orange", escalated: "orange", resolved: "green" };
      var label = { open: "حالة مفتوحة", in_review: "قيد المراجعة", escalated: "تم التصعيد", resolved: "تم الحل" };
      function draw() {
        MadaDB.admin.disputes().then(function (list) {
          grid.innerHTML = list.map(function (d) {
            var btns = d.status === "resolved" ? "" : '<div class="row" style="margin-top:10px"><button class="btn green" data-resolve>حل النزاع</button><button class="btn light" data-escalate>تصعيد</button></div>';
            return '<div class="panel" data-id="' + esc(d.id) + '" data-case="CASE-' + d.case_no + '"><span class="badge ' + badge[d.status] + '">CASE-' + d.case_no + '</span><h3 data-i18n-skip>' + esc(d.subject) + '</h3><p class="muted">' + label[d.status] + "</p>" + btns + "</div>";
          }).join("") || empty("لا توجد نزاعات");
        }).catch(fail);
      }
      grid.addEventListener("click", function (e) {
        var card = e.target.closest(".panel[data-id]"); if (!card) return;
        var id = card.getAttribute("data-id");
        if (e.target.closest("[data-resolve]")) {
          MadaUI.confirm({ title: "حل النزاع " + card.getAttribute("data-case"), body: "سيتم إغلاق الحالة وإشعار الطرفين بالحل." }).then(function (ok) {
            if (!ok) return;
            MadaDB.admin.updateDispute(id, "resolved", "تم حل النزاع من قبل فريق المنصة").then(function () { MadaUI.toast("تم حل النزاع بنجاح", "success"); draw(); }).catch(fail);
          });
        } else if (e.target.closest("[data-escalate]")) {
          MadaUI.confirm({ title: "تصعيد الحالة", body: "سيتم تحويل هذه الحالة لفريق الدعم المتقدم للمراجعة.", danger: true, confirmLabel: "تصعيد" }).then(function (ok) {
            if (!ok) return;
            MadaDB.admin.updateDispute(id, "escalated").then(function () { MadaUI.toast("تم تصعيد الحالة", "warning"); draw(); }).catch(fail);
          });
        }
      });
      draw();
    },

    "admin-activity.html": function () {
      var tbody = $(".table tbody");
      Promise.all([MadaDB.admin.activity(), names()]).then(function (r) {
        tbody.innerHTML = r[0].map(function (a) {
          var u = r[1].by[a.actor_id] || {};
          var meta = Object.keys(a.meta || {}).map(function (k) { return a.meta[k] == null ? "" : String(a.meta[k]); }).filter(Boolean).join(" · ");
          return "<tr><td data-i18n-skip>" + esc(when(a.created_at)) + "</td><td data-i18n-skip>" + esc(u.name || u.contact || "") + "</td><td>" + esc(actionLabel(a.action)) + "</td><td data-i18n-skip>" + esc(a.entity + " " + String(a.entity_id).slice(0, 8)) + "</td><td>—</td><td data-i18n-skip>" + esc(meta || "—") + "</td></tr>";
        }).join("") || '<tr><td colspan="6">' + esc("لا يوجد نشاط بعد") + "</td></tr>";
      }).catch(fail);
    },

    "admin-cities.html": function () {
      var grid = $("main.content .grid");
      MadaDB.admin.cities().then(function (rows) {
        var by = {}, order = [];
        rows.forEach(function (c) { var g = c.governorate_ar || c.name_ar; if (!by[g]) { by[g] = []; order.push(g); } by[g].push(c.name_ar + (c.active ? "" : " (موقوف)")); });
        grid.innerHTML = order.map(function (g) { return '<div class="panel"><h3 data-i18n-skip>' + esc(g) + '</h3><p class="muted" data-i18n-skip>' + esc(by[g].join("، ")) + "</p></div>"; }).join("");
      }).catch(fail);
    },

    "admin-content.html": function () {
      var form = $("main.content form.panel"); if (!form) return;
      var title = form.querySelector("input"), desc = form.querySelector("textarea"), save = form.querySelector("button");
      save.removeAttribute("onclick");
      MadaDB.admin.content().then(function (rows) {
        rows.forEach(function (r) { if (r.key === "hero_title") title.value = r.value_ar; if (r.key === "hero_desc") desc.value = r.value_ar; });
      }).catch(function () {});
      save.addEventListener("click", function () {
        Promise.all([MadaDB.admin.saveContent("hero_title", title.value.trim(), ""), MadaDB.admin.saveContent("hero_desc", desc.value.trim(), "")]).then(function () { MadaUI.toast("تم الحفظ", "success"); }).catch(fail);
      });
    },

    "admin-staff.html": function () {
      var tbody = $(".table tbody");
      names().then(function (r) {
        var admins = r.list.filter(function (u) { return u.role === "admin"; });
        tbody.innerHTML = admins.map(function (u) { return "<tr><td data-i18n-skip>" + esc(u.contact || u.name) + "</td><td>إدارة</td><td data-i18n-skip>" + esc((u.adminPermissions || []).join("، ") || "كل شيء") + "</td><td>—</td></tr>"; }).join("");
      }).catch(fail);
    }
  };
  var ACTIONS = { "verification.approve": "اعتماد توثيق", "verification.reject": "رفض توثيق", "user.update": "تعديل حساب", "offer.update": "تعديل عرض",
    "dispute.resolved": "حل نزاع", "dispute.escalated": "تصعيد نزاع", "dispute.in_review": "مراجعة نزاع", "dispute.open": "إعادة فتح نزاع", "subscription.activate": "تفعيل اشتراك" };
  function actionLabel(a) { return ACTIONS[a] || a; }

  document.addEventListener("DOMContentLoaded", function () {
    if (!window.sb || !pages[PAGE]) return;
    pages[PAGE]();
  });
})();
