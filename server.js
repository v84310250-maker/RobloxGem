const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);
const PORT = Number(process.env.PORT) || 8123;
const HOST = process.env.HOST || "127.0.0.1";
const DATA_DIR = process.env.ROBLOXGEM_DATA_DIR || path.join(os.homedir(), ".robloxgem");
const DATA_FILE = path.join(DATA_DIR, "accounts.json");
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MEMORY_CHARS = 10_000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_COOKIE = "robloxgem_session";
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/studio-plugin/RobloxGemInspector.lua", ["studio-plugin/RobloxGemInspector.lua", "text/plain; charset=utf-8"]],
]);

const sessions = new Map();
const loginAttempts = new Map();
let mutationQueue = Promise.resolve();

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  response.end(JSON.stringify(value));
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => {
    const separator = part.indexOf("=");
    if (separator < 0) return ["", ""];
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }).filter(([name]) => name));
}

async function readDatabase() {
  try {
    const file = await fs.readFile(DATA_FILE, "utf8");
    const data = JSON.parse(file);
    if (!Array.isArray(data.accounts)) throw new Error("Account database has an invalid shape.");
    return data;
  } catch (error) {
    if (error.code === "ENOENT") return { accounts: [] };
    throw error;
  }
}

async function writeDatabase(data) {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  await fs.chmod(DATA_DIR, 0o700);
  const temporaryFile = `${DATA_FILE}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(data), { mode: 0o600 });
  await fs.rename(temporaryFile, DATA_FILE);
}

function mutateDatabase(mutate) {
  const result = mutationQueue.then(async () => {
    const data = await readDatabase();
    const value = await mutate(data);
    await writeDatabase(data);
    return value;
  });
  mutationQueue = result.catch(() => {});
  return result;
}

async function readJsonBody(request) {
  if (Number(request.headers["content-length"]) > MAX_BODY_BYTES) {
    const error = new Error("Request body is too large.");
    error.status = 413;
    throw error;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request must contain valid JSON.");
    error.status = 400;
    throw error;
  }
}

function currentSession(request) {
  const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function checkRateLimit(request) {
  const key = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  if (loginAttempts.size > 1000) {
    for (const [address, attempts] of loginAttempts) {
      if (attempts.resetAt <= now) loginAttempts.delete(address);
    }
  }
  const previous = loginAttempts.get(key);
  if (!previous || previous.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  previous.count += 1;
  return previous.count <= 10;
}

function requireJson(request) {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    const error = new Error("Use a JSON request body.");
    error.status = 415;
    throw error;
  }
  const origin = request.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== request.headers.host) throw new Error();
    } catch {
      const error = new Error("Request origin was not accepted.");
      error.status = 403;
      throw error;
    }
  }
}

async function handleApi(request, response, url) {
  if (url.pathname === "/api/session" && request.method === "GET") {
    const session = currentSession(request);
    return sendJson(response, 200, {
      account: session ? { handle: session.handle } : null,
    });
  }

  if ((url.pathname === "/api/signup" || url.pathname === "/api/login") && request.method === "POST") {
    requireJson(request);
    if (!checkRateLimit(request)) {
      return sendJson(response, 429, { error: "Too many sign-in attempts. Try again in a minute." });
    }
    const body = await readJsonBody(request);
    if (typeof body.handle !== "string" || typeof body.password !== "string") {
      return sendJson(response, 400, { error: "Enter an account name and password." });
    }
    const handle = body.handle.trim();
    const handleKey = handle.toLowerCase();
    if (url.pathname === "/api/signup") {
      if (!/^[A-Za-z0-9_]{3,24}$/.test(handle)) {
        return sendJson(response, 400, { error: "Use 3–24 letters, numbers, or underscores for your account name." });
      }
      if (body.password.length < 10 || body.password.length > 128) {
        return sendJson(response, 400, { error: "Use a password between 10 and 128 characters." });
      }
      const salt = crypto.randomBytes(16);
      const passwordHash = await scrypt(body.password, salt, 64);
      const accountId = await mutateDatabase((data) => {
        if (data.accounts.some((account) => account.handleKey === handleKey)) return null;
        const id = crypto.randomUUID();
        data.accounts.push({
          id,
          handle,
          handleKey,
          salt: salt.toString("hex"),
          passwordHash: passwordHash.toString("hex"),
          memory: "",
          createdAt: new Date().toISOString(),
        });
        return id;
      });
      if (!accountId) return sendJson(response, 409, { error: "That account name is already in use." });
      const token = crypto.randomBytes(32).toString("base64url");
      sessions.set(token, { accountId, handle, expiresAt: Date.now() + SESSION_TTL_MS });
      return sendJson(response, 201, { account: { handle } }, {
        "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000),
      });
    }

    if (body.password.length > 128) {
      return sendJson(response, 401, { error: "Account name or password is incorrect." });
    }
    const data = await readDatabase();
    const account = data.accounts.find((entry) => entry.handleKey === handleKey);
    if (!account) return sendJson(response, 401, { error: "Account name or password is incorrect." });
    const expectedHash = Buffer.from(account.passwordHash, "hex");
    const actualHash = await scrypt(body.password, Buffer.from(account.salt, "hex"), expectedHash.length);
    if (actualHash.length !== expectedHash.length || !crypto.timingSafeEqual(actualHash, expectedHash)) {
      return sendJson(response, 401, { error: "Account name or password is incorrect." });
    }
    const token = crypto.randomBytes(32).toString("base64url");
    sessions.set(token, {
      accountId: account.id,
      handle: account.handle,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    return sendJson(response, 200, { account: { handle: account.handle } }, {
      "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000),
    });
  }

  if (url.pathname === "/api/logout" && request.method === "POST") {
    requireJson(request);
    const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    if (token) sessions.delete(token);
    return sendJson(response, 200, { account: null }, {
      "Set-Cookie": sessionCookie("", 0),
    });
  }

  if (url.pathname === "/api/memory" && request.method === "GET") {
    const session = currentSession(request);
    if (!session) return sendJson(response, 401, { error: "Sign in to access your saved memory." });
    const data = await readDatabase();
    const account = data.accounts.find((entry) => entry.id === session.accountId);
    if (!account) return sendJson(response, 401, { error: "Your session has expired. Sign in again." });
    return sendJson(response, 200, { content: account.memory });
  }

  if (url.pathname === "/api/memory" && request.method === "PUT") {
    requireJson(request);
    const session = currentSession(request);
    if (!session) return sendJson(response, 401, { error: "Sign in to save memory to your account." });
    const body = await readJsonBody(request);
    if (typeof body.content !== "string" || body.content.length > MAX_MEMORY_CHARS) {
      return sendJson(response, 400, { error: `Memory must be text with at most ${MAX_MEMORY_CHARS.toLocaleString()} characters.` });
    }
    const updated = await mutateDatabase((data) => {
      const account = data.accounts.find((entry) => entry.id === session.accountId);
      if (!account) return false;
      account.memory = body.content.trim();
      account.updatedAt = new Date().toISOString();
      return true;
    });
    if (!updated) return sendJson(response, 401, { error: "Your session has expired. Sign in again." });
    return sendJson(response, 200, { content: body.content.trim() });
  }

  return sendJson(response, 404, { error: "Not found." });
}

async function serveStatic(request, response, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return sendJson(response, 405, { error: "Method not allowed." }, { Allow: "GET, HEAD" });
  }
  const entry = STATIC_FILES.get(url.pathname);
  if (!entry) return sendJson(response, 404, { error: "Not found." });
  const file = path.join(__dirname, entry[0]);
  const body = await fs.readFile(file);
  response.writeHead(200, {
    "Content-Type": entry[1],
    "Content-Length": body.length,
    "Cache-Control": "no-cache",
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

const server = http.createServer(async (request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "same-origin");
  response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
    } else {
      await serveStatic(request, response, url);
    }
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status === 500) console.error("RobloxGem request failed:", error);
    sendJson(response, status, { error: status === 500 ? "The request could not be completed." : error.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`RobloxGem is listening at http://${HOST}:${PORT}`);
});
