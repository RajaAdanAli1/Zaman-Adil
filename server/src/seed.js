import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { doiUrl, httpUrl } from "../../shared/links.js";
import { Publication, Article, User } from "./models.js";
import { publications } from "./publications.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_ADMIN_PASSWORD = "AdilZaman-Admin-2026";

export function canonicalLink(item) {
  return doiUrl(item.doi) || httpUrl(item.url) || httpUrl(item.pdf) || "";
}

export async function seedIfEmpty() {
  const pubCount = await Publication.countDocuments();
  if (pubCount === 0) {
    await Publication.insertMany(
      publications.map((item, index) => ({
        slug: item.id,
        title: item.title,
        authors: item.authors,
        year: item.year,
        venue: item.venue,
        type: item.type,
        volume: item.volume,
        issue: item.issue,
        pages: item.pages,
        doi: item.doi,
        url: item.url,
        pdf: item.pdf,
        summary: item.summary,
        featured: item.featured,
        sortOrder: index,
      }))
    );
    console.log(`Seeded ${publications.length} publications`);
  }

  const articleCount = await Article.countDocuments();
  if (articleCount === 0) {
    const file = path.join(__dirname, "..", "seed", "articles.json");
    if (!fs.existsSync(file)) {
      console.log("Article seed file not found; skipping articles");
    } else {
      const raw = JSON.parse(fs.readFileSync(file, "utf8"));
      await Article.insertMany(
        raw.map((item) => ({
          slug: item.slug,
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle || "",
          date: item.date,
          category: item.category || "",
          image: item.image || "",
          imageAlt: item.imageAlt || "",
          author: item.author || "Dr. Adil Zaman",
          lang: item.lang || "en",
          citation: item.citation || "",
          doi: item.doi || "",
          paragraphs: item.paragraphs || [],
          sections: item.sections || [],
          published: true,
        }))
      );
      console.log(`Seeded ${raw.length} articles`);
    }
  }

  const users = await User.countDocuments();
  if (users === 0) {
    const username = (process.env.ADMIN_USERNAME || "admin").trim() || "admin";
    const configured = process.env.ADMIN_PASSWORD || "";
    const production = process.env.NODE_ENV === "production";
    if (production && (configured.length < 10 || configured === DEV_ADMIN_PASSWORD)) {
      throw new Error("ADMIN_PASSWORD must be a unique password of at least 10 characters to create the first admin account. The built-in development password is refused.");
    }
    await User.create({
      username,
      passwordHash: await bcrypt.hash(configured || DEV_ADMIN_PASSWORD, 12),
      mustChangePassword: true,
      sessionVersion: 0,
    });
    console.log(`Admin user created: ${username}`);
  }
  await User.updateMany({ mustChangePassword: { $exists: false } }, { $set: { mustChangePassword: true } });
  await applyAdminReset();
}

// Account recovery from the host's environment variables, for when nobody can sign in.
// Set ADMIN_RESET_PASSWORD (and optionally ADMIN_USERNAME) and restart. The reset is
// applied once per value, so leaving the variable in place does not undo later changes,
// but it should still be removed after use.
export async function applyAdminReset() {
  const reset = process.env.ADMIN_RESET_PASSWORD || "";
  if (!reset) return;
  if (reset.length < 10 || reset.length > 200 || reset === DEV_ADMIN_PASSWORD) {
    console.error("ADMIN_RESET_PASSWORD ignored: use a unique password of 10 to 200 characters.");
    return;
  }
  const wanted = (process.env.ADMIN_USERNAME || "").trim();
  if (wanted && !/^[A-Za-z0-9._-]{3,80}$/.test(wanted)) {
    console.error("ADMIN_RESET_PASSWORD ignored: ADMIN_USERNAME must be 3 to 80 letters, numbers, dots, dashes or underscores.");
    return;
  }
  const user = (wanted && await User.findOne({ username: wanted })) || await User.findOne().sort({ _id: 1 });
  if (!user) return;
  if (user.resetHash && await bcrypt.compare(reset, user.resetHash)) return;
  if (wanted && wanted !== user.username) {
    if (await User.exists({ username: wanted, _id: { $ne: user._id } })) {
      console.error("ADMIN_RESET_PASSWORD ignored: ADMIN_USERNAME belongs to another account.");
      return;
    }
    user.username = wanted;
  }
  user.passwordHash = await bcrypt.hash(reset, 12);
  user.resetHash = await bcrypt.hash(reset, 12);
  user.mustChangePassword = false;
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  console.log(`Admin sign-in reset for ${user.username}. Remove ADMIN_RESET_PASSWORD from the environment now.`);
}
