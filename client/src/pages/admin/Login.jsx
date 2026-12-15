import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../api";

export function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setBusy(true);
    setError("");
    try {
      await api("/api/admin/login", {
        method: "POST",
        body: { username: data.get("username"), password: data.get("password") },
      });
      navigate("/admin");
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <div className="login-wrap">
      <form className="login-card contact-form" onSubmit={submit}>
        <img className="login-seal" src="/media/logo.jpg" alt="" />
        <p className="kicker">Private</p>
        <h1>Research desk</h1>
        <p className="support">Sign in to manage publications, writing and enquiries.</p>
        {error && <p className="notice error" role="alert">{error}</p>}
        <label className="field">Username<input name="username" required autoComplete="username" /></label>
        <label className="field">Password<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="btn solid" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}

export function ForcePassword({ onChanged }) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function logout() {
    await api("/api/admin/logout", { method: "POST" });
    navigate("/admin/login");
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.target);
    const password = String(data.get("password") || "");
    const confirm = String(data.get("confirm") || "");
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    try {
      await api("/api/admin/password", { method: "POST", body: { password } });
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <div className="login-wrap">
      <form className="login-card contact-form" onSubmit={submit}>
        <img className="login-seal" src="/media/logo.jpg" alt="" />
        <p className="kicker">Required</p>
        <h1>Set a new password</h1>
        <p className="support">This desk is still using a temporary password. Choose a private one before the archive opens.</p>
        {error && <p className="notice error" role="alert">{error}</p>}
        <label className="field">New password<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
        <label className="field">Confirm password<input name="confirm" type="password" required minLength={10} autoComplete="new-password" /></label>
        <div className="actions">
          <button className="btn solid" type="submit">Save and continue</button>
          <button className="btn line" type="button" onClick={logout}>Sign out</button>
        </div>
      </form>
    </div>
  );
}
