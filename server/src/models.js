import mongoose from "mongoose";

const sectionSchema = new mongoose.Schema(
  {
    heading: String,
    paragraphs: [String],
  },
  { _id: false }
);

const altSchema = new mongoose.Schema(
  {
    lang: { type: String, default: "" },
    title: { type: String, default: "" },
    subtitle: { type: String, default: "" },
    summary: { type: String, default: "" },
    citation: { type: String, default: "" },
    paragraphs: { type: [String], default: [] },
    sections: { type: [sectionSchema], default: [] },
  },
  { _id: false }
);

const publicationSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    authors: { type: String, required: true },
    year: { type: Number, required: true },
    venue: { type: String, default: "" },
    type: { type: String, default: "Journal Article" },
    volume: { type: String, default: "" },
    issue: { type: String, default: "" },
    pages: { type: String, default: "" },
    doi: { type: String, default: "" },
    url: { type: String, default: "" },
    pdf: { type: String, default: "" },
    summary: { type: String, default: "" },
    featured: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
    lang: { type: String, default: "en" },
    alt: { type: altSchema, default: () => ({}) },
  },
  { timestamps: true }
);
publicationSchema.index({ year: -1, title: 1 });
publicationSchema.index({ featured: 1, year: -1 });

const articleSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["review", "opinion"], required: true },
    title: { type: String, required: true },
    subtitle: { type: String, default: "" },
    date: { type: String, required: true },
    category: { type: String, default: "" },
    image: { type: String, default: "" },
    imageAlt: { type: String, default: "" },
    author: { type: String, default: "Dr. Adil Zaman" },
    authorImage: { type: String, default: "" },
    contributorSlug: { type: String, default: "" },
    seoTitle: { type: String, default: "" },
    metaDescription: { type: String, default: "" },
    focusKeyphrase: { type: String, default: "" },
    secondaryKeywords: { type: [String], default: [] },
    tags: { type: [String], default: [] },
    lang: { type: String, default: "en" },
    citation: { type: String, default: "" },
    doi: { type: String, default: "" },
    paragraphs: { type: [String], default: [] },
    sections: { type: [sectionSchema], default: [] },
    alt: { type: altSchema, default: () => ({}) },
    published: { type: Boolean, default: true },
  },
  { timestamps: true }
);
articleSchema.index({ kind: 1, published: 1, date: -1 });
articleSchema.index({ published: 1, slug: 1 });
articleSchema.index({ tags: 1 });

const messageReplySchema = new mongoose.Schema(
  {
    body: { type: String, required: true, maxlength: 5000 },
    from: { type: String, default: "zamanuog@gmail.com", maxlength: 180 },
    sentAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema({
  name: { type: String, maxlength: 120 },
  email: { type: String, maxlength: 180 },
  organisation: { type: String, default: "", maxlength: 180 },
  country: { type: String, default: "", maxlength: 80 },
  enquiry: { type: String, maxlength: 80 },
  subject: { type: String, maxlength: 180 },
  message: { type: String, maxlength: 5000 },
  ipHash: { type: String, default: "", maxlength: 64 },
  isRead: { type: Boolean, default: false },
  replies: { type: [messageReplySchema], default: [] },
  createdAt: { type: Date, default: Date.now },
});
messageSchema.index({ createdAt: -1 });
messageSchema.index({ isRead: 1, createdAt: -1 });

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, maxlength: 80 },
  passwordHash: { type: String, required: true },
  mustChangePassword: { type: Boolean, default: true },
  sessionVersion: { type: Number, default: 0 },
  // bcrypt hash of the last ADMIN_RESET_PASSWORD applied, so a reset runs once per value.
  resetHash: { type: String, default: "" },
});

const pageviewSchema = new mongoose.Schema({
  path: { type: String, required: true },
  day: { type: String, required: true },
  views: { type: Number, default: 0 },
});
pageviewSchema.index({ path: 1, day: 1 }, { unique: true });

const commentSchema = new mongoose.Schema({
  articleSlug: { type: String, required: true, maxlength: 120 },
  articleKind: { type: String, enum: ["review", "opinion"], required: true },
  name: { type: String, required: true, maxlength: 120 },
  email: { type: String, default: "", maxlength: 180 },
  body: { type: String, required: true, maxlength: 2000 },
  reply: { type: String, default: "", maxlength: 2000 },
  repliedAt: { type: Date, default: null },
  repliedBy: { type: String, default: "", maxlength: 120 },
  ipHash: { type: String, default: "", maxlength: 64 },
  // New comments wait for approval in the desk. Comments saved before
  // moderation existed have no field and count as approved.
  approved: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});
commentSchema.index({ articleSlug: 1, articleKind: 1, createdAt: -1 });
commentSchema.index({ createdAt: -1 });

const projectSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, required: true, maxlength: 5000 },
    sortOrder: { type: Number, default: 0 },
    published: { type: Boolean, default: true },
  },
  { timestamps: true }
);
projectSchema.index({ published: 1, sortOrder: 1, updatedAt: -1 });

const contributorSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true, maxlength: 120 },
    role: { type: String, default: "Contributor", maxlength: 120 },
    bio: { type: String, default: "", maxlength: 2000 },
    image: { type: String, default: "" },
    email: { type: String, default: "", maxlength: 180 },
    affiliation: { type: String, default: "", maxlength: 200 },
    website: { type: String, default: "" },
    published: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);
contributorSchema.index({ published: 1, sortOrder: 1, name: 1 });

export const Publication = mongoose.model("Publication", publicationSchema);
export const Article = mongoose.model("Article", articleSchema);
export const Message = mongoose.model("Message", messageSchema);
export const User = mongoose.model("User", userSchema);
export const Pageview = mongoose.model("Pageview", pageviewSchema);
export const Comment = mongoose.model("Comment", commentSchema);
// Matches approved comments, including ones saved before moderation existed.
export const approvedComment = { approved: { $ne: false } };
export const Project = mongoose.model("Project", projectSchema);
export const Contributor = mongoose.model("Contributor", contributorSchema);

// Uploaded images live in MongoDB so they survive Hostinger redeploys, which
// replace the app folder. Names are content hashes, so a URL never changes meaning.
const mediaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, maxlength: 64 },
    contentType: { type: String, required: true, maxlength: 40 },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
    originalName: { type: String, default: "", maxlength: 200 },
    source: { type: String, default: "", maxlength: 1000 },
  },
  { timestamps: true }
);
mediaSchema.index({ createdAt: -1 });

export const Media = mongoose.model("Media", mediaSchema);

// Desk deletes move the whole record here first, so it can be restored.
// MongoDB removes trash entries automatically after TRASH_DAYS.
export const TRASH_DAYS = 30;
const trashSchema = new mongoose.Schema(
  {
    kind: { type: String, required: true, enum: ["publication", "article", "project", "comment", "contributor", "message"] },
    itemId: { type: mongoose.Schema.Types.ObjectId, required: true },
    label: { type: String, default: "", maxlength: 300 },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    deletedAt: { type: Date, default: Date.now },
  },
  { minimize: false }
);
trashSchema.index({ deletedAt: 1 }, { expireAfterSeconds: TRASH_DAYS * 24 * 60 * 60 });

export const Trash = mongoose.model("Trash", trashSchema);
