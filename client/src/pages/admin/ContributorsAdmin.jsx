import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { api } from "../../api";
import { safeHref } from "../../../../shared/links.js";
import { clean, useFormAnchor, ImageField } from "./shared";

const blankContributor = {
  name: "", role: "Contributor", bio: "", image: "", email: "", affiliation: "", website: "", slug: "", sortOrder: 0, published: true,
};

export function ContributorsAdmin() {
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
