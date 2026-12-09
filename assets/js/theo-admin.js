/**
 * The O — admin dashboards — assets/js/theo-admin.js
 * Renders live data into the existing admin pages (same markup/classes as the static mock-ups).
 * Everything here is UX: the database only lets accounts with role 'admin' read/write this data (RLS + SECURITY DEFINER RPCs).
 */
(function () {
  "use strict";
  var PAGE = (location.pathname.split("/").pop() || "").toLowerCase();
  if (PAGE.indexOf("admin-") !== 0 || PAGE === "admin-login.html") return;
  var U = function () { return TheoDB.util; };
  var esc = function (s) { return TheoDB.util.escapeHtml(s); };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var ROLE_AR = { influencer: "مؤثر", business: "صاحب نشاط", admin: "إدارة" };
  function isEn() { return TheoDB.util.lang() === "en"; }
  function when(iso) { try { return new Date(iso).toLocaleString(isEn() ? "en-GB" : "ar-OM-u-nu-latn", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch (e) { return iso || ""; } }
  function fail(err) { TheoUI.toast(TheoAuthApi.errorMessage(err), "error"); }
  function empty(msg) { return '<p class="muted">' + esc(msg) + "</p>"; }
  function names() { return TheoDB.admin.users().then(function (list) { var m = {}; list.forEach(function (u) { m[u.uid] = u; }); return { list: list, by: m }; }); }

  var pages = {
    "admin-overview.html": function () {
      Promise.all([TheoDB.getPlatformStats(), TheoDB.admin.verifications(), TheoDB.admin.disputes()]).then(function (r) {
        var s = r[0].raw || {}, pendingV = r[1].filter(function (v) { return v.status === "pending_review"; }).length, openD = r[2].filter(function (d) { return d.status !== "resolved"; }).length;
        var stats = document.querySelectorAll(".stats .stat strong");
        if (stats[0]) stats[0].textContent = s.creators; if (stats[1]) stats[1].textContent = s.businesses; if (stats[2]) stats[2].textContent = s.offers;
        if (stats[3]) { stats[3].textContent = s.completed; var p = stats[3].parentNode.querySelector("p"); if (p) p.textContent = "تعاونات مكتملة"; }
        var panel = document.querySelectorAll(".grid.cols2 .panel")[0];
        if (panel) panel.innerHTML = "<h2>أولوية اليوم</h2><p>" + pendingV + " طلبات توثيق للمراجعة</p><p>" + openD + " شكاوى مفتوحة</p><p>" + s.applications + " طلبات تعاون إجمالًا</p>";
      }).catch(fail);
      Promise.all([TheoDB.admin.subscriptions(), names()]).then(function (r) {
        var pend = r[0].filter(function (x) { return x.status === "pending"; });
        if (!pend.length) return;
        var panel = document.querySelectorAll(".grid.cols2 .panel")[0];
        panel.insertAdjacentHTML("beforeend", pend.map(function (x) { var u = r[1].by[x.user_id] || {}; return '<p><span data-i18n-skip>' + esc(u.name || "") + " — " + esc(x.plan_id) + '</span> <button class="btn green" data-activate="' + esc(x.id) + '">تفعيل الباقة</button></p>'; }).join(""));
        panel.addEventListener("click", function (e) {
          var b = e.target.closest("[data-activate]"); if (!b) return;
          TheoDB.admin.activateSubscription(b.getAttribute("data-activate")).then(function () { TheoUI.toast("تم تفعيل الباقة", "success"); b.parentNode.remove(); }).catch(fail);
        });
      }).catch(function () {});
      TheoDB.admin.activity().then(function (rows) {
        var panel = document.querySelectorAll(".grid.cols2 .panel")[1];
        if (!panel) return;
        panel.innerHTML = "<h2>النشاط المباشر</h2>" + (rows.slice(0, 4).map(function (a) { return "<p data-i18n-skip>" + esc(actionLabel(a.action)) + " · " + esc(when(a.created_at)) + "</p>"; }).join("") || empty("لا يوجد نشاط بعد"));
      }).catch(function () {});
    },

    "admin-users.html": function () {
      var tbody = $(".table tbody"), me = TheoSession.get().uid;
      function draw() {
        TheoDB.admin.users().then(function (list) {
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
        TheoUI.confirm(s ? { title: "تعليق الحساب", body: "سيتم تعليق هذا الحساب مؤقتًا ومنعه من استخدام المنصة.", danger: true, confirmLabel: "تعليق" } : { title: "إلغاء تعليق الحساب", body: "سيتمكن هذا الحساب من استخدام المنصة مجددًا." }).then(function (ok) {
          if (!ok) return;
          TheoDB.admin.setUser(id, { suspended: !!s }).then(function () { TheoUI.toast(s ? "تم تعليق الحساب" : "تم إلغاء التعليق", s ? "warning" : "success"); draw(); }).catch(fail);
        });
      });
      draw();
    },

    "admin-offers.html": function () {
      var tbody = $(".table tbody");
      function draw() {
        Promise.all([TheoDB.admin.offers(), window.sb.from("applications").select("offer_id")]).then(function (r) {
          var counts = {}; ((r[1] && r[1].data) || []).forEach(function (a) { counts[a.offer_id] = (counts[a.offer_id] || 0) + 1; });
          tbody.innerHTML = r[0].map(function (o) {
            var st = U().offerStatusInfo(o);
            return "<tr><td data-i18n-skip>" + esc(o.businessName) + "</td><td data-i18n-skip>" + esc(o.title) + "</td><td data-i18n-skip>" + esc([o.area, o.city].filter(Boolean).join("، ")) + '</td><td><span class="badge ' + st.color + '">' + esc(st.label) + "</span></td><td>" + (counts[o.offerId] || 0) +
              '</td><td><button class="btn green" data-offer-status="published" data-id="' + esc(o.offerId) + '">موافقة</button> <button class="btn red" data-offer-status="paused" data-id="' + esc(o.offerId) + '">إيقاف</button> <button class="btn light" data-offer-feature="' + (o.featured ? "0" : "1") + '" data-id="' + esc(o.offerId) + '">' + (o.featured ? "إلغاء التمييز" : "تمييز") + '</button></td></tr>';
          }).join("") || '<tr><td colspan="6">' + esc("لا توجد عروض") + "</td></tr>";
        }).catch(fail);
      }
      tbody.addEventListener("click", function (e) {
        var fb = e.target.closest("[data-offer-feature]");
        if (fb) { TheoDB.admin.setOffer(fb.getAttribute("data-id"), { featured: fb.getAttribute("data-offer-feature") === "1" }).then(function () { TheoUI.toast("تم التحديث", "success"); draw(); }).catch(fail); return; }
        var b = e.target.closest("[data-offer-status]"); if (!b) return;
        TheoDB.admin.setOffer(b.getAttribute("data-id"), { status: b.getAttribute("data-offer-status") }).then(function () { TheoUI.toast("تم التحديث", "success"); draw(); }).catch(fail);
      });
      draw();
    },

    "admin-verifications.html": function () {
      var panel = $("main.content .panel");
      function draw() {
        Promise.all([TheoDB.admin.verifications(), names()]).then(function (r) {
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
        if (d) { var w = window.open("", "_blank"); TheoDB.verification.signedUrl(d.getAttribute("data-doc")).then(function (url) { if (w) { w.opener = null; w.location = url; } }).catch(function (err) { if (w) w.close(); fail(err); }); return; }
        if (!a && !x) return;
        var id = (a || x).getAttribute(a ? "data-approve" : "data-reject");
        TheoUI.confirm(a ? { title: "اعتماد التوثيق", body: "سيتم منح هذا الحساب علامة موثّق ✓ ويصبح ظاهرًا للجميع." } : { title: "رفض طلب التوثيق", body: "سيتم إشعار صاحب الطلب بعدم قبول التوثيق.", danger: true, confirmLabel: "رفض" }).then(function (ok) {
          if (!ok) return;
          TheoDB.admin.reviewVerification(id, !!a, "").then(function () { TheoUI.toast(a ? "تم اعتماد التوثيق بنجاح" : "تم رفض الطلب", a ? "success" : "warning"); draw(); }).catch(fail);
        });
      });
      draw();
    },

    "admin-disputes.html": function () {
      var grid = document.getElementById("disputesGrid");
      var badge = { open: "red", in_review: "orange", escalated: "orange", resolved: "green" };
      var label = { open: "حالة مفتوحة", in_review: "قيد المراجعة", escalated: "تم التصعيد", resolved: "تم الحل" };
      function draw() {
        TheoDB.admin.disputes().then(function (list) {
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
          TheoUI.confirm({ title: "حل النزاع " + card.getAttribute("data-case"), body: "سيتم إغلاق الحالة وإشعار الطرفين بالحل." }).then(function (ok) {
            if (!ok) return;
            TheoDB.admin.updateDispute(id, "resolved", "تم حل النزاع من قبل فريق المنصة").then(function () { TheoUI.toast("تم حل النزاع بنجاح", "success"); draw(); }).catch(fail);
          });
        } else if (e.target.closest("[data-escalate]")) {
          TheoUI.confirm({ title: "تصعيد الحالة", body: "سيتم تحويل هذه الحالة لفريق الدعم المتقدم للمراجعة.", danger: true, confirmLabel: "تصعيد" }).then(function (ok) {
            if (!ok) return;
            TheoDB.admin.updateDispute(id, "escalated").then(function () { TheoUI.toast("تم تصعيد الحالة", "warning"); draw(); }).catch(fail);
          });
        }
      });
      draw();
    },

    "admin-activity.html": function () {
      var tbody = $(".table tbody");
      Promise.all([TheoDB.admin.activity(), names()]).then(function (r) {
        tbody.innerHTML = r[0].map(function (a) {
          var u = r[1].by[a.actor_id] || {};
          var meta = Object.keys(a.meta || {}).map(function (k) { return a.meta[k] == null ? "" : String(a.meta[k]); }).filter(Boolean).join(" · ");
          return "<tr><td data-i18n-skip>" + esc(when(a.created_at)) + "</td><td data-i18n-skip>" + esc(u.name || u.contact || "") + "</td><td data-i18n-skip>" + esc(actionLabel(a.action)) + "</td><td data-i18n-skip>" + esc(a.entity + " " + String(a.entity_id).slice(0, 8)) + "</td><td>—</td><td data-i18n-skip>" + esc(meta || "—") + "</td></tr>";
        }).join("") || '<tr><td colspan="6">' + esc("لا يوجد نشاط بعد") + "</td></tr>";
      }).catch(fail);
    },

    "admin-cities.html": function () {
      var form = $("#cityForm"), rows = $("#cityRows"), msg = $("#cityMsg"), editing = null, list = [];
      var f = { ar: $("#cityAr"), en: $("#cityEn"), ga: $("#cityGovAr"), ge: $("#cityGovEn") };
      function say(t, ok) { msg.textContent = t || ""; msg.style.color = ok ? "#1b7a3a" : "#b3261e"; }
      function reset() { editing = null; form.reset(); f.ar.disabled = false; $("#cityFormTitle").textContent = "إضافة مدينة"; $("#cityLockNote").hidden = true; $("#cityCancel").hidden = true; say(""); }
      function slug(en) { return String(en || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); }
      function draw() {
        TheoDB.admin.cities().then(function (r) {
          list = r;
          rows.innerHTML = r.map(function (c) {
            return "<tr><td data-i18n-skip>" + esc(c.name_ar) + "</td><td data-i18n-skip>" + esc(c.name_en) + "</td><td data-i18n-skip>" + esc(c.governorate_ar || "—") + "</td><td>" +
              (c.active ? '<span class="badge green">مفعّلة</span>' : '<span class="badge red">موقوفة</span>') + '</td><td><button class="btn light" data-edit="' + esc(c.id) + '">تعديل</button> <button class="btn ' + (c.active ? "red" : "green") + '" data-toggle="' + esc(c.id) + '">' + (c.active ? "إيقاف" : "تفعيل") + "</button></td></tr>";
          }).join("") || '<tr><td colspan="5">' + esc("لا توجد مدن") + "</td></tr>";
        }).catch(fail);
      }
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var ar = f.ar.value.trim(), en = f.en.value.trim();
        if (ar.length < 2 || en.length < 2) { say("اسم المدينة بالعربية والإنجليزية مطلوب (حرفان على الأقل)."); return; }
        var row;
        if (editing) row = { id: editing.id, name_ar: editing.name_ar, name_en: en, governorate_ar: f.ga.value.trim() || null, governorate_en: f.ge.value.trim() || null, active: editing.active, sort: editing.sort };
        else {
          var id = slug(en);
          if (id.length < 2) { say("اسم المدينة بالإنجليزية يجب أن يحتوي أحرفًا لاتينية."); return; }
          if (list.some(function (c) { return c.id === id || c.name_ar === ar; })) { say("هذه المدينة موجودة مسبقًا."); return; }
          row = { id: id, name_ar: ar, name_en: en, governorate_ar: f.ga.value.trim() || null, governorate_en: f.ge.value.trim() || null, active: true, sort: list.reduce(function (m, c) { return Math.max(m, c.sort || 0); }, 0) + 1 };
        }
        var btn = $("#citySave"); btn.disabled = true;
        TheoDB.admin.saveCity(row).then(function () { TheoUI.toast("تم حفظ المدينة", "success"); reset(); draw(); }).catch(function (err) { say(TheoAuthApi.errorMessage(err)); }).then(function () { btn.disabled = false; });
      });
      rows.addEventListener("click", function (e) {
        var ed = e.target.closest("[data-edit]"), tg = e.target.closest("[data-toggle]");
        if (ed) {
          var c = list.filter(function (x) { return x.id === ed.getAttribute("data-edit"); })[0]; if (!c) return;
          editing = c; f.ar.value = c.name_ar; f.ar.disabled = true; f.en.value = c.name_en; f.ga.value = c.governorate_ar || ""; f.ge.value = c.governorate_en || "";
          $("#cityFormTitle").textContent = "تعديل مدينة"; $("#cityLockNote").hidden = false; $("#cityCancel").hidden = false; say(""); form.scrollIntoView({ behavior: "smooth", block: "start" });
        } else if (tg) {
          var c2 = list.filter(function (x) { return x.id === tg.getAttribute("data-toggle"); })[0]; if (!c2) return;
          TheoDB.admin.saveCity({ id: c2.id, name_ar: c2.name_ar, name_en: c2.name_en, governorate_ar: c2.governorate_ar, governorate_en: c2.governorate_en, active: !c2.active, sort: c2.sort })
            .then(function () { TheoUI.toast(c2.active ? "تم إيقاف المدينة" : "تم تفعيل المدينة", "success"); draw(); }).catch(fail);
        }
      });
      $("#cityCancel").addEventListener("click", reset);
      draw();
    },

    "admin-content.html": function () {
      var form = $("#contentForm"), msg = $("#ctMsg");
      var map = { hero_title: ["#ctTitleAr", "#ctTitleEn"], hero_title_accent: ["#ctAccentAr", "#ctAccentEn"], hero_desc: ["#ctDescAr", "#ctDescEn"] };
      function say(t, ok) { msg.textContent = t || ""; msg.style.color = ok ? "#1b7a3a" : "#b3261e"; }
      TheoDB.admin.content().then(function (rows) {
        rows.forEach(function (r) { var m = map[r.key]; if (m) { $(m[0]).value = r.value_ar || ""; $(m[1]).value = r.value_en || ""; } });
      }).catch(fail);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var keys = Object.keys(map), pairs = keys.map(function (k) { return [k, $(map[k][0]).value.trim(), $(map[k][1]).value.trim()]; });
        var half = pairs.filter(function (p) { return (p[1] && !p[2]) || (!p[1] && p[2]); });
        if (half.length) { say("اكتب النص بالعربية والإنجليزية معًا (أو اتركهما فارغين) ليظهر صحيحًا في اللغتين."); return; }
        var btn = $("#ctSave"); btn.disabled = true; say("");
        Promise.all(pairs.map(function (p) { return TheoDB.admin.saveContent(p[0], p[1], p[2]); }))
          .then(function () { say("تم الحفظ — يظهر الآن في الصفحة الرئيسية.", true); TheoUI.toast("تم الحفظ", "success"); })
          .catch(function (err) { say(TheoAuthApi.errorMessage(err)); }).then(function () { btn.disabled = false; });
      });
    },

    "admin-staff.html": function () {
      var tbody = $(".table tbody");
      Promise.all([names(), TheoDB.admin.staffMfa().then(function (r) { var m = {}; (Array.isArray(r) ? r : []).forEach(function (x) { m[x.user_id] = !!x.mfa_enabled; }); return m; }, function () { return null; }), TheoDB.auth.mfaState()]).then(function (r) {
        var admins = r[0].list.filter(function (u) { return u.role === "admin"; }), mfa = r[1], me = r[2];
        tbody.innerHTML = admins.map(function (u) {
          var st = mfa ? (mfa[u.uid] ? '<span class="badge green">مفعّل</span>' : '<span class="badge red">غير مفعّل</span>') : "—";
          return "<tr><td data-i18n-skip>" + esc(u.contact || u.name) + "</td><td>إدارة</td><td data-i18n-skip>" + esc((u.adminPermissions || []).join("، ") || "كل شيء") + "</td><td>" + st + "</td></tr>";
        }).join("");
        if (me && me.supported && !me.enrolled) {
          var n = document.createElement("p"); n.className = "muted"; n.textContent = "حسابك لم يفعّل المصادقة الثنائية بعد. سجّل الخروج ثم ادخل من صفحة دخول الإدارة وسيطلب منك المسح بتطبيق المصادقة.";
          tbody.closest(".panel").insertBefore(n, tbody.closest(".tablewrap"));
        }
      }).catch(fail);
    }
  };
  var ACTIONS = { "verification.approve": "اعتماد توثيق", "verification.reject": "رفض توثيق", "user.update": "تعديل حساب", "offer.update": "تعديل عرض",
    "dispute.resolved": "حل نزاع", "dispute.escalated": "تصعيد نزاع", "dispute.in_review": "مراجعة نزاع", "dispute.open": "إعادة فتح نزاع", "subscription.activate": "تفعيل اشتراك" };
  var ACTIONS_EN = { "verification.approve": "Verification approved", "verification.reject": "Verification rejected", "user.update": "Account updated", "offer.update": "Offer updated",
    "dispute.resolved": "Dispute resolved", "dispute.escalated": "Dispute escalated", "dispute.in_review": "Dispute in review", "dispute.open": "Dispute reopened", "subscription.activate": "Subscription activated" };
  function actionLabel(a) { return (isEn() ? ACTIONS_EN[a] : ACTIONS[a]) || a; }

  document.addEventListener("DOMContentLoaded", function () {
    if (!window.sb || !pages[PAGE]) return;
    pages[PAGE]();
  });
})();
