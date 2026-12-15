import crypto from "node:crypto";
import { Media } from "./models.js";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const UPLOAD_PREFIX = "/uploads/";

// Recognise images by their bytes, not by the declared type or file name.
// SVG is left out on purpose: it can carry script.
export function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: "png", type: "image/png" };
  const head6 = buffer.subarray(0, 6).toString("latin1");
  if (head6 === "GIF87a" || head6 === "GIF89a") return { ext: "gif", type: "image/gif" };
  if (buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") {
    return { ext: "webp", type: "image/webp" };
  }
  if (buffer.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("latin1");
    if (brand === "avif" || brand === "avis") return { ext: "avif", type: "image/avif" };
  }
  return null;
}

export function uploadUrl(name) {
  return `${UPLOAD_PREFIX}${name}`;
}

export function mediaView(doc) {
  return {
    _id: doc._id,
    name: doc.name,
    url: uploadUrl(doc.name),
    contentType: doc.contentType,
    size: doc.size,
    originalName: doc.originalName || "",
    source: doc.source || "",
    createdAt: doc.createdAt,
  };
}

// Store an image once per content. Returns { doc } or { error }.
export async function storeImage(buffer, { originalName = "", source = "" } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return { error: "Choose an image file to upload." };
  if (buffer.length > MAX_IMAGE_BYTES) return { error: "Images must be 5 MB or smaller." };
  const kind = sniffImage(buffer);
  if (!kind) return { error: "Upload a JPEG, PNG, WebP, GIF or AVIF image." };
  const hash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 32);
  const name = `${hash}.${kind.ext}`;
  const existing = await Media.findOne({ name });
  if (existing) return { doc: existing, reused: true };
  try {
    const doc = await Media.create({
      name,
      contentType: kind.type,
      size: buffer.length,
      data: buffer,
      originalName: String(originalName || "").slice(0, 200),
      source: String(source || "").slice(0, 1000),
    });
    return { doc };
  } catch (error) {
    if (error?.code === 11000) return { doc: await Media.findOne({ name }), reused: true };
    throw error;
  }
}

// Small in-process cache so popular images do not hit Atlas on every request.
const CACHE_LIMIT_BYTES = 24 * 1024 * 1024;
const cache = new Map();
let cachedBytes = 0;

function remember(name, entry) {
  if (entry.data.length > CACHE_LIMIT_BYTES / 4) return;
  cache.set(name, entry);
  cachedBytes += entry.data.length;
  while (cachedBytes > CACHE_LIMIT_BYTES && cache.size) {
    const [oldest, value] = cache.entries().next().value;
    cache.delete(oldest);
    cachedBytes -= value.data.length;
  }
}

export async function loadImage(name) {
  if (!/^[a-f0-9]{32}\.(jpg|png|gif|webp|avif)$/.test(name)) return null;
  const hit = cache.get(name);
  if (hit) {
    cache.delete(name);
    cache.set(name, hit);
    return hit;
  }
  const doc = await Media.findOne({ name }).select("+data contentType size updatedAt").lean();
  if (!doc) return null;
  const entry = { data: Buffer.from(doc.data.buffer ?? doc.data), contentType: doc.contentType };
  remember(name, entry);
  return entry;
}

export function forgetImage(name) {
  const hit = cache.get(name);
  if (!hit) return;
  cache.delete(name);
  cachedBytes -= hit.data.length;
}
