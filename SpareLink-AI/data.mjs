export const names = [
    "Ball Bearing",
    "Proximity Sensor",
    "Conveyor Belt",
    "Hydraulic Valve",
    "AC Motor",
    "Spur Gear",
    "Water Pump",
    "Power Relay",
    "Pneumatic Cylinder",
    "Oil Seal",
    "Limit Switch",
  ],
  brands = [
    "SKF",
    "Omron",
    "Fenner",
    "Bosch",
    "ABB",
    "KHK",
    "Kirloskar",
    "Schneider",
    "Festo",
    "NOK",
    "Siemens",
  ],
  codes = [
    "6205-2RS",
    "E2E-X5ME1",
    "EP-400",
    "4WE6",
    "M2BAX",
    "SS2-30",
    "KDS-2",
    "RXM2",
    "DSBC-32",
    "TC-40",
    "3SE5",
  ],
  specs = [
    "25 × 52 × 15 mm",
    "M18 • 12–24 V",
    "500 mm wide",
    "24 V DC",
    "3 kW",
    "30 teeth",
    "2 HP",
    "24 V",
    "32 mm bore",
    "40 mm ID",
    "IP65",
  ];
export const parts = Array.from({ length: 150 }, (_, i) => {
  let k = i % 11;
  return {
    k,
    name: names[k],
    brand: brands[k],
    model: codes[k] + (i < 11 ? "" : "-D" + Math.floor(i / 11)),
    spec: i < 11 ? specs[k] : "Unconfirmed",
  };
});
export const roles = ["Factory", "Supplier", "Repair shop", "Admin"],
  areas = ["Hingna MIDC", "MIDC", "MIHAN", "Butibori"],
  now = () => Date.now(),
  hour = 3600000;
export function seed() {
  let start = now(),
    biz =
      "Vidarbha Industries|Orange City Bearings|Precision Traders|Nagpur Industrial Supply|Shakti Automation|Mahalaxmi Tools|Central India Spares|Unity Motors|Pragati Distributors|Hingna Repairs|Rapid Motor Works|Sai Hydraulics|Expert Maintenance|Reliable Repairs|Deccan Castings|Metro Steel|Pioneer Textiles|Sudarshan Plastics|Kaveri Works|Union Packaging|Narmada Metals|Star Fabricators|Delta Engineering"
        .split("|")
        .map((name, i) => ({
          name,
          area: areas[i < 4 ? 0 : i % 4],
          role: i === 0 || i >= 14 ? 0 : i <= 8 ? 1 : 2,
          status: "Verified",
          lat: 21.11 + [0, 0.03, -0.08, -0.18][i < 4 ? 0 : i % 4] + i * 0.003,
          lng: 79.01 + i * 0.004,
          done: i === 22 ? 0 : 138 - i * 4,
          cancel: 3 + (i % 6),
          accuracy: 99 - (i % 8),
          ontime: 98 - (i % 11),
          rating: 4.9 - (i % 6) / 10,
          response: 2 + (i % 10),
        }));
  let inv = Array.from({ length: 500 }, (_, i) => {
    let p = i < 50 ? i : (i - 50) % 150,
      s = i < 50 ? 0 : 1 + ((p + Math.floor((i - 50) / 150)) % 22);
    if (p < 5 && i >= 50) s = 1 + Math.floor((i - 50) / 150);
    return {
      ...parts[p],
      id: i,
      s,
      n: i < 5 ? [3, 2, 4, 0, 7][i] : 12 + (i % 36),
      r: 0,
      min: i < 50 ? 10 : i >= 400 && i < 445 ? 50 : 5,
      price:
        [460, 1250, 3200, 5800, 14200, 780, 4600, 450, 7800, 160, 760][p % 11] +
        (i % 17) * 10,
      share: i >= 50,
      time: start - ((i % 40) * hour) / (i > 10 && i % 5 === 0 ? 1 : 6),
      eta: [45, 22, 38, 30][s % 4],
      fee: 50 + s * 10,
      market:
        i >= 90 && i < 120
          ? {
              condition: ["New", "Unused", "Refurbished", "Used"][i % 4],
              original: 24000,
              age: 6,
              reason: "Line upgrade",
            }
          : null,
    };
  });
  let orders = Array.from({ length: 100 }, (_, i) => ({
    id: 100 - i,
    item: 50 + ((i * 7) % 150),
    q: 1 + (i % 4),
    stage: i < 6 ? (i % 5) + 1 : 6,
    at:
      start -
      (i < 6 ? i + 1 : Math.floor((i - 6) * 0.29) * 24 + (i % 20) + 1) * hour,
    buyer: 0,
  }));
  orders.forEach((o) => {
    let a = inv[o.item];
    if (o.stage < 6) a.r += o.q;
    Object.assign(o, { price: a.price, fee: a.fee, eta: a.eta });
  });
  let requests = Array.from({ length: 50 }, (_, i) => ({
    id: 50 - i,
    model: parts[i].model,
    q: 2,
    buyer: 0,
    at:
      start -
      (i === 0 ? 0 : Math.floor(i / 5) * 64 + [0, 5, 9, 33, 58][i % 5]) * hour,
    closed: i >= 3,
    priority: i ? "High" : "Production stopped",
    cost: 20000,
    limit: 60,
    offers: [50 + i, 200 + i].map((id) => ({
      item: id,
      price: inv[id].price,
      eta: inv[id].eta,
      q: 2,
      confirmed: true,
    })),
  }));
  return {
    biz,
    inv,
    orders,
    requests,
    logs: [],
    messages: [],
    prefs: { wa: true, email: false, radii: "2,5,10,50", interval: 10 },
    downtime: Array.from({ length: 30 }, (_, i) => ({
      at: start - i * 24 * hour,
      h: 1 + (i % 4),
      saved: 12500 * (1 + (i % 4)),
    })),
  };
}
export function distance(a, b) {
  let r = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
          Math.cos(a.lat * r) *
            Math.cos(b.lat * r) *
            Math.sin(((a.lng - b.lng) * r) / 2) ** 2,
      ),
    )
  );
}
export const trust = (b) =>
  b.done
    ? Math.round(
        (30 * b.done) / (b.done + b.cancel) +
          0.25 * b.accuracy +
          0.2 * b.ontime +
          3 * b.rating +
          Math.max(0, 10 - b.response / 2),
      )
    : null;
export const avail = (a) => a.n - a.r,
  free = (a) => (a.share ? Math.max(0, avail(a) - a.min) : 0),
  age = (a) => (now() - a.time) / hour,
  fresh = (a) =>
    !a.time
      ? "Unknown"
      : age(a) < 1
        ? "Confirmed"
        : age(a) < 24
          ? "Recheck"
          : "Verify stock",
  total = (a, q) => Math.round(a.price * q * 1.18 + a.fee);
