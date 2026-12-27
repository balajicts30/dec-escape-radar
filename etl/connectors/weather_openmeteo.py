"""FREE live weather, Northeast-Monsoon rain, and hill-fog risk connector via Open-Meteo API.

Uses zero API keys and supports multi-coordinate batching for rapid 55-cluster runs,
with graceful fallback to calibrated December climatology if offline.
"""

from __future__ import annotations
import json
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Mapping

OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast"

WMO_DESCRIPTIONS = {
    0: "Clear winter sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Morning mist / fog",
    48: "Dense hill fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Light NE-monsoon rain",
    63: "Moderate rain",
    65: "Heavy coastal rain",
    80: "Scattered rain showers",
    81: "Moderate showers",
    82: "Heavy downpour",
    95: "Thunderstorm",
}


def compute_weather_disruption_score(
    rain_mm_avg: float,
    precip_prob_max: float,
    weather_code: int,
    elevation_m: float,
    wind_kmh_max: float,
) -> float:
    """Translate forecast metrics into a 0–100 weather disruption score for December travel."""
    rain_penalty = min(48.0, float(rain_mm_avg) * 3.2)
    prob_penalty = min(22.0, (float(precip_prob_max) / 100.0) * 22.0)

    fog_penalty = 0.0
    if weather_code in (45, 48):
        fog_penalty = 20.0 if elevation_m >= 900 else 10.0
    elif elevation_m >= 1500 and precip_prob_max >= 50:
        fog_penalty = 11.0

    storm_penalty = 18.0 if weather_code >= 82 else (8.0 if weather_code >= 63 else 0.0)
    wind_penalty = min(12.0, max(0.0, (float(wind_kmh_max) - 28.0) * 0.6))

    raw = 6.0 + rain_penalty + prob_penalty + fog_penalty + storm_penalty + wind_penalty
    return round(max(4.0, min(98.0, raw)), 1)


def _fallback_weather(dest: Mapping[str, Any]) -> Dict[str, Any]:
    elev = float(dest.get("elevation_m", 100))
    cat = dest.get("category", "")
    base_score = float(dest.get("baseline_metrics", {}).get("weather_disruption", 15.0))

    if elev >= 1800:
        tmin, tmax, summary, fog = 10.5, 19.5, "Crisp chill & dawn mist", "Moderate dawn ghat mist"
    elif elev >= 900:
        tmin, tmax, summary, fog = 14.5, 24.0, "Cool pleasant hill breeze", "Light early mist"
    elif cat in ("Coastal & Beach", "Backwaters & Wetland"):
        tmin, tmax, summary, fog = 22.5, 29.5, "Breezy coastal sun (late NE monsoon watch)", "Low"
    else:
        tmin, tmax, summary, fog = 19.5, 29.0, "Pleasant dry winter sunshine", "Low"

    return {
        "source": "calibrated_climatology_fallback",
        "live": False,
        "temp_min_c": tmin,
        "temp_max_c": tmax,
        "rain_mm_3d_avg": round(max(0.0, (base_score - 12.0) * 0.35), 1),
        "precip_prob_max_pct": int(min(80, max(10, base_score * 2.1))),
        "wind_max_kmh": 19.0 if cat == "Coastal & Beach" else 12.0,
        "fog_risk": fog,
        "condition_label": summary,
        "weather_disruption_score": round(base_score, 1),
    }


def fetch_weather_batch(
    destinations: List[Mapping[str, Any]],
    timeout_sec: float = 8.0,
    allow_network: bool = True,
) -> Dict[str, Dict[str, Any]]:
    """Fetch 3-day Open-Meteo forecast for all destinations in chunks of 25 coordinates."""
    results: Dict[str, Dict[str, Any]] = {}
    if not allow_network or not destinations:
        for d in destinations:
            results[d["id"]] = _fallback_weather(d)
        return results

    chunk_size = 25
    for idx in range(0, len(destinations), chunk_size):
        chunk = destinations[idx : idx + chunk_size]
        lats = ",".join(f"{d['coordinates']['lat']:.4f}" for d in chunk)
        lons = ",".join(f"{d['coordinates']['lon']:.4f}" for d in chunk)
        params = {
            "latitude": lats,
            "longitude": lons,
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max",
            "timezone": "Asia/Kolkata",
            "forecast_days": "3",
        }
        url = f"{OPEN_METEO_ENDPOINT}?{urllib.parse.urlencode(params)}"
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "DecEscapeRadar-ETL/1.0 (TamilNadu-Tourism-Chaos-Index)"},
            )
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                payload = json.loads(resp.read().decode("utf-8"))

            records = payload if isinstance(payload, list) else [payload]
            if len(records) != len(chunk):
                raise ValueError(f"Expected {len(chunk)} weather records, received {len(records)}")

            for dest, rec in zip(chunk, records):
                daily = rec.get("daily", {})
                tmax_list = [x for x in daily.get("temperature_2m_max", []) if x is not None]
                tmin_list = [x for x in daily.get("temperature_2m_min", []) if x is not None]
                rain_list = [x for x in daily.get("precipitation_sum", []) if x is not None]
                prob_list = [x for x in daily.get("precipitation_probability_max", []) if x is not None]
                wind_list = [x for x in daily.get("wind_speed_10m_max", []) if x is not None]
                code_list = [x for x in daily.get("weather_code", []) if x is not None]

                tmax = round(max(tmax_list), 1) if tmax_list else 28.5
                tmin = round(min(tmin_list), 1) if tmin_list else 19.0
                rain_avg = round(sum(rain_list) / max(1, len(rain_list)), 1) if rain_list else 0.0
                prob_max = int(max(prob_list)) if prob_list else 15
                wind_max = round(max(wind_list), 1) if wind_list else 14.0
                wcode = int(code_list[0]) if code_list else 1
                elev = float(dest.get("elevation_m", 100))

                score = compute_weather_disruption_score(rain_avg, prob_max, wcode, elev, wind_max)
                fog_risk = (
                    "High ghat fog risk"
                    if (wcode in (45, 48) and elev >= 900)
                    else ("Early mist likely" if elev >= 1100 else "Low")
                )

                results[dest["id"]] = {
                    "source": "open_meteo_live",
                    "live": True,
                    "temp_min_c": tmin,
                    "temp_max_c": tmax,
                    "rain_mm_3d_avg": rain_avg,
                    "precip_prob_max_pct": prob_max,
                    "wind_max_kmh": wind_max,
                    "weather_code": wcode,
                    "fog_risk": fog_risk,
                    "condition_label": WMO_DESCRIPTIONS.get(wcode, "Pleasant winter sky"),
                    "weather_disruption_score": score,
                }
        except Exception:
            for dest in chunk:
                results[dest["id"]] = _fallback_weather(dest)

    return results
