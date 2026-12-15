import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { contentFrom, contentTo } from "../../articleText";
import { otherLang } from "../../../../shared/reading.js";
import { safeHref } from "../../../../shared/links.js";

export const REVIEW_CATEGORIES = ["Elections", "Electoral Integrity", "Voting Behaviour", "Political Participation", "Democracy", "Political Institutions", "Pakistan", "South Asia", "Research Methods"];

export const OPINION_CATEGORIES = ["Politics", "Society", "Economy", "International Affairs", "Pakistan", "South Asia", "Culture", "Geography"];

export function clean(body) {
  const next = { ...body };
  delete next._id;
  delete next.__v;
  delete next.createdAt;
  delete next.updatedAt;
  delete next.paragraphsText;
  delete next.contentText;
  return next;
}

export function editionDraft(item) {
  const alt = item?.alt || {};
  return {
    altTitle: alt.title || "",
    altSubtitle: alt.subtitle || "",
    altCitation: alt.citation || "",
    altSummary: alt.summary || "",
    altText: contentFrom(alt),
  };
}

export function withEdition(draft, { article }) {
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

export function languageBadge(item) {
  const primary = item.lang === "ur" ? "UR" : "EN";
  const secondary = item.alt?.title ? (item.alt.lang === "ur" ? "UR" : "EN") : "";
  if (primary === "EN" && !secondary) return null;
  return <span className="badge">{secondary ? `${primary} · ${secondary}` : primary}</span>;
}

export function useFormAnchor(error) {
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

export const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif,image/avif";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function uploadImage(file) {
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

export function ImageField({ label, value, onChange, placeholder, full = false }) {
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
