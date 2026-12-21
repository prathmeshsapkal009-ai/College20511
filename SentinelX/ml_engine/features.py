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
        self.last_recipient = {}
        self.recent_receipts = defaultdict(deque)
        self.last_payment = {}
        self.phone_uses = Counter()
        self.mobile_devices = defaultdict(set)
        self.pin_uses = Counter()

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
        previous = self.last_payment.get(c)
        receipts = [
            (ts - when, sender, shared, changed)
            for when, sender, shared, changed in self.recent_receipts.get(r, ())
            if ts - when <= 7 * DAY
        ]
        recent_senders = {sender for _, sender, _, _ in receipts if sender != c}
        prior_mobile = self.phone_uses[c]
        phones = self.mobile_devices.get(c, ())
        new_phone = phone and d not in phones
        rapid = 0 <= gap <= 600
        previous_amount = previous.amount_inr if previous else 0
        amount_ratio = p.amount_inr / previous_amount if previous_amount else 1
        city_changed = bool(previous and previous.transaction_city != p.transaction_city)
        return {
            "Amount (INR)": p.amount_inr,
            "Account age (days)": p.account_age_days,
            "Hour (IST)": p.timestamp_ist.hour,
            "Day of week": p.timestamp_ist.weekday(),
            "Outside home city": away,
            "New PIN code": int(not self.pin_uses[c, p.transaction_pincode]),
            "Seconds since payment": gap,
            "Repeat within 10 min": int(rapid),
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
            "Previous amount (INR)": previous_amount,
            "Amount vs previous": amount_ratio,
            "Amount jump within 10 min": amount_ratio if rapid else 0,
            "Payments in 10 min": sum(t <= 600 for t, _ in prior),
            "Same recipient within 10 min": int(rapid and previous.recipient_id == r),
            "New city within 24 hours": int(city_changed and gap <= DAY),
            "Prior uses of PIN code": self.pin_uses[c, p.transaction_pincode],
            "Night payment": int(p.timestamp_ist.hour < 6),
            "Previous mobile payments": prior_mobile,
            "Other phones used": len(phones) - int(d in phones),
            "Change of phone": int(new_phone and prior_mobile > 0),
            "New phone after prior payments": prior_mobile if new_phone else 0,
            "Device change within 10 min": int(rapid and previous.device_id != d),
            "Recipient change within 10 min": int(rapid and previous.recipient_id != r),
            "Personal recipient senders": len(receivers) if p.recipient_type == "Individual" else 0,
            "Other senders in 7 days": len(recent_senders),
            "Recipient payments in 24 hours": sum(t <= DAY for t, _, _, _ in receipts),
            "Recipient shared-phone activity": sum(shared for _, _, shared, _ in receipts),
            "Recipient phone changes in 7 days": len(
                {sender for _, sender, _, changed in receipts if changed and sender != c}
            ),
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
        self.pin_uses[c, p.transaction_pincode] += 1
        self.last_payment[c] = p
        phone = p.device_type in ("Android", "iOS")
        changed = phone and self.phone_uses[c] > 0 and p.device_id not in self.mobile_devices[c]
        if phone:
            self.phone_uses[c] += 1
            self.mobile_devices[c].add(p.device_id)
        receipts = self.recent_receipts[p.recipient_id]
        while receipts and receipts[0][0] < ts - 7 * DAY:
            receipts.popleft()
        users = self.devices[p.device_id]
        shared = phone and len(users) > int(c in users)
        receipts.append((ts, c, int(shared), changed))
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
