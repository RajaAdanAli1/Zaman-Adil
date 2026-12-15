import { useEffect, useState } from "react";
import { api } from "../../api";

export function Password() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    const data = new FormData(event.target);
    const password = String(data.get("password") || "");
    if (password !== String(data.get("confirm") || "")) {
      setError("The two new passwords do not match.");
      return;
    }
    try {
      await api("/api/admin/password", {
        method: "POST",
        body: { current: data.get("current"), password },
      });
      setStatus("Password updated. Use it the next time you sign in.");
      event.target.reset();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <>
    <form className="admin-form desk-panel desk-narrow" onSubmit={submit}>
      <header className="desk-head">
        <p className="kicker">Security</p>
        <h1>Password</h1>
        <p>Use at least 10 characters. This replaces the password used to open the desk.</p>
      </header>
      {status && <p className="notice">{status}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <label className="field">Current password<input name="current" type="password" required autoComplete="current-password" /></label>
      <label className="field">New password<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
      <label className="field">Confirm new password<input name="confirm" type="password" required minLength={10} autoComplete="new-password" /></label>
      <button className="btn solid" type="submit">Update password</button>
    </form>
    <Username />
    </>
  );
}

export function Username() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    api("/api/admin/me").then((data) => setName(data.username || "")).catch(() => {});
  }, []);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    const data = new FormData(event.target);
    try {
      const saved = await api("/api/admin/username", {
        method: "POST",
        body: { username: String(data.get("username") || "").trim(), current: data.get("current") },
      });
      setName(saved.username);
      setStatus(`Username changed to ${saved.username}. Use it the next time you sign in.`);
      event.target.reset();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <form className="admin-form desk-panel desk-narrow" onSubmit={submit}>
      <header className="desk-head">
        <h2>Username</h2>
        <p>{name ? <>You sign in as <strong>{name}</strong>. </> : null}Use 3 to 80 letters, numbers, dots, dashes or underscores.</p>
      </header>
      {status && <p className="notice">{status}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <label className="field">New username<input name="username" required minLength={3} maxLength={80} pattern="[A-Za-z0-9._\-]+" autoComplete="username" /></label>
      <label className="field">Current password<input name="current" type="password" required autoComplete="current-password" /></label>
      <button className="btn solid" type="submit">Change username</button>
    </form>
  );
}
