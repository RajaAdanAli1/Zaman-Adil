import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";

export function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api("/api/admin/stats").then(setData).catch((err) => setError(err.message));
  }, []);
  if (error) return <p className="notice error">{error}</p>;
  if (!data) return <p className="note">Opening the desk…</p>;
  const cards = [
    ["/admin/publications", "Publications", data.publications],
    ["/admin/projects", "Current projects", data.projects],
    ["/admin/articles", "Research reviews", data.reviews],
    ["/admin/articles", "Opinion and blogs", data.opinions],
    ["/admin/comments", "Comments awaiting review", data.pendingComments || 0],
    ["/admin/comments", "Published comments", data.comments],
    ["/admin/messages", "Unread messages", data.unread],
  ];
  return (
    <>
      <header className="desk-head">
        <p className="kicker">Overview</p>
        <h1>Dashboard</h1>
        <p>{data.views} recorded page views. Use the cards to open each part of the archive.</p>
      </header>
      <div className="stat-grid">
        {cards.map(([href, label, value]) => (
          <Link className="stat stat-link" to={href} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </Link>
        ))}
      </div>
      <div className="desk-split">
        <section className="desk-panel">
          <div className="split">
            <h2>Recent enquiries</h2>
            <Link className="text-link" to="/admin/messages">Inbox</Link>
          </div>
          {data.messages.length === 0 ? <p className="note">No enquiries yet.</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>From</th><th>Subject</th></tr></thead>
                <tbody>
                  {data.messages.map((message) => (
                    <tr key={message._id}>
                      <td className="col-fit" data-label="Date">{String(message.createdAt).slice(0, 10)}</td>
                      <td data-label="From">{message.name} {message.isRead ? "" : <span className="badge">New</span>}</td>
                      <td data-label="Subject"><Link to="/admin/messages">{message.subject}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <div className="desk-stack">
          <section className="desk-panel">
            <div className="split">
              <h2>Needs a record</h2>
              <Link className="text-link" to="/admin/publications">Archive</Link>
            </div>
            {data.missing.length === 0 ? <p className="note">Every publication has a DOI, journal link, or PDF.</p> : (
              <ul className="desk-list">
                {data.missing.map((item) => (
                  <li key={item._id}><span>{item.year}</span> {item.title}</li>
                ))}
              </ul>
            )}
          </section>
          <section className="desk-panel">
            <h2>Recently edited</h2>
            <ul className="desk-list">
              {data.recent.map((item) => (
                <li key={item._id}><span>{item.year}</span> {item.title}</li>
              ))}
            </ul>
          </section>
          <section className="desk-panel">
            <h2>Most visited</h2>
            {data.pages.length === 0 ? <p className="note">Page counts appear after the public site is used.</p> : (
              <ul className="desk-list">
                {data.pages.map((page) => (
                  <li key={page.path}><span>{page.views}</span> {page.path}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
