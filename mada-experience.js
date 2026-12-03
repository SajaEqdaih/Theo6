/**
 * The O — light personalization — assets/js/mada-experience.js
 * ------------------------------------------------------------
 * Previously this file crashed on every page (`creatorPage is not defined`)
 * right after the name personalization step, so none of the extra UI it
 * tried to add (context bar, name chip, homepage mood filters, mini save
 * buttons, chatty empty-state text) was ever visible in the approved design.
 * That unreachable code has been removed instead of "fixed", because enabling
 * it would add unapproved UI to the approved pages.
 */
(function () {
  "use strict";
  var get = function (k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };

  var qs = new URLSearchParams(location.search);
  var incomingName = (qs.get("name") || "").trim().slice(0, 80);
  if (incomingName) set("mada_user_name", incomingName);
  var name = incomingName || get("mada_user_name", "");

  // Personalize any element marked with data-mada-name.
  document.querySelectorAll("[data-mada-name]").forEach(function (el) {
    el.textContent = name || el.dataset.fallback || "صديقنا";
    if (name) el.setAttribute("data-i18n-skip", "");
  });

  // Back-compat: some older inline code calls MADAExperience.showToast().
  window.MADAExperience = { showToast: function (msg, type) { if (window.showToast) window.showToast(msg, type || "success"); } };
})();
