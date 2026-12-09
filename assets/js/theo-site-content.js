/**
 * The O — homepage content from Supabase (site_content + cities) — assets/js/theo-site-content.js
 * Public read. Never throws: if the database is unreachable or empty, the approved static homepage stays exactly as it is.
 * Keys (edited in admin-content.html): hero_title, hero_title_accent, hero_desc  — each has an Arabic and an English value.
 */
(function () {
  "use strict";
  var DEF = {
    ar: { hero_title: "اكتشف تجارب", hero_title_accent: "تستحق المشاركة", hero_desc: "من مطاعم ومقاهٍ إلى فعاليات ومغامرات — تجمع The O صُنّاع المحتوى بأجمل التجارب في عُمان." },
    en: { hero_title: "Discover experiences", hero_title_accent: "worth sharing", hero_desc: "From restaurants and cafés to events and adventures, The O connects creators with memorable experiences across Oman." }
  };
  document.addEventListener("DOMContentLoaded", function () {
    if (!window.TheoDB || !TheoDB.publicContent) return;
    var h1 = document.querySelector(".hero h1"), p = document.querySelector(".hero-content > p");
    var select = document.getElementById("heroCitySelect"), chips = document.getElementById("discoverFilters");
    var content = null, cities = null;
    function lang() { return TheoDB.util.lang() === "en" ? "en" : "ar"; }
    function val(k) { var l = lang(); var r = content && content[k]; var v = r ? (l === "en" ? r.value_en : r.value_ar) : ""; return (v && v.trim()) ? v.trim() : DEF[l][k]; }

    function paintHero() {
      if (!content || !content.__any) return;
      if (h1) {
        h1.setAttribute("data-i18n-skip", "");
        while (h1.firstChild) h1.removeChild(h1.firstChild);
        h1.appendChild(document.createTextNode(val("hero_title") + " "));
        var sp = document.createElement("span"); sp.textContent = val("hero_title_accent"); h1.appendChild(sp);
      }
      if (p) { p.setAttribute("data-i18n-skip", ""); p.textContent = val("hero_desc"); }
    }
    function cityLabel(c) { return lang() === "en" ? c.name_en : c.name_ar; }
    function paintCities() {
      if (!cities || !cities.length) return;
      if (select) {
        var cur = select.value;
        select.setAttribute("data-i18n-skip", "");
        select.innerHTML = "";
        var all = document.createElement("option"); all.value = "all"; all.textContent = lang() === "en" ? "All cities" : "كل المدن"; select.appendChild(all);
        cities.forEach(function (c) { var o = document.createElement("option"); o.value = c.name_ar; o.textContent = cityLabel(c); select.appendChild(o); });
        select.value = Array.prototype.some.call(select.options, function (o) { return o.value === cur; }) ? cur : "all";
      }
      if (chips) {
        var active = (chips.querySelector(".filter-chip.active") || {}).getAttribute ? chips.querySelector(".filter-chip.active").getAttribute("data-filter-city") : "all";
        chips.setAttribute("data-i18n-skip", "");
        chips.innerHTML = "";
        function mk(v, label) { var b = document.createElement("button"); b.type = "button"; b.className = "filter-chip" + (v === active ? " active" : ""); b.setAttribute("data-filter-city", v); b.textContent = label; chips.appendChild(b); }
        mk("all", lang() === "en" ? "All cities" : "كل المدن");
        cities.forEach(function (c) { mk(c.name_ar, cityLabel(c)); });
      }
    }
    TheoDB.publicContent().then(function (rows) {
      content = {}; (rows || []).forEach(function (r) { content[r.key] = r; if (r.key.indexOf("hero_") === 0) content.__any = true; });
      paintHero();
    }).catch(function () {});
    TheoDB.publicCities().then(function (rows) { cities = rows; paintCities(); }).catch(function () {});
    document.addEventListener("theo-language-change", function () { paintHero(); paintCities(); });
  });
})();
