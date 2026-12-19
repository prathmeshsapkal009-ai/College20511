# SentinelX AI | The Outliers
Detect. Connect. Investigate. Adapt.

WCE Hackathon 2027 · PTVA · Team and requested specification in docs/brief.md. The brief is a roadmap. This delivery implements the local demo track.

## Present the demo
Open SentinelX.html in Chrome or Edge. No credentials or internet required. Use synthetic data only. Start with a red alert, select a graph node and examine its timeline. Open Explainable AI, create a case, review the evidence under Human Feedback and submit remarks. Return to the case to export JSON. Compare seasonal and suspicious activity with the simulator. Import datasets/sample.csv under Dataset Management for an independent scoring exercise. This 300-row extract has no preceding history and scores may differ. Reload to restore the full synthetic data. Browser storage holds built-in cases and reviews only. Imported records and their cases disappear on reload. No payment actions are taken.

## Development on Windows
From the extracted SentinelX folder with Node 22.12+ and Python 3.12 installed, run in PowerShell

    cd frontend
    npm ci
    npm test
    npm run dev

Open http://localhost:5173. To rebuild the standalone page run npm run build then python ../build.py in frontend. Output appears one level above SentinelX.

Optional API in a second terminal from SentinelX

    python -m venv .venv
    .\.venv\Scripts\python -m pip install -r requirements.txt
    .\.venv\Scripts\python -m uvicorn backend.main:app --host 127.0.0.1

See http://127.0.0.1:8000/docs. To enable API enrichment put VITE_API_URL=http://127.0.0.1:8000 in frontend/.env.local and restart Vite. Drift p-values and performance enrichments use the API. Core scoring and graph rendering stay in-browser. Optional Gemini topics use synthetic numerical evidence only. Set GEMINI_API_KEY and GEMINI_MODEL in the backend process environment before startup to enable outgoing requests. Never place secrets under frontend. Without configuration, responses use local summaries. Gemini was not tested with credentials.

Run python -m tests.api_check from the root with dependencies installed. For the standalone test install playwright and its Chromium browser, then run python SentinelX/tests/check.py from the parent folder containing the HTML. CHROMIUM can specify an executable.

## Model and data dictionary
Run python ml_engine/train.py from SentinelX to regenerate bundled assets. Seed 14, 13,533 artificial payments, no public BankSim data. Days 0–99 train, 100–119 select threshold by F1, 120–179 evaluate once. Threshold 68. RF scores are uncalibrated. BankSim compatibility covers CSV layout only. Units have no assigned currency. Simulation day step orders records. Customer and merchant are relationship keys. Amount and one-hot category enter the forest alongside step, customer count on prior seven days, amount divided by that period's mean (neutral 1 without a usable mean), and whether the merchant is new to that customer. Same-day events are excluded. Age, gender and postal fields are ignored. Fraud is the evaluation label only. Synthetic labels drive controlled seasonal replay selection. Tree SHAP is precomputed for bundled data. Imports use path deltas. Category values outside the seven training strings receive no category indicator. Do not infer real banking performance.

## Scope and safety
The local demo is single-user. No login, hosted storage, live access control, retraining or production deployment. Never expose this API publicly. The optional SQL migration is untested against a hosted project and is not wired to the UI. It restricts client writes to assigned reviews. Administrative writes require a trusted service. Prometheus config targets the local service, not offline UI actions. Grafana provisioning, a complete API for cases/imports, additional features, full statistical monitoring and all production controls in the brief remain future work. Graph previews sample connected payments. KS review threshold is illustrative. Batch predictions on the optional API use fixed synthetic history. Browser imports build their own history. Large imports may temporarily block the UI. Custom CSS supplies the interface.
