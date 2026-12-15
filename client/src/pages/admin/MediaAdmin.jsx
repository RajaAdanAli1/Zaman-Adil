import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { IMAGE_TYPES, formatBytes, uploadImage } from "./shared";

export function MediaAdmin() {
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
