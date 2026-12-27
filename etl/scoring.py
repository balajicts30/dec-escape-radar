"""Pure, deterministic December Chaos Index (DCI) calculation engine.

DCI ranges strictly from 0.0 (Lowest Chaos — Best to Visit) to 100.0 (Peak Chaos — Avoid).
Destinations are ranked strictly ascending (Low DCI -> High DCI).
"""

from __future__ import annotations
from typing import Any, Dict, Iterable, List, Mapping, Optional

REQUIRED_COMPONENTS = (
    "crowd_pressure",
    "hotel_surge",
    "highway_gridlock",
    "transit_squeeze",
    "epass_friction",
    "weather_disruption",
)

DEFAULT_WEIGHTS: Dict[str, float] = {
    "crowd_pressure": 0.25,
    "hotel_surge": 0.22,
    "highway_gridlock": 0.20,
    "transit_squeeze": 0.15,
    "epass_friction": 0.10,
    "weather_disruption": 0.08,
}

DEFAULT_TIERS: List[Dict[str, Any]] = [
    {
        "id": "serene",
        "label": "Serene Escape",
        "short_label": "Lowest Chaos",
        "min": 0.0,
        "max": 29.99,
        "color": "#10b981",
        "recommendation": "Best to Visit Now — Easy stays, open roads, zero gridlock.",
    },
    {
        "id": "pleasant",
        "label": "Pleasant & Manageable",
        "short_label": "Low-Moderate Chaos",
        "min": 30.0,
        "max": 49.99,
        "color": "#0ea5e9",
        "recommendation": "Good December Pick — Book hotels 48h ahead; start drives early.",
    },
    {
        "id": "busy",
        "label": "Busy Holiday Zone",
        "short_label": "High Crowd Alert",
        "min": 50.0,
        "max": 72.99,
        "color": "#f59e0b",
        "recommendation": "Plan Carefully — Expect 1.6x–2.1x hotel surge and peak queues.",
    },
    {
        "id": "gridlock",
        "label": "Peak Gridlock — Avoid",
        "short_label": "Extreme Chaos",
        "min": 73.0,
        "max": 100.0,
        "color": "#ef4444",
        "recommendation": "Avoid Dec 24–31 — Severe ghat jams, 2.5x+ surge, E-Pass saturation. Use Quiet Swap!",
    },
]


def clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    """Clamp numeric value strictly into [low, high]."""
    return max(low, min(high, float(value)))


def normalize_weights(weights: Optional[Mapping[str, float]] = None) -> Dict[str, float]:
    """Return non-negative normalized weights summing to 1.0 across REQUIRED_COMPONENTS."""
    raw = dict(DEFAULT_WEIGHTS)
    if weights:
        for k in REQUIRED_COMPONENTS:
            if k in weights and weights[k] is not None:
                val = float(weights[k])
                if val < 0:
                    raise ValueError(f"Weight for '{k}' cannot be negative: {val}")
                raw[k] = val

    total = sum(raw[k] for k in REQUIRED_COMPONENTS)
    if total <= 0:
        return dict(DEFAULT_WEIGHTS)
    return {k: raw[k] / total for k in REQUIRED_COMPONENTS}


def hotel_surge_multiplier_to_score(multiplier: float, occupancy_pct: Optional[float] = None) -> float:
    """Convert hotel price surge ratio (e.g. 1.0x to 3.3x) and optional occupancy % into a 0–100 score."""
    mult = max(0.8, float(multiplier))
    # 1.0x -> ~8, 1.5x -> ~36, 2.0x -> ~58, 2.5x -> ~78, 3.2x -> ~96
    if mult <= 1.0:
        price_score = 8.0 * mult
    elif mult <= 2.0:
        price_score = 8.0 + (mult - 1.0) * 50.0
    else:
        price_score = 58.0 + min(1.4, mult - 2.0) * (38.0 / 1.4)

    if occupancy_pct is not None:
        occ = clamp(float(occupancy_pct), 0.0, 100.0)
        return round(clamp(0.68 * price_score + 0.32 * occ), 1)
    return round(clamp(price_score), 1)


def traffic_ratio_to_gridlock_score(duration_in_traffic_sec: float, baseline_duration_sec: float) -> float:
    """Convert live Google Routes travel-time ratio into a 0–100 highway gridlock score."""
    if baseline_duration_sec <= 0:
        return 0.0
    ratio = max(1.0, float(duration_in_traffic_sec) / float(baseline_duration_sec))
    # 1.00x -> 10, 1.25x -> 40, 1.50x -> 68, 1.85x+ -> 95+
    score = 10.0 + (ratio - 1.0) * 105.0
    return round(clamp(score), 1)


def apply_override_deltas(
    components: Mapping[str, float],
    override_entry: Optional[Mapping[str, Any]] = None,
) -> Dict[str, float]:
    """Apply explicit component overrides or *_delta adjustments while clamping to [0, 100]."""
    result = {k: clamp(components.get(k, 0.0)) for k in REQUIRED_COMPONENTS}
    if not override_entry:
        return result

    for comp in REQUIRED_COMPONENTS:
        if comp in override_entry and override_entry[comp] is not None:
            result[comp] = clamp(float(override_entry[comp]))
        delta_key = f"{comp}_delta"
        if delta_key in override_entry and override_entry[delta_key] is not None:
            result[comp] = clamp(result[comp] + float(override_entry[delta_key]))
    return result


def classify_tier(dci_score: float, tiers: Optional[Iterable[Mapping[str, Any]]] = None) -> Dict[str, Any]:
    """Map a 0–100 DCI score to its tier definition."""
    score = clamp(dci_score)
    tier_list = list(tiers) if tiers else DEFAULT_TIERS
    for tier in tier_list:
        if float(tier["min"]) <= score <= float(tier["max"]):
            return dict(tier)
    # Boundary fallback for rounding between 29.99 and 30.0
    ordered = sorted(tier_list, key=lambda t: float(t["min"]))
    chosen = ordered[0]
    for tier in ordered:
        if score >= float(tier["min"]):
            chosen = tier
    return dict(chosen)


def compute_dci(
    components: Mapping[str, float],
    weights: Optional[Mapping[str, float]] = None,
    tiers: Optional[Iterable[Mapping[str, Any]]] = None,
) -> Dict[str, Any]:
    """Compute weighted December Chaos Index (0.0 to 100.0), sub-contributions, and tier metadata."""
    norm_weights = normalize_weights(weights)
    clamped_components: Dict[str, float] = {}
    weighted_breakdown: Dict[str, float] = {}

    raw_sum = 0.0
    for key in REQUIRED_COMPONENTS:
        comp_val = clamp(float(components.get(key, 0.0)))
        clamped_components[key] = round(comp_val, 1)
        contrib = comp_val * norm_weights[key]
        weighted_breakdown[key] = round(contrib, 2)
        raw_sum += contrib

    # Holiday compounding amplifier: if crowd, hotel, and highway gridlock ALL exceed 82,
    # real-world visitor pain compounds slightly, capped strictly at 100.0.
    if (
        clamped_components["crowd_pressure"] >= 82
        and clamped_components["hotel_surge"] >= 82
        and clamped_components["highway_gridlock"] >= 82
    ):
        raw_sum = min(100.0, raw_sum + 2.5)

    dci_score = round(clamp(raw_sum), 1)
    tier = classify_tier(dci_score, tiers)

    dominant_driver = max(REQUIRED_COMPONENTS, key=lambda k: weighted_breakdown[k])
    lowest_friction = min(REQUIRED_COMPONENTS, key=lambda k: clamped_components[k])

    return {
        "dci_score": dci_score,
        "tier_id": tier["id"],
        "tier_label": tier["label"],
        "tier_short_label": tier.get("short_label", tier["label"]),
        "tier_color": tier["color"],
        "recommendation": tier["recommendation"],
        "components": clamped_components,
        "weighted_contributions": weighted_breakdown,
        "normalized_weights": {k: round(v, 4) for k, v in norm_weights.items()},
        "dominant_chaos_driver": dominant_driver,
        "calmest_factor": lowest_friction,
    }


def rank_destinations_low_to_high(destinations: Iterable[Mapping[str, Any]]) -> List[Dict[str, Any]]:
    """Sort destinations strictly ascending by DCI score (0 = Rank #1 Best to Visit -> 100 = Worst).

    Tie-breakers: lower crowd_pressure, lower hotel_surge, alphabetical name.
    """
    items = [dict(d) for d in destinations]
    items.sort(
        key=lambda d: (
            float(d.get("dci", {}).get("dci_score", d.get("dci_score", 100.0))),
            float(d.get("dci", {}).get("components", {}).get("crowd_pressure", 100.0)),
            float(d.get("dci", {}).get("components", {}).get("hotel_surge", 100.0)),
            str(d.get("name", "")),
        )
    )
    for idx, item in enumerate(items, start=1):
        item["rank"] = idx
    return items


def attach_quiet_swap_summaries(ranked_destinations: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Resolve Quiet Swap IDs into rich card objects sorted from lowest DCI upward, with DCI savings."""
    by_id = {d["id"]: d for d in ranked_destinations}
    serene_pool = [d for d in ranked_destinations if d["dci"]["dci_score"] < 38.0]

    for dest in ranked_destinations:
        my_score = dest["dci"]["dci_score"]
        candidate_ids = list(dest.get("recommended_quiet_swaps", []))

        # For busy/gridlock destinations without enough explicit swaps, auto-suggest same-category serene alternatives
        if my_score >= 45.0 and len(candidate_ids) < 2:
            same_cat = [
                s["id"]
                for s in serene_pool
                if s["id"] != dest["id"]
                and s["category"] == dest["category"]
                and s["id"] not in candidate_ids
            ]
            candidate_ids.extend(same_cat[: 3 - len(candidate_ids)])

        resolved = []
        for cid in candidate_ids:
            target = by_id.get(cid)
            if not target or target["id"] == dest["id"]:
                continue
            target_score = target["dci"]["dci_score"]
            # Only recommend as a Quiet Swap if it genuinely reduces chaos
            if target_score < my_score - 5.0:
                resolved.append(
                    {
                        "id": target["id"],
                        "name": target["name"],
                        "district": target["district"],
                        "category": target["category"],
                        "dci_score": target_score,
                        "dci_saved": round(my_score - target_score, 1),
                        "tier_label": target["dci"]["tier_label"],
                        "dec_peak_adr_inr": target["stay_economics"]["dec_peak_adr_inr"],
                        "epass_required": target["epass_info"]["required"],
                    }
                )

        resolved.sort(key=lambda x: x["dci_score"])
        dest["quiet_swaps_resolved"] = resolved[:3]

    return ranked_destinations
