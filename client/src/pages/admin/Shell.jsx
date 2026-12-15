import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../../api";
import { ForcePassword } from "./Login";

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

export function Guard() {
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
