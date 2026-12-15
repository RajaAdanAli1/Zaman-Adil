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
// Set ADMIN_RESET_PASSWORD (and optionally ADMIN_USERNAME) and restart. Each username and
// password pair is applied once, so leaving the variables in place does not undo later
// desk changes, but they should still be removed after use. Every outcome is logged.
function envValue(name) {
  // Hosting dashboards sometimes keep quotes or stray spaces typed around a value.
  return String(process.env[name] || "").trim().replace(/^(["'])(.*)\1$/s, "$2");
}

export async function applyAdminReset() {
  const reset = envValue("ADMIN_RESET_PASSWORD");
  if (!reset) return;
  if (reset.length < 10 || reset.length > 200 || reset === DEV_ADMIN_PASSWORD) {
    console.error(`ADMIN_RESET_PASSWORD ignored: it has ${reset.length} characters. Use a unique password of 10 to 200 characters.`);
    return;
  }
  const wanted = envValue("ADMIN_USERNAME");
  if (wanted && !/^[A-Za-z0-9._-]{3,80}$/.test(wanted)) {
    console.error("ADMIN_RESET_PASSWORD ignored: ADMIN_USERNAME must be 3 to 80 letters, numbers, dots, dashes or underscores, with no spaces or @.");
    return;
  }
  const user = (wanted && await User.findOne({ username: wanted })) || await User.findOne().sort({ _id: 1 });
  if (!user) {
    console.error("ADMIN_RESET_PASSWORD ignored: there is no admin account yet. Set ADMIN_PASSWORD instead.");
    return;
  }
  const target = wanted || user.username;
  const marker = `${target}\n${reset}`;
  if (user.username === target && user.resetHash && await bcrypt.compare(marker, user.resetHash)) {
    console.log(`ADMIN_RESET_PASSWORD already applied for ${user.username}; nothing changed. Remove it from the environment.`);
    return;
  }
  if (target !== user.username) {
    if (await User.exists({ username: target, _id: { $ne: user._id } })) {
      console.error("ADMIN_RESET_PASSWORD ignored: ADMIN_USERNAME belongs to another account.");
      return;
    }
    user.username = target;
  }
  user.passwordHash = await bcrypt.hash(reset, 12);
  user.resetHash = await bcrypt.hash(marker, 12);
  user.mustChangePassword = false;
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  console.log(`Admin sign-in reset for ${user.username} (password of ${reset.length} characters). Remove ADMIN_RESET_PASSWORD from the environment now.`);
}
