"""Local SentinelX API. Start with one worker for ordered streaming state."""

import json
import threading
from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import Literal

import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from pydantic import BaseModel, Field

from backend import learning
from backend import pipeline as ml
from backend.entities import connected
from backend.assistant import Question, Reply, configured, respond
from backend.store import FIELDS, TOPIC, Store
from backend.stream import Stream, monitor
from ml_engine.features import ROOT, Key, Payment, encode
from ml_engine.hybrid import ScoringHistory, inputs

Source = Literal["history", "live", "replay"]
Route = Literal["All", "Review", "High risk", "Routine"]
PENDING = "status IN ('Pending','Investigating')"


@asynccontextmanager
async def lifespan(app):
    global store, stream
    store = Store()
    stream = Stream(store)
    monitor_thread = threading.Thread(target=monitor, args=(store, stream.stop), daemon=True)
    monitor_thread.start()
    stream.worker.start()
    try:
        yield
    finally:
        stream.stop.set()
        stream.worker.join(10)
        monitor_thread.join(3)
        if not stream.worker.is_alive():
            store.db.close()


app = FastAPI(title="SentinelX · Fraud operations", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.get("/api/health")
def health():
    # Check the actual store before reporting readiness to Docker.
    if not store.query("SELECT 1 FROM metadata LIMIT 1"):
        raise HTTPException(503, "Dataset is not ready")
    return dict(
        model=ml.MODEL["version"],
        database="PostgreSQL" if store.postgres else "SQLite",
        stream=stream.status(),
        revision=store.revision,
        latest=dict(store.latest_review),
        drift=dict(store.drift),
        floor=ml.FLOOR,
        high=ml.HIGH,
    )


@app.get("/api/models/metrics")
def model():
    return {**ml.MODEL, "hybrid": ml.DETECTOR.report, "active_floor": ml.FLOOR, "active_high": ml.HIGH}


@app.get("/api/models/versions")
def versions():
    return [dict(name=ml.MODEL["name"], version=ml.MODEL["version"])]


@app.get("/api/dataset")
def dataset_summary():
    return store.query(
        """SELECT count(*) total, coalesce(sum(label),0) fraud, count(DISTINCT customer) customers,
        min(ts) first, max(ts) last FROM payments WHERE source='history'"""
    )[0]


@app.get("/api/drift")
@app.post("/api/drift/analyze")
def drift(source: Source = "history"):
    return store.drift[source]


def period(source, days):
    end = store.query("SELECT max(ts) ts FROM payments WHERE source=?", (source,))[0]["ts"]
    if not end:
        return "", "", ""
    last = date.fromisoformat(end[:10])
    first = last - timedelta(days=days - 1)
    return str(first), str(last), str(first - timedelta(days=days))


@app.get("/api/dashboard/summary")
def summary(source: Source = "history", days: int = Query(30, ge=1, le=365)):
    start, end, previous = period(source, days)
    daily = store.query(
        f"""SELECT substr(ts,1,10) AS day,count(*) total,sum(amount) amount,
        count(*) FILTER (WHERE route='High risk') high,count(*) FILTER (WHERE route='Review') review,
        count(*) FILTER (WHERE route!='Routine') flagged,count(*) FILTER (WHERE {PENDING}) pending
        FROM payments WHERE source=? AND ts>=? GROUP BY day ORDER BY day""",
        (source, previous),
    )
    hourly = []
    if source != "history" and len(daily) <= 2:
        hourly = store.query(
            f"""SELECT substr(ts,1,13)||':00' AS day,count(*) total,sum(amount) amount,
            count(*) FILTER (WHERE route='High risk') high,count(*) FILTER (WHERE route='Review') review,
            count(*) FILTER (WHERE route!='Routine') flagged,count(*) FILTER (WHERE {PENDING}) pending
            FROM payments WHERE source=? AND ts>=? GROUP BY day ORDER BY day""",
            (source, start),
        )
    channels = store.query(
        """SELECT channel, count(*) total,count(*) FILTER (WHERE route!='Routine') flagged
        FROM payments WHERE source=? AND ts>=? GROUP BY channel ORDER BY total DESC""",
        (source, start),
    )
    totals = store.query(
        f"""SELECT count(*) total,count(*) FILTER (WHERE {PENDING}) pending,
        min(ts) first,max(ts) last FROM payments WHERE source=?""",
        (source,),
    )[0]
    latest = store.query(
        f"""SELECT {FIELDS} FROM payments WHERE source=? AND ts>=?
        AND route!='Routine' ORDER BY ts DESC LIMIT 6""",
        (source, start),
    )
    return dict(
        start=start,
        end=end,
        channels=channels,
        totals=totals,
        alerts=latest,
        hourly=hourly,
        daily=[r for r in daily if r["day"] >= start],
        previous=[r for r in daily if r["day"] < start],
        drift=store.drift[source],
        revision=store.revision,
    )


@app.get("/api/transactions")
def transactions(
    source: Source = "history",
    q: str = Query("", max_length=80),
    route: Route = "All",
    status: Literal["All", "Open", "Closed", "Flagged"] = "All",
    sort: Literal["Newest", "Risk", "Amount"] = "Newest",
    offset: int = Query(0, ge=0),
    limit: int = Query(14, ge=1, le=500),
    days: int = Query(0, ge=0, le=365),
):
    clauses, args = ["source=?"], [source]
    if days:
        clauses.append("ts>=?")
        args.append(period(source, days)[0])
    if route != "All":
        clauses.append("route=?")
        args.append(route)
    if status != "All":
        clauses.append(
            {
                "Open": PENDING,
                "Closed": "status IN ('Legitimate','Suspicious')",
                "Flagged": "route!='Routine'",
            }[status]
        )
    if q.strip():
        clauses.append(
            "lower(id||' '||customer||' '||account||' '||recipient||' '||device||' '||category||' '||channel) LIKE ? ESCAPE '!'"
        )
        term = q.strip().lower().replace("!", "!!").replace("%", "!%").replace("_", "!_")
        args.append(f"%{term}%")
    where = " WHERE " + " AND ".join(clauses)
    order = {"Newest": "ts", "Risk": "probability", "Amount": "amount"}[sort]
    count = store.query("SELECT count(*) n FROM payments" + where, args)[0]["n"]
    rows = store.query(
        f"SELECT {FIELDS} FROM payments" + where + f" ORDER BY {order} DESC, id LIMIT ? OFFSET ?",
        [*args, limit, offset],
    )
    return dict(total=count, rows=rows)


@app.get("/api/alerts")
def alerts(source: Source = "history"):
    return transactions(source, "", "All", "Flagged", "Newest", 0, 50, 0)["rows"]


def lookup(source, key):
    rows = store.query("SELECT * FROM payments WHERE source=? AND id=?", (source, key))
    if not rows:
        raise HTTPException(404, "Unknown transaction")
    return rows[0]


@app.get("/api/transactions/{key}")
@app.get("/api/investigate/{key}")
def detail(key: str, source: Source = "history"):
    row = lookup(source, key)
    row.pop("label")
    row.pop("rowid", None)
    row["payment"] = json.loads(row.pop("payload"))
    row["signals"] = json.loads(row["signals"]) if row.get("signals") else None
    row["explanation"] = explain_vector(row)
    row["notes"] = store.query(
        "SELECT source,id,at,outcome,remarks,owner FROM notes WHERE source=? AND id=? ORDER BY rowid DESC", (source, key)
    )
    return row


def explain_vector(row):
    vector = row.pop("vector")
    return ml.explain(np.frombuffer(vector, np.float32), version=row["model"])


@app.get("/api/explain/{key}")
def explain(key: str, source: Source = "history"):
    answer = explain_vector(lookup(source, key))
    if answer is None:
        raise HTTPException(409, "Archived model required")
    return answer


@app.get("/api/investigate/{key}/graph")
def graph(key: str, source: Source = "history"):
    row = lookup(source, key)
    entities = []
    for kind in ("customer", "account", "device", "recipient"):
        args = (source, row[kind], row["ts"], key)
        where = f" FROM payments WHERE source=? AND {kind}=? AND ts<=? AND id!=?"
        summary = store.query(
            "SELECT count(*) total,count(distinct customer) customers,"
            + "count(*) FILTER (WHERE route!='Routine') flagged"
            + where,
            args,
        )[0]
        related = store.query(f"SELECT {FIELDS}" + where + " ORDER BY ts DESC LIMIT 10", args)
        entities.append(dict(kind=kind, name=row[kind], rows=related, **summary))
    return entities


@app.get("/api/investigate/{key}/entities")
def entities(key: Key, source: Source = "history"):
    result = connected(store, source, key)
    if result is None:
        raise HTTPException(404, "No payment with this ID in the selected source.")
    return result


@app.get("/api/training/cases", dependencies=[Depends(learning.require_operator)])
def training_cases(
    response: Response, status: learning.Status = "Pending", offset: int = Query(0, ge=0)
):
    response.headers["Cache-Control"] = "no-store"
    return learning.listing(store, status, offset)


@app.post("/api/training/cases/{key}/save", dependencies=[Depends(learning.require_operator)])
def nominate_case(key: Key):
    return learning.nominate(store, key)


@app.post("/api/training/cases/{key}/decision", dependencies=[Depends(learning.require_operator)])
def verify_case(key: Key, verdict: learning.Verdict):
    return learning.decide(store, key, verdict)


@app.get("/api/investigate/{key}/timeline")
def timeline(key: str, source: Source = "history"):
    return graph(key, source)[0]["rows"]


class Decision(BaseModel):
    outcome: Literal["Investigating", "Legitimate", "Suspicious"]
    remarks: str = Field(min_length=1, max_length=2000, pattern=r"\S")
    owner: str = Field(min_length=1, max_length=80, pattern=r"\S")


@app.post("/api/feedback/{key}")
def feedback(key: str, decision: Decision, source: Source = "history"):
    if not store.feedback(source, key, decision):
        raise HTTPException(404, "Unknown transaction")
    store.refresh_metrics(source)
    return dict(status=decision.outcome)


class Replay(BaseModel):
    playing: bool
    rate: int = Field(default=5, ge=1, le=20)


@app.post("/api/replay")
def control(command: Replay):
    if command.playing and not stream.ready:
        raise HTTPException(503, "Kafka is not connected")
    stream.rate = command.rate
    stream.play.set() if command.playing else stream.play.clear()
    return stream.status()


@app.post("/api/stream", status_code=202)
def publish(p: Payment):
    if not stream.ready:
        raise HTTPException(503, "Kafka is not connected")
    try:
        stream.send(TOPIC + "transactions", p.transaction_id, p.model_dump_json())
    except Exception as exc:
        raise HTTPException(503, "Kafka delivery unconfirmed") from exc
    return dict(queued=p.transaction_id)


@app.post("/api/predict")
def preview(p: Payment):
    with store.lock:
        try:
            history = store.histories["live"]
            features = history.features(p)
            x = encode(features, ml.MODEL["columns"])
            network = history.network(p)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    prob = float(ml.predict([x])[0])
    route, signals = ml.DETECTOR.decide(prob, ml.DETECTOR.score([inputs(features)])[0], network, ml.FLOOR, ml.HIGH)
    return dict(id=p.transaction_id, probability=prob, route=route, signals=signals, explanation=ml.explain(x))


@app.post("/api/predict/batch")
def batch(rows: list[Payment]):
    if not 1 <= len(rows) <= 50000:
        raise HTTPException(422, "Choose 1–50,000 payments")
    if len({p.transaction_id for p in rows}) != len(rows):
        raise HTTPException(422, "Duplicate transaction IDs")
    h = ScoringHistory()
    rows.sort(key=lambda p: p.timestamp_ist)
    matrix, behavioral, networks = [], [], []
    for p in rows:
        features = h.features(p)
        matrix.append(encode(features, ml.MODEL["columns"]))
        behavioral.append(inputs(features))
        networks.append(h.network(p))
        h.observe(p)
    probs = ml.predict(matrix)
    results = []
    for p, prob, score, network in zip(rows, probs, ml.DETECTOR.score(behavioral), networks):
        route, signals = ml.DETECTOR.decide(prob, score, network, ml.FLOOR, ml.HIGH)
        results.append(dict(id=p.transaction_id, probability=float(prob), route=route, signals=signals))
    return results


@app.post("/api/simulator/run")
def simulate(
    scenario: Literal["Seasonal", "Shared phone"],
    count: int = Query(200, ge=10, le=1000),
    increase: int = Query(60, ge=10, le=300),
):
    rows = store.query(
        "SELECT payload FROM payments WHERE source='history' ORDER BY ts DESC LIMIT ?", (count,)
    )
    original = [Payment.model_validate_json(row["payload"]) for row in reversed(rows)]
    altered = []
    for i, p in enumerate(original):
        changes = {}
        if scenario == "Seasonal":
            changes = dict(amount_inr=p.amount_inr * (1 + increase / 100))
        elif i % 5 == 0:
            changes = dict(
                device_type="Android", device_id="DemoPhone", channel="UPI App", payment_type="UPI"
            )
        altered.append(p.model_copy(update=changes))

    def stats(events):
        results = batch(events)
        return dict(
            flagged=sum(r["route"] != "Routine" for r in results),
            amount=sum(p.amount_inr for p in events),
            total=len(events),
        )

    return dict(baseline=stats(original), simulated=stats(altered))


@app.get("/api/assistant/status")
def assistant_status():
    return {"configured": configured(), "schema_version": "sentinelx.cdm.v1"}


@app.post("/api/assistant/chat", response_model=Reply, response_model_exclude_none=True)
def assistant(q: Question):
    return respond(q, store, detail, graph)


if (ROOT / "frontend/dist/index.html").exists():
    app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="dashboard")
