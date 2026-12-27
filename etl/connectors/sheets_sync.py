"""Optional Google Sheets published CSV override reader & Apps Script Web App JSON pusher.

Enables zero-database collaboration: field volunteers or tourism admins can update a Google Sheet
(published as CSV) to adjust crowd deltas or post live advisories, and the ETL can push freshly
scored rankings back to the Apps Script Web App.
"""

from __future__ import annotations
import csv
import io
import json
import os
import urllib.request
from typing import Any, Dict, Mapping, Optional


def fetch_sheets_overrides(
    csv_url: Optional[str] = None,
    timeout_sec: float = 8.0,
    allow_network: bool = True,
) -> Dict[str, Dict[str, Any]]:
    """Read optional published Google Sheets CSV containing destination_id, *_delta, or advisory columns."""
    url = (csv_url if csv_url is not None else os.getenv("GOOGLE_SHEETS_CSV_URL", "")).strip()
    if not url or not allow_network:
        return {}

    try:
        req = urllib.request.Request(url, headers={"User-Agent": "DecEscapeRadar-ETL/1.0"})
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            text = resp.read().decode("utf-8-sig")

        reader = csv.DictReader(io.StringIO(text))
        overrides: Dict[str, Dict[str, Any]] = {}
        numeric_fields = (
            "crowd_pressure",
            "hotel_surge",
            "highway_gridlock",
            "transit_squeeze",
            "epass_friction",
            "weather_disruption",
            "crowd_pressure_delta",
            "hotel_surge_delta",
            "highway_gridlock_delta",
            "transit_squeeze_delta",
            "epass_friction_delta",
            "weather_disruption_delta",
        )
        for row in reader:
            did = (row.get("id") or row.get("destination_id") or "").strip()
            if not did:
                continue
            entry: Dict[str, Any] = {}
            for nf in numeric_fields:
                raw_val = (row.get(nf) or "").strip()
                if raw_val != "":
                    try:
                        entry[nf] = float(raw_val)
                    except ValueError:
                        pass
            adv = (row.get("advisory") or "").strip()
            if adv:
                entry["advisory"] = adv
            if entry:
                overrides[did] = entry
        return overrides
    except Exception:
        return {}


def push_live_payload_to_apps_script(
    payload: Mapping[str, Any],
    webhook_url: Optional[str] = None,
    webhook_token: Optional[str] = None,
    timeout_sec: float = 10.0,
    allow_network: bool = True,
) -> Dict[str, Any]:
    """Push generated live JSON payload to an optional Google Apps Script doPost() webhook."""
    url = (webhook_url if webhook_url is not None else os.getenv("APPS_SCRIPT_WEBHOOK_URL", "")).strip()
    token = (webhook_token if webhook_token is not None else os.getenv("APPS_SCRIPT_WEBHOOK_TOKEN", "")).strip()

    if not url or not allow_network:
        return {"pushed": False, "reason": "webhook_not_configured"}

    body = json.dumps({"token": token, "payload": payload}).encode("utf-8")
    try:
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json", "User-Agent": "DecEscapeRadar-ETL/1.0"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            resp_text = resp.read().decode("utf-8", errors="replace")
        return {"pushed": True, "response": resp_text[:300]}
    except Exception as exc:
        return {"pushed": False, "reason": str(exc)}
