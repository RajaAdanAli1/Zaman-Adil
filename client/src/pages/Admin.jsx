import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { api } from "../api";
import { contentFrom, contentTo } from "../articleText";
import { otherLang } from "../../../shared/reading.js";
import { ReadingProvider } from "../reading";
import { applyRobots } from "../seo";
import { PUBLICATION_TYPES } from "../../../shared/catalog.js";
import { doiUrl, safeHref } from "../../../shared/links.js";

const REVIEW_CATEGORIES = ["Elections", "Electoral Integrity", "Voting Behaviour", "Political Participation", "Democracy", "Political Institutions", "Pakistan", "South Asia", "Research Methods"];
const OPINION_CATEGORIES = ["Politics", "Society", "Economy", "International Affairs", "Pakistan", "South Asia", "Culture", "Geography"];

function clean(body) {
  const next = { ...body };
  delete next._id;
  delete next.__v;
  delete next.createdAt;
  delete next.updatedAt;
  delete next.paragraphsText;
  delete next.contentText;
  return next;
}

function editionDraft(item) {
  const alt = item?.alt || {};
  return {
    altTitle: alt.title || "",
    altSubtitle: alt.subtitle || "",
    altCitation: alt.citation || "",
    altSummary: alt.summary || "",
    altText: contentFrom(alt),
  };
}

function withEdition(draft, { article }) {
  const primary = draft.lang === "ur" ? "ur" : "en";
  const parsed = article ? contentTo(draft.altText || "") : { paragraphs: [], sections: [] };
  const title = String(draft.altTitle || "").trim();
  const body = clean({
    ...draft,
    lang: primary,
    alt: {
      lang: title ? otherLang(primary) : "",
      title,
      subtitle: draft.altSubtitle || "",
      summary: draft.altSummary || "",
      citation: draft.altCitation || "",
      paragraphs: parsed.paragraphs,
      sections: parsed.sections,
    },
  });
  delete body.altTitle;
  delete body.altSubtitle;
  delete body.altCitation;
  delete body.altSummary;
  delete body.altText;
  return body;
}

function languageBadge(item) {
  const primary = item.lang === "ur" ? "UR" : "EN";
  const secondary = item.alt?.title ? (item.alt.lang === "ur" ? "UR" : "EN") : "";
  if (primary === "EN" && !secondary) return null;
  return <span className="badge">{secondary ? `${primary} · ${secondary}` : primary}</span>;
}

function useFormAnchor(error) {
  const formRef = useRef(null);
  const noticeRef = useRef(null);
  const [token, setToken] = useState(0);
  useEffect(() => {
    if (!token) return;
    formRef.current?.scrollIntoView({ block: "start" });
  }, [token]);
  useEffect(() => {
    if (!error) return;
    noticeRef.current?.focus();
    noticeRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  return { formRef, noticeRef, markOpened: () => setToken((value) => value + 1) };
}

const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif,image/avif";
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function uploadImage(file) {
  if (!file) throw new Error("Choose an image file to upload.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`That file is ${formatBytes(file.size)}. Images must be 5 MB or smaller.`);
  return api("/api/admin/media", {
    method: "POST",
    body: file,
    headers: { "X-File-Name": encodeURIComponent(file.name || "") },
  });
}

function isLegacyImage(value) {
  return /hostingersite\.com/i.test(String(value || ""));
}

// A path field with an Upload button and a preview. Uploading fills the path.
function ImageField({ label, value, onChange, placeholder, full = false }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preview = safeHref(value || "");

  async function pick(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const saved = await uploadImage(file);
      onChange(saved.url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={full ? "field full image-field" : "field image-field"}>
      <label>{label}
        <input value={value || ""} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      </label>
      <div className="image-field-row">
        {preview ? <img className="image-field-preview" src={preview} alt="" width="64" height="64" loading="lazy" decoding="async" /> : null}
        <button className="btn line" type="button" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? "Uploading…" : "Upload image"}
        </button>
        <input ref={inputRef} type="file" accept={IMAGE_TYPES} hidden onChange={pick} />
        {value ? <button className="text-link" type="button" onClick={() => onChange("")}>Clear</button> : null}
      </div>
      {isLegacyImage(value) && <small className="image-field-warn">This image is on the old WordPress host. Upload a copy so it keeps working.</small>}
      {error && <small className="image-field-error" role="alert">{error}</small>}
    </div>
  );
}

function MediaAdmin() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  function load() {
    api("/api/admin/media").then(setItems).catch((err) => setError(err.message));
  }
  useEffect(load, []);

  async function pick(event) {
    const files = [...(event.target.files || [])];
    event.target.value = "";
    if (!files.length) return;
    setError("");
    setStatus("");
    setBusy(true);
    const failed = [];
    for (const file of files) {
      try {
        await uploadImage(file);
      } catch (err) {
        failed.push(`${file.name}: ${err.message}`);
      }
    }
    setBusy(false);
    if (failed.length) setError(failed.join(" "));
    else setStatus(files.length === 1 ? "Image uploaded." : `${files.length} images uploaded.`);
    load();
  }

  async function copy(url) {
    const full = `${window.location.origin}${url}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatus(`Copied ${url}`);
    } catch {
      window.prompt("Copy this image path", full);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete ${item.originalName || item.name}? Pages that still use it will show a broken image.`)) return;
    setError("");
    setStatus("");
    try {
      await api(`/api/admin/media/${item._id}`, { method: "DELETE" });
      setStatus("Image deleted.");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Library</p>
          <h1>Images</h1>
          <p>Upload JPEG, PNG, WebP, GIF or AVIF files up to 5 MB. Images are stored with the site database, so they survive redeploys. Use the path in any image field.</p>
        </div>
        <button className="btn solid" type="button" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? "Uploading…" : "Upload images"}</button>
        <input ref={inputRef} type="file" accept={IMAGE_TYPES} multiple hidden onChange={pick} />
      </header>
      {status && <p className="notice" role="status">{status}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Image</th><th>Path</th><th>Size</th><th>Added</th><th /></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item._id}>
                <td className="col-fit" data-label="Image"><img className="image-field-preview" src={item.url} alt="" width="64" height="64" loading="lazy" decoding="async" /></td>
                <td data-label="Path">
                  <code>{item.url}</code>
                  {(item.originalName || item.source) && <small className="note media-origin">{item.originalName || item.source}</small>}
                </td>
                <td className="col-fit" data-label="Size">{formatBytes(item.size)}</td>
                <td className="col-fit" data-label="Added">{String(item.createdAt || "").slice(0, 10)}</td>
                <td className="col-fit actions" data-label="Actions">
                  <button type="button" onClick={() => copy(item.url)}>Copy path</button>
                  <button type="button" onClick={() => remove(item)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <p className="note">No uploaded images yet.</p>}
      </div>
    </>
  );
}

function Shell() {
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [pending, setPending] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const menuBtnRef = useRef(null);
  const sideRef = useRef(null);
  useEffect(() => {
    api("/api/admin/stats").then((data) => {
      setUnread(data.unread || 0);
      setPending(data.pendingComments || 0);
    }).catch(() => {});
  }, [location.pathname]);
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    document.body.classList.toggle("overlay-open", menuOpen);
    return () => document.body.classList.remove("overlay-open");
  }, [menuOpen]);
  useEffect(() => {
    const side = sideRef.current;
    if (!side) return undefined;
    const media = window.matchMedia("(max-width: 900px)");
    function sync() {
      const hidden = media.matches && !menuOpen;
      side.inert = hidden;
      side.toggleAttribute("aria-hidden", hidden);
    }
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const frame = window.requestAnimationFrame(() => {
      sideRef.current?.querySelector("a")?.focus();
    });
    function onKey(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !window.matchMedia("(max-width: 900px)").matches) return;
      const side = sideRef.current;
      if (!side) return;
      const nodes = [...side.querySelectorAll("a, button, input, select, textarea")].filter((node) => !node.disabled);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function showToast(next) {
    window.clearTimeout(toastTimer.current);
    setToast(next);
    if (next && !next.error) toastTimer.current = window.setTimeout(() => setToast(null), 12000);
  }

  // Deletes move records to Trash, so they run without a confirm dialog and
  // offer Undo instead. Resolves true when the item left the list.
  async function trash(url, label, reload) {
    try {
      const result = await api(url, { method: "DELETE" });
      showToast({ label, trashId: result?.trashId || "", reload });
      await reload?.();
      return true;
    } catch (err) {
      showToast({ error: err.message || "That could not be deleted." });
      return false;
    }
  }

  async function undo() {
    if (!toast?.trashId) return;
    const { trashId, reload, label } = toast;
    try {
      await api(`/api/admin/trash/${trashId}/restore`, { method: "POST" });
      showToast({ label, restored: true });
      await reload?.();
    } catch (err) {
      showToast({ error: err.message || "That could not be restored." });
    }
  }

  async function logout() {
    await api("/api/admin/logout", { method: "POST" });
    navigate("/admin/login");
  }
  return (
    <div className={menuOpen ? "desk desk-open" : "desk"}>
      <div className="desk-bar">
        <button
          ref={menuBtnRef}
          className="menu-btn"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="desk-nav"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((value) => !value)}
        >
          <span className="menu-bars" aria-hidden="true"><span /><span /><span /></span>
        </button>
        <strong>Research desk</strong>
      </div>
      {menuOpen && <button className="desk-scrim" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <aside className="desk-side" id="desk-nav" ref={sideRef}>
        <div className="desk-brand">
          <img src="/media/logo.jpg" alt="" />
          <div>
            <strong>Research desk</strong>
            <small>Dr. Adil Zaman</small>
          </div>
        </div>
        <nav className="desk-nav" aria-label="Desk" onClick={() => setMenuOpen(false)}>
          <NavLink to="/admin" end>Overview</NavLink>
          <NavLink to="/admin/publications">Publications</NavLink>
          <NavLink to="/admin/projects">Current Projects</NavLink>
          <NavLink to="/admin/articles">Writing</NavLink>
          <NavLink to="/admin/contributors">Contributors</NavLink>
          <NavLink to="/admin/media">Images</NavLink>
          <NavLink to="/admin/comments">
            Comments {pending > 0 && <em className="nav-count" title="Awaiting review">{pending}</em>}
          </NavLink>
          <NavLink to="/admin/messages">
            Messages {unread > 0 && <em className="nav-count">{unread}</em>}
          </NavLink>
          <NavLink to="/admin/trash">Trash</NavLink>
          <NavLink to="/admin/password">Sign-in details</NavLink>
        </nav>
        <div className="desk-foot">
          <Link to="/">View public site</Link>
          <button type="button" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <div className="desk-main"><Outlet context={{ trash }} /></div>
      <div className="desk-toast-region" role="status" aria-live="polite">
        {toast && (
          <div className={toast.error ? "desk-toast is-error" : "desk-toast"}>
            <span>
              {toast.error
                ? toast.error
                : toast.restored
                  ? `${toast.label} restored.`
                  : `${toast.label} moved to Trash.`}
            </span>
            {toast.trashId && !toast.restored && <button type="button" onClick={undo}>Undo</button>}
            {!toast.error && !toast.restored && <Link to="/admin/trash" onClick={() => showToast(null)}>Open Trash</Link>}
            <button type="button" className="desk-toast-close" aria-label="Dismiss" onClick={() => showToast(null)}>×</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Guard() {
  const [user, setUser] = useState(undefined);
  const navigate = useNavigate();
  useEffect(() => {
    api("/api/admin/me").then(setUser).catch(() => setUser(null));
  }, []);
  useEffect(() => {
    if (user === null) navigate("/admin/login", { replace: true });
  }, [user, navigate]);
  if (!user) return null;
  if (user.mustChangePassword) {
    return <ForcePassword onChanged={() => setUser({ ...user, mustChangePassword: false })} />;
  }
  return <Shell />;
}

function Login() {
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

function ForcePassword({ onChanged }) {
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

function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api("/api/admin/stats").then(setData).catch((err) => setError(err.message));
  }, []);
  if (error) return <p className="notice error">{error}</p>;
  if (!data) return <p className="note">Opening the desk…</p>;
  const cards = [
    ["/admin/publications", "Publications", data.publications],
    ["/admin/projects", "Current projects", data.projects],
    ["/admin/articles", "Research reviews", data.reviews],
    ["/admin/articles", "Opinion and blogs", data.opinions],
    ["/admin/comments", "Comments awaiting review", data.pendingComments || 0],
    ["/admin/comments", "Published comments", data.comments],
    ["/admin/messages", "Unread messages", data.unread],
  ];
  return (
    <>
      <header className="desk-head">
        <p className="kicker">Overview</p>
        <h1>Dashboard</h1>
        <p>{data.views} recorded page views. Use the cards to open each part of the archive.</p>
      </header>
      <div className="stat-grid">
        {cards.map(([href, label, value]) => (
          <Link className="stat stat-link" to={href} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </Link>
        ))}
      </div>
      <div className="desk-split">
        <section className="desk-panel">
          <div className="split">
            <h2>Recent enquiries</h2>
            <Link className="text-link" to="/admin/messages">Inbox</Link>
          </div>
          {data.messages.length === 0 ? <p className="note">No enquiries yet.</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>From</th><th>Subject</th></tr></thead>
                <tbody>
                  {data.messages.map((message) => (
                    <tr key={message._id}>
                      <td className="col-fit" data-label="Date">{String(message.createdAt).slice(0, 10)}</td>
                      <td data-label="From">{message.name} {message.isRead ? "" : <span className="badge">New</span>}</td>
                      <td data-label="Subject"><Link to="/admin/messages">{message.subject}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <div className="desk-stack">
          <section className="desk-panel">
            <div className="split">
              <h2>Needs a record</h2>
              <Link className="text-link" to="/admin/publications">Archive</Link>
            </div>
            {data.missing.length === 0 ? <p className="note">Every publication has a DOI, journal link, or PDF.</p> : (
              <ul className="desk-list">
                {data.missing.map((item) => (
                  <li key={item._id}><span>{item.year}</span> {item.title}</li>
                ))}
              </ul>
            )}
          </section>
          <section className="desk-panel">
            <h2>Recently edited</h2>
            <ul className="desk-list">
              {data.recent.map((item) => (
                <li key={item._id}><span>{item.year}</span> {item.title}</li>
              ))}
            </ul>
          </section>
          <section className="desk-panel">
            <h2>Most visited</h2>
            {data.pages.length === 0 ? <p className="note">Page counts appear after the public site is used.</p> : (
              <ul className="desk-list">
                {data.pages.map((page) => (
                  <li key={page.path}><span>{page.views}</span> {page.path}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

const blankPublication = {
  title: "", authors: "", year: new Date().getFullYear(), venue: "", type: "Journal Article",
  volume: "", issue: "", pages: "", doi: "", url: "", pdf: "", summary: "", featured: false, slug: "", sortOrder: 100,
  lang: "en",
};

function PublicationsAdmin() {
  const { trash } = useOutletContext();
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { formRef, noticeRef, markOpened } = useFormAnchor(error);

  function load() { api("/api/admin/publications").then(setItems); }
  useEffect(load, []);

  const visible = useMemo(() => items.filter((item) => {
    if (type && item.type !== type) return false;
    const linked = item.url || item.doi || item.pdf;
    if (onlyMissing && linked) return false;
    const haystack = `${item.title} ${item.alt?.title || ""} ${item.authors} ${item.venue} ${item.year}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  }), [items, query, type, onlyMissing]);

  function field(name) {
    return (event) => {
      const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      setDraft((current) => ({ ...current, [name]: value }));
    };
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const body = withEdition({ ...draft, year: Number(draft.year), sortOrder: Number(draft.sortOrder) || 0 }, { article: false });
    try {
      if (draft._id) await api(`/api/admin/publications/${draft._id}`, { method: "PUT", body });
      else await api("/api/admin/publications", { method: "POST", body });
      setDraft(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    await trash(`/api/admin/publications/${id}`, "Publication", load);
  }

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Archive</p>
          <h1>Publications</h1>
          <p>{visible.length} of {items.length} records</p>
        </div>
        <button className="btn solid" type="button" onClick={() => { setDraft({ ...blankPublication }); markOpened(); }}>New publication</button>
      </header>
      <div className="desk-tools">
        <input aria-label="Search publications" placeholder="Search title, author, journal" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Publication type" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">All types</option>
          {PUBLICATION_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} /> Missing a link</label>
      </div>
      {draft && (
        <form ref={formRef} className="admin-form desk-panel" onSubmit={save}>
          {error && <p ref={noticeRef} tabIndex={-1} className="notice error" role="alert">{error}</p>}
          <div className="fields">
            <label className="field full">Title<input required value={draft.title} onChange={field("title")} lang={draft.lang === "ur" ? "ur" : "en"} dir={draft.lang === "ur" ? "rtl" : "ltr"} className={draft.lang === "ur" ? "urdu-field" : undefined} /></label>
            <label className="field">Authors<input required value={draft.authors} onChange={field("authors")} /></label>
            <label className="field">Year<input required type="number" value={draft.year} onChange={field("year")} /></label>
            <label className="field">Journal or publisher<input value={draft.venue || ""} onChange={field("venue")} /></label>
            <label className="field">Type
              <select value={draft.type} onChange={field("type")}>
                {PUBLICATION_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="field">Volume<input value={draft.volume || ""} onChange={field("volume")} /></label>
            <label className="field">Issue<input value={draft.issue || ""} onChange={field("issue")} /></label>
            <label className="field">Pages<input value={draft.pages || ""} onChange={field("pages")} /></label>
            <label className="field">DOI<input value={draft.doi || ""} onChange={field("doi")} placeholder="10.xxxx/…" /></label>
            <label className="field full">Publisher URL<input value={draft.url || ""} onChange={field("url")} /></label>
            <label className="field full">PDF URL<input value={draft.pdf || ""} onChange={field("pdf")} /></label>
            <label className="field">URL slug<input value={draft.slug || ""} onChange={field("slug")} placeholder="Generated from the title if empty" /></label>
            <label className="field">Sort order<input type="number" value={draft.sortOrder ?? 100} onChange={field("sortOrder")} /></label>
            <label className="field full">Summary<textarea value={draft.summary || ""} onChange={field("summary")} lang={draft.lang === "ur" ? "ur" : "en"} dir={draft.lang === "ur" ? "rtl" : "ltr"} className={draft.lang === "ur" ? "urdu-field" : undefined} /></label>
            <label className="field">Language of this record
              <select value={draft.lang || "en"} onChange={field("lang")}>
                <option value="en">English</option>
                <option value="ur">Urdu</option>
              </select>
            </label>
            <p className="field full note">Readers can switch between English and Urdu on the publication, review and opinion pages. Leave the other title blank when this record is in one language only.</p>
            <label className="field full">{draft.lang === "ur" ? "English title" : "Urdu title"}
              <input value={draft.altTitle || ""} onChange={field("altTitle")} lang={draft.lang === "ur" ? "en" : "ur"} dir={draft.lang === "ur" ? "ltr" : "rtl"} className={draft.lang === "ur" ? undefined : "urdu-field"} />
            </label>
            <label className="field full">{draft.lang === "ur" ? "English summary" : "Urdu summary"}
              <textarea value={draft.altSummary || ""} onChange={field("altSummary")} lang={draft.lang === "ur" ? "en" : "ur"} dir={draft.lang === "ur" ? "ltr" : "rtl"} className={draft.lang === "ur" ? undefined : "urdu-field"} />
            </label>
            <label className="check full"><input type="checkbox" checked={!!draft.featured} onChange={field("featured")} /> Featured on the homepage</label>
          </div>
          <div className="actions">
            <button className="btn solid" type="submit" disabled={busy}>{busy ? "Saving…" : "Save publication"}</button>
            <button className="btn line" type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Year</th><th>Title</th><th>Record</th><th></th></tr></thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item._id}>
                <td className="col-fit" data-label="Year">{item.year}</td>
                <td data-label="Title">
                  {item.title}
                  {item.featured && <span className="badge">Featured</span>}
                  {languageBadge(item)}
                  <small className="row-meta">{item.venue}</small>
                </td>
                <td className="col-fit" data-label="Record">{item.url || item.doi || item.pdf ? <span className="badge ok">Verified</span> : <span className="badge warn">Missing link</span>}</td>
                <td className="row-actions" data-label="Actions">
                  {(() => {
                    const href = doiUrl(item.doi) || safeHref(item.url);
                    return href ? <a href={href} target="_blank" rel="noopener noreferrer">Open</a> : null;
                  })()}
                  <button className="text-link" type="button" onClick={() => { setDraft({ ...item, ...editionDraft(item) }); markOpened(); }}>Edit</button>
                  <button className="danger" type="button" onClick={() => remove(item._id)}>Delete</button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td className="table-empty" colSpan={4}>No publications match this view.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

const blankArticle = {
  kind: "review", lang: "en", author: "Dr. Adil Zaman", authorImage: "", contributorSlug: "",
  contentText: "", published: true,
  title: "", date: "", category: "", subtitle: "", image: "", imageAlt: "", citation: "", doi: "", slug: "",
  seoTitle: "", metaDescription: "", focusKeyphrase: "", secondaryKeywordsText: "", tagsText: "",
};

function listText(value) {
  return Array.isArray(value) ? value.join(", ") : String(value || "");
}

function listFrom(text) {
  return String(text || "")
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function ArticlesAdmin() {
  const { trash } = useOutletContext();
  const [items, setItems] = useState([]);
  const [contributors, setContributors] = useState([]);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const { formRef, noticeRef, markOpened } = useFormAnchor(error);
  function load() {
    api("/api/admin/articles").then(setItems);
    api("/api/admin/contributors").then(setContributors).catch(() => setContributors([]));
  }
  useEffect(load, []);

  const visible = useMemo(() => items.filter((item) => {
    if (kind && item.kind !== kind) return false;
    return `${item.title} ${item.alt?.title || ""} ${item.category} ${listText(item.tags)}`.toLowerCase().includes(query.trim().toLowerCase());
  }), [items, kind, query]);

  function setValue(name) {
    return (value) => setDraft((current) => ({ ...current, [name]: value }));
  }

  function field(name) {
    return (event) => {
      const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      setDraft((current) => ({ ...current, [name]: value }));
    };
  }

  function applyContributor(event) {
    const slug = event.target.value;
    const person = contributors.find((item) => item.slug === slug);
    setDraft((current) => ({
      ...current,
      contributorSlug: slug,
      author: person?.name || current.author,
      authorImage: person?.image || current.authorImage,
    }));
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const body = withEdition({
      ...draft,
      ...contentTo(draft.contentText),
      published: draft.published !== false,
      tags: listFrom(draft.tagsText),
      secondaryKeywords: listFrom(draft.secondaryKeywordsText),
    }, { article: true });
    delete body.tagsText;
    delete body.secondaryKeywordsText;
    try {
      if (draft._id) await api(`/api/admin/articles/${draft._id}`, { method: "PUT", body });
      else await api("/api/admin/articles", { method: "POST", body });
      setDraft(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (await trash(`/api/admin/articles/${id}`, "Article", load) && draft?._id === id) setDraft(null);
  }

  const categories = draft?.kind === "opinion" ? OPINION_CATEGORIES : REVIEW_CATEGORIES;

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Writing</p>
          <h1>Reviews and opinion</h1>
          <p>{visible.length} pieces</p>
        </div>
        <button className="btn solid" type="button" onClick={() => { setDraft({ ...blankArticle, date: new Date().toISOString().slice(0, 10) }); markOpened(); }}>New piece</button>
      </header>
      <div className="desk-tools">
        <input aria-label="Search writing" placeholder="Search title or category" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Kind of writing" value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">Reviews and opinion</option>
          <option value="review">Research reviews</option>
          <option value="opinion">Opinion and blogs</option>
        </select>
      </div>
      {draft && (
        <form ref={formRef} className="admin-form desk-panel" onSubmit={save}>
          {error && <p ref={noticeRef} tabIndex={-1} className="notice error" role="alert">{error}</p>}
          <div className="fields">
            <label className="field full">Title<input required value={draft.title || ""} onChange={field("title")} lang={draft.lang === "ur" ? "ur" : "en"} dir={draft.lang === "ur" ? "rtl" : "ltr"} className={draft.lang === "ur" ? "urdu-field" : undefined} /></label>
            <label className="field">Kind
              <select value={draft.kind} onChange={field("kind")}>
                <option value="review">Research review</option>
                <option value="opinion">Opinion</option>
              </select>
            </label>
            <label className="field">Date<input required type="date" value={String(draft.date || "").slice(0, 10)} onChange={field("date")} /></label>
            <label className="field">Category
              <input list="article-categories" value={draft.category || ""} onChange={field("category")} />
              <datalist id="article-categories">{categories.map((item) => <option key={item} value={item} />)}</datalist>
            </label>
            <label className="field">Language
              <select value={draft.lang || "en"} onChange={field("lang")}>
                <option value="en">English</option>
                <option value="ur">Urdu</option>
              </select>
            </label>
            <label className="field">Contributor
              <select value={draft.contributorSlug || ""} onChange={applyContributor}>
                <option value="">Dr. Adil Zaman / custom author</option>
                {contributors.map((item) => <option key={item._id} value={item.slug}>{item.name}</option>)}
              </select>
            </label>
            <label className="field">Author<input value={draft.author || ""} onChange={field("author")} /></label>
            <ImageField label="Author picture path" value={draft.authorImage} onChange={setValue("authorImage")} placeholder="/media/author.jpg" />
            <label className="field">URL slug<input value={draft.slug || ""} onChange={field("slug")} placeholder="Generated from the title if empty" /></label>
            <ImageField full label="Image path" value={draft.image} onChange={setValue("image")} placeholder="/media/example.jpg" />
            <label className="field full">Image description<input value={draft.imageAlt || ""} onChange={field("imageAlt")} /></label>
            <label className="field full">Citation<input value={draft.citation || ""} onChange={field("citation")} /></label>
            <label className="field">DOI<input value={draft.doi || ""} onChange={field("doi")} /></label>
            <p className="field full note">Search / SEO fields for this piece. Tags and secondary keywords are comma-separated.</p>
            <label className="field full">SEO title<input value={draft.seoTitle || ""} onChange={field("seoTitle")} maxLength={70} placeholder="Optional browser and search title" /></label>
            <label className="field full">Meta description<textarea value={draft.metaDescription || ""} onChange={field("metaDescription")} rows={3} maxLength={320} placeholder="Optional search snippet" /></label>
            <label className="field">Focus keyphrase<input value={draft.focusKeyphrase || ""} onChange={field("focusKeyphrase")} /></label>
            <label className="field">Secondary keywords<input value={draft.secondaryKeywordsText || ""} onChange={field("secondaryKeywordsText")} placeholder="keyword one, keyword two" /></label>
            <label className="field full">Tags<input value={draft.tagsText || ""} onChange={field("tagsText")} placeholder="elections, Pakistan, voting" /></label>
            <label className="field full">Text
              <textarea value={draft.contentText || ""} onChange={field("contentText")} lang={draft.lang === "ur" ? "ur" : "en"} dir={draft.lang === "ur" ? "rtl" : "ltr"} className={draft.lang === "ur" ? "urdu-field" : undefined} placeholder="Paragraphs separated by a blank line. Start a line with ## to add a heading." />
            </label>
            <p className="field full note">Add the other reading language for this review or opinion. Leave its title blank if the piece exists in one language only.</p>
            <label className="field full">{draft.lang === "ur" ? "English title" : "Urdu title"}
              <input value={draft.altTitle || ""} onChange={field("altTitle")} lang={draft.lang === "ur" ? "en" : "ur"} dir={draft.lang === "ur" ? "ltr" : "rtl"} className={draft.lang === "ur" ? undefined : "urdu-field"} />
            </label>
            <label className="field full">{draft.lang === "ur" ? "English text" : "Urdu text"}
              <textarea value={draft.altText || ""} onChange={field("altText")} lang={draft.lang === "ur" ? "en" : "ur"} dir={draft.lang === "ur" ? "ltr" : "rtl"} className={draft.lang === "ur" ? undefined : "urdu-field"} placeholder="Paragraphs separated by a blank line. Start a line with ## to add a heading." />
            </label>
            <label className="field full">{draft.lang === "ur" ? "English citation" : "Urdu citation"}
              <input value={draft.altCitation || ""} onChange={field("altCitation")} lang={draft.lang === "ur" ? "en" : "ur"} dir={draft.lang === "ur" ? "ltr" : "rtl"} className={draft.lang === "ur" ? undefined : "urdu-field"} />
            </label>
            <label className="check full"><input type="checkbox" checked={draft.published !== false} onChange={field("published")} /> Published on the public site</label>
          </div>
          <div className="actions">
            <button className="btn solid" type="submit" disabled={busy}>{busy ? "Saving…" : "Save piece"}</button>
            <button className="btn line" type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Date</th><th>Kind</th><th>Title</th><th></th></tr></thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item._id}>
                <td className="col-fit" data-label="Date">{String(item.date).slice(0, 10)}</td>
                <td className="col-fit" data-label="Kind">{item.kind === "review" ? "Review" : "Opinion"} {item.published === false && <span className="badge warn">Draft</span>}</td>
                <td data-label="Title">{item.title} {languageBadge(item)}<small className="row-meta">{item.category}</small></td>
                <td className="row-actions" data-label="Actions">
                  {safeHref(item.kind === "review" ? `/research-reviews/${item.slug}` : `/opinion-blogs/${item.slug}`) && (
                    <Link to={safeHref(item.kind === "review" ? `/research-reviews/${item.slug}` : `/opinion-blogs/${item.slug}`)}>View</Link>
                  )}
                  <button className="text-link" type="button" onClick={() => {
                    setDraft({
                      ...item,
                      ...editionDraft(item),
                      contentText: contentFrom(item),
                      tagsText: listText(item.tags),
                      secondaryKeywordsText: listText(item.secondaryKeywords),
                    });
                    markOpened();
                  }}>Edit</button>
                  <button className="danger" type="button" onClick={() => remove(item._id)}>Delete</button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td className="table-empty" colSpan={4}>No pieces match this view.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

const blankProject = { title: "", description: "", sortOrder: 0, published: true };

function ProjectsAdmin() {
  const { trash } = useOutletContext();
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { formRef, noticeRef, markOpened } = useFormAnchor(error);

  function load() { api("/api/admin/projects").then(setItems); }
  useEffect(load, []);

  function field(name) {
    return (event) => {
      const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      setDraft((current) => ({ ...current, [name]: value }));
    };
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const body = clean({
      ...draft,
      sortOrder: Number(draft.sortOrder) || 0,
    });
    try {
      if (draft._id) await api(`/api/admin/projects/${draft._id}`, { method: "PUT", body });
      else await api("/api/admin/projects", { method: "POST", body });
      setDraft(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (await trash(`/api/admin/projects/${id}`, "Project", load) && draft?._id === id) setDraft(null);
  }

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Archive</p>
          <h1>Current Projects</h1>
          <p>Each project needs a title and a short description. Published items appear after Publications on the public site.</p>
        </div>
        <button className="btn solid" type="button" onClick={() => { setDraft({ ...blankProject }); markOpened(); }}>New project</button>
      </header>
      {draft && (
        <form className="admin-form desk-panel" ref={formRef} onSubmit={save}>
          {error && <p className="notice error" role="alert" tabIndex={-1} ref={noticeRef}>{error}</p>}
          <div className="fields">
            <label className="field full">Title<input value={draft.title} onChange={field("title")} required maxLength={200} /></label>
            <label className="field full">Description<textarea value={draft.description} onChange={field("description")} required rows={6} maxLength={5000} /></label>
            <label className="field">Sort order<input type="number" min={0} value={draft.sortOrder} onChange={field("sortOrder")} /></label>
            <label className="check"><input type="checkbox" checked={Boolean(draft.published)} onChange={field("published")} /> Published</label>
          </div>
          <div className="actions">
            <button className="btn solid" type="submit" disabled={busy}>{busy ? "Saving…" : "Save project"}</button>
            <button className="btn line" type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Title</th><th>Description</th><th>Order</th><th /></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item._id}>
                <td data-label="Title">{item.title} {item.published === false && <span className="badge warn">Draft</span>}</td>
                <td data-label="Description">{String(item.description || "").slice(0, 140)}{String(item.description || "").length > 140 ? "…" : ""}</td>
                <td className="col-fit" data-label="Order">{item.sortOrder || 0}</td>
                <td className="col-fit actions" data-label="Actions">
                  <button type="button" onClick={() => { setDraft({ ...item }); markOpened(); }}>Edit</button>
                  <button type="button" onClick={() => remove(item._id)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <p className="note">No projects yet. Add the first title and description.</p>}
      </div>
    </>
  );
}

const blankContributor = {
  name: "", role: "Contributor", bio: "", image: "", email: "", affiliation: "", website: "", slug: "", sortOrder: 0, published: true,
};

function ContributorsAdmin() {
  const { trash } = useOutletContext();
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { formRef, noticeRef, markOpened } = useFormAnchor(error);

  function load() { api("/api/admin/contributors").then(setItems); }
  useEffect(load, []);

  function setValue(name) {
    return (value) => setDraft((current) => ({ ...current, [name]: value }));
  }

  function field(name) {
    return (event) => {
      const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      setDraft((current) => ({ ...current, [name]: value }));
    };
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const body = clean({
      ...draft,
      sortOrder: Number(draft.sortOrder) || 0,
    });
    try {
      if (draft._id) await api(`/api/admin/contributors/${draft._id}`, { method: "PUT", body });
      else await api("/api/admin/contributors", { method: "POST", body });
      setDraft(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (await trash(`/api/admin/contributors/${id}`, "Contributor profile", load) && draft?._id === id) setDraft(null);
  }

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Writing</p>
          <h1>Contributors</h1>
          <p>Profiles shown on the public Contributors page and available when publishing articles.</p>
        </div>
        <button className="btn solid" type="button" onClick={() => { setDraft({ ...blankContributor }); markOpened(); }}>New contributor</button>
      </header>
      {draft && (
        <form className="admin-form desk-panel" ref={formRef} onSubmit={save}>
          {error && <p className="notice error" role="alert" tabIndex={-1} ref={noticeRef}>{error}</p>}
          <div className="fields">
            <label className="field">Name<input required value={draft.name || ""} onChange={field("name")} maxLength={120} /></label>
            <label className="field">Role<input value={draft.role || ""} onChange={field("role")} maxLength={120} /></label>
            <label className="field">Affiliation<input value={draft.affiliation || ""} onChange={field("affiliation")} maxLength={200} /></label>
            <label className="field">Email<input type="email" value={draft.email || ""} onChange={field("email")} maxLength={180} /></label>
            <label className="field">URL slug<input value={draft.slug || ""} onChange={field("slug")} placeholder="Generated from the name if empty" /></label>
            <label className="field">Sort order<input type="number" min={0} value={draft.sortOrder ?? 0} onChange={field("sortOrder")} /></label>
            <ImageField full label="Picture path" value={draft.image} onChange={setValue("image")} placeholder="/media/contributor.jpg" />
            <label className="field full">Website<input value={draft.website || ""} onChange={field("website")} placeholder="https://" /></label>
            <label className="field full">Biography<textarea value={draft.bio || ""} onChange={field("bio")} rows={5} maxLength={2000} /></label>
            <label className="check"><input type="checkbox" checked={draft.published !== false} onChange={field("published")} /> Published</label>
          </div>
          <div className="actions">
            <button className="btn solid" type="submit" disabled={busy}>{busy ? "Saving…" : "Save contributor"}</button>
            <button className="btn line" type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Affiliation</th><th /></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item._id}>
                <td data-label="Name">{item.name} {item.published === false && <span className="badge warn">Draft</span>}</td>
                <td data-label="Role">{item.role}</td>
                <td data-label="Affiliation">{item.affiliation || "—"}</td>
                <td className="col-fit actions" data-label="Actions">
                  {safeHref(`/contributors/${item.slug}`) && <Link to={safeHref(`/contributors/${item.slug}`)}>View</Link>}
                  <button type="button" onClick={() => { setDraft({ ...item }); markOpened(); }}>Edit</button>
                  <button type="button" onClick={() => remove(item._id)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <p className="note">No contributor profiles yet.</p>}
      </div>
    </>
  );
}

function CommentsAdmin() {
  const { trash } = useOutletContext();
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState("pending");
  const [replyFor, setReplyFor] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState(null);
  function load() {
    return api("/api/admin/comments")
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch((err) => { setItems([]); setError(err.message); });
  }
  useEffect(() => { load(); }, []);

  const all = items || [];
  const pendingCount = all.filter((item) => !item.approved).length;
  const visible = all.filter((item) => (filter === "pending" ? !item.approved : filter === "approved" ? item.approved : true));

  async function setApproved(item, approved) {
    setWorking(item._id);
    setError("");
    try {
      const saved = await api(`/api/admin/comments/${item._id}`, { method: "PATCH", body: { approved } });
      setItems((list) => list.map((entry) => (entry._id === saved._id ? saved : entry)));
    } catch (err) {
      setError(err.message);
    } finally {
      setWorking(null);
    }
  }

  async function remove(id) {
    if (await trash(`/api/admin/comments/${id}`, "Comment", load) && replyFor === id) {
      setReplyFor(null);
      setReplyText("");
    }
  }

  async function sendReply(event) {
    event.preventDefault();
    if (!replyFor || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/admin/comments/${replyFor}/reply`, { method: "POST", body: { reply: replyText } });
      setReplyFor(null);
      setReplyText("");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const empty = {
    pending: "No comments are waiting for review.",
    approved: "No published comments yet.",
    all: "No comments yet.",
  };

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Writing</p>
          <h1>Comments</h1>
          <p>New comments stay hidden until you approve them. Replying also approves a comment; if the reader left an email and SMTP is configured, the reply is emailed from zamanuog@gmail.com.</p>
        </div>
        <div className="desk-tools" role="group" aria-label="Show comments">
          <button type="button" className={filter === "pending" ? "is-on" : ""} aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>
            Awaiting review{pendingCount > 0 ? ` (${pendingCount})` : ""}
          </button>
          <button type="button" className={filter === "approved" ? "is-on" : ""} aria-pressed={filter === "approved"} onClick={() => setFilter("approved")}>Published</button>
          <button type="button" className={filter === "all" ? "is-on" : ""} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
        </div>
      </header>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Date</th><th>From</th><th>On</th><th>Comment</th><th /></tr></thead>
          <tbody>
            {visible.map((item) => {
              const href = item.articleKind === "review"
                ? `/research-reviews/${item.articleSlug}`
                : `/opinion-blogs/${item.articleSlug}`;
              return (
                <tr key={item._id}>
                  <td className="col-fit" data-label="Date">
                    {String(item.createdAt).slice(0, 10)}
                    <br /><span className={item.approved ? "note" : "badge"}>{item.approved ? "Published" : "Awaiting review"}</span>
                  </td>
                  <td data-label="From">
                    <strong>{item.name}</strong>
                    {item.email ? <><br /><a href={`mailto:${item.email}`}>{item.email}</a></> : null}
                  </td>
                  <td data-label="On">
                    {safeHref(href) ? <Link to={safeHref(href)}>{item.articleSlug}</Link> : item.articleSlug}
                    <br /><span className="note">{item.articleKind === "review" ? "Review" : "Opinion"}</span>
                  </td>
                  <td data-label="Comment">
                    <p>{item.body}</p>
                    {item.reply && (
                      <p className="comment-reply-preview"><strong>Reply:</strong> {item.reply}</p>
                    )}
                    {replyFor === item._id && (
                      <form className="inline-reply" onSubmit={sendReply}>
                        <textarea required rows={4} maxLength={2000} value={replyText} onChange={(event) => setReplyText(event.target.value)} placeholder="Write the public reply" />
                        <div className="actions">
                          <button className="btn solid" type="submit" disabled={busy}>{busy ? "Saving…" : item.approved ? "Post reply" : "Approve and reply"}</button>
                          <button className="btn line" type="button" onClick={() => { setReplyFor(null); setReplyText(""); }}>Cancel</button>
                        </div>
                      </form>
                    )}
                  </td>
                  <td className="col-fit actions" data-label="Actions">
                    {item.approved ? (
                      <button type="button" disabled={working === item._id} onClick={() => setApproved(item, false)}>Unpublish</button>
                    ) : (
                      <button type="button" disabled={working === item._id} onClick={() => setApproved(item, true)}>Approve</button>
                    )}
                    <button type="button" onClick={() => { setReplyFor(item._id); setReplyText(item.reply || ""); setError(""); }}>
                      {item.reply ? "Edit reply" : "Reply"}
                    </button>
                    <button type="button" onClick={() => remove(item._id)}>Delete</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {items === null && <p className="note">Loading comments…</p>}
        {items !== null && visible.length === 0 && <p className="note">{empty[filter]}</p>}
      </div>
    </>
  );
}

const TRASH_KINDS = {
  publication: ["Publication"],
  article: ["Article"],
  project: ["Project"],
  comment: ["Comment"],
  contributor: ["Contributor"],
  message: ["Enquiry"],
};

function TrashAdmin() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(null);
  function load() {
    return api("/api/admin/trash")
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch((err) => { setItems([]); setError(err.message); });
  }
  useEffect(() => { load(); }, []);

  async function run(id, action) {
    setWorking(id);
    setError("");
    setNotice("");
    try {
      await action();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setWorking(null);
    }
  }

  function restore(item) {
    const [label] = TRASH_KINDS[item.kind] || ["Item"];
    return run(item._id, async () => {
      await api(`/api/admin/trash/${item._id}/restore`, { method: "POST" });
      setNotice(`${label} restored.`);
    });
  }

  function destroy(item) {
    if (!window.confirm("Delete this permanently? It cannot be restored afterwards.")) return;
    run(item._id, () => api(`/api/admin/trash/${item._id}`, { method: "DELETE" }));
  }

  function emptyTrash() {
    if (!window.confirm(`Permanently delete all ${items.length} items in the trash? This cannot be undone.`)) return;
    run("all", () => api("/api/admin/trash", { method: "DELETE" }));
  }

  const list = items || [];
  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Archive</p>
          <h1>Trash</h1>
          <p>Deleted items stay here for 30 days and can be restored with everything they had. After that they are removed for good.</p>
        </div>
        {list.length > 0 && (
          <div className="desk-tools">
            <button type="button" className="danger" disabled={working === "all"} onClick={emptyTrash}>Empty trash</button>
          </div>
        )}
      </header>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="table-wrap desk-panel">
        <table>
          <thead><tr><th>Deleted</th><th>Type</th><th>Item</th><th>Removed for good</th><th /></tr></thead>
          <tbody>
            {list.map((item) => (
              <tr key={item._id}>
                <td className="col-fit" data-label="Deleted">{String(item.deletedAt).slice(0, 10)}</td>
                <td className="col-fit" data-label="Type">{(TRASH_KINDS[item.kind] || [item.kind])[0]}</td>
                <td data-label="Item">{item.label || <span className="note">Untitled</span>}</td>
                <td className="col-fit" data-label="Removed for good">{String(item.purgeAt).slice(0, 10)}</td>
                <td className="row-actions" data-label="Actions">
                  <button type="button" disabled={working === item._id} onClick={() => restore(item)}>Restore</button>
                  <button type="button" className="danger" disabled={working === item._id} onClick={() => destroy(item)}>Delete forever</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items === null && <p className="note">Loading the trash…</p>}
        {items !== null && list.length === 0 && <p className="note">The trash is empty.</p>}
      </div>
    </>
  );
}

function Messages() {
  const { trash } = useOutletContext();
  const [items, setItems] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [replyText, setReplyText] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  function load() { return api("/api/admin/messages").then(setItems); }
  useEffect(() => { load(); }, []);
  const visible = items.filter((item) => filter === "all" || !item.isRead);
  const open = items.find((item) => item._id === openId) || null;

  async function read(item) {
    setOpenId(item._id);
    setError("");
    setStatus("");
    setReplyText("");
    if (!item.isRead) {
      await api(`/api/admin/messages/${item._id}/read`, { method: "PATCH" });
      load();
    }
  }
  async function remove(id) {
    if (await trash(`/api/admin/messages/${id}`, "Enquiry", load) && openId === id) setOpenId(null);
  }

  async function sendReply(event) {
    event.preventDefault();
    if (!open || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const updated = await api(`/api/admin/messages/${open._id}/reply`, {
        method: "POST",
        body: { reply: replyText },
      });
      setItems((current) => current.map((item) => (item._id === updated._id ? updated : item)));
      setReplyText("");
      setStatus(`Reply sent from zamanuog@gmail.com to ${open.email}.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="desk-head split">
        <div>
          <p className="kicker">Enquiries</p>
          <h1>Messages</h1>
          <p>{items.filter((item) => !item.isRead).length} unread · replies send from zamanuog@gmail.com</p>
        </div>
        <div className="desk-tools">
          <button type="button" className={filter === "all" ? "is-on" : ""} onClick={() => setFilter("all")}>All</button>
          <button type="button" className={filter === "unread" ? "is-on" : ""} onClick={() => setFilter("unread")}>Unread</button>
        </div>
      </header>
      <div className="inbox">
        <div className="inbox-list">
          {visible.length === 0 && <p className="note">The inbox is clear.</p>}
          {visible.map((item) => (
            <button type="button" key={item._id} className={item._id === openId ? "is-on" : ""} onClick={() => read(item)}>
              <strong>{item.name} {!item.isRead && <span className="badge">New</span>}</strong>
              <span>{item.subject}</span>
              <small>{String(item.createdAt).slice(0, 10)} · {item.enquiry}</small>
            </button>
          ))}
        </div>
        <article className="desk-panel message-card">
          {!open && <p className="note">Select an enquiry to read it.</p>}
          {open && (
            <>
              <p className="kicker">{open.enquiry}</p>
              <h2>{open.subject}</h2>
              <p>{open.name} · <a href={`mailto:${open.email}`}>{open.email}</a></p>
              {(open.organisation || open.country) && <p>{[open.organisation, open.country].filter(Boolean).join(", ")}</p>}
              <p>{open.message}</p>
              {(open.replies || []).length > 0 && (
                <div className="message-replies">
                  <p className="kicker">Sent replies</p>
                  {open.replies.map((reply, index) => (
                    <div className="message-reply" key={`${reply.sentAt}-${index}`}>
                      <small>{String(reply.sentAt || "").slice(0, 16)} · {reply.from || "zamanuog@gmail.com"}</small>
                      <p>{reply.body}</p>
                    </div>
                  ))}
                </div>
              )}
              {status && <p className="notice">{status}</p>}
              {error && <p className="notice error" role="alert">{error}</p>}
              <form className="inline-reply" onSubmit={sendReply}>
                <label className="field">
                  Reply from zamanuog@gmail.com
                  <textarea required rows={6} maxLength={5000} value={replyText} onChange={(event) => setReplyText(event.target.value)} placeholder="Write the reply that will be emailed to the sender" />
                </label>
                <div className="actions">
                  <button className="btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Send reply"}</button>
                  <a className="btn line" href={`mailto:${open.email}?subject=${encodeURIComponent(`Re: ${open.subject}`)}`}>Open mail app</a>
                  <button className="btn line" type="button" onClick={() => remove(open._id)}>Delete</button>
                </div>
              </form>
            </>
          )}
        </article>
      </div>
    </>
  );
}

function Password() {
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

function Username() {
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

export default function Admin() {
  useEffect(() => {
    applyRobots("noindex, nofollow");
  }, []);
  return (
    <ReadingProvider>
    <Routes>
      <Route path="login" element={<Login />} />
      <Route element={<Guard />}>
        <Route index element={<Dashboard />} />
        <Route path="publications" element={<PublicationsAdmin />} />
        <Route path="projects" element={<ProjectsAdmin />} />
        <Route path="articles" element={<ArticlesAdmin />} />
        <Route path="contributors" element={<ContributorsAdmin />} />
        <Route path="media" element={<MediaAdmin />} />
        <Route path="comments" element={<CommentsAdmin />} />
        <Route path="messages" element={<Messages />} />
        <Route path="trash" element={<TrashAdmin />} />
        <Route path="password" element={<Password />} />
      </Route>
    </Routes>
    </ReadingProvider>
  );
}
