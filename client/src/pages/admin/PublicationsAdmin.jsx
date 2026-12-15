import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "../../api";
import { PUBLICATION_TYPES } from "../../../../shared/catalog.js";
import { doiUrl, safeHref } from "../../../../shared/links.js";
import { editionDraft, withEdition, languageBadge, useFormAnchor } from "./shared";

const blankPublication = {
  title: "", authors: "", year: new Date().getFullYear(), venue: "", type: "Journal Article",
  volume: "", issue: "", pages: "", doi: "", url: "", pdf: "", summary: "", featured: false, slug: "", sortOrder: 100,
  lang: "en",
};

export function PublicationsAdmin() {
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
