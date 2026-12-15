import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { api } from "../../api";
import { safeHref } from "../../../../shared/links.js";

export function CommentsAdmin() {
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
