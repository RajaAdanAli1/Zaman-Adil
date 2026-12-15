import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "../../api";

export function Messages() {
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
