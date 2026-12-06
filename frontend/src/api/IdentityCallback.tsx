import { acceptInvite, handleAuthCallback, logout, updateUser, type CallbackResult } from "@netlify/identity";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

let callbackRequest: Promise<CallbackResult | null> | undefined;

export function IdentityCallback() {
  const [result, setResult] = useState<CallbackResult | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!callbackRequest && !/(?:^#|&)(?:confirmation_token|invite_token|recovery_token|email_change_token)=/.test(window.location.hash)) return;
    const request = callbackRequest ?? (callbackRequest = handleAuthCallback());
    void request.then(value => {
      setResult(value);
      if (value?.type === "confirmation" || value?.type === "email_change") setMessage("Email confirmed. You can now sign in.");
    }).catch((problem: unknown) => setError(problem instanceof Error ? problem.message : "This account link could not be verified."));
  }, []);

  if (result?.type === "invite" || result?.type === "recovery") {
    const invite = result.type === "invite";
    return <form className="form-card card citizen-auth-form" onSubmit={event => {
      event.preventDefault(); setBusy(true); setError("");
      const save = invite && result.token ? acceptInvite(result.token, password) : updateUser({ password });
      void save.then(() => logout().catch(() => undefined)).then(() => {
        setResult(null); setPassword(""); setMessage("Password saved. You can now sign in.");
      }).catch(problem => setError(problem instanceof Error ? problem.message : "Unable to save the password."))
        .finally(() => setBusy(false));
    }}>
      <h2>{invite ? "Accept your invitation" : "Reset your password"}</h2>
      <label>New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" className="button primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
    </form>;
  }

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!message) return null;
  return <p className="card auth-note" role="status">{message} <Link to="/login">Resident sign-in</Link> · <Link to="/admin/login">Official sign-in</Link></p>;
}
