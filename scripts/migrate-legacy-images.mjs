#!/usr/bin/env node
// Copy images hotlinked from the old WordPress host into the site's own image
// store (MongoDB, served at /uploads/...) and point the records at the copies.
//
// Dry run (default, changes nothing):
//   MONGO_URI="mongodb+srv://..." node scripts/migrate-legacy-images.mjs
// Apply:
//   MONGO_URI="mongodb+srv://..." node scripts/migrate-legacy-images.mjs --apply
//
// Options:
//   --apply          Download, store and rewrite. Without it the script only reports.
//   --host <name>    Legacy host to move away from. Repeatable.
//                    Default: zamanadil-com-533931.hostingersite.com
//   --backup <file>  Where --apply writes the old values. Default: legacy-images-backup-<time>.json
//
// Fields rewritten: Article.image, Article.authorImage, Contributor.image.
// Other fields that mention the host (article text, publication links) are
// listed so they can be fixed by hand in the desk.
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { Article, Contributor, Publication } from "../server/src/models.js";
import { MAX_IMAGE_BYTES, storeImage, uploadUrl } from "../server/src/media.js";

const DEFAULT_HOST = "zamanadil-com-533931.hostingersite.com";

function parseArgs(argv) {
  const options = { apply: false, hosts: [], backup: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") options.apply = true;
    else if (arg === "--host") options.hosts.push(String(argv[++i] || "").toLowerCase());
    else if (arg === "--backup") options.backup = String(argv[++i] || "");
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`Unknown option ${arg}`);
  }
  if (!options.hosts.length) options.hosts.push(DEFAULT_HOST);
  if (options.hosts.some((host) => !host)) throw new Error("--host needs a host name.");
  return options;
}

function legacyHost(value, hosts) {
  try {
    const url = new URL(String(value || ""));
    return hosts.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function mentions(value, hosts) {
  const text = JSON.stringify(value ?? "").toLowerCase();
  return hosts.some((host) => text.includes(host));
}

async function download(url) {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(30000),
    headers: { "User-Agent": "zamanadil-image-migration/1.0", Accept: "image/*" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_IMAGE_BYTES) throw new Error(`too large (${declared} bytes)`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error(`too large (${buffer.length} bytes)`);
  return buffer;
}

function fileNameFrom(url) {
  try {
    return decodeURIComponent(path.posix.basename(new URL(url).pathname)).slice(0, 200);
  } catch {
    return "";
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 19).map((line) => line.replace(/^\/\/ ?/, "")).join("\n"));
    return;
  }
  const uri = process.env.MONGO_URI?.trim() || process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error("Set MONGO_URI to the database to migrate.");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`Connected to ${mongoose.connection.name}. Mode: ${options.apply ? "APPLY" : "dry run (nothing will change)"}`);
  console.log(`Legacy host(s): ${options.hosts.join(", ")}\n`);

  const targets = [];
  const articles = await Article.find().select("slug title kind image authorImage paragraphs sections alt").lean();
  for (const doc of articles) {
    for (const field of ["image", "authorImage"]) {
      if (legacyHost(doc[field], options.hosts)) {
        targets.push({ model: Article, label: `${doc.kind}/${doc.slug}`, id: doc._id, field, url: doc[field] });
      }
    }
  }
  const contributors = await Contributor.find().select("slug name image").lean();
  for (const doc of contributors) {
    if (legacyHost(doc.image, options.hosts)) {
      targets.push({ model: Contributor, label: `contributor/${doc.slug}`, id: doc._id, field: "image", url: doc.image });
    }
  }

  const manual = [];
  for (const doc of articles) {
    for (const field of ["paragraphs", "sections", "alt"]) {
      if (mentions(doc[field], options.hosts)) manual.push(`${doc.kind}/${doc.slug}: ${field}`);
    }
  }
  const publications = await Publication.find().select("slug url pdf summary alt").lean();
  for (const doc of publications) {
    for (const field of ["url", "pdf", "summary", "alt"]) {
      if (mentions(doc[field], options.hosts)) manual.push(`publication/${doc.slug}: ${field}`);
    }
  }

  const urls = [...new Set(targets.map((item) => item.url))];
  console.log(`${targets.length} image field(s) on ${new Set(targets.map((item) => item.label)).size} record(s) use ${urls.length} legacy URL(s).`);
  for (const item of targets) console.log(`  ${item.label} ${item.field}: ${item.url}`);

  const resolved = new Map();
  const failed = [];
  for (const url of urls) {
    try {
      const buffer = await download(url);
      if (!options.apply) {
        resolved.set(url, null);
        console.log(`  OK   ${url} (${buffer.length} bytes, would be stored)`);
        continue;
      }
      const stored = await storeImage(buffer, { originalName: fileNameFrom(url), source: url });
      if (stored.error) throw new Error(stored.error);
      resolved.set(url, uploadUrl(stored.doc.name));
      console.log(`  OK   ${url} -> ${uploadUrl(stored.doc.name)}`);
    } catch (error) {
      failed.push({ url, reason: error?.message || String(error) });
      console.log(`  FAIL ${url}: ${error?.message || error}`);
    }
  }

  let rewritten = 0;
  if (options.apply) {
    const changes = targets.filter((item) => resolved.get(item.url));
    if (changes.length) {
      const backupPath = path.resolve(options.backup || `legacy-images-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
      fs.writeFileSync(backupPath, JSON.stringify(changes.map((item) => ({
        collection: item.model.collection.collectionName,
        id: String(item.id),
        label: item.label,
        field: item.field,
        oldValue: item.url,
        newValue: resolved.get(item.url),
      })), null, 2));
      console.log(`\nOld values saved to ${backupPath}`);
    }
    for (const item of changes) {
      // Only rewrite if the field still holds the legacy URL, so a concurrent desk edit wins.
      const result = await item.model.updateOne(
        { _id: item.id, [item.field]: item.url },
        { $set: { [item.field]: resolved.get(item.url) } },
      );
      rewritten += result.modifiedCount;
    }
  }

  console.log("\nSummary");
  console.log(`  legacy URLs found:     ${urls.length}`);
  console.log(`  downloaded:            ${urls.length - failed.length}`);
  console.log(`  failed:                ${failed.length}`);
  console.log(`  fields rewritten:      ${options.apply ? rewritten : "0 (dry run)"}`);
  if (failed.length) {
    console.log("\nThese could not be downloaded. Upload a copy in the desk (Images) and paste its path into the record:");
    for (const item of failed) console.log(`  ${item.url} (${item.reason})`);
  }
  if (manual.length) {
    console.log("\nThe legacy host also appears in these fields, which the script does not change. Fix them in the desk:");
    for (const line of manual) console.log(`  ${line}`);
  }
  if (!options.apply && urls.length) console.log("\nRun again with --apply to store the images and rewrite the records.");
  if (options.apply && rewritten) console.log("\nPublic pages may show the old URLs for up to 5 minutes while the page cache refreshes, or restart the app.");
  process.exitCode = failed.length ? 2 : 0;
}

main()
  .catch((error) => {
    console.error(error?.message || error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect().catch(() => {}));
