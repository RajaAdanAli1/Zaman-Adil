import mongoose from "mongoose";
import { Article, Comment, Contributor, Message, Project, Publication, Trash, TRASH_DAYS } from "./models.js";

export const TRASH_MODELS = {
  publication: Publication,
  article: Article,
  project: Project,
  comment: Comment,
  contributor: Contributor,
  message: Message,
};

function labelFor(kind, doc) {
  const text = doc.title || doc.name || doc.subject || doc.body || "";
  const label = String(text).replace(/\s+/g, " ").trim();
  if (kind === "comment" && doc.name && doc.body) {
    return `${doc.name}: ${String(doc.body).replace(/\s+/g, " ").trim()}`.slice(0, 300);
  }
  if (kind === "article" && doc.kind) return `${label} (${doc.kind === "review" ? "review" : "opinion"})`.slice(0, 300);
  return label.slice(0, 300);
}

// Copies the record into Trash, then removes it. The copy is written first,
// so a failure between the two steps can leave a duplicate but never a loss.
export async function moveToTrash(kind, id) {
  const Model = TRASH_MODELS[kind];
  const _id = new mongoose.Types.ObjectId(String(id));
  const raw = await Model.collection.findOne({ _id });
  if (!raw) return null;
  const entry = await Trash.create({ kind, itemId: raw._id, label: labelFor(kind, raw), data: raw });
  await Model.collection.deleteOne({ _id });
  return entry;
}

export function trashView(entry) {
  const doc = entry.toObject ? entry.toObject() : entry;
  const deletedAt = doc.deletedAt ? new Date(doc.deletedAt) : new Date();
  return {
    _id: doc._id,
    kind: doc.kind,
    itemId: doc.itemId,
    label: doc.label,
    deletedAt,
    purgeAt: new Date(deletedAt.getTime() + TRASH_DAYS * 24 * 60 * 60 * 1000),
  };
}

// Puts the original record back with its original id. Returns an error string
// when another record has taken its slug in the meantime.
export async function restoreFromTrash(entry) {
  const Model = TRASH_MODELS[entry.kind];
  if (!Model) return { error: "This item can no longer be restored." };
  const raw = await Trash.collection.findOne({ _id: entry._id });
  try {
    await Model.collection.insertOne(raw.data);
  } catch (error) {
    if (error?.code === 11000) {
      const exists = await Model.collection.findOne({ _id: raw.data._id }, { projection: { _id: 1 } });
      if (!exists) {
        return { error: "Another item now uses the same address (slug). Rename or remove it, then restore this one." };
      }
      // Already back (for example a double click). Treat as restored.
    } else {
      throw error;
    }
  }
  await Trash.deleteOne({ _id: entry._id });
  return { ok: true };
}
