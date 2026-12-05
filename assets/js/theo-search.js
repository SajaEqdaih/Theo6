/**
 * The O — public search page (search.html)
 * Live results + city/category filters from MadaDB (data-service.js).
 * Shareable via ?q= &city= &cat=
 */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    var grid = document.getElementById("searchGrid");
    if (!grid || !window.MadaDB || !window.TheOOffers) return;
    var U = MadaDB.util;
    var input = document.getElementById("searchInput");
    var cityBox = document.getElementById("searchCityFilters");
    var catBox = document.getElementById("searchCatFilters");
    var countEl = document.getElementById("searchResultCount");
    var emptyEl = document.getElementById("searchEmptyMsg");
    var qs = new URLSearchParams(location.search);
    var state = { q: (qs.get("q") || "").slice(0, 80), city: qs.get("city") || "all", cat: qs.get("cat") || "all" };
    var seq = 0, debounce;

    function isEn() { return U.lang() === "en"; }
    function chip(attr, val, label, on) {
      return '<button type="button" class="filter-chip' + (on ? " active" : "") + '" data-' + attr + '="' + U.escapeHtml(val) + '" aria-pressed="' + (on ? "true" : "false") + '">' + U.escapeHtml(label) + "</button>";
    }
    function drawFilters() {
      cityBox.innerHTML = chip("city", "all", isEn() ? "All cities" : "كل المدن", state.city === "all") +
        U.CITIES.map(function (c) { return chip("city", c.ar, isEn() ? c.en : c.ar, state.city === c.ar); }).join("");
      catBox.innerHTML = Object.keys(U.CATEGORIES).map(function (k) {
        return chip("cat", k, U.categoryLabel(k), state.cat === k);
      }).join("");
    }
    function active() { return !!(state.q.trim() || state.city !== "all" || state.cat !== "all"); }
    function render() {
      var my = ++seq;
      MadaDB.getOffers({ publicOnly: true, search: state.q, city: state.city, category: state.cat }).then(function (list) {
        if (my !== seq) return;
        TheOOffers.renderCards(grid, list);
        grid.classList.toggle("hidden", !list.length);
        countEl.textContent = isEn() ? (list.length + (list.length === 1 ? " opportunity" : " opportunities")) : (list.length === 1 ? "فرصة واحدة" : list.length + " فرص");
        countEl.classList.remove("hidden");
        if (!list.length) {
          emptyEl.innerHTML = '<p class="muted">' + (isEn() ? "No opportunities match these filters." : "لا توجد فرص مطابقة لهذا الفلتر") + '</p>' +
            '<button type="button" class="btn violet" data-reset-filters>' + (isEn() ? "Reset filters" : "إعادة ضبط الفلاتر") + "</button>";
          emptyEl.classList.remove("hidden");
        } else { emptyEl.classList.add("hidden"); emptyEl.innerHTML = ""; }
        if (history.replaceState) {
          var p = new URLSearchParams();
          if (state.q.trim()) p.set("q", state.q.trim());
          if (state.city !== "all") p.set("city", state.city);
          if (state.cat !== "all") p.set("cat", state.cat);
          history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : ""));
        }
      });
    }
    function sync() { drawFilters(); if (input.value !== state.q) input.value = state.q; render(); }

    input.addEventListener("input", function () { state.q = input.value; clearTimeout(debounce); debounce = setTimeout(render, 160); });
    cityBox.addEventListener("click", function (e) {
      var b = e.target.closest("[data-city]"); if (!b) return;
      state.city = b.getAttribute("data-city"); drawFilters(); render();
    });
    catBox.addEventListener("click", function (e) {
      var b = e.target.closest("[data-cat]"); if (!b) return;
      var k = b.getAttribute("data-cat"); state.cat = state.cat === k ? "all" : k; drawFilters(); render();
    });
    emptyEl.addEventListener("click", function (e) {
      if (e.target.closest("[data-reset-filters]")) { state = { q: "", city: "all", cat: "all" }; sync(); }
    });
    document.addEventListener("mada-language-change", sync);
    sync();
  });
})();
