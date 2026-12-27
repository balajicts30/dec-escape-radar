# DecEscape Radar v2.0 — Multi-State December Holiday Chaos-Index & Quiet-Swap Portal

**DecEscape Radar** is a zero-server, GitHub Pages–ready holiday recommendation and crowd-avoidance portal for India's peak year-end vacation window (**December 24 – December 31**).

During Christmas–New Year week, marquee destinations like **Manali, Ooty, Munnar, Baga–Calangute, Kodaikanal, Shimla, Coorg, and Mahabalipuram** suffer multi-hour ghat gridlock, mandatory E-Pass / checkpost quotas, 2.6x–3.5x hotel tariff surges, and WL120+ trains. DecEscape Radar computes a **December Chaos Index (DCI) from `0.0` (Lowest Chaos — Best to Visit) to `100.0` (Peak Gridlock — Avoid)**, ranks destinations strictly **Low &rarr; High**, surfaces **Top 10 Best Escapes & Worst 10 Holiday Traps**, and lets travellers search across **States, Districts, Base Cities/Towns, and 367+ Micro-Locations**.

---

## Active Coverage (9 Regions / 16 States & UTs • 100 Districts • 141 Clusters • 529 Sightseeing Spots)

| State / Region | URL Page Link | Districts Covered | Clusters | Sample Serene Escape (Low DCI) | Sample Peak Gridlock Trap (Avoid) |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **Tamil Nadu** | `?state=TN` | **38 / 38 (100%)** | **55** | Sittanavasal, Kalrayan Hills, Point Calimere | Ooty (~92), Kodaikanal (~91), ECR Mamallapuram |
| **Jammu & Kashmir** | `?state=JK` | **11** | **12** | Basohli–Ranjit Sagar, Mansar Lake, Bhaderwah, Daksum | Gulmarg Gondola (~95), Katra, Srinagar Boulevard |
| **Delhi NCR** | `?state=DL` | **5** | **8** | Asola Neeli Jheel, Najafgarh Wetlands, Mehrauli Park | Connaught Place & India Gate (~83), Chandni Chowk |
| **North Eastern States (All 8 Sisters)** | `?state=NE` | **15 (AS, AR, ML, SK, NL, MN, MZ, TR)** | **16** | Unakoti (Tripura), Majuli (Assam), Ziro (Arunachal), Reiek (Mizoram) | Shillong Police Bazar (~87), Gangtok–Tsomgo, Dawki |
| **Andaman & Nicobar** | `?state=AN` | **3 / 3 (100%)** | **9** | Long Island (Lalaji Bay), Little Andaman, Diglipur Ross & Smith | Havelock Radhanagar (~87), Port Blair Jetty, Neil |
| **Goa** | `?state=GA` | **2 / 2 (100%)** | **7** | Chandor–Loutolim, Divar & Chorao Islands, Galgibaga | Baga–Calangute (~90), Anjuna–Vagator, Palolem |
| **Kerala** | `?state=KL` | **10** | **13** | Munroe Island, Nelliyampathy, Thenmala | Munnar (~87), Fort Kochi Carnival, Wayanad |
| **Karnataka** | `?state=KA` | **10** | **12** | Bidar Fort, Badami–Pattadakal, Honnavar | Chikkamagaluru (~85), Coorg, Gokarna |
| **Himachal Pradesh** | `?state=HP` | **6** | **9** | Renukaji–Nahan, Barot Trout Valley, Chamba | Manali–Atal Tunnel (~93), Shimla, Kasol |

---

## Key Portal Capabilities (`docs/`)

1. **Executive Summary & State-by-State Snapshot**: Methodology brief, live KPI counters, interactive state cards, and Leaflet Chaos Radar map with auto-zooming bounds.
2. **Global Omni-Search with Typeahead Autocomplete**: Instantly jump to any **State** (`Kerala`), **District** (`The Nilgiris`, `Kullu`), **City/Town** (`Karaikudi`, `Madikeri`), or **Micro-Location** (`Dhanushkodi`, `Atal Tunnel`, `Fort Dansborg`, `Vittala Stone Chariot`).
3. **Dynamic Top 10 Best vs. Worst 10 Holiday Traps Leaderboard**: Recomputes live whenever you drill into a specific State, District, Landscape Category, or Driving Hub.
4. **Cascading Geographic Explorer (`State → District → City/Town → Micro-Spot`)**: Browse a 66-district directory ranked from calmest average DCI to busiest, with clickable micro-location chips.
5. **Interactive DCI Weight Sliders, 3-Spot Compare Tray & CSV/JSON Export**: Tune the 6 DCI formula weights in real time, compare destinations side-by-side across 8 Indian metro driving hubs (`Chennai`, `Bengaluru`, `Coimbatore`, `Madurai`, `Trichy`, `Kochi`, `Mumbai`, `Delhi NCR`), and export filtered rankings to CSV.

---

## Publish Directly to GitHub Pages in 60 Seconds

This repository includes **two automated GitHub Actions workflows**:
- [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml): Publishes `./docs` directly to **GitHub Pages** on every push to `main`.
- [`.github/workflows/december-etl.yml`](./.github/workflows/december-etl.yml): Refreshes live Open-Meteo weather (and optional Google Routes / SerpApi Hotels / Sheets overrides) every 6 hours during December.

### One-Time GitHub Setup
```bash
cd dec-escape-radar
git init
git add .
git commit -m "feat: DecEscape Radar v2.0 multi-state portal with Top 10/Worst 10 & district search"
git branch -M main
git remote add origin https://github.com/<your-username>/dec-escape-radar.git
git push -u origin main
```
Then on GitHub:
1. Open **Settings &rarr; Pages**.
2. Under **Build and deployment &rarr; Source**, choose **GitHub Actions** (or **Deploy from a branch &rarr; `main` / `/docs`** — both work out-of-the-box!).
3. Your live portal will be online at: `https://<your-username>.github.io/dec-escape-radar/`

---

## Local Development & Verification

```bash
# 1. Refresh all 5 states + unified All-India live JSON (uses FREE live Open-Meteo API)
python etl/pipeline.py

# 2. Run automated test suite
python -m pytest -v

# 3. Preview portal locally
python -m http.server 8080 --directory docs
```
Open `http://localhost:8080`.
