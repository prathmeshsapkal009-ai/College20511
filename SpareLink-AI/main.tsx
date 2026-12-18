import React, { useState as use, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Search,
  Boxes,
  Siren,
  ShoppingCart,
  Store,
  MapPinned,
  Bell,
  ChartNoAxesCombined,
  Calculator,
  Network,
  Sparkles,
  Settings,
  PanelLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Factory,
  Mic,
  Camera,
  Moon,
  Sun,
  TriangleAlert,
  Package,
  ClipboardList,
  Truck,
  MapPin,
  Plus,
  X,
  CalendarDays,
  ArrowUpRight,
  ShieldCheck,
  Languages,
  Menu,
  ScanLine,
  Upload,
  Download,
  CircleDot,
  SlidersHorizontal,
  LogOut,
  Trash2,
  Check,
  Box,
  Hexagon,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
} from "recharts";
import {
  names,
  brands,
  parts,
  roles,
  areas,
  now,
  hour,
  seed,
  distance,
  trust,
  avail,
  free,
  age,
  fresh,
  total,
} from "./data.mjs";
import Bearing from "./Bearing";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./style.css";
import AuthGate from "./components/AuthGate";
import ImportReview from "./components/ImportReview";
import SupplierMap from "./components/SupplierMap";
import PhotoPicker from "./components/PhotoPicker";
import LabelScanner from "./components/LabelScanner";
import { canonicalPartQuery, localPartName } from "./lib/partLanguage";
const pages = [
  "Dashboard",
  "Find parts",
  "Inventory",
  "SOS requests",
  "Orders",
  "Marketplace",
  "Supplier map",
  "Stock alerts",
  "Analytics",
  "Cost calculator",
  "Knowledge graph",
  "Procurement assistant",
  "Settings",
  "Multi-part request",
  "Businesses",
  "Notifications",
  "Sign in",
  "Register business",
  "Welcome",
  "Inventory planning",
];
const icons = [
  LayoutDashboard,
  Search,
  Boxes,
  Siren,
  ShoppingCart,
  Store,
  MapPinned,
  Bell,
  ChartNoAxesCombined,
  Calculator,
  Network,
  Sparkles,
  Settings,
  ClipboardList,
  Factory,
  Bell,
];
const hindi =
    "डैशबोर्ड|पार्ट खोजें|इन्वेंटरी|आपातकालीन अनुरोध|ऑर्डर|मार्केटप्लेस|आपूर्तिकर्ता मानचित्र|स्टॉक अलर्ट|विश्लेषण|लागत कैलकुलेटर|ज्ञान ग्राफ़|खरीद सहायक|सेटिंग्स|बहु-पार्ट अनुरोध|व्यवसाय|सूचनाएँ|इन्वेंटरी योजना".split(
      "|",
    ),
  mr =
    "डॅशबोर्ड|भाग शोधा|साठा|तातडीच्या विनंत्या|ऑर्डर|बाजारपेठ|पुरवठादार नकाशा|साठा सूचना|विश्लेषण|खर्च गणक|ज्ञान आलेख|खरेदी सहाय्यक|सेटिंग्ज|बहु-भाग विनंती|व्यवसाय|सूचना|साठा नियोजन".split(
      "|",
    );
const stages = [
    "Reserved",
    "Order accepted",
    "Preparing",
    "Dispatched",
    "Delivered",
    "Awaiting feedback",
    "Completed",
    "Cancelled",
  ],
  money = (n) => "₹" + Math.round(n).toLocaleString("en-IN"),
  stamp = (t) =>
    new Date(t).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }),
  dt = () =>
    new Date(now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16),
  sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
const Pic = ({ a }) =>
  a.photo ? (
    <img className="pic" src={a.photo} />
  ) : a.k >= 0 && a.k < 9 ? (
    <div
      className="pic"
      style={{
        backgroundPosition:
          (a.k % 3) * 50 + "% " + Math.floor(a.k / 3) * 50 + "%",
      }}
    />
  ) : (
    <Box />
  );
const part = (a, lang = "English") => (
  <div className="row">
    <Pic a={a} />
    <div>
      <b>{localPartName(a.name, lang)}</b>
      <small>
        {a.brand} · {a.model}
      </small>
    </div>
  </div>
);
const tag = (s, c = "green") => <span className={"tag " + c}>{s}</span>;
const table = (cols, rows) => (
  <div className="scroll">
    <table>
      <thead>
        <tr>
          {cols.split("|").map((c) => (
            <th key={c}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    {!rows.length && <p>No matching records.</p>}
  </div>
);
const select = (v, set, opts) => (
  <select aria-label={opts[0]} value={v} onChange={(e) => set(e.target.value)}>
    {opts.map((x) => (
      <option key={x}>{x}</option>
    ))}
  </select>
);
const field = (label, key, value = "", type = "text", min = 0) => (
  <label>
    {label}
    {Array.isArray(type) ? (
      <select name={key} defaultValue={value}>
        {type.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    ) : (
      <input
        name={key}
        defaultValue={value}
        required={!label.includes("optional")}
        type={type}
        min={type === "number" ? min : undefined}
        step={type === "number" && key.includes("itude") ? "any" : undefined}
      />
    )}
  </label>
);
const form = (fn, children, btn) => (
  <form
    className="grid"
    onSubmit={(e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.currentTarget));
      e.currentTarget
        .querySelectorAll("input[type=number]")
        .forEach((x: any) => (v[x.name] = +x.value));
      fn(v);
    }}
  >
    {children}
    <button className="primary full">{btn}</button>
  </form>
);
import {
  activeSession,
  changePassword,
  confirmStock,
  downloadSupplierDocument,
  loadWorkspace,
  persist,
  reviewSupplier,
  signOut,
  submitSupplierOnboarding,
  type Account,
} from "./sync";
function StartupFallback({ failed = false }) {
  return (
    <main className="startup-fallback">
      <section>
        <div className="startup-brand">Spare<span>Link</span></div>
        <h1>{failed ? "Workspace is unavailable" : "Loading your spare-part network"}</h1>
        <p>
          {failed
            ? "Reload the workspace to continue locating nearby spare parts."
            : "Preparing supplier locations, inventory, and procurement activity."}
        </p>
        <img
          src="/supplier-map-preview.svg"
          alt="Supplier locator with a central factory and nearby spare suppliers"
        />
        {failed && <button className="primary" onClick={() => window.location.reload()}>Reload workspace</button>}
      </section>
    </main>
  );
}
class AppBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    console.error("SpareLink workspace error", error);
  }
  render() {
    return this.state.failed ? <StartupFallback failed /> : this.props.children;
  }
}
function App({ initial, account, onSignOut }: { initial: any; account: Account; onSignOut: () => void }) {
  const [d, set] = use(
      () => {
        try {
          return initial || JSON.parse(localStorage.spareV3 || "null") || seed();
        } catch {
          return initial || seed();
        }
      },
    ),
    [page, P] = use(0),
    [routeTrail, RT] = use([]),
    [routeFuture, RF] = use([]),
    [modal, M] = use(null),
    [q, Q] = use(""),
    [lang, L] = use("English"),
    [dark, D] = use(false),
    [mini, C] = use(false),
    [mobile, B] = use(false),
    [toast, T] = use(""),
    [period, Y] = use("Last 7 days"),
    [filter, F] = use({}),
    [qty, U] = use(1),
    [sort, S] = use("Best match"),
    [photo, H] = use(""),
    [lines, J] = use([
      { model: "6205-2RS", q: 4 },
      { model: "E2E-X5ME1", q: 2 },
    ]),
    [chat, A] = use([]),
    [tick, W] = use(0),
    [calc, K] = use({
      production: 20000,
      workers: 8,
      labor: 150,
      extra: 0,
      included: false,
      start: dt(),
      base: 4,
      expected: 0.5,
    }),
    [node, N] = use("6205-2RS");
  const tr = (en, hi, ma) =>
      lang === "English" ? en : lang === "हिन्दी" ? hi : ma,
    labels = tr(pages, hindi, mr);
  let timer = React.useRef(null);
  const photoRef = React.useRef("");
  function note(msg) {
    T(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => T(""), 4000);
  }
  const { biz, inv, orders, requests, logs, prefs } = d,
    role = Math.max(0, roles.indexOf(account.role)),
    me = account.businessIndex,
    admin = account.role === "Admin",
    user = biz[me],
    seller = !admin && user.role !== 0;
  function save(msg = "") {
    if (msg) {
      logs.unshift({ msg, at: now(), wa: prefs.wa, email: prefs.email });
      note(msg);
    }
    try {
      persist(d, note);
    } catch {
      note("Device storage full. Changes only in memory.");
    }
    set({ ...d });
  }
  async function confirmInventory(records) {
    const selected = records.filter((item) => !item.deleted);
    if (!selected.length) return note("No active stock records to confirm");
    try {
      const result = await confirmStock(selected.map((item) => item.id));
      const snapshot = await loadWorkspace();
      set(snapshot.state);
      note(result.count + (account.demo ? " stock records confirmed in this demo" : " stock records confirmed and shared live"));
    } catch (error) {
      note(error.message || "Unable to confirm stock");
    }
  }
  async function reviewBusiness(businessIndex, status) {
    try {
      await reviewSupplier(businessIndex, status);
      const snapshot = await loadWorkspace();
      set(snapshot.state);
      note("Supplier verification " + status.toLowerCase());
    } catch (error) {
      note(error.message || "Unable to review supplier");
    }
  }
  const route = () => ({ page, q, filter, qty, sort });
  function applyRoute(next) {
    P(next.page);
    Q(next.q || "");
    F(next.filter || {});
    U(next.qty || 1);
    S(next.sort || "Best match");
    M(null);
    B(false);
    H("");
    window.scrollTo(0, 0);
  }
  function go(p, query = "", options = {}) {
    const next = {
      page: p,
      q: query,
      filter: options.keepFilters ? filter : {},
      qty: options.keepFilters ? qty : 1,
      sort: options.keepFilters ? sort : "Best match",
    };
    if (
      next.page === page &&
      next.q === q &&
      JSON.stringify(next.filter) === JSON.stringify(filter) &&
      next.qty === qty &&
      next.sort === sort
    ) {
      M(null);
      B(false);
      return;
    }
    RT((trail) => [...trail.slice(-24), route()]);
    RF([]);
    applyRoute(next);
  }
  function goBack() {
    const previous = routeTrail.at(-1);
    if (!previous) {
      if (page !== 0) go(0);
      return;
    }
    RT((trail) => trail.slice(0, -1));
    RF((future) => [route(), ...future].slice(0, 25));
    applyRoute(previous);
  }
  function goForward() {
    const next = routeFuture[0];
    if (!next) return;
    RF((future) => future.slice(1));
    RT((trail) => [...trail.slice(-24), route()]);
    applyRoute(next);
  }
  function open(title, body) {
    M({ title, body });
  }
  const action = (txt, fn, cls = "") => (
    <button className={cls} onClick={fn}>
      {txt}
    </button>
  );
  const link = (txt, p) =>
    action(
      <>
        {txt}
        <ArrowRight />
      </>,
      () => go(p),
      "link",
    );
  const my = inv.filter((a) => !a.deleted && (admin || a.s === me)),
    low = my.filter((a) => avail(a) <= a.min),
    outdated = my.filter((a) => age(a) > 24),
    hist = orders.filter(
      (o) => admin || o.buyer === me || inv[o.item].s === me,
    ),
    active = hist.filter((o) => o.stage < 6),
    req = requests.filter(
      (r) =>
        admin ||
        r.buyer === me ||
        seller ||
        my.some((a) => a.share && a.model === r.model),
    ),
    sos = req.filter((r) => !r.closed),
    dist = (a) => distance(user, biz[a.s]),
    km = (a) => dist(a).toFixed(1) + " km",
    days = parseInt(period.slice(5)),
    listed = inv.filter((a) => a.market && a.share),
    loc = (a) => biz[a.s].name;
  function advance(o, i) {
    if (o.stage === 0 && o.expire < now()) i = 7;
    let a = inv[o.item];
    if (o.stage >= 6) return;
    if (i >= 6) {
      a.r -= o.q;
      if (i === 6) {
        a.n -= o.q;
        a.time = now();
        let b = biz[a.s];
        b.rating = (b.rating * b.done + o.rating) / (b.done + 1);
        b.done++;
        if (o.cost) {
          let h = Math.max(0, 4 - o.eta / 60);
          d.downtime.unshift({ at: now(), h, saved: h * o.cost });
        }
      }
    }
    o.stage = i;
    o.changed = now();
    save("Order #" + o.id + " · " + stages[i]);
    if (i < 6) detail(o);
    else M(null);
  }
  useEffect(() => {
    let t = setInterval(() => {
      W((x) => x + 1);
    }, 3000);
    function sync(e) {
      if (e.key !== "spareV3" || !e.newValue) return;
      try {
        set(JSON.parse(e.newValue));
      } catch {
        // Ignore malformed data from another browser tab.
      }
    }
    window.addEventListener("storage", sync);
    return () => {
      clearInterval(t);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    orders
      .filter((o) => o.stage === 0 && o.expire < now())
      .forEach((o) => advance(o, 7));
    for (let r of requests.filter(
      (x) => !x.closed && x.auto && x.offers.length === 0,
    )) {
      let secs = (now() - r.at) / 1000,
        radii = prefs.radii.split(",").map(Number),
        radius =
          radii[Math.min(radii.length - 1, Math.floor(secs / prefs.interval))];
      if (secs < 2 || secs > r.limit * 60) continue;
      let matches = inv.filter(
        (a) =>
          a.s !== r.buyer &&
          a.model.toLowerCase() === r.model.toLowerCase() &&
          (!r.spec || r.spec === a.spec || r.spec === "Unconfirmed") &&
          free(a) >= r.q &&
          distance(biz[r.buyer], biz[a.s]) <= radius &&
          a.eta <= r.limit &&
          biz[a.s].status === "Verified",
      );
      if (matches.length) {
        r.offers = matches.map((a) => {
          return {
            item: a.id,
            q: r.q,
            eta: a.eta,
            price: a.price,
            confirmed: false,
            at: now(),
          };
        });
        save(
          matches.length +
            " supplier matches awaiting stock confirmation · " +
            r.model,
        );
      } else if (radius !== r.radius) {
        r.radius = radius;
        save("SOS broadcast · " + radius + " km · " + r.model);
      }
    }
  }, [tick]);
  function freshness(a) {
    return a.time
      ? Math.round(
          70 * Math.max(0, 1 - age(a) / 24) +
            (age(a) < 1 ? 15 : 0) +
            biz[a.s].accuracy * 0.15,
        )
      : 0;
  }
  function score(a) {
    return Math.round(
      35 +
        25 * Math.max(0, 1 - a.eta / 90) +
        (15 * freshness(a)) / 100 +
        10 * Math.max(0, 1 - dist(a) / 30) +
        (trust(biz[a.s]) ?? 50) / 10 +
        5 / (1 + a.price / 1000),
    );
  }
  const sorters = {
    "Best match": (a, b) => score(b) - score(a),
    "Fastest delivery": (a, b) => a.eta - b.eta,
    "Lowest price": (a, b) => total(a, qty) - total(b, qty),
    "Nearest supplier": (a, b) => dist(a) - dist(b),
    "Highest trust": (a, b) => trust(biz[b.s]) - trust(biz[a.s]),
  };
  function matches(a, q) {
    const query = canonicalPartQuery(q).trim();
    if (parts.some((x) => x.model.toLowerCase() === query))
      return a.model.toLowerCase() === query;
    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((w) =>
        [a.name, a.brand, a.spec, a.model, loc(a), biz[a.s].area]
          .join(" ")
          .toLowerCase()
          .includes(w.replace(/^(bearings|sensors|motors|pumps)$/, "$1")),
      );
  }
  const results = inv
    .filter(
      (a) =>
        a.s !== me &&
        a.share &&
        biz[a.s].status === "Verified" &&
        matches(a, q) &&
        (!filter.Category || a.name === filter.Category) &&
        (!filter.Brand || a.brand === filter.Brand) &&
        (!filter.price || a.price <= filter.price) &&
        (!filter.km || dist(a) <= filter.km) &&
        (!filter.min || a.eta <= filter.min) &&
        (!filter.stock || free(a) >= qty) &&
        (!filter.Condition || a.market?.condition === filter.Condition),
    )
    .sort(sorters[sort]);
  function reserve(list, r = null) {
    if (admin || user.status !== "Verified")
      return note("Use a verified buyer account");
    if (
      list.some(
        ({ a, q }) =>
          a.s === me ||
          free(inv[a.id]) < q ||
          biz[a.s].status !== "Verified" ||
          q < 1 ||
          !Number.isInteger(q),
      )
    )
      return note("Check stock, supplier and quantity");
    let group = now();
    for (let { a, q } of list) {
      inv[a.id].r += q;
      orders.unshift({
        id: orders.length + 1,
        item: a.id,
        q,
        price: a.price,
        fee: a.fee,
        eta: a.eta,
        buyer: me,
        at: group,
        group,
        stage: 0,
        expire: now() + 900000,
        cost: r?.cost,
      });
    }
    if (r) r.closed = true;
    save("Stock reserved for 15 minutes");
    go(4);
  }
  function profile(i) {
    let b = biz[i];
    open(
      b.name,
      <>
        <p>
          {b.area} · {roles[b.role]} · {b.status}
        </p>
        <h2>
          {trust(b) ?? "Insufficient history"} {b.done ? " / 100 trust" : ""}
        </h2>
        <p>
          {b.done} completed · {b.ontime}% on time · {b.response} min response ·{" "}
          {b.rating.toFixed(1)} / 5 stars ·{" "}
          {((100 * b.cancel) / (b.done + b.cancel)).toFixed(1)}% cancelled
        </p>
        {orders
          .filter((o) => o.review && inv[o.item].s === i)
          .map((o) => (
            <p key={o.id}>{o.review}</p>
          ))}
        {action("View stock", () => go(1, b.name), "primary")}
      </>,
    );
  }
  function compare(rows, n = qty, r = null) {
    let all = rows.filter((a) => free(a) >= n).sort(sorters["Best match"]);
    return (
      <>
        <p>
          {n} unit(s) · 18% tax estimate · ranking assumes exact model.
          Check specifications before reserving.
        </p>
        {table(
          "Supplier & stock|Unit × qty|Delivery|Tax|Total|ETA|Action",
          all.map((a, i) => [
            <>
              {action(loc(a), () => profile(a.s), "link")}
              <small>
                {a.brand} {a.model} · {km(a)} · {trust(biz[a.s]) ?? "New"} trust
              </small>
              <small>
                {free(a)} available · {fresh(a)}
              </small>
              {!i && tag("Best match")}
              {dist(a) === Math.min(...all.map(dist)) && tag("Nearest", "blue")}
            </>,
            money(a.price) + " × " + n,
            money(a.fee),
            money(0.18 * a.price * n),
            <>
              {money(total(a, n))}
              {total(a, n) === Math.min(...all.map((x) => total(x, n))) &&
                tag("Lowest", "green")}
            </>,
            <>
              {a.eta} min{" "}
              {a.eta === Math.min(...all.map((x) => x.eta)) &&
                tag("Fastest", "blue")}
              {r && <small>{money((a.eta * r.cost) / 60)} est. loss</small>}
            </>,
            action("Reserve", () => reserve([{ a, q: n }], r), "primary"),
          ]),
        )}
      </>
    );
  }
  function sosForm(a = null) {
    H("");
    photoRef.current = "";
    open("Emergency SOS request", () =>
      form(
        (v) => {
          let r = {
            ...v,
            photo: photoRef.current,
            id: requests.length + 1,
            at: now(),
            offers: [],
            buyer: me,
            auto: v.mode === "Automatic supplier replies",
            radius: +prefs.radii.split(",")[0],
          };
          requests.unshift(r);
          save("SOS #" + r.id + " raised · " + v.model);
          go(3);
        },
        <>
          {field("Part number", "model", a?.model || q || "6205-2RS")}
          {field("Quantity", "q", qty, "number", 1)}
          {field(
            "Technical specifications",
            "spec",
            a?.spec ||
              parts.find((x) => x.model === (q || "6205-2RS"))?.spec ||
              "Unconfirmed",
          )}
          {field("Machine", "machine", "Conveyor line 1")}
          {field("Breakdown", "description", "Damaged bearing")}
          {field("Started", "start", dt(), "datetime-local")}
          {field("Required within (min)", "limit", 60, "number", 1)}
          {field("Loss per hour (₹)", "cost", 20000, "number")}
          {field("Urgency", "priority", "Production stopped", [
            "Normal",
            "High",
            "Critical",
            "Production stopped",
          ])}
          {field("Supplier response", "mode", "Automatic supplier replies", [
            "Automatic supplier replies",
            "Manual quotes",
          ])}
          {uploadPhoto()}
          {photo && <img width="80" src={photo} />}
        </>,
        "Broadcast SOS",
      ),
    );
  }
  function uploadPhoto() {
    return <PhotoPicker onSelect={(_, thumbnail) => { photoRef.current = thumbnail; H(thumbnail); }} />;
  }
  function scan(ocr = false) {
    open(ocr ? "Scan inventory register" : "Read part label", <LabelScanner
      register={ocr}
      lang={lang}
      onSearch={(model) => go(1, model)}
      onAdd={(row, thumbnail) => edit(null, row, thumbnail)}
      onReview={(rows) => preview(rows)}
    />);
  }
  function voice() {
    let V = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!V) return note("Speech recognition unavailable. Type a part number.");
    let v = new V();
    v.lang = tr("en-IN", "hi-IN", "mr-IN");
    v.onresult = (e) => go(1, e.results[0][0].transcript);
    v.onerror = () =>
      note("Voice input unavailable. Check microphone permissions.");
    v.start();
    note("Listening…");
  }
  const search = (
    <div className="search">
      <Search />
      <input
        placeholder={tr(
          "Search by part name, number, or specification…",
          "नाम या पार्ट नंबर खोजें",
          "नाव किंवा भाग क्रमांक शोधा",
        )}
        value={q}
        onKeyDown={(e) => e.key === "Enter" && go(1, q)}
        onChange={(e) => Q(e.target.value)}
      />
      <button title="Search by image" onClick={() => scan()}>
        <Camera />
      </button>
      <button title="Voice search" onClick={voice}>
        <Mic />
      </button>
      {action(tr("Search", "खोजें", "शोधा"), () => go(1, q), "primary")}
    </div>
  );
  function edit(a = null, scanned = null, scannedPhoto = "") {
    H("");
    photoRef.current = scannedPhoto;
    open(a ? "Edit inventory" : "Add part", () =>
      form(
        (v) => {
          if (v.n < (a?.r || 0))
            return note("Physical stock cannot be below reservations");
          if (my.some((x) => x !== a && x.model === v.model))
            return note("Duplicate model");
          let data = {
            ...v,
            k: names.indexOf(v.name),
            share: v.share === "Public surplus",
            time: a?.time || 0,
            photo: photoRef.current || a?.photo,
          };
          if (a) Object.assign(a, data);
          else
            inv.push({
              ...data,
              s: me,
              id: inv.length,
              r: 0,
              fee: 60,
              eta: 35,
            });
          save("Inventory saved");
          M(null);
        },
        <>
          {field("Part name", "name", a?.name || scanned?.name)}
          {field("Part number", "model", a?.model || scanned?.model)}
          {field("Brand", "brand", a?.brand)}
          {field("Specifications", "spec", a?.spec || "Unconfirmed")}
          {field("Physical stock", "n", a?.n ?? 1, "number")}
          {field("Minimum stock", "min", a?.min ?? 0, "number")}
          {field("Unit price (₹)", "price", a?.price ?? 100, "number", 1)}
          {field(
            "Visibility",
            "share",
            a?.share ? "Public surplus" : "Private",
            ["Private", "Public surplus"],
          )}
          {uploadPhoto()}
        </>,
        "Save inventory",
      ),
    );
  }
  function preview(rows, bom = false) {
    open(
      "Review import",
      <ImportReview
        rows={rows}
        bom={bom}
        existingModels={my.map((item) => item.model)}
        onImport={(good) => {
          if (bom) J(good.map((v) => ({ model: v.model, q: +v.n })));
          else
            good.forEach((v) =>
              inv.push({
                id: inv.length,
                s: me,
                name: v.name,
                brand: v.brand || "Unknown",
                model: v.model,
                k: names.indexOf(v.name),
                spec: "Unconfirmed",
                n: +v.n,
                r: 0,
                min: 0,
                share: false,
                price: Math.max(0, +v.price || 0),
                eta: 35,
                fee: 60,
                time: 0,
              }),
            );
          save("Imported " + good.length + " reviewed records");
          M(null);
        }}
      />,
    );
  }
  function upload(bom = false) {
    open(
      "Import " + (bom ? "bill of materials" : "inventory"),
      <>
        <p>CSV or XLSX · First row headers</p>
        <code>
          {bom ? "model,quantity" : "model,name,quantity,brand,price"}
        </code>
        <input
          type="file"
          accept=".xlsx,.csv"
          onChange={async (e) => {
            try {
              let f = e.target.files[0];
              if (f.size > 2000000) throw Error();
              note("Reading spreadsheet…");
              let x = await import("xlsx"),
                w = x.read(await f.arrayBuffer(), { sheetRows: 1001 }),
                data = x.utils.sheet_to_json(w.Sheets[w.SheetNames[0]]);
              preview(
                data.map((v: any) => ({
                  model: String(v.model || "").trim(),
                  name: String(v.name || ""),
                  n: v.quantity,
                  brand: String(v.brand || ""),
                  price: v.price,
                })),
                bom,
              );
              T("");
            } catch {
              note("Unable to read file. Check headers and size (2 MB max).");
            }
          }}
        />
      </>,
    );
  }
  function listPart() {
    let possible = my.filter((a) => avail(a) > a.min && !a.market);
    if (!possible.length) return note("No surplus available");
    open(
      "List surplus",
      form(
        (v) => {
          let a = possible.find((a) => a.model === v.model);
          a.market = v;
          a.price = v.price;
          a.share = true;
          save("Surplus listed");
          M(null);
        },
        <>
          {field(
            "All surplus above minimum",
            "model",
            "",
            possible.map((a) => a.model),
          )}
          {field("Condition", "condition", "Unused", [
            "New",
            "Unused",
            "Refurbished",
            "Used",
          ])}
          {field("Original unit price", "original", 1000, "number", 1)}
          {field("Listed unit price", "price", 750, "number", 1)}
          {field("Age (months)", "age", 6, "number")}
          {field("Reason", "reason", "Excess stock")}
        </>,
        "List surplus",
      ),
    );
  }
  function quote(r) {
    let a = my.find(
      (x) =>
        x.model === r.model &&
        (!r.spec || r.spec === "Unconfirmed" || x.spec === r.spec) &&
        free(x) >= r.q,
    );
    if (!a) return note("No matching public surplus. Update inventory first.");
    open(
      "Confirm physical stock",
      form(
        (v) => {
          if (v.q > free(a) || v.eta > r.limit)
            return note("Check quantity and delivery limit");
          r.offers = r.offers.filter((o) => o.item !== a.id);
          r.offers.push({ ...v, item: a.id, confirmed: true, at: now() });
          save("Stock confirmed and quote submitted");
          M(null);
        },
        <>
          {part(a, lang)}
          <p>{free(a)} shareable</p>
          {field("Quantity", "q", r.q, "number", r.q)}
          {field("Unit price", "price", a.price, "number", 1)}
          {field("Minutes", "eta", a.eta, "number", 1)}
          <label>
            <input type="checkbox" required /> Physical stock checked
          </label>
        </>,
        "Submit quote",
      ),
    );
  }
  function detail(o) {
    let a = inv[o.item];
    open(
      "Purchase order #" + o.id,
      <>
        {part(a, lang)}
        <p>
          {loc(a)} · {biz[a.s].area} · {o.eta} min
        </p>
        <h3>
          {o.q} × {money(o.price)} + 18% tax + {money(o.fee)} freight ={" "}
          {money(total(o, o.q))}
        </h3>
        <p>
          {stamp(o.at)} · Batch {o.group || o.id}
        </p>
        {o.stage === 0 && <p>Reserve until {stamp(o.expire)}</p>}
        <div className="wrap">
          {(o.stage === 7 ? ["Cancelled"] : stages.slice(0, 7)).map((s, i) => (
            <span key={s}>{tag(s, i <= o.stage ? "green" : "gray")}</span>
          ))}
        </div>
        <hr />
        <div className="wrap">
          {action("Print PO", () => window.print())}
          {o.stage < 5 &&
            action(
              "Update · " + stages[o.stage + 1],
              () => advance(o, o.stage + 1),
              "primary",
            )}
          {o.stage < 3 && action("Cancel order", () => advance(o, 7), "red")}
        </div>
        {o.stage === 5 &&
          form(
            (v) => {
              Object.assign(o, v, { rating: +v.rating });
              advance(o, 6);
            },
            <>
              {field("Rating", "rating", "5", ["5", "4", "3", "2", "1"])}
              {field("Review (optional)", "review")}
            </>,
            "Complete order",
          )}
      </>,
    );
  }
  function orderTable(arr) {
    return table(
      "Part|Order ID|Supplier|Quantity|Total|Status|Details",
      arr.map((o) => [
        part(inv[o.item], lang),
        "#" + o.id,
        loc(inv[o.item]),
        o.q,
        money(total(o, o.q)),
        tag(
          stages[o.stage],
          o.stage === 7 ? "red" : o.stage === 6 ? "green" : "blue",
        ),
        action("View", () => detail(o), "link"),
      ]),
    );
  }
  function plan(mode) {
    let list = [],
      missing = [],
      needs = new Map();
    for (let l of lines) needs.set(l.model, (needs.get(l.model) || 0) + l.q);
    let all = inv.filter(
      (a) =>
        a.s !== me &&
        free(a) > 0 &&
        needs.has(a.model) &&
        biz[a.s].status === "Verified",
    );
    for (let [m, n] of needs) {
      let opts = all.filter((a) => a.model === m),
        cost = (a) => total(a, Math.min(free(a), n)) / Math.min(free(a), n),
        coverage = (a) =>
          all.filter((x) => x.s === a.s).length +
          (list.some((x) => x.a.s === a.s) ? 100 : 0);
      opts.sort(
        (a, b) =>
          (mode === 0
            ? cost(a) - cost(b)
            : mode === 1
              ? a.eta - b.eta
              : coverage(b) - coverage(a)) || score(b) - score(a),
      );
      for (let a of opts) {
        if (!n) break;
        let q = Math.min(n, free(a));
        list.push({ a, q });
        n -= q;
      }
      if (n) missing.push(m + " × " + n);
    }
    return (
      <section key={mode}>
        <h3>{["Lowest cost", "Fastest delivery", "Fewest suppliers"][mode]}</h3>
        <h2>{money(sum(list, (x) => total(x.a, x.q)))}</h2>
        <p>
          {Math.max(0, ...list.map((x) => x.a.eta))} min ·{" "}
          {new Set(list.map((x) => x.a.s)).size} suppliers
        </p>
        {list.map(({ a, q }) => (
          <p key={a.id}>
            <b>
              {a.model} × {q}
            </b>
            <small>
              {loc(a)} · {fresh(a)}
            </small>
          </p>
        ))}
        {missing.length ? (
          <p>Missing {missing.join(", ")}</p>
        ) : (
          action("Approve plan", () => reserve(list), "primary")
        )}
      </section>
    );
  }
  function assistantAnswer(question) {
    let s = canonicalPartQuery(question)
        .replaceAll("बेयरिंग", "bearing")
        .replaceAll("बेअरिंग", "bearing")
        .replaceAll("सेंसर", "sensor")
        .replaceAll("मोटर", "motor")
        .replaceAll("पंप", "pump")
        .replaceAll("साठा", "stock")
        .replaceAll("स्टॉक", "stock")
        .replaceAll("तातडीचे", "critical"),
      model = parts.find((a) => s.includes(a.model.toLowerCase()))?.model ||
        inv.find((a) => s.includes(a.model.toLowerCase()))?.model ||
        "",
      category = names.find((name) => s.includes(name.toLowerCase())) ||
        names.find((name) => s.includes(name.split(" ").pop().toLowerCase())) ||
        "",
      urgent = /critical|shortage|low stock|out of stock|कम/.test(s),
      surplus = /dead stock|surplus|unused|मार्केटप्लेस|बाजारपेठ/.test(s),
      alternatives = /alternative|compatible|विकल्प|पर्याय/.test(s),
      fastest = /fast|quick|urgent|जल्द|तातडी/.test(s),
      inHingna = /hingna|हिंगणा/.test(s);

    if (alternatives)
      return {
        summary: "No verified compatibility alternatives are stored for this request.",
        columns: ["Check", "Status"],
        rows: [[model || category || "Requested part", "Engineer verification required"]],
        note: "Compatibility is never inferred from inventory text alone.",
      };

    if (urgent) {
      let rows = low.map((a) => [
        a.model,
        localPartName(a.name, lang),
        avail(a),
        a.min,
        avail(a) ? "Low stock" : "Out of stock",
      ]);
      return {
        summary: rows.length ? "Current shortages in your inventory" : "No critical shortages in your inventory.",
        columns: ["Part number", "Part", "Available", "Minimum", "Status"],
        rows,
        note: "Counts are from the current workspace; use Replenish to find suppliers.",
      };
    }

    if (surplus) {
      let rows = listed.slice(0, 8).map((a) => [
        a.model,
        localPartName(a.name, lang),
        loc(a),
        free(a),
        money(a.price),
        a.market?.condition || "Unspecified",
      ]);
      return {
        summary: rows.length ? rows.length + " surplus listings found" : "No surplus listings found.",
        columns: ["Part number", "Part", "Seller", "Available", "Price", "Condition"],
        rows,
        note: "Marketplace condition and stock still require seller confirmation.",
      };
    }

    let candidates = inv
      .filter(
        (a) =>
          a.s !== me &&
          a.share &&
          free(a) > 0 &&
          biz[a.s].status === "Verified" &&
          (!model || a.model.toLowerCase() === model.toLowerCase()) &&
          (!category || a.name === category) &&
          (!inHingna || biz[a.s].area.includes("Hingna")),
      )
      .sort(sorters[fastest ? "Fastest delivery" : "Best match"])
      .slice(0, 8);
    return {
      summary: candidates.length
        ? candidates.length + " verified supplier option(s), sorted by " + (fastest ? "delivery time" : "best match")
        : model || category
          ? "No verified, shareable stock matches that request."
          : "Enter a part number, part category, shortage, or surplus request.",
      columns: ["Supplier", "Part number", "Part", "Available", "Unit price", "ETA", "Distance", "Trust"],
      rows: candidates.map((a) => [
        loc(a),
        a.model,
        localPartName(a.name, lang),
        free(a),
        money(a.price),
        a.eta + " min",
        km(a),
        trust(biz[a.s]) ?? "New",
      ]),
      note: "Availability, price, ETA, and trust come from the current inventory records; confirm stock before reserving.",
    };
  }
  function ask(text) {
    if (!text.trim()) return note("Ask about a part, stock shortage, or surplus listing");
    A([...chat, { text, answer: assistantAnswer(text) }]);
    Q("");
  }
  const events = hist.filter((o) => o.at > now() - days * hour * 24),
    completed = events.filter((o) => o.stage === 6),
    loss = d.downtime.filter((x) => x.at > now() - days * 24 * hour);
  let series = Array.from({ length: days }, (_, i) => {
    let date = new Date(now() - (days - i - 1) * 24 * hour),
      same = (t) => new Date(t).toDateString() === date.toDateString();
    return {
      day: date.toLocaleDateString("en-US", { day: "numeric", month: "short" }),
      Requests: req.filter((x) => same(x.at)).length,
      Orders: hist.filter((x) => same(x.at)).length,
    };
  });
  const periodPicker = select(period, Y, [
    "Last 7 days",
    "Last 14 days",
    "Last 30 days",
  ]);
  const activity = (
    <section>
      <div className="between">
        <h3>Procurement activity</h3>
        {periodPicker}
      </div>
      <div className="legend">
        <i />
        Requests
        <i />
        Orders
      </div>
      <ResponsiveContainer width="100%" height={210}>
        <AreaChart
          data={series}
          margin={{ top: 12, right: 18, left: -34, bottom: 0 }}
        >
          <defs>
            {["#ff721c", "#3577ef"].map((c, i) => (
              <linearGradient key={i} id={"grad" + i} x2="0" y2="1">
                <stop stopColor={c} stopOpacity=".21" />
                <stop offset="1" stopColor={c} stopOpacity=".01" />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid
            vertical={false}
            strokeDasharray="4 4"
            stroke="var(--line)"
          />
          <XAxis
            dataKey="day"
            axisLine={false}
            tickLine={false}
            tickMargin={10}
            minTickGap={18}
          />
          <YAxis axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={{ background: "var(--paper)" }} />
          {["Requests", "Orders"].map((key, i) => (
            <Area
              isAnimationActive={false}
              type="monotone"
              key={i}
              dataKey={key}
              stroke={["#ff721c", "#3577ef"][i]}
              strokeWidth={2.6}
              fill={"url(#grad" + i + ")"}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </section>
  );
  function alerts(arr) {
    return arr.map((a) => (
      <button className="alert" key={a.id} onClick={() => go(1, a.model)}>
        {part(a, lang)}
        {tag(
          avail(a) ? avail(a) + " left" : "Out of stock",
          avail(a) < 4 ? "red" : "orange",
        )}
        <ChevronRight />
      </button>
    ));
  }
  const kpis = [
    ["Inventory items", my.length, Package, "blue", 2],
    ["Active requests", sos.length, ClipboardList, "orange", 3],
    ["Pending orders", active.length, Truck, "purple", 4],
    ["Stock alerts", low.length, TriangleAlert, "red", 7],
  ];
  const stats = (items) => (
    <div className="stats">
      {items.map(([title, val, Icon, c, p], i) => (
        <button key={title} onClick={() => go(p)}>
          <span className={"square " + c}>
            <Icon />
          </span>
          <div>
            <small>{title}</small>
            <strong>{val}</strong>
          </div>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
  const heading = (t, button = null) => (
    <div className="between">
      <h3>{t}</h3>
      {button}
    </div>
  );
  const dashboard = (
    <>
      <div className="hero">
        <Bearing />
        <h2>{tr("Find a spare part", "स्पेयर पार्ट खोजें", "सुटा भाग शोधा")}</h2>
        {search}
        <div className="popular">
          Quick search{" "}
          {["6205-2RS", "Proximity sensor", "Hydraulic valve"].map((x) => (
            <button key={x} onClick={() => go(1, x)}>
              {x}
            </button>
          ))}
        </div>
      </div>
      {stats(kpis)}
      <div className="split">
        {activity}
        <section>
          {heading("Stock alerts", link("View all", 7))}
          {alerts(low.slice(0, 4))}
          {!low.length && <p>No stock shortages</p>}
        </section>
      </div>
      <section>
        {heading("Recent orders", link("View orders", 4))}
        {orderTable(hist.slice(0, 5))}
      </section>
      <section>
        {heading("Network overview", link("Analytics", 8))}
        <p>
          {
            biz.filter(
              (b) =>
                b.role !== 0 &&
                b.status === "Verified" &&
                distance(b, user) < 10,
            ).length
          }{" "}
          nearby suppliers within 10 km ·{" "}
          {money(sum(my, (a) => Math.max(0, avail(a) - a.min) * a.price))}{" "}
          surplus value · {sum(loss, (x) => x.h).toFixed(1)} h avoided ·{" "}
          {money(sum(loss, (x) => x.saved))} estimated savings
        </p>
        {heading("Recommended suppliers", link("Supplier map", 6))}
        <div className="wrap">
          {biz
            .map((b, s) => ({ b, s }))
            .filter(
              (x) => x.b.role === 1 && x.s !== me && x.b.status === "Verified",
            )
            .sort((a, b) => trust(b.b) - trust(a.b))
            .slice(0, 3)
            .map(({ b, s }) =>
              action(b.name + " · " + trust(b), () => profile(s)),
            )}
        </div>
      </section>
    </>
  );
  function choose(key, opts) {
    return select(
      filter[key] || key,
      (x) => F({ ...filter, [key]: x === key ? "" : x }),
      [key, ...opts],
    );
  }
  function inbox() {
    let rows = d.messages.filter(
      (m) => admin || m.buyer === me || inv[m.item].s === me,
    );
    return rows.length ? (
      <section>
        <h3>Marketplace enquiries</h3>
        {rows.map((m, i) => {
          let a = inv[m.item];
          return (
            <div key={i}>
              <p>
                {m.kind} · {a.model} · {money(m.offer)} · {m.msg} · {m.status}
              </p>
              {m.status === "Pending" &&
                (m.kind === "Report listing" ? admin : a.s === me) && (
                  <div className="wrap">
                    {action(
                      m.kind === "Report listing"
                        ? "Hide listing"
                        : "Accept terms",
                      () => {
                        if (m.kind === "Report listing") a.share = false;
                        m.status = "Accepted";
                        save("Enquiry updated");
                      },
                    )}
                    {action("Decline", () => {
                      m.status = "Declined";
                      save("Enquiry declined");
                    })}
                  </div>
                )}
              {m.status === "Accepted" &&
                m.kind === "Purchase" &&
                m.buyer === me &&
                action("Reserve one at agreed price", () => {
                  if (free(a) > 0) {
                    m.status = "Ordered";
                    reserve([{ a: { ...a, price: m.offer }, q: 1 }]);
                  }
                })}
            </div>
          );
        })}
      </section>
    ) : null;
  }
  function cards(market) {
    let arr = results.filter((a) => !market || a.market);
    return (
      <>
        {market && inbox()}
        {market ? (
          <section>
            {heading(
              listed.length + " surplus listings",
              action("List surplus", listPart, "primary"),
            )}
            <p>
              {money(sum(listed, (a) => a.price * free(a)))} available value ·{" "}
              {money(
                sum(
                  hist.filter((o) => o.stage === 6 && inv[o.item].market),
                  (o) => o.price * o.q,
                ),
              )}{" "}
              recovered
            </p>
          </section>
        ) : (
          search
        )}
        <section>
          <div className="wrap">
            {market && (
              <input
                placeholder="Search surplus"
                value={q}
                onChange={(e) => Q(e.target.value)}
              />
            )}
            {choose("Category", names)}
            {choose("Brand", brands)}
            {market &&
              choose("Condition", ["New", "Unused", "Refurbished", "Used"])}
            {["price", "km", "min"].map((k) => (
              <input
                key={k}
                className="short"
                placeholder={"Max " + k}
                type="number"
                min="0"
                value={filter[k] || ""}
                onChange={(e) => F({ ...filter, [k]: e.target.value })}
              />
            ))}
            <label>
              <input
                type="checkbox"
                checked={!!filter.stock}
                onChange={(e) => F({ ...filter, stock: e.target.checked })}
              />{" "}
              In stock
            </label>
            {action(
              "Clear",
              () => {
                F({});
                Q("");
              },
              "link",
            )}
          </div>
        </section>
        <div className="between">
          <b>{arr.length} results</b>
          <div className="wrap">
            Qty{" "}
            <input
              className="tiny"
              type="number"
              min="1"
              value={qty}
              onChange={(e) => U(Math.max(1, +e.target.value))}
            />
            {select(sort, S, Object.keys(sorters))}
          </div>
        </div>
        <div className="cards">
          {arr.slice(0, filter.max || 18).map((a) => (
            <section key={a.id}>
              {part(a, lang)}
              <p>
                {a.spec} ·{" "}
                {a.model.toLowerCase() === q.toLowerCase()
                  ? "Exact model"
                  : "Catalog match"}
              </p>
              {action(loc(a), () => profile(a.s), "link")}
              <small>
                {km(a)} · {a.eta} min · {trust(biz[a.s]) ?? "New"} trust
              </small>
              <p>
                {tag(fresh(a), age(a) < 1 ? "green" : "orange")} {free(a)} units
              </p>
              <small>
                {stamp(a.time)} · {freshness(a)}% fresh · {score(a)}/100 match
              </small>
              <small>
                Ranked by model, ETA, stock age, distance, trust and price
              </small>
              {market && (
                <p>
                  {a.market.condition} · {a.market.age} months ·{" "}
                  {a.market.reason} · Originally {money(a.market.original)} ·{" "}
                  {biz[a.s].area}
                </p>
              )}
              <h2>{money(a.price)}</h2>
              <div className="wrap">
                {action(
                  "Compare & reserve",
                  () =>
                    open(
                      "Price comparison",
                      compare(
                        inv.filter(
                          (b) =>
                            b.s !== me &&
                            b.model === a.model &&
                            b.spec === a.spec &&
                            biz[b.s].status === "Verified",
                        ),
                      ),
                    ),
                  "primary",
                )}
                {market
                  ? action("Enquire", () =>
                      open(
                        "Send enquiry",
                        form(
                          (v) => {
                            if (
                              ["Exchange", "Temporary loan"].includes(v.kind) &&
                              (!v.approved || a.market.condition === "Used")
                            )
                              return note(
                                "Requires technician approval and eligible condition",
                              );
                            d.messages.unshift({
                              ...v,
                              item: a.id,
                              buyer: me,
                              status: "Pending",
                            });
                            save("Enquiry recorded for " + loc(a));
                            M(null);
                          },
                          <>
                            {field("Request", "kind", "Purchase", [
                              "Purchase",
                              "Exchange",
                              "Temporary loan",
                              "Report listing",
                            ])}
                            {field(
                              "Offer price",
                              "offer",
                              a.price,
                              "number",
                              1,
                            )}
                            {field(
                              "Message or proposed terms",
                              "msg",
                              "Is this available?",
                            )}
                            <label>
                              <input type="checkbox" name="approved" />{" "}
                              Technician approved for exchange or loan
                            </label>
                            {null}
                          </>,
                          "Send offer",
                        ),
                      ),
                    )
                  : action("SOS", () => sosForm(a), "red")}
              </div>
            </section>
          ))}
        </div>
        {!arr.length && (
          <p>No matching parts. Try a model number or clear filters.</p>
        )}
        {arr.length > (filter.max || 18) &&
          action("Show more", () =>
            F({ ...filter, max: (filter.max || 18) + 18 }),
          )}
      </>
    );
  }
  function inventory() {
    return (
      <>
        {seller && (
          <section className="stock-update-panel">
            <div>
              <h3>Live stock update</h3>
              <p>Confirm the physical count before making supplier stock visible to buyers.</p>
            </div>
            <div className="wrap">
              {tag(user.status === "Verified" ? "Verified supplier" : "Verification pending", user.status === "Verified" ? "green" : "orange")}
              {action("Confirm all active stock", () => confirmInventory(my), "primary")}
            </div>
          </section>
        )}
        <section>
          <div className="wrap">
          <input
            placeholder="Filter inventory"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          {!admin && (
            <>
              {action("Import CSV / Excel", () => upload())}
              {action("Scan part label", () => scan(false))}
              {action(
                <>
                  <ScanLine /> Scan register
                </>,
                () => scan(true),
              )}
              {action("+ Add part", () => edit(), "primary")}
            </>
          )}
        </div>
        {table(
          "Part|Physical|Reserved|Available|Min|Public|Stock check|Actions",
          my
            .filter((a) => matches(a, q))
            .map((a) => [
              part(a, lang),
              a.n,
              a.r,
              avail(a),
              a.min,
              free(a),
              <>
                {fresh(a)}
                <small>{a.time ? stamp(a.time) : "Unknown"}</small>
              </>,
              admin ? (
                action("Hide", () => {
                  a.share = false;
                  save("Listing hidden");
                })
              ) : (
                <div className="row">
                  {action("Edit", () => edit(a), "link")}
                  {action(
                    "Verify",
                    () => confirmInventory([a]),
                    "link",
                  )}
                  {!a.r &&
                    action(
                      <Trash2 />,
                      () => {
                        if (confirm("Remove this stock record?")) {
                          a.deleted = true;
                          a.share = false;
                          a.n = 0;
                          save("Removed inventory");
                        }
                      },
                      "link",
                    )}
                </div>
              ),
            ]),
          )}
        </section>
      </>
    );
  }
  function requestPage() {
    return (
      <>
        {req.map((r) => (
          <section key={r.id}>
            {heading(
              "#" + r.id + " · " + r.model + " × " + r.q,
              tag(r.closed ? "Closed" : r.priority, r.closed ? "gray" : "red"),
            )}
            <p>
              {biz[r.buyer].name} · {stamp(r.at)} · within {r.limit} min ·{" "}
              {r.offers.length} quotes · {r.radius || 2} km
            </p>
            {r.description && (
              <p>
                {r.machine} · {r.description} · {r.spec}
              </p>
            )}
            {r.photo && <img width="90" src={r.photo} />}
            {!r.closed &&
              (r.buyer === me ? (
                <>
                  {r.offers.length ? (
                    compare(
                      r.offers
                        .filter((x) => x.confirmed && x.q >= r.q)
                        .map((x) => ({ ...inv[x.item], ...x })),
                      r.q,
                      r,
                    )
                  ) : (
                    <p>
                      Waiting for physical confirmation ·{" "}
                      {r.auto ? "Automatic replies enabled" : "Manual quotes"}
                    </p>
                  )}
                  {action("Close request", () => {
                    r.closed = true;
                    save("Request closed");
                  })}
                </>
              ) : (
                !admin && action("Submit quote", () => quote(r), "primary")
              ))}
          </section>
        ))}
      </>
    );
  }
  function cost() {
    let c = calc,
      rate = c.production + (c.included ? 0 : c.workers * c.labor) + c.extra,
      h = c.base - c.expected,
      elapsed = Math.max(0, (now() - Date.parse(c.start)) / hour) || 0;
    return (
      <div className="split">
        <section>
          <div className="grid">
            {Object.entries({
              production: "Production loss / h (₹)",
              workers: "Idle workers",
              labor: "Cost per worker / h (₹)",
              extra: "Other losses / h (₹)",
              base: "Traditional time (h)",
              expected: "SpareLink time (h)",
              start: "Breakdown start",
            }).map(([k, v]) => (
              <label key={k}>
                {v}
                <input
                  type={k === "start" ? "datetime-local" : "number"}
                  step="any"
                  min="0"
                  value={c[k]}
                  onChange={(e) =>
                    K({
                      ...c,
                      [k]:
                        k === "start"
                          ? e.target.value
                          : Math.max(0, +e.target.value),
                    })
                  }
                />
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={c.included}
                onChange={(e) => K({ ...c, included: e.target.checked })}
              />{" "}
              Labor already included
            </label>
          </div>
        </section>
        <section>
          <h3>Estimated savings</h3>
          <h1>{money(rate * h)}</h1>
          <p>
            {h.toFixed(2)} hours avoided · {money(rate)} / hour
          </p>
          <p>Loss to date {money(elapsed * rate)}</p>
          <p>Traditional {money(rate * c.base)}</p>
          <p>SpareLink {money(rate * c.expected)}</p>
          {action(
            "Save estimate",
            () => {
              d.downtime.unshift({ at: now(), h, saved: h * rate });
              save("Estimate saved");
            },
            "primary",
          )}
        </section>
      </div>
    );
  }
  function analytics() {
    return (
      <>
        {stats([
          ["Businesses", biz.length, Factory, "blue", admin ? 14 : 6],
          ["Available units", sum(my, avail), Box, "orange", 2],
          [
            "Est. hours saved",
            sum(loss, (x) => x.h).toFixed(1),
            Calculator,
            "green",
            9,
          ],
          [
            "Fulfilled",
            Math.round((100 * completed.length) / (events.length || 1)) + "%",
            Truck,
            "purple",
            4,
          ],
        ])}
        <div className="split">
          {activity}
          <section>
            <h3>Inventory freshness</h3>
            <ResponsiveContainer width="100%" height={165}>
              <PieChart>
                <Pie
                  data={["Confirmed", "Recheck", "Verify stock", "Unknown"].map(
                    (name, i) => ({
                      name,
                      value: my.filter((a) => fresh(a) === name).length,
                      fill: ["#12ad86", "#ff8432", "#eb475a", "#8090a3"][i],
                    }),
                  )}
                  dataKey="value"
                  innerRadius={44}
                />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <p>Confirmed · Recheck · Verify stock · Unknown</p>
          </section>
        </div>
        <section>
          {heading(
            "Estimated savings · " + money(sum(loss, (x) => x.saved)),
            action("Export orders CSV", () => {
              let a = document.createElement("a");
              a.href = URL.createObjectURL(
                new Blob([
                  [
                    "order,partId,quantity,total,status",
                    ...events.map((o) =>
                      [o.id, o.item, o.q, total(o, o.q), stages[o.stage]].join(
                        ",",
                      ),
                    ),
                  ].join("\n"),
                ]),
              );
              a.download = "orders.csv";
              a.click();
            }),
          )}
          <p>
            Mean delivery estimate{" "}
            {Math.round(sum(events, (x) => x.eta) / (events.length || 1))} min ·{" "}
            {low.length} shortages · {sos.length} open SOS
          </p>
          {orderTable(events)}
        </section>
      </>
    );
  }
  function planner() {
    const cutoff = now() - 90 * 24 * hour;
    const rankedByValue = [...my]
      .filter((a) => !a.deleted)
      .sort((a, b) => avail(b) * b.price - avail(a) * a.price);
    const stockValue = sum(rankedByValue, (a) => avail(a) * a.price) || 1;
    let cumulative = 0,
      bands = new Map();
    rankedByValue.forEach((a) => {
      cumulative += avail(a) * a.price;
      let share = cumulative / stockValue;
      bands.set(a.id, share <= 0.7 ? "A" : share <= 0.9 ? "B" : "C");
    });
    const plans = my
      .filter((a) => !a.deleted)
      .map((a) => {
        const completed = orders.filter(
          (o) =>
            o.buyer === me &&
            o.stage === 6 &&
            o.at >= cutoff &&
            inv[o.item]?.model === a.model,
        );
        const consumed = sum(completed, (o) => o.q);
        const daily = consumed / 90;
        const leadDays = Math.max(1, Math.ceil(a.eta / 60 / 24));
        const available = avail(a);
        const daysCover = daily ? available / daily : null;
        const target = Math.max(a.min, Math.ceil(daily * (leadDays + 14)));
        const reorder = Math.max(0, target - available);
        const excessTarget = Math.max(a.min, Math.ceil(daily * (leadDays + 30)));
        const excess = Math.max(0, available - (daily ? excessTarget : a.min * 2));
        const urgency =
          available === 0
            ? "Critical"
            : reorder && (available <= a.min || (daysCover !== null && daysCover <= leadDays + 7))
              ? "Reorder"
              : excess
                ? "Excess"
                : "Monitor";
        return {
          a,
          consumed,
          daily,
          leadDays,
          available,
          daysCover,
          target,
          reorder,
          excess,
          urgency,
          band: bands.get(a.id) || "C",
          confidence: consumed >= 12 ? "High" : consumed >= 4 ? "Medium" : "Low",
        };
      })
      .sort(
        (a, b) =>
          ["Critical", "Reorder", "Excess", "Monitor"].indexOf(a.urgency) -
          ["Critical", "Reorder", "Excess", "Monitor"].indexOf(b.urgency),
      );
    const reorders = plans.filter((x) => x.reorder > 0),
      excess = plans.filter((x) => x.excess > 0),
      orderValue = sum(reorders, (x) => x.reorder * x.a.price),
      recoverable = sum(excess, (x) => x.excess * x.a.price),
      chart = plans
        .filter((x) => x.reorder > 0 || x.excess > 0)
        .slice(0, 7)
        .map((x) => ({
          model: x.a.model,
          Available: x.available,
          Target: x.target,
        })),
      supplierWatch = biz
        .map((b, i) => ({
          b,
          i,
          risk: Math.max(0, 96 - b.ontime) + Math.max(0, b.response - 5) * 2 + Math.max(0, 96 - b.accuracy),
        }))
        .filter((x) => x.b.role !== 0 && x.b.status === "Verified")
        .sort((a, b) => b.risk - a.risk)
        .slice(0, 5);
    const modelGroups = new Map();
    plans.forEach((x) => {
      const key = (x.a.brand + "|" + x.a.model).toLowerCase().replace(/\s+/g, "");
      modelGroups.set(key, [...(modelGroups.get(key) || []), x]);
    });
    const duplicateGroups = [...modelGroups.values()].filter((group) => group.length > 1);
    const unconfirmed = plans.filter((x) => x.a.spec === "Unconfirmed");
    const inactiveExcess = plans.filter((x) => x.consumed === 0 && x.excess > 0);
    return (
      <>
        {stats([
          ["Reorder actions", reorders.length, ClipboardList, "red", 19],
          ["Suggested purchase", money(orderValue), ShoppingCart, "orange", 1],
          ["Excess value", money(recoverable), Store, "purple", 5],
          ["A-class value", money(sum(plans.filter((x) => x.band === "A"), (x) => x.available * x.a.price)), ChartNoAxesCombined, "blue", 2],
        ])}
        <div className="split">
          <section>
            <div className="between">
              <div>
                <h3>Projected stock position</h3>
                <p>Available stock compared with the calculated target for parts that need attention.</p>
              </div>
              {tag("90-day signal", "blue")}
            </div>
            {chart.length ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={chart} margin={{ top: 12, right: 8, left: -26, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--line)" />
                  <XAxis dataKey="model" axisLine={false} tickLine={false} minTickGap={12} />
                  <YAxis axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: "var(--paper)" }} />
                  <Bar dataKey="Available" fill="#3577ef" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Target" fill="#ff7a2c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p>No reorder or excess-stock signals at the current threshold.</p>
            )}
            <small>Targets combine minimum stock, completed-order demand over 90 days, and the recorded delivery estimate. Low history is flagged, not assumed.</small>
          </section>
          <section>
            <h3>Recommended next actions</h3>
            {plans.filter((x) => x.urgency !== "Monitor").slice(0, 5).map((x) => (
              <div className="planning-action" key={x.a.id}>
                {part(x.a, lang)}
                <div className="grow">
                  <b>{x.urgency === "Excess" ? "List surplus" : "Replenish stock"}</b>
                  <small>
                    {x.urgency === "Excess"
                      ? x.excess + " units above the holding threshold"
                      : x.reorder + " units to reach the calculated target"}
                  </small>
                </div>
                {action(
                  x.urgency === "Excess" ? "Marketplace" : "Find suppliers",
                  () => go(x.urgency === "Excess" ? 5 : 1, x.a.model),
                  "link",
                )}
              </div>
            ))}
            {!plans.some((x) => x.urgency !== "Monitor") && <p>Inventory is currently within the planning thresholds.</p>}
          </section>
        </div>
        <section>
          {heading("Stock planning actions", tag(reorders.length + " reorder signals", reorders.length ? "red" : "green"))}
          {table(
            "Class|Part|Available|Demand signal|Days cover|Target|Action|Confidence",
            plans.map((x) => [
              tag(x.band, x.band === "A" ? "red" : x.band === "B" ? "orange" : "blue"),
              part(x.a, lang),
              x.available,
              x.consumed ? x.consumed + " units / 90 days" : "No completed-order history",
              x.daysCover === null ? "—" : x.daysCover.toFixed(1) + " days",
              x.target,
              x.urgency === "Excess"
                ? tag("List " + x.excess + " surplus", "purple")
                : x.reorder
                  ? tag("Order " + x.reorder, x.urgency === "Critical" ? "red" : "orange")
                  : tag("Monitor", "green"),
              tag(x.confidence, x.confidence === "High" ? "green" : x.confidence === "Medium" ? "orange" : "gray"),
            ]),
          )}
        </section>
        <section>
          {heading("Supplier delivery watch", link("Open supplier map", 6))}
          <p>Prioritizes lower on-time performance, slower response, and lower stock accuracy. This is a watch signal, not a supplier rating replacement.</p>
          {table(
            "Supplier|On time|Response|Stock accuracy|Watch signal|Action",
            supplierWatch.map(({ b, i, risk }) => [
              b.name,
              b.ontime + "%",
              b.response + " min",
              b.accuracy + "%",
              tag(risk >= 16 ? "Review alternatives" : risk >= 8 ? "Monitor" : "Stable", risk >= 16 ? "red" : risk >= 8 ? "orange" : "green"),
              action("View supplier", () => profile(i), "link"),
            ]),
          )}
        </section>
        <section>
          {heading("Catalog quality signals")}
          <p>These checks surface records for review; they do not merge parts or mark a part obsolete automatically.</p>
          {table(
            "Signal|Records|Why it matters|Next step",
            [
              [
                "Potential duplicate models",
                duplicateGroups.length,
                "Same brand and model appear more than once in this inventory.",
                duplicateGroups.length ? action("Review inventory", () => go(2), "link") : tag("Clear", "green"),
              ],
              [
                "Unconfirmed specifications",
                unconfirmed.length,
                "Supplier matching and compatibility need verified specifications.",
                unconfirmed.length ? action("Review inventory", () => go(2), "link") : tag("Clear", "green"),
              ],
              [
                "Inactive excess stock",
                inactiveExcess.length,
                "No completed-order demand was found in the 90-day signal while stock remains above the threshold.",
                inactiveExcess.length ? action("View marketplace", () => go(5), "link") : tag("Clear", "green"),
              ],
            ],
          )}
        </section>
      </>
    );
  }
  function settings() {
    return (
      <section>
        <h3>
          {user.name} · {roles[role] || roles[user.role]}
        </h3>
        <p>
          {user.area}, Nagpur · {user.status}
        </p>
        {form(
          (v) => {
            if (!/^\d+(,\d+)*$/.test(v.radii))
              return note("Use comma-separated integers");
            Object.assign(prefs, v, {
              wa: v.wa === "on",
              email: v.email === "on",
            });
            user.name = v.name;
            save("Preferences updated");
          },
          <>
            {field("Business name", "name", user.name)}
            {field("SOS radii (km)", "radii", prefs.radii)}
            {field(
              "Expansion interval (s)",
              "interval",
              prefs.interval,
              "number",
              1,
            )}
            <label>
              <input type="checkbox" name="wa" defaultChecked={prefs.wa} />{" "}
              Enable WhatsApp
            </label>
            <label>
              <input
                type="checkbox"
                name="email"
                defaultChecked={prefs.email}
              />{" "}
              Enable email
            </label>
          </>,
          "Save preferences",
        )}
        <hr />
        <div className="wrap">
          {action("Account", () => go(16))}
          {action("Sign out", onSignOut)}
        </div>
      </section>
    );
  }
  function accounts() {
    return (
      <section>
        <h2>Company account</h2>
        <p>This workspace is tied to your signed-in company. Role switching is not available inside an active session.</p>
        <div className="account-details">
          <span>Company</span><b>{user.name}</b>
          <span>Access</span><b>{account.role}</b>
          <span>Email</span><b>{account.email}</b>
          <span>Verification</span>{tag(user.status, user.status === "Verified" ? "green" : "orange")}
        </div>
        {seller && user.status !== "Verified" && action("Complete supplier verification", () => go(17), "primary")}
        {!account.demo && action("Change password", () => open("Change password", form(async (values) => {
          try {
            await changePassword(values.current_password, values.new_password);
            note("Password updated");
            M(null);
          } catch (error) {
            note(error.message || "Unable to update password");
          }
        }, <>{field("Current password", "current_password", "", "password")}{field("New password", "new_password", "", "password")}</>, "Update password")))}
        <button className="danger-action" onClick={onSignOut}>
          <LogOut /> Sign out
        </button>
      </section>
    );
  }
  function registration() {
    if (!seller)
      return (
        <section>
          <h3>Company verification</h3>
          <p>Factory account verification is managed by the workspace administrator.</p>
        </section>
      );
    return (
      <section>
        <h3>Supplier verification</h3>
        <p>Submit company information for review. Stock stays private until the business is verified.</p>
        {form(
          async (v) => {
            try {
              const payload = new FormData();
              payload.append("registration", v.registration);
              payload.append("document", v.doc);
              payload.append("address", v.address);
              payload.append("latitude", String(v.latitude));
              payload.append("longitude", String(v.longitude));
              await submitSupplierOnboarding(payload);
              const snapshot = await loadWorkspace();
              set(snapshot.state);
              note("Verification submitted for review");
              go(0);
            } catch (error) {
              note(error.message || "Unable to submit verification");
            }
          },
          <>
            {field("GSTIN / registration", "registration")}
            {field("Address", "address")}
            {field("Latitude", "latitude", 21.11, "number", -90)}
            {field("Longitude", "longitude", 79.01, "number", -180)}
            <label>
              Verification document
              <input type="file" required name="doc" accept=".pdf,image/jpeg,image/png" />
            </label>
          </>,
          "Submit for review",
        )}
      </section>
    );
  }
  function content() {
    switch (page) {
      case 0:
        return dashboard;
      case 1:
        return cards(false);
      case 2:
        return inventory();
      case 3:
        return requestPage();
      case 4:
        return (
          <section>
            <input
              placeholder="Search orders"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            {orderTable(
              hist.filter(
                (o) => matches(inv[o.item], q) || String(o.id).includes(q),
              ),
            )}
          </section>
        );
      case 5:
        return cards(true);
      case 6:
        return (
          <SupplierMap
            biz={biz}
            inv={inv}
            profile={profile}
            user={user}
            lang={lang}
            onBack={goBack}
            canGoBack={routeTrail.length > 0 || page !== 0}
          />
        );
      case 7:
        return (
          <section>
            {heading("Replenish stock")}
            {alerts(low)}
            <h3>Verification reminders</h3>
            {outdated.map((a) => (
              <div className="alert" key={a.id}>
                {part(a, lang)}
                {action("Confirm stock", () => confirmInventory([a]))}
              </div>
            ))}
          </section>
        );
      case 8:
        return analytics();
      case 9:
        return cost();
      case 10: {
        let a = inv.find((x) => x.model === node);
        return (
          <section>
            {select(
              node,
              N,
              parts.map((x) => x.model),
            )}
            <div className="graph">
              <b>{a.k === 0 ? "Conveyor" : "Assembly line"} · uses</b>
              <span>↓</span>
              {part(a, lang)}
              <span>↑ Produced by {a.brand}</span>
              <h3>Stocked by</h3>
              <div className="wrap">
                {inv
                  .filter((x) => x.model === node && free(x))
                  .map((x) => action(loc(x), () => profile(x.s)))}
              </div>
              {action("Explore related parts", () => go(1, a.name), "primary")}
              <p>Related components require technician approval.</p>
            </div>
          </section>
        );
      }
      case 11:
        return (
          <section>
            <h3>Procurement assistant</h3>
            <p>
              Uses live workspace inventory and always returns reviewable rows
              and columns—never invented suppliers, prices, or compatibility.
            </p>
            <div className="wrap">
              {[
                "Find bearings near Hingna",
                "Compare SKF 6205-2RS",
                "Critical shortages",
                "Dead stock",
                "Fastest sensor",
              ].map((x) => action(x, () => ask(x)))}
            </div>
            {chat.map((x, i) => (
              <div className="assistant-answer" key={i}>
                <b>{x.text}</b>
                <p>{x.answer.summary}</p>
                {table(x.answer.columns.join("|"), x.answer.rows)}
                <small>{x.answer.note}</small>
              </div>
            ))}
            <div className="search">
              <input
                placeholder="Ask about a part, stock, supplier, or surplus…"
                value={q}
                onChange={(e) => Q(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && ask(q)}
              />
              {action("Ask", () => ask(q), "primary")}
            </div>
          </section>
        );
      case 12:
        return settings();
      case 13:
        return (
          <>
            <section>
              {heading(
                "Bill of materials",
                action("Import Excel", () => upload(true)),
              )}
              <p>
                Greedy estimates · exact models only · freight per line. Verify
                stock before use.
              </p>
              {lines.map((l, i) => (
                <div key={i} className="wrap">
                  <input
                    aria-label="Model"
                    value={l.model}
                    onChange={(e) => {
                      l.model = e.target.value;
                      J([...lines]);
                    }}
                  />
                  <input
                    aria-label="Qty"
                    type="number"
                    min="1"
                    value={l.q}
                    onChange={(e) => {
                      l.q = Math.max(1, +e.target.value);
                      J([...lines]);
                    }}
                  />
                  {lines.length > 1 &&
                    action(<Trash2 />, () => J(lines.filter((x) => x !== l)))}
                </div>
              ))}
              {action(
                "+ Add part",
                () => J([...lines, { model: "EP-400", q: 1 }]),
                "link",
              )}
            </section>
            <div className="cards">{[0, 1, 2].map(plan)}</div>
          </>
        );
      case 14:
        return (
          <section>
            {inbox()}
            {table(
              "Company|Type|Status|Review",
              biz.map((b, i) => [
                b.name,
                roles[b.role],
                b.status,
                b.role === 1 || b.role === 2
                  ? <div className="wrap">{select(b.status, (status) => reviewBusiness(i, status), ["Pending", "Verified", "Rejected"])}{b.verification?.document && action("Document", () => downloadSupplierDocument(i).catch((error) => note(error.message)), "link")}</div>
                  : "Not required",
              ]),
            )}
          </section>
        );
      case 15:
        return (
          <section>
            {inbox()}
            <h3>Notifications</h3>
            <p>WhatsApp and email delivery requires an approved integration.</p>
            {logs.map((l, i) => (
              <p key={i}>
                {l.msg}
                <small>
                  {stamp(l.at)} · In-app {l.wa ? "· WhatsApp enabled" : ""}{" "}
                  {l.email ? "· Email enabled" : ""}
                </small>
              </p>
            ))}
            {alerts(low)}
            {outdated.length > 0 && link("Stock verification reminders", 7)}
          </section>
        );
      case 16:
        return accounts();
      case 17:
        return registration();
      case 18:
        return (
          <section>
            <h1>SpareLink</h1>
            <p>Discover industrial spare parts across Nagpur.</p>
            {link("Sign in", 16)} {link("Register business", 17)}
          </section>
        );
      case 19:
        return planner();
    }
  }
  function nav(indices) {
    return indices.map((i) => {
      let Icon = icons[i] || ChartNoAxesCombined;
      return (
        <button
          key={i}
          title={labels[i]}
          className={page === i ? "selected" : ""}
          onClick={() => go(i)}
        >
          <Icon />
          <span>{labels[i]}</span>
          {i === 3 && sos.length > 0 && <em>{sos.length}</em>}
        </button>
      );
    });
  }
  return (
    <div
      className={
        "app " +
        (dark ? "dark " : "") +
        (mini ? "mini " : "") +
        (mobile ? "mobile" : "")
      }
    >
      {mobile && <div className="shade" onClick={() => B(false)} />}
      <aside>
        <div className="logo">
          <Hexagon />
          <CircleDot />
          <span>
            Spare<span>Link</span>
          </span>
        </div>
        <nav>
          <small>WORKSPACE</small>
          {nav(admin ? [0, 14, 2, 3, 4, 6, 8] : [0, 1, 2, 3, 4, 5, 6])}
          <small>TOOLS</small>
          {nav(admin ? [7, 10, 19] : [13, 7, 9, 10, 8, 19])}
        </nav>
        <footer>
          {nav([11, 12])}
          <button onClick={() => go(16)}>
            <Factory />
            <span>
              {user.name}
              <small>{roles[role] || roles[user.role]}</small>
            </span>
            <ChevronDown />
          </button>
        </footer>
      </aside>
      <div className="main">
        <header>
          <button
            aria-label="Toggle menu"
            onClick={() => (innerWidth <= 900 ? B(!mobile) : C(!mini))}
          >
            <PanelLeft />
          </button>
          <span className="divider" />
          <div className="row place">
            <MapPin />
            {user.area}, Nagpur
          </div>
          <div className="grow" />
          {account.demo
            ? <button onClick={onSignOut} title="Reset the sample workspace and return to sign-in">Exit demo</button>
            : <span className="workspace-status">Workspace</span>}
          {select(lang, L, ["English", "हिन्दी", "मराठी"])}
          <button title="Theme" onClick={() => D(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="bell" title="Notifications" onClick={() => go(15)}>
            <Bell />
          </button>
          <span className="divider" />
          <button className="account" onClick={() => go(16)}>
            <span className="avatar">
              {(user.name || "SL").split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}
            </span>
            <span>
              {user.owner || account.email}
              <small>
                {account.role}
              </small>
            </span>
            <ChevronDown />
          </button>
        </header>
        <main>
          <div className="between title">
            <div>
              <h1>{labels[page] || pages[page]}</h1>
              {page === 0 && (
                <p>
                  {tr(
                    "Overview of your procurement and inventory.",
                    "आपकी खरीद और इन्वेंटरी का सारांश।",
                    "तुमची खरेदी आणि साठा यांचा आढावा.",
                  )}
                </p>
              )}
            </div>
            <div className="page-actions">
              {page !== 0 && (
                <button className="page-nav" onClick={goBack}>
                  <ChevronLeft />
                  Back
                </button>
              )}
              {routeFuture.length > 0 && (
                <button className="page-nav" onClick={goForward}>
                  Forward
                  <ChevronRight />
                </button>
              )}
              {[0, 1, 3].includes(page) && !admin && (
                <button className="sos" onClick={() => sosForm()}>
                  <Siren />
                  {tr("Emergency SOS", "आपात SOS", "तातडीचा SOS")}
                </button>
              )}
            </div>
          </div>
          {content()}
        </main>
      </div>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => e.target === e.currentTarget && M(null)}
        >
          <section className="modal">
            {heading(
              modal.title,
              action(<X />, () => M(null)),
            )}
            {typeof modal.body === "function" ? modal.body() : modal.body}
          </section>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
const root = createRoot(document.getElementById("root"));
function WorkspaceRoot() {
  const [session, setSession] = use(() => activeSession());
  const [workspace, setWorkspace] = use(null);
  const [failed, setFailed] = use(false);
  useEffect(() => {
    if (!session) return;
    setWorkspace(null);
    setFailed(false);
    loadWorkspace()
      .then(setWorkspace)
      .catch(() => {
        setFailed(true);
      });
  }, [session]);
  if (!session) return <AuthGate onAuthenticated={setSession} />;
  if (failed) return (
    <main className="startup-fallback"><section>
      <h1>Unable to open your workspace</h1>
      <p>Check that the local API is running, or sign in again if your session expired.</p>
      <div className="wrap">
        <button onClick={() => window.location.reload()}>Try again</button>
        <button onClick={() => signOut().catch(() => {}).finally(() => { setWorkspace(null); setSession(null); })}>Sign in again</button>
      </div>
    </section></main>
  );
  if (!workspace) return <StartupFallback />;
  return (
    <App
      initial={workspace.state}
      account={workspace.account || session.account}
      onSignOut={() => {
        signOut().finally(() => {
          setWorkspace(null);
          setSession(null);
        });
      }}
    />
  );
}
root.render(
  <AppBoundary>
    <WorkspaceRoot />
  </AppBoundary>,
);
