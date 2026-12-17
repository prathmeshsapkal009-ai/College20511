import "./guide.css";
import seedUrl from "./seed.json?url";

type Inventory = {
  id: number;
  s: number;
  name: string;
  brand: string;
  model: string;
  spec?: string;
  n: number;
  r: number;
  min: number;
  price: number;
  eta: number;
  share: boolean;
  deleted?: boolean;
};
type Business = { name: string; area: string; role: number; status: string; rating: number; response: number };
type Workspace = { biz: Business[]; inv: Inventory[]; requests: any[]; orders: any[] };

const roles = ["Factory", "Dealer", "Repair shop"];
const byId = (id: string) => document.getElementById(id)!;
const escapeHtml = (value: unknown) =>
  String(value ?? "—").replace(/[&<>'"]/g, (character) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]!,
  );
const money = (value: number) => "₹" + Math.round(value || 0).toLocaleString("en-IN");
const available = (item: Inventory) => Math.max(0, item.n - item.r);

let workspace: Workspace;
let source = "";
let view = "inventory";
let selected: unknown = null;

function setSource(label: string, detail: string) {
  source = label;
  byId("source").textContent = label;
  byId("updated").textContent = detail;
}

async function loadWorkspace() {
  byId("source").textContent = "Loading…";
  const saved = localStorage.getItem("spareV3");
  if (saved) {
    try {
      workspace = JSON.parse(saved);
      setSource("Browser workspace", "Changes saved by the SpareLink app");
      return render();
    } catch {
      localStorage.removeItem("spareV3");
    }
  }
  try {
    const response = await fetch("http://127.0.0.1:8000/workspace");
    if (response.ok) {
      workspace = (await response.json()).state;
      setSource("Local API workspace", "Live snapshot from http://127.0.0.1:8000");
      return render();
    }
  } catch {
    // A static deployment is expected to fall back to the committed seed.
  }
  workspace = await (await fetch(seedUrl)).json();
  setSource("Seed JSON snapshot", "Static demo data; start the local API for live updates");
  render();
}

function populateSuppliers() {
  const select = byId("supplier") as HTMLSelectElement;
  const previous = select.value || "all";
  select.innerHTML = '<option value="all">All verified suppliers</option>';
  workspace.biz.forEach((business, index) => {
    if (business.role !== 0 && business.status === "Verified") {
      select.insertAdjacentHTML("beforeend", `<option value="${index}">${escapeHtml(business.name)}</option>`);
    }
  });
  select.value = [...select.options].some((option) => option.value === previous) ? previous : "all";
}

function stats() {
  const publicItems = workspace.inv.filter((item) => item.share && !item.deleted);
  byId("business-count").textContent = String(workspace.biz.length);
  byId("inventory-count").textContent = String(workspace.inv.filter((item) => !item.deleted).length);
  byId("public-units").textContent = String(publicItems.reduce((sum, item) => sum + available(item), 0));
  byId("sos-count").textContent = String(workspace.requests.filter((request) => !request.closed).length);
}

function searchText() {
  return (byId("query") as HTMLInputElement).value.trim().toLowerCase();
}

function inventoryRows() {
  const term = searchText();
  const supplier = (byId("supplier") as HTMLSelectElement).value;
  const visibility = (byId("visibility") as HTMLSelectElement).value;
  return workspace.inv.filter((item) => {
    const seller = workspace.biz[item.s];
    const matches = [item.name, item.brand, item.model, item.spec, seller?.name, seller?.area]
      .join(" ")
      .toLowerCase()
      .includes(term);
    return (
      !item.deleted &&
      matches &&
      (supplier === "all" || item.s === Number(supplier)) &&
      (visibility === "all" ||
        (visibility === "public" && item.share && available(item) > 0) ||
        (visibility === "low" && available(item) <= item.min))
    );
  });
}

function businessRows() {
  const term = searchText();
  return workspace.biz
    .map((business, index) => ({ business, index }))
    .filter(({ business }) => [business.name, business.area, roles[business.role], business.status].join(" ").toLowerCase().includes(term));
}

function requestRows() {
  const term = searchText();
  return workspace.requests.filter((request) => [request.model, request.priority, workspace.biz[request.buyer]?.name].join(" ").toLowerCase().includes(term));
}

function selectRecord(record: unknown, title: string, kind: string) {
  selected = record;
  byId("record-title").textContent = title;
  byId("record-kind").textContent = kind;
  byId("record-help").textContent = "Exact JSON from " + source + ".";
  byId("record-json").textContent = JSON.stringify(record, null, 2);
}

function renderInventory() {
  const rows = inventoryRows();
  byId("table-head").innerHTML = "<tr><th>Part</th><th>Supplier</th><th>Available</th><th>Price</th><th>ETA</th><th>Status</th></tr>";
  byId("table-body").innerHTML = rows
    .slice(0, 100)
    .map((item) => {
      const seller = workspace.biz[item.s];
      const state = item.share && available(item) > 0 ? "Public" : available(item) <= item.min ? "Low" : "Private";
      return `<tr data-record="inventory" data-id="${item.id}">
        <td><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.brand)} · ${escapeHtml(item.model)}</small></td>
        <td>${escapeHtml(seller?.name)}<small>${escapeHtml(seller?.area)}</small></td>
        <td>${available(item)}<small>of ${item.n}</small></td>
        <td>${money(item.price)}</td><td>${item.eta} min</td><td><span class="status ${state.toLowerCase()}">${state}</span></td>
      </tr>`;
    })
    .join("");
  byId("result-summary").textContent = `${rows.length} inventory record${rows.length === 1 ? "" : "s"} match the current filters.`;
  byId("empty").hidden = rows.length > 0;
}

function renderBusinesses() {
  const rows = businessRows();
  byId("table-head").innerHTML = "<tr><th>Business</th><th>Role</th><th>Area</th><th>Rating</th><th>Response</th><th>Status</th></tr>";
  byId("table-body").innerHTML = rows
    .map(({ business, index }) => `<tr data-record="business" data-id="${index}">
      <td><b>${escapeHtml(business.name)}</b></td><td>${roles[business.role] || "Admin"}</td><td>${escapeHtml(business.area)}</td>
      <td>${business.rating?.toFixed(1) || "New"}</td><td>${business.response || "—"} min</td><td><span class="status public">${escapeHtml(business.status)}</span></td>
    </tr>`)
    .join("");
  byId("result-summary").textContent = `${rows.length} business record${rows.length === 1 ? "" : "s"} match the search.`;
  byId("empty").hidden = rows.length > 0;
}

function renderRequests() {
  const rows = requestRows();
  byId("table-head").innerHTML = "<tr><th>Request</th><th>Buyer</th><th>Quantity</th><th>Priority</th><th>Quotes</th><th>Status</th></tr>";
  byId("table-body").innerHTML = rows
    .map((request) => `<tr data-record="request" data-id="${request.id}">
      <td><b>${escapeHtml(request.model)}</b><small>#${request.id}</small></td><td>${escapeHtml(workspace.biz[request.buyer]?.name)}</td>
      <td>${request.q}</td><td>${escapeHtml(request.priority)}</td><td>${request.offers?.length || 0}</td><td><span class="status ${request.closed ? "private" : "low"}">${request.closed ? "Closed" : "Open"}</span></td>
    </tr>`)
    .join("");
  byId("result-summary").textContent = `${rows.length} SOS request${rows.length === 1 ? "" : "s"} match the search.`;
  byId("empty").hidden = rows.length > 0;
}

function render() {
  if (!workspace) return;
  stats();
  populateSuppliers();
  const isInventory = view === "inventory";
  byId("supplier-filter").hidden = !isInventory;
  byId("visibility-filter").hidden = !isInventory;
  if (view === "inventory") renderInventory();
  if (view === "businesses") renderBusinesses();
  if (view === "requests") renderRequests();
}

function downloadVisible() {
  const records = view === "inventory" ? inventoryRows() : view === "businesses" ? businessRows() : requestRows();
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `sparelink-${view}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

byId("reload").addEventListener("click", loadWorkspace);
byId("download").addEventListener("click", downloadVisible);
byId("query").addEventListener("input", render);
byId("supplier").addEventListener("change", render);
byId("visibility").addEventListener("change", render);
byId("json-file").addEventListener("change", async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    workspace = JSON.parse(await file.text());
    if (!Array.isArray(workspace.biz) || !Array.isArray(workspace.inv) || !Array.isArray(workspace.requests)) throw Error();
    setSource(file.name, "Loaded locally; this page does not overwrite the app workspace");
    selected = null;
    selectRecord({}, "Select a row", "JSON");
    render();
  } catch {
    byId("updated").textContent = "This file is not a valid SpareLink workspace JSON export.";
  }
});
document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    view = tab.dataset.view || "inventory";
    document.querySelectorAll(".tab").forEach((button) => button.classList.toggle("active", button === tab));
    render();
  });
});
byId("table-body").addEventListener("click", (event) => {
  const row = (event.target as HTMLElement).closest<HTMLTableRowElement>("tr[data-record]");
  if (!row || !workspace) return;
  const id = Number(row.dataset.id);
  if (row.dataset.record === "inventory") {
    const item = workspace.inv.find((record) => record.id === id);
    if (item) selectRecord(item, item.model, "Inventory JSON");
  }
  if (row.dataset.record === "business") {
    const business = workspace.biz[id];
    if (business) selectRecord(business, business.name, "Business JSON");
  }
  if (row.dataset.record === "request") {
    const request = workspace.requests.find((record) => record.id === id);
    if (request) selectRecord(request, "SOS #" + request.id, "Request JSON");
  }
});

loadWorkspace();
