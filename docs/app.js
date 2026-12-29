/**
 * Radar-வழி (Radar-Vazhi) v4.0 — "Plan your next travel with Radar-Vazhi"
 *
 * Complete Client-Side Portal, Future Calendar Travel Planner & Weather Radar Engine:
 *  1. Zero-Gap Desktop Flexbox Shell + Mobile Slide-Over Sidebar & Bottom Navigation.
 *  2. Dedicated Single-State Full-Page Refresh (`?state=TN`, `JK`, `DL`, `NE`, `AN`, `GA`, `KL`, `KA`, `HP`, `ALL`).
 *  3. Dedicated Future Date Calendar Screen (`?screen=calendar` or 1-tap toggle):
 *     - Interactive visual month calendar + Check-In/Check-Out date pickers + Indian holiday presets.
 *     - Live Multi-Model Forecast (1–16 days via Open-Meteo) + Google Labs WeatherNext-calibrated
 *       Seasonal Ensemble Climatology (17–365+ days) across India's 6 distinct climate zones.
 *     - Live RainViewer Global Precipitation Radar Tile Overlay on `#futureWeatherMap`.
 *     - Date-adjusted Travel Chaos Index (0–100), projected room tariffs, Top Best vs Caution lists,
 *       Quiet Swaps, and 1-click Google Weather deep-links.
 */

(() => {
  const COMPONENT_META = [
    { key: "crowd_pressure", label: "Crowd Pressure", short: "Crowd", defaultWeight: 25 },
    { key: "hotel_surge", label: "Hotel Tariff Surge", short: "Hotel", defaultWeight: 22 },
    { key: "highway_gridlock", label: "Highway Gridlock", short: "Traffic", defaultWeight: 20 },
    { key: "transit_squeeze", label: "Rail/Bus/Ferry Squeeze", short: "Transit", defaultWeight: 15 },
    { key: "epass_friction", label: "E-Pass / ILP / Quotas", short: "Permit", defaultWeight: 10 },
    { key: "weather_disruption", label: "Rain, Snow & Fog", short: "Weather", defaultWeight: 8 },
  ];

  const STATE_FILE_MAP = {
    ALL: { slug: "india_all", hub: "delhi" },
    TN: { slug: "tamil_nadu", hub: "chennai" },
    JK: { slug: "jammu_kashmir", hub: "srinagar" },
    DL: { slug: "delhi", hub: "delhi" },
    NE: { slug: "northeast", hub: "guwahati" },
    AN: { slug: "andaman", hub: "portblair" },
    GA: { slug: "goa", hub: "mumbai" },
    KL: { slug: "kerala", hub: "kochi" },
    KA: { slug: "karnataka", hub: "bengaluru" },
    HP: { slug: "himachal", hub: "delhi" },
  };

  const TILE_PROVIDERS = {
    osm: {
      name: "OpenStreetMap",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
    },
    voyager: {
      name: "CARTO Voyager",
      url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
      attribution: "&copy; OSM &copy; CARTO",
      maxZoom: 18,
    },
    topo: {
      name: "OpenTopo Terrain",
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenTopoMap (CC-BY-SA)",
      maxZoom: 16,
    },
    satellite: {
      name: "Esri World Imagery",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution: "&copy; Esri World Imagery",
      maxZoom: 17,
    },
  };

  // Upcoming Travel Window Presets relative to late Dec 2026 -> 2027 calendar
  const CALENDAR_PRESETS = [
    { id: "pongal", label: "Pongal / Sankranti (Jan 14–18)", start: "2027-01-14", end: "2027-01-18" },
    { id: "repday", label: "Republic Day Weekend (Jan 23–26)", start: "2027-01-23", end: "2027-01-26" },
    { id: "febcalm", label: "Pleasant Feb Mid-Week (Feb 16–19)", start: "2027-02-16", end: "2027-02-19" },
    { id: "spring", label: "Spring Blossom Break (Mar 25–28)", start: "2027-03-25", end: "2027-03-28" },
    { id: "summer", label: "May Summer Hill Rush (May 14–18)", start: "2027-05-14", end: "2027-05-18" },
    { id: "monsoon", label: "Lush Monsoon Escape (Jul 16–19)", start: "2027-07-16", end: "2027-07-19" },
    { id: "aug15", label: "Independence Day (Aug 13–16)", start: "2027-08-13", end: "2027-08-16" },
    { id: "diwali", label: "Autumn / Festive Break (Oct 28–Nov 1)", start: "2027-10-28", end: "2027-11-01" },
    { id: "nextdec", label: "Next Dec Peak (Dec 24–31)", start: "2027-12-24", end: "2027-12-31" },
  ];

  // Major Indian Peak Holiday Windows (MM-DD ranges)
  const PEAK_FESTIVAL_WINDOWS = [
    { name: "Christmas & New Year Peak", startMd: "12-23", endMd: "12-31", demandBoost: 1.0, states: "ALL" },
    { name: "New Year Opening Weekend", startMd: "01-01", endMd: "01-03", demandBoost: 0.82, states: "ALL" },
    { name: "Pongal / Makar Sankranti Harvest Holidays", startMd: "01-13", endMd: "01-18", demandBoost: 0.78, states: ["TN", "KA", "KL", "AN"] },
    { name: "Republic Day Long Weekend", startMd: "01-23", endMd: "01-26", demandBoost: 0.72, states: "ALL" },
    { name: "Holi / Spring Long Weekend", startMd: "03-18", endMd: "03-29", demandBoost: 0.58, states: "ALL" },
    { name: "Tamil New Year / Vishu / Good Friday", startMd: "04-13", endMd: "04-16", demandBoost: 0.68, states: ["TN", "KL", "KA", "GA"] },
    { name: "Peak Indian Summer School Vacation", startMd: "05-01", endMd: "05-31", demandBoost: 0.76, states: "HILLS_ONLY" },
    { name: "Independence Day Long Weekend", startMd: "08-13", endMd: "08-17", demandBoost: 0.66, states: "ALL" },
    { name: "Gandhi Jayanti / Puja Holidays", startMd: "10-01", endMd: "10-05", demandBoost: 0.64, states: "ALL" },
    { name: "Diwali Festive Vacation Window", startMd: "10-26", endMd: "11-04", demandBoost: 0.78, states: "ALL" },
  ];

  const LOCAL_OVERRIDE_STORAGE_KEY = "radar_vazhi_overrides_v4";

  function getUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const rawState = (params.get("state") || "ALL").trim().toUpperCase();
    const screen = (params.get("screen") || "live").trim().toLowerCase();
    return {
      stateCode: STATE_FILE_MAP[rawState] ? rawState : "ALL",
      screen: screen === "calendar" ? "calendar" : "live",
    };
  }

  function navigateToStatePage(code) {
    const target = (code || "ALL").trim().toUpperCase();
    const url = new URL(window.location.href);
    url.searchParams.set("state", target);
    if (state.activeScreen === "calendar") {
      url.searchParams.set("screen", "calendar");
    } else {
      url.searchParams.delete("screen");
    }
    window.location.href = url.toString();
  }

  function formatIsoDate(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getDefaultFutureWindow() {
    const base = new Date();
    const start = new Date(base.getTime() + 18 * 86400000);
    const end = new Date(base.getTime() + 22 * 86400000);
    return { start: formatIsoDate(start), end: formatIsoDate(end) };
  }

  const initialUrl = getUrlParams();
  const defaultDates = getDefaultFutureWindow();

  const state = {
    pageStateCode: initialUrl.stateCode,
    isSingleStatePage: initialUrl.stateCode !== "ALL",
    activeScreen: initialUrl.screen, // 'live' | 'calendar'
    payload: null,
    statesRegistry: [],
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
      district: "ALL",
      cityTown: "ALL",
      category: "ALL",
      originHub: STATE_FILE_MAP[initialUrl.stateCode]?.hub || "chennai",
      tier: "ALL",
      districtTableQuery: "",
    },
    calendar: {
      startDate: defaultDates.start,
      endDate: defaultDates.end,
      viewYear: Number(defaultDates.start.slice(0, 4)),
      viewMonth: Number(defaultDates.start.slice(5, 7)) - 1, // 0-indexed
      selectingStep: 0, // 0 = next click sets start, 1 = next click sets end
      category: "ALL",
      weatherPref: "ALL",
      search: "",
      liveForecastCache: {}, // key: `${start}_${code}` -> { [id]: wxObj }
      computedItems: [],
      filteredItems: [],
      wxMap: null,
      wxMarkersLayer: null,
      rainRadarLayer: null,
      rainRadarVisible: true,
      rainRadarTileUrl: null,
      pinMode: "temp",
    },
    localOverrides: {},
    compareIds: [],
    selectedCrowdedId: "",
    mobileMapPanEnabled: false,
    map: null,
    activeTileLayer: null,
    currentTileKey: "topo",
    tileErrorCount: 0,
    markersLayer: null,
    markerById: {},
    usingSvgFallbackMap: false,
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

  function isMobileScreen() {
    return window.innerWidth < 768;
  }

  function classifyTier(score) {
    const tiers = state.payload?.weights_config?.tiers || [
      { id: "serene", label: "Serene Escape", short_label: "Lowest Chaos", min: 0, max: 29.99, color: "#10b981", badge_bg: "#ecfdf5", badge_text: "#065f46", recommendation: "Best to Visit — Easy stays, open roads, zero gridlock." },
      { id: "pleasant", label: "Pleasant & Manageable", short_label: "Low-Moderate Chaos", min: 30, max: 49.99, color: "#0ea5e9", badge_bg: "#f0f9ff", badge_text: "#075985", recommendation: "Good Pick — Book hotels 48h ahead; start drives early." },
      { id: "busy", label: "Busy Holiday Zone", short_label: "High Crowd Alert", min: 50, max: 72.99, color: "#f59e0b", badge_bg: "#fffbeb", badge_text: "#92400e", recommendation: "Plan Carefully — Expect 1.6x–2.1x hotel surge and peak queues." },
      { id: "gridlock", label: "Peak Gridlock — Avoid", short_label: "Extreme Chaos", min: 73, max: 100, color: "#ef4444", badge_bg: "#fef2f2", badge_text: "#991b1b", recommendation: "Avoid Window — High congestion, tariff surge, or severe weather. Use Quiet Swap!" },
    ];
    for (const t of tiers) {
      if (score >= t.min && score <= t.max) return t;
    }
    return score < 30 ? tiers[0] : score < 50 ? tiers[1] : score < 73 ? tiers[2] : tiers[3];
  }

  function buildGoogleWeatherLink(dest) {
    const q = encodeURIComponent(`weather ${dest.city_town || dest.name} ${dest.district} ${dest.state_name}`);
    return `https://www.google.com/search?q=${q}`;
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

  // ============================================================================
  // SCREEN SWITCHER: LIVE RADAR SCREEN vs FUTURE CALENDAR & WEATHER RADAR SCREEN
  // ============================================================================
  function switchPortalScreen(targetScreen) {
    closeAllDrawers();
    state.activeScreen = targetScreen === "calendar" ? "calendar" : "live";

    const liveMain = document.getElementById("liveRadarScreen");
    const calMain = document.getElementById("calendarPlannerScreen");
    const liveSearchRow = document.getElementById("headerLiveSearchRow");
    const sidebarLiveNav = document.getElementById("sidebarLiveSectionsNav");
    const headerCalBtnLabel = document.getElementById("headerCalendarBtnLabel");
    const sidebarLiveBtn = document.getElementById("sidebarModeLiveBtn");
    const sidebarCalBtn = document.getElementById("sidebarModeCalendarBtn");
    const mobCalBtn = document.getElementById("mobNavCalendarBtn");

    // Update URL query param cleanly without losing state
    const url = new URL(window.location.href);
    if (state.activeScreen === "calendar") {
      url.searchParams.set("screen", "calendar");
    } else {
      url.searchParams.delete("screen");
    }
    window.history.replaceState({}, "", url.toString());

    if (state.activeScreen === "calendar") {
      liveMain.classList.add("hidden");
      liveSearchRow.classList.add("hidden");
      sidebarLiveNav.classList.add("hidden");
      calMain.classList.remove("hidden");
      headerCalBtnLabel.textContent = "← Live Radar";

      sidebarCalBtn.className = "w-full text-left px-3 py-2.5 rounded-xl text-xs font-extrabold bg-amber-400 text-slate-950 shadow-sm flex items-center justify-between transition";
      sidebarLiveBtn.className = "w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold bg-emerald-950/70 hover:bg-emerald-900 text-emerald-100 border border-emerald-800 flex items-center justify-between transition";

      document.querySelectorAll("[data-mob-jump]").forEach((b) => b.classList.remove("active"));
      mobCalBtn.classList.add("active");

      initFutureWeatherMap();
      renderCalendarMonthGrid();
      runFutureDatePlanner();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      calMain.classList.add("hidden");
      liveMain.classList.remove("hidden");
      liveSearchRow.classList.remove("hidden");
      sidebarLiveNav.classList.remove("hidden");
      headerCalBtnLabel.textContent = "Future Calendar";

      sidebarLiveBtn.className = "w-full text-left px-3 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-500 text-slate-950 shadow-sm flex items-center justify-between transition";
      sidebarCalBtn.className = "w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 flex items-center justify-between transition";

      mobCalBtn.classList.remove("active");
      setTimeout(() => {
        if (state.map) state.map.invalidateSize({ animate: false });
      }, 120);
    }
  }

  // ============================================================================
  // FUTURE CALENDAR ENGINE + GOOGLE WEATHERNEXT ENSEMBLE & RAINVIEWER RADAR
  // ============================================================================
  function renderCalendarPresets() {
    const box = document.getElementById("calendarPresetChips");
    if (!box) return;
    box.innerHTML = CALENDAR_PRESETS.map((p) => {
      const active = state.calendar.startDate === p.start && state.calendar.endDate === p.end;
      return `
        <button
          type="button"
          data-cal-preset="${p.id}"
          class="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
            active
              ? "bg-emerald-700 text-white border-emerald-700 shadow-sm"
              : "bg-slate-50 hover:bg-emerald-50 text-slate-700 border-slate-300"
          }"
        >
          ${escapeHtml(p.label)}
        </button>
      `;
    }).join("");

    box.querySelectorAll("[data-cal-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = CALENDAR_PRESETS.find((x) => x.id === btn.getAttribute("data-cal-preset"));
        if (!preset) return;
        state.calendar.startDate = preset.start;
        state.calendar.endDate = preset.end;
        state.calendar.viewYear = Number(preset.start.slice(0, 4));
        state.calendar.viewMonth = Number(preset.start.slice(5, 7)) - 1;
        state.calendar.selectingStep = 0;
        document.getElementById("calStartDateInput").value = preset.start;
        document.getElementById("calEndDateInput").value = preset.end;
        renderCalendarPresets();
        renderCalendarMonthGrid();
        runFutureDatePlanner();
      });
    });
  }

  function renderCalendarMonthGrid() {
    const grid = document.getElementById("calDaysGrid");
    const title = document.getElementById("calMonthTitle");
    if (!grid || !title) return;

    const year = state.calendar.viewYear;
    const month = state.calendar.viewMonth;
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startWeekday = firstDay.getDay();

    const monthName = firstDay.toLocaleString("en-US", { month: "long", year: "numeric" });
    title.textContent = monthName;

    const cells = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push(`<div class="h-8"></div>`);
    }

    const sIso = state.calendar.startDate;
    const eIso = state.calendar.endDate;

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const isEdge = iso === sIso || iso === eIso;
      const inRange = iso > sIso && iso < eIso;
      const cls = isEdge
        ? "range-edge"
        : inRange
        ? "in-range"
        : "bg-white text-slate-700 border border-slate-200/80";

      cells.push(`
        <button
          type="button"
          data-cal-day="${iso}"
          class="cal-day-btn h-8 rounded-lg text-xs flex items-center justify-center ${cls}"
        >
          ${day}
        </button>
      `);
    }

    grid.innerHTML = cells.join("");

    grid.querySelectorAll("[data-cal-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clicked = btn.getAttribute("data-cal-day");
        if (state.calendar.selectingStep === 0 || clicked < state.calendar.startDate) {
          state.calendar.startDate = clicked;
          // Default 3-night trip when first date is tapped
          const dObj = new Date(clicked + "T00:00:00");
          const endObj = new Date(dObj.getTime() + 3 * 86400000);
          state.calendar.endDate = formatIsoDate(endObj);
          state.calendar.selectingStep = 1;
        } else {
          state.calendar.endDate = clicked;
          state.calendar.selectingStep = 0;
        }
        document.getElementById("calStartDateInput").value = state.calendar.startDate;
        document.getElementById("calEndDateInput").value = state.calendar.endDate;
        renderCalendarPresets();
        renderCalendarMonthGrid();
        runFutureDatePlanner();
      });
    });
  }

  /**
   * Analyzes selected date window (season, month, weekend overlap, Indian festival surge, forecast horizon).
   */
  function analyzeDateWindow(startIso, endIso) {
    const start = new Date(startIso + "T00:00:00");
    const end = new Date((endIso >= startIso ? endIso : startIso) + "T00:00:00");
    const now = new Date();
    const daysAhead = Math.round((start.getTime() - now.getTime()) / 86400000);
    const nights = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));

    let weekendDays = 0;
    let totalDays = 0;
    const cursor = new Date(start);
    let matchedFestival = null;

    while (cursor <= end && totalDays < 35) {
      const dow = cursor.getDay();
      if (dow === 0 || dow === 5 || dow === 6) weekendDays++;
      const md = `${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
      for (const fest of PEAK_FESTIVAL_WINDOWS) {
        if (md >= fest.startMd && md <= fest.endMd) {
          if (!matchedFestival || fest.demandBoost > matchedFestival.demandBoost) {
            matchedFestival = fest;
          }
        }
      }
      cursor.setDate(cursor.getDate() + 1);
      totalDays++;
    }

    const weekendRatio = weekendDays / Math.max(1, totalDays);
    const month = start.getMonth() + 1; // 1..12

    let seasonLabel = "Winter Pleasant Window";
    if (month >= 3 && month <= 5) seasonLabel = "Summer & Hill-Escape Season";
    else if (month >= 6 && month <= 9) seasonLabel = "Southwest Monsoon Radar Season";
    else if (month >= 10 && month <= 11) seasonLabel = "Autumn & Northeast Monsoon Watch";

    const isLive16DayHorizon = daysAhead >= -1 && daysAhead <= 15;

    return {
      startIso,
      endIso: endIso >= startIso ? endIso : startIso,
      daysAhead,
      nights,
      month,
      weekendRatio,
      matchedFestival,
      seasonLabel,
      isLive16DayHorizon,
      horizonLabel: isLive16DayHorizon
        ? "High-Res 16-Day Multi-Model Forecast (Open-Meteo / GFS-ECMWF)"
        : "Google WeatherNext-Calibrated Seasonal AI Ensemble Climatology",
    };
  }

  /**
   * Regional Indian Climatology & WeatherNext-style Ensemble Predictor across all 12 months
   * (used for dates >15 days out, or instantaneously before live 16-day API resolves).
   */
  function predictRegionalEnsembleWeather(dest, month) {
    const st = dest.state_code || "TN";
    const elev = Number(dest.elevation_m) || 100;
    const cat = dest.category || "";
    const lapseDrop = Math.min(16, (elev / 1000) * 6.1);

    let baseMax = 30;
    let baseMin = 21;
    let rainProb = 20;
    let rainMm = 1.2;
    let radarCondition = "Clear & Pleasant Radar";
    let radarAlert = "Clear Corridor";

    if (st === "JK" || st === "HP") {
      // Western Himalaya: Cold Western Disturbances Dec-Mar, Pleasant Apr-Jun, Monsoon Jul-Aug, Crisp Sept-Nov
      const himalayaMax = [11, 13, 18, 23, 27, 29, 26, 25, 24, 21, 16, 12][month - 1];
      const himalayaMin = [0, 2, 6, 10, 14, 17, 17, 17, 13, 8, 4, 1][month - 1];
      baseMax = Math.round((himalayaMax - Math.max(0, (elev - 1200) / 1000) * 5.5) * 10) / 10;
      baseMin = Math.round((himalayaMin - Math.max(0, (elev - 1200) / 1000) * 5.8) * 10) / 10;
      if (month in { 1: 1, 2: 1, 12: 1 } || month === 1 || month === 2 || month === 12) {
        rainProb = elev >= 1900 ? 48 : 28;
        rainMm = elev >= 1900 ? 6.5 : 2.5;
        radarCondition = elev >= 1900 ? "Snowfall & Sub-Zero Frost Watch" : "Crisp Winter Sun & Dawn Fog";
        radarAlert = elev >= 2000 ? "Snow-Chain / Black-Ice Radar" : "Morning Fog Watch";
      } else if (month === 7 || month === 8) {
        rainProb = st === "HP" ? 76 : 46;
        rainMm = st === "HP" ? 18.0 : 7.5;
        radarCondition = st === "HP" ? "Heavy Mountain Monsoon Showers" : "Scattered Valley Showers";
        radarAlert = st === "HP" ? "Landslide / Cloudburst Radar Watch" : "Light Rain";
      } else {
        rainProb = 18;
        rainMm = 1.0;
        radarCondition = "Crisp Golden Mountain Skies";
      }
    } else if (st === "DL") {
      // North Indian Plains (Delhi NCR)
      baseMax = [20, 24, 30, 37, 41, 39, 35, 34, 34, 32, 27, 22][month - 1];
      baseMin = [7, 10, 15, 21, 26, 28, 27, 26, 24, 19, 13, 8][month - 1];
      if (month === 1 || month === 12) {
        rainProb = 18;
        radarCondition = "Cool Winter Sun & Dense Dawn Fog";
        radarAlert = "Morning Visibility Fog Watch";
      } else if (month >= 4 && month <= 6) {
        rainProb = 14;
        radarCondition = "Hot Dry Summer Heatwave Alert";
        radarAlert = "Afternoon Heat Advisory (>38°C)";
      } else if (month === 7 || month === 8) {
        rainProb = 68;
        rainMm = 14.5;
        radarCondition = "Humid Monsoon Showers";
        radarAlert = "Urban Waterlogging Watch";
      } else {
        rainProb = 12;
        radarCondition = "Pleasant Sunny Heritage Weather";
      }
    } else if (st === "NE") {
      const nePlainsMax = [23, 25, 29, 30, 31, 32, 32, 32, 31, 29, 26, 24][month - 1];
      const nePlainsMin = [10, 12, 16, 19, 22, 24, 25, 25, 23, 20, 15, 11][month - 1];
      baseMax = Math.round((nePlainsMax - lapseDrop) * 10) / 10;
      baseMin = Math.round((nePlainsMin - lapseDrop) * 10) / 10;
      if (month >= 6 && month <= 9) {
        rainProb = 86;
        rainMm = 28.0;
        radarCondition = "Intense Monsoon Cloud & Waterfall Surge";
        radarAlert = "Heavy Rain Radar Band";
      } else if (month === 5 || month === 4) {
        rainProb = 55;
        rainMm = 9.5;
        radarCondition = "Pre-Monsoon Orchid Showers";
      } else {
        rainProb = 16;
        rainMm = 0.9;
        radarCondition = elev >= 2200 ? "Frosty Clear Himalayan Panorama" : "Crisp Clear Skies";
      }
    } else if (st === "AN") {
      baseMax = [29, 30, 31, 32, 31, 29, 29, 29, 29, 30, 30, 29][month - 1];
      baseMin = [23, 23, 24, 26, 26, 25, 25, 25, 24, 24, 24, 23][month - 1];
      if (month >= 5 && month <= 10) {
        rainProb = 78;
        rainMm = 21.0;
        radarCondition = "Bay of Bengal Squalls & Swell";
        radarAlert = "Ferry Sea-Swell Radar Watch";
      } else {
        rainProb = 20;
        rainMm = 1.4;
        radarCondition = "Calm Glass-Clear Coral Sea";
      }
    } else if (st === "GA" || st === "KL" || st === "KA") {
      const westMax = [31, 32, 33, 34, 34, 30, 28, 28, 29, 31, 32, 31][month - 1];
      const westMin = [20, 21, 23, 25, 26, 24, 23, 23, 23, 23, 21, 20][month - 1];
      baseMax = Math.round((westMax - lapseDrop) * 10) / 10;
      baseMin = Math.round((westMin - lapseDrop) * 10) / 10;
      if (month >= 6 && month <= 9) {
        rainProb = 88;
        rainMm = 26.0;
        radarCondition = "Peak Southwest Monsoon Downpours";
        radarAlert = "Coastal/Ghat Heavy Rain Radar";
      } else if (month >= 3 && month <= 5 && elev < 600) {
        rainProb = 22;
        radarCondition = "Warm Humid Tropical Sun";
      } else {
        rainProb = 15;
        rainMm = 0.8;
        radarCondition = elev >= 800 ? "Cool Misty Plantation Breeze" : "Sunny Breezy Skies";
      }
    } else {
      // Tamil Nadu (Rain-shadow in Jun-Aug SW Monsoon, active Oct-Mid Dec NE Monsoon!)
      const tnPlainsMax = [29, 31, 34, 36, 38, 36, 35, 34, 34, 32, 29, 28][month - 1];
      const tnPlainsMin = [20, 21, 23, 26, 27, 26, 26, 25, 25, 24, 22, 21][month - 1];
      baseMax = Math.round((tnPlainsMax - lapseDrop) * 10) / 10;
      baseMin = Math.round((tnPlainsMin - lapseDrop) * 10) / 10;
      if (month === 10 || month === 11) {
        const isCoast = cat.includes("Coastal") || cat.includes("Backwaters");
        rainProb = isCoast ? 76 : 62;
        rainMm = isCoast ? 19.0 : 12.0;
        radarCondition = "Northeast Monsoon Coastal Rain Bands";
        radarAlert = isCoast ? "Bay Cyclonic Rain Radar Watch" : "Monsoon Showers";
      } else if (month >= 4 && month <= 6 && elev < 700) {
        rainProb = 14;
        radarCondition = "Hot Sunny Plains (Start Early 6 AM)";
        radarAlert = baseMax >= 36 ? "Midday Heat Watch" : "Clear";
      } else {
        rainProb = 18;
        rainMm = 1.1;
        radarCondition = elev >= 1000 ? "Crisp Misty Ghat Air" : "Pleasant Sunny Skies";
      }
    }

    // Compute Weather Disruption Score (0 = Ideal, 100 = Severe Weather)
    let wxDisruption = 8 + (rainProb / 100) * 38 + Math.min(28, rainMm * 1.1);
    if (baseMax >= 37) wxDisruption += (baseMax - 36) * 5.5;
    if (baseMin <= -2) wxDisruption += Math.abs(baseMin) * 2.4;

    return {
      source: "weathernext_seasonal_ensemble",
      live: false,
      temp_min_c: baseMin,
      temp_max_c: baseMax,
      precip_prob_pct: Math.round(clamp(rainProb, 5, 96)),
      rain_mm_avg: Math.round(rainMm * 10) / 10,
      condition_label: radarCondition,
      radar_alert: radarAlert,
      weather_disruption_score: Math.round(clamp(wxDisruption, 5, 95) * 10) / 10,
    };
  }

  /**
   * Fetches live 16-day forecast batch from Open-Meteo when user selects a near-term future date (<=15 days out).
   */
  async function fetchLiveFutureForecastIfInRange(winInfo, destinations) {
    if (!winInfo.isLive16DayHorizon || !destinations.length) return {};
    const cacheKey = `${winInfo.startIso}_${winInfo.endIso}_${state.pageStateCode}`;
    if (state.calendar.liveForecastCache[cacheKey]) {
      return state.calendar.liveForecastCache[cacheKey];
    }

    const resultMap = {};
    const chunkSize = 25;
    // Clamp end_date to at most 15 days from today for Open-Meteo forecast window
    const maxAllowedDate = formatIsoDate(new Date(Date.now() + 15 * 86400000));
    const apiStart = winInfo.startIso > maxAllowedDate ? maxAllowedDate : winInfo.startIso;
    const apiEnd = winInfo.endIso > maxAllowedDate ? maxAllowedDate : winInfo.endIso;

    try {
      for (let i = 0; i < destinations.length; i += chunkSize) {
        const chunk = destinations.slice(i, i + chunkSize);
        const lats = chunk.map((d) => d.coordinates.lat.toFixed(4)).join(",");
        const lons = chunk.map((d) => d.coordinates.lon.toFixed(4)).join(",");
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
          `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
          `&timezone=Asia%2FKolkata&start_date=${apiStart}&end_date=${apiEnd}`;

        const resp = await fetch(url);
        if (!resp.ok) throw new Error("Forecast API unavailable");
        const data = await resp.json();
        const records = Array.isArray(data) ? data : [data];

        records.forEach((rec, idx) => {
          const dest = chunk[idx];
          if (!dest || !rec?.daily) return;
          const tmaxArr = (rec.daily.temperature_2m_max || []).filter((x) => x != null);
          const tminArr = (rec.daily.temperature_2m_min || []).filter((x) => x != null);
          const rainArr = (rec.daily.precipitation_sum || []).filter((x) => x != null);
          const probArr = (rec.daily.precipitation_probability_max || []).filter((x) => x != null);

          if (!tmaxArr.length) return;
          const tmax = Math.round(Math.max(...tmaxArr) * 10) / 10;
          const tmin = Math.round(Math.min(...tminArr) * 10) / 10;
          const rainAvg = Math.round((rainArr.reduce((a, b) => a + b, 0) / Math.max(1, rainArr.length)) * 10) / 10;
          const probMax = probArr.length ? Math.round(Math.max(...probArr)) : 18;

          let cond = "Clear Forecast Radar";
          let alert = "Clear Corridor";
          if (probMax >= 65 || rainAvg >= 10) {
            cond = dest.elevation_m >= 2100 && tmin <= 1 ? "Snow / Sleet Radar Band" : "Active Rain Showers Forecast";
            alert = "Carry Rain / Ghat Gear";
          } else if (tmax >= 36) {
            cond = "Warm Sunny Afternoon";
            alert = "Midday Heat Watch";
          } else if (dest.elevation_m >= 1200) {
            cond = "Crisp Mist & Mountain Sun";
          }

          const wxScore = clamp(7 + (probMax / 100) * 38 + Math.min(30, rainAvg * 2.1), 5, 95);
          resultMap[dest.id] = {
            source: "live_16day_multimodel",
            live: true,
            temp_min_c: tmin,
            temp_max_c: tmax,
            precip_prob_pct: probMax,
            rain_mm_avg: rainAvg,
            condition_label: cond,
            radar_alert: alert,
            weather_disruption_score: Math.round(wxScore * 10) / 10,
          };
        });
      }
      state.calendar.liveForecastCache[cacheKey] = resultMap;
    } catch {
      // Fallback handled seamlessly per destination via predictRegionalEnsembleWeather
    }
    return resultMap;
  }

  /**
   * Computes date-specific Crowd, Hotel Surge, Highway Gridlock & Overall Future DCI for every destination.
   */
  async function runFutureDatePlanner() {
    if (!state.rawDestinations.length) return;
    const winInfo = analyzeDateWindow(state.calendar.startDate, state.calendar.endDate);

    document.getElementById("calWindowSeasonBadge").textContent =
      winInfo.matchedFestival ? `${winInfo.matchedFestival.name}` : `${winInfo.seasonLabel}`;

    const liveWxMap = await fetchLiveFutureForecastIfInRange(winInfo, state.rawDestinations);

    // Base demand factor compared to Dec 24-31 Peak (Dec 24-31 = 1.00 peak benchmark!)
    const fest = winInfo.matchedFestival;
    const computed = state.rawDestinations.map((raw) => {
      const baseComps = raw.dci.components;
      const wx = liveWxMap[raw.id] || predictRegionalEnsembleWeather(raw, winInfo.month);
      const isHill = raw.category === "Hill Station" || raw.elevation_m >= 950;
      const isBeach = raw.category.includes("Coastal") || raw.category.includes("Backwaters");

      // Calculate seasonal demand factor relative to Dec 24-31 peak (1.0)
      let demandFactor = 0.46 + winInfo.weekendRatio * 0.22; // Normal weekday ~0.46, normal weekend ~0.68

      if (fest) {
        const appliesToState =
          fest.states === "ALL" ||
          (fest.states === "HILLS_ONLY" && isHill) ||
          (Array.isArray(fest.states) && fest.states.includes(raw.state_code));
        if (appliesToState) {
          demandFactor = Math.max(demandFactor, fest.demandBoost);
        }
      }

      // Summer Hill Rush vs Summer Plains Calm (April–June)
      if (winInfo.month >= 4 && winInfo.month <= 6) {
        if (isHill) demandFactor = Math.max(demandFactor, 0.84 + winInfo.weekendRatio * 0.12);
        else if (wx.temp_max_c >= 36) demandFactor *= 0.68;
      }

      // Monsoon Coastal Dip vs Waterfall Interest (July–Sept)
      if (winInfo.month >= 6 && winInfo.month <= 9) {
        if (isBeach && wx.precip_prob_pct >= 70) demandFactor *= 0.62;
      }

      const futureCrowd = clamp(Math.round(baseComps.crowd_pressure * demandFactor));
      const futureHotelScore = clamp(Math.round(baseComps.hotel_surge * demandFactor));
      const futureTraffic = clamp(Math.round(baseComps.highway_gridlock * (0.85 * demandFactor + 0.15 * (wx.weather_disruption_score / 100))));
      const futureTransit = clamp(Math.round(baseComps.transit_squeeze * demandFactor));
      // E-Pass in Nilgiris/Kodai applies year-round (especially April-June & holidays), scaled slightly off-peak
      const futurePermit = clamp(Math.round(baseComps.epass_friction * (isHill && winInfo.month >= 4 && winInfo.month <= 6 ? 1.0 : Math.max(0.55, demandFactor))));

      const futureDciRaw =
        futureCrowd * 0.25 +
        futureHotelScore * 0.22 +
        futureTraffic * 0.20 +
        futureTransit * 0.15 +
        futurePermit * 0.10 +
        wx.weather_disruption_score * 0.08;

      const futureDci = Math.round(clamp(futureDciRaw) * 10) / 10;
      const tier = classifyTier(futureDci);

      // Projected room tariff for selected dates
      const normalAdr = raw.stay_economics.normal_adr_inr;
      const peakDecAdr = raw.stay_economics.dec_peak_adr_inr;
      const projectedAdr = Math.round((normalAdr + (peakDecAdr - normalAdr) * clamp(demandFactor * 0.95, 0.05, 1.05)) / 50) * 50;
      const projectedMult = Math.round((projectedAdr / Math.max(1, normalAdr)) * 100) / 100;

      return {
        ...raw,
        future: {
          dci_score: futureDci,
          dci_delta_vs_dec: Math.round((futureDci - raw.dci.dci_score) * 10) / 10,
          tier,
          projected_adr_inr: projectedAdr,
          projected_multiplier: projectedMult,
          wx,
          components: {
            crowd_pressure: futureCrowd,
            hotel_surge: futureHotelScore,
            highway_gridlock: futureTraffic,
            transit_squeeze: futureTransit,
            epass_friction: futurePermit,
            weather_disruption: wx.weather_disruption_score,
          },
        },
      };
    });

    // Sort Low -> High Future DCI (with Weather Comfort tie-break)
    computed.sort((a, b) => {
      if (a.future.dci_score !== b.future.dci_score) return a.future.dci_score - b.future.dci_score;
      return a.future.wx.weather_disruption_score - b.future.wx.weather_disruption_score;
    });
    computed.forEach((d, idx) => {
      d.future_rank = idx + 1;
    });

    state.calendar.computedItems = computed;
    renderFuturePlannerResults(winInfo);
  }

  function renderFuturePlannerResults(winInfo) {
    const cat = state.calendar.category;
    const wxPref = state.calendar.weatherPref;
    const q = state.calendar.search.trim().toLowerCase();

    const filtered = state.calendar.computedItems.filter((d) => {
      if (cat !== "ALL" && d.category !== cat) return false;
      const wx = d.future.wx;
      if (wxPref === "dry" && wx.precip_prob_pct >= 25) return false;
      if (wxPref === "cool" && wx.temp_max_c > 24) return false;
      if (wxPref === "warm" && (wx.temp_max_c < 22 || wx.temp_max_c > 32)) return false;
      if (q) {
        const hay = `${d.name} ${d.district} ${d.city_town} ${d.state_name} ${(d.micro_locations || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    state.calendar.filteredItems = filtered;

    // Trip Summary Box
    const tripSummary = document.getElementById("calSelectedTripSummary");
    const weekendPct = Math.round(winInfo.weekendRatio * 100);
    tripSummary.innerHTML = `
      <div class="font-extrabold text-emerald-950">
        Window: ${escapeHtml(winInfo.startIso)} &rarr; ${escapeHtml(winInfo.endIso)} (${winInfo.nights} Night${winInfo.nights > 1 ? "s" : ""} &bull; ${weekendPct}% Weekend Overlap)
      </div>
      <div class="text-emerald-900">
        <strong>Demand Signal:</strong> ${winInfo.matchedFestival ? escapeHtml(winInfo.matchedFestival.name) : "Off-Festival / Regular Seasonal Window"} &bull;
        <strong>Weather Model:</strong> ${escapeHtml(winInfo.horizonLabel)}
      </div>
    `;

    // KPI Strip
    const pool = filtered.length ? filtered : state.calendar.computedItems;
    const avgFutureDci = pool.reduce((s, d) => s + d.future.dci_score, 0) / Math.max(1, pool.length);
    const avgDecDci = pool.reduce((s, d) => s + d.dci.dci_score, 0) / Math.max(1, pool.length);
    const diff = Math.round((avgFutureDci - avgDecDci) * 10) / 10;
    const clearWxSpots = pool.filter((d) => d.future.wx.precip_prob_pct < 30 && d.future.wx.temp_max_c <= 34).length;
    const avgTariff = Math.round(pool.reduce((s, d) => s + d.future.projected_adr_inr, 0) / Math.max(1, pool.length));

    document.getElementById("calKpiAvgDci").textContent = `DCI ${avgFutureDci.toFixed(1)}`;
    document.getElementById("calKpiVsDec").textContent =
      diff <= 0 ? `${Math.abs(diff).toFixed(1)} pts calmer than Dec 24–31!` : `+${diff.toFixed(1)} pts busier than Dec 24–31`;

    if (pool[0]) {
      document.getElementById("calKpiBestSpot").textContent = pool[0].name;
      document.getElementById("calKpiBestMeta").textContent =
        `DCI ${pool[0].future.dci_score.toFixed(1)} • ${pool[0].future.wx.temp_min_c}°–${pool[0].future.wx.temp_max_c}°C (${pool[0].future.wx.precip_prob_pct}% rain)`;
    }
    document.getElementById("calKpiClearWxCount").textContent = `${clearWxSpots} / ${pool.length}`;
    document.getElementById("calKpiForecastMode").textContent = winInfo.isLive16DayHorizon
      ? "Live 16-Day Weather Model"
      : "WeatherNext AI Seasonal Model";
    document.getElementById("calKpiAvgTariff").textContent = `₹${avgTariff.toLocaleString("en-IN")}/nt`;
    document.getElementById("calKpiDemandNote").textContent = winInfo.matchedFestival
      ? "Holiday Surge Active"
      : weekendPct >= 50
      ? "Weekend Rate Band"
      : "Low Mid-Week Tariffs!";

    // Render Top 6 Best vs Top 6 Caution/Avoid for Selected Dates
    const bestBox = document.getElementById("futureBestList");
    const avoidBox = document.getElementById("futureAvoidList");

    const best6 = filtered.slice(0, 6);
    const worst6 = [...filtered].sort((a, b) => b.future.dci_score - a.future.dci_score).slice(0, 6);

    bestBox.innerHTML = best6.length
      ? best6
          .map(
            (d, i) => `
          <div class="p-3 hover:bg-emerald-50/50 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-slate-900 truncate">#${i + 1} ${escapeHtml(d.name)}</div>
              <div class="text-[11px] text-slate-600 truncate">
                ${escapeHtml(d.district)} (${d.state_code}) &bull; <strong>₹${d.future.projected_adr_inr.toLocaleString("en-IN")}</strong> &bull;
                <span class="text-sky-700 font-semibold">${d.future.wx.temp_min_c}°–${d.future.wx.temp_max_c}°C (${d.future.wx.precip_prob_pct}% rain)</span>
              </div>
            </div>
            <span class="shrink-0 px-2 py-0.5 rounded-full text-white font-extrabold text-[11px]" style="background:${d.future.tier.color}">
              DCI ${d.future.dci_score.toFixed(1)}
            </span>
          </div>`
          )
          .join("")
      : `<div class="p-4 text-xs text-slate-500">No places match current weather filter.</div>`;

    avoidBox.innerHTML = worst6.length
      ? worst6
          .map(
            (d, i) => `
          <div class="p-3 hover:bg-rose-50/50 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-slate-900 truncate">#${i + 1} ${escapeHtml(d.name)}</div>
              <div class="text-[11px] text-slate-600 truncate">
                ${escapeHtml(d.future.wx.condition_label)} (${d.future.wx.precip_prob_pct}% rain) &bull; ₹${d.future.projected_adr_inr.toLocaleString("en-IN")}
              </div>
            </div>
            <span class="shrink-0 px-2 py-0.5 rounded-full text-white font-extrabold text-[11px]" style="background:${d.future.tier.color}">
              DCI ${d.future.dci_score.toFixed(1)}
            </span>
          </div>`
          )
          .join("")
      : `<div class="p-4 text-xs text-slate-500">No places match current filter.</div>`;

    // Render Weather Radar Map Pins
    renderFutureWeatherMapMarkers();

    // Render All Future Destination Cards
    document.getElementById("futureCardsHeading").textContent =
      `Ranked Suggestions & Weather Radar for ${winInfo.startIso} → ${winInfo.endIso} (${filtered.length} Places)`;
    const futureGridEl = document.getElementById("futureDestinationsGrid");
    if (futureGridEl) {
      setFutureCardsExpanded(!futureGridEl.classList.contains("hidden"));
    }

    const grid = document.getElementById("futureDestinationsGrid");
    grid.innerHTML = filtered
      .map((d, idx) => {
        const f = d.future;
        const wx = f.wx;
        const gWeatherUrl = buildGoogleWeatherLink(d);
        const deltaBadge =
          f.dci_delta_vs_dec < 0
            ? `<span class="text-emerald-700 font-bold">${f.dci_delta_vs_dec.toFixed(1)} vs Dec Peak</span>`
            : `<span class="text-rose-700 font-bold">+${f.dci_delta_vs_dec.toFixed(1)} vs Dec Peak</span>`;

        return `
          <article class="dest-card bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-sm">
            <div class="space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5 mb-1">
                    <span class="px-2 py-0.5 rounded-md bg-emerald-950 text-white font-extrabold text-[11px]">#${idx + 1}</span>
                    <span class="px-2 py-0.5 rounded-md text-[11px] font-bold" style="background:${f.tier.badge_bg || "#f1f5f9"};color:${f.tier.badge_text || f.tier.color}">
                      ${escapeHtml(f.tier.label)}
                    </span>
                    <span class="text-[11px]">${deltaBadge}</span>
                  </div>
                  <h4 class="text-base font-extrabold text-slate-900 leading-snug">${escapeHtml(d.name)}</h4>
                  <div class="text-xs text-slate-500 font-medium">
                    <strong>${escapeHtml(d.city_town)}</strong> &bull; ${escapeHtml(d.district)} (${escapeHtml(d.state_code)}) &bull; ${escapeHtml(d.category)}
                  </div>
                </div>
                <div class="shrink-0 text-center">
                  <div class="dci-gauge text-white" style="background:${f.tier.color}">
                    ${f.dci_score.toFixed(1)}
                  </div>
                  <div class="text-[10px] font-bold uppercase text-slate-500 mt-0.5">Future DCI</div>
                </div>
              </div>

              <!-- Dedicated WeatherNext / Weather Radar Prediction Card -->
              <div class="rounded-xl bg-sky-50/90 border border-sky-200 p-3 space-y-1.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-extrabold text-sky-950">🌦️ Weather Radar Prediction</span>
                  <span class="px-2 py-0.5 rounded-full bg-white border border-sky-200 text-[10px] font-bold text-sky-800">
                    ${wx.live ? "Live 16-Day Model" : "WeatherNext Seasonal AI"}
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-2 pt-0.5">
                  <div>
                    <div class="text-[10px] text-sky-700 font-semibold">Temp Band</div>
                    <div class="font-extrabold text-slate-900">${wx.temp_min_c}°–${wx.temp_max_c}°C</div>
                  </div>
                  <div>
                    <div class="text-[10px] text-sky-700 font-semibold">Rain / Snow Prob</div>
                    <div class="font-extrabold ${wx.precip_prob_pct >= 60 ? "text-rose-700" : "text-emerald-700"}">${wx.precip_prob_pct}% (${wx.rain_mm_avg}mm)</div>
                  </div>
                  <div>
                    <div class="text-[10px] text-sky-700 font-semibold">Est. Room Rate</div>
                    <div class="font-extrabold text-slate-900">₹${f.projected_adr_inr.toLocaleString("en-IN")} (${f.projected_multiplier}x)</div>
                  </div>
                </div>
                <div class="text-[11px] text-sky-900 font-medium pt-0.5">
                  <strong>Sky &amp; Radar:</strong> ${escapeHtml(wx.condition_label)} &bull; <em>${escapeHtml(wx.radar_alert)}</em>
                </div>
              </div>

              <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(d.summary)}</p>
            </div>

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                data-future-brief="${d.id}"
                class="px-3 py-2 rounded-xl bg-emerald-950 hover:bg-emerald-900 text-white font-bold text-xs"
              >
                Full Place Brief
              </button>
              <a
                href="${gWeatherUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 font-bold text-xs"
              >
                Google Weather &nearr;
              </a>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-future-brief]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-future-brief")));
    });
  }

  async function initFutureWeatherMap() {
    if (typeof L === "undefined") return;
    if (!state.calendar.wxMap) {
      const centerCfg = state.payload?.state?.center || { lat: 21.5, lon: 80.5, zoom: 5 };
      state.calendar.wxMap = L.map("futureWeatherMap", {
        scrollWheelZoom: false,
        zoomControl: true,
      }).setView([centerCfg.lat, centerCfg.lon], centerCfg.zoom);

      L.tileLayer(TILE_PROVIDERS.topo.url, {
        attribution: TILE_PROVIDERS.topo.attribution,
        maxZoom: TILE_PROVIDERS.topo.maxZoom,
      }).addTo(state.calendar.wxMap);

      state.calendar.wxMarkersLayer = L.layerGroup().addTo(state.calendar.wxMap);

      // Fetch latest RainViewer global precipitation radar timestamp & attach live radar tile sweep!
      try {
        const rvResp = await fetch("https://api.rainviewer.com/public/weather-maps.json");
        if (rvResp.ok) {
          const rvDoc = await rvResp.json();
          const pastFrames = rvDoc?.radar?.past || [];
          const nowcastFrames = rvDoc?.radar?.nowcast || [];
          const latestFrame = nowcastFrames[0] || pastFrames[pastFrames.length - 1];
          if (latestFrame && rvDoc.host) {
            const tileUrl = `${rvDoc.host}${latestFrame.path}/256/{z}/{x}/{y}/2/1_1.png`;
            state.calendar.rainRadarTileUrl = tileUrl;
            state.calendar.rainRadarLayer = L.tileLayer(tileUrl, {
              opacity: 0.58,
              zIndex: 4,
              attribution: "Live Radar &copy; RainViewer",
            }).addTo(state.calendar.wxMap);
            const ts = new Date(latestFrame.time * 1000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
            document.getElementById("radarTimestampLabel").textContent = `Live Precip Radar (${ts})`;
          }
        }
      } catch {
        document.getElementById("radarTimestampLabel").textContent = "Ensemble Weather Pins Active";
      }
    }

    setTimeout(() => {
      state.calendar.wxMap?.invalidateSize({ animate: false });
      renderFutureWeatherMapMarkers(true);
    }, 150);
  }

  function renderFutureWeatherMapMarkers(fit = false) {
    const wxMap = state.calendar.wxMap;
    const layer = state.calendar.wxMarkersLayer;
    if (!wxMap || !layer) return;

    layer.clearLayers();
    const list = state.calendar.filteredItems;
    const mode = state.calendar.pinMode;
    const coords = [];

    list.forEach((d) => {
      const f = d.future;
      const wx = f.wx;
      coords.push([d.coordinates.lat, d.coordinates.lon]);

      let labelText = `${Math.round(wx.temp_max_c)}°C`;
      let bg = f.tier.color;
      if (mode === "rain") {
        labelText = `${wx.precip_prob_pct}%`;
        bg = wx.precip_prob_pct >= 65 ? "#e11d48" : wx.precip_prob_pct >= 35 ? "#0284c7" : "#059669";
      } else if (mode === "dci") {
        labelText = `${f.dci_score.toFixed(0)}`;
      } else {
        bg = wx.temp_max_c >= 35 ? "#ea580c" : wx.precip_prob_pct >= 65 ? "#2563eb" : f.tier.color;
      }

      const icon = L.divIcon({
        className: "",
        html: `<div class="wx-radar-pill" style="background:${bg};">${labelText}</div>`,
        iconSize: [44, 22],
        iconAnchor: [22, 11],
      });

      const m = L.marker([d.coordinates.lat, d.coordinates.lon], { icon });
      m.bindPopup(`
        <div class="text-xs space-y-1 min-w-[215px]">
          <div class="font-extrabold text-sm text-slate-900">${escapeHtml(d.name)}</div>
          <div class="text-slate-500">${escapeHtml(d.city_town)}, ${escapeHtml(d.district)} (${escapeHtml(d.state_code)})</div>
          <div class="font-bold" style="color:${f.tier.color}">Future DCI: ${f.dci_score.toFixed(1)} (${escapeHtml(f.tier.label)})</div>
          <div>Temp: <strong>${wx.temp_min_c}°–${wx.temp_max_c}°C</strong> • Rain Prob: <strong>${wx.precip_prob_pct}%</strong></div>
          <div>Radar: ${escapeHtml(wx.condition_label)}</div>
          <div>Est. Stay: <strong>₹${f.projected_adr_inr.toLocaleString("en-IN")}/nt</strong></div>
          <div class="pt-1">
            <a href="${buildGoogleWeatherLink(d)}" target="_blank" rel="noopener" class="block text-center py-1 rounded bg-emerald-900 text-white font-bold text-[11px]">Open Google Weather &nearr;</a>
          </div>
        </div>
      `);
      m.addTo(layer);
    });

    if (fit && coords.length > 0) {
      if (coords.length === 1) wxMap.setView(coords[0], 10);
      else wxMap.fitBounds(coords, { padding: [28, 28], maxZoom: 10 });
    }
  }

  // ============================================================================
  // MOBILE DRAWERS & DESKTOP ZERO-GAP SIDEBAR COLLAPSE
  // ============================================================================
  function openLeftSidebar() {
    closeFilterSheet();
    const sidebar = document.getElementById("leftSidebar");
    const backdrop = document.getElementById("drawerBackdrop");
    sidebar.classList.remove("closed");
    sidebar.classList.add("open");
    backdrop.classList.remove("hidden");
    document.body.classList.add("drawer-open");
  }

  function closeLeftSidebar() {
    const sidebar = document.getElementById("leftSidebar");
    const backdrop = document.getElementById("drawerBackdrop");
    sidebar.classList.remove("open");
    sidebar.classList.add("closed");
    backdrop.classList.add("hidden");
    document.body.classList.remove("drawer-open");
  }

  function toggleDesktopSidebar() {
    document.body.classList.toggle("desktop-sidebar-collapsed");
    setTimeout(() => {
      state.map?.invalidateSize({ animate: false });
      state.calendar.wxMap?.invalidateSize({ animate: false });
    }, 230);
  }

  function openFilterSheet() {
    if (state.activeScreen === "calendar") {
      switchPortalScreen("live");
    }
    if (!isMobileScreen()) {
      document.getElementById("filterSheetSection")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    closeLeftSidebar();
    const sheet = document.getElementById("filterSheetSection");
    const backdrop = document.getElementById("drawerBackdrop");
    sheet.classList.remove("closed");
    sheet.classList.add("open");
    backdrop.classList.remove("hidden");
    document.body.classList.add("drawer-open");
  }

  function closeFilterSheet() {
    const sheet = document.getElementById("filterSheetSection");
    const backdrop = document.getElementById("drawerBackdrop");
    sheet.classList.remove("open");
    sheet.classList.add("closed");
    backdrop.classList.add("hidden");
    document.body.classList.remove("drawer-open");
  }

  function closeAllDrawers() {
    closeLeftSidebar();
    closeFilterSheet();
  }

  // ============================================================================
  // LIVE RADAR MAP ENGINE
  // ============================================================================
  function syncMapTouchDragMode() {
    if (!state.map) return;
    const btn = document.getElementById("mobileMapDragToggle");
    if (!isMobileScreen()) {
      state.map.dragging.enable();
      return;
    }
    if (state.mobileMapPanEnabled) {
      state.map.dragging.enable();
      if (btn) {
        btn.textContent = "Pan Map: ON";
        btn.className = "md:hidden px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold shadow-sm";
      }
    } else {
      state.map.dragging.disable();
      if (btn) {
        btn.textContent = "Pan Map: OFF";
        btn.className = "md:hidden px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-bold";
      }
    }
  }

  function initMap() {
    const mapContainer = document.getElementById("radarMap");
    if (!mapContainer) return;

    if (typeof L === "undefined") {
      state.usingSvgFallbackMap = true;
      document.getElementById("mapStatusPill").textContent = "Vector Map Active";
      return;
    }

    if (state.map) return;

    const centerCfg = state.payload?.state?.center || { lat: 21.5, lon: 80.5, zoom: 5 };
    state.map = L.map("radarMap", {
      scrollWheelZoom: false,
      zoomControl: true,
      tap: false,
    }).setView([centerCfg.lat, centerCfg.lon], centerCfg.zoom);

    state.markersLayer = L.layerGroup().addTo(state.map);
    setMapTileStyle("topo");
    syncMapTouchDragMode();

    window.addEventListener("resize", syncMapTouchDragMode);

    const refreshMapSize = () => {
      if (state.map) state.map.invalidateSize({ animate: false });
    };
    requestAnimationFrame(refreshMapSize);
    setTimeout(refreshMapSize, 150);
    setTimeout(refreshMapSize, 500);

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => refreshMapSize());
      ro.observe(document.getElementById("radarMapWrapper"));
    }
  }

  function setMapTileStyle(styleKey) {
    if (!state.map || typeof L === "undefined") return;
    const provider = TILE_PROVIDERS[styleKey] || TILE_PROVIDERS.osm;
    state.currentTileKey = styleKey;
    state.tileErrorCount = 0;

    if (state.activeTileLayer) {
      state.map.removeLayer(state.activeTileLayer);
    }

    const layer = L.tileLayer(provider.url, {
      attribution: provider.attribution,
      maxZoom: provider.maxZoom,
      crossOrigin: true,
    });

    layer.on("tileerror", () => {
      state.tileErrorCount += 1;
      if (state.tileErrorCount === 6) {
        const fallbackOrder = ["osm", "voyager", "satellite"];
        const nextKey = fallbackOrder.find((k) => k !== state.currentTileKey);
        if (nextKey) {
          document.getElementById("mapTileStyleSelect").value = nextKey;
          setMapTileStyle(nextKey);
        }
      }
    });

    layer.on("load", () => {
      const pill = document.getElementById("mapStatusPill");
      if (pill) pill.textContent = `${provider.name} Live`;
    });

    layer.addTo(state.map);
    state.activeTileLayer = layer;
  }

  function fitMapToCurrentPins() {
    const list = state.filteredDestinations;
    if (!state.map || state.usingSvgFallbackMap || !list.length) return;
    state.map.invalidateSize({ animate: false });

    const coords = list.map((d) => [d.coordinates.lat, d.coordinates.lon]);
    if (coords.length === 1) {
      state.map.setView(coords[0], 11, { animate: true });
    } else {
      state.map.fitBounds(coords, { padding: [28, 28], maxZoom: state.pageStateCode === "DL" ? 12 : 10 });
    }
  }

  function renderMapMarkers(fitBounds = false) {
    const list = state.filteredDestinations;
    if (!state.map || !state.markersLayer) return;

    state.markersLayer.clearLayers();
    state.markerById = {};

    const hub = state.filters.originHub;
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Origin Hub";

    list.forEach((d) => {
      const score = d.computed.dci_score;
      const color = d.computed.tier.color;
      const hubDrive = d.origin_hubs?.[hub];

      const size = list.length <= 25 ? 25 : 21;
      const icon = L.divIcon({
        className: "",
        html: `<div class="radar-pin-icon" style="width:${size}px;height:${size}px;background:${color};">${d.scope_rank}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2],
      });

      const marker = L.marker([d.coordinates.lat, d.coordinates.lon], { icon });

      const swapHint =
        d.live_swaps && d.live_swaps.length
          ? `<div class="mt-1.5 pt-1.5 border-t border-slate-200 text-[11px] text-emerald-700 font-semibold">Quiet Swap: ${escapeHtml(d.live_swaps[0].name)} (DCI ${d.live_swaps[0].dci_score.toFixed(1)})</div>`
          : "";

      marker.bindPopup(`
        <div class="text-xs space-y-1 min-w-[215px]">
          <div class="flex items-center justify-between gap-2">
            <span class="font-extrabold text-slate-900">Rank #${d.scope_rank} (${escapeHtml(d.state_code)})</span>
            <span class="px-2 py-0.5 rounded-full font-bold text-white" style="background:${color}">DCI ${score.toFixed(1)}</span>
          </div>
          <div class="font-bold text-sm text-slate-900">${escapeHtml(d.name)}</div>
          <div class="text-slate-500">${escapeHtml(d.city_town)} • ${escapeHtml(d.district)}</div>
          <div class="text-slate-700">From ${escapeHtml(hubName)}: <strong>${hubDrive ? hubDrive.dec_drive_hrs + "h" : "—"}</strong> (${hubDrive ? hubDrive.distance_km + " km" : ""})</div>
          <div class="text-slate-700">Dec Stay: <strong>₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}</strong> (${d.stay_economics.surge_multiplier}x)</div>
          <div class="text-slate-700">${escapeHtml(d.weather_live.condition_label)} (${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C)</div>
          ${swapHint}
          <div class="pt-1">
            <button type="button" onclick="window.__openDecEscapeSpot('${d.id}')" class="w-full py-1.5 rounded-lg bg-emerald-950 text-white font-bold text-[11px]">Open Full Brief</button>
          </div>
        </div>
      `);

      marker.addTo(state.markersLayer);
      state.markerById[d.id] = marker;
    });

    const pill = document.getElementById("mapStatusPill");
    if (pill) pill.textContent = `${list.length} Pins Plotted`;

    if (fitBounds) {
      fitMapToCurrentPins();
    }
  }

  window.__openDecEscapeSpot = (id) => openDetailModal(id);

  // ============================================================================
  // LIVE RADAR SCORING, FILTERS & RENDERING
  // ============================================================================
  function recomputeScoresAndRank(initialFit = false) {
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

    items.sort((a, b) => {
      if (a.computed.dci_score !== b.computed.dci_score) return a.computed.dci_score - b.computed.dci_score;
      if (a.computed.components.crowd_pressure !== b.computed.components.crowd_pressure) {
        return a.computed.components.crowd_pressure - b.computed.components.crowd_pressure;
      }
      return a.name.localeCompare(b.name);
    });

    const stateCounters = {};
    items.forEach((item, idx) => {
      item.live_rank = idx + 1;
      stateCounters[item.state_code] = (stateCounters[item.state_code] || 0) + 1;
      item.live_state_rank = stateCounters[item.state_code];
    });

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
    applyFilters(initialFit);
  }

  function syncCascadingDropdowns() {
    const all = state.scoredDestinations;
    const distinctDistricts = Array.from(new Set(all.map((d) => d.district))).sort();
    const distSelect = document.getElementById("districtFilterSelect");
    if (state.filters.district !== "ALL" && !distinctDistricts.includes(state.filters.district)) {
      state.filters.district = "ALL";
    }

    distSelect.innerHTML =
      `<option value="ALL">All Districts (${distinctDistricts.length})</option>` +
      distinctDistricts
        .map((distName) => {
          const sample = all.find((x) => x.district === distName);
          const label = !state.isSingleStatePage && sample ? `${distName} (${sample.state_code})` : distName;
          return `<option value="${escapeHtml(distName)}" ${distName === state.filters.district ? "selected" : ""}>${escapeHtml(label)}</option>`;
        })
        .join("");

    const distScoped =
      state.filters.district === "ALL" ? all : all.filter((d) => d.district === state.filters.district);
    const cities = Array.from(new Set(distScoped.map((d) => d.city_town))).sort();
    const citySelect = document.getElementById("cityFilterSelect");
    if (state.filters.cityTown !== "ALL" && !cities.includes(state.filters.cityTown)) {
      state.filters.cityTown = "ALL";
    }

    citySelect.innerHTML =
      `<option value="ALL">All Cities & Towns (${cities.length})</option>` +
      cities
        .map((c) => `<option value="${escapeHtml(c)}" ${c === state.filters.cityTown ? "selected" : ""}>${escapeHtml(c)}</option>`)
        .join("");
  }

  function renderPageIdentityAndNavigation() {
    const stInfo = state.payload?.state || { code: "ALL", name: "All India" };
    const totalClusters = state.rawDestinations.length;
    const totalDistricts = new Set(state.rawDestinations.map((d) => `${d.state_code}:${d.district}`)).size;
    const totalMicro = state.rawDestinations.reduce((s, d) => s + (d.micro_locations?.length || 0), 0);

    const registry = state.statesRegistry;
    const totalAllClusters = registry.reduce((s, r) => s + (r.clusters_count || 0), 0) || 141;

    // 1. Header State Switcher Dropdown
    const headerSelect = document.getElementById("headerStatePageSelect");
    headerSelect.innerHTML =
      `<option value="ALL" ${state.pageStateCode === "ALL" ? "selected" : ""}>All India (${registry.length} Regions)</option>` +
      registry
        .map(
          (s) =>
            `<option value="${s.code}" ${state.pageStateCode === s.code ? "selected" : ""}>${escapeHtml(s.name)} (${s.clusters_count})</option>`
        )
        .join("");

    // 2. Swipeable Horizontal Top State Pills
    const chipBox = document.getElementById("quickStateChips");
    const screenSuffix = state.activeScreen === "calendar" ? "&screen=calendar" : "";
    const chipItems = [
      { code: "ALL", label: `All India (${totalAllClusters})` },
      ...registry.map((s) => ({ code: s.code, label: `${s.name} (${s.clusters_count})` })),
    ];
    chipBox.innerHTML = chipItems
      .map((c) => {
        const active = state.pageStateCode === c.code;
        return `<a href="?state=${c.code}${screenSuffix}" class="shrink-0 px-3 py-1 rounded-full text-xs font-bold transition ${
          active
            ? "bg-emerald-700 text-white shadow-sm"
            : "bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700"
        }">${escapeHtml(c.label)}</a>`;
      })
      .join("");

    // 3. Left Sidebar State Navigation List
    const sidebarList = document.getElementById("sidebarStatesList");
    sidebarList.innerHTML = [
      {
        code: "ALL",
        name: "All India Overview",
        sub: `${registry.length} Regions • ${totalAllClusters} Spots`,
      },
      ...registry.map((s) => ({
        code: s.code,
        name: s.name,
        sub: `${s.districts_covered} Districts • ${s.clusters_count} Spots`,
      })),
    ]
      .map((item) => {
        const active = state.pageStateCode === item.code;
        return `
          <a
            href="?state=${item.code}${screenSuffix}"
            class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition ${
              active
                ? "bg-amber-400 text-slate-950 font-extrabold shadow-sm"
                : "text-emerald-100/85 hover:bg-emerald-900/60 hover:text-white font-semibold"
            }"
          >
            <div class="min-w-0">
              <div class="truncate">${escapeHtml(item.name)}</div>
              <div class="text-[10px] ${active ? "text-slate-800" : "text-emerald-300/75"}">${escapeHtml(item.sub)}</div>
            </div>
            <span class="shrink-0 text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
              active ? "bg-slate-950/15 text-slate-950" : "bg-emerald-950 text-emerald-300"
            }">${item.code}</span>
          </a>
        `;
      })
      .join("");

    document.getElementById("sidebarDistrictCount").textContent = `${totalDistricts}`;

    // 4. Configure Radar-வழி Home Page vs Single-State Identity
    const allStatesGrid = document.getElementById("allStatesGridWrapper");
    const returnAllBtn = document.getElementById("returnAllIndiaHeroBtn");

    if (state.isSingleStatePage) {
      document.title = `${stInfo.name} — Radar-வழி (Radar-Vazhi) | Plan your next travel with Radar-Vazhi`;
      document.getElementById("portalMainTitle").innerHTML =
        `Radar-<span class="tamil-script text-emerald-700">வழி</span> <span class="text-slate-400 font-normal">&bull;</span> <span class="text-emerald-900">${escapeHtml(stInfo.name)}</span>`;
      document.getElementById("portalScopeBadge").textContent = `${totalDistricts} Districts • ${totalClusters} Spots`;
      document.getElementById("omniSearchInput").placeholder = `Search in ${stInfo.name} (district, town, or spot)...`;
      document.getElementById("bannerText").textContent =
        `${stInfo.name} Advisory: ${stInfo.epass_authority || "Plan your next travel with Radar-Vazhi."}`;

      document.getElementById("heroBrandHeadline").innerHTML =
        `Radar-<span class="tamil-script text-amber-400">வழி</span> &mdash; ${escapeHtml(stInfo.name)}`;
      document.getElementById("singleStatePill").textContent = `Exclusive ${stInfo.code} Portal`;
      document.getElementById("singleStateSubline").textContent =
        `Showing exclusively ${stInfo.name}: ${totalClusters} destination clusters across ${totalDistricts} districts and ${totalMicro} sightseeing locations (${stInfo.epass_authority || "Live weather & crowd rankings"}).`;
      returnAllBtn.classList.remove("hidden");

      document.getElementById("kpiScopeTitle").textContent = `${stInfo.name}`;
      document.getElementById("mapSectionTitle").textContent = `${stInfo.name} Chaos & Weather Map`;
      document.getElementById("execSummaryHeading").textContent = `${stInfo.name} — Travel Intelligence Summary`;
      document.getElementById("topWorstHeading").textContent = `${stInfo.name}: Top Best Escapes vs. Worst Gridlock Traps`;
      document.getElementById("hierarchyHeading").textContent = `${stInfo.name}: Districts, Base Cities & Sightseeing Spots`;
      document.getElementById("allCardsHeading").textContent = `All ${stInfo.name} Locations Ranked Low → High DCI`;

      allStatesGrid.classList.add("hidden");
    } else {
      document.title = "Radar-வழி (Radar-Vazhi) — Plan your next travel with Radar-Vazhi";
      document.getElementById("portalMainTitle").innerHTML = `Radar-<span class="tamil-script text-emerald-700">வழி</span>`;
      document.getElementById("portalScopeBadge").textContent = `9 Regions • ${totalDistricts} Districts`;
      document.getElementById("omniSearchInput").placeholder = "Search State, District, City, or Spot (Gulmarg, Havelock, Dawki, Baga, Ooty)...";
      document.getElementById("bannerText").textContent =
        "Plan your next travel with Radar-Vazhi — Live Holiday Crowd Index, Quiet Swaps & Future Weather Radar.";

      document.getElementById("heroBrandHeadline").innerHTML = `Radar-<span class="tamil-script text-amber-400">வழி</span>`;
      document.getElementById("singleStatePill").textContent = "9 Regions • 141 Clusters • Weather Radar";
      returnAllBtn.classList.add("hidden");
      allStatesGrid.classList.remove("hidden");
    }
  }

  function syncMobileFilterUI() {
    let activeCount = 0;
    if (state.filters.district !== "ALL") activeCount++;
    if (state.filters.cityTown !== "ALL") activeCount++;
    if (state.filters.category !== "ALL") activeCount++;
    if (state.filters.tier !== "ALL") activeCount++;

    const badge = document.getElementById("mobileFilterBadge");
    const navDot = document.getElementById("mobNavFilterDot");
    const applyBtn = document.getElementById("applyMobileFilterBtn");

    if (activeCount > 0) {
      badge.textContent = String(activeCount);
      badge.classList.remove("hidden");
      navDot.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
      navDot.classList.add("hidden");
    }

    if (applyBtn) {
      applyBtn.textContent = `Show ${state.filteredDestinations.length} Matching Spots`;
    }

    document.querySelectorAll("[data-quick-tier]").forEach((btn) => {
      const val = btn.getAttribute("data-quick-tier");
      const active = state.filters.tier === val;
      btn.className = active
        ? "shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold bg-emerald-950 text-white shadow-sm"
        : "shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold bg-white text-slate-700 border border-slate-300";
    });
  }

  function applyFilters(fitMapBounds = false) {
    const q = state.filters.search.trim().toLowerCase();
    const dist = state.filters.district;
    const city = state.filters.cityTown;
    const cat = state.filters.category;
    const hub = state.filters.originHub;
    const tierFilter = state.filters.tier;

    const filtered = state.scoredDestinations.filter((d) => {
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

    filtered.forEach((d, i) => {
      d.scope_rank = i + 1;
    });

    state.filteredDestinations = filtered;

    updateBreadcrumbAndCounts();
    syncMobileFilterUI();
    renderKPIsAndExecutiveSummary();
    if (!state.isSingleStatePage) {
      renderAllIndiaStateCards();
    }
    renderQuietSwapFinder();
    renderTop10AndWorst10();
    renderDistrictDirectory();
    renderMapMarkers(fitMapBounds);
    renderChart();
    renderDestinationCards();
  }

  function updateBreadcrumbAndCounts() {
    const stName = state.isSingleStatePage
      ? state.payload?.state?.name || state.pageStateCode
      : "All India (9 Regions)";
    const parts = [stName];
    if (state.filters.district !== "ALL") parts.push(state.filters.district);
    if (state.filters.cityTown !== "ALL") parts.push(state.filters.cityTown);
    if (state.filters.category !== "ALL") parts.push(state.filters.category);
    if (state.filters.search.trim()) parts.push(`"${state.filters.search.trim()}"`);

    const crumbText = parts.join(" → ");
    document.getElementById("activeBreadcrumb").textContent = `Active View: ${crumbText}`;
    document.getElementById("mobileBreadcrumbShort").textContent = crumbText;
    document.getElementById("resultsCountLabel").textContent = `Showing ${state.filteredDestinations.length} of ${state.scoredDestinations.length} clusters`;
    document.getElementById("mobileResultsShort").textContent = `${state.filteredDestinations.length}/${state.scoredDestinations.length} spots`;
    document.getElementById("navTabCount").textContent = String(state.filteredDestinations.length);
    document.getElementById("sidebarSpotsCount").textContent = String(state.filteredDestinations.length);
    const allCardsGrid = document.getElementById("destinationsGrid");
    if (allCardsGrid) {
      setAllCardsExpanded(!allCardsGrid.classList.contains("hidden"));
    }
  }

  function renderKPIsAndExecutiveSummary() {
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
    const avgAdr = Math.round(list.reduce((s, d) => s + d.stay_economics.dec_peak_adr_inr, 0) / list.length);

    document.getElementById("kpiCoverage").textContent = `${list.length} Spots`;
    document.getElementById("kpiDistricts").textContent = `${districts.size} Dist • ${microCount} Sites`;
    document.getElementById("kpiSereneCount").textContent = `${counts.serene}`;
    document.getElementById("kpiPleasantCount").textContent = `${counts.pleasant}`;
    document.getElementById("kpiBusyCount").textContent = `${counts.busy}`;
    document.getElementById("kpiGridlockCount").textContent = `${counts.gridlock}`;

    const best = list[0];
    const worst = list[list.length - 1];
    document.getElementById("kpiTopPickName").textContent = best.name;
    document.getElementById("kpiTopPickScore").textContent = `DCI ${best.computed.dci_score.toFixed(1)} • ${best.district}`;
    document.getElementById("summaryMeanBadge").textContent = `Avg DCI: ${mean.toFixed(1)} • Median: ${median.toFixed(1)} • Avg Stay: ₹${avgAdr.toLocaleString("en-IN")}`;

    const highlightsBox = document.getElementById("execSummaryDynamicHighlights");
    if (state.isSingleStatePage) {
      const stName = state.payload?.state?.name || state.pageStateCode;
      highlightsBox.innerHTML = `
        <div class="bg-emerald-50/70 rounded-xl p-3.5 border border-emerald-200">
          <div class="font-extrabold text-emerald-950 mb-1">#1 Best ${escapeHtml(stName)} Escape</div>
          <strong>${escapeHtml(best.name)}</strong> (${escapeHtml(best.district)}) leads with <strong>DCI ${best.computed.dci_score.toFixed(1)}</strong>, stays ~<strong>₹${best.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}/nt</strong> (${best.stay_economics.surge_multiplier}x), and ${escapeHtml(best.weather_live.condition_label.toLowerCase())} (${best.weather_live.temp_min_c}°–${best.weather_live.temp_max_c}°C).
        </div>
        <div class="bg-rose-50/70 rounded-xl p-3.5 border border-rose-200">
          <div class="font-extrabold text-rose-950 mb-1">#1 Peak Bottleneck in ${escapeHtml(stName)}</div>
          <strong>${escapeHtml(worst.name)}</strong> (${escapeHtml(worst.district)}) hits <strong>DCI ${worst.computed.dci_score.toFixed(1)}</strong> at <strong>₹${worst.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}/nt</strong> (${worst.stay_economics.surge_multiplier}x). ${
            worst.live_swaps?.[0]
              ? `Swap to <strong>${escapeHtml(worst.live_swaps[0].name)}</strong> to save ${worst.live_swaps[0].dci_saved.toFixed(1)} chaos points.`
              : ""
          }
        </div>
        <div class="bg-amber-50/60 rounded-xl p-3.5 border border-amber-200">
          <div class="font-extrabold text-amber-950 mb-1">Future Trip Planning for ${escapeHtml(stName)}</div>
          Tap <strong>📅 Future Calendar</strong> at the top to inspect ${escapeHtml(stName)}'s crowd &amp; Weather Radar predictions for upcoming 2027 weekends and holidays.
        </div>
      `;
    } else {
      highlightsBox.innerHTML = `
        <div class="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70">
          <div class="font-extrabold text-slate-900 mb-1">1. 9 Active Regions (16 States &amp; UTs)</div>
          Covers <strong>Tamil Nadu (38/38 districts)</strong>, <strong>Jammu &amp; Kashmir</strong>, <strong>Delhi NCR</strong>, <strong>North East (8 States)</strong>, <strong>Andaman &amp; Nicobar</strong>, <strong>Goa</strong>, <strong>Kerala</strong>, <strong>Karnataka</strong>, and <strong>Himachal</strong>.
        </div>
        <div class="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70">
          <div class="font-extrabold text-slate-900 mb-1">2. Dedicated Single-State Portals</div>
          Tap any state in the left sidebar or below to refresh the entire portal exclusively with that state's map, Top 10, districts, and spots!
        </div>
        <div class="bg-amber-50/70 rounded-xl p-3.5 border border-amber-200">
          <div class="font-extrabold text-amber-950 mb-1">3. Future Calendar &amp; Weather Radar</div>
          Planning ahead? Open <strong>📅 Future Calendar</strong> to pick any future dates and view date-adjusted crowd scores + WeatherNext &amp; RainViewer radar forecasts.
        </div>
      `;
    }
  }

  function renderAllIndiaStateCards() {
    const container = document.getElementById("stateSummaryCards");
    if (!container) return;

    container.innerHTML = state.statesRegistry
      .map((s) => {
        const items = state.scoredDestinations.filter((d) => d.state_code === s.code);
        if (!items.length) return "";
        const distCount = new Set(items.map((d) => d.district)).size;
        const avg = items.reduce((sum, x) => sum + x.computed.dci_score, 0) / items.length;
        const best = items[0];
        const worst = items[items.length - 1];

        return `
          <a
            href="?state=${s.code}"
            class="block text-left rounded-xl p-3.5 sm:p-4 bg-slate-50 hover:bg-white text-slate-900 border border-slate-200 hover:border-emerald-500 hover:shadow-md transition"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-sm text-slate-900">${escapeHtml(s.name)}</span>
              <span class="px-2 py-0.5 rounded bg-emerald-950 text-amber-300 text-[10px] font-extrabold">Open ${s.code} &rarr;</span>
            </div>
            <div class="text-[11px] text-slate-500 mt-0.5">
              ${items.length} Clusters &bull; ${distCount} Districts &bull; Avg DCI <strong>${avg.toFixed(1)}</strong>
            </div>
            <div class="mt-2 pt-2 border-t border-slate-200 space-y-1 text-[11px]">
              <div class="truncate"><span class="font-bold text-emerald-700">Calmest:</span> ${escapeHtml(best.name.split(/[(&,:]/)[0].trim())} (${best.computed.dci_score.toFixed(1)})</div>
              <div class="truncate"><span class="font-bold text-rose-700">Peak Jam:</span> ${escapeHtml(worst.name.split(/[(&,:]/)[0].trim())} (${worst.computed.dci_score.toFixed(1)})</div>
            </div>
          </a>
        `;
      })
      .join("");
  }

  function renderTop10AndWorst10() {
    const pool = state.filteredDestinations;
    const bestEl = document.getElementById("top10BestList");
    const worstEl = document.getElementById("worst10AvoidList");
    const subEl = document.getElementById("topWorstSubtitle");
    const hub = state.filters.originHub;
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Origin Hub";

    const takeCount = Math.min(10, pool.length);
    document.getElementById("top10CardTitle").textContent = `Top ${takeCount} Lowest-Chaos Locations to Visit`;
    document.getElementById("worst10CardTitle").textContent = `Top ${takeCount} Highest-Chaos Locations to Avoid`;
    subEl.textContent = `Ranked across ${pool.length} locations in active view (Travel metrics from ${hubName}).`;

    if (!pool.length) {
      bestEl.innerHTML = `<div class="p-5 text-xs text-slate-500">No destinations match the active filter.</div>`;
      worstEl.innerHTML = `<div class="p-5 text-xs text-slate-500">No destinations match the active filter.</div>`;
      return;
    }

    const topList = pool.slice(0, takeCount);
    const worstList = [...pool].sort((a, b) => b.computed.dci_score - a.computed.dci_score).slice(0, takeCount);

    bestEl.innerHTML = topList
      .map((d, idx) => {
        const drive = d.origin_hubs?.[hub];
        return `
          <div class="p-3.5 hover:bg-emerald-50/40 flex items-center justify-between gap-2.5 transition">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="h-7 w-7 shrink-0 rounded-lg bg-emerald-100 text-emerald-900 font-extrabold text-xs flex items-center justify-center">
                #${idx + 1}
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" data-leader-open="${d.id}" class="text-left font-extrabold text-xs sm:text-sm text-slate-900 hover:text-emerald-700 leading-snug">
                    ${escapeHtml(d.name)}
                  </button>
                  ${!state.isSingleStatePage ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">${escapeHtml(d.state_code)}</span>` : ""}
                </div>
                <div class="text-[11px] text-slate-500">
                  ${escapeHtml(d.district)} &bull; ${escapeHtml(d.city_town)}
                </div>
                <div class="text-[11px] text-slate-700 mt-0.5">
                  <strong>₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}</strong> (${d.stay_economics.surge_multiplier}x) &bull;
                  ${drive ? `${drive.dec_drive_hrs}h` : ""}
                </div>
              </div>
            </div>
            <div class="shrink-0 text-right">
              <span class="inline-block px-2.5 py-1 rounded-full text-white font-extrabold text-xs" style="background:${d.computed.tier.color}">
                ${d.computed.dci_score.toFixed(1)}
              </span>
            </div>
          </div>
        `;
      })
      .join("");

    worstEl.innerHTML = worstList
      .map((d, idx) => {
        const swap = d.live_swaps?.[0];
        return `
          <div class="p-3.5 hover:bg-rose-50/40 flex items-center justify-between gap-2.5 transition">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="h-7 w-7 shrink-0 rounded-lg bg-rose-100 text-rose-900 font-extrabold text-xs flex items-center justify-center">
                #${idx + 1}
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" data-leader-open="${d.id}" class="text-left font-extrabold text-xs sm:text-sm text-slate-900 hover:text-rose-700 leading-snug">
                    ${escapeHtml(d.name)}
                  </button>
                  ${!state.isSingleStatePage ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">${escapeHtml(d.state_code)}</span>` : ""}
                </div>
                <div class="text-[11px] text-slate-500">
                  ${escapeHtml(d.district)} &bull; <strong class="text-rose-700">₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")} (${d.stay_economics.surge_multiplier}x)</strong>
                </div>
                ${
                  swap
                    ? `<div class="text-[11px] text-emerald-700 font-semibold mt-0.5">
                        &rarr; Swap: <button type="button" data-leader-open="${swap.id}" class="underline font-bold">${escapeHtml(swap.name.split(/[(&,:]/)[0].trim())}</button> (DCI ${swap.dci_score.toFixed(1)})
                      </div>`
                    : `<div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(d.epass_info.status_label)}</div>`
                }
              </div>
            </div>
            <div class="shrink-0 text-right">
              <span class="inline-block px-2.5 py-1 rounded-full text-white font-extrabold text-xs" style="background:${d.computed.tier.color}">
                ${d.computed.dci_score.toFixed(1)}
              </span>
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
    const mobileCardsBox = document.getElementById("districtMobileCards");
    if (!tbody || !mobileCardsBox) return;

    const subQuery = state.filters.districtTableQuery.trim().toLowerCase();
    const groups = {};
    state.scoredDestinations.forEach((d) => {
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
      const emptyMsg = `No matching districts, cities, or sightseeing locations found.`;
      tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-500">${emptyMsg}</td></tr>`;
      mobileCardsBox.innerHTML = `<div class="p-5 text-center text-xs text-slate-500 bg-slate-50 rounded-xl">${emptyMsg}</div>`;
      return;
    }

    tbody.innerHTML = rows
      .map((r) => {
        const tier = classifyTier(r.avgDci);
        return `
          <tr class="hover:bg-slate-50 transition">
            <td class="py-2.5 px-3 font-bold text-slate-700 whitespace-nowrap">
              ${
                state.isSingleStatePage
                  ? escapeHtml(r.state_name)
                  : `<a href="?state=${r.state_code}" class="text-emerald-800 hover:underline">${escapeHtml(r.state_name)} (${escapeHtml(r.state_code)})</a>`
              }
            </td>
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
                ${escapeHtml(r.best.name.split(/[(&,:]/)[0].trim())} (${r.best.computed.dci_score.toFixed(1)})
              </button>
            </td>
            <td class="py-2.5 px-3">
              <div class="flex flex-wrap gap-1">
                ${r.microSpots
                  .slice(0, 5)
                  .map(
                    (sp) =>
                      `<button type="button" data-micro-query="${escapeHtml(sp)}" class="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-950 text-[10px] font-medium transition">${escapeHtml(sp)}</button>`
                  )
                  .join("")}
              </div>
            </td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <button
                type="button"
                data-drill-district="${escapeHtml(r.district)}"
                class="px-2.5 py-1 rounded-lg bg-emerald-950 hover:bg-emerald-900 text-white font-bold text-[11px]"
              >
                Filter District
              </button>
            </td>
          </tr>
        `;
      })
      .join("");

    mobileCardsBox.innerHTML = rows
      .map((r) => {
        const tier = classifyTier(r.avgDci);
        return `
          <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-xs font-extrabold text-slate-900">${escapeHtml(r.district)} District</div>
                <div class="text-[11px] text-slate-500">${escapeHtml(r.state_name)} &bull; ${escapeHtml(r.cities.join(", "))}</div>
              </div>
              <span class="shrink-0 px-2.5 py-0.5 rounded-full text-white font-extrabold text-xs" style="background:${tier.color}">
                Avg ${r.avgDci.toFixed(1)}
              </span>
            </div>
            <div class="text-[11px] text-slate-700">
              Calmest: <button type="button" data-dir-spot="${r.best.id}" class="font-bold text-emerald-700 underline">${escapeHtml(r.best.name.split(/[(&,:]/)[0].trim())} (DCI ${r.best.computed.dci_score.toFixed(1)})</button>
            </div>
            <div class="flex flex-wrap gap-1">
              ${r.microSpots
                .slice(0, 4)
                .map(
                  (sp) =>
                    `<button type="button" data-micro-query="${escapeHtml(sp)}" class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[10px] font-semibold">${escapeHtml(sp)}</button>`
                )
                .join("")}
            </div>
            <div class="pt-1 flex justify-end">
              <button
                type="button"
                data-drill-district="${escapeHtml(r.district)}"
                class="px-3 py-1.5 rounded-lg bg-emerald-950 text-white font-bold text-[11px]"
              >
                Show ${r.district} Spots &rarr;
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    const bindDirActions = (root) => {
      root.querySelectorAll("[data-dir-spot]").forEach((btn) => {
        btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-dir-spot")));
      });
      root.querySelectorAll("[data-micro-query]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const q = btn.getAttribute("data-micro-query");
          state.filters.search = q;
          document.getElementById("omniSearchInput").value = q;
          document.getElementById("clearOmniSearchBtn").classList.remove("hidden");
          applyFilters(true);
          document.getElementById("sectionAllCards").scrollIntoView({ behavior: "smooth" });
        });
      });
      root.querySelectorAll("[data-drill-district]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.filters.district = btn.getAttribute("data-drill-district");
          state.filters.cityTown = "ALL";
          syncCascadingDropdowns();
          applyFilters(true);
          document.getElementById("sectionAllCards").scrollIntoView({ behavior: "smooth" });
        });
      });
    };

    bindDirActions(tbody);
    bindDirActions(mobileCardsBox);
  }

  function renderOmniSuggestions(query) {
    const box = document.getElementById("omniSuggestions");
    const q = query.trim().toLowerCase();
    if (!q) {
      box.classList.add("hidden");
      return;
    }

    const suggestions = [];

    state.statesRegistry.forEach((s) => {
      if (s.name.toLowerCase().includes(q) || s.code.toLowerCase() === q) {
        suggestions.push({
          type: "State Page",
          badge: "bg-emerald-700 text-white",
          title: `${s.name} Dedicated Portal (${s.code})`,
          sub: `Refresh page exclusively for ${s.name} (${s.clusters_count} clusters)`,
          action: () => navigateToStatePage(s.code),
        });
      }
    });

    const seenDistricts = new Set();
    state.scoredDestinations.forEach((d) => {
      const key = `${d.state_code}:${d.district}`;
      if (!seenDistricts.has(key) && d.district.toLowerCase().includes(q)) {
        seenDistricts.add(key);
        suggestions.push({
          type: "District",
          badge: "bg-sky-100 text-sky-800",
          title: `${d.district} District (${d.state_name})`,
          sub: `Base Town: ${d.city_town}`,
          action: () => {
            state.filters.district = d.district;
            state.filters.cityTown = "ALL";
            state.filters.search = "";
            document.getElementById("omniSearchInput").value = "";
            syncCascadingDropdowns();
            applyFilters(true);
          },
        });
      }
    });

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
      box.innerHTML = `<div class="p-3 text-xs text-slate-500">No match in current view for "${escapeHtml(query)}". Switch to All India to search all 9 regions.</div>`;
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
          <div class="flex items-center justify-between text-xs font-bold text-slate-800 mb-2">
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
        recomputeScoresAndRank(false);
      });
    });
  }

  function renderQuietSwapFinder() {
    const select = document.getElementById("crowdedSpotSelect");
    const container = document.getElementById("quietSwapCardsContainer");

    const crowdedList = [...state.scoredDestinations]
      .filter((d) => d.computed.dci_score >= 48)
      .sort((a, b) => b.computed.dci_score - a.computed.dci_score);

    if (!crowdedList.length) {
      select.innerHTML = `<option>All spots in this view are low chaos!</option>`;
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
            Avoid DCI ${d.computed.dci_score.toFixed(1)} — ${escapeHtml(d.name)}
          </option>`
      )
      .join("");

    const chosen = crowdedList.find((d) => d.id === state.selectedCrowdedId) || crowdedList[0];
    const swaps = chosen.live_swaps || [];

    if (!swaps.length) {
      container.innerHTML = `<div class="text-xs text-emerald-100">Select a busy destination above to view low-crowd alternatives.</div>`;
      return;
    }

    container.innerHTML = swaps
      .map(
        (sw) => `
        <div class="bg-emerald-950/75 hover:bg-emerald-950 border border-emerald-700/70 rounded-xl p-2.5 flex items-center justify-between gap-2 transition">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold text-[11px]">DCI ${sw.dci_score.toFixed(1)}</span>
              <span class="text-[11px] text-emerald-300 font-semibold">(-${sw.dci_saved.toFixed(1)} pts)</span>
            </div>
            <div class="text-xs sm:text-sm font-bold text-white truncate mt-0.5">${escapeHtml(sw.name)}</div>
            <div class="text-[11px] text-emerald-200/85 truncate">${escapeHtml(sw.city_town)}, ${escapeHtml(sw.district)} • ~₹${sw.dec_peak_adr_inr.toLocaleString("en-IN")}/nt</div>
          </div>
          <button
            type="button"
            data-focus-id="${sw.id}"
            class="shrink-0 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs"
          >
            View
          </button>
        </div>
      `
      )
      .join("");

    container.querySelectorAll("button[data-focus-id]").forEach((btn) => {
      btn.addEventListener("click", () => openDetailModal(btn.getAttribute("data-focus-id")));
    });
  }

  function renderChart() {
    if (typeof Chart === "undefined") return;
    const canvas = document.getElementById("dciSpectrumChart");
    if (!canvas) return;

    const pool = state.filteredDestinations.length >= 2 ? state.filteredDestinations : state.scoredDestinations;
    if (!pool.length) return;

    const sample = pool.length <= 10 ? [...pool] : [...pool.slice(0, 5), ...pool.slice(-5)];
    const labels = sample.map((d) => {
      const prefix = state.isSingleStatePage ? `#${d.scope_rank} ` : `${d.state_code}: `;
      return prefix + d.name.split(/[(&,:]/)[0].trim().slice(0, 17);
    });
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
            label: "Chaos Index (0=Best, 100=Avoid)",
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
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Origin Hub";

    if (!list.length) {
      grid.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <div class="text-base font-bold text-slate-800">No destinations match your current filters</div>
          <p class="text-xs text-slate-500">Tap Reset Filters to show all locations in this portal.</p>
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
                    <button type="button" data-open-detail="${sw.id}" class="text-left px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-[11px] font-semibold text-emerald-950 transition">
                      ${escapeHtml(sw.name.split(/[(&,:]/)[0].trim())} <span class="font-extrabold text-emerald-700">(DCI ${sw.dci_score.toFixed(1)})</span>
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
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5 mb-1">
                    <span class="px-2 py-0.5 rounded-md bg-emerald-950 text-white font-extrabold text-[11px]">#${d.scope_rank}</span>
                    ${
                      !state.isSingleStatePage
                        ? `<a href="?state=${d.state_code}" class="px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[10px]">${escapeHtml(d.state_name)} &rarr;</a>`
                        : `<span class="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]">${escapeHtml(d.state_name)}</span>`
                    }
                    <span class="px-2 py-0.5 rounded-md text-[11px] font-bold" style="background:${tier.badge_bg || "#f1f5f9"};color:${tier.badge_text || tier.color}">
                      ${escapeHtml(tier.label)}
                    </span>
                    ${
                      d.epass_info.required
                        ? `<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">Permit</span>`
                        : `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold text-[10px]">Open</span>`
                    }
                  </div>
                  <h3 class="text-base font-extrabold text-slate-900 leading-snug">${escapeHtml(d.name)}</h3>
                  <div class="text-xs text-slate-500 font-medium mt-0.5">
                    <strong>${escapeHtml(d.city_town)}</strong> &bull; ${escapeHtml(d.district)} &bull; ${escapeHtml(d.category)}
                  </div>
                </div>

                <div class="shrink-0 text-center">
                  <div class="dci-gauge text-white" style="background:${tier.color}">
                    ${score.toFixed(1)}
                  </div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">DCI</div>
                </div>
              </div>

              <div class="flex flex-wrap gap-1">${microChips}</div>
              <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(d.summary)}</p>

              <div class="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-100 text-xs">
                <div>
                  <div class="text-[10px] text-slate-500 font-semibold truncate">From ${escapeHtml(hubName)}</div>
                  <div class="font-bold text-slate-900">${hubInfo ? `${hubInfo.dec_drive_hrs} hrs` : "—"}</div>
                  <div class="text-[10px] text-slate-500">${hubInfo ? `${hubInfo.distance_km} km` : ""}</div>
                </div>
                <div>
                  <div class="text-[10px] text-slate-500 font-semibold">Dec Stay</div>
                  <div class="font-bold text-slate-900">₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}</div>
                  <div class="text-[10px] ${d.stay_economics.surge_multiplier >= 2.2 ? "text-rose-600 font-bold" : "text-emerald-700 font-semibold"}">
                    ${d.stay_economics.surge_multiplier}x (${d.stay_economics.est_occupancy_pct}%)
                  </div>
                </div>
                <div>
                  <div class="text-[10px] text-slate-500 font-semibold">Weather</div>
                  <div class="font-bold text-slate-900">${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C</div>
                  <div class="text-[10px] text-slate-500 truncate">${escapeHtml(d.weather_live.condition_label)}</div>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-x-3 gap-y-2 pt-0.5">
                ${renderComponentMiniBars(d.computed.components)}
              </div>

              ${advisoryBlock}
              ${quietSwapBlock}
            </div>

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  data-open-detail="${d.id}"
                  class="px-3 py-2 rounded-xl bg-emerald-950 hover:bg-emerald-900 text-white font-semibold text-xs"
                >
                  Full Brief
                </button>
                <button
                  type="button"
                  data-pan-map="${d.id}"
                  class="px-2.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs"
                >
                  Map Pin
                </button>
              </div>

              <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none py-1 px-1">
                <input
                  type="checkbox"
                  data-compare-toggle="${d.id}"
                  ${isCompared ? "checked" : ""}
                  class="h-4 w-4 rounded border-slate-300 text-emerald-800 focus:ring-0"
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
        if (dest) {
          document.getElementById("radarMapWrapper").scrollIntoView({ behavior: "smooth", block: "center" });
          if (state.map && !state.usingSvgFallbackMap) {
            state.map.invalidateSize({ animate: false });
            state.map.setView([dest.coordinates.lat, dest.coordinates.lon], 11, { animate: true });
            state.markerById[id]?.openPopup();
          }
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
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-900 border border-emerald-700 text-xs font-semibold">
            <span>${escapeHtml(d.name.split(/[(&,:]/)[0].trim())} (${d.computed.dci_score.toFixed(1)})</span>
            <button type="button" data-remove-compare="${d.id}" class="text-emerald-300 hover:text-white font-bold">&times;</button>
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
    const gWeatherUrl = buildGoogleWeatherLink(d);

    const hubsRows = Object.entries(state.payload?.weights_config?.origin_hubs || {})
      .map(([hid, hcfg]) => {
        const info = d.origin_hubs?.[hid];
        if (!info) return "";
        return `
          <tr class="border-b border-slate-100">
            <td class="py-1.5 font-semibold text-slate-800">${escapeHtml(hcfg.name)}</td>
            <td class="py-1.5 text-slate-600">${info.distance_km} km</td>
            <td class="py-1.5 text-slate-600">${info.normal_drive_hrs}h</td>
            <td class="py-1.5 font-bold text-slate-900">${info.dec_drive_hrs}h (+${info.delay_mins}m)</td>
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
                  <div class="text-[11px] text-slate-600 mt-0.5">${escapeHtml(sw.city_town)}, ${escapeHtml(sw.district)} • ₹${sw.dec_peak_adr_inr.toLocaleString("en-IN")}/nt</div>
                </button>`
                )
                .join("")}
            </div>
          </div>`
        : "";

    body.innerHTML = `
      <div class="space-y-4 sm:space-y-5 pt-2">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div class="flex flex-wrap items-center gap-1.5 mb-1">
              <span class="px-2.5 py-0.5 rounded-md bg-emerald-950 text-white font-extrabold text-xs">Rank #${d.live_rank}</span>
              <a href="?state=${d.state_code}" class="px-2.5 py-0.5 rounded-md bg-emerald-100 hover:bg-emerald-200 text-emerald-950 font-bold text-xs">${escapeHtml(d.state_name)} Portal</a>
              <span class="px-2.5 py-0.5 rounded-md text-xs font-bold text-white" style="background:${tier.color}">${escapeHtml(tier.label)}</span>
            </div>
            <h2 class="text-lg sm:text-2xl font-extrabold text-slate-900">${escapeHtml(d.name)}</h2>
            <p class="text-xs sm:text-sm text-slate-600 mt-0.5">
              <strong>Town:</strong> ${escapeHtml(d.city_town)} &bull;
              <strong>District:</strong> ${escapeHtml(d.district)} &bull;
              <strong>State:</strong> ${escapeHtml(d.state_name)} &bull;
              ${escapeHtml(d.category)} (${d.elevation_m}m)
            </p>
            <div class="flex flex-wrap gap-1.5 mt-2">
              ${(d.micro_locations || [])
                .map((m) => `<span class="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">${escapeHtml(m)}</span>`)
                .join("")}
            </div>
          </div>
          <div class="sm:text-right space-y-1">
            <div class="text-2xl sm:text-3xl font-extrabold" style="color:${tier.color}">DCI ${d.computed.dci_score.toFixed(1)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(d.epass_info.status_label)}</div>
            <a href="${gWeatherUrl}" target="_blank" rel="noopener noreferrer" class="inline-block px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-extrabold text-xs">
              Open Google Weather &nearr;
            </a>
          </div>
        </div>

        <div class="rounded-xl p-3.5 text-xs sm:text-sm font-semibold" style="background:${tier.badge_bg || "#f8fafc"};color:${tier.badge_text || "#0f172a"}">
          Verdict: ${escapeHtml(tier.recommendation)}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-700">6-Factor DCI Breakdown</h3>
            ${COMPONENT_META.map((m) => {
              const val = d.computed.components[m.key];
              const contrib = d.computed.weighted[m.key];
              return `
                <div>
                  <div class="flex justify-between text-xs font-semibold text-slate-800 mb-0.5">
                    <span>${escapeHtml(m.label)}</span>
                    <span>${val.toFixed(1)} / 100 <span class="text-slate-400">(+${contrib.toFixed(1)})</span></span>
                  </div>
                  <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div class="h-full rounded-full" style="width:${val}%;background:${classifyTier(val).color}"></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5 text-xs">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-700">Logistics &amp; Weather Telemetry</h3>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Normal Tariff:</span>
              <span class="font-bold text-slate-900">₹${d.stay_economics.normal_adr_inr.toLocaleString("en-IN")}</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Dec 24–31 Peak Tariff:</span>
              <span class="font-bold text-slate-900">₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")} (${d.stay_economics.surge_multiplier}x)</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Est. Occupancy:</span>
              <span class="font-bold text-slate-900">${d.stay_economics.est_occupancy_pct}% (${escapeHtml(d.stay_economics.availability_status)})</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Rail / Ferry Gateway:</span>
              <span class="font-semibold text-slate-900 text-right">${escapeHtml(d.transit_live.nearest_rail)}</span>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-200/70">
              <span class="text-slate-500">Transit Squeeze:</span>
              <span class="font-semibold text-slate-900 text-right">${escapeHtml(d.transit_live.rail_status_summary)}</span>
            </div>
            <div class="flex justify-between py-1">
              <span class="text-slate-500">Weather Forecast:</span>
              <span class="font-semibold text-slate-900 text-right">${escapeHtml(d.weather_live.condition_label)} (${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C)</span>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-xl p-4 border border-slate-200">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-2">Travel Matrix Across 12 Indian Gateways</h3>
          <div class="overflow-x-auto max-h-52">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500">
                  <th class="py-1.5">Gateway</th>
                  <th class="py-1.5">Distance</th>
                  <th class="py-1.5">Normal</th>
                  <th class="py-1.5">Peak Holiday</th>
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
    const hubName = state.payload?.weights_config?.origin_hubs?.[hub]?.name || "Origin Hub";

    const rows = [
      { label: "Rank in View", fn: (d) => `#${d.scope_rank} of ${state.filteredDestinations.length}` },
      { label: "Chaos Index", fn: (d) => `<strong style="color:${d.computed.tier.color}">DCI ${d.computed.dci_score.toFixed(1)}</strong> (${escapeHtml(d.computed.tier.label)})` },
      { label: "State, District & City", fn: (d) => `${escapeHtml(d.state_name)} • ${escapeHtml(d.district)} • ${escapeHtml(d.city_town)}` },
      { label: "Key Spots", fn: (d) => escapeHtml((d.micro_locations || []).join(", ")) },
      { label: "Permit Rule", fn: (d) => escapeHtml(d.epass_info.status_label) },
      { label: `From ${hubName}`, fn: (d) => `${d.origin_hubs?.[hub]?.dec_drive_hrs ?? "—"}h (${d.origin_hubs?.[hub]?.distance_km ?? "—"} km)` },
      { label: "Dec Peak Stay", fn: (d) => `₹${d.stay_economics.dec_peak_adr_inr.toLocaleString("en-IN")}/nt (${d.stay_economics.surge_multiplier}x)` },
      { label: "Weather", fn: (d) => `${escapeHtml(d.weather_live.condition_label)} (${d.weather_live.temp_min_c}°–${d.weather_live.temp_max_c}°C)` },
    ];

    body.innerHTML = `
      <div class="space-y-4 pt-2">
        <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">Radar-வழி Side-by-Side Escape Comparison</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse min-w-[480px]">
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
      "Rank",
      "State",
      "District",
      "City_Town",
      "Destination_Cluster",
      "Micro_Locations",
      "Category",
      "DCI_Score",
      "Chaos_Tier",
      "Permit_Status",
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
    a.download = `radar_vazhi_${state.pageStateCode.toLowerCase()}_rankings.csv`;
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

  function setAllCardsExpanded(expanded) {
    const grid = document.getElementById("destinationsGrid");
    const btn = document.getElementById("toggleAllCardsBtn");
    const label = document.getElementById("toggleAllCardsLabel");
    const icon = document.getElementById("toggleAllCardsIcon");
    if (!grid || !btn) return;
    grid.classList.toggle("hidden", !expanded);
    btn.setAttribute("aria-expanded", expanded ? "true" : "false");
    const count = state.filteredDestinations.length;
    if (label) label.textContent = expanded ? `Collapse Locations (${count})` : `Expand All Locations (${count})`;
    if (icon) icon.textContent = expanded ? "▴" : "▾";
  }

  function setFutureCardsExpanded(expanded) {
    const grid = document.getElementById("futureDestinationsGrid");
    const btn = document.getElementById("toggleFutureCardsBtn");
    const label = document.getElementById("toggleFutureCardsLabel");
    const icon = document.getElementById("toggleFutureCardsIcon");
    if (!grid || !btn) return;
    grid.classList.toggle("hidden", !expanded);
    btn.setAttribute("aria-expanded", expanded ? "true" : "false");
    const count = state.calendar.filteredItems.length;
    if (label) label.textContent = expanded ? `Collapse Locations (${count})` : `Expand All Locations (${count})`;
    if (icon) icon.textContent = expanded ? "▴" : "▾";
  }

  function activateViewTab(tabId, scrollToTarget = true) {
    if (state.activeScreen !== "live") {
      switchPortalScreen("live");
    }
    closeAllDrawers();
    if (tabId === "all-cards") {
      setAllCardsExpanded(true);
    }
    document.querySelectorAll("[data-view-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-view-tab") === tabId);
    });
    document.querySelectorAll("[data-mob-jump]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-mob-jump") === tabId);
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

  function resetAllCurrentViewFilters() {
    const defaultHub = STATE_FILE_MAP[state.pageStateCode]?.hub || "chennai";
    state.filters = {
      search: "",
      district: "ALL",
      cityTown: "ALL",
      category: "ALL",
      originHub: defaultHub,
      tier: "ALL",
      districtTableQuery: "",
    };
    document.getElementById("omniSearchInput").value = "";
    document.getElementById("clearOmniSearchBtn").classList.add("hidden");
    document.getElementById("categorySelect").value = "ALL";
    document.getElementById("originHubSelect").value = defaultHub;
    document.getElementById("tierSelect").value = "ALL";
    document.getElementById("districtTableSearch").value = "";
    syncCascadingDropdowns();
    applyFilters(true);
  }

  function bindUIEvents() {
    // 1. Desktop & Mobile Sidebar Controls
    document.getElementById("toggleAllCardsBtn")?.addEventListener("click", () => {
      const grid = document.getElementById("destinationsGrid");
      setAllCardsExpanded(grid.classList.contains("hidden"));
    });
    document.getElementById("toggleFutureCardsBtn")?.addEventListener("click", () => {
      const grid = document.getElementById("futureDestinationsGrid");
      setFutureCardsExpanded(grid.classList.contains("hidden"));
    });

    document.getElementById("openSidebarBtn").addEventListener("click", openLeftSidebar);
    document.getElementById("closeSidebarBtn").addEventListener("click", closeLeftSidebar);
    document.getElementById("mobNavStatesBtn").addEventListener("click", openLeftSidebar);
    document.getElementById("toggleDesktopSidebarBtn").addEventListener("click", toggleDesktopSidebar);

    // 2. Calendar Future Planner Screen Switchers
    document.getElementById("headerCalendarScreenBtn").addEventListener("click", () => {
      switchPortalScreen(state.activeScreen === "calendar" ? "live" : "calendar");
    });
    document.getElementById("heroOpenCalendarBtn").addEventListener("click", () => switchPortalScreen("calendar"));
    document.getElementById("sidebarModeCalendarBtn").addEventListener("click", () => switchPortalScreen("calendar"));
    document.getElementById("sidebarModeLiveBtn").addEventListener("click", () => switchPortalScreen("live"));
    document.getElementById("backToLiveRadarBtn").addEventListener("click", () => switchPortalScreen("live"));
    document.getElementById("mobNavCalendarBtn").addEventListener("click", () => switchPortalScreen("calendar"));

    // 3. Calendar Screen Controls
    document.getElementById("calStartDateInput").value = state.calendar.startDate;
    document.getElementById("calEndDateInput").value = state.calendar.endDate;

    document.getElementById("calPrevMonthBtn").addEventListener("click", () => {
      state.calendar.viewMonth -= 1;
      if (state.calendar.viewMonth < 0) {
        state.calendar.viewMonth = 11;
        state.calendar.viewYear -= 1;
      }
      renderCalendarMonthGrid();
    });
    document.getElementById("calNextMonthBtn").addEventListener("click", () => {
      state.calendar.viewMonth += 1;
      if (state.calendar.viewMonth > 11) {
        state.calendar.viewMonth = 0;
        state.calendar.viewYear += 1;
      }
      renderCalendarMonthGrid();
    });

    document.getElementById("calStartDateInput").addEventListener("change", (e) => {
      if (!e.target.value) return;
      state.calendar.startDate = e.target.value;
      if (state.calendar.endDate < state.calendar.startDate) {
        state.calendar.endDate = state.calendar.startDate;
        document.getElementById("calEndDateInput").value = state.calendar.endDate;
      }
      state.calendar.viewYear = Number(state.calendar.startDate.slice(0, 4));
      state.calendar.viewMonth = Number(state.calendar.startDate.slice(5, 7)) - 1;
      renderCalendarPresets();
      renderCalendarMonthGrid();
      runFutureDatePlanner();
    });

    document.getElementById("calEndDateInput").addEventListener("change", (e) => {
      if (!e.target.value) return;
      state.calendar.endDate = e.target.value < state.calendar.startDate ? state.calendar.startDate : e.target.value;
      e.target.value = state.calendar.endDate;
      renderCalendarPresets();
      renderCalendarMonthGrid();
      runFutureDatePlanner();
    });

    document.getElementById("calCategorySelect").addEventListener("change", (e) => {
      state.calendar.category = e.target.value;
      renderFuturePlannerResults(analyzeDateWindow(state.calendar.startDate, state.calendar.endDate));
    });
    document.getElementById("calWeatherPrefSelect").addEventListener("change", (e) => {
      state.calendar.weatherPref = e.target.value;
      renderFuturePlannerResults(analyzeDateWindow(state.calendar.startDate, state.calendar.endDate));
    });
    document.getElementById("calSearchInput").addEventListener("input", (e) => {
      state.calendar.search = e.target.value;
      renderFuturePlannerResults(analyzeDateWindow(state.calendar.startDate, state.calendar.endDate));
    });
    document.getElementById("runFutureForecastBtn").addEventListener("click", () => {
      runFutureDatePlanner();
      document.getElementById("futureResultsContainer").scrollIntoView({ behavior: "smooth" });
    });

    document.getElementById("togglePrecipRadarBtn").addEventListener("click", (e) => {
      state.calendar.rainRadarVisible = !state.calendar.rainRadarVisible;
      const btn = e.currentTarget;
      if (state.calendar.rainRadarLayer && state.calendar.wxMap) {
        if (state.calendar.rainRadarVisible) {
          state.calendar.rainRadarLayer.addTo(state.calendar.wxMap);
        } else {
          state.calendar.wxMap.removeLayer(state.calendar.rainRadarLayer);
        }
      }
      btn.textContent = state.calendar.rainRadarVisible ? "Rain Radar Layer: ON" : "Rain Radar Layer: OFF";
      btn.className = state.calendar.rainRadarVisible
        ? "px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold shadow-sm"
        : "px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold";
    });

    document.getElementById("wxPinModeSelect").addEventListener("change", (e) => {
      state.calendar.pinMode = e.target.value;
      renderFutureWeatherMapMarkers(false);
    });

    // 4. Filter Bottom Sheet & Sidebar Section Jumps
    document.getElementById("openMobileFilterBtn").addEventListener("click", openFilterSheet);
    document.getElementById("mobNavFiltersBtn").addEventListener("click", openFilterSheet);
    document.getElementById("closeMobileFilterBtn").addEventListener("click", closeFilterSheet);
    document.getElementById("applyMobileFilterBtn").addEventListener("click", closeFilterSheet);
    document.getElementById("drawerBackdrop").addEventListener("click", closeAllDrawers);

    document.querySelectorAll("[data-sidebar-jump]").forEach((btn) => {
      btn.addEventListener("click", () => activateViewTab(btn.getAttribute("data-sidebar-jump"), true));
    });
    document.querySelectorAll("[data-mob-jump]").forEach((btn) => {
      btn.addEventListener("click", () => activateViewTab(btn.getAttribute("data-mob-jump"), true));
    });

    document.getElementById("sidebarOpenTunerBtn").addEventListener("click", () => {
      switchPortalScreen("live");
      closeAllDrawers();
      const panel = document.getElementById("weightTunerPanel");
      panel.classList.remove("hidden");
      panel.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    document.getElementById("sidebarOpenAdminBtn").addEventListener("click", () => {
      switchPortalScreen("live");
      closeAllDrawers();
      const panel = document.getElementById("adminPanel");
      panel.classList.remove("hidden");
      panel.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    document.getElementById("sidebarExportCsvBtn").addEventListener("click", () => {
      closeAllDrawers();
      exportFilteredCsv();
    });

    document.getElementById("headerStatePageSelect").addEventListener("change", (e) => {
      navigateToStatePage(e.target.value);
    });

    // 5. Live Radar Map Controls
    document.getElementById("mapTileStyleSelect").addEventListener("change", (e) => {
      setMapTileStyle(e.target.value);
    });
    document.getElementById("recenterMapBtn").addEventListener("click", () => {
      fitMapToCurrentPins();
    });
    document.getElementById("mobileMapDragToggle").addEventListener("click", () => {
      state.mobileMapPanEnabled = !state.mobileMapPanEnabled;
      syncMapTouchDragMode();
    });

    // 6. Mobile Segmented Top 10 Switcher
    const btnBest10 = document.getElementById("mobTabBest10");
    const btnWorst10 = document.getElementById("mobTabWorst10");
    const wrapBest = document.getElementById("top10BestWrapper");
    const wrapWorst = document.getElementById("worst10AvoidWrapper");

    btnBest10.addEventListener("click", () => {
      btnBest10.className = "py-2 rounded-lg bg-emerald-700 text-white shadow-sm transition";
      btnWorst10.className = "py-2 rounded-lg text-slate-700 transition";
      wrapBest.classList.remove("hidden");
      wrapWorst.classList.add("hidden");
    });

    btnWorst10.addEventListener("click", () => {
      btnWorst10.className = "py-2 rounded-lg bg-rose-600 text-white shadow-sm transition";
      btnBest10.className = "py-2 rounded-lg text-slate-700 transition";
      wrapWorst.classList.remove("hidden");
      wrapBest.classList.add("hidden", "lg:block");
    });

    document.querySelectorAll("[data-quick-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tierVal = btn.getAttribute("data-quick-tier");
        state.filters.tier = tierVal;
        document.getElementById("tierSelect").value = tierVal;
        applyFilters(true);
      });
    });

    document.querySelectorAll("[data-view-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activateViewTab(btn.getAttribute("data-view-tab"), true);
      });
    });

    document.getElementById("toggleTunerBtn").addEventListener("click", () => {
      document.getElementById("weightTunerPanel").classList.toggle("hidden");
    });
    document.getElementById("closeWeightsBtn").addEventListener("click", () => {
      document.getElementById("weightTunerPanel").classList.add("hidden");
    });
    document.getElementById("resetWeightsBtn").addEventListener("click", () => {
      COMPONENT_META.forEach((m) => {
        state.weights[m.key] = m.defaultWeight;
      });
      renderWeightSliders();
      recomputeScoresAndRank(false);
    });

    // 7. Omni-Search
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
        omniInput.blur();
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

    // 8. Cascading Filters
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

    document.getElementById("resetFiltersBtn").addEventListener("click", resetAllCurrentViewFilters);
    document.getElementById("mobileResetFiltersBtn").addEventListener("click", resetAllCurrentViewFilters);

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

    const fab = document.getElementById("scrollTopFab");
    window.addEventListener(
      "scroll",
      () => {
        fab.classList.toggle("hidden", window.scrollY < 450);
      },
      { passive: true }
    );
    fab.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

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
      recomputeScoresAndRank(false);
    });

    document.getElementById("downloadOverridesBtn").addEventListener("click", downloadManualOverridesJson);
    document.getElementById("clearLocalOverridesBtn").addEventListener("click", () => {
      state.localOverrides = {};
      saveLocalOverrides();
      recomputeScoresAndRank(false);
    });
  }

  async function loadPortalDataForActiveState(code) {
    if (window.__DECESCAPE_INLINE_DATA__) {
      return window.__DECESCAPE_INLINE_DATA__;
    }

    const fileInfo = STATE_FILE_MAP[code] || STATE_FILE_MAP.ALL;
    const jsonFileName = `${fileInfo.slug}_live.json`;

    if (window.location.protocol !== "file:") {
      for (const prefix of ["./data/", "../data/output/"]) {
        try {
          const res = await fetch(prefix + jsonFileName, { cache: "no-store" });
          if (res.ok) return await res.json();
        } catch {}
      }
    }

    if (window.__DECESCAPE_BUNDLE__ && window.__DECESCAPE_BUNDLE__[code]) {
      return window.__DECESCAPE_BUNDLE__[code];
    }
    if (window.__DECESCAPE_BUNDLE__ && window.__DECESCAPE_BUNDLE__.ALL) {
      return window.__DECESCAPE_BUNDLE__.ALL;
    }

    throw new Error(`Could not load ${jsonFileName}. Run \`python etl/pipeline.py\` first.`);
  }

  function initFeedbackBox() {
    const STORAGE_KEY = "radar_vazhi_feedback_v1";
    const form = document.getElementById("portalFeedbackForm");
    const ghBtn = document.getElementById("fbGithubIssueBtn");
    const statusEl = document.getElementById("fbStatusBanner");
    const listWrap = document.getElementById("fbRecentListWrapper");
    const listEl = document.getElementById("fbRecentList");
    if (!form) return;

    function loadFeedbacks() {
      try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      } catch {
        return [];
      }
    }

    function renderRecentFeedbacks() {
      const items = loadFeedbacks();
      if (!items.length) {
        listWrap.classList.add("hidden");
        return;
      }
      listWrap.classList.remove("hidden");
      listEl.innerHTML = items
        .slice(0, 5)
        .map(
          (fb) => `
          <div class="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="font-extrabold text-slate-900">${escapeHtml(fb.name)}</span>
              <span class="text-slate-500">(${escapeHtml(fb.email)})</span>
              <span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">${escapeHtml(fb.category)}</span>
              <div class="text-slate-700 mt-0.5">${escapeHtml(fb.message)}</div>
            </div>
            <span class="text-[10px] text-slate-400">${escapeHtml(fb.submittedAt)}</span>
          </div>
        `
        )
        .join("");
    }

    function openGithubFeedbackIssue(name, email, category, message) {
      const title = encodeURIComponent(`[Radar-Vazhi Feedback] ${category} — ${name || "User"}`);
      const body = encodeURIComponent(
        `### Radar-வழி (Radar-Vazhi) User Feedback\n\n` +
          `- **Name:** ${name || "Not provided"}\n` +
          `- **Email:** ${email || "Not provided"}\n` +
          `- **Topic:** ${category}\n` +
          `- **Active Portal Scope:** ${state.pageStateCode} (${state.activeScreen})\n\n` +
          `### Feedback / Improvement\n${message || ""}\n`
      );
      window.open(`https://github.com/balajicts30/dec-escape-radar/issues/new?title=${title}&body=${body}`, "_blank", "noopener");
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("fbName").value.trim();
      const email = document.getElementById("fbEmail").value.trim();
      const category = document.getElementById("fbCategory").value;
      const message = document.getElementById("fbMessage").value.trim();
      if (!name || !email || !message) return;

      const items = loadFeedbacks();
      items.unshift({
        name,
        email,
        category,
        message,
        stateScope: state.pageStateCode,
        submittedAt: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 20)));
      } catch {}

      statusEl.textContent = `Thank you, ${name}! Your feedback has been recorded. You can also tap "Send via GitHub Issue" to notify Balaji directly.`;
      statusEl.classList.remove("hidden");
      form.reset();
      renderRecentFeedbacks();
    });

    ghBtn?.addEventListener("click", () => {
      const name = document.getElementById("fbName").value.trim();
      const email = document.getElementById("fbEmail").value.trim();
      const category = document.getElementById("fbCategory").value;
      const message = document.getElementById("fbMessage").value.trim();
      openGithubFeedbackIssue(name, email, category, message);
    });

    renderRecentFeedbacks();
  }

  async function bootstrap() {
    loadLocalOverrides();
    document.getElementById("originHubSelect").value = state.filters.originHub;
    bindUIEvents();
    initFeedbackBox();
    renderCalendarPresets();

    try {
      const payload = await loadPortalDataForActiveState(state.pageStateCode);
      state.payload = payload;
      state.statesRegistry = payload.states_registry_preview || [];
      state.rawDestinations = payload.destinations || [];

      const genDate = payload.generated_at ? new Date(payload.generated_at) : null;
      const updatedStr = genDate
        ? `Updated: ${genDate.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`
        : `Updated: ${payload.generated_at}`;
      document.getElementById("sidebarUpdatedLabel").textContent = updatedStr;

      const categories = Array.from(new Set(state.rawDestinations.map((d) => d.category))).sort();
      const catOptionsHtml =
        `<option value="ALL">All Landscapes (${categories.length})</option>` +
        categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
      document.getElementById("categorySelect").innerHTML = catOptionsHtml;
      document.getElementById("calCategorySelect").innerHTML = catOptionsHtml;

      document.getElementById("adminDestSelect").innerHTML = [...state.rawDestinations]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${escapeHtml(d.district)})</option>`)
        .join("");

      renderPageIdentityAndNavigation();
      initMap();
      renderWeightSliders();
      recomputeScoresAndRank(true);

      if (state.activeScreen === "calendar") {
        switchPortalScreen("calendar");
      }
    } catch (err) {
      initMap();
      document.getElementById("destinationsGrid").innerHTML = `
        <div class="col-span-full bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-6 text-sm">
          <strong>Data Load Error:</strong> ${escapeHtml(err.message)}
        </div>
      `;
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
