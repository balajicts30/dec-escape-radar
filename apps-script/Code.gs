/**
 * DecEscape Radar — Track B Native Google Sheets + Apps Script Web App Backend
 *
 * Capabilities:
 *  1. doGet(e): Renders Google Sites-embeddable portal (`XFrameOptionsMode.ALLOWALL`), or returns raw JSON when `?format=json`.
 *  2. doPost(e): Secure webhook receiver for `etl/connectors/sheets_sync.py` to push freshly computed `tamil_nadu_live.json`
 *     directly into the attached Google Sheet (`Destinations_Live` + `Raw_JSON_Store` tabs).
 *  3. onFormSubmit(e): Optional Google Form crowd-report handler allowing field volunteers to submit live advisories/deltas.
 *  4. recomputeInSheet(): Pure Apps Script DCI recalculation & Low->High Sheet sorter when edited directly inside Google Sheets.
 */

const SHEET_TAB_DESTINATIONS = "Destinations_Live";
const SHEET_TAB_OVERRIDES = "Field_Overrides";
const SHEET_TAB_JSON_CACHE = "Payload_Cache";

const DEFAULT_WEIGHTS = {
  crowd_pressure: 0.25,
  hotel_surge: 0.22,
  highway_gridlock: 0.20,
  transit_squeeze: 0.15,
  epass_friction: 0.10,
  weather_disruption: 0.08
};

/**
 * Serves the Google Sites-ready Web App (with XFrameOptionsMode.ALLOWALL) or JSON API.
 */
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.format === "json") {
    const payload = getStoredPayload_();
    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const template = HtmlService.createTemplateFromFile("Index");
  template.initialPayloadJson = JSON.stringify(getStoredPayload_());

  return template
    .evaluate()
    .setTitle("DecEscape Radar — Tamil Nadu December Chaos Index")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/**
 * Receives live ETL payload pushes from Python (`etl/connectors/sheets_sync.py`)
 * or manual override submissions from the Apps Script UI.
 */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    const configuredToken = PropertiesService.getScriptProperties().getProperty("WEBHOOK_TOKEN") || "";

    if (configuredToken && body.token !== configuredToken) {
      return jsonResponse_({ ok: false, error: "Unauthorized webhook token" });
    }

    if (body.action === "submit_override" && body.override) {
      saveOverrideRow_(body.override);
      return jsonResponse_({ ok: true, mode: "override_saved" });
    }

    if (body.payload && Array.isArray(body.payload.destinations)) {
      persistEtlPayloadToSheets_(body.payload);
      return jsonResponse_({
        ok: true,
        clusters_synced: body.payload.destinations.length,
        updated_at: new Date().toISOString()
      });
    }

    return jsonResponse_({ ok: false, error: "Unrecognized payload schema" });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * Client-callable Apps Script RPC from Index.html (`google.script.run.submitFieldOverride(...)`).
 */
function submitFieldOverride(entry) {
  saveOverrideRow_(entry);
  return getStoredPayload_();
}

/**
 * Google Form trigger handler: attach a Form with columns
 * [Timestamp, Destination_ID, Crowd_Delta, Gridlock_Delta, Field_Advisory]
 */
function onFormSubmit(e) {
  if (!e || !e.values) return;
  const [, destId, crowdDelta, gridlockDelta, advisory] = e.values;
  if (!destId) return;
  saveOverrideRow_({
    id: String(destId).trim(),
    crowd_pressure_delta: Number(crowdDelta) || 0,
    highway_gridlock_delta: Number(gridlockDelta) || 0,
    advisory: String(advisory || "").trim()
  });
}

function saveOverrideRow_(ov) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_TAB_OVERRIDES);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_TAB_OVERRIDES);
    sheet.appendRow(["timestamp", "id", "crowd_pressure_delta", "highway_gridlock_delta", "advisory"]);
  }
  sheet.appendRow([
    new Date().toISOString(),
    ov.id,
    Number(ov.crowd_pressure_delta) || 0,
    Number(ov.highway_gridlock_delta) || 0,
    ov.advisory || ""
  ]);
}

function persistEtlPayloadToSheets_(payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Store chunked JSON in Payload_Cache tab (handles >50KB payloads cleanly across rows)
  let cacheSheet = ss.getSheetByName(SHEET_TAB_JSON_CACHE);
  if (!cacheSheet) {
    cacheSheet = ss.insertSheet(SHEET_TAB_JSON_CACHE);
  }
  cacheSheet.clear();
  const rawJson = JSON.stringify(payload);
  const chunkSize = 45000;
  const chunks = [];
  for (let i = 0; i < rawJson.length; i += chunkSize) {
    chunks.push([rawJson.slice(i, i + chunkSize)]);
  }
  cacheSheet.getRange(1, 1, chunks.length, 1).setValues(chunks);

  // 2. Write human-readable sorted table to Destinations_Live tab (Low -> High DCI)
  let destSheet = ss.getSheetByName(SHEET_TAB_DESTINATIONS);
  if (!destSheet) {
    destSheet = ss.insertSheet(SHEET_TAB_DESTINATIONS);
  }
  destSheet.clear();
  const headers = [
    "Rank", "ID", "Destination", "District", "Category",
    "DCI_Score", "Tier", "Crowd", "Hotel_Surge", "Gridlock",
    "Transit", "EPass", "Weather", "Peak_ADR_INR", "Top_Quiet_Swap", "Live_Advisory"
  ];
  const rows = [headers];
  payload.destinations.forEach(function(d) {
    const c = d.dci.components;
    const swap = (d.quiet_swaps_resolved && d.quiet_swaps_resolved.length)
      ? d.quiet_swaps_resolved[0].name + " (DCI " + d.quiet_swaps_resolved[0].dci_score + ")"
      : "Low-Chaos Pick";
    rows.push([
      d.rank, d.id, d.name, d.district, d.category,
      d.dci.dci_score, d.dci.tier_label,
      c.crowd_pressure, c.hotel_surge, c.highway_gridlock,
      c.transit_squeeze, c.epass_friction, c.weather_disruption,
      d.stay_economics.dec_peak_adr_inr, swap, d.live_advisory || ""
    ]);
  });
  destSheet.getRange(1, 1, rows.length, headers.length).setValues(rows);
  destSheet.setFrozenRows(1);
}

function getStoredPayload_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) {
    const cacheSheet = ss.getSheetByName(SHEET_TAB_JSON_CACHE);
    if (cacheSheet && cacheSheet.getLastRow() > 0) {
      const values = cacheSheet.getRange(1, 1, cacheSheet.getLastRow(), 1).getValues();
      const joined = values.map(function(r) { return r[0]; }).join("");
      if (joined) {
        const parsed = JSON.parse(joined);
        return applySheetOverrides_(ss, parsed);
      }
    }
  }
  // Built-in minimal bootstrap notice if Sheet hasn't received initial ETL push yet
  return {
    schema_version: "1.0.0",
    generated_at: new Date().toISOString(),
    global_banner: "Connect ETL Webhook (`APPS_SCRIPT_WEBHOOK_URL`) or paste `tamil_nadu_live.json` into Payload_Cache tab to populate all 55 Tamil Nadu clusters.",
    state: { code: "TN", slug: "tamil_nadu", name: "Tamil Nadu", center: { lat: 10.9, lon: 78.45, zoom: 7 } },
    destinations: []
  };
}

function applySheetOverrides_(ss, payload) {
  const ovSheet = ss.getSheetByName(SHEET_TAB_OVERRIDES);
  if (!ovSheet || ovSheet.getLastRow() < 2 || !Array.isArray(payload.destinations)) {
    return payload;
  }
  const rows = ovSheet.getRange(2, 1, ovSheet.getLastRow() - 1, 5).getValues();
  const latestById = {};
  rows.forEach(function(r) {
    const id = String(r[1] || "").trim();
    if (id) {
      latestById[id] = {
        crowd_pressure_delta: Number(r[2]) || 0,
        highway_gridlock_delta: Number(r[3]) || 0,
        advisory: String(r[4] || "").trim()
      };
    }
  });

  payload.destinations.forEach(function(d) {
    const ov = latestById[d.id];
    if (!ov) return;
    const c = d.dci.components;
    c.crowd_pressure = Math.max(0, Math.min(100, c.crowd_pressure + ov.crowd_pressure_delta));
    c.highway_gridlock = Math.max(0, Math.min(100, c.highway_gridlock + ov.highway_gridlock_delta));
    let score =
      c.crowd_pressure * DEFAULT_WEIGHTS.crowd_pressure +
      c.hotel_surge * DEFAULT_WEIGHTS.hotel_surge +
      c.highway_gridlock * DEFAULT_WEIGHTS.highway_gridlock +
      c.transit_squeeze * DEFAULT_WEIGHTS.transit_squeeze +
      c.epass_friction * DEFAULT_WEIGHTS.epass_friction +
      c.weather_disruption * DEFAULT_WEIGHTS.weather_disruption;
    d.dci.dci_score = Math.round(Math.max(0, Math.min(100, score)) * 10) / 10;
    if (ov.advisory) d.live_advisory = ov.advisory;
  });

  payload.destinations.sort(function(a, b) {
    return a.dci.dci_score - b.dci.dci_score;
  });
  payload.destinations.forEach(function(d, idx) {
    d.rank = idx + 1;
  });
  return payload;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
