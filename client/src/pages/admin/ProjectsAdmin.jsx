import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "../../api";
import { clean, useFormAnchor } from "./shared";

const blankProject = { title: "", description: "", sortOrder: 0, published: true };

export function ProjectsAdmin() {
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
