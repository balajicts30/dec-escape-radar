"""SerpApi Google Hotels connector for Dec 24–31 room tariff surge & occupancy pressure.

Falls back cleanly to calibrated December tariff economics from the seed dataset when SERPAPI_API_KEY is unset.
"""

from __future__ import annotations
import json
import os
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Mapping, Optional

from etl.scoring import hotel_surge_multiplier_to_score

SERPAPI_ENDPOINT = "https://serpapi.com/search.json"


def _calibrated_hotel_fallback(dest: Mapping[str, Any]) -> Dict[str, Any]:
    econ = dest.get("stay_economics", {})
    normal_adr = int(econ.get("normal_adr_inr", 2500))
    dec_adr = int(econ.get("dec_peak_adr_inr", 3500))
    mult = float(econ.get("surge_multiplier", round(dec_adr / max(1, normal_adr), 2)))
    occ = int(econ.get("est_occupancy_pct", 60))
    seed_score = float(dest.get("baseline_metrics", {}).get("hotel_surge", 40.0))

    return {
        "source": "calibrated_december_tariff_baseline",
        "live": False,
        "hotel_surge_score": round(seed_score, 1),
        "normal_adr_inr": normal_adr,
        "dec_peak_adr_inr": dec_adr,
        "surge_multiplier": mult,
        "est_occupancy_pct": occ,
        "availability_status": (
            "Near Sold-Out (<8% rooms left)"
            if occ >= 92
            else ("Tight Availability" if occ >= 75 else "Good Room Availability")
        ),
    }


def fetch_hotel_surge(
    destinations: List[Mapping[str, Any]],
    check_in: str = "2026-12-27",
    check_out: str = "2026-12-29",
    api_key: Optional[str] = None,
    timeout_sec: float = 8.0,
    allow_network: bool = True,
) -> Dict[str, Dict[str, Any]]:
    """Query SerpApi Google Hotels for live INR nightly median tariff or return calibrated fallback."""
    key = (api_key if api_key is not None else os.getenv("SERPAPI_API_KEY", "")).strip()
    results: Dict[str, Dict[str, Any]] = {}

    if not key or not allow_network:
        for d in destinations:
            results[d["id"]] = _calibrated_hotel_fallback(d)
        return results

    for d in destinations:
        econ = d.get("stay_economics", {})
        normal_adr = int(econ.get("normal_adr_inr", 2500))
        params = {
            "engine": "google_hotels",
            "q": f"{d['name']} {d['district']} Tamil Nadu hotels",
            "check_in_date": check_in,
            "check_out_date": check_out,
            "currency": "INR",
            "gl": "in",
            "hl": "en",
            "api_key": key,
        }
        url = f"{SERPAPI_ENDPOINT}?{urllib.parse.urlencode(params)}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "DecEscapeRadar-ETL/1.0"})
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            props = payload.get("properties") or []
            rates = []
            for p in props[:15]:
                rate_obj = p.get("rate_per_night") or {}
                extracted = rate_obj.get("extracted_lowest")
                if extracted:
                    rates.append(float(extracted))

            if not rates:
                raise ValueError("No hotel rates returned")

            rates.sort()
            median_adr = int(round(rates[len(rates) // 2]))
            mult = round(median_adr / max(1, normal_adr), 2)
            est_occ = min(99, max(35, int(100 - min(60, len(props) * 2.5))))
            score = hotel_surge_multiplier_to_score(mult, est_occ)

            results[d["id"]] = {
                "source": "serpapi_google_hotels_live",
                "live": True,
                "hotel_surge_score": score,
                "normal_adr_inr": normal_adr,
                "dec_peak_adr_inr": median_adr,
                "surge_multiplier": mult,
                "est_occupancy_pct": est_occ,
                "availability_status": (
                    "Near Sold-Out" if est_occ >= 90 else ("Tight" if est_occ >= 75 else "Available")
                ),
            }
        except Exception:
            results[d["id"]] = _calibrated_hotel_fallback(d)

    return results
