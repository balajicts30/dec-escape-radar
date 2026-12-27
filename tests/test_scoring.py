"""Comprehensive test suite for DecEscape Radar v2.0:
- DCI math, bounds, normalization, and tier boundaries
- Strict Low-to-High ranking
- Multi-state ETL across Tamil Nadu (38/38 districts), Kerala, Karnataka, Goa, and Himachal Pradesh
- Top 10 Best & Worst 10 Gridlock locations generation
- District, City/Town, and Micro-Location directory indexing
"""

from __future__ import annotations
import json
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from etl.connectors.weather_openmeteo import compute_weather_disruption_score
from etl.pipeline import run_pipeline
from etl.scoring import (
    DEFAULT_WEIGHTS,
    REQUIRED_COMPONENTS,
    apply_override_deltas,
    classify_tier,
    compute_dci,
    hotel_surge_multiplier_to_score,
    normalize_weights,
    rank_destinations_low_to_high,
    traffic_ratio_to_gridlock_score,
)


class TestDCIScoringEngine(unittest.TestCase):
    def test_zero_and_hundred_bounds(self):
        zero_res = compute_dci({k: 0.0 for k in REQUIRED_COMPONENTS})
        self.assertEqual(zero_res["dci_score"], 0.0)
        self.assertEqual(zero_res["tier_id"], "serene")

        max_res = compute_dci({k: 100.0 for k in REQUIRED_COMPONENTS})
        self.assertEqual(max_res["dci_score"], 100.0)
        self.assertEqual(max_res["tier_id"], "gridlock")

    def test_out_of_range_inputs_clamped_strictly(self):
        under = compute_dci({k: -45.0 for k in REQUIRED_COMPONENTS})
        self.assertEqual(under["dci_score"], 0.0)

        over = compute_dci({k: 250.0 for k in REQUIRED_COMPONENTS})
        self.assertEqual(over["dci_score"], 100.0)

    def test_weight_normalization_and_negative_rejection(self):
        custom = {
            "crowd_pressure": 50,
            "hotel_surge": 50,
            "highway_gridlock": 0,
            "transit_squeeze": 0,
            "epass_friction": 0,
            "weather_disruption": 0,
        }
        norm = normalize_weights(custom)
        self.assertAlmostEqual(sum(norm.values()), 1.0, places=6)
        self.assertAlmostEqual(norm["crowd_pressure"], 0.5, places=6)
        self.assertAlmostEqual(norm["hotel_surge"], 0.5, places=6)

        with self.assertRaises(ValueError):
            normalize_weights({"crowd_pressure": -0.2})

        all_zero = normalize_weights({k: 0.0 for k in REQUIRED_COMPONENTS})
        self.assertEqual(all_zero, DEFAULT_WEIGHTS)

    def test_exact_weighted_formula_without_amplifier(self):
        comps = {
            "crowd_pressure": 40.0,
            "hotel_surge": 50.0,
            "highway_gridlock": 30.0,
            "transit_squeeze": 20.0,
            "epass_friction": 10.0,
            "weather_disruption": 25.0,
        }
        res = compute_dci(comps)
        self.assertEqual(res["dci_score"], 33.0)
        self.assertEqual(res["tier_id"], "pleasant")
        self.assertEqual(res["dominant_chaos_driver"], "hotel_surge")

    def test_tier_classification_boundaries(self):
        self.assertEqual(classify_tier(0.0)["id"], "serene")
        self.assertEqual(classify_tier(29.9)["id"], "serene")
        self.assertEqual(classify_tier(30.0)["id"], "pleasant")
        self.assertEqual(classify_tier(49.9)["id"], "pleasant")
        self.assertEqual(classify_tier(50.0)["id"], "busy")
        self.assertEqual(classify_tier(72.9)["id"], "busy")
        self.assertEqual(classify_tier(73.0)["id"], "gridlock")
        self.assertEqual(classify_tier(100.0)["id"], "gridlock")

    def test_strict_low_to_high_ranking_and_tiebreakers(self):
        items = [
            {
                "id": "spot-high",
                "name": "Ooty Peak",
                "dci": {"dci_score": 91.2, "components": {"crowd_pressure": 95, "hotel_surge": 94}},
            },
            {
                "id": "spot-tie-b",
                "name": "Zeta Hills",
                "dci": {"dci_score": 22.5, "components": {"crowd_pressure": 20, "hotel_surge": 18}},
            },
            {
                "id": "spot-tie-a",
                "name": "Alpha Hills",
                "dci": {"dci_score": 22.5, "components": {"crowd_pressure": 18, "hotel_surge": 18}},
            },
            {
                "id": "spot-lowest",
                "name": "Sittanavasal",
                "dci": {"dci_score": 13.4, "components": {"crowd_pressure": 15, "hotel_surge": 12}},
            },
        ]
        ranked = rank_destinations_low_to_high(items)
        self.assertEqual([r["id"] for r in ranked], ["spot-lowest", "spot-tie-a", "spot-tie-b", "spot-high"])
        self.assertEqual([r["rank"] for r in ranked], [1, 2, 3, 4])

    def test_override_deltas_and_clamping(self):
        base = {k: 50.0 for k in REQUIRED_COMPONENTS}
        updated = apply_override_deltas(
            base,
            {"crowd_pressure_delta": 12.5, "hotel_surge": 90.0, "epass_friction_delta": -80.0},
        )
        self.assertEqual(updated["crowd_pressure"], 62.5)
        self.assertEqual(updated["hotel_surge"], 90.0)
        self.assertEqual(updated["epass_friction"], 0.0)

    def test_helper_converters(self):
        self.assertLess(hotel_surge_multiplier_to_score(1.1, occupancy_pct=45), 30.0)
        self.assertGreater(hotel_surge_multiplier_to_score(3.1, occupancy_pct=96), 85.0)
        self.assertEqual(traffic_ratio_to_gridlock_score(3600, 3600), 10.0)
        self.assertGreater(traffic_ratio_to_gridlock_score(6800, 3600), 90.0)
        self.assertLess(compute_weather_disruption_score(0.0, 10, 1, 200, 12.0), 15.0)
        self.assertGreater(compute_weather_disruption_score(18.0, 90, 82, 1800, 38.0), 85.0)


class TestMultiStatePipelineAndHierarchy(unittest.TestCase):
    def test_all_india_and_per_state_outputs(self):
        written = run_pipeline(allow_network=False)
        self.assertGreaterEqual(len(written), 20)

        expected_state_files = [
            ("tamil_nadu_live.json", "TN", 55),
            ("jammu_kashmir_live.json", "JK", 12),
            ("delhi_live.json", "DL", 8),
            ("northeast_live.json", "NE", 16),
            ("andaman_live.json", "AN", 9),
            ("goa_live.json", "GA", 7),
            ("kerala_live.json", "KL", 13),
            ("karnataka_live.json", "KA", 12),
            ("himachal_live.json", "HP", 9),
        ]
        for fname, code, min_clusters in expected_state_files:
            st_doc = json.loads((REPO_ROOT / "docs" / "data" / fname).read_text(encoding="utf-8"))
            self.assertEqual(st_doc["state"]["code"], code)
            self.assertGreaterEqual(st_doc["summary_kpis"]["total_clusters"], min_clusters)
            # Every destination in a dedicated state file MUST belong strictly to that state alone
            self.assertTrue(all(d["state_code"] == code for d in st_doc["destinations"]))

        tn_doc = json.loads((REPO_ROOT / "docs" / "data" / "tamil_nadu_live.json").read_text(encoding="utf-8"))
        self.assertEqual(tn_doc["summary_kpis"]["districts_covered_count"], 38)

        india_doc = json.loads((REPO_ROOT / "docs" / "data" / "india_all_live.json").read_text(encoding="utf-8"))
        kpis = india_doc["summary_kpis"]
        self.assertEqual(len(india_doc["state_summaries"]), 9)
        self.assertGreaterEqual(kpis["total_clusters"], 140)
        self.assertGreaterEqual(kpis["state_district_pairs_count"], 95)
        self.assertGreaterEqual(kpis["micro_locations_count"], 500)

        # Verify portal_bundle.js exists for offline/file:// instant loading
        bundle_js = REPO_ROOT / "docs" / "data" / "portal_bundle.js"
        self.assertTrue(bundle_js.exists())
        self.assertGreater(bundle_js.stat().st_size, 500_000)

        # Validate Top 10 Best and Worst 10 Avoid structures
        top10 = kpis["top_10_best_locations"]
        worst10 = kpis["worst_10_avoid_locations"]
        self.assertEqual(len(top10), 10)
        self.assertEqual(len(worst10), 10)
        self.assertLess(top10[0]["dci_score"], 25.0)
        self.assertGreater(worst10[0]["dci_score"], 85.0)
        self.assertLess(top10[-1]["dci_score"], worst10[-1]["dci_score"])

        # Validate District Rollups & City/Micro-location metadata on every destination
        self.assertGreaterEqual(len(kpis["district_rollups"]), 95)
        for d in india_doc["destinations"]:
            self.assertTrue(d.get("state_code"))
            self.assertTrue(d.get("state_name"))
            self.assertTrue(d.get("district"))
            self.assertTrue(d.get("city_town"))
            self.assertIsInstance(d.get("micro_locations"), list)
            self.assertGreaterEqual(len(d["micro_locations"]), 1)


if __name__ == "__main__":
    unittest.main()
