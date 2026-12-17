# SpareLink AI

> A hyperlocal spare-part discovery and emergency procurement demo for Nagpur’s industrial areas.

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

1. Run the app, then sign in as **Vidarbha Industries**.
2. Search `6205-2RS`, choose a supplier, or raise an **Emergency SOS** request.
3. Open **Supplier map** for the visual stock map, **AI assistant** for data-backed tables, or **Inventory → Scan register** to import a paper register.

All people, businesses, prices, and performance figures are clearly labelled synthetic demo data.

## Interactive JSON explorer

The [interactive guide](http://127.0.0.1:5173/guide.html) makes the demo data visible and inspectable without changing it.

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
| Inspect data safely | Interactive JSON explorer, in-app tables, local API schema, and synthetic dataset. |

## Run locally

### App only

```bash
npm ci
npm run dev
```

Open the app at `http://127.0.0.1:5173/` and the interactive guide at `http://127.0.0.1:5173/guide.html`.

### App with persistent local API and OCR

```bash
python -m pip install -r requirements.txt
python -m unittest test_api
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```bash
VITE_DEMO_API=http://127.0.0.1:8000 npm run dev
```

On Windows PowerShell, use:

```powershell
$env:VITE_DEMO_API = "http://127.0.0.1:8000"
npm run dev
```

## Local OCR

The scanner uses OpenCV for image cleanup and Tesseract for local text recognition. It supports English, Hindi, and Marathi packs stored in [`tessdata`](./tessdata). OCR detects reviewable rows only; it never treats a scan as physical-stock confirmation.

Use a well-lit, flat image with headings such as `model`, `name`, and `quantity`. Review every detected row before importing.

## Demo data at a glance

| Dataset | Synthetic content |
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
| `POST /scan/ocr` | Read a JPEG, PNG, or WebP register image and return detected rows plus confidence. |
| `GET /graph/{model}` | Return graph edges for a stocked part model. |

The local API is for one trusted workstation only. A production version needs authenticated users, row-level security, server-side authorization, verified businesses, secure media storage, stock-release jobs, and consent-aware messaging.

## Important demo limits

- No identity verification, real payments, external messages, or certified compatibility decisions.
- Supplier delivery estimates, stock, prices, trust, and savings are illustrative.
- Any compatible alternative requires engineer verification.
- The app does not claim actual industrial performance from synthetic data.
