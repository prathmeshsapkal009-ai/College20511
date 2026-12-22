# SentinelX · Fraud operations

The dashboard reads scores, cases, connections and explanations from FastAPI. The API runs a single ordered Kafka consumer, a calibrated XGBoost model and a Supabase Postgres review store in Docker. Prometheus collects metrics and Grafana displays them.

## Deploy from GitHub

Follow the [single-server deployment guide](deploy/README.md) to set up HTTPS, analyst login, persistent storage and GitHub Actions. The workflow checks the stack with fictional payments. Deployment stays disabled until a server and SSH credentials are configured and `SENTINELX_DEPLOY_ENABLED` is set to `true`. The Docker build needs neither the CSV nor private keys.

## Run with Supabase Postgres on Windows

With Docker Desktop running, use Python 3.10+ and Git for Windows (OpenSSL). In PowerShell, run the following from this directory. Use the fictional sample for a demonstration or supply your own authorized CSV on the first run.

```powershell
.\deploy\run-local.ps1 -Dataset .\datasets\sample.csv
```

The launcher creates private settings under `%USERPROFILE%\sentinelx\private` on first use. Windows asks to trust a dedicated, non-CA server certificate for `localhost` only. Check its thumbprint against the one printed by the script. The script uses the current user's certificate store. It never disables browser security checks.

Open [SentinelX over HTTPS](https://localhost:18443) as `analyst`. The password is in `dashboard.password` in that private directory. The separate training key is in `settings\training.key`. Later starts reuse the same data and credentials. Run `.\deploy\run-local.ps1` to rebuild and check the stack. The [deployment guide](deploy/README.md) covers PostgreSQL migration, backup and certificate renewal.

## Run on Windows with the lightweight development server

**Choose a dataset before starting.** Place your authorized `Fraud_detection.csv` beside `start.py`. This public repository excludes the original 50,000 payments and screenshots of individual records.

For a quick demo on a fresh checkout, run `Copy-Item .\datasets\sample.csv .\Fraud_detection.csv` in PowerShell from this directory. The sample contains 45 fictional payments. The training results, historical totals and full test suite below refer to the original dataset. Use the included model for the demo.

Install Python 3.12, Node 22.12+ and Docker Desktop with Linux containers. The saved model runs on CPU. Retraining defaults to NVIDIA CUDA. On a CPU-only machine with no saved model, run `.\.venv\Scripts\python.exe -m ml_engine.train --device cpu` after installing the dependencies and before starting the app. Start Docker Desktop. From this directory in PowerShell, run the following for a new checkout.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe start.py
```

For a configured checkout, just run `.\.venv\Scripts\python.exe start.py`. This starts the containers and serves the dashboard at [localhost:8000](http://127.0.0.1:8000). It builds missing frontend assets and trains missing model files. After editing the UI, run `.\.venv\Scripts\python.exe build.py` to refresh the build. For hot reload, use `npm.cmd --prefix frontend run dev` alongside the API.

| Local tool | Use |
| --- | --- |
| [Dashboard](http://127.0.0.1:8000) | Investigate payments, run a replay, inspect the model |
| [API docs](http://127.0.0.1:8000/docs) | Inspect schemas or submit a test payment |
| [Pipeline metrics](http://127.0.0.1:8000/metrics) | Check the Prometheus exposition |
| [Prometheus](http://127.0.0.1:9090/alerts) | Inspect alerts and scrape health |
| [Grafana](http://127.0.0.1:3000/d/sentinelx) | View the fraud operations dashboard and DAG metrics |

Stop the foreground server with Ctrl+C, then run `docker compose stop`. The SQLite database in `runtime/sentinelx.db` and Docker volumes survive a restart. Kafka may take a minute to reassign its partitions after an abrupt shutdown. Use a single API worker. The local history, scoring, simulator and case tools can also run without Docker using `KAFKA_ENABLED=false` in `.env`.

## First investigation

1. Choose **CSV history** for all 50,000 scored payments. The overview starts with the last 30 days. Choose 90 days for the full dataset. The review queue counts pending investigations across the selected source.
2. Select **Replay stream** to send March payments over Kafka. January and February supply the initial transaction history. Pause and resume from the saved position. Change playback speed under **Data & replay**.
3. Open a row. **Evidence** shows the signed Tree SHAP contributions for that payment. **Connections** shows earlier payments linked by customer, account, recipient and device. Select a node to browse its recent connections.
4. Record a decision and notes in **Review**. A reviewer can keep a case open or close it as likely legitimate or suspicious. Reviews remain separate from training labels. Export the case from the investigation panel.
5. [**Pipeline DAG**](http://127.0.0.1:8000/#pipeline) shows the processing stages, failures, timing and amount drift. Select a stage to follow its inputs and outputs. Switch to **Kafka live** to view new external events. The live stream starts with empty history and remains independent of the March replay.

## Analysis shortcuts

**Overview**, **Model insights** and **Pipeline DAG** have three shortcuts. **Grafana** opens the SentinelX dashboard in a new tab. **Prometheus** opens the alert rules in another tab. **SHAP** opens the [SHAP explorer](https://localhost:18443/#shap) for the selected source. Pick a high-scoring payment or enter its transaction ID. Select **All drivers** to see the signed contributions, or **Investigate** to read notes and review the payment. The two external links use the same authenticated HTTPS gateway in Docker and local ports 3000 and 9090 with the standalone development launcher.

## Connected entity graph

Open [Entity graph](http://127.0.0.1:8000/#graph) or choose **Connections** inside a payment. Pick a payment from the list or enter its ID. Drag nodes to reposition them, drag the background to pan, scroll to zoom, and use the reset control to restore the view. Select a node to inspect its details and follow a linked payment.

The NetworkX graph uses customer, account, device and recipient identifiers. It stays within the selected source and includes only earlier payments. A payment shared through several entities contributes once to the overall count. The view shows up to 12 earlier payments and six additional identifiers. The root's counts cover all matching earlier payments. Secondary identifiers report counts for the visible sample. Red circles indicate model alerts, green circles indicate routine payments and squares represent shared identifiers. A shared identifier alone cannot establish a fraud ring.

## Combined fraud detection

XGBoost estimates the fraud probability. Isolation Forest scores 20 behavioral inputs against 17,021 labeled legitimate January payments. Its cutoff comes from the highest-scoring 1% of otherwise routine February validation payments. NetworkX checks the preceding seven days in the same stream. A handset shared with another customer or an individual recipient paid by at least three other customers triggers review. The investigation shows detector names, anomaly score and network counts.

On 17,209 March payments the extra checks sent 217 additional payments to review. Four had fraud labels and 213 had legitimate labels. Recall rose from 53.14% to 54.29% and precision fell from 10.44% to 9.51%. Model insights shows both policies. Tree SHAP explains the XGBoost probability. Confirmed live labels feed authorized offline XGBoost candidate training. Refit the behavioral detector with `python -m ml_engine.hybrid_train`.

## Training cases and authorized retraining

Open [Training cases](http://127.0.0.1:8000/#training). The server automatically saves a **pending** example when a new Kafka live payment is flagged or has a channel, payment type, device type and spending category combination absent from January training. This rule can surface unusual low-score payments. It does not assign a fraud label. An authorized reviewer can also enter a live payment ID to nominate a missed case. The library excludes preview events, CSV history, replay events and transaction IDs already in the historical dataset. Repeated delivery cannot create a second example.

1. On a fresh installation, run `.\.venv\Scripts\python.exe -m ml_engine.access` to create a private operator key if needed. Open `%LOCALAPPDATA%\SentinelX\training.key` locally. This credential is separate from the Gemini key. Keep it out of chat, source control and screenshots.
2. Enter the key in **Unlock library**. The browser keeps it in page memory. Leaving the page, selecting **Lock**, or waiting ten minutes after loading the library clears access. Every protected API call checks the key on the server.
3. Select a payment, inspect its connections and verify the outcome independently. Enter the reviewer and supporting evidence. Choose **Confirmed fraud**, **Confirmed legitimate** or **Exclude from training**. Reopen a reviewed case to withdraw its label from subsequent training runs. The system records each decision and revision. Ordinary review notes cannot approve training labels.
4. To train a separate CUDA candidate later, run the following command from the project folder. It prompts for the private training key.

```powershell
.\.venv\Scripts\python.exe -m ml_engine.train --include-approved --device cuda
```

The command uses January examples plus a snapshot of the currently approved live examples with their original scoring features. It leaves the active model unchanged and writes an uncalibrated candidate and report to `runtime/candidates/<timestamp>/`. Calibrate and evaluate the candidate on independent, later outcomes before deployment. The regular training command uses the historical CSV only.

This is a local, single-operator authorization model. Possession of the key grants review and candidate-training access. The reviewer name is self-reported. The case API checks the key, while local database and key files rely on operating system permissions. Keep the service bound to localhost.

## Gemini assistant

Select **Ask assistant** in the top bar or open [Gemini assistant](http://127.0.0.1:8000/#assistant). In a payment investigation, select **Ask assistant** to ask about that payment. Choose a starter question to send it immediately, or type your own and press Enter. Shift+Enter adds a line.

Answers start in everyday language. Comparisons, trends and risk drivers can include a chart. Select **View data (JSON)** to see the source, dates or payment ID, exact figures and any chart values. Use **Copy JSON** or **Download JSON** to save those figures. Asking for JSON opens the data automatically. Add “JSON only” to show just the data or “no chart” to skip the graph.

| Try this question | Result |
| --- | --- |
| How many payments are pending review? | A count and a link to the review queue |
| Which channel had the most alerts? | The leading channel and a bar chart |
| Give me that in JSON only | The exact figures from the previous response |
| How did daily payment volume change over the last 14 days? | A summary and a line chart |
| Draw a pie chart of fraud vs legitimate transactions | The CSV label split |
| Why was TX65686104 flagged? | A risk explanation and a link to the payment |
| Which factors raised or lowered the risk? | Signed SHAP contributions in the payment's assistant |

![Channel comparison with plain-language answer and JSON controls](docs/assistant.png)

Use Back and Forward to move between dashboard sections. The main chat keeps up to 20 turns while you browse. Changing sources, reloading the page or selecting **New chat** clears that conversation. A payment's chat stays in its investigation panel.

The API accepts `POST /api/assistant/chat` with a `message`, a `source` of `history`, `live` or `replay`, and optional `days`, transaction `key` and `previous_question`. The API retains its `sentinelx.cdm.v1` response format for integrations. The dashboard displays the answer and exports a smaller JSON object with the relevant context, `data` and optional `series`. The assistant uses local figures and cannot change cases or authorize payments.

### Enable Gemini

1. Open `%LOCALAPPDATA%\SentinelX\gemini.env` in a text editor on Windows. On a new machine, create the folder and file under your own profile. The backend uses `~/.config/SentinelX/gemini.env` when `LOCALAPPDATA` is absent.
2. Paste your key immediately after `GEMINI_API_KEY=` and save the file. The second line selects [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite). Keep the key private. This file contains plaintext and belongs outside the repository and frontend.

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.1-flash-lite
```

3. If an older server is running, stop it once and start the updated API with `.\.venv\Scripts\python.exe start.py`. Refresh the [assistant](http://127.0.0.1:8000/#assistant). Later edits to the private file are read on subsequent requests. An explicit `GEMINI_API_KEY` in the process environment or project `.env` overrides the private file and uses `GEMINI_MODEL` from the environment. An explicitly empty key disables Gemini.
4. [Assistant configuration status](http://127.0.0.1:8000/api/assistant/status) reports whether both settings are present and formatted correctly. The provider shown on each answer confirms whether Gemini responded. With Gemini enabled, the server sends a masked question and selected evidence to Google. Keep private information out of the question. Review notes and raw payment records stay local.

Without credentials, or if Gemini fails validation, **Local evidence** provides rule-based answers. A dashboard served by a pre-upgrade API supports a smaller set of read-only summaries, CSV label counts, payment evidence and charts until the API restarts. Run `.\.venv\Scripts\python.exe build.py` to regenerate the aggregate label counts with the UI. Live and replay predictions have no verified fraud labels.

## Scoring and review policy

The CSV contains 1,000 fraud labels and 49,000 legitimate payments. The source spans January through March 2025. Amounts are in INR and times are normalized to IST. The original brief in [docs/brief.md](docs/brief.md) describes the earlier roadmap. This version uses the supplied schema throughout.

| Probability | Default routing | Action |
| --- | --- | --- |
| Below 3% | Routine or Review | Open a review when Isolation Forest or NetworkX flags the payment |
| 3% to below 13.9% | Review | Open a case and publish a review event for lower suspicion |
| 13.9% or above | High risk | Open a high-risk case and publish a review event |

The 3% floor is a configurable workload choice, slightly above the dataset's 2% fraud rate. The trainer selects the high threshold that maximizes validation accuracy while catching at least 30% of validation frauds in the high-risk queue. The 30% target applies only to validation. Copy `.env.example` to `.env` and adjust `REVIEW_FLOOR` or `HIGH_THRESHOLD` as fractions, then restart the API. A zero floor sends every lower score to human review. Historical routes refresh when thresholds change. Previously recorded stream decisions retain their original route. No transaction is blocked or confirmed as fraud automatically.

### Model evaluation

Run `.\.venv\Scripts\python.exe -m ml_engine.train --device cuda` from the project root. The default is CUDA. The trainer checks the device and GPU histogram updater after each fit and stops before replacing the saved model if XGBoost falls back to CPU. To deliberately train on CPU, pass `--device cpu`. Validation, logistic calibration, inference and Tree SHAP run on CPU.

The trained booster is in `models/xgboost.ubj`. The report in `models/model.json` records each candidate's training device, updater and validation score. A previous booster and calibration are saved in `models/archive/<version>` when the model changes so earlier stream events keep their original explanations. Restart the API after training to load the new model. **Model insights** shows the training device of the loaded model.

The trainer derives behavioral features from earlier events only. The code ignores the supplied rolling summaries and labels at inference. Device, recipient and customer IDs are history keys. Model inputs include payment velocity, gaps, prior users of a device, channel, amount relative to past spending and new devices away from home.

| Time period | Rows | Purpose |
| --- | ---: | --- |
| January | 17,360 | Train 18 XGBoost candidates and fit the category vocabulary |
| February 1–14 | 7,766 | Calibrate scores with logistic regression on the raw model margin |
| February 15–28 | 7,665 | Select by average precision and set the upper threshold |
| March | 17,209 | Evaluate on later payments |

All 18 candidates trained on CUDA. Model `29c0358bec` has 150 trees of maximum depth 3 and positive class weight 2. New inputs include phone changes, rapid amount increases and recent activity from other senders to the recipient. Validation average precision reached 0.3024. On the March test set, average precision rose from 0.2946 to 0.3094 and ROC AUC rose from 0.7711 to 0.7768.

| March rule | Accuracy | Detected | False alerts | Missed | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Previous high risk at 12.4% | 97.61% | 99 | 161 | 251 | 38.1% | 28.3% |
| Current high risk at 13.9% | 97.39% | 106 | 206 | 244 | 34.0% | 30.3% |
| Previous combined at 3% | 88.91% | 187 | 1,746 | 163 | 9.7% | 53.4% |
| Current combined at 3% | 89.78% | 186 | 1,595 | 164 | 10.4% | 53.1% |

Both queues together produced 151 fewer false alerts and detected one fewer fraud. The high-risk queue detected seven more frauds and raised 45 more false alerts. Only 350 of 17,209 March payments were labeled as fraud, so accuracy alone can be misleading. An always-routine rule would achieve 97.97% accuracy and miss all 350. January and February include development data. Live performance needs independently verified outcomes.

XGBoost computes exact Tree SHAP values with `pred_contribs=True`. Calibration scales each contribution and adjusts the base term. Applying the sigmoid to the base plus all contributions reproduces the estimated probability. Displayed contributions use log odds. The optional text assistant uses local evidence by default. Setting both Gemini environment variables enables external summaries of derived evidence.

## Streaming and observability

Open [Pipeline DAG](http://127.0.0.1:8000/#pipeline) and select a stage to inspect its inputs, outputs, counts and latest result. The graph reads dependencies and counters from `/api/health` and updates every two seconds. Stage totals cover live and replay traffic since API startup. CSV history is separate.

The scoring worker in `backend/pipeline.py` validates the directed acyclic graph before consuming Kafka events. Missing dependencies, duplicate edges and cycles prevent startup. The ordered consumer processes each group of ready stages serially. Route and Tree SHAP depend on the same score. Persist requires both to finish. Duplicate payments stop at Validate. If a stage fails, remaining stages are marked skipped and processing stops for that attempt.

```text
Kafka -> Validate -> History -> XGBoost / Isolation Forest / NetworkX
Route waits for all three detectors. Tree SHAP uses the XGBoost score.
Persist waits for Route and Tree SHAP, then queues Kafka outputs.
```

Send one JSON payment at a time to `POST /api/stream` or to the single-partition topic `sentinelx.transactions` on `127.0.0.1:9092`. The same raw fields are used for both. The API returns HTTP 202 on broker acknowledgment. Poll `GET /api/transactions/{id}?source=live` for the result. A sample row can be submitted to a fresh local live stream with the following command.

```powershell
$payment = Import-Csv .\datasets\sample.csv | Select-Object -First 1
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/stream -ContentType application/json -Body ($payment | ConvertTo-Json)
```

Send payments in nondecreasing timestamp order with unique IDs within each source. Re-delivery of identical data is safe. Malformed, late and conflicting events go to `sentinelx.rejected` with a reason and input offset. Each accepted event results in a `sentinelx.scored` message. Both flagged routes also produce a `sentinelx.review` event. The dashboard polls every two seconds and shows the latest new review notice. All pending cases remain in the queue. Replay input uses `sentinelx.replay`.

A database transaction saves the score, case status and outgoing messages together. The worker acknowledges output delivery before committing the input offset. Kafka outputs are at least once. Downstream consumers should deduplicate by topic and `event_id`. Kafka retention is configured for 48 hours. The live and replay histories rebuild from the active database on startup.

`POST /api/predict` previews a payment against live history without recording it. `POST /api/predict/batch` and the CSV upload use their own chronological history. The simulator compares both scenarios from the same empty starting history. Neither preview nor simulation publishes alerts.

Prometheus scrapes the API every five seconds. Grafana charts successful stage counts, p95 duration and failed or skipped stages using `sentinel_stage_total` and `sentinel_stage_seconds_bucket`. A skipped stage can follow a duplicate or an upstream failure. Alert rules cover missing API scrapes, Kafka disconnects, delayed delivery, live review backlog and amount drift. The drift statistic compares February with up to the last 2,000 payments after at least 30 observations. Grafana has a provisioned local viewer dashboard. No external notification destination is configured.

## Checks

```powershell
.\.venv\Scripts\python.exe build.py
.\.venv\Scripts\python.exe -m tests.model_check
.\.venv\Scripts\python.exe -m tests.api_check
.\.venv\Scripts\python.exe -m tests.assistant_check
.\.venv\Scripts\python.exe -m tests.kafka_check
.\.venv\Scripts\python.exe -m tests.learning_check
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe -m playwright install chromium
$env:TEST_KAFKA = "1"
.\.venv\Scripts\python.exe -m tests.check
```

The model check uses the original 50,000-row CSV to reproduce validation and test results with the saved booster. The learning check exercises authorization, case persistence and CUDA candidate training with temporary data. The Kafka checks require the local broker. They use unique temporary topics and isolated databases. Omit `TEST_KAFKA` for UI checks without a broker. The UI suite exercises five viewport widths, analysis shortcuts, SHAP payment lookup, case notes, related entities, search, CSV preview, scenarios, replay and notifications.

**Local development security.** The standalone `start.py` launcher uses SQLite by default and only protects training operations with an operator key. Keep it on localhost. Use the authenticated Docker deployment for remote access. The deployed schema is `deploy/db/schema.sql`. The earlier `feedback/schema.sql` describes a separate prototype. There is no automatic retraining or external payment action.
