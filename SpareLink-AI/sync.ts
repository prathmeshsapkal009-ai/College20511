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
};
export type Session = { token: string; account: Account };

export async function isLocalWorkspace() {
  const response = await fetch(apiUrl + "/health");
  return response.ok && (await response.json()).database === "sqlite";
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
  const snapshot = await json("/workspace");
  version = snapshot.revision;
  return snapshot;
}

export function persist(state: unknown, onError: (message: string) => void) {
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
