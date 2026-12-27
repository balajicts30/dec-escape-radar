# Deploying & Embedding DecEscape Radar into Google Sites

DecEscape Radar supports **two zero-server deployment tracks** specifically engineered to embed inside **Google Sites** without cross-origin blocks, horizontal scrollbars, or `X-Frame-Options` errors:

- **Track A (Recommended): GitHub Pages + GitHub Actions Cron (`docs/`)** — Free static hosting refreshed automatically every 6 hours during December.
- **Track B (100% Google Workspace Native): Google Sheets + Apps Script Web App (`apps-script/`)** — Live spreadsheet editing + Google Forms crowd reporting with `XFrameOptionsMode.ALLOWALL`.

---

## Track A: GitHub Pages + Automated GitHub Actions Cron

### Step 1: Push Repository to GitHub
```bash
cd dec-escape-radar
git init
git add .
git commit -m "feat: initial DecEscape Radar Tamil Nadu MVP"
git branch -M main
git remote add origin https://github.com/<your-org-or-username>/dec-escape-radar.git
git push -u origin main
```

### Step 2: Enable GitHub Pages from `/docs`
1. Open your GitHub repository &rarr; **Settings** &rarr; **Pages**.
2. Under **Build and deployment**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` and folder `/docs`
3. Click **Save**. Within ~60 seconds your live portal will be published at:
   `https://<your-username>.github.io/dec-escape-radar/`

### Step 3: Configure Optional Live API Secrets (Zero Required!)
Open-Meteo live weather works **100% free with zero secrets**. To optionally enable live highway traffic, live hotel pricing, or Google Sheets CSV overrides:
1. Go to **Settings** &rarr; **Secrets and variables** &rarr; **Actions** &rarr; **New repository secret**.
2. Add any of:
   - `GOOGLE_MAPS_API_KEY` (Google Routes API `TRAFFIC_AWARE`)
   - `SERPAPI_API_KEY` (SerpApi Google Hotels)
   - `GOOGLE_SHEETS_CSV_URL` (Published Google Sheet CSV override link)
   - `APPS_SCRIPT_WEBHOOK_URL` & `APPS_SCRIPT_WEBHOOK_TOKEN`
3. `.github/workflows/december-etl.yml` automatically executes every **6 hours throughout December** (and on-demand via **Actions &rarr; Run workflow**).

### Step 4: Embed Track A in Google Sites
1. Open [Google Sites](https://sites.google.com) and open or create your site.
2. In the right-hand panel, click **Insert** &rarr; **Embed**.
3. Select the **By URL** tab and paste:
   ```text
   https://<your-username>.github.io/dec-escape-radar/
   ```
4. Click **Insert**, drag the embed frame handles to **full page width**, and set vertical height to `1400px` (or use **Insert &rarr; Full page embed** for a seamless full-screen portal tab!).
5. Click **Publish** in the top-right corner of Google Sites.

---

## Track B: Native Google Sheets + Google Apps Script Web App

Choose Track B if your organization wants tourism coordinators or volunteers to edit advisories directly inside a **Google Sheet** or submit ground-truth crowd updates via a **Google Form**.

### Step 1: Create the Backing Google Sheet
1. Create a new Google Sheet named `DecEscape Radar — Live Telemetry`.
2. Click **Extensions** &rarr; **Apps Script**.

### Step 2: Paste the Apps Script Bundle
1. In the Apps Script editor:
   - Replace the contents of `Code.gs` with [`apps-script/Code.gs`](./apps-script/Code.gs).
   - Click **`+` (Add a file) &rarr; HTML**, name it **`Index`** (case-sensitive, becomes `Index.html`), and paste [`apps-script/Index.html`](./apps-script/Index.html).
   - Open **Project Settings** (gear icon), check **Show "appsscript.json" manifest file in editor**, and replace `appsscript.json` with [`apps-script/appsscript.json`](./apps-script/appsscript.json).
2. *(Optional Security Token)*: Under **Project Settings &rarr; Script Properties**, add `WEBHOOK_TOKEN` = `<your-secret-token>`.

### Step 3: Deploy as an Embeddable Web App
1. Click **Deploy** &rarr; **New deployment**.
2. Select type: **Web app**.
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` *(required so anonymous Google Sites visitors can view without sign-in prompts)*
3. Click **Deploy**, authorize once, and copy the resulting `https://script.google.com/macros/s/.../exec` URL.
4. Note: `Code.gs` explicitly sets `.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)` so Google Sites renders it cleanly inside an iframe.

### Step 4: Populate the Sheet Automatically from the Python ETL
Set your Web App URL in `.env` (or GitHub Secrets) and run the pipeline once:
```bash
APPS_SCRIPT_WEBHOOK_URL="https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec"
APPS_SCRIPT_WEBHOOK_TOKEN="<your-secret-token>"
python etl/pipeline.py
```
This automatically creates and populates:
- `Payload_Cache` (full chunked JSON telemetry for instant UI load)
- `Destinations_Live` (clean 55-row Tamil Nadu spreadsheet sorted Rank #1 &rarr; #55)
- `Field_Overrides` (live override rows editable directly in Sheets or linked to a Google Form via `onFormSubmit`)

### Step 5: Embed Track B in Google Sites
1. In Google Sites, click **Insert** &rarr; **Embed** &rarr; **By URL** (or **Full page embed**).
2. Paste your `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec` Web App URL.
3. Click **Insert** and **Publish**.

---

## Live Google Sheets CSV Override Bridge (Hybrid Track A + Sheets)

Even when hosting on **GitHub Pages (Track A)**, non-technical editors can post live advisories from Google Sheets:
1. Create a Google Sheet with columns:
   `id, crowd_pressure_delta, hotel_surge_delta, highway_gridlock_delta, advisory`
   *(Example row: `tn-ooty-town, 4, 0, 5, Kallar checkpost wait currently 70 mins`)*
2. Click **File &rarr; Share &rarr; Publish to web &rarr; Comma-separated values (.csv)** and copy the URL.
3. Add that URL as `GOOGLE_SHEETS_CSV_URL` in GitHub Secrets. Every 6-hour ETL run merges those live Sheet deltas automatically!
