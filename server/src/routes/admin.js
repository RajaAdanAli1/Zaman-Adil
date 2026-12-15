import express, { Router } from "express";
import bcrypt from "bcryptjs";
import { Article, Comment, approvedComment, Contributor, Media, Message, Pageview, Project, Publication, Trash, User } from "../models.js";
import { moveToTrash, restoreFromTrash, trashView } from "../trash.js";
import { forgetImage, MAX_IMAGE_BYTES, mediaView, storeImage, uploadUrl } from "../media.js";
import { clearSession, requireAdmin, revokeSession, setSession, signSession, verifyPassword, COOKIE } from "../auth.js";
import { clearLimit, limitStatus, recordLimit } from "../limit.js";
import { clientAddress, hashAddress } from "../security.js";
import { mailFromAddress, sendDeskReply } from "../mail.js";
import { articleFrom, contributorFrom, objectId, projectFrom, publicationFrom, replyFrom } from "../validate.js";

const router = Router();
const LOGIN_WINDOW = 10 * 60 * 1000;

function requireDesk(req, res, next) {
  requireAdmin(req, res, () => {
    if (!req.adminUser || req.adminUser.mustChangePassword !== false) {
      return res.status(403).json({ error: "Set a new password before using the desk." });
    }
    return next();
  });
}

function messageView(doc, { includeBody = false } = {}) {
  if (!doc) return null;
  const item = doc.toObject ? doc.toObject() : doc;
  return {
    _id: item._id,
    name: item.name,
    email: item.email,
    organisation: item.organisation || "",
    country: item.country || "",
    enquiry: item.enquiry,
    subject: item.subject,
    ...(includeBody ? { message: item.message } : {}),
    isRead: Boolean(item.isRead),
    replies: Array.isArray(item.replies) ? item.replies : [],
    createdAt: item.createdAt,
  };
}

router.post("/login", async (req, res, next) => {
  try {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!username || !password) return res.status(400).json({ error: "Enter a username and password." });
    if (username.length > 80 || password.length > 200) {
      return res.status(401).json({ error: "Those credentials were not recognised." });
    }
    const ipHash = hashAddress(clientAddress(req));
    const ipKey = `login:ip:${ipHash}`;
    const userKey = `login:user:${ipHash}:${username.toLowerCase()}`;
    const ipStatus = limitStatus(ipKey, { limit: 30, windowMs: LOGIN_WINDOW });
    const userStatus = limitStatus(userKey, { limit: 8, windowMs: LOGIN_WINDOW });
    if (ipStatus.limited || userStatus.limited) {
      res.setHeader("Retry-After", String((ipStatus.retryAfter || userStatus.retryAfter)));
      return res.status(429).json({ error: "Too many sign-in attempts. Wait a few minutes and try again." });
    }
    const user = await User.findOne({ username });
    const recognised = user && await bcrypt.compare(password, user.passwordHash);
    if (!recognised) {
      if (!user) await verifyPassword(password, "");
      recordLimit(ipKey, { windowMs: LOGIN_WINDOW });
      recordLimit(userKey, { windowMs: LOGIN_WINDOW });
      return res.status(401).json({ error: "Those credentials were not recognised." });
    }
    clearLimit(ipKey);
    clearLimit(userKey);
    user.sessionVersion = (user.sessionVersion || 0) + 1;
    await user.save();
    setSession(res, signSession(user));
    res.json({ username: user.username, mustChangePassword: user.mustChangePassword !== false });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    await revokeSession(req.cookies?.[COOKIE]);
    clearSession(res);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAdmin, async (req, res, next) => {
  try {
    res.json({
      username: req.adminUser.username,
      mustChangePassword: req.adminUser.mustChangePassword !== false,
    });
  } catch (error) {
    next(error);
  }
});

const missingLink = {
  $and: [
    { $or: [{ url: "" }, { url: null }, { url: { $exists: false } }] },
    { $or: [{ doi: "" }, { doi: null }, { doi: { $exists: false } }] },
    { $or: [{ pdf: "" }, { pdf: null }, { pdf: { $exists: false } }] },
  ],
};

router.get("/stats", requireDesk, async (_req, res, next) => {
  try {
    const [publications, reviews, opinions, projects, comments, pendingComments, unread, views, messages, pages, missing, recent] = await Promise.all([
      Publication.countDocuments(),
      Article.countDocuments({ kind: "review" }),
      Article.countDocuments({ kind: "opinion" }),
      Project.countDocuments(),
      Comment.countDocuments(approvedComment),
      Comment.countDocuments({ approved: false }),
      Message.countDocuments({ isRead: false }),
      Pageview.aggregate([{ $group: { _id: null, total: { $sum: "$views" } } }]),
      Message.find().sort({ createdAt: -1 }).limit(5).select("name email enquiry subject isRead createdAt"),
      Pageview.aggregate([
        { $group: { _id: "$path", views: { $sum: "$views" } } },
        { $sort: { views: -1 } },
        { $limit: 5 },
      ]),
      Publication.find(missingLink).sort({ year: -1 }).limit(5).select("title year"),
      Publication.find().sort({ updatedAt: -1 }).limit(4).select("title year featured"),
    ]);
    res.json({
      publications,
      reviews,
      opinions,
      projects,
      comments,
      pendingComments,
      unread,
      views: views[0]?.total || 0,
      messages: messages.map((item) => messageView(item)),
      pages: pages.map((page) => ({ path: page._id, views: page.views })),
      missing,
      recent,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/publications", requireDesk, async (_req, res, next) => {
  try {
    res.json(await Publication.find().sort({ year: -1, title: 1 }).limit(2000));
  } catch (error) {
    next(error);
  }
});

router.post("/publications", requireDesk, async (req, res, next) => {
  try {
    const parsed = publicationFrom(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Publication.create(parsed.value);
    res.status(201).json(item);
  } catch (error) {
    next(error);
  }
});

router.put("/publications/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const parsed = publicationFrom(req.body, { partial: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Publication.findByIdAndUpdate(id, parsed.value, { returnDocument: "after", runValidators: true });
    if (!item) return res.status(404).json({ error: "Publication not found." });
    res.json(item);
  } catch (error) {
    next(error);
  }
});

router.delete("/publications/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await moveToTrash("publication", id);
    if (!entry) return res.status(404).json({ error: "Publication not found." });
    res.json({ ok: true, trashId: entry._id });
  } catch (error) {
    next(error);
  }
});

router.get("/articles", requireDesk, async (_req, res, next) => {
  try {
    res.json(await Article.find().sort({ date: -1 }).limit(2000));
  } catch (error) {
    next(error);
  }
});

router.post("/articles", requireDesk, async (req, res, next) => {
  try {
    const parsed = articleFrom(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Article.create(parsed.value);
    res.status(201).json(item);
  } catch (error) {
    next(error);
  }
});

router.put("/articles/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const parsed = articleFrom(req.body, { partial: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Article.findByIdAndUpdate(id, parsed.value, { returnDocument: "after", runValidators: true });
    if (!item) return res.status(404).json({ error: "Article not found." });
    res.json(item);
  } catch (error) {
    next(error);
  }
});

router.delete("/articles/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await moveToTrash("article", id);
    if (!entry) return res.status(404).json({ error: "Article not found." });
    res.json({ ok: true, trashId: entry._id });
  } catch (error) {
    next(error);
  }
});

router.get("/projects", requireDesk, async (_req, res, next) => {
  try {
    res.json(await Project.find().sort({ sortOrder: 1, updatedAt: -1 }).limit(2000));
  } catch (error) {
    next(error);
  }
});

router.post("/projects", requireDesk, async (req, res, next) => {
  try {
    const parsed = projectFrom(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Project.create(parsed.value);
    res.status(201).json(item);
  } catch (error) {
    next(error);
  }
});

router.put("/projects/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const parsed = projectFrom(req.body, { partial: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Project.findByIdAndUpdate(id, parsed.value, { returnDocument: "after", runValidators: true });
    if (!item) return res.status(404).json({ error: "Project not found." });
    res.json(item);
  } catch (error) {
    next(error);
  }
});

router.delete("/projects/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await moveToTrash("project", id);
    if (!entry) return res.status(404).json({ error: "Project not found." });
    res.json({ ok: true, trashId: entry._id });
  } catch (error) {
    next(error);
  }
});

function commentView(item) {
  const doc = item.toObject ? item.toObject() : item;
  return {
    _id: doc._id,
    name: doc.name,
    email: doc.email || "",
    body: doc.body,
    reply: doc.reply || "",
    repliedAt: doc.repliedAt || null,
    repliedBy: doc.repliedBy || "",
    articleSlug: doc.articleSlug,
    articleKind: doc.articleKind,
    approved: doc.approved !== false,
    createdAt: doc.createdAt,
  };
}

router.get("/comments", requireDesk, async (_req, res, next) => {
  try {
    const items = await Comment.find().sort({ createdAt: -1 }).limit(1000).select("-ipHash");
    res.json(items.map(commentView));
  } catch (error) {
    next(error);
  }
});

router.patch("/comments/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    if (typeof req.body?.approved !== "boolean") {
      return res.status(400).json({ error: "Say whether the comment is approved." });
    }
    const item = await Comment.findByIdAndUpdate(id, { approved: req.body.approved }, { returnDocument: "after" }).select("-ipHash");
    if (!item) return res.status(404).json({ error: "Comment not found." });
    res.json(commentView(item));
  } catch (error) {
    next(error);
  }
});

router.post("/comments/:id/reply", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const parsed = replyFrom(req.body, { max: 2000, label: "The reply" });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Comment.findById(id).select("-ipHash");
    if (!item) return res.status(404).json({ error: "Comment not found." });
    item.reply = parsed.value;
    item.repliedAt = new Date();
    item.repliedBy = "Dr. Adil Zaman";
    // Replying publishes the conversation, so it approves the comment too.
    item.approved = true;
    await item.save();
    if (item.email) {
      try {
        await sendDeskReply({
          to: item.email,
          subject: `Re: your comment on zamanadil.com`,
          text: [
            `Dear ${item.name},`,
            "",
            parsed.value,
            "",
            "—",
            "Dr. Adil Zaman",
            mailFromAddress(),
            "https://zamanadil.com",
          ].join("\n"),
          inReplyToSubject: "your comment on zamanadil.com",
        });
      } catch {
        // Public reply is saved even if email delivery is unavailable.
      }
    }
    res.json(commentView(item));
  } catch (error) {
    next(error);
  }
});

router.delete("/comments/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await moveToTrash("comment", id);
    if (!entry) return res.status(404).json({ error: "Comment not found." });
    res.json({ ok: true, trashId: entry._id });
  } catch (error) {
    next(error);
  }
});

router.get("/contributors", requireDesk, async (_req, res, next) => {
  try {
    res.json(await Contributor.find().sort({ sortOrder: 1, name: 1 }).limit(2000));
  } catch (error) {
    next(error);
  }
});

router.post("/contributors", requireDesk, async (req, res, next) => {
  try {
    const parsed = contributorFrom(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Contributor.create(parsed.value);
    res.status(201).json(item);
  } catch (error) {
    next(error);
  }
});

router.put("/contributors/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const parsed = contributorFrom(req.body, { partial: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Contributor.findByIdAndUpdate(id, parsed.value, { returnDocument: "after", runValidators: true });
    if (!item) return res.status(404).json({ error: "Contributor not found." });
    res.json(item);
  } catch (error) {
    next(error);
  }
});

router.delete("/contributors/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await moveToTrash("contributor", id);
    if (!entry) return res.status(404).json({ error: "Contributor not found." });
    res.json({ ok: true, trashId: entry._id });
  } catch (error) {
    next(error);
  }
});

const rawImage = express.raw({ type: () => true, limit: MAX_IMAGE_BYTES });

function uploadName(req) {
  const raw = req.get("x-file-name") || "";
  try {
    return decodeURIComponent(raw).replace(/[\u0000-\u001f]/g, "").slice(0, 200);
  } catch {
    return "";
  }
}

async function mediaUsage(url) {
  const [articles, contributors] = await Promise.all([
    Article.find({ $or: [{ image: url }, { authorImage: url }] }).select("title").limit(20).lean(),
    Contributor.find({ image: url }).select("name").limit(20).lean(),
  ]);
  return [...articles.map((item) => item.title), ...contributors.map((item) => item.name)];
}

router.get("/media", requireDesk, async (_req, res, next) => {
  try {
    const items = await Media.find().sort({ createdAt: -1 }).limit(500).lean();
    res.json(items.map(mediaView));
  } catch (error) {
    next(error);
  }
});

// The body is the image bytes. Content-Type is ignored: the file is identified by its bytes.
router.post("/media", requireDesk, (req, res, next) => {
  rawImage(req, res, (error) => {
    if (error?.type === "entity.too.large") return res.status(413).json({ error: "Images must be 5 MB or smaller." });
    return next(error);
  });
}, async (req, res, next) => {
  try {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const stored = await storeImage(body, { originalName: uploadName(req) });
    if (stored.error) return res.status(400).json({ error: stored.error });
    res.status(stored.reused ? 200 : 201).json(mediaView(stored.doc));
  } catch (error) {
    next(error);
  }
});

router.delete("/media/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const item = await Media.findById(id);
    if (!item) return res.status(404).json({ error: "Image not found." });
    const usedBy = await mediaUsage(uploadUrl(item.name));
    if (usedBy.length) {
      return res.status(409).json({ error: `This image is still used by: ${usedBy.slice(0, 5).join(", ")}${usedBy.length > 5 ? "…" : ""}. Change those first.`, usedBy });
    }
    await item.deleteOne();
    forgetImage(item.name);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get("/messages", requireDesk, async (_req, res, next) => {
  try {
    const items = await Message.find().sort({ createdAt: -1 }).limit(1000).select("-ipHash");
    res.json(items.map((item) => messageView(item, { includeBody: true })));
  } catch (error) {
    next(error);
  }
});

router.patch("/messages/:id/read", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const item = await Message.findByIdAndUpdate(id, { isRead: true }, { returnDocument: "after" }).select("-ipHash");
    if (!item) return res.status(404).json({ error: "Message not found." });
    res.json(messageView(item, { includeBody: true }));
  } catch (error) {
    next(error);
  }
});

router.post("/messages/:id/reply", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const parsed = replyFrom(req.body, { max: 5000, label: "The reply" });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const item = await Message.findById(id).select("-ipHash");
    if (!item) return res.status(404).json({ error: "Message not found." });
    const delivery = await sendDeskReply({
      to: item.email,
      subject: `Re: ${item.subject}`,
      text: [
        `Dear ${item.name},`,
        "",
        parsed.value,
        "",
        "—",
        "Dr. Adil Zaman",
        mailFromAddress(),
        "https://zamanadil.com",
      ].join("\n"),
      inReplyToSubject: item.subject,
    });
    item.replies = [
      ...(item.replies || []),
      { body: parsed.value, from: delivery.from || mailFromAddress(), sentAt: new Date() },
    ];
    item.isRead = true;
    await item.save();
    res.json(messageView(item, { includeBody: true }));
  } catch (error) {
    if (error?.message && !error.status) {
      return res.status(400).json({ error: error.message });
    }
    next(error);
  }
});

router.delete("/messages/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await moveToTrash("message", id);
    if (!entry) return res.status(404).json({ error: "Message not found." });
    res.json({ ok: true, trashId: entry._id });
  } catch (error) {
    next(error);
  }
});

router.post("/password", requireAdmin, async (req, res, next) => {
  try {
    const nextPassword = typeof req.body?.password === "string" ? req.body.password : "";
    const current = typeof req.body?.current === "string" ? req.body.current : "";
    if (nextPassword.trim().length < 10 || nextPassword.length > 200) {
      return res.status(400).json({ error: "Use at least 10 characters." });
    }
    const user = await User.findById(req.admin.id);
    if (!user) return res.status(401).json({ error: "Sign in required." });
    if (!user.mustChangePassword) {
      if (!current || !(await bcrypt.compare(current, user.passwordHash))) {
        return res.status(400).json({ error: "The current password is not correct." });
      }
    }
    if (await bcrypt.compare(nextPassword, user.passwordHash)) {
      return res.status(400).json({ error: "Choose a password different from the current one." });
    }
    user.passwordHash = await bcrypt.hash(nextPassword, 12);
    user.mustChangePassword = false;
    user.sessionVersion = (user.sessionVersion || 0) + 1;
    await user.save();
    setSession(res, signSession(user));
    res.json({ ok: true, mustChangePassword: false });
  } catch (error) {
    next(error);
  }
});

router.post("/username", requireDesk, async (req, res, next) => {
  try {
    const nextName = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const current = typeof req.body?.current === "string" ? req.body.current : "";
    if (!/^[A-Za-z0-9._-]{3,80}$/.test(nextName)) {
      return res.status(400).json({ error: "Use 3 to 80 letters, numbers, dots, dashes or underscores." });
    }
    const user = await User.findById(req.admin.id);
    if (!user) return res.status(401).json({ error: "Sign in required." });
    if (!current || !(await bcrypt.compare(current, user.passwordHash))) {
      return res.status(400).json({ error: "The current password is not correct." });
    }
    if (nextName === user.username) return res.status(400).json({ error: "That is already your username." });
    if (await User.exists({ username: nextName, _id: { $ne: user._id } })) {
      return res.status(409).json({ error: "That username is taken." });
    }
    user.username = nextName;
    user.sessionVersion = (user.sessionVersion || 0) + 1;
    await user.save();
    setSession(res, signSession(user));
    res.json({ ok: true, username: user.username });
  } catch (error) {
    next(error);
  }
});

router.get("/trash", requireDesk, async (_req, res, next) => {
  try {
    const items = await Trash.find().sort({ deletedAt: -1 }).limit(1000).select("-data");
    res.json(items.map(trashView));
  } catch (error) {
    next(error);
  }
});

router.post("/trash/:id/restore", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await Trash.findById(id).select("-data");
    if (!entry) return res.status(404).json({ error: "That item is no longer in the trash." });
    const restored = await restoreFromTrash(entry);
    if (restored.error) return res.status(409).json({ error: restored.error });
    res.json({ ok: true, kind: entry.kind, itemId: entry.itemId });
  } catch (error) {
    next(error);
  }
});

router.delete("/trash/:id", requireDesk, async (req, res, next) => {
  try {
    const id = objectId(req.params.id);
    if (!id) return res.status(400).json({ error: "That record could not be found." });
    const entry = await Trash.findByIdAndDelete(id).select("-data");
    if (!entry) return res.status(404).json({ error: "That item is no longer in the trash." });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.delete("/trash", requireDesk, async (_req, res, next) => {
  try {
    const result = await Trash.deleteMany({});
    res.json({ ok: true, deleted: result.deletedCount || 0 });
  } catch (error) {
    next(error);
  }
});

export default router;
