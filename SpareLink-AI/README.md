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

1. Run the local API and app, then sign in with `manager@sparelink.local` and `ChangeMe!123`.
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

The first local startup creates three accounts: `manager@sparelink.local`, `supplier@sparelink.local`, and `admin@sparelink.local`. Their initial password is `ChangeMe!123`. Set `SPARELINK_SETUP_PASSWORD` before the first API start to choose a different setup password.

## Local OCR

The scanner uses OpenCV for image cleanup and Tesseract for local text recognition. It supports English, Hindi, and Marathi packs stored in [`tessdata`](./tessdata). OCR detects reviewable rows only; it never treats a scan as physical-stock confirmation.

Use a well-lit, flat image with headings such as `model`, `name`, and `quantity`. Review every detected row before importing.

## Workspace data at a glance

| Dataset | Included records |
| --- | --- |
| Businesses | Factories, dealers, and repair shops around Hingna MIDC, Butibori, and MIHAN. |
| Inventory | Parts including bearings, sensors, belts, valves, motors, gears, pumps, relays, seals, and pneumatic components. |
| Transactions | Procurement requests, quotes, orders, reservations, alerts, and downtime records. |
| Source | [`seed.json`](./seed.json), which the local API loads into SQLite on first run. |

## API endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /workspace` | Return the current local workspace and revision. |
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

The local API uses password-hashed, time-limited company sessions and restricts stock confirmation and supplier verification by role. **This is still a trusted-workstation application, not secure multi-tenant access**: authenticated accounts receive the full workspace, and full-workspace writes do not yet enforce every order, request and message permission. Reservations involving another company's inventory may be rejected by the current stock-edit guard. Do not expose the service to a network or use real private business data until those workflows move to authorized server-side transactions with tenant-scoped reads. A production deployment also needs HTTPS, a managed secret store, password reset, stock-release jobs, and consent-aware messaging.

## Important operating limits

- No identity verification, real payments, external messages, or certified compatibility decisions.
- Supplier delivery estimates, stock, prices, trust, and savings require operational verification.
- Any compatible alternative requires engineer verification.
- Operational outcomes must be measured against verified business records.
