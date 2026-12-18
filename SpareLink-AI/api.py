"""Local SpareLink workspace backend. Bind to loopback only.

OpenCV and Tesseract run on the API host. Workspace storage can be local
SQLite or a backend-only PostgreSQL connection to Supabase.
"""
from pathlib import Path
import hashlib, hmac, json, math, os, re, secrets, time
from collections import defaultdict
from contextlib import asynccontextmanager

import cv2
import numpy as np
import pytesseract
import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import networkx as nx

from database import Connection, Database

root = Path(__file__).resolve().parent
load_dotenv(root / ".env", interpolate=False)
db = Database(root / "sparelink.sqlite", os.getenv("SUPABASE_DB_URL", ""))


@asynccontextmanager
async def lifespan(app: FastAPI):
    with db.running():
        init()
        yield


app = FastAPI(title="SpareLink workspace service", version="1.2", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173","http://127.0.0.1:5173"],allow_methods=["GET","PUT","POST"],allow_headers=["Content-Type", "Authorization"])
# The Windows installer does not refresh the PATH of already-open terminals.
# Prefer an explicit override, then its normal install location, so the local
# scanner works immediately after installation. Language packs live alongside
# this project to avoid requiring write access to Program Files.
for candidate in (
    os.environ.get("TESSERACT_CMD"),
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
):
    if candidate and Path(candidate).is_file():
        pytesseract.pytesseract.tesseract_cmd = candidate
        break
TESSDATA_DIR = Path(os.environ.get("SPARELINK_TESSDATA", root / "tessdata"))
# pytesseract uses Windows' non-POSIX argument splitting; quoting a path there
# leaves literal quote characters in Tesseract's directory lookup. The bundled
# workspace path has no spaces, so a forward-slash path is the reliable form.
TESSDATA_CONFIG = (
    f"--tessdata-dir {TESSDATA_DIR.resolve().as_posix()}"
    if TESSDATA_DIR.is_dir()
    else ""
)


def init():
    """Bootstrap once, inside one transaction, without copying a local database."""
    with db.transaction() as con:
        if db.url:
            # Serialize initial setup if several API workers start together.
            con.execute("select pg_advisory_xact_lock(826551920)")
        workspace_exists = con.execute("select 1 from workspace where id=1").fetchone()
        accounts_exist = con.execute("select 1 from accounts limit 1").fetchone()
        if workspace_exists and accounts_exist:
            return
        password = os.getenv("SPARELINK_SETUP_PASSWORD", "")
        if db.url:
            if workspace_exists or accounts_exist:
                raise RuntimeError("Incomplete PostgreSQL workspace. Check the database before starting.")
            if len(password.strip()) < 12 or password.strip() == "ChangeMe!123":
                raise RuntimeError("Set a unique SPARELINK_SETUP_PASSWORD of at least 12 characters for the first PostgreSQL startup.")
        else:
            password = password or "ChangeMe!123"
        if not workspace_exists:
            con.execute(
                "insert into workspace(id,revision,body) values (1,0,?) on conflict(id) do nothing",
                ((root / "seed.json").read_text(encoding="utf-8"),),
            )
        if not accounts_exist:
            accounts = []
            if not db.url:
                accounts.extend([
                    ("manager@sparelink.local", 0, "Factory"),
                    ("supplier@sparelink.local", 1, "Supplier"),
                ])
            accounts.append(("admin@sparelink.local", 0, "Admin"))
            for email, business_index, role in accounts:
                con.execute(
                    """insert into accounts(email,password_hash,business_index,role,created_at)
                       values(?,?,?,?,?) on conflict(email) do nothing""",
                    (email, password_hash(password), business_index, role, int(time.time())),
                )


class Snapshot(BaseModel):
    revision: int = Field(ge=0)
    state: dict


class Credentials(BaseModel):
    email: str
    password: str


class PasswordChange(BaseModel):
    current_password: str
    new_password: str


class Registration(BaseModel):
    email: str
    password: str
    business_name: str
    owner: str = ""
    role: str = "Factory"
    area: str = "Hingna MIDC"


class SupplierOnboarding(BaseModel):
    registration: str
    document_name: str
    address: str = ""
    latitude: float | None = None
    longitude: float | None = None


class StockConfirmation(BaseModel):
    inventory_ids: list[int] = Field(min_length=1, max_length=500)


class VerificationDecision(BaseModel):
    status: str


class RouteRequest(BaseModel):
    from_lat: float = Field(ge=-90, le=90)
    from_lng: float = Field(ge=-180, le=180)
    to_lat: float = Field(ge=-90, le=90)
    to_lng: float = Field(ge=-180, le=180)


def password_hash(password: str) -> str:
    salt = secrets.token_bytes(16)
    encoded = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return salt.hex() + "$" + encoded.hex()


def valid_password(password: str, encoded: str) -> bool:
    try:
        salt, expected = (bytes.fromhex(value) for value in encoded.split("$", 1))
        actual = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
        return hmac.compare_digest(actual, expected)
    except (TypeError, ValueError):
        return False


def account_payload(row: tuple) -> dict:
    return {
        "id": row[0], "email": row[1], "businessIndex": row[2],
        "role": row[3], "active": bool(row[4]),
    }


def session_key(token: str) -> str:
    # Keep existing SQLite sessions valid. Only store a digest in Supabase.
    return hashlib.sha256(token.encode()).hexdigest() if db.url else token


def issue_session(con: Connection, account_id: int) -> str:
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    con.execute("delete from sessions where expires_at<?", (now,))
    con.execute(
        "insert into sessions(token,account_id,expires_at,created_at) values(?,?,?,?)",
        (session_key(token), account_id, now + 60 * 60 * 12, now),
    )
    return token


def current_account(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sign in to access this workspace")
    token = authorization.removeprefix("Bearer ").strip()
    with db.transaction() as con:
        row = con.execute(
            """select a.id,a.email,a.business_index,a.role,a.active,s.expires_at
               from sessions s join accounts a on a.id=s.account_id where s.token=?""",
            (session_key(token),),
        ).fetchone()
    if not row or row[5] < int(time.time()) or not row[4]:
        raise HTTPException(401, "Your sign-in has expired")
    return account_payload(row[:5])


def read_workspace(con: Connection) -> tuple[int, dict]:
    revision, body = con.execute("select revision,body from workspace where id=1").fetchone()
    return revision, json.loads(body) if isinstance(body, str) else body


def write_workspace(con: Connection, revision: int, state: dict) -> int:
    changed = con.execute(
        "update workspace set revision=revision+1,body=? where id=1 and revision=?",
        (json.dumps(state), revision),
    )
    if not changed.rowcount:
        raise HTTPException(409, "Reload before editing this version")
    return revision + 1


# Common register headers. Values are kept deliberately small: the import UI
# only accepts the inventory fields that it can validate before writing stock.
HEADER_ALIASES = {
    "model": {"model", "partno", "partnumber", "partcode", "code", "itemcode"},
    "name": {"part", "partname", "item", "itemname", "description", "name"},
    "n": {"qty", "quantity", "stock", "count", "nos", "number"},
    "brand": {"brand", "make", "manufacturer"},
    "price": {"price", "rate", "unitprice", "cost"},
}
MODEL = re.compile(r"\b[A-Z0-9][A-Z0-9./-]{2,}\b", re.I)


def normalized(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def clean_cell(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip(" |,;:")


def ocr_lines(data: dict) -> list[list[dict]]:
    """Group Tesseract word boxes into visual rows, retaining x positions."""
    words = []
    for i, text in enumerate(data["text"]):
        text = clean_cell(text)
        confidence = float(data["conf"][i]) if str(data["conf"][i]) != "-1" else -1
        if text and confidence >= 0:
            words.append({
                "text": text,
                "left": int(data["left"][i]),
                "top": int(data["top"][i]),
                "height": int(data["height"][i]),
                "conf": confidence,
            })
    words.sort(key=lambda word: (word["top"], word["left"]))
    lines: list[list[dict]] = []
    for word in words:
        if not lines:
            lines.append([word])
            continue
        line = lines[-1]
        centre = sum(item["top"] + item["height"] / 2 for item in line) / len(line)
        tolerance = max(10, max(item["height"] for item in line) * 0.8)
        if abs(word["top"] + word["height"] / 2 - centre) <= tolerance:
            line.append(word)
        else:
            lines.append([word])
    return [sorted(line, key=lambda word: word["left"]) for line in lines]


def header_columns(lines: list[list[dict]]) -> tuple[int, list[tuple[int, str]]]:
    """Find an inventory-style header and its left edges, if one is present."""
    for index, line in enumerate(lines[:8]):
        found = []
        for word_index, word in enumerate(line):
            following = line[word_index + 1]["text"] if word_index + 1 < len(line) else ""
            keys = [normalized(word["text"] + following), normalized(word["text"])]
            for field, aliases in HEADER_ALIASES.items():
                if any(key in aliases for key in keys):
                    found.append((word["left"], field))
                    break
        if len({field for _, field in found}) >= 2:
            return index, sorted(found)
    return -1, []


def nearest_column(left: int, columns: list[tuple[int, str]]) -> str:
    return min(columns, key=lambda column: abs(left - column[0]))[1]


def as_number(value: str) -> float | None:
    match = re.search(r"\d+(?:[,.]\d+)?", value.replace(",", ""))
    return float(match.group()) if match else None


def candidate_model(text: str) -> str:
    candidates = [item.upper() for item in MODEL.findall(text)]
    # Avoid accepting quantities and prices as a model when a more likely code
    # exists. Industrial models usually have a letter, dash, slash, or 4+ chars.
    candidates = [item for item in candidates if not item.isdigit() or len(item) >= 4]
    return max(candidates, key=len, default="")


def rows_from_ocr(data: dict) -> tuple[list[dict], list[str]]:
    lines = ocr_lines(data)
    header_index, columns = header_columns(lines)
    start = header_index + 1 if header_index >= 0 else 0
    rows, warnings = [], []
    for line in lines[start:]:
        text = clean_cell(" ".join(word["text"] for word in line))
        if not text:
            continue
        cells = defaultdict(list)
        if columns:
            for word in line:
                cells[nearest_column(word["left"], columns)].append(word["text"])
        values = {field: clean_cell(" ".join(cell)) for field, cell in cells.items()}
        model = candidate_model(values.get("model", "")) or candidate_model(text)
        quantity = as_number(values.get("n", ""))
        if quantity is None:
            numbers = re.findall(r"\b\d+\b", text)
            # Do not guess a quantity from the digits inside a part model.
            quantity = float(numbers[-1]) if numbers else None
        name = values.get("name", "")
        if not name:
            name = clean_cell(re.sub(re.escape(model), "", text, flags=re.I))
            name = re.sub(r"\b\d+(?:[,.]\d+)?\b", "", name).strip(" -|")
        confidence = round(sum(word["conf"] for word in line) / len(line))
        if model and quantity is not None and quantity >= 0:
            rows.append({
                "model": model,
                "name": name or "Unidentified part",
                "n": int(quantity) if quantity.is_integer() else quantity,
                "brand": values.get("brand", ""),
                "price": as_number(values.get("price", "")) or 0,
                "confidence": confidence,
            })
        elif candidate_model(text):
            warnings.append(f"Could not confirm quantity for: {text}")
    return rows, warnings


def labels_from_ocr(data: dict) -> list[dict]:
    """Extract likely part numbers without requiring an inventory quantity."""
    rows, seen = [], set()
    for line in ocr_lines(data):
        for word in line:
            model = word["text"].strip(" |,;:()[]").upper()
            if not re.fullmatch(r"[A-Z0-9][A-Z0-9./-]{2,}", model):
                continue
            if not re.search(r"\d", model) or (model.isdigit() and len(model) < 4):
                continue
            if model not in seen:
                seen.add(model)
                rows.append({"model": model, "name": "", "confidence": round(word["conf"])})
    return rows


@app.get("/health")
def health():
    with db.transaction() as con:
        if not con.execute("select 1 from workspace where id=1").fetchone():
            raise HTTPException(503, "Workspace unavailable")
    return {"status": "ok", "database": "postgresql" if db.url else "sqlite"}


@app.post("/auth/login")
def login(credentials: Credentials):
    email = credentials.email.strip().lower()
    with db.transaction() as con:
        row = con.execute(
            "select id,email,password_hash,business_index,role,active from accounts where email=?",
            (email,),
        ).fetchone()
        if not row or not valid_password(credentials.password, row[2]) or not row[5]:
            raise HTTPException(401, "Email or password is incorrect")
        token = issue_session(con, row[0])
    return {"token": token, "account": account_payload((row[0], row[1], row[3], row[4], row[5]))}


@app.post("/auth/register")
def register_account(registration: Registration):
    email = registration.email.strip().lower()
    business_name = registration.business_name.strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(422, "Enter a valid email address")
    if len(registration.password) < 10:
        raise HTTPException(422, "Use a password with at least 10 characters")
    if not business_name or registration.role not in {"Factory", "Supplier", "Repair shop"}:
        raise HTTPException(422, "Enter business details and a valid business type")
    with db.transaction() as con:
        if con.execute("select 1 from accounts where email=?", (email,)).fetchone():
            raise HTTPException(409, "An account already uses this email")
        revision, state = read_workspace(con)
        business_index = len(state["biz"])
        state["biz"].append({
            "name": business_name,
            "owner": registration.owner.strip(),
            "email": email,
            "area": registration.area,
            "role": {"Factory": 0, "Supplier": 1, "Repair shop": 2}[registration.role],
            "status": "Pending",
            "lat": 21.1466,
            "lng": 79.0889,
            "done": 0,
            "cancel": 0,
            "accuracy": 0,
            "ontime": 0,
            "rating": 0,
            "response": 0,
            "verification": {"state": "Not submitted"},
        })
        write_workspace(con, revision, state)
        created = con.execute(
            """insert into accounts(email,password_hash,business_index,role,created_at)
               values(?,?,?,?,?) on conflict(email) do nothing returning id""",
            (email, password_hash(registration.password), business_index, registration.role, int(time.time())),
        ).fetchone()
        if not created:
            raise HTTPException(409, "An account already uses this email")
        account_id = created[0]
        token = issue_session(con, account_id)
    return {
        "token": token,
        "account": {"id": account_id, "email": email, "businessIndex": business_index, "role": registration.role, "active": True},
    }


@app.get("/auth/me")
def me(account: dict = Depends(current_account)):
    return {"account": account}


@app.post("/auth/logout")
def logout(authorization: str | None = Header(default=None), account: dict = Depends(current_account)):
    token = authorization.removeprefix("Bearer ").strip()
    with db.transaction() as con:
        con.execute("delete from sessions where token=?", (session_key(token),))
    return {"ok": True}


@app.post("/auth/password")
def change_password(payload: PasswordChange, account: dict = Depends(current_account)):
    if len(payload.new_password) < 10:
        raise HTTPException(422, "Use a password with at least 10 characters")
    with db.transaction() as con:
        stored = con.execute("select password_hash from accounts where id=?", (account["id"],)).fetchone()
        if not stored or not valid_password(payload.current_password, stored[0]):
            raise HTTPException(401, "Current password is incorrect")
        con.execute("update accounts set password_hash=? where id=?", (password_hash(payload.new_password), account["id"]))
    return {"ok": True}


@app.post("/supplier/onboarding")
def supplier_onboarding(registration: str = Form(...), address: str = Form(""), latitude: float = Form(...), longitude: float = Form(...), document: UploadFile = File(...), account: dict = Depends(current_account)):
    if account["role"] not in {"Supplier", "Repair shop"}:
        raise HTTPException(403, "Only supplier and repair-shop accounts can submit verification")
    if not registration.strip() or not document.filename:
        raise HTTPException(422, "Registration number and verification document are required")
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        raise HTTPException(422, "Invalid coordinates")
    if document.content_type not in {"application/pdf", "image/jpeg", "image/png"}:
        raise HTTPException(415, "Use a PDF, JPEG, or PNG document")
    content = document.file.read(5_000_001)
    if not content or len(content) > 5_000_000:
        raise HTTPException(413, "Use a document under 5 MB")
    with db.transaction() as con:
        revision, state = read_workspace(con)
        business = state["biz"][account["businessIndex"]]
        business["status"] = "Pending"
        business["address"] = address.strip()
        business["lat"] = latitude
        business["lng"] = longitude
        business["verification"] = {
            "state": "Submitted",
            "registration": registration.strip(),
            "document": Path(document.filename).name,
            "submittedAt": int(time.time() * 1000),
        }
        state.setdefault("logs", []).insert(0, {
            "msg": business["name"] + " submitted supplier verification",
            "at": int(time.time() * 1000), "wa": False, "email": False,
        })
        revision = write_workspace(con, revision, state)
        con.execute(
            """insert into verification_documents(business_index,filename,content_type,content,submitted_at)
               values (?,?,?,?,?) on conflict(business_index) do update set
               filename=excluded.filename, content_type=excluded.content_type,
               content=excluded.content, submitted_at=excluded.submitted_at""",
            (account["businessIndex"], Path(document.filename).name, document.content_type, content, int(time.time())),
        )
    return {"status": "Pending", "revision": revision}


@app.get("/supplier/{business_index}/document")
def supplier_document(business_index: int, account: dict = Depends(current_account)):
    if account["role"] != "Admin" and account["businessIndex"] != business_index:
        raise HTTPException(403, "Not permitted to view this document")
    with db.transaction() as con:
        row = con.execute("select content_type,content from verification_documents where business_index=?", (business_index,)).fetchone()
    if not row:
        raise HTTPException(404, "No verification document was submitted")
    return Response(content=row[1], media_type=row[0], headers={"Content-Disposition": "attachment"})


@app.post("/stock/confirm")
def confirm_stock(payload: StockConfirmation, account: dict = Depends(current_account)):
    if account["role"] not in {"Supplier", "Repair shop", "Factory", "Admin"}:
        raise HTTPException(403, "This account cannot confirm stock")
    with db.transaction() as con:
        revision, state = read_workspace(con)
        confirmed, stamp = [], int(time.time() * 1000)
        for inventory_id in set(payload.inventory_ids):
            if inventory_id < 0 or inventory_id >= len(state["inv"]):
                raise HTTPException(422, "Unknown inventory record")
            item = state["inv"][inventory_id]
            if account["role"] != "Admin" and item["s"] != account["businessIndex"]:
                raise HTTPException(403, "You can confirm only your company stock")
            if item.get("deleted"):
                continue
            item["time"] = stamp
            item["verifiedAt"] = stamp
            item["verifiedBy"] = account["id"]
            confirmed.append(item)
            con.execute(
                "insert into stock_updates(business_index,inventory_id,quantity,confirmed_at,account_id) values(?,?,?,?,?)",
                (item["s"], inventory_id, int(item["n"]), stamp, account["id"]),
            )
        if not confirmed:
            raise HTTPException(422, "No active stock records were selected")
        state.setdefault("logs", []).insert(0, {
            "msg": str(len(confirmed)) + " stock records confirmed by " + state["biz"][account["businessIndex"]]["name"],
            "at": stamp, "wa": False, "email": False,
        })
        revision = write_workspace(con, revision, state)
    return {"count": len(confirmed), "confirmedAt": stamp, "revision": revision}


@app.post("/supplier/{business_index}/verify")
def review_supplier(business_index: int, decision: VerificationDecision, account: dict = Depends(current_account)):
    if account["role"] != "Admin":
        raise HTTPException(403, "Only administrators can review supplier verification")
    if decision.status not in {"Verified", "Rejected", "Pending"}:
        raise HTTPException(422, "Use Verified, Rejected, or Pending")
    with db.transaction() as con:
        revision, state = read_workspace(con)
        if business_index < 0 or business_index >= len(state["biz"]):
            raise HTTPException(404, "Business not found")
        business = state["biz"][business_index]
        if business["role"] not in {1, 2}:
            raise HTTPException(422, "Only suppliers and repair shops use this verification workflow")
        business["status"] = decision.status
        verification = business.setdefault("verification", {})
        verification.update({"state": decision.status, "reviewedAt": int(time.time() * 1000), "reviewedBy": account["id"]})
        state.setdefault("logs", []).insert(0, {
            "msg": business["name"] + " verification " + decision.status.lower(),
            "at": int(time.time() * 1000), "wa": False, "email": False,
        })
        revision = write_workspace(con, revision, state)
    return {"status": decision.status, "revision": revision}


def fallback_route(payload: RouteRequest) -> tuple[float, int]:
    lat1, lon1, lat2, lon2 = map(math.radians, (payload.from_lat, payload.from_lng, payload.to_lat, payload.to_lng))
    arc = 2 * math.asin(math.sqrt(
        math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    ))
    direct_km = 6371 * arc
    road_km = max(0.2, direct_km * 1.25)
    return round(road_km, 1), max(3, round(road_km / 27 * 60))


@app.post("/route/estimate")
def route_estimate(payload: RouteRequest, account: dict = Depends(current_account)):
    key = ":".join(str(round(value, 4)) for value in (payload.from_lat, payload.from_lng, payload.to_lat, payload.to_lng))
    now = int(time.time())
    with db.transaction() as con:
        cached = con.execute("select distance_km,duration_min,source from route_cache where cache_key=? and expires_at>?", (key, now)).fetchone()
    if cached:
        return {"distanceKm": cached[0], "durationMin": cached[1], "source": cached[2], "cached": True}
    source = "road route"
    try:
        url = f"https://router.project-osrm.org/route/v1/driving/{payload.from_lng},{payload.from_lat};{payload.to_lng},{payload.to_lat}"
        with httpx.Client(timeout=6) as client:
            response = client.get(url, params={"overview": "false"})
            route = response.json().get("routes", [])[0]
        distance_km = round(route["distance"] / 1000, 1)
        duration_min = max(1, round(route["duration"] / 60))
    except (httpx.HTTPError, IndexError, KeyError, TypeError, ValueError):
        distance_km, duration_min = fallback_route(payload)
        source = "distance fallback"
    with db.transaction() as con:
        con.execute(
            """insert into route_cache(cache_key,distance_km,duration_min,source,expires_at)
               values(?,?,?,?,?) on conflict(cache_key) do update set
               distance_km=excluded.distance_km, duration_min=excluded.duration_min,
               source=excluded.source, expires_at=excluded.expires_at""",
            (key, distance_km, duration_min, source, now + 60 * 30),
        )
    return {"distanceKm": distance_km, "durationMin": duration_min, "source": source, "cached": False}


def preprocess_scan(image: np.ndarray) -> np.ndarray:
    """Make photographed paper registers more legible for Tesseract with OpenCV."""
    if max(image.shape[:2]) < 1400:
        scale = 1400 / max(image.shape[:2])
        image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.fastNlMeansDenoising(gray, None, 10, 7, 21)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    binary = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 11
    )
    # Thin horizontal/vertical rules confuse page-layout OCR. Keeping text while
    # removing only long strokes is more dependable than attempting full table
    # reconstruction from arbitrary paper registers.
    horizontal = cv2.morphologyEx(
        cv2.bitwise_not(binary), cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (max(30, binary.shape[1] // 25), 1)),
    )
    vertical = cv2.morphologyEx(
        cv2.bitwise_not(binary), cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(30, binary.shape[0] // 25))),
    )
    return cv2.bitwise_or(binary, cv2.bitwise_or(horizontal, vertical))


@app.post("/scan/ocr")
async def scan_inventory(
    image: UploadFile = File(...), language: str = Form("eng"),
    mode: str = Form("register"),
    account: dict = Depends(current_account),
):
    """Read an inventory register and return reviewable rows; never writes stock."""
    if image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Use a JPEG, PNG, or WebP image")
    payload = await image.read()
    if not payload or len(payload) > 5_000_000:
        raise HTTPException(413, "Use an image smaller than 5 MB")
    source = cv2.imdecode(np.frombuffer(payload, np.uint8), cv2.IMREAD_COLOR)
    if source is None:
        raise HTTPException(422, "The image could not be decoded")
    requested = "+".join(part for part in language.split("+") if part in {"eng", "hin", "mar"}) or "eng"
    try:
        installed = set(pytesseract.get_languages(config=TESSDATA_CONFIG))
    except pytesseract.TesseractNotFoundError as error:
        raise HTTPException(
            503,
            "Tesseract is not installed. Install it and add it to PATH before scanning.",
        ) from error
    languages = [part for part in requested.split("+") if part in installed]
    if not languages:
        languages = ["eng"] if "eng" in installed else []
    if not languages:
        raise HTTPException(503, "No supported Tesseract language data is installed")
    try:
        data = pytesseract.image_to_data(
            preprocess_scan(source),
            lang="+".join(languages),
            config=(TESSDATA_CONFIG + " --oem 3 --psm 6").strip(),
            output_type=pytesseract.Output.DICT,
        )
    except pytesseract.TesseractError as error:
        raise HTTPException(422, f"OCR failed: {error}") from error
    if mode not in {"register", "label"}:
        raise HTTPException(422, "Choose label or register scanning")
    if mode == "label":
        rows, warnings = labels_from_ocr(data), []
    else:
        rows, warnings = rows_from_ocr(data)
    return {
        "rows": rows,
        "warnings": warnings,
        "language": "+".join(languages),
        "message": "Review every row before import; low-confidence readings are not stock confirmation.",
    }

def validate_workspace_edit(before: dict, candidate: dict, account: dict) -> None:
    """Reject cross-company stock/profile edits from full-workspace clients."""
    if account["role"] == "Admin":
        return
    business_index = account["businessIndex"]
    if len(candidate["biz"]) != len(before["biz"]) or len(candidate["inv"]) < len(before["inv"]):
        raise HTTPException(403, "Records cannot be removed or companies added through workspace sync")
    before_inventory = {item["id"]: item for item in before["inv"]}
    for item in candidate["inv"]:
        previous = before_inventory.get(item.get("id"))
        if previous and previous.get("s") != business_index and item != previous:
            raise HTTPException(403, "You cannot update another company inventory")
        if previous and previous.get("s") == business_index:
            if item.get("s") != business_index:
                raise HTTPException(403, "Inventory cannot be transferred through workspace sync")
            if item.get("time") != previous.get("time") or item.get("verifiedAt") != previous.get("verifiedAt") or item.get("verifiedBy") != previous.get("verifiedBy"):
                raise HTTPException(403, "Use the stock confirmation action to update verification time")
        if not previous and item.get("s") != business_index:
            raise HTTPException(403, "New inventory must belong to your company")
        if not previous and (item.get("time") or item.get("verifiedAt") or item.get("verifiedBy")):
            raise HTTPException(403, "New inventory must be confirmed separately")
    for index, business in enumerate(candidate["biz"]):
        if index != business_index and index < len(before["biz"]) and business != before["biz"][index]:
            raise HTTPException(403, "You cannot update another company profile")
        if index == business_index and business != before["biz"][index]:
            raise HTTPException(403, "Company profile changes require an approved workflow")


@app.get("/workspace")
def read(account: dict = Depends(current_account)):
    with db.transaction() as con:
        revision, state = read_workspace(con)
    return {"revision": revision, "state": state, "account": account}

@app.put("/workspace")
def write(snapshot: Snapshot, account: dict = Depends(current_account)):
    s = snapshot.state
    if not all(isinstance(s.get(k),list) for k in ('inv','biz','orders','requests','logs')):
        raise HTTPException(422,"Invalid workspace")
    reserved = {}
    for order in s["orders"]:
        if order["stage"]<6:
            reserved[order["item"]] = reserved.get(order["item"],0)+order["q"]
    for i,a in enumerate(s['inv']):
        if a['id']!=i or not 0<=a['r']<=a['n'] or reserved.get(i,0)!=a['r']:
            raise HTTPException(422,"Inconsistent stock")
    with db.transaction() as con:
        revision, before = read_workspace(con)
        if revision != snapshot.revision:
            raise HTTPException(409,"Reload before editing this version")
        validate_workspace_edit(before, s, account)
        write_workspace(con, revision, s)
    return {"revision":snapshot.revision+1}

@app.get("/graph/{model}")
def graph(model:str, account: dict = Depends(current_account)):
    with db.transaction() as con:
        _, s = read_workspace(con)
    g=nx.DiGraph()
    for a in s['inv']:
        if a['model']!=model or not a['share'] or a['n']-a['r']<=a['min']:
            continue
        b=s['biz'][a['s']]
        g.add_edge(b['name'],model,relation='STOCKS')
        g.add_edge(a['brand'],model,relation='PRODUCES')
        g.add_edge(b['name'],b['area'],relation='LOCATED_IN')
        g.add_edge('Conveyor' if a['k']==0 else 'Assembly line',model,relation='USES')
    return [{"source":a,"target":b,**v} for a,b,v in g.edges(data=True)]
