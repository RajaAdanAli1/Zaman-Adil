import { databaseReady } from "./db.js";
import { resolveDocument } from "./seo.js";

// Server-rendered pages read MongoDB for their SEO head, bootstrap data and
// fallback HTML. Those reads only change when the desk saves something, so
// keep the result in memory and drop it all on any successful admin write.
// The TTL covers edits made outside the desk (Atlas console, scripts) and
// any second process that did not see the write.
const MAX_ENTRIES = 500;
const TTL_MS = 5 * 60 * 1000;
const WARM_PATHS = ["/", "/publications", "/research-reviews", "/opinion-blogs", "/current-projects"];

const entries = new Map();

export function invalidatePageCache() {
  entries.clear();
}

export function pageCacheSize() {
  return entries.size;
}

// Stores the pending promise, so concurrent misses share one database read.
// A failed load, or a result that keep() rejects, is removed so the next
// request reads again.
export function cached(key, load, keep = () => true) {
  if (!databaseReady()) return load();
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) return hit.value;
  if (hit) entries.delete(key);
  const value = Promise.resolve().then(load);
  const entry = { value, expires: now + TTL_MS };
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value);
  const drop = () => {
    if (entries.get(key) === entry) entries.delete(key);
  };
  value.then((result) => {
    if (!keep(result)) drop();
  }, drop);
  return value;
}

// Only found pages are kept, so junk URLs cannot push real pages out.
export function cachedDocument(pagePath) {
  return cached(`page:${pagePath}`, () => resolveDocument(pagePath), (document) => document?.status === 200);
}

// Fills the busiest pages right after startup, so the first visitor after a
// deploy or restart does not wait on Atlas.
export async function warmPageCache() {
  await Promise.allSettled(WARM_PATHS.map((pagePath) => cachedDocument(pagePath)));
}

// Mounted in front of the admin router: any accepted write may change what a
// public page shows, so clear the cache once the response has gone out.
export function invalidateOnWrite(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  res.on("finish", () => {
    if (res.statusCode < 400) invalidatePageCache();
  });
  return next();
}
