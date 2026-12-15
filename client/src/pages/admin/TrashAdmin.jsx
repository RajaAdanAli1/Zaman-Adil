import { useEffect, useState } from "react";
import { api } from "../../api";

const TRASH_KINDS = {
  publication: ["Publication"],
  article: ["Article"],
  project: ["Project"],
  comment: ["Comment"],
  contributor: ["Contributor"],
  message: ["Enquiry"],
};

export function TrashAdmin() {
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
