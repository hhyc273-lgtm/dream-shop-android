const SESSION_COOKIE = "ds_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

export async function readJson(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 12000) throw new Error("BODY_TOO_LARGE");
  try {
    return await request.json();
  } catch {
    throw new Error("INVALID_JSON");
  }
}

export function hasDb(env) {
  return !!env.USERS_DB;
}

function randomHex(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (v) => v.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
}

export function createUserId() {
  return "DS-" + randomHex(8).toUpperCase();
}

export async function hashPassword(password, saltBase64) {
  const salt = saltBase64 ? fromBase64(saltBase64) : crypto.getRandomValues(new Uint8Array(16));
  const saltText = toBase64(salt);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
    key,
    256
  );
  return { hash: toBase64(new Uint8Array(bits)), salt: saltText };
}

export async function verifyPassword(password, salt, expectedHash) {
  try {
    const actual = await hashPassword(password, salt);
    const a = fromBase64(actual.hash);
    const b = fromBase64(expectedHash);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export async function issueSession(db, userId) {
  const token = randomHex(32);
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const expires = now + SESSION_SECONDS;
  await db.prepare(
    "INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
  ).bind(tokenHash, userId, expires).run();

  return {
    cookie: `${SESSION_COOKIE}=${token}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    expires,
  };
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function getCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const prefix = name + "=";
  for (const part of cookie.split(";")) {
    const item = part.trim();
    if (item.startsWith(prefix)) return item.slice(prefix.length);
  }
  return "";
}

export async function currentUser(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token || !env.USERS_DB) return null;

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.USERS_DB.prepare(
    `SELECT u.user_id, u.username, u.email, u.balance, u.created_at, s.expires_at,
            COALESCE(us.language,'ar') AS language, COALESCE(us.bio,'') AS bio,
            us.avatar_url, us.avatar_file_id
     FROM user_sessions s JOIN users u ON u.user_id = s.user_id
     LEFT JOIN user_settings us ON us.user_id=u.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`
  ).bind(tokenHash, now).first();

  if (!row) {
    await env.USERS_DB.prepare("DELETE FROM user_sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return row;
}

export function publicUser(user) {
  return {
    role: user.user_id === "DS-181CA0127232379B" ? "developer" : "buyer",
    isDeveloper: user.user_id === "DS-181CA0127232379B",
    id: user.user_id,
    username: user.username,
    email: user.email,
    balance: Number(user.balance || 0),
    createdAt: user.created_at,
    language: user.language || "ar",
    bio: user.bio || "",
    avatarUrl: user.avatar_url || null,
  };
}
