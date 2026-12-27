"""DecEscape Radar Automated Multi-State ETL Pipeline.

Aggregates December holiday tourism telemetry across all active Indian states
(Tamil Nadu 38/38 districts + Kerala + Karnataka + Goa + Himachal Pradesh = 96 curated clusters),
computes the 0–100 December Chaos Index (DCI), ranks strictly Low -> High, attaches Quiet Swaps,
computes Top 10 Best & Worst 10 Gridlock lists + District/City rollups, and emits:
  - Per-state live JSONs (`data/output/<state>_live.json` & `docs/data/<state>_live.json`)
  - Unified All-India live JSON (`data/output/india_all_live.json` & `docs/data/india_all_live.json`)
"""

from __future__ import annotations
import argparse
import copy
import datetime as dt
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from etl.connectors.hotels_serpapi import fetch_hotel_surge
from etl.connectors.sheets_sync import fetch_sheets_overrides, push_live_payload_to_apps_script
from etl.connectors.traffic_routes import fetch_traffic_gridlock
from etl.connectors.transit_status import fetch_transit_status
from etl.connectors.weather_openmeteo import fetch_weather_batch
from etl.scoring import (
    apply_override_deltas,
    attach_quiet_swap_summaries,
    compute_dci,
    rank_destinations_low_to_high,
)


def _load_dotenv_if_present(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def _read_json(path: Path) -> Dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _ist_now_iso() -> str:
    ist = dt.timezone(dt.timedelta(hours=5, minutes=30))
    return dt.datetime.now(ist).replace(microsecond=0).isoformat()


def _summarize_ranked_collection(ranked: List[Dict[str, Any]]) -> Dict[str, Any]:
    scores = [d["dci"]["dci_score"] for d in ranked]
    districts_covered = sorted({f"{d['district']} ({d.get('state_code', 'TN')})" for d in ranked})
    unique_district_names = sorted({d["district"] for d in ranked})
    cities_covered = sorted({d.get("city_town", d["district"]) for d in ranked})
    micro_locs_count = sum(len(d.get("micro_locations", [])) for d in ranked)

    tier_counts = {"serene": 0, "pleasant": 0, "busy": 0, "gridlock": 0}
    for d in ranked:
        tid = d["dci"]["tier_id"]
        tier_counts[tid] = tier_counts.get(tid, 0) + 1

    def _brief(d: Mapping[str, Any]) -> Dict[str, Any]:
        return {
            "rank": d["rank"],
            "id": d["id"],
            "name": d["name"],
            "state_code": d.get("state_code", "TN"),
            "state_name": d.get("state_name", "Tamil Nadu"),
            "district": d["district"],
            "city_town": d.get("city_town", d["district"]),
            "category": d["category"],
            "dci_score": d["dci"]["dci_score"],
            "tier_label": d["dci"]["tier_label"],
            "tier_color": d["dci"]["tier_color"],
            "dec_peak_adr_inr": d["stay_economics"]["dec_peak_adr_inr"],
            "surge_multiplier": d["stay_economics"]["surge_multiplier"],
            "epass_required": d["epass_info"]["required"],
            "top_quiet_swap": (
                d["quiet_swaps_resolved"][0]["name"]
                if d.get("quiet_swaps_resolved")
                else None
            ),
        }

    top_10_best = [_brief(d) for d in ranked[:10]]
    worst_10_avoid = [_brief(d) for d in reversed(ranked[-10:])]

    # District-level summary table sorted Low -> High average DCI
    district_buckets: Dict[str, List[Dict[str, Any]]] = {}
    for d in ranked:
        key = f"{d.get('state_code', 'TN')}::{d['district']}"
        district_buckets.setdefault(key, []).append(d)

    district_rollups = []
    for key, items in district_buckets.items():
        st_code, dist_name = key.split("::", 1)
        d_scores = [x["dci"]["dci_score"] for x in items]
        best_spot = items[0]
        worst_spot = items[-1]
        district_rollups.append(
            {
                "state_code": st_code,
                "state_name": items[0].get("state_name", st_code),
                "district": dist_name,
                "clusters_count": len(items),
                "cities": sorted({x.get("city_town", dist_name) for x in items}),
                "avg_dci": round(sum(d_scores) / len(d_scores), 1),
                "min_dci": min(d_scores),
                "max_dci": max(d_scores),
                "best_location_id": best_spot["id"],
                "best_location_name": best_spot["name"],
                "worst_location_id": worst_spot["id"],
                "worst_location_name": worst_spot["name"],
            }
        )
    district_rollups.sort(key=lambda r: (r["avg_dci"], r["min_dci"], r["district"]))

    return {
        "total_clusters": len(ranked),
        "districts_covered_count": len(unique_district_names),
        "state_district_pairs_count": len(districts_covered),
        "cities_covered_count": len(cities_covered),
        "micro_locations_count": micro_locs_count,
        "districts_covered": unique_district_names,
        "lowest_dci": min(scores) if scores else 0.0,
        "highest_dci": max(scores) if scores else 0.0,
        "median_dci": round(sorted(scores)[len(scores) // 2], 1) if scores else 0.0,
        "mean_dci": round(sum(scores) / max(1, len(scores)), 1) if scores else 0.0,
        "tier_counts": tier_counts,
        "top_3_serene_picks": top_10_best[:3],
        "top_3_avoid_gridlock": worst_10_avoid[:3],
        "top_10_best_locations": top_10_best,
        "worst_10_avoid_locations": worst_10_avoid,
        "district_rollups": district_rollups,
    }


def run_state_etl(
    state_entry: Mapping[str, Any],
    weights_cfg: Mapping[str, Any],
    manual_overrides_doc: Mapping[str, Any],
    allow_network: bool = True,
) -> Dict[str, Any]:
    """Run full connector ingestion + DCI scoring for a single active state."""
    seed_path = REPO_ROOT / state_entry["seed_file"]
    seed_doc = _read_json(seed_path)
    raw_destinations: List[Dict[str, Any]] = copy.deepcopy(seed_doc["destinations"])

    weights = weights_cfg["weights"]
    tiers = weights_cfg["tiers"]
    origin_hubs_cfg = weights_cfg["origin_hubs"]

    weather_map = fetch_weather_batch(raw_destinations, allow_network=allow_network)
    traffic_map = fetch_traffic_gridlock(raw_destinations, origin_hubs_cfg, allow_network=allow_network)
    hotels_map = fetch_hotel_surge(raw_destinations, allow_network=allow_network)
    transit_map = fetch_transit_status(raw_destinations, allow_network=allow_network)
    sheet_overrides = fetch_sheets_overrides(allow_network=allow_network)

    local_overrides = manual_overrides_doc.get("overrides", {})

    scored_destinations: List[Dict[str, Any]] = []
    live_weather_hits = 0
    live_traffic_hits = 0
    live_hotel_hits = 0
    live_transit_hits = 0

    for dest in raw_destinations:
        did = dest["id"]
        dest.setdefault("state_code", state_entry["code"])
        dest.setdefault("state_name", state_entry["name"])
        dest.setdefault("city_town", dest["district"])
        dest.setdefault("micro_locations", [dest["name"].split("&")[0].strip()])

        base = dest["baseline_metrics"]
        w_info = weather_map[did]
        t_info = traffic_map[did]
        h_info = hotels_map[did]
        tr_info = transit_map[did]

        live_weather_hits += int(bool(w_info.get("live")))
        live_traffic_hits += int(bool(t_info.get("live")))
        live_hotel_hits += int(bool(h_info.get("live")))
        live_transit_hits += int(bool(tr_info.get("live")))

        assembled_components = {
            "crowd_pressure": float(base["crowd_pressure"]),
            "hotel_surge": float(h_info["hotel_surge_score"]),
            "highway_gridlock": float(t_info["highway_gridlock_score"]),
            "transit_squeeze": float(tr_info["transit_squeeze_score"]),
            "epass_friction": float(base["epass_friction"]),
            "weather_disruption": float(w_info["weather_disruption_score"]),
        }

        merged_override: Dict[str, Any] = {}
        if did in local_overrides:
            merged_override.update(local_overrides[did])
        if did in sheet_overrides:
            merged_override.update(sheet_overrides[did])

        final_components = apply_override_deltas(assembled_components, merged_override)
        dci_result = compute_dci(final_components, weights=weights, tiers=tiers)

        dest["stay_economics"] = {
            "normal_adr_inr": h_info["normal_adr_inr"],
            "dec_peak_adr_inr": h_info["dec_peak_adr_inr"],
            "surge_multiplier": h_info["surge_multiplier"],
            "est_occupancy_pct": h_info["est_occupancy_pct"],
            "availability_status": h_info["availability_status"],
            "source": h_info["source"],
        }
        dest["traffic_live"] = t_info
        dest["transit_live"] = tr_info
        dest["weather_live"] = w_info
        dest["live_advisory"] = merged_override.get("advisory", "")
        dest["dci"] = dci_result

        scored_destinations.append(dest)

    ranked = rank_destinations_low_to_high(scored_destinations)
    for item in ranked:
        item["state_rank"] = item["rank"]
    ranked = attach_quiet_swap_summaries(ranked)
    summary_kpis = _summarize_ranked_collection(ranked)

    return {
        "schema_version": "2.0.0",
        "generated_at": _ist_now_iso(),
        "window": weights_cfg["window"],
        "state": {
            "code": state_entry["code"],
            "slug": state_entry["slug"],
            "name": state_entry["name"],
            "epass_authority": state_entry.get("epass_authority", ""),
            "center": state_entry.get("center", {"lat": 10.9, "lon": 78.45, "zoom": 7}),
        },
        "global_banner": manual_overrides_doc.get("global_banner", ""),
        "weights_config": {
            "weights": weights,
            "tiers": tiers,
            "origin_hubs": origin_hubs_cfg,
        },
        "connector_health": {
            "weather_openmeteo": {
                "mode": "live_open_meteo" if live_weather_hits > 0 else "calibrated_climatology_fallback",
                "live_clusters": live_weather_hits,
                "total_clusters": len(ranked),
            },
            "traffic_routes": {
                "mode": "live_google_routes" if live_traffic_hits > 0 else "calibrated_corridor_model",
                "live_clusters": live_traffic_hits,
                "total_clusters": len(ranked),
            },
            "hotels_serpapi": {
                "mode": "live_serpapi_hotels" if live_hotel_hits > 0 else "calibrated_tariff_baseline",
                "live_clusters": live_hotel_hits,
                "total_clusters": len(ranked),
            },
            "transit_status": {
                "mode": "live_transit_api" if live_transit_hits > 0 else "calibrated_irctc_omnibus_model",
                "live_clusters": live_transit_hits,
                "total_clusters": len(ranked),
            },
            "sheets_overrides": {
                "active_rows": len(sheet_overrides),
                "manual_override_rows": len(local_overrides),
            },
        },
        "summary_kpis": summary_kpis,
        "states_registry_preview": [],
        "destinations": ranked,
    }


def _write_dual_json(doc: Mapping[str, Any], primary_rel: str, docs_rel: str) -> List[Path]:
    serialized = json.dumps(doc, indent=2, ensure_ascii=False)
    p1 = REPO_ROOT / primary_rel
    p2 = REPO_ROOT / docs_rel
    p1.parent.mkdir(parents=True, exist_ok=True)
    p2.parent.mkdir(parents=True, exist_ok=True)
    p1.write_text(serialized, encoding="utf-8")
    p2.write_text(serialized, encoding="utf-8")
    return [p1, p2]


def run_pipeline(state_code: Optional[str] = None, allow_network: bool = True) -> List[Path]:
    """Execute ETL across active states and build both per-state JSONs and unified All-India JSON."""
    _load_dotenv_if_present(REPO_ROOT / ".env")
    weights_cfg = _read_json(REPO_ROOT / "config" / "weights.json")
    registry_cfg = _read_json(REPO_ROOT / "config" / "states_registry.json")
    manual_overrides_doc = _read_json(REPO_ROOT / "data" / "manual_overrides.json")

    states_preview = [
        {
            "code": s["code"],
            "slug": s["slug"],
            "name": s["name"],
            "status": s["status"],
            "districts_total": s["districts_total"],
            "districts_covered": s["districts_covered"],
            "clusters_count": s["clusters_count"],
            "epass_authority": s.get("epass_authority", ""),
            "default_hub": s.get("default_hub", "chennai"),
            "docs_live_file": s.get("docs_live_file", f"docs/data/{s['slug']}_live.json"),
            "center": s.get("center", {"lat": 20.5, "lon": 78.9, "zoom": 5}),
        }
        for s in registry_cfg["states"]
    ]

    written_files: List[Path] = []
    combined_destinations: List[Dict[str, Any]] = []
    per_state_docs: Dict[str, Dict[str, Any]] = {}
    total_live_wx = 0

    for state_entry in registry_cfg["states"]:
        if state_entry["status"] != "active":
            continue
        if state_code and state_entry["code"].upper() != state_code.upper():
            continue

        state_doc = run_state_etl(
            state_entry=state_entry,
            weights_cfg=weights_cfg,
            manual_overrides_doc=manual_overrides_doc,
            allow_network=allow_network,
        )
        state_doc["states_registry_preview"] = states_preview
        total_live_wx += state_doc["connector_health"]["weather_openmeteo"]["live_clusters"]

        docs_rel = state_entry.get("docs_live_file", f"docs/data/{state_entry['slug']}_live.json")
        written_files.extend(_write_dual_json(state_doc, state_entry["live_file"], docs_rel))
        per_state_docs[state_entry["code"]] = state_doc

        combined_destinations.extend(copy.deepcopy(state_doc["destinations"]))

    # Emit unified All-India dataset when running full multi-state build
    if not state_code and combined_destinations:
        all_ranked = rank_destinations_low_to_high(combined_destinations)
        all_ranked = attach_quiet_swap_summaries(all_ranked)
        all_kpis = _summarize_ranked_collection(all_ranked)

        # Per-state summary cards inside the unified portal payload
        state_summaries = []
        for s in states_preview:
            s_items = [d for d in all_ranked if d["state_code"] == s["code"]]
            if not s_items:
                continue
            s_scores = [d["dci"]["dci_score"] for d in s_items]
            state_summaries.append(
                {
                    **s,
                    "active_clusters": len(s_items),
                    "active_districts": len({d["district"] for d in s_items}),
                    "active_cities": len({d.get("city_town", d["district"]) for d in s_items}),
                    "avg_dci": round(sum(s_scores) / len(s_scores), 1),
                    "lowest_dci": min(s_scores),
                    "highest_dci": max(s_scores),
                    "best_pick": {"id": s_items[0]["id"], "name": s_items[0]["name"], "dci": s_items[0]["dci"]["dci_score"]},
                    "worst_avoid": {"id": s_items[-1]["id"], "name": s_items[-1]["name"], "dci": s_items[-1]["dci"]["dci_score"]},
                }
            )

        india_doc = {
            "schema_version": "2.0.0",
            "generated_at": _ist_now_iso(),
            "window": weights_cfg["window"],
            "state": {
                "code": "ALL",
                "slug": "india_all",
                "name": "All India (9 Active States/Regions • 16 States & UTs Covered)",
                "epass_authority": "State E-Pass, ILP, Forest Quotas & Winter Snow/NYE Traffic Advisories",
                "center": {"lat": 21.5, "lon": 80.5, "zoom": 5},
            },
            "global_banner": manual_overrides_doc.get("global_banner", ""),
            "weights_config": {
                "weights": weights_cfg["weights"],
                "tiers": weights_cfg["tiers"],
                "origin_hubs": weights_cfg["origin_hubs"],
            },
            "connector_health": {
                "weather_openmeteo": {
                    "mode": "live_open_meteo" if total_live_wx > 0 else "calibrated_climatology_fallback",
                    "live_clusters": total_live_wx,
                    "total_clusters": len(all_ranked),
                }
            },
            "summary_kpis": all_kpis,
            "state_summaries": state_summaries,
            "states_registry_preview": states_preview,
            "destinations": all_ranked,
        }

        all_primary = registry_cfg.get("all_india_live_file", "data/output/india_all_live.json")
        all_docs = registry_cfg.get("all_india_docs_live_file", "docs/data/india_all_live.json")
        written_files.extend(_write_dual_json(india_doc, all_primary, all_docs))

        # Also emit docs/data/portal_bundle.js so opening docs/index.html directly via file://
        # (without an HTTP server) still loads every state dataset & map pins with zero CORS errors!
        bundle_map = {"ALL": india_doc, **per_state_docs}
        bundle_js_path = REPO_ROOT / "docs" / "data" / "portal_bundle.js"
        bundle_js_path.write_text(
            "window.__DECESCAPE_BUNDLE__ = " + json.dumps(bundle_map, ensure_ascii=False) + ";\n",
            encoding="utf-8",
        )
        written_files.append(bundle_js_path)

        push_live_payload_to_apps_script(india_doc, allow_network=allow_network)

    return written_files


def main() -> int:
    parser = argparse.ArgumentParser(description="Run DecEscape Radar Multi-State ETL & DCI Scoring Pipeline.")
    parser.add_argument("--state", type=str, default=None, help="Optional 2-letter state code (e.g. TN, KL, KA, GA, HP)")
    parser.add_argument(
        "--offline",
        action="store_true",
        help="Disable external network requests and use calibrated December holiday models only.",
    )
    args = parser.parse_args()

    files = run_pipeline(state_code=args.state, allow_network=not args.offline)
    for fp in files:
        print(f"[DecEscape ETL] Wrote: {fp.relative_to(REPO_ROOT)}")

    target_summary_file = REPO_ROOT / "data" / "output" / (
        "india_all_live.json" if not args.state else "tamil_nadu_live.json"
    )
    if not target_summary_file.exists() and files:
        target_summary_file = files[0]

    if target_summary_file.exists():
        sample = _read_json(target_summary_file)
        kpis = sample["summary_kpis"]
        print(
            f"[DecEscape ETL] Scope={sample['state']['name']} | "
            f"Clusters={kpis['total_clusters']} | Districts={kpis['state_district_pairs_count']} | "
            f"Cities={kpis['cities_covered_count']} | MicroLocations={kpis['micro_locations_count']} | "
            f"DCI Range={kpis['lowest_dci']} -> {kpis['highest_dci']} | "
            f"WeatherMode={sample['connector_health']['weather_openmeteo']['mode']}"
        )
        print(f"  #1 Best Location  : {kpis['top_10_best_locations'][0]['name']} ({kpis['top_10_best_locations'][0]['state_code']}) — DCI {kpis['top_10_best_locations'][0]['dci_score']}")
        print(f"  #1 Worst Gridlock : {kpis['worst_10_avoid_locations'][0]['name']} ({kpis['worst_10_avoid_locations'][0]['state_code']}) — DCI {kpis['worst_10_avoid_locations'][0]['dci_score']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
