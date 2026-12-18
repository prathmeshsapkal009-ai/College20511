const apiUrl = import.meta.env.VITE_WORKSPACE_API || "http://127.0.0.1:8000";
const sessionKey = "sparelink.session";

export let version = 0;
let queue = Promise.resolve();

export type Account = {
  id: number;
  email: string;
  businessIndex: number;
  role: string;
  active: boolean;
  demo?: boolean;
};
export type Session = { token: string; account: Account };

// Public walkthroughs only. These identities never receive an API token.
export const judgeAccounts = [
  { role: "Factory", businessIndex: 0, email: "factory@judge.test", password: "Factory2026!" },
  { role: "Supplier", businessIndex: 1, email: "supplier@judge.test", password: "Supply2026!" },
];
let demo: { account: Account; state: any } | null = null;

// These are browser settings. Only the public, read-only demo lookup uses them.
const demoUrl = import.meta.env.VITE_SUPABASE_URL || "https://bsokhrpnzuydhbcfehbn.supabase.co";
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_LaL4VH5Sufq1St_0_inbug_DEBpJFdq";

async function digest(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

async function demoLogin(email: string, password: string): Promise<Session | null> {
  const judge = judgeAccounts.find(entry => entry.email === email);
  if (judge) {
    if (password !== judge.password) throw Error("Check the password shown on the demo card.");
  } else {
    if (!["manager", "supplier", "admin"].some(name => email === name + "@sparelink.local")) return null;
    // Custom company passwords must go only to FastAPI.
    if (await digest(password) !== "25b7e2c607ba2cc150fbce9c7c316988af52baa1563a3216f825cc561dff9bf7") return null;
  }
  const profile_id = await digest("sparelink-demo-v1:" + email + ":" + password);
  const response = await fetch(demoUrl + "/rest/v1/rpc/sparelink_demo_profile", {
    method: "POST",
    headers: { apikey: publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ profile_id }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => { throw Error("Cannot reach the demo service. Check your connection and retry."); });
  if (!response.ok) throw Error("Demo sign-in is unavailable. Please try again.");
  const [profile] = await response.json();
  if (profile?.email !== email) throw Error("This demo account is unavailable.");
  const { role, business_index: businessIndex } = profile;
  const account = { role, businessIndex, email, id: -1 - businessIndex, active: true, demo: true };
  const seed = await import("./seed.json");
  demo = { account, state: structuredClone(seed.default) };
  return { account, token: "" };
}

export function activeSession(): Session | null {
  try {
    const stored = JSON.parse(localStorage.getItem(sessionKey) || "null");
    return stored?.token && stored?.account ? stored : null;
  } catch {
    localStorage.removeItem(sessionKey);
    return null;
  }
}

function saveSession(session: Session) {
  localStorage.setItem(sessionKey, JSON.stringify(session));
}

function headers(extra: Record<string, string> = {}) {
  if (demo) throw Error("This feature needs a company sign-in and is unavailable in the demo.");
  const session = activeSession();
  return {
    ...extra,
    ...(session ? { Authorization: "Bearer " + session.token } : {}),
  };
}

async function json(path: string, options: RequestInit = {}) {
  const response = await fetch(apiUrl + path, {
    ...options,
    headers: headers(options.headers as Record<string, string>),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.detail || "The service is unavailable");
  return data;
}

export async function signIn(email: string, password: string): Promise<Session> {
  const walkthrough = await demoLogin(email.trim().toLowerCase(), password);
  if (walkthrough) return walkthrough;
  const response = await fetch(apiUrl + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.detail || "Unable to sign in");
  saveSession(data);
  return data;
}

export async function createAccount(values: Record<string, string>): Promise<Session> {
  const response = await fetch(apiUrl + "/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.detail || "Unable to create account");
  saveSession(data);
  return data;
}

export async function signOut() {
  if (demo) {
    demo = null;
    version = 0;
    return;
  }
  try {
    await json("/auth/logout", { method: "POST" });
  } finally {
    localStorage.removeItem(sessionKey);
    version = 0;
  }
}

export async function changePassword(currentPassword: string, newPassword: string) {
  return json("/auth/password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
}

export async function loadWorkspace() {
  if (demo) return { ...demo, revision: version };
  const snapshot = await json("/workspace");
  version = snapshot.revision;
  return snapshot;
}

export function persist(state: unknown, onError: (message: string) => void) {
  if (demo) {
    demo.state = state;
    version++;
    return;
  }
  const body = structuredClone(state);
  queue = queue
    .then(async () => {
      const snapshot = await json("/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: body, revision: version }),
      });
      version = snapshot.revision;
    });
  queue.catch((error) =>
    onError(error.message || "Sync stopped. Reload the current workspace before editing again."),
  );
}

export async function confirmStock(inventoryIds: number[]) {
  if (demo) {
    const stamp = Date.now();
    const { account, state } = demo;
    const records = [...new Set(inventoryIds)].map(id => state.inv[id]);
    if (records.some(item => !item || (account.role !== "Admin" && item.s !== account.businessIndex) || item.deleted)) {
      throw Error("Choose active stock belonging to this company.");
    }
    for (const item of records) Object.assign(item, { time: stamp, verifiedAt: stamp, verifiedBy: account.id });
    return { count: records.length, confirmedAt: stamp, revision: ++version };
  }
  await queue;
  const result = await json("/stock/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inventory_ids: inventoryIds }),
  });
  version = result.revision;
  return result;
}

export async function submitSupplierOnboarding(values: FormData) {
  await queue;
  const result = await json("/supplier/onboarding", {
    method: "POST",
    body: values,
  });
  version = result.revision;
  return result;
}

export async function downloadSupplierDocument(index: number) {
  const response = await fetch(apiUrl + "/supplier/" + index + "/document", { headers: headers() });
  if (!response.ok) throw Error("No verification document is available");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "verification-document";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function reviewSupplier(businessIndex: number, status: string) {
  if (demo) {
    const business = demo.state.biz[businessIndex];
    if (demo.account.role !== "Admin" || !business || ![1, 2].includes(business.role)) {
      throw Error("Only a demo administrator can review sample suppliers.");
    }
    business.status = status;
    business.verification = { ...business.verification, state: status, reviewedAt: Date.now(), reviewedBy: demo.account.id };
    return { status, revision: ++version };
  }
  await queue;
  const result = await json("/supplier/" + businessIndex + "/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  version = result.revision;
  return result;
}

export async function estimateRoute(values: Record<string, number>) {
  return json("/route/estimate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
}

export async function scanInventory(image: File, language: string, mode = "register") {
  const body = new FormData();
  body.append("image", image);
  body.append("language", language);
  body.append("mode", mode);
  return json("/scan/ocr", { method: "POST", body });
}
