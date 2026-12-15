import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "client", "dist");
const password = "verify-password-not-default";
const replacement = "verify-password-changed";
const jwt = "verify-secret-not-for-production-use-32";
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS ${name}`);
    return;
  }
  failures.push(name);
  console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
}

function childEnv(extra) {
  return {
    PATH: process.env.PATH || "",
    PATHEXT: process.env.PATHEXT || "",
    SystemRoot: process.env.SystemRoot || "",
    TEMP: process.env.TEMP || "",
    TMP: process.env.TMP || "",
    USERPROFILE: process.env.USERPROFILE || "",
    APPDATA: process.env.APPDATA || "",
    LOCALAPPDATA: process.env.LOCALAPPDATA || "",
    NODE_ENV: "production",
    ...extra,
  };
}

function runUntilExit(env, timeout = 20000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["server.js"], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { out += chunk; });
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: null, out, timedOut: true });
    }, timeout);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, out, timedOut: false });
    });
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

function cookieHeader(response) {
  return (response.headers.getSetCookie?.() || [])
    .map((item) => item.split(";")[0])
    .join("; ");
}

async function waitForHealth(base, child) {
  const started = Date.now();
  let last = "";
  while (Date.now() - started < 30000) {
    if (child.exitCode != null) throw new Error(`Server exited ${child.exitCode}: ${last}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = error?.message || "not ready";
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Server did not become ready: ${last}`);
}

function scanDist() {
  const banned = ["AdilZaman-Admin-2026", "zamanadil-dev-secret", "mongodb+srv://", "mongodb://", "JWT_SECRET", "MONGO_URI"];
  const found = [];
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(html|js|css|json)$/i.test(entry.name)) files.push(full);
    }
  };
  walk(dist);
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const token of banned) {
      if (text.includes(token)) found.push(`${path.relative(root, file)} contains ${token}`);
    }
  }
  return found;
}

async function main() {
  check("frontend build exists", fs.existsSync(path.join(dist, "index.html")));
  const leaked = scanDist();
  check("frontend bundle has no secrets", leaked.length === 0, leaked.join("; "));

  process.env.NODE_ENV = "production";
  process.env.PORT = "4321";
  delete process.env.HOST;
  delete process.env.TRUST_PROXY;
  delete process.env.MONGO_URI;
  delete process.env.MONGODB_URI;
  const { listenConfig } = await import("../server/src/index.js");
  const { resolveDatabasePlan } = await import("../server/src/db.js");
  const { trustProxySetting } = await import("../server/src/security.js");
  const address = listenConfig();
  check("production bind defaults to 0.0.0.0", address.host === "0.0.0.0" && address.port === 4321);
  check("production trusts one proxy hop", trustProxySetting() === 1);
  process.env.TRUST_PROXY = "0";
  check("TRUST_PROXY=0 disables proxy trust", trustProxySetting() === false);
  delete process.env.TRUST_PROXY;
  check("production refuses a missing database", resolveDatabasePlan().action === "fail");
  process.env.MONGODB_URI = "mongodb://127.0.0.1:1/zamanadil_verify";
  check("MONGODB_URI is accepted", resolveDatabasePlan().action === "uri");
  delete process.env.MONGODB_URI;

  const noJwt = await runUntilExit(childEnv({ PORT: "4321", MONGODB_URI: "mongodb://127.0.0.1:1/zamanadil_verify" }));
  check("missing JWT_SECRET fails startup", noJwt.code === 1 && noJwt.out.includes("JWT_SECRET"), noJwt.out.slice(0, 300));

  const savedPort = process.env.PORT;
  process.env.PORT = "";
  check("blank PORT uses 3000", listenConfig().port === 3000);
  process.env.PORT = "127.0.0.1:3210";
  check("host:port value is accepted", listenConfig().port === 3210);
  let rejected = false;
  process.env.PORT = "not-a-port";
  try {
    listenConfig();
  } catch (error) {
    rejected = error.message.includes("not-a-port");
  }
  check("a non-numeric PORT is rejected", rejected);
  process.env.PORT = savedPort;

  const noPort = await runUntilExit(childEnv({ JWT_SECRET: jwt, MONGODB_URI: "mongodb://127.0.0.1:1/zamanadil_verify" }));
  check(
    "missing PORT does not crash on the port check",
    noPort.code === 1 && noPort.out.includes("PORT is not set") && !noPort.out.includes("must be an integer"),
    noPort.out.slice(0, 300),
  );

  const noDb = await runUntilExit(childEnv({ JWT_SECRET: jwt, PORT: "4321" }));
  check(
    "missing database fails without starting memory",
    noDb.code === 1 && noDb.out.includes("MONGO_URI") && !noDb.out.includes("Development MongoDB started"),
    noDb.out.slice(0, 300),
  );

  const memory = await MongoMemoryServer.create({ instance: { dbName: "zamanadil_verify" } });
  const mongoUrl = new URL(memory.getUri());
  mongoUrl.pathname = "/zamanadil_verify";
  const mongoUri = mongoUrl.toString();
  let child;
  let output = "";
  try {
    const refused = await runUntilExit(childEnv({
      PORT: String(await freePort()),
      HOST: "127.0.0.1",
      JWT_SECRET: jwt,
      MONGODB_URI: mongoUri,
      ADMIN_PASSWORD: "AdilZaman-Admin-2026",
      TRUST_PROXY: "0",
    }), 30000);
    check(
      "built-in admin password is refused",
      refused.code === 1 && refused.out.includes("ADMIN_PASSWORD") && !refused.out.includes("AdilZaman-Admin-2026"),
      refused.out.slice(0, 400),
    );

    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ["server.js"], {
      cwd: root,
      env: childEnv({
        PORT: String(port),
        HOST: "127.0.0.1",
        JWT_SECRET: jwt,
        MONGODB_URI: mongoUri,
        ADMIN_USERNAME: "verify-admin",
        ADMIN_PASSWORD: password,
        IP_HASH_SALT: "verify-salt",
        TRUST_PROXY: "0",
      }),
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    await waitForHealth(base, child);
    check("startup log hides the database URI and password", output.includes("MongoDB connected (zamanadil_verify)") && output.includes(`Listening on 127.0.0.1:${port}`) && !output.includes(password) && !output.includes(mongoUri));

    const health = await fetch(`${base}/api/health`);
    check("health endpoint", health.status === 200 && (await health.json()).ok === true);
    check("API responses are not stored", health.headers.get("cache-control") === "no-store");

    const home = await fetch(`${base}/`);
    const homeHtml = await home.text();
    check("homepage", home.status === 200 && homeHtml.includes('id="root"') && homeHtml.includes("<h1>") && !homeHtml.includes("<noscript><nav>") && !homeHtml.includes("/src/main.jsx"));
    check("HTML is compressed", home.headers.get("content-encoding") === "gzip" || home.headers.get("content-encoding") === "br");
    check("security headers", ["nosniff", "DENY", "max-age=31536000"].every((token) => [...home.headers].some(([, value]) => value.includes(token))) && (home.headers.get("content-security-policy") || "").includes("default-src 'self'"));

    const assetPath = homeHtml.match(/\/assets\/[^"']+\.js/)?.[0];
    const asset = assetPath ? await fetch(`${base}${assetPath}`) : null;
    check("built JavaScript asset", Boolean(asset && asset.ok && (asset.headers.get("content-type") || "").includes("javascript")));
    check("hashed assets are cached immutably", asset?.headers.get("cache-control")?.includes("immutable") === true);

    const logo = await fetch(`${base}/media/logo.jpg`);
    check("public image", logo.status === 200 && (logo.headers.get("content-type") || "").includes("image"));

    const about = await fetch(`${base}/about`);
    check("direct React route", about.status === 200 && (await about.text()).includes('id="root"'));
    const refreshed = await fetch(`${base}/publications`);
    check("publication route refresh", refreshed.status === 200 && (refreshed.headers.get("content-type") || "").includes("html"));
    const missingPage = await fetch(`${base}/this-page-is-not-real`);
    const missingHtml = await missingPage.text();
    check("unknown frontend route returns the app shell", missingPage.status === 404 && missingHtml.includes('id="root"') && !missingHtml.trim().startsWith("{"));

    const slash = await fetch(`${base}/about/`, { redirect: "manual" });
    check("trailing slash redirect", slash.status === 301 && slash.headers.get("location") === "/about");

    const api = await fetch(`${base}/api/home`);
    const apiBody = await api.json();
    check("publications API", api.status === 200 && Array.isArray(apiBody.featured));
    const missingApi = await fetch(`${base}/api/does-not-exist`);
    const missingApiBody = await missingApi.json();
    check("unknown API route returns JSON", missingApi.status === 404 && missingApiBody.error === "Not found." && (missingApi.headers.get("content-type") || "").includes("json"));

    const source = await fetch(`${base}/server/src/seed.js`);
    const sourceBody = await source.text();
    check("server source is not served", source.status === 404 && !sourceBody.includes(password) && !sourceBody.includes("AdilZaman-Admin-2026"));

    const stats = await fetch(`${base}/api/admin/stats`);
    check("admin stats require a session", stats.status === 401 && (await stats.json()).error === "Sign in required.");
    const messages = await fetch(`${base}/api/admin/messages`);
    check("admin messages require a session", messages.status === 401);

    const injected = await fetch(`${base}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ username: { $gt: "" }, password: "x" }),
    });
    check("login rejects a non-text username", injected.status === 400);

    const evil = await fetch(`${base}/api/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
      body: JSON.stringify({ name: "A", email: "a@example.com", subject: "S", message: "M", enquiry: "Other", consent: true }),
    });
    check("cross-site write is rejected", evil.status === 403);
    const cors = await fetch(`${base}/api/health`, { headers: { Origin: "https://evil.example" } });
    check("untrusted origins are not reflected", cors.headers.get("access-control-allow-origin") !== "https://evil.example");
    const same = await fetch(`${base}/api/health`, { headers: { Origin: base } });
    check("same-origin requests are allowed", same.headers.get("access-control-allow-origin") === base);

    const login = await fetch(`${base}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ username: "verify-admin", password }),
    });
    const loginCookie = (login.headers.getSetCookie?.() || []).join(";");
    check("login sets a hardened cookie", login.status === 200 && /za_session=/.test(loginCookie) && /httponly/i.test(loginCookie) && /secure/i.test(loginCookie) && /samesite=lax/i.test(loginCookie));
    const session = cookieHeader(login);
    const blocked = await fetch(`${base}/api/admin/publications`, { headers: { Cookie: session } });
    check("desk stays closed until the password changes", blocked.status === 403);

    const changed = await fetch(`${base}/api/admin/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base, Cookie: session },
      body: JSON.stringify({ password: replacement }),
    });
    check("password change", changed.status === 200);
    const renewed = cookieHeader(changed);
    const opened = await fetch(`${base}/api/admin/stats`, { headers: { Cookie: renewed } });
    check("desk opens after the password change", opened.status === 200);
    const stale = await fetch(`${base}/api/admin/stats`, { headers: { Cookie: session } });
    check("previous session is revoked", stale.status === 401);

    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const anonymousUpload = await fetch(`${base}/api/admin/media`, {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: base },
      body: png,
    });
    check("image upload requires a session", anonymousUpload.status === 401);
    const uploaded = await fetch(`${base}/api/admin/media`, {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: base, Cookie: renewed, "X-File-Name": "pixel.png" },
      body: png,
    });
    const uploadedBody = await uploaded.json();
    check("image upload stores a PNG", uploaded.status === 201 && /^\/uploads\/[a-f0-9]{32}\.png$/.test(uploadedBody.url || ""), JSON.stringify(uploadedBody));
    const served = uploadedBody.url ? await fetch(`${base}${uploadedBody.url}`) : null;
    const servedBytes = served ? Buffer.from(await served.arrayBuffer()) : Buffer.alloc(0);
    check(
      "uploaded image is served and cached",
      served?.status === 200 && served.headers.get("content-type") === "image/png" && servedBytes.equals(png) && (served.headers.get("cache-control") || "").includes("immutable"),
    );
    const disguised = await fetch(`${base}/api/admin/media`, {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: base, Cookie: renewed },
      body: "<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"></svg>",
    });
    check("non-image upload is rejected", disguised.status === 400);
    const oversized = await fetch(`${base}/api/admin/media`, {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: base, Cookie: renewed },
      body: Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]),
    });
    check("oversized upload is rejected", oversized.status === 413);
    const crossSiteUpload = await fetch(`${base}/api/admin/media`, {
      method: "POST",
      headers: { "Content-Type": "image/png", Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site", Cookie: renewed },
      body: png,
    });
    check("cross-site upload is rejected", crossSiteUpload.status === 403);
    const missingUpload = await fetch(`${base}/uploads/${"0".repeat(32)}.png`);
    check("unknown upload returns 404", missingUpload.status === 404);
    const removedImage = uploadedBody._id
      ? await fetch(`${base}/api/admin/media/${uploadedBody._id}`, { method: "DELETE", headers: { Origin: base, Cookie: renewed } })
      : null;
    check("unused image can be deleted", removedImage?.status === 200);
    const before = await (await fetch(`${base}/current-projects`)).text();
    const projectTitle = "Verify cache invalidation project";
    const created = await fetch(`${base}/api/admin/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base, Cookie: renewed },
      body: JSON.stringify({ title: projectTitle, description: "Checks that desk edits reach cached pages." }),
    });
    const project = created.status === 201 ? await created.json() : {};
    const after = await (await fetch(`${base}/current-projects`)).text();
    check("desk edits show on cached pages at once", !before.includes(projectTitle) && after.includes(projectTitle));
    const removed = await fetch(`${base}/api/admin/projects/${project._id}`, {
      method: "DELETE",
      headers: { Origin: base, Cookie: renewed },
    });
    const gone = await (await fetch(`${base}/current-projects`)).text();
    check("desk deletes clear cached pages", removed.ok && !gone.includes(projectTitle));
    const opinions = await (await fetch(`${base}/api/articles?kind=opinion`)).json();
    const opinionSlug = opinions.items?.[0]?.slug || "";
    const commentsUrl = `${base}/api/comments?kind=opinion&slug=${encodeURIComponent(opinionSlug)}`;
    const posted = await fetch(`${base}/api/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ kind: "opinion", slug: opinionSlug, name: "Verify reader", body: "Verify moderation comment" }),
    });
    const postedBody = await posted.json();
    const hidden = await (await fetch(commentsUrl)).json();
    check(
      "new comments wait for review",
      posted.status === 201 && postedBody.pending === true && !hidden.items.some((item) => item.body === "Verify moderation comment"),
    );
    const queue = await (await fetch(`${base}/api/admin/comments`, { headers: { Cookie: renewed } })).json();
    const queued = queue.find((item) => item.body === "Verify moderation comment");
    const deskStats = await (await fetch(`${base}/api/admin/stats`, { headers: { Cookie: renewed } })).json();
    check("desk lists comments awaiting review", queued?.approved === false && deskStats.pendingComments >= 1);
    const anonymousApprove = await fetch(`${base}/api/admin/comments/${queued?._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ approved: true }),
    });
    check("approving a comment needs a desk session", anonymousApprove.status === 401);
    const approved = await fetch(`${base}/api/admin/comments/${queued?._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: base, Cookie: renewed },
      body: JSON.stringify({ approved: true }),
    });
    const shown = await (await fetch(commentsUrl)).json();
    check("approved comments are published", approved.status === 200 && shown.items.some((item) => item.body === "Verify moderation comment"));
    await fetch(`${base}/api/admin/comments/${queued?._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: base, Cookie: renewed },
      body: JSON.stringify({ approved: false }),
    });
    const unpublished = await (await fetch(commentsUrl)).json();
    check("unpublished comments are hidden again", !unpublished.items.some((item) => item.body === "Verify moderation comment"));
    const removedBody = removed.ok ? await removed.json() : {};
    const trashList = await (await fetch(`${base}/api/admin/trash`, { headers: { Cookie: renewed } })).json();
    check("desk deletes go to the trash", Boolean(removedBody.trashId) && trashList.some((entry) => entry._id === removedBody.trashId && entry.kind === "project"));
    const anonymousRestore = await fetch(`${base}/api/admin/trash/${removedBody.trashId}/restore`, { method: "POST", headers: { Origin: base } });
    check("restoring needs a desk session", anonymousRestore.status === 401);
    const restoredProject = await fetch(`${base}/api/admin/trash/${removedBody.trashId}/restore`, {
      method: "POST",
      headers: { Origin: base, Cookie: renewed },
    });
    const back = await (await fetch(`${base}/current-projects`)).text();
    const projectsAfter = await (await fetch(`${base}/api/admin/projects`, { headers: { Cookie: renewed } })).json();
    check(
      "restore brings the item back with its id",
      restoredProject.status === 200 && back.includes(projectTitle) && projectsAfter.some((item) => item._id === project._id && item.title === projectTitle),
    );
    const trashAfterRestore = await (await fetch(`${base}/api/admin/trash`, { headers: { Cookie: renewed } })).json();
    check("restored items leave the trash", !trashAfterRestore.some((entry) => entry._id === removedBody.trashId));
    const removedAgain = await (await fetch(`${base}/api/admin/projects/${project._id}`, { method: "DELETE", headers: { Origin: base, Cookie: renewed } })).json();
    const purged = await fetch(`${base}/api/admin/trash/${removedAgain.trashId}`, { method: "DELETE", headers: { Origin: base, Cookie: renewed } });
    const purgedRestore = await fetch(`${base}/api/admin/trash/${removedAgain.trashId}/restore`, { method: "POST", headers: { Origin: base, Cookie: renewed } });
    check("items deleted from the trash are gone for good", purged.status === 200 && purgedRestore.status === 404);
    const wrongRename = await fetch(`${base}/api/admin/username`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base, Cookie: renewed },
      body: JSON.stringify({ username: "verify-renamed", current: "not-the-password" }),
    });
    check("username change needs the current password", wrongRename.status === 400);
    const renamed = await fetch(`${base}/api/admin/username`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base, Cookie: renewed },
      body: JSON.stringify({ username: "verify-renamed", current: replacement }),
    });
    const renamedCookie = cookieHeader(renamed);
    const me = await fetch(`${base}/api/admin/me`, { headers: { Cookie: renamedCookie } });
    check("username change", renamed.status === 200 && me.status === 200 && (await me.json()).username === "verify-renamed");
    const oldName = await fetch(`${base}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ username: "verify-admin", password: replacement }),
    });
    check("old username no longer signs in", oldName.status === 401);

    child.send("shutdown");
    const exitCode = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 8000);
      child.once("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    check(
      "graceful shutdown",
      exitCode === 0 && output.includes("Shutting down (IPC)"),
      `code=${exitCode} tail=${output.slice(-300)}`,
    );

    const resetPort = await freePort();
    const resetBase = `http://127.0.0.1:${resetPort}`;
    const resetPassword = "verify-reset-password";
    let resetOutput = "";
    child = spawn(process.execPath, ["server.js"], {
      cwd: root,
      env: childEnv({
        PORT: String(resetPort),
        HOST: "127.0.0.1",
        JWT_SECRET: jwt,
        MONGODB_URI: mongoUri,
        ADMIN_USERNAME: "verify-recovered",
        ADMIN_RESET_PASSWORD: resetPassword,
        TRUST_PROXY: "0",
      }),
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => { resetOutput += chunk; });
    child.stderr.on("data", (chunk) => { resetOutput += chunk; });
    await waitForHealth(resetBase, child);
    const recovered = await fetch(`${resetBase}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: resetBase },
      body: JSON.stringify({ username: "verify-recovered", password: resetPassword }),
    });
    const recoveredBody = await recovered.json();
    check(
      "ADMIN_RESET_PASSWORD recovers the admin account",
      recovered.status === 200 && recoveredBody.mustChangePassword === false && resetOutput.includes("Admin sign-in reset for verify-recovered") && !resetOutput.includes(resetPassword),
      resetOutput.slice(-300),
    );
    child.kill();
    await new Promise((resolve) => child.once("close", resolve));

    const secondPort = await freePort();
    const secondBase = `http://127.0.0.1:${secondPort}`;
    let secondOutput = "";
    child = spawn(process.execPath, ["server.js"], {
      cwd: root,
      env: childEnv({
        PORT: String(secondPort),
        HOST: "127.0.0.1",
        JWT_SECRET: jwt,
        MONGODB_URI: mongoUri,
        ADMIN_USERNAME: " verify-second ",
        ADMIN_RESET_PASSWORD: `"${resetPassword}"`,
        TRUST_PROXY: "0",
      }),
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      windowsHide: true,
    });
    child.stdout.on("data", (chunk) => { secondOutput += chunk; });
    child.stderr.on("data", (chunk) => { secondOutput += chunk; });
    await waitForHealth(secondBase, child);
    const secondLogin = await fetch(`${secondBase}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: secondBase },
      body: JSON.stringify({ username: "verify-second", password: resetPassword }),
    });
    check(
      "a new ADMIN_USERNAME with the same reset password still applies, quotes and spaces trimmed",
      secondLogin.status === 200 && secondOutput.includes("Admin sign-in reset for verify-second"),
      secondOutput.slice(-300),
    );
    child.kill();
  } finally {
    if (child && child.exitCode == null) child.kill();
    await memory.stop();
  }

  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll production checks passed.");
}

main().catch((error) => {
  console.error(error?.stack || error?.message || error);
  process.exit(1);
});
