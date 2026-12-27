"""Google Maps Routes API (TRAFFIC_AWARE) connector with calibrated December holiday fallback.

When GOOGLE_MAPS_API_KEY is set, queries live TRAFFIC_AWARE travel duration from the closest major
origin hub and computes highway gridlock ratio. When omitted, uses calibrated holiday ghat/corridor models.
"""

from __future__ import annotations
import json
import os
import urllib.request
from typing import Any, Dict, List, Mapping, Optional

from etl.scoring import traffic_ratio_to_gridlock_score

GOOGLE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"


def _nearest_hub(dest: Mapping[str, Any], origin_hubs_cfg: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
    hubs_data = dest.get("origin_hubs", {})
    if not hubs_data:
        return None
    nearest_id = min(hubs_data.keys(), key=lambda hid: hubs_data[hid].get("distance_km", 9999))
    cfg = origin_hubs_cfg.get(nearest_id, {})
    return {
        "id": nearest_id,
        "name": cfg.get("name", nearest_id.title()),
        "lat": cfg.get("lat"),
        "lon": cfg.get("lon"),
        "corridor": cfg.get("corridor", "State Highway"),
        "metrics": hubs_data[nearest_id],
    }


def _calibrated_traffic_fallback(dest: Mapping[str, Any], origin_hubs_cfg: Mapping[str, Any]) -> Dict[str, Any]:
    base_gridlock = float(dest.get("baseline_metrics", {}).get("highway_gridlock", 35.0))
    nearest = _nearest_hub(dest, origin_hubs_cfg)
    delay_mins = nearest["metrics"]["delay_mins"] if nearest else int(base_gridlock * 0.8)
    corridor = nearest["corridor"] if nearest else "Regional Approach Highway"

    if base_gridlock >= 80:
        bottleneck_note = f"Severe ghat/toll tailbacks ({delay_mins}+ min peak delay via {corridor})"
    elif base_gridlock >= 55:
        bottleneck_note = f"Moderate holiday buildup ({delay_mins} min extra via {corridor})"
    else:
        bottleneck_note = f"Free-flowing approach ({delay_mins} min variance via {corridor})"

    return {
        "source": "calibrated_december_corridor_model",
        "live": False,
        "highway_gridlock_score": round(base_gridlock, 1),
        "primary_origin_hub": nearest["name"] if nearest else "Chennai",
        "peak_delay_mins": delay_mins,
        "bottleneck_summary": bottleneck_note,
    }


def fetch_traffic_gridlock(
    destinations: List[Mapping[str, Any]],
    origin_hubs_cfg: Mapping[str, Any],
    api_key: Optional[str] = None,
    timeout_sec: float = 6.0,
    allow_network: bool = True,
) -> Dict[str, Dict[str, Any]]:
    """Fetch live Google Maps Routes TRAFFIC_AWARE delays or return calibrated corridor estimates."""
    key = (api_key if api_key is not None else os.getenv("GOOGLE_MAPS_API_KEY", "")).strip()
    results: Dict[str, Dict[str, Any]] = {}

    if not key or not allow_network:
        for d in destinations:
            results[d["id"]] = _calibrated_traffic_fallback(d, origin_hubs_cfg)
        return results

    for d in destinations:
        nearest = _nearest_hub(d, origin_hubs_cfg)
        if not nearest or nearest["lat"] is None:
            results[d["id"]] = _calibrated_traffic_fallback(d, origin_hubs_cfg)
            continue

        body = {
            "origin": {"location": {"latLng": {"latitude": nearest["lat"], "longitude": nearest["lon"]}}},
            "destination": {
                "location": {
                    "latLng": {
                        "latitude": d["coordinates"]["lat"],
                        "longitude": d["coordinates"]["lon"],
                    }
                }
            },
            "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_AWARE",
        }
        try:
            req = urllib.request.Request(
                GOOGLE_ROUTES_URL,
                data=json.dumps(body).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Goog-Api-Key": key,
                    "X-Goog-FieldMask": "routes.duration,routes.staticDuration,routes.distanceMeters",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            route = (payload.get("routes") or [{}])[0]
            dur_sec = float(str(route.get("duration", "0s")).rstrip("s") or 0)
            static_sec = float(str(route.get("staticDuration", "0s")).rstrip("s") or dur_sec)
            live_score = traffic_ratio_to_gridlock_score(dur_sec, static_sec)
            seed_score = float(d["baseline_metrics"]["highway_gridlock"])
            # Blend live snapshot (60%) with known Dec 24-31 peak ghat choke baseline (40%)
            blended = round(0.60 * live_score + 0.40 * seed_score, 1)
            delay_mins = max(0, round((dur_sec - static_sec) / 60.0))

            results[d["id"]] = {
                "source": "google_routes_traffic_aware",
                "live": True,
                "highway_gridlock_score": blended,
                "primary_origin_hub": nearest["name"],
                "peak_delay_mins": delay_mins,
                "bottleneck_summary": f"Live Google Routes from {nearest['name']}: +{delay_mins} min traffic delay",
            }
        except Exception:
            results[d["id"]] = _calibrated_traffic_fallback(d, origin_hubs_cfg)

    return results
