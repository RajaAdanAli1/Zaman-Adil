import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { api } from "../../api";
import { contentFrom, contentTo } from "../../articleText";
import { safeHref } from "../../../../shared/links.js";
import { REVIEW_CATEGORIES, OPINION_CATEGORIES, editionDraft, withEdition, languageBadge, useFormAnchor, ImageField } from "./shared";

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

export function ArticlesAdmin() {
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
