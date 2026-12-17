const url = import.meta.env.VITE_DEMO_API;
export let version = 0;
let queue = Promise.resolve();
export async function loadDemo() {
  if (!url) return null;
  const res = await fetch(url + "/workspace");
  if (!res.ok) throw Error("Server error");
  const snapshot = await res.json();
  version = snapshot.revision;
  return snapshot.state;
}
export function persist(d, onError) {
  if (!url) {
    localStorage.spareV3 = JSON.stringify(d);
    return;
  }
  const state = structuredClone(d);
  queue = queue.then(async () => {
    let res = await fetch(url + "/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, revision: version }),
    });
    if (!res.ok) throw Error("Conflict or invalid stock");
    version = (await res.json()).revision;
  });
  queue.catch(() =>
    onError("Sync stopped. Reload to recover the server version."),
  );
}
