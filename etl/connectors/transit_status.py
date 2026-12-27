"""Rail waitlist & intercity omnibus fare-surge connector with calibrated December holiday fallback."""

from __future__ import annotations
import json
import os
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Mapping, Optional

from etl.scoring import clamp


def _calibrated_transit_fallback(dest: Mapping[str, Any]) -> Dict[str, Any]:
    tb = dest.get("transit_baseline", {})
    score = float(dest.get("baseline_metrics", {}).get("transit_squeeze", 35.0))
    bus_mult = float(tb.get("omnibus_fare_multiplier", round(1.0 + score / 75.0, 2)))

    if score >= 80:
        rail_status = "WL 90–160+ (Regret on Express / Toy Train)"
    elif score >= 60:
        rail_status = "RAC / WL 35–75 (Tatkal Only)"
    elif score >= 35:
        rail_status = "Moderate RAC / Few Sleeper & 3AC Seats"
    else:
        rail_status = "Good Seat Availability / Easy SETC & Local Rail"

    return {
        "source": "calibrated_irctc_omnibus_model",
        "live": False,
        "transit_squeeze_score": round(score, 1),
        "nearest_rail": tb.get("nearest_rail", "Regional Junction"),
        "nearest_airport": tb.get("nearest_airport", "Nearest Domestic Airport"),
        "rail_status_summary": rail_status,
        "omnibus_fare_multiplier": bus_mult,
    }


def fetch_transit_status(
    destinations: List[Mapping[str, Any]],
    api_url: Optional[str] = None,
    api_key: Optional[str] = None,
    timeout_sec: float = 6.0,
    allow_network: bool = True,
) -> Dict[str, Dict[str, Any]]:
    """Query optional external transit availability endpoint or return calibrated December baseline."""
    endpoint = (api_url if api_url is not None else os.getenv("TRANSIT_API_URL", "")).strip()
    key = (api_key if api_key is not None else os.getenv("TRANSIT_API_KEY", "")).strip()
    results: Dict[str, Dict[str, Any]] = {}

    if not endpoint or not allow_network:
        for d in destinations:
            results[d["id"]] = _calibrated_transit_fallback(d)
        return results

    for d in destinations:
        try:
            url = f"{endpoint}?{urllib.parse.urlencode({'destination_id': d['id'], 'district': d['district']})}"
            headers = {"User-Agent": "DecEscapeRadar-ETL/1.0"}
            if key:
                headers["Authorization"] = f"Bearer {key}"
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                payload = json.loads(resp.read().decode("utf-8"))

            score = round(clamp(float(payload.get("transit_squeeze_score", d["baseline_metrics"]["transit_squeeze"]))), 1)
            tb = d.get("transit_baseline", {})
            results[d["id"]] = {
                "source": "transit_api_live",
                "live": True,
                "transit_squeeze_score": score,
                "nearest_rail": payload.get("nearest_rail", tb.get("nearest_rail", "")),
                "nearest_airport": payload.get("nearest_airport", tb.get("nearest_airport", "")),
                "rail_status_summary": payload.get("rail_status_summary", "Live feed updated"),
                "omnibus_fare_multiplier": float(payload.get("omnibus_fare_multiplier", tb.get("omnibus_fare_multiplier", 1.2))),
            }
        except Exception:
            results[d["id"]] = _calibrated_transit_fallback(d)

    return results
