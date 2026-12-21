"""Point-in-time features. Call observe only after scoring the event."""

import csv
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated

import numpy as np
from pydantic import BaseModel, Field, StringConstraints, field_validator

ROOT = Path(__file__).resolve().parents[1]
IST = timezone(timedelta(hours=5, minutes=30))
DAY = 86400
Key = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]


class Payment(BaseModel):
    transaction_id: Key
    customer_id: Key
    account_id: Key
    recipient_id: Key
    device_id: Key
    timestamp_ist: datetime
    amount_inr: float = Field(gt=0, le=1e12, allow_inf_nan=False)
    currency: str = Field(default="INR", pattern="^INR$")
    payment_type: Text
    channel: Text
    device_type: Text
    spending_category: Text
    recipient_type: Text
    home_city: Text
    transaction_city: Text
    transaction_pincode: Key
    account_age_days: int = Field(ge=0, le=60000)

    @field_validator("timestamp_ist")
    @classmethod
    def normalized(cls, value):
        if value.tzinfo is None:
            raise ValueError("Include a UTC offset")
        return value.astimezone(IST)


def dataset():
    seen = set()
    with (ROOT / "Fraud_detection.csv").open(encoding="utf-8-sig", newline="") as file:
        for raw in csv.DictReader(file):
            p = Payment.model_validate(raw)
            if p.transaction_id in seen or raw["is_fraud"] not in ("0", "1"):
                raise ValueError("Invalid label or duplicate transaction ID")
            seen.add(p.transaction_id)
            yield p, int(raw["is_fraud"])


class History:
    def __init__(self):
        self.last = None
        self.recent = defaultdict(deque)
        self.devices = defaultdict(Counter)
        self.recipients = defaultdict(Counter)
        self.pins = set()
        self.last_recipient = {}

    def features(self, p):
        if self.last and p.timestamp_ist < self.last:
            raise ValueError("Out-of-order payment. Send events in time order within each stream.")
        c, d, r = p.customer_id, p.device_id, p.recipient_id
        ts = p.timestamp_ist.timestamp()
        history = self.recent.get(c, ())
        prior = [(ts - when, amount) for when, amount in reversed(history) if ts - when <= 30 * DAY]
        gap = (ts - history[-1][0]) if history else -1
        mean = sum(a for _, a in prior) / len(prior) if prior else 0
        devices = self.devices.get(d, {})
        receivers = self.recipients.get(r, {})
        known = devices.get(c, 0)
        others = len(devices) - int(c in devices)
        away = int(p.home_city.casefold() != p.transaction_city.casefold())
        phone = p.device_type in ("Android", "iOS")
        return {
            "Amount (INR)": p.amount_inr,
            "Account age (days)": p.account_age_days,
            "Hour (IST)": p.timestamp_ist.hour,
            "Day of week": p.timestamp_ist.weekday(),
            "Outside home city": away,
            "New PIN code": int((c, p.transaction_pincode) not in self.pins),
            "Seconds since payment": gap,
            "Repeat within 10 min": int(0 <= gap <= 600),
            "Payments in 1 hour": sum(t <= 3600 for t, _ in prior),
            "Payments in 24 hours": sum(t <= DAY for t, _ in prior),
            "Spend in 24 hours": sum(a for t, a in prior if t <= DAY),
            "Payments in 30 days": len(prior),
            "Mean spend in 30 days": mean,
            "Amount vs usual": p.amount_inr / mean if mean else 1,
            "New device": int(not known),
            "Prior device uses": known,
            "Other device users": others,
            "Shared phone": int(phone and others > 0),
            "New device away from home": int(away and not known),
            "New recipient": int(c not in receivers),
            "Prior payments to recipient": receivers.get(c, 0),
            "Other senders": len(receivers) - int(c in receivers),
            "Recipient payment gap": ts - self.last_recipient[r] if r in self.last_recipient else -1,
            "Channel": p.channel,
            "Device": p.device_type,
            "Category": p.spending_category,
            "Recipient": p.recipient_type,
            "Payment": p.payment_type,
        }

    def observe(self, p):
        self.last = p.timestamp_ist
        ts = p.timestamp_ist.timestamp()
        c = p.customer_id
        recent = self.recent[c]
        while recent and recent[0][0] < ts - 30 * DAY:
            recent.popleft()
        recent.append((ts, p.amount_inr))
        self.pins.add((c, p.transaction_pincode))
        self.devices[p.device_id][c] += 1
        self.recipients[p.recipient_id][c] += 1
        self.last_recipient[p.recipient_id] = ts


def encode(features, vocabulary=None):
    columns = {}
    for name, value in features.items():
        if isinstance(value, str):
            columns[name + " = " + value] = 1
        else:
            columns[name] = value
    if vocabulary is None:
        return columns
    return np.asarray([columns.get(k, 0) for k in vocabulary], dtype=np.float32)
