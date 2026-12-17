"""Local SpareLink demo backend. Bind to loopback only.

The OCR route deliberately keeps recognition on the workstation: OpenCV cleans a
scanned register and Tesseract reads it. Nothing is uploaded to a third party.
"""
from pathlib import Path
import json, os, re, sqlite3
from collections import defaultdict
from contextlib import closing

import cv2
import numpy as np
import pytesseract
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import networkx as nx

app = FastAPI(title="SpareLink local simulation",version="1.1")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173","http://127.0.0.1:5173"],allow_methods=["GET","PUT","POST"],allow_headers=["Content-Type"])
root = Path(__file__).resolve().parent
db = root/"demo.sqlite"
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
    with closing(sqlite3.connect(db)) as con:
        con.execute("create table if not exists workspace (id integer primary key, revision integer, body text)")
        con.execute("insert or ignore into workspace values (1,0,?)",((root/"seed.json").read_text(),))
        con.commit()
init()

class Snapshot(BaseModel):
    revision: int = Field(ge=0)
    state: dict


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
    rows, warnings = rows_from_ocr(data)
    return {
        "rows": rows,
        "warnings": warnings,
        "language": "+".join(languages),
        "message": "Review every row before import; low-confidence readings are not stock confirmation.",
    }

@app.get("/workspace")
def read():
    with closing(sqlite3.connect(db)) as con:
        rev, payload = con.execute("select revision,body from workspace where id=1").fetchone()
    return {"revision":rev,"state":json.loads(payload)}

@app.put("/workspace")
def write(snapshot: Snapshot):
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
    with closing(sqlite3.connect(db)) as con:
        changed=con.execute("update workspace set revision=revision+1,body=? where id=1 and revision=?",(json.dumps(s),snapshot.revision))
        if not changed.rowcount:
            raise HTTPException(409,"Reload before editing this version")
        con.commit()
    return {"revision":snapshot.revision+1}

@app.get("/graph/{model}")
def graph(model:str):
    s=read()['state']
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
