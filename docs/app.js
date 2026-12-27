/**
 * DecEscape Radar v2.0 — Multi-State GitHub Pages & Google Sites Portal Engine
 *
 * Capabilities:
 *  1. Loads unified All-India dataset (`./data/india_all_live.json`) covering 5 active states,
 *     66 districts, 96 destination clusters/cities, and 367 searchable micro-locations.
 *  2. Omni-search bar with instant typeahead autocomplete across States, Districts, Cities/Towns,
 *     Destination Clusters, and Micro-Locations.
 *  3. Cascading hierarchy filter: State -> District -> City/Town -> Landscape Category -> Origin Hub -> Chaos Tier.
 *  4. Dynamic Top 10 Best Escapes (Lowest DCI) vs. Worst 10 Holiday Traps (Highest DCI) Leaderboard.
 *  5. Interactive District & Micro-Location Directory Explorer ranked from calmest to busiest district.
 *  6. Live DCI Weight Tuner, Leaflet Chaos Map with auto-bounds, Chart.js Spectrum, 3-way Compare Tray,
 *     Local Override Admin Console, and CSV/JSON export.
 */

(() => {
  const COMPONENT_META = [
    { key: "crowd_pressure", label: "Crowd Pressure", short: "Crowd", defaultWeight: 25 },
    { key: "hotel_surge", label: "Hotel Tariff Surge", short: "Hotel", defaultWeight: 22 },
    { key: "highway_gridlock", label: "Highway Gridlock", short: "Traffic", defaultWeight: 20 },
    { key: "transit_squeeze", label: "Rail/Bus Squeeze", short: "Transit", defaultWeight: 15 },
    { key: "epass_friction", label: "E-Pass & Quotas", short: "E-Pass", defaultWeight: 10 },
    { key: "weather_disruption", label: "Rain & Ghat Fog", short: "Weather", defaultWeight: 8 },
  ];

  const LOCAL_OVERRIDE_STORAGE_KEY = "decescape_local_overrides_v2";

  const state = {
    payload: null,
    rawDestinations: [],
    scoredDestinations: [],
    filteredDestinations: [],
    weights: {
      crowd_pressure: 25,
      hotel_surge: 22,
      highway_gridlock: 20,
      transit_squeeze: 15,
      epass_friction: 10,
      weather_disruption: 8,
    },
    filters: {
      search: "",
      stateCode: "ALL",
      district: "ALL",
      cityTown: "ALL",
      category: "ALL",
      originHub: "chennai",
      tier: "ALL",
      districtTableQuery: "",
    },
    localOverrides: {},
    compareIds: [],
    selectedCrowdedId: "",
    map: null,
    markersLayer: null,
    markerById: {},
    chart: null,
  };

  function clamp(val, min = 0, max = 100) {
    return Math.max(min, Math.min(max, Number(val) || 0));
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function classifyTier(score) {
    const tiers = state.payload?.weights_config?.tiers || [
      { id: "serene", label: "Serene Escape", short_label: "Lowest Chaos", min: 0, max: 29.99, color: "#10b981", badge_bg: "#ecfdf5", badge_text: "#065f46", recommendation: "Best to Visit Now — Easy stays, open roads, zero gridlock." },
      { id: "pleasant", label: "Pleasant & Manageable", short_label: "Low-Moderate Chaos", min: 30, max: 49.99, color: "#0ea5e9", badge_bg: "#f0f9ff", badge_text: "#075985", recommendation: "Good December Pick — Book hotels 48h ahead; start drives early." },
      { id: "busy", label: "Busy Holiday Zone", short_label: "High Crowd Alert", min: 50, max: 72.99, color: "#f59e0b", badge_bg: "#fffbeb", badge_text: "#92400e", recommendation: "Plan Carefully — Expect 1.6x–2.1x hotel surge and peak queues." },
      { id: "gridlock", label: "Peak Gridlock — Avoid", short_label: "Extreme Chaos", min: 73, max: 100, color: "#ef4444", badge_bg: "#fef2f2", badge_text: "#991b1b", recommendation: "Avoid Dec 24–31 — Severe ghat jams, 2.5x+ surge, E-Pass saturation. Use Quiet Swap!" },
    ];
    for (const t of tiers) {
      if (score >= t.min && score <= t.max) return t;
    }
    return score < 30 ? tiers[0] : score < 50 ? tiers[1] : score < 73 ? tiers[2] : tiers[3];
  }

  function loadLocalOverrides() {
    try {
      const raw = localStorage.getItem(LOCAL_OVERRIDE_STORAGE_KEY);
      state.localOverrides = raw ? JSON.parse(raw) : {};
    } catch {
      state.localOverrides = {};
    }
  }

  function saveLocalOverrides() {
    try {
      localStorage.setItem(LOCAL_OVERRIDE_STORAGE_KEY, JSON.stringify(state.localOverrides));
    } catch {}
  }

  function recomputeScoresAndRank() {
    const totalWeight = COMPONENT_META.reduce((acc, m) => acc + Math.max(0, Number(state.weights[m.key]) || 0), 0);
    const norm = {};
    for (const m of COMPONENT_META) {
      norm[m.key] = totalWeight > 0 ? Math.max(0, Number(state.weights[m.key]) || 0) / totalWeight : m.defaultWeight / 100;
    }

    const items = state.rawDestinations.map((raw) => {
      const baseComps = raw.dci.components;
      const ov = state.localOverrides[raw.id] || {};

      const comps = {
        crowd_pressure: clamp(baseComps.crowd_pressure + (Number(ov.crowd_pressure_delta) || 0)),
        hotel_surge: clamp(baseComps.hotel_surge + (Number(ov.hotel_surge_delta) || 0)),
        highway_gridlock: clamp(baseComps.highway_gridlock + (Number(ov.highway_gridlock_delta) || 0)),
        transit_squeeze: clamp(baseComps.transit_squeeze),
        epass_friction: clamp(baseComps.epass_friction),
        weather_disruption: clamp(baseComps.weather_disruption),
      };

      let sum = 0;
      const weighted = {};
      for (const m of COMPONENT_META) {
        const contrib = comps[m.key] * norm[m.key];
        weighted[m.key] = Math.round(contrib * 100) / 100;
        sum += contrib;
      }

      if (comps.crowd_pressure >= 82 && comps.hotel_surge >= 82 && comps.highway_gridlock >= 82) {
        sum = Math.min(100, sum + 2.5);
      }

      const dciScore = Math.round(clamp(sum) * 10) / 10;
      const tier = classifyTier(dciScore);

      return {
        ...raw,
        state_code: raw.state_code || "TN",
        state_name: raw.state_name || "Tamil Nadu",
        city_town: raw.city_town || raw.district,
        micro_locations: raw.micro_locations || [],
        live_advisory: ov.advisory || raw.live_advisory || "",
        has_local_override: Boolean(state.localOverrides[raw.id]),
        computed: {
          dci_score: dciScore,
          tier,
          components: comps,
          weighted,
        },
      };
    });

    // Strict Low -> High global sort
    items.sort((a, b) => {
      if (a.computed.dci_score !== b.computed.dci_score) {
        return a.computed.dci_score - b.computed.dci_score;
      }
      if (a.computed.components.crowd_pressure !== b.computed.components.crowd_pressure) {
        return a.computed.components.crowd_pressure - b.computed.components.crowd_pressure;
      }
      return a.name.localeCompare(b.name);
    });

    // Assign global rank and per-state rank
    const stateCounters = {};
    items.forEach((item, idx) => {
      item.live_rank = idx + 1;
      stateCounters[item.state_code] = (stateCounters[item.state_code] || 0) + 1;
      item.live_state_rank = stateCounters[item.state_code];
    });

    // Resolve live Quiet Swaps (prefer same-state low-chaos swaps first, then cross-border nearby)
    const byId = Object.fromEntries(items.map((d) => [d.id, d]));
    const serenePool = items.filter((d) => d.computed.dci_score < 38);

    items.forEach((dest) => {
      const candidateIds = [...(dest.recommended_quiet_swaps || [])];
      if (dest.computed.dci_score >= 45 && candidateIds.length < 2) {
        for (const s of serenePool) {
          if (
            s.id !== dest.id &&
            s.state_code === dest.state_code &&
            s.category === dest.category &&
            !candidateIds.includes(s.id)
          ) {
            candidateIds.push(s.id);
            if (candidateIds.length >= 3) break;
          }
        }
      }
      const swaps = [];
      for (const cid of candidateIds) {
        const target = byId[cid];
        if (!target || target.id === dest.id) continue;
        if (target.computed.dci_score < dest.computed.dci_score - 5) {
          swaps.push({
            id: target.id,
            name: target.name,
            state_code: target.state_code,
            district: target.district,
            city_town: target.city_town,
            category: target.category,
            dci_score: target.computed.dci_score,
            dci_saved: Math.round((dest.computed.dci_score - target.computed.dci_score) * 10) / 10,
            dec_peak_adr_inr: target.stay_economics.dec_peak_adr_inr,
            epass_required: target.epass_info.required,
            live_rank: target.live_rank,
          });
        }
      }
      swaps.sort((a, b) => a.dci_score - b.dci_score);
      dest.live_swaps = swaps.slice(0, 3);
    });

    state.scoredDestinations = items;
    syncCascadingDropdowns();
    applyFilters(false);
  }

  function syncCascadingDropdowns() {
    const all = state.scoredDestinations;
    const stCode = state.filters.stateCode;

    // 1. Populate Districts based on selected State
    const stateScoped = stCode === "ALL" ? all : all.filter((d) => d.state_code === stCode);
    const districts = Array.from(
      new Set(stateScoped.map((d) => (stCode === "ALL" ? `${d.district} (${d.state_code})` : d.district)))
    ).sort();

    const distSelect = document.getElementById("districtFilterSelect");
    const prevDist = state.filters.district;
    const validDistValues = new Set(["ALL", ...stateScoped.map((d) => d.district)]);
    if (!validDistValues.has(prevDist)) {
      state.filters.district = "ALL";
    }

    distSelect.innerHTML =
      `<option value="ALL">All Districts (${districts.length})</option>` +
      Array.from(new Set(stateScoped.map((d) => d.district)))
        .sort()
        .map((distName) => {
          const sample = stateScoped.find((x) => x.district === distName);
          const label = stCode === "ALL" && sample ? `${distName} (${sample.state_code})` : distName;
          return `<option value="${escapeHtml(distName)}" ${distName === state.filters.district ? "selected" : ""}>${escapeHtml(label)}</option>`;
        })
        .join("");

    // 2. Populate Cities/Towns based on selected State + District
    const distScoped =
      state.filters.district === "ALL"
        ? stateScoped
        : stateScoped.filter((d) => d.district === state.filters.district);

    const cities = Array.from(new Set(distScoped.map((d) => d.city_town))).sort();
    const citySelect = document.getElementById("cityFilterSelect");
    if (state.filters.cityTown !== "ALL" && !cities.includes(state.filters.cityTown)) {
      state.filters.cityTown = "ALL";
    }

    citySelect.innerHTML =
      `<option value="ALL">All Cities & Towns (${cities.length})</option>` +
      cities
        .map(
          (c) =>
            `<option value="${escapeHtml(c)}" ${c === state.filters.cityTown ? "selected" : ""}>${escapeHtml(c)}</option>`
        )
        .join("");

    renderQuickStateChips();
  }

  function renderQuickStateChips() {
    const chipBox = document.getElementById("quickStateChips");
    if (!chipBox) return;
    const countsByState = {};
    state.scoredDestinations.forEach((d) => {
      countsByState[d.state_code] = (countsByState[d.state_code] || 0) + 1;
    });

    const chips = [
      { code: "ALL", label: `All India (${state.scoredDestinations.length})` },
      ...(state.payload?.states_registry_preview || []).map((s) => ({
        code: s.code,
        label: `${s.code} (${countsByState[s.code] || s.clusters_count})`,
      })),
    ];

    chipBox.innerHTML = chips
      .map((c) => {
        const active = state.filters.stateCode === c.code;
        return `<button type="button" data-quick-state="${c.code}" class="px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
          active
            ? "bg-emerald-600 text-white shadow-sm"
            : "bg-slate-100 hover:bg-slate-200 text-slate-700"
        }">${escapeHtml(c.label)}</button>`;
      })
      .join("");

    chipBox.querySelectorAll("[data-quick-state]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectStateScope(btn.getAttribute("data-quick-state"));
      });
    });
  }

  function selectStateScope(stateCode, optionalDistrict = "ALL", optionalCity = "ALL") {
    state.filters.stateCode = stateCode;
    state.filters.district = optionalDistrict;
    state.filters.cityTown = optionalCity;

    // Auto-pick most relevant regional origin hub when switching states
    const defaultHubForState = {
      TN: "chennai",
      KL: "kochi",
      KA: "bengaluru",
      GA: "mumbai",
      HP: "delhi",
    };
    if (defaultHubForState[stateCode]) {
      state.filters.originHub = defaultHubForState[stateCode];
      document.getElementById("originHubSelect").value = state.filters.originHub;
    }

    document.getElementById("stateFilterSelect").value = stateCode;
    syncCascadingDropdowns();
    applyFilters(true);
  }

  function applyFilters(fitMapBounds = false) {
    const q = state.filters.search.trim().toLowerCase();
    const st = state.filters.stateCode;
    const dist = state.filters.district;
    const city = state.filters.cityTown;
    const cat = state.filters.category;
    const hub = state.filters.originHub;
    const tierFilter = state.filters.tier;

    const filtered = state.scoredDestinations.filter((d) => {
      if (st !== "ALL" && d.state_code !== st) return false;
      if (dist !== "ALL" && d.district !== dist) return false;
      if (city !== "ALL" && d.city_town !== city) return false;
      if (cat !== "ALL" && d.category !== cat) return false;

      const score = d.computed.dci_score;
      if (tierFilter === "serene" && score >= 30) return false;
      if (tierFilter === "under50" && score >= 50) return false;
      if (tierFilter === "no_epass" && d.epass_info.required) return false;
      if (tierFilter === "drive5" && (d.origin_hubs?.[hub]?.dec_drive_hrs ?? 99) > 5.5) return false;
      if (tierFilter === "gridlock" && score < 73) return false;

      if (q) {
        const hay = [
          d.name,
          d.state_name,
          d.state_code,
          d.district,
          d.city_town,
          d.region,
          d.category,
          ...(d.micro_locations || []),
          ...(d.highlights || []),
          ...(d.best_for || []),
          d.summary,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Assign scope-specific rank (1..N within current filter) alongside global rank
    filtered.forEach((d, i) => {
      d.scope_rank = i + 1;
    });

    state.filteredDestinations = filtered;

    updateBreadcrumbAndCounts();
    renderKPIs();
    renderStateSummaryCards();
    renderQuietSwapFinder();
    renderTop10AndWorst10();
    renderDistrictDirectory();
    renderMapMarkers(fitMapBounds);
    renderChart();
    renderDestinationCards();
  }

  function updateBreadcrumbAndCounts() {
    const parts = [];
    if (state.filters.stateCode === "ALL") {
      parts.push("All Active Indian States (TN • KL • KA • GA • HP)");
    } else {
      const stObj = (state.payload?.states_registry_preview || []).find((s) => s.code === state.filters.stateCode);
      parts.push(stObj ? `${stObj.name} (${stObj.code})` : state.filters.stateCode);
    }
    if (state.filters.district !== "ALL") parts.push(`${state.filters.district} District`);
    if (state.filters.cityTown !== "ALL") parts.push(state.filters.cityTown);
    if (state.filters.category !== "ALL") parts.push(state.filters.category);
    if (state.filters.search.trim()) parts.push(`Search: "${state.filters.search.trim()}"`);

    document.getElementById("activeBreadcrumb").textContent = `Scope: ${parts.join(" → ")}`;
    document.getElementById("resultsCountLabel").textContent = `Showing ${state.filteredDestinations.length} of ${state.scoredDestinations.length} clusters`;
    document.getElementById("navTabCount").textContent = String(state.filteredDestinations.length);
  }

  function renderKPIs() {
    const list = state.filteredDestinations.length ? state.filteredDestinations : state.scoredDestinations;
    if (!list.length) return;

    const districts = new Set(list.map((d) => `${d.state_code}:${d.district}`));
    const microCount = list.reduce((acc, d) => acc + (d.micro_locations?.length || 0), 0);
    const counts = { serene: 0, pleasant: 0, busy: 0, gridlock: 0 };
    const scores = list.map((d) => d.computed.dci_score);

    list.forEach((d) => {
      const tid = d.computed.tier.id;
      counts[tid] = (counts[tid] || 0) + 1;
    });

    const sortedScores = [...scores].sort((a, b) => a - b);
    const median = sortedScores[Math.floor(sortedScores.length / 2)];
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;

    document.getElementById("kpiCoverage").textContent = `${list.length} Clusters`;
    document.getElementById("kpiDistricts").textContent = `${districts.size} Districts • ${microCount} Spots`;
    document.getElementById("kpiSereneCount").textContent = `${counts.serene} Locations`;
    document.getElementById("kpiPleasantCount").textContent = `${counts.pleasant} Locations`;
    document.getElementById("kpiBusyCount").textContent = `${counts.busy} Locations`;
    document.getElementById("kpiGridlockCount").textContent = `${counts.gridlock} Locations`;

    const top = list[0];
    document.getElementById("kpiTopPickName").textContent = top.name;
    document.getElementById("kpiTopPickScore").textContent = `DCI ${top.computed.dci_score.toFixed(1)} • ${top.district} (${top.state_code})`;
    document.getElementById("summaryMeanBadge").textContent = `Scope Avg DCI: ${mean.toFixed(1)} • Median: ${median.toFixed(1)}`;
  }

  function renderStateSummaryCards() {
    const container = document.getElementById("stateSummaryCards");
    if (!container) return;

    const statesMeta = state.payload?.states_registry_preview || [];
    container.innerHTML = statesMeta
      .map((s) => {
        const items = state.scoredDestinations.filter((d) => d.state_code === s.code);
        if (!items.length) return "";
        const distCount = new Set(items.map((d) => d.district)).size;
        const avg = items.reduce((sum, x) => sum + x.computed.dci_score, 0) / items.length;
        const best = items[0];
        const worst = items[items.length - 1];
        const isSelected = state.filters.stateCode === s.code;

        return `
          <button
            type="button"
            data-card-state="${s.code}"
            class="text-left rounded-xl p-3.5 border transition ${
              isSelected
                ? "bg-slate-900 text-white border-slate-900 shadow-md"
                : "bg-slate-50 hover:bg-white text-slate-900 border-slate-200 hover:shadow-sm"
            }"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-sm">${escapeHtml(s.name)}</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-extrabold ${
                isSelected ? "bg-emerald-500 text-slate-950" : "bg-slate-200 text-slate-800"
              }">Avg DCI ${avg.toFixed(1)}</span>
            </div>
            <div class="text-[11px] ${isSelected ? "text-slate-300" : "text-slate-500"} mt-0.5">
              ${items.length} Clusters &bull; ${distCount}/${s.districts_total} Districts
            </div>
            <div class="mt-2 pt-2 border-t ${isSelected ? "border-slate-700" : "border-slate-200"} space-y-1 text-[11px]">
              <div class="truncate"><span class="font-bold text-emerald-500">Best:</span> ${escapeHtml(best.name.split(/[(&,]/)[0].trim())} (${best.computed.dci_score.toFixed(1)})</div>
              <div class="truncate"><span class="font-bold text-rose-500">Avoid:</span> ${escapeHtml(worst.name.split(/[(&,]/)[0].trim())} (${worst.computed.dci_score.toFixed(1)})</div>
            </div>
          </button>
        `;
      })
      .join("");

    container.querySelectorAll("[data-card-state]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-card-state");
        selectStateScope(state.filters.stateCode === code ? "ALL" : code);
      });
    });
  }

  function renderTop10AndWorst10() {
    const pool = state.filteredDestinations;
    const bestEl = document.getElementById("top10BestList");
    const worstEl = document.getElementById("worst10AvoidList");
    const subEl = document.getElementById("topWorstSubtitle");
    const hub = state.filters.originHub;
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Chennai";

    subEl.textContent = `Showing Top 10 Lowest-Chaos vs. Worst 10 Highest-Chaos locations across ${pool.length} matching destinations (Drive times from ${hubName}).`;

    if (!pool.length) {
      bestEl.innerHTML = `<div class="p-5 text-xs text-slate-500">No destinations match the active filter.</div>`;
      worstEl.innerHTML = `<div class="p-5 text-xs text-slate-500">No destinations match the active filter.</div>`;
      return;
    }

    const top10 = pool.slice(0, Math.min(10, pool.length));
    const worst10 = [...pool].sort((a, b) => b.computed.dci_score - a.computed.dci_score).slice(0, Math.min(10, pool.length));

    bestEl.innerHTML = top10
      .map((d, idx) => {
        const drive = d.origin_hubs?.[hub];
        return `
          <div class="p-3.5 hover:bg-emerald-50/40 flex items-center justify-between gap-3 transition">
            <div class="flex items-start gap-3 min-w-0">
              <div class="h-7 w-7 shrink-0 rounded-lg bg-emerald-100 text-emerald-900 font-extrabold text-xs flex items-center justify-center">
                #${idx + 1}
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" data-leader-open="${d.id}" class="text-left font-extrabold text-xs sm:text-sm text-slate-900 hover:text-emerald-700 truncate">
                    ${escapeHtml(d.name)}
                  </button>
                  <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">${escapeHtml(d.state_code)}</span>
                </div>
                <div class="text-[11px] text-slate-500">
                  ${escapeHtml(d.district)} District &bull; ${escapeHtml(d.city_town)} &bull; ${escapeHtml(d.category)}
                </div>
                <div class="text-[11px] text-slate-700 mt-0.5">
                  Stay: <strong>₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}</strong> (${d.stay_economics.surge_multiplier}x) &bull;
                  ${drive ? `${drive.dec_drive_hrs}h from ${escapeHtml(hubName)}` : ""} &bull;
                  ${d.epass_info.required ? "e-Pass Needed" : "No e-Pass"}
                </div>
              </div>
            </div>
            <div class="shrink-0 text-right">
              <span class="inline-block px-2.5 py-1 rounded-full text-white font-extrabold text-xs" style="background:${d.computed.tier.color}">
                DCI ${d.computed.dci_score.toFixed(1)}
              </span>
              <div class="text-[10px] text-slate-400 mt-0.5">Global #${d.live_rank}</div>
            </div>
          </div>
        `;
      })
      .join("");

    worstEl.innerHTML = worst10
      .map((d, idx) => {
        const swap = d.live_swaps?.[0];
        return `
          <div class="p-3.5 hover:bg-rose-50/40 flex items-center justify-between gap-3 transition">
            <div class="flex items-start gap-3 min-w-0">
              <div class="h-7 w-7 shrink-0 rounded-lg bg-rose-100 text-rose-900 font-extrabold text-xs flex items-center justify-center">
                #${idx + 1}
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" data-leader-open="${d.id}" class="text-left font-extrabold text-xs sm:text-sm text-slate-900 hover:text-rose-700 truncate">
                    ${escapeHtml(d.name)}
                  </button>
                  <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">${escapeHtml(d.state_code)}</span>
                </div>
                <div class="text-[11px] text-slate-500">
                  ${escapeHtml(d.district)} District &bull; ${escapeHtml(d.city_town)} &bull; Peak Tariff: <strong class="text-rose-700">₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")} (${d.stay_economics.surge_multiplier}x)</strong>
                </div>
                ${
                  swap
                    ? `<div class="text-[11px] text-emerald-700 font-semibold mt-0.5">
                        &rarr; Quiet Swap: <button type="button" data-leader-open="${swap.id}" class="underline font-bold">${escapeHtml(swap.name.split(/[(&,]/)[0].trim())}</button> (DCI ${swap.dci_score.toFixed(1)}, save ${swap.dci_saved.toFixed(1)} pts)
                      </div>`
                    : `<div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(d.epass_info.status_label)}</div>`
                }
              </div>
            </div>
            <div class="shrink-0 text-right">
              <span class="inline-block px-2.5 py-1 rounded-full text-white font-extrabold text-xs" style="background:${d.computed.tier.color}">
                DCI ${d.computed.dci_score.toFixed(1)}
              </span>
              <div class="text-[10px] text-slate-400 mt-0.5">Global #${d.live_rank}</div>
            </div>
          </div>
        `;
      })
      .join("");

    document.querySelectorAll("[data-leader-open]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-leader-open")));
    });
  }

  function renderDistrictDirectory() {
    const tbody = document.getElementById("districtDirectoryBody");
    if (!tbody) return;

    const stFilter = state.filters.stateCode;
    const subQuery = state.filters.districtTableQuery.trim().toLowerCase();
    const basePool =
      stFilter === "ALL"
        ? state.scoredDestinations
        : state.scoredDestinations.filter((d) => d.state_code === stFilter);

    const groups = {};
    basePool.forEach((d) => {
      const key = `${d.state_code}::${d.district}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(d);
    });

    let rows = Object.values(groups).map((items) => {
      items.sort((a, b) => a.computed.dci_score - b.computed.dci_score);
      const avg = items.reduce((s, x) => s + x.computed.dci_score, 0) / items.length;
      const cities = Array.from(new Set(items.map((x) => x.city_town)));
      const microSpots = Array.from(new Set(items.flatMap((x) => x.micro_locations || [])));
      return {
        state_code: items[0].state_code,
        state_name: items[0].state_name,
        district: items[0].district,
        cities,
        microSpots,
        avgDci: Math.round(avg * 10) / 10,
        best: items[0],
        clustersCount: items.length,
      };
    });

    if (subQuery) {
      rows = rows.filter((r) => {
        const hay = `${r.state_name} ${r.state_code} ${r.district} ${r.cities.join(" ")} ${r.microSpots.join(" ")} ${r.best.name}`.toLowerCase();
        return hay.includes(subQuery);
      });
    }

    rows.sort((a, b) => a.avgDci - b.avgDci || a.district.localeCompare(b.district));

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-500">No matching districts, cities, or micro-locations found.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((r) => {
        const tier = classifyTier(r.avgDci);
        return `
          <tr class="hover:bg-slate-50 transition">
            <td class="py-2.5 px-3 font-bold text-slate-700 whitespace-nowrap">${escapeHtml(r.state_name)} (${escapeHtml(r.state_code)})</td>
            <td class="py-2.5 px-3 font-extrabold text-slate-900 whitespace-nowrap">
              ${escapeHtml(r.district)}
              <span class="text-[10px] text-slate-400 font-normal">(${r.clustersCount})</span>
            </td>
            <td class="py-2.5 px-3 text-slate-700">${escapeHtml(r.cities.join(", "))}</td>
            <td class="py-2.5 px-3 whitespace-nowrap">
              <span class="px-2 py-0.5 rounded-full text-white font-extrabold text-[11px]" style="background:${tier.color}">
                ${r.avgDci.toFixed(1)}
              </span>
            </td>
            <td class="py-2.5 px-3">
              <button type="button" data-dir-spot="${r.best.id}" class="text-left font-bold text-emerald-700 hover:underline">
                ${escapeHtml(r.best.name.split(/[(&,]/)[0].trim())} (${r.best.computed.dci_score.toFixed(1)})
              </button>
            </td>
            <td class="py-2.5 px-3">
              <div class="flex flex-wrap gap-1">
                ${r.microSpots
                  .slice(0, 5)
                  .map(
                    (sp) =>
                      `<button type="button" data-micro-query="${escapeHtml(sp)}" class="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 text-[10px] font-medium transition">${escapeHtml(sp)}</button>`
                  )
                  .join("")}
              </div>
            </td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <button
                type="button"
                data-drill-district="${escapeHtml(r.district)}"
                data-drill-state="${escapeHtml(r.state_code)}"
                class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px]"
              >
                Filter District
              </button>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-dir-spot]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-dir-spot")));
    });

    tbody.querySelectorAll("[data-micro-query]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.getAttribute("data-micro-query");
        state.filters.search = q;
        document.getElementById("omniSearchInput").value = q;
        document.getElementById("clearOmniSearchBtn").classList.remove("hidden");
        applyFilters(true);
        document.getElementById("sectionAllCards").scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll("[data-drill-district]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectStateScope(
          btn.getAttribute("data-drill-state"),
          btn.getAttribute("data-drill-district"),
          "ALL"
        );
        document.getElementById("sectionAllCards").scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  function renderOmniSuggestions(query) {
    const box = document.getElementById("omniSuggestions");
    const q = query.trim().toLowerCase();
    if (!q) {
      box.classList.add("hidden");
      return;
    }

    const suggestions = [];

    // 1. State matches
    (state.payload?.states_registry_preview || []).forEach((s) => {
      if (s.name.toLowerCase().includes(q) || s.code.toLowerCase() === q) {
        suggestions.push({
          type: "State",
          badge: "bg-indigo-100 text-indigo-800",
          title: `${s.name} (${s.code})`,
          sub: `Filter all ${s.clusters_count} clusters in ${s.name}`,
          action: () => selectStateScope(s.code),
        });
      }
    });

    // 2. District matches
    const seenDistricts = new Set();
    state.scoredDestinations.forEach((d) => {
      const key = `${d.state_code}:${d.district}`;
      if (!seenDistricts.has(key) && d.district.toLowerCase().includes(q)) {
        seenDistricts.add(key);
        suggestions.push({
          type: "District",
          badge: "bg-sky-100 text-sky-800",
          title: `${d.district} District, ${d.state_name}`,
          sub: `Base City: ${d.city_town}`,
          action: () => selectStateScope(d.state_code, d.district),
        });
      }
    });

    // 3. City / Destination / Micro-location matches
    state.scoredDestinations.forEach((d) => {
      const matchedMicro = (d.micro_locations || []).find((m) => m.toLowerCase().includes(q));
      const nameMatch = d.name.toLowerCase().includes(q) || d.city_town.toLowerCase().includes(q);
      if (nameMatch || matchedMicro) {
        suggestions.push({
          type: matchedMicro && !nameMatch ? "Spot" : "Destination",
          badge:
            d.computed.dci_score < 35
              ? "bg-emerald-100 text-emerald-800"
              : d.computed.dci_score >= 73
              ? "bg-rose-100 text-rose-800"
              : "bg-amber-100 text-amber-800",
          title: matchedMicro && !nameMatch ? `${matchedMicro} → ${d.name}` : d.name,
          sub: `DCI ${d.computed.dci_score.toFixed(1)} • ${d.city_town}, ${d.district} (${d.state_code})`,
          action: () => openDetailModal(d.id),
        });
      }
    });

    if (!suggestions.length) {
      box.innerHTML = `<div class="p-3 text-xs text-slate-500">No direct match for "${escapeHtml(query)}" — press Enter to search full descriptions.</div>`;
      box.classList.remove("hidden");
      return;
    }

    const topItems = suggestions.slice(0, 10);
    box.innerHTML = topItems
      .map(
        (item, idx) => `
        <button
          type="button"
          data-sug-idx="${idx}"
          class="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-2 border-b border-slate-100 last:border-none"
        >
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(item.title)}</div>
            <div class="text-[11px] text-slate-500 truncate">${escapeHtml(item.sub)}</div>
          </div>
          <span class="shrink-0 px-2 py-0.5 rounded font-bold text-[10px] ${item.badge}">${item.type}</span>
        </button>
      `
      )
      .join("");

    box.classList.remove("hidden");
    box.querySelectorAll("[data-sug-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-sug-idx"));
        box.classList.add("hidden");
        topItems[idx]?.action();
      });
    });
  }

  function renderWeightSliders() {
    const container = document.getElementById("weightSlidersGrid");
    const total = COMPONENT_META.reduce((s, m) => s + (Number(state.weights[m.key]) || 0), 0);

    container.innerHTML = COMPONENT_META.map((m) => {
      const val = state.weights[m.key];
      const pct = total > 0 ? Math.round((val / total) * 100) : m.defaultWeight;
      return `
        <div class="bg-slate-50 rounded-xl p-3 border border-slate-200">
          <div class="flex items-center justify-between text-xs font-bold text-slate-800 mb-1.5">
            <span>${escapeHtml(m.label)}</span>
            <span id="weightPct_${m.key}" class="text-emerald-700">${pct}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="50"
            step="1"
            value="${val}"
            data-weight-key="${m.key}"
            class="weight-slider"
          />
        </div>
      `;
    }).join("");

    container.querySelectorAll("input[data-weight-key]").forEach((input) => {
      input.addEventListener("input", (e) => {
        const key = e.target.getAttribute("data-weight-key");
        state.weights[key] = Number(e.target.value);
        const sum = COMPONENT_META.reduce((s, m) => s + (Number(state.weights[m.key]) || 0), 0);
        COMPONENT_META.forEach((m) => {
          const el = document.getElementById(`weightPct_${m.key}`);
          if (el) {
            el.textContent = `${sum > 0 ? Math.round((state.weights[m.key] / sum) * 100) : m.defaultWeight}%`;
          }
        });
        recomputeScoresAndRank();
      });
    });
  }

  function renderQuietSwapFinder() {
    const select = document.getElementById("crowdedSpotSelect");
    const container = document.getElementById("quietSwapCardsContainer");
    const scopePool =
      state.filters.stateCode === "ALL"
        ? state.scoredDestinations
        : state.scoredDestinations.filter((d) => d.state_code === state.filters.stateCode);

    const crowdedList = [...scopePool]
      .filter((d) => d.computed.dci_score >= 52)
      .sort((a, b) => b.computed.dci_score - a.computed.dci_score);

    if (!crowdedList.length) {
      select.innerHTML = `<option>All spots in current scope are low chaos!</option>`;
      container.innerHTML = "";
      return;
    }

    if (!crowdedList.some((d) => d.id === state.selectedCrowdedId)) {
      state.selectedCrowdedId = crowdedList[0].id;
    }

    select.innerHTML = crowdedList
      .map(
        (d) =>
          `<option value="${d.id}" ${d.id === state.selectedCrowdedId ? "selected" : ""}>
            Avoid DCI ${d.computed.dci_score.toFixed(1)} — ${escapeHtml(d.name)} (${escapeHtml(d.state_code)})
          </option>`
      )
      .join("");

    const chosen = crowdedList.find((d) => d.id === state.selectedCrowdedId) || crowdedList[0];
    const swaps = chosen.live_swaps || [];

    if (!swaps.length) {
      container.innerHTML = `<div class="text-xs text-slate-300">Select a high-chaos spot above to inspect calm alternatives.</div>`;
      return;
    }

    container.innerHTML = swaps
      .map(
        (sw) => `
        <div class="bg-slate-800/85 hover:bg-slate-800 border border-slate-700 rounded-xl p-2.5 flex items-center justify-between gap-2 transition">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold text-[11px]">DCI ${sw.dci_score.toFixed(1)}</span>
              <span class="text-[11px] text-emerald-400 font-semibold">(-${sw.dci_saved.toFixed(1)} chaos pts)</span>
            </div>
            <div class="text-xs sm:text-sm font-bold text-white truncate mt-0.5">${escapeHtml(sw.name)}</div>
            <div class="text-[11px] text-slate-300">${escapeHtml(sw.city_town)}, ${escapeHtml(sw.district)} (${sw.state_code}) • ~₹${sw.dec_peak_adr_inr.toLocaleString("en-IN")}/nt</div>
          </div>
          <button
            type="button"
            data-focus-id="${sw.id}"
            class="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
          >
            Inspect
          </button>
        </div>
      `
      )
      .join("");

    container.querySelectorAll("button[data-focus-id]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-focus-id")));
    });
  }

  function initMap() {
    if (state.map || typeof L === "undefined") return;
    state.map = L.map("radarMap", { scrollWheelZoom: false }).setView([15.8, 77.2], 5);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; CARTO',
      maxZoom: 18,
    }).addTo(state.map);
    state.markersLayer = L.layerGroup().addTo(state.map);
  }

  function renderMapMarkers(fitBounds = false) {
    if (!state.map || !state.markersLayer) return;
    state.markersLayer.clearLayers();
    state.markerById = {};

    const hub = state.filters.originHub;
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Chennai";
    const coords = [];

    state.filteredDestinations.forEach((d) => {
      const score = d.computed.dci_score;
      const color = d.computed.tier.color;
      const hubDrive = d.origin_hubs?.[hub];
      coords.push([d.coordinates.lat, d.coordinates.lon]);

      const marker = L.circleMarker([d.coordinates.lat, d.coordinates.lon], {
        radius: score >= 75 ? 8.5 : 7.5,
        fillColor: color,
        color: "#0f172a",
        weight: 1.4,
        opacity: 0.9,
        fillOpacity: 0.88,
      });

      const swapHint =
        d.live_swaps && d.live_swaps.length
          ? `<div class="mt-1.5 pt-1.5 border-t border-slate-200 text-[11px] text-emerald-700 font-semibold">Quiet Swap: ${escapeHtml(d.live_swaps[0].name)} (DCI ${d.live_swaps[0].dci_score.toFixed(1)})</div>`
          : "";

      marker.bindPopup(`
        <div class="text-xs space-y-1 min-w-[220px]">
          <div class="flex items-center justify-between gap-2">
            <span class="font-extrabold text-slate-900">#${d.scope_rank} (${escapeHtml(d.state_code)})</span>
            <span class="px-2 py-0.5 rounded-full font-bold text-white" style="background:${color}">DCI ${score.toFixed(1)}</span>
          </div>
          <div class="font-bold text-sm text-slate-900">${escapeHtml(d.name)}</div>
          <div class="text-slate-500">${escapeHtml(d.city_town)} • ${escapeHtml(d.district)} District, ${escapeHtml(d.state_name)}</div>
          <div class="text-slate-700">From ${escapeHtml(hubName)}: <strong>${hubDrive ? hubDrive.dec_drive_hrs + "h" : "—"}</strong> (${hubDrive ? hubDrive.distance_km + " km" : ""})</div>
          <div class="text-slate-700">Dec Peak Stay: <strong>₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}</strong> (${d.stay_economics.surge_multiplier}x)</div>
          <div class="text-slate-700">Weather: ${escapeHtml(d.weather_live.condition_label)} (${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C)</div>
          ${swapHint}
        </div>
      `);

      marker.addTo(state.markersLayer);
      state.markerById[d.id] = marker;
    });

    if (fitBounds && coords.length > 0) {
      if (coords.length === 1) {
        state.map.setView(coords[0], 10, { animate: true });
      } else {
        state.map.fitBounds(coords, { padding: [26, 26], maxZoom: 10 });
      }
    }
  }

  function renderChart() {
    if (typeof Chart === "undefined") return;
    const canvas = document.getElementById("dciSpectrumChart");
    if (!canvas) return;

    const pool = state.filteredDestinations.length >= 4 ? state.filteredDestinations : state.scoredDestinations;
    if (!pool.length) return;

    const best = pool.slice(0, Math.min(5, pool.length));
    const worst = pool.length > 5 ? pool.slice(-Math.min(5, pool.length - 5)) : [];
    const sample = [...best, ...worst];

    const labels = sample.map(
      (d) => `${d.state_code}: ${d.name.split(/[(&,]/)[0].trim().slice(0, 17)}`
    );
    const values = sample.map((d) => d.computed.dci_score);
    const colors = sample.map((d) => d.computed.tier.color);

    if (state.chart) {
      state.chart.data.labels = labels;
      state.chart.data.datasets[0].data = values;
      state.chart.data.datasets[0].backgroundColor = colors;
      state.chart.update();
      return;
    }

    state.chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "December Chaos Index (0=Best, 100=Avoid)",
            data: values,
            backgroundColor: colors,
            borderRadius: 5,
            barThickness: 12,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` DCI ${ctx.parsed.x.toFixed(1)} / 100`,
            },
          },
        },
        scales: {
          x: { min: 0, max: 100, grid: { color: "#f1f5f9" }, ticks: { font: { size: 10 } } },
          y: { grid: { display: false }, ticks: { font: { size: 10, weight: "600" }, color: "#1e293b" } },
        },
      },
    });
  }

  function renderComponentMiniBars(comps) {
    return COMPONENT_META.map((m) => {
      const val = Math.round(comps[m.key]);
      const barColor =
        val < 30 ? "bg-emerald-500" : val < 50 ? "bg-sky-500" : val < 73 ? "bg-amber-500" : "bg-rose-500";
      return `
        <div>
          <div class="flex justify-between text-[10px] font-semibold text-slate-600 mb-0.5">
            <span>${m.short}</span>
            <span>${val}</span>
          </div>
          <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div class="${barColor} h-full rounded-full" style="width:${val}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderDestinationCards() {
    const grid = document.getElementById("destinationsGrid");
    const list = state.filteredDestinations;
    const hub = state.filters.originHub;
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Chennai";

    if (!list.length) {
      grid.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <div class="text-base font-bold text-slate-800">No destinations match your current filters</div>
          <p class="text-xs text-slate-500">Click "Reset All Filters" above to view all 96 destinations across 5 states.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = list
      .map((d) => {
        const score = d.computed.dci_score;
        const tier = d.computed.tier;
        const hubInfo = d.origin_hubs?.[hub];
        const isCompared = state.compareIds.includes(d.id);

        const microChips = (d.micro_locations || [])
          .slice(0, 4)
          .map(
            (loc) =>
              `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">${escapeHtml(loc)}</span>`
          )
          .join("");

        const advisoryBlock = d.live_advisory
          ? `<div class="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900 font-medium">
              <strong>Live Advisory:</strong> ${escapeHtml(d.live_advisory)}
            </div>`
          : "";

        const quietSwapBlock =
          score >= 50 && d.live_swaps?.length
            ? `<div class="rounded-xl bg-emerald-50/90 border border-emerald-200 p-2.5">
                <div class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 mb-1">Recommended Quiet Swaps</div>
                <div class="flex flex-wrap gap-1.5">
                  ${d.live_swaps
                    .map(
                      (sw) => `
                    <button type="button" data-open-detail="${sw.id}" class="text-left px-2 py-1 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-[11px] font-semibold text-emerald-950 transition">
                      ${escapeHtml(sw.name.split(/[(&,]/)[0].trim())} <span class="font-extrabold text-emerald-700">(DCI ${sw.dci_score.toFixed(1)})</span>
                    </button>`
                    )
                    .join("")}
                </div>
              </div>`
            : `<div class="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-2 text-[11px] text-slate-700">
                <strong class="text-slate-900">Insider Tip:</strong> ${escapeHtml(d.insider_tip)}
              </div>`;

        return `
          <article class="dest-card bg-white rounded-2xl border ${score >= 73 ? "border-rose-200" : score < 30 ? "border-emerald-200" : "border-slate-200"} p-4 flex flex-col justify-between gap-3 shadow-sm">
            <div class="space-y-2.5">
              <!-- Top Rank & DCI Gauge Row -->
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5 mb-1">
                    <span class="px-2 py-0.5 rounded-md bg-slate-900 text-white font-extrabold text-[11px]">#${d.scope_rank}</span>
                    <span class="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold text-[10px]">${escapeHtml(d.state_name)} (${escapeHtml(d.state_code)} #${d.live_state_rank})</span>
                    <span class="px-2 py-0.5 rounded-md text-[11px] font-bold" style="background:${tier.badge_bg || "#f1f5f9"};color:${tier.badge_text || tier.color}">
                      ${escapeHtml(tier.label)}
                    </span>
                    ${
                      d.epass_info.required
                        ? `<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">Pass/Quota</span>`
                        : `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold text-[10px]">No e-Pass</span>`
                    }
                  </div>
                  <h3 class="text-base font-extrabold text-slate-900 leading-snug">${escapeHtml(d.name)}</h3>
                  <div class="text-xs text-slate-500 font-medium mt-0.5">
                    <strong>${escapeHtml(d.city_town)}</strong> &bull; ${escapeHtml(d.district)} District &bull; ${escapeHtml(d.category)}
                  </div>
                </div>

                <div class="shrink-0 text-center">
                  <div class="dci-gauge text-white" style="background:${tier.color}">
                    ${score.toFixed(1)}
                  </div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">DCI / 100</div>
                </div>
              </div>

              <!-- Micro-locations row -->
              <div class="flex flex-wrap gap-1">${microChips}</div>

              <!-- Summary -->
              <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(d.summary)}</p>

              <!-- Key Metrics Strip (Drive, Tariff, Weather) -->
              <div class="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-100 text-xs">
                <div>
                  <div class="text-[10px] text-slate-500 font-semibold">From ${escapeHtml(hubName)}</div>
                  <div class="font-bold text-slate-900">${hubInfo ? `${hubInfo.dec_drive_hrs} hrs` : "—"}</div>
                  <div class="text-[10px] text-slate-500">${hubInfo ? `${hubInfo.distance_km} km` : ""}</div>
                </div>
                <div>
                  <div class="text-[10px] text-slate-500 font-semibold">Dec 24–31 Stay</div>
                  <div class="font-bold text-slate-900">₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}</div>
                  <div class="text-[10px] ${d.stay_economics.surge_multiplier >= 2.2 ? "text-rose-600 font-bold" : "text-emerald-700 font-semibold"}">
                    ${d.stay_economics.surge_multiplier}x (${d.stay_economics.est_occupancy_pct}% full)
                  </div>
                </div>
                <div>
                  <div class="text-[10px] text-slate-500 font-semibold">Live Weather</div>
                  <div class="font-bold text-slate-900">${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C</div>
                  <div class="text-[10px] text-slate-500 truncate" title="${escapeHtml(d.weather_live.condition_label)}">${escapeHtml(d.weather_live.condition_label)}</div>
                </div>
              </div>

              <!-- 6-Factor Mini Progress Bars -->
              <div class="grid grid-cols-3 gap-x-3 gap-y-2 pt-0.5">
                ${renderComponentMiniBars(d.computed.components)}
              </div>

              ${advisoryBlock}
              ${quietSwapBlock}
            </div>

            <!-- Card Footer Actions -->
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  data-open-detail="${d.id}"
                  class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs"
                >
                  Full Radar Brief
                </button>
                <button
                  type="button"
                  data-pan-map="${d.id}"
                  class="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs"
                >
                  Map Pin
                </button>
              </div>

              <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-compare-toggle="${d.id}"
                  ${isCompared ? "checked" : ""}
                  class="rounded border-slate-300 text-slate-900 focus:ring-0"
                />
                <span>Compare</span>
              </label>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-open-detail]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-open-detail")));
    });

    grid.querySelectorAll("[data-pan-map]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pan-map");
        const dest = state.scoredDestinations.find((x) => x.id === id);
        if (dest && state.map) {
          activateViewTab("overview", false);
          document.getElementById("radarMap").scrollIntoView({ behavior: "smooth", block: "center" });
          state.map.setView([dest.coordinates.lat, dest.coordinates.lon], 10, { animate: true });
          state.markerById[id]?.openPopup();
        }
      });
    });

    grid.querySelectorAll("[data-compare-toggle]").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        toggleCompare(e.target.getAttribute("data-compare-toggle"), e.target.checked);
      });
    });
  }

  function toggleCompare(id, checked) {
    if (checked) {
      if (state.compareIds.length >= 3) state.compareIds.shift();
      if (!state.compareIds.includes(id)) state.compareIds.push(id);
    } else {
      state.compareIds = state.compareIds.filter((x) => x !== id);
    }
    renderCompareTray();
    renderDestinationCards();
  }

  function renderCompareTray() {
    const tray = document.getElementById("compareTray");
    const pills = document.getElementById("comparePills");
    if (!state.compareIds.length) {
      tray.classList.add("hidden");
      return;
    }
    tray.classList.remove("hidden");
    pills.innerHTML = state.compareIds
      .map((id) => {
        const d = state.scoredDestinations.find((x) => x.id === id);
        if (!d) return "";
        return `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 border border-slate-600 text-xs font-semibold">
            <span>${escapeHtml(d.state_code)}: ${escapeHtml(d.name.split(/[(&,]/)[0].trim())} (DCI ${d.computed.dci_score.toFixed(1)})</span>
            <button type="button" data-remove-compare="${d.id}" class="text-slate-400 hover:text-white font-bold">&times;</button>
          </span>
        `;
      })
      .join("");

    pills.querySelectorAll("[data-remove-compare]").forEach((btn) => {
      btn.addEventListener("click", () => toggleCompare(btn.getAttribute("data-remove-compare"), false));
    });
  }

  function openDetailModal(destId) {
    const d = state.scoredDestinations.find((x) => x.id === destId);
    if (!d) return;

    const modal = document.getElementById("detailModal");
    const body = document.getElementById("modalBodyContent");
    const tier = d.computed.tier;

    const hubsRows = Object.entries(state.payload?.weights_config?.origin_hubs || {})
      .map(([hid, hcfg]) => {
        const info = d.origin_hubs?.[hid];
        if (!info) return "";
        return `
          <tr class="border-b border-slate-100">
            <td class="py-1.5 font-semibold text-slate-800">${escapeHtml(hcfg.name)}</td>
            <td class="py-1.5 text-slate-600">${info.distance_km} km</td>
            <td class="py-1.5 text-slate-600">${info.normal_drive_hrs} hrs</td>
            <td class="py-1.5 font-bold text-slate-900">${info.dec_drive_hrs} hrs (+${info.delay_mins}m)</td>
          </tr>
        `;
      })
      .join("");

    const swapsHtml =
      d.live_swaps && d.live_swaps.length
        ? `<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <h4 class="text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">Smart Quiet Swaps for ${escapeHtml(d.name)}</h4>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              ${d.live_swaps
                .map(
                  (sw) => `
                <button type="button" data-modal-jump="${sw.id}" class="text-left bg-white hover:bg-emerald-100/60 p-3 rounded-xl border border-emerald-300 transition">
                  <div class="text-xs font-extrabold text-emerald-700">DCI ${sw.dci_score.toFixed(1)} (-${sw.dci_saved.toFixed(1)} pts)</div>
                  <div class="text-sm font-bold text-slate-900 mt-0.5">${escapeHtml(sw.name)}</div>
                  <div class="text-[11px] text-slate-600 mt-0.5">${escapeHtml(sw.city_town)}, ${escapeHtml(sw.district)} (${sw.state_code}) • ₹${sw.dec_peak_adr_inr.toLocaleString("en-IN")}/nt</div>
                </button>`
                )
                .join("")}
            </div>
          </div>`
        : "";

    body.innerHTML = `
      <div class="space-y-5 pt-2">
        <div class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div class="flex flex-wrap items-center gap-2 mb-1">
              <span class="px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-extrabold text-xs">All-India Rank #${d.live_rank} of ${state.scoredDestinations.length}</span>
              <span class="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-900 font-bold text-xs">${escapeHtml(d.state_name)} Rank #${d.live_state_rank}</span>
              <span class="px-2.5 py-0.5 rounded-md text-xs font-bold text-white" style="background:${tier.color}">${escapeHtml(tier.label)}</span>
            </div>
            <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900">${escapeHtml(d.name)}</h2>
            <p class="text-xs sm:text-sm text-slate-600 mt-0.5">
              <strong>City/Town:</strong> ${escapeHtml(d.city_town)} &bull;
              <strong>District:</strong> ${escapeHtml(d.district)} &bull;
              <strong>State:</strong> ${escapeHtml(d.state_name)} &bull;
              ${escapeHtml(d.category)} (${d.elevation_m}m)
            </p>
            <div class="flex flex-wrap gap-1.5 mt-2">
              ${(d.micro_locations || [])
                .map((m) => `<span class="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700">${escapeHtml(m)}</span>`)
                .join("")}
            </div>
          </div>
          <div class="text-right">
            <div class="text-3xl font-extrabold" style="color:${tier.color}">DCI ${d.computed.dci_score.toFixed(1)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(d.epass_info.status_label)}</div>
          </div>
        </div>

        <div class="rounded-xl p-3.5 text-xs sm:text-sm font-semibold" style="background:${tier.badge_bg || "#f8fafc"};color:${tier.badge_text || "#0f172a"}">
          Verdict: ${escapeHtml(tier.recommendation)}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-700">December Chaos Index 6-Factor Breakdown</h3>
            ${COMPONENT_META.map((m) => {
              const val = d.computed.components[m.key];
              const contrib = d.computed.weighted[m.key];
              return `
                <div>
                  <div class="flex justify-between text-xs font-semibold text-slate-800 mb-0.5">
                    <span>${escapeHtml(m.label)}</span>
                    <span>${val.toFixed(1)} / 100 <span class="text-slate-400">(+${contrib.toFixed(1)} DCI)</span></span>
                  </div>
                  <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div class="h-full rounded-full" style="width:${val}%;background:${classifyTier(val).color}"></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5 text-xs">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-700">Dec 24–31 Logistics &amp; Live Open-Meteo Forecast</h3>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Normal Nightly Tariff:</span>
              <span class="font-bold text-slate-900">₹${d.stay_economics.normal_adr_inr.toLocaleString("en-IN")}</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Dec 24–31 Peak Tariff:</span>
              <span class="font-bold text-slate-900">₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")} (${d.stay_economics.surge_multiplier}x surge)</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Est. Hotel Occupancy:</span>
              <span class="font-bold text-slate-900">${d.stay_economics.est_occupancy_pct}% (${escapeHtml(d.stay_economics.availability_status)})</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Nearest Railhead:</span>
              <span class="font-semibold text-slate-900">${escapeHtml(d.transit_live.nearest_rail)}</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Rail &amp; Bus Squeeze:</span>
              <span class="font-semibold text-slate-900">${escapeHtml(d.transit_live.rail_status_summary)} • Bus ${d.transit_live.omnibus_fare_multiplier}x</span>
            </div>
            <div class="flex justify-between py-1">
              <span class="text-slate-500">Open-Meteo Weather:</span>
              <span class="font-semibold text-slate-900">${escapeHtml(d.weather_live.condition_label)} (${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C, Fog: ${escapeHtml(d.weather_live.fog_risk)})</span>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-xl p-4 border border-slate-200">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-2">Holiday Road-Trip Matrix Across 8 Indian Metro Gateways</h3>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-1.5">Origin Gateway</th>
                  <th class="py-1.5">Est. Highway Distance</th>
                  <th class="py-1.5">Off-Peak Drive</th>
                  <th class="py-1.5">Dec 24–31 Holiday Drive</th>
                </tr>
              </thead>
              <tbody>${hubsRows}</tbody>
            </table>
          </div>
        </div>

        <div class="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-950 space-y-1">
          <div><strong>Local Tactical Tip:</strong> ${escapeHtml(d.insider_tip)}</div>
          ${d.live_advisory ? `<div><strong>Live Corridor Advisory:</strong> ${escapeHtml(d.live_advisory)}</div>` : ""}
        </div>

        ${swapsHtml}
      </div>
    `;

    body.querySelectorAll("[data-modal-jump]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-modal-jump")));
    });

    modal.classList.remove("hidden");
  }

  function openCompareModal() {
    const selected = state.compareIds
      .map((id) => state.scoredDestinations.find((d) => d.id === id))
      .filter(Boolean);
    if (!selected.length) return;

    const modal = document.getElementById("detailModal");
    const body = document.getElementById("modalBodyContent");
    const hub = state.filters.originHub;
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Chennai";

    const rows = [
      { label: "All-India & State Rank", fn: (d) => `India #${d.live_rank} • ${escapeHtml(d.state_code)} #${d.live_state_rank}` },
      { label: "December Chaos Index", fn: (d) => `<strong style="color:${d.computed.tier.color}">DCI ${d.computed.dci_score.toFixed(1)}</strong> (${escapeHtml(d.computed.tier.label)})` },
      { label: "State, District & City", fn: (d) => `${escapeHtml(d.state_name)} • ${escapeHtml(d.district)} • ${escapeHtml(d.city_town)}` },
      { label: "Key Spots Covered", fn: (d) => escapeHtml((d.micro_locations || []).join(", ")) },
      { label: "E-Pass / Quota Rule", fn: (d) => escapeHtml(d.epass_info.status_label) },
      { label: `Dec Drive from ${hubName}`, fn: (d) => `${d.origin_hubs?.[hub]?.dec_drive_hrs ?? "—"} hrs (${d.origin_hubs?.[hub]?.distance_km ?? "—"} km)` },
      { label: "Dec 24–31 Peak Stay", fn: (d) => `₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}/nt (${d.stay_economics.surge_multiplier}x)` },
      { label: "Crowd / Traffic / Hotel", fn: (d) => `${Math.round(d.computed.components.crowd_pressure)} / ${Math.round(d.computed.components.highway_gridlock)} / ${Math.round(d.computed.components.hotel_surge)}` },
      { label: "Live Open-Meteo Weather", fn: (d) => `${escapeHtml(d.weather_live.condition_label)} (${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C)` },
      { label: "Tactical Tip", fn: (d) => escapeHtml(d.insider_tip) },
    ];

    body.innerHTML = `
      <div class="space-y-4 pt-2">
        <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">Side-by-Side Multi-State Escape Comparison</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b-2 border-slate-200">
                <th class="py-2 pr-3 text-slate-500 w-1/4">Dimension</th>
                ${selected.map((d) => `<th class="py-2 px-3 text-sm font-extrabold text-slate-900">${escapeHtml(d.name)}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr class="border-b border-slate-100">
                  <td class="py-2.5 pr-3 font-bold text-slate-600">${escapeHtml(r.label)}</td>
                  ${selected.map((d) => `<td class="py-2.5 px-3 text-slate-800">${r.fn(d)}</td>`).join("")}
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    modal.classList.remove("hidden");
  }

  function exportFilteredCsv() {
    const hub = state.filters.originHub;
    const headers = [
      "Scope_Rank",
      "All_India_Rank",
      "State",
      "District",
      "City_Town",
      "Destination_Cluster",
      "Micro_Locations",
      "Category",
      "DCI_Score",
      "Chaos_Tier",
      "EPass_Status",
      "Dec_Peak_ADR_INR",
      "Hotel_Surge_Multiplier",
      `Drive_From_${hub}_Hrs`,
      "Weather_Forecast",
      "Top_Quiet_Swap",
    ];
    const lines = [headers.join(",")];
    state.filteredDestinations.forEach((d) => {
      const topSwap = d.live_swaps?.[0]
        ? `${d.live_swaps[0].name} (DCI ${d.live_swaps[0].dci_score})`
        : "Already Low Chaos";
      const vals = [
        d.scope_rank,
        d.live_rank,
        `"${d.state_name}"`,
        `"${d.district}"`,
        `"${d.city_town.replace(/"/g, '""')}"`,
        `"${d.name.replace(/"/g, '""')}"`,
        `"${(d.micro_locations || []).join("; ").replace(/"/g, '""')}"`,
        `"${d.category}"`,
        d.computed.dci_score.toFixed(1),
        `"${d.computed.tier.label}"`,
        `"${d.epass_info.status_label.replace(/"/g, '""')}"`,
        d.stay_economics.dec_peak_adr_inr,
        d.stay_economics.surge_multiplier,
        d.origin_hubs?.[hub]?.dec_drive_hrs ?? "",
        `"${d.weather_live.condition_label} (${d.weather_live.temp_min_c}-${d.weather_live.temp_max_c}C)"`,
        `"${topSwap.replace(/"/g, '""')}"`,
      ];
      lines.push(vals.join(","));
    });

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `decescape_radar_${state.filters.stateCode.toLowerCase()}_rankings.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadManualOverridesJson() {
    const mergedDoc = {
      updated_at: new Date().toISOString(),
      global_banner: state.payload?.global_banner || "",
      overrides: state.localOverrides,
    };
    const blob = new Blob([JSON.stringify(mergedDoc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "manual_overrides.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function activateViewTab(tabId, scrollToTarget = true) {
    document.querySelectorAll("[data-view-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-view-tab") === tabId);
    });
    const mapSectionIds = {
      overview: "sectionOverview",
      "top-worst": "sectionTopWorst",
      hierarchy: "sectionHierarchy",
      "all-cards": "sectionAllCards",
    };
    const targetEl = document.getElementById(mapSectionIds[tabId]);
    if (scrollToTarget && targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function bindUIEvents() {
    // Section navigation tabs
    document.querySelectorAll("[data-view-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activateViewTab(btn.getAttribute("data-view-tab"), true);
      });
    });

    document.getElementById("toggleTunerBtn").addEventListener("click", () => {
      document.getElementById("weightTunerPanel").classList.toggle("hidden");
    });

    document.getElementById("toggleAdminBtn").addEventListener("click", () => {
      document.getElementById("adminPanel").classList.toggle("hidden");
    });

    document.getElementById("resetWeightsBtn").addEventListener("click", () => {
      COMPONENT_META.forEach((m) => {
        state.weights[m.key] = m.defaultWeight;
      });
      renderWeightSliders();
      recomputeScoresAndRank();
    });

    // Global Omni-Search with live autocomplete
    const omniInput = document.getElementById("omniSearchInput");
    const clearOmniBtn = document.getElementById("clearOmniSearchBtn");
    const sugBox = document.getElementById("omniSuggestions");

    omniInput.addEventListener("input", (e) => {
      const val = e.target.value;
      state.filters.search = val;
      clearOmniBtn.classList.toggle("hidden", !val);
      renderOmniSuggestions(val);
      applyFilters(false);
    });

    omniInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || e.key === "Enter") {
        sugBox.classList.add("hidden");
      }
    });

    document.addEventListener("click", (e) => {
      if (!omniInput.contains(e.target) && !sugBox.contains(e.target)) {
        sugBox.classList.add("hidden");
      }
    });

    clearOmniBtn.addEventListener("click", () => {
      omniInput.value = "";
      state.filters.search = "";
      clearOmniBtn.classList.add("hidden");
      sugBox.classList.add("hidden");
      applyFilters(true);
    });

    // Cascading Hierarchy Filters
    document.getElementById("stateFilterSelect").addEventListener("change", (e) => {
      selectStateScope(e.target.value, "ALL", "ALL");
    });

    document.getElementById("districtFilterSelect").addEventListener("change", (e) => {
      state.filters.district = e.target.value;
      state.filters.cityTown = "ALL";
      syncCascadingDropdowns();
      applyFilters(true);
    });

    document.getElementById("cityFilterSelect").addEventListener("change", (e) => {
      state.filters.cityTown = e.target.value;
      applyFilters(true);
    });

    document.getElementById("categorySelect").addEventListener("change", (e) => {
      state.filters.category = e.target.value;
      applyFilters(true);
    });

    document.getElementById("originHubSelect").addEventListener("change", (e) => {
      state.filters.originHub = e.target.value;
      applyFilters(false);
    });

    document.getElementById("tierSelect").addEventListener("change", (e) => {
      state.filters.tier = e.target.value;
      applyFilters(true);
    });

    document.getElementById("districtTableSearch").addEventListener("input", (e) => {
      state.filters.districtTableQuery = e.target.value;
      renderDistrictDirectory();
    });

    document.getElementById("resetFiltersBtn").addEventListener("click", () => {
      state.filters = {
        search: "",
        stateCode: "ALL",
        district: "ALL",
        cityTown: "ALL",
        category: "ALL",
        originHub: "chennai",
        tier: "ALL",
        districtTableQuery: "",
      };
      omniInput.value = "";
      clearOmniBtn.classList.add("hidden");
      document.getElementById("stateFilterSelect").value = "ALL";
      document.getElementById("categorySelect").value = "ALL";
      document.getElementById("originHubSelect").value = "chennai";
      document.getElementById("tierSelect").value = "ALL";
      document.getElementById("districtTableSearch").value = "";
      syncCascadingDropdowns();
      applyFilters(true);
    });

    document.getElementById("crowdedSpotSelect").addEventListener("change", (e) => {
      state.selectedCrowdedId = e.target.value;
      renderQuietSwapFinder();
    });

    document.getElementById("exportCsvBtn").addEventListener("click", exportFilteredCsv);
    document.getElementById("openCompareModalBtn").addEventListener("click", openCompareModal);
    document.getElementById("clearCompareBtn").addEventListener("click", () => {
      state.compareIds = [];
      renderCompareTray();
      renderDestinationCards();
    });

    document.getElementById("closeModalBtn").addEventListener("click", () => {
      document.getElementById("detailModal").classList.add("hidden");
    });
    document.getElementById("detailModal").addEventListener("click", (e) => {
      if (e.target.id === "detailModal") {
        document.getElementById("detailModal").classList.add("hidden");
      }
    });

    // Admin Override form
    document.getElementById("adminOverrideForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = document.getElementById("adminDestSelect").value;
      const cDelta = Number(document.getElementById("adminCrowdDelta").value) || 0;
      const gDelta = Number(document.getElementById("adminGridlockDelta").value) || 0;
      const adv = document.getElementById("adminAdvisoryInput").value.trim();

      state.localOverrides[id] = {
        crowd_pressure_delta: cDelta,
        highway_gridlock_delta: gDelta,
        advisory: adv,
      };
      saveLocalOverrides();
      recomputeScoresAndRank();
    });

    document.getElementById("downloadOverridesBtn").addEventListener("click", downloadManualOverridesJson);
    document.getElementById("clearLocalOverridesBtn").addEventListener("click", () => {
      state.localOverrides = {};
      saveLocalOverrides();
      recomputeScoresAndRank();
    });
  }

  async function loadPortalData() {
    if (window.__DECESCAPE_INLINE_DATA__) {
      return window.__DECESCAPE_INLINE_DATA__;
    }
    const candidateUrls = [
      "./data/india_all_live.json",
      "../data/output/india_all_live.json",
      "./data/tamil_nadu_live.json",
    ];
    for (const url of candidateUrls) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) return await res.json();
      } catch {}
    }
    throw new Error("Could not load india_all_live.json. Run `python etl/pipeline.py` first.");
  }

  async function bootstrap() {
    loadLocalOverrides();
    bindUIEvents();

    try {
      const payload = await loadPortalData();
      state.payload = payload;
      state.rawDestinations = payload.destinations || [];

      document.getElementById("bannerText").textContent =
        payload.global_banner || "Dec 24–31 Multi-State Peak Holiday Window Active";
      const genDate = payload.generated_at ? new Date(payload.generated_at) : null;
      document.getElementById("lastUpdatedLabel").textContent = genDate
        ? `Updated: ${genDate.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
        : `Updated: ${payload.generated_at}`;

      const wxMode = payload.connector_health?.weather_openmeteo?.mode || "open_meteo";
      document.getElementById("weatherSourceBadge").textContent =
        wxMode === "live_open_meteo" ? "Live Open-Meteo Forecast" : "Calibrated Winter Climatology";

      // Populate State Selector
      const stateSelect = document.getElementById("stateFilterSelect");
      const statesList = payload.states_registry_preview || [];
      stateSelect.innerHTML =
        `<option value="ALL">All Active States (${statesList.length} States • ${state.rawDestinations.length} Clusters)</option>` +
        statesList
          .map(
            (s) =>
              `<option value="${s.code}">${escapeHtml(s.name)} (${s.clusters_count} Clusters • ${s.districts_covered}/${s.districts_total} Districts)</option>`
          )
          .join("");

      // Populate Categories
      const categories = Array.from(new Set(state.rawDestinations.map((d) => d.category))).sort();
      const catSelect = document.getElementById("categorySelect");
      catSelect.innerHTML =
        `<option value="ALL">All Landscapes (${categories.length})</option>` +
        categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");

      // Populate Admin Destination dropdown
      const adminSelect = document.getElementById("adminDestSelect");
      adminSelect.innerHTML = [...state.rawDestinations]
        .sort((a, b) => a.state_code.localeCompare(b.state_code) || a.name.localeCompare(b.name))
        .map((d) => `<option value="${d.id}">[${d.state_code}] ${escapeHtml(d.name)} (${escapeHtml(d.district)})</option>`)
        .join("");

      initMap();
      renderWeightSliders();
      recomputeScoresAndRank();
    } catch (err) {
      document.getElementById("destinationsGrid").innerHTML = `
        <div class="col-span-full bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-6 text-sm">
          <strong>Data Load Error:</strong> ${escapeHtml(err.message)}
        </div>
      `;
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
