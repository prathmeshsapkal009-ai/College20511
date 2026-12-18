# SpareLink

> A hyperlocal spare-part discovery and emergency procurement platform for Nagpur’s industrial areas.

**Start here:** [Open the app](http://127.0.0.1:5173/) · [Explore live JSON data](http://127.0.0.1:5173/guide.html) · [API reference](http://127.0.0.1:8000/docs)

## See the workflow

```mermaid
flowchart LR
    A[Machine breakdown] --> B[Find or scan a part]
    B --> C[Compare nearby verified stock]
    C --> D[Raise SOS or reserve stock]
    D --> E[Order, dispatch, delivery]
    E --> F[Inventory, trust, and savings update]
```

SpareLink connects factories, dealers, and repair shops. It makes local stock, delivery estimates, price, freshness, and supplier reliability easier to compare before an emergency becomes prolonged downtime.

## Try it in three minutes

1. Open the app and select **Factory** or **Supplier** under **Hackathon judges**. Both demo accounts use a temporary browser copy of the sample data. **Exit demo** or refresh to reset. OCR, document uploads and live road estimates require the API and a company account.
2. Search `6205-2RS`, choose a supplier, or raise an **Emergency SOS** request.
3. Open **Supplier map** for the visual stock map, **Procurement assistant** for data-backed tables, or **Inventory → Scan register** to import a paper register.

Validate stock, compatibility, delivery terms, and commercial details before fulfilment.

## Interactive JSON explorer

The [interactive guide](http://127.0.0.1:5173/guide.html) makes the workspace data visible and inspectable without changing it.

| You can | How it works |
| --- | --- |
| Browse live stock | Filters inventory by part, model, supplier, and availability. |
| Inspect records | Select any supplier, stock, or SOS row to view its exact JSON. |
| Load an export | Choose **Load JSON** to inspect another valid SpareLink workspace locally. |
| Reuse visible data | Download the filtered records as JSON. |

The guide prioritizes the current browser workspace, then the local API workspace, then the included [`seed.json`](./seed.json) snapshot. It never overwrites app data.

## Main capabilities

| Need | Available feature |
| --- | --- |
| Find a spare part | Text, part number, voice input, image-label OCR, filters, and nearby supplier search. |
| Handle a breakdown | SOS broadcast, supplier quotes, price comparison, reservation expiry, and order stages. |
| Manage stock | Manual entry, CSV/XLSX upload, register scanning, freshness checks, low-stock alerts, and surplus listings. |
| Make a decision | Supplier map, configurable ranking, price/ETA/trust comparisons, multi-part plans, downtime calculator, and analytics. |
| Inspect data safely | Interactive JSON explorer, in-app tables, local API schema, and workspace records. |

## Run locally

### App with local accounts, inventory, routing, and OCR

```bash
python -m pip install -r requirements.txt
python -m unittest test_api
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```bash
VITE_WORKSPACE_API=http://127.0.0.1:8000 npm run dev
```

On Windows PowerShell, use:

```powershell
$env:VITE_WORKSPACE_API = "http://127.0.0.1:8000"
npm run dev
```

The first SQLite startup creates `manager@sparelink.local`, `supplier@sparelink.local`, and `admin@sparelink.local`. Their initial password is `ChangeMe!123`. Set `SPARELINK_SETUP_PASSWORD` before the first API start to choose a different setup password. The judge accounts are separate from these SQLite accounts.

## Use Supabase PostgreSQL

FastAPI handles company sign-in and permissions through `VITE_WORKSPACE_API`. Only the backend connects directly to PostgreSQL.

### Hackathon profiles

The two judge logins and the three original local email addresses paired with their published default password open isolated sample workspaces. The sample Admin can review suppliers in memory. Refresh or **Exit demo** to reset. Use a custom password for real FastAPI accounts, including local SQLite accounts. The original default pairs always open the demo in this frontend.

Demo sign-in requires internet access. The browser looks up a public profile identifier using the read-only Supabase function `sparelink_demo_profile`. These profiles are separate from Supabase Auth and never grant FastAPI sessions. Keep `sparelink_demo` out of the exposed schemas. For another project, apply the [demo migration](./supabase/migrations/20261218164031_isolated_judge_profiles.sql) and set both `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` before building. Use only a browser publishable key.

### Company workspace

| Backend setting | What happens |
| --- | --- |
| `SUPABASE_DB_URL` blank | The API uses the local `sparelink.sqlite` file. |
| `SUPABASE_DB_URL` set | The API uses the private `sparelink` schema. A connection failure stops startup. |
| `SPARELINK_SETUP_PASSWORD` | Required once for a new PostgreSQL workspace. Choose a unique password with at least 12 characters. |

1. **Check the schema.** If the `sparelink` schema already contains six tables, skip installation. For a new Supabase project, run the [workspace migration](./supabase/migrations/20261218154359_sparelink_private_workspace.sql) once as the database owner in the SQL Editor. It creates six empty tables with row level security enabled. Keep this schema private. The separate `schema.sql` file is an archived design.
2. **Set backend secrets.** Copy [`.env.example`](./.env.example) to `.env` beside `api.py` if you do not have one. In the Supabase dashboard open **Connect → Session pooler** and copy the [PostgreSQL URI](https://supabase.com/docs/guides/database/connecting-to-postgres) on port 5432 into `SUPABASE_DB_URL`. Replace the password placeholder with the URL-encoded database password. Remote connections require TLS. Use `sslmode=verify-full` with a trusted root certificate for hostname verification. Set a different password for `SPARELINK_SETUP_PASSWORD`. On a hosted backend, use its secret settings. Keep both secrets out of Git, Netlify frontend settings and all `VITE_` variables.
3. **Decide when to initialize.** To keep all six tables empty, stop here. The first successful API startup with both settings loads the bundled `seed.json` and creates only `admin@sparelink.local`. It never copies your local SQLite records, accounts, sessions or supplier documents. Register other companies through the app.
4. **Start and verify.** Run `python -m uvicorn api:app --host 127.0.0.1 --port 8000`. Open [GET /health](http://127.0.0.1:8000/health) and check that `database` is `postgresql`. Sign in with the setup password and change it. Remove `SPARELINK_SETUP_PASSWORD` from the backend environment after setup. Future restarts preserve existing data.

For a local check run `python -m unittest -v test_api test_postgres`. The integration tests run only when `SPARELINK_TEST_DB_URL` points at a separate local PostgreSQL server on `127.0.0.1` with the Supabase roles `anon`, `authenticated` and `service_role`. The test user needs permission to create disposable databases. The tests ignore the application's database URL.

## Local OCR

The scanner uses OpenCV for image cleanup and Tesseract for local text recognition. It supports English, Hindi, and Marathi packs stored in [`tessdata`](./tessdata). OCR detects reviewable rows only; it never treats a scan as physical-stock confirmation.

Use a well-lit, flat image with headings such as `model`, `name`, and `quantity`. Review every detected row before importing.

## Workspace data at a glance

| Dataset | Included records |
| --- | --- |
| Businesses | Factories, dealers, and repair shops around Hingna MIDC, Butibori, and MIHAN. |
| Inventory | Parts including bearings, sensors, belts, valves, motors, gears, pumps, relays, seals, and pneumatic components. |
| Transactions | Procurement requests, quotes, orders, reservations, alerts, and downtime records. |
| Source | [`seed.json`](./seed.json), which the API loads when initializing a new workspace. |

## API endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Check workspace access and identify the active database engine. |
| `GET /workspace` | Return the current workspace and revision. |
| `PUT /workspace` | Persist a valid workspace revision; returns `409` on a stale revision. |
| `POST /auth/login` | Start an authenticated company session. |
| `POST /auth/register` | Create a pending company account. |
| `POST /auth/password` | Change the signed-in account password. |
| `POST /supplier/onboarding` | Submit supplier verification details. |
| `POST /supplier/{business_index}/verify` | Administrator review of supplier verification. |
| `POST /stock/confirm` | Timestamp and audit a company stock confirmation. |
| `POST /route/estimate` | Return cached road distance and travel duration, with a labelled local fallback. |
| `POST /scan/ocr` | Read a JPEG, PNG, or WebP register image and return detected rows plus confidence. |
| `GET /graph/{model}` | Return graph edges for a stocked part model. |

The API hashes passwords, expires sessions and restricts stock confirmation and supplier verification by role. **Keep the API on a trusted workstation.** All signed-in accounts can read the full workspace, regardless of database engine. Full-workspace writes still lack some order, request and message permission checks. Reservations involving another company's inventory may be rejected by the current stock-edit guard. Keep the API private until reads are scoped by company and authorized server-side transactions handle those workflows. A production deployment also needs HTTPS, a managed secret store, password reset, stock-release jobs and consent-aware messaging.

## Important operating limits

- No identity verification, real payments, external messages, or certified compatibility decisions.
- Supplier delivery estimates, stock, prices, trust, and savings require operational verification.
- Any compatible alternative requires engineer verification.
- Operational outcomes must be measured against verified business records.
