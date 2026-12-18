import React, { useEffect, useState } from "react";
import { Building2, KeyRound, LoaderCircle, ShieldAlert, UserPlus } from "lucide-react";
import { createAccount, isLocalWorkspace, signIn, type Session } from "../sync";

export default function AuthGate({ onAuthenticated }: { onAuthenticated: (session: Session) => void }) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showTestAccounts, setShowTestAccounts] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) {
      isLocalWorkspace().then(setShowTestAccounts).catch(() => setShowTestAccounts(false));
    }
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError("");
    try {
      const session = mode === "signin"
        ? await signIn(values.email, values.password)
        : await createAccount(values);
      onAuthenticated(session);
    } catch (reason: any) {
      setError(reason?.message || "Unable to continue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="startup-brand">Spare<span>Link</span></div>
        <h1>{mode === "signin" ? "Sign in to your workspace" : "Create your company workspace"}</h1>
        <p>
          {mode === "signin"
            ? "Use your company account to access stock, suppliers, and confirmed updates."
            : "Your company remains pending until its business details are reviewed."}
        </p>
        <div className="auth-tabs" role="group" aria-label="Account access">
          <button type="button" aria-pressed={mode === "signin"} className={mode === "signin" ? "selected" : ""} onClick={() => setMode("signin")}>Sign in</button>
          <button type="button" aria-pressed={mode === "register"} className={mode === "register" ? "selected" : ""} onClick={() => setMode("register")}>Register company</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {mode === "register" && (
            <>
              <label>Company name<input required name="business_name" autoComplete="organization" /></label>
              <label>Contact person<input name="owner" autoComplete="name" /></label>
              <label>Business type
                <select name="role" defaultValue="Factory">
                  <option>Factory</option><option>Supplier</option><option>Repair shop</option>
                </select>
              </label>
              <label>Industrial area
                <select name="area" defaultValue="Hingna MIDC">
                  <option>Hingna MIDC</option><option>MIDC</option><option>MIHAN</option><option>Butibori</option>
                </select>
              </label>
            </>
          )}
          <label>Email<input required name="email" type="email" autoComplete="email" placeholder="you@company.in" /></label>
          <label>Password<input required name="password" type="password" minLength={mode === "register" ? 10 : 1} autoComplete={mode === "signin" ? "current-password" : "new-password"} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary full" disabled={busy}>
            {busy ? <LoaderCircle className="spin" /> : mode === "signin" ? <KeyRound /> : <UserPlus />}
            {busy ? "Please wait" : mode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>
        {import.meta.env.DEV && showTestAccounts && mode === "signin" && (
          <div className="test-accounts" role="note" aria-labelledby="test-accounts-heading">
            <div className="test-accounts-heading">
              <ShieldAlert aria-hidden="true" />
              <strong id="test-accounts-heading">Testing purposes only</strong>
            </div>
            <p>Default local accounts and their initial passwords:</p>
            <ul>
              <li><span>Factory</span><code>manager@sparelink.local</code><code>ChangeMe!123</code></li>
              <li><span>Supplier</span><code>supplier@sparelink.local</code><code>ChangeMe!123</code></li>
              <li><span>Admin</span><code>admin@sparelink.local</code><code>ChangeMe!123</code></li>
            </ul>
            <small>These passwords apply only to the initial setup. If a password was changed or a custom setup password was used, use that password instead. Do not use these accounts for real business data.</small>
          </div>
        )}
      </section>
      <section className="auth-benefits" aria-label="Workspace benefits">
        <Building2 />
        <h2>Company-controlled stock</h2>
        <p>Only your company can confirm its inventory. Every confirmation has a timestamp for buyers to review.</p>
      </section>
    </main>
  );
}
