import { issueSession, createUserId, publicUser } from "../../../_lib/auth.js";

function redirect(request, key) {
  const url = new URL("/", request.url);
  if (key) url.searchParams.set("auth_error", key);
  return new Response(null, { status: 302, headers: { Location: url.toString(), "Cache-Control": "no-store" } });
}
function readCookie(request, name) {
  const prefix = name + "=";
  return (request.headers.get("Cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith(prefix))?.slice(prefix.length) || "";
}
function clearStateCookie() {
  return "ds_google_state=; Max-Age=0; Path=/api/auth/google; HttpOnly; Secure; SameSite=Lax";
}
function randomHex(bytes = 32) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, "0")).join("");
}
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const savedState = readCookie(request, "ds_google_state");
  const code = url.searchParams.get("code");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect(request, "google_not_configured");
  if (!state || !savedState || state !== savedState || !code) return redirect(request, "google_failed");

  try {
    const callback = new URL("/api/auth/google/callback", request.url).toString();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callback,
        grant_type: "authorization_code"
      })
    });
    if (!tokenResponse.ok) return redirect(request, "google_failed");
    const tokens = await tokenResponse.json();
    if (!tokens.access_token) return redirect(request, "google_failed");

    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: "Bearer " + tokens.access_token }
    });
    if (!profileResponse.ok) return redirect(request, "google_failed");
    const profile = await profileResponse.json();
    const email = String(profile.email || "").trim().toLowerCase();
    const googleSub = String(profile.id || "");
    if (!email || !googleSub || profile.verified_email !== true) return redirect(request, "google_email_unverified");

    const existingGoogle = await env.USERS_DB.prepare(
      "SELECT user_id FROM users WHERE google_sub = ? LIMIT 1"
    ).bind(googleSub).first();

    let userId = existingGoogle?.user_id;
    if (!userId) {
      const existingEmail = await env.USERS_DB.prepare(
        "SELECT user_id, google_sub FROM users WHERE email = ? LIMIT 1"
      ).bind(email).first();

      if (existingEmail) {
        if (existingEmail.google_sub && existingEmail.google_sub !== googleSub) return redirect(request, "google_failed");
        userId = existingEmail.user_id;
        await env.USERS_DB.prepare("UPDATE users SET google_sub = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ?")
          .bind(googleSub, userId).run();
      } else {
        userId = createUserId();
        const fallback = email.split("@")[0].replace(/[^\p{L}\p{N}_ .-]/gu, "").trim();
        let username = String(profile.name || fallback || "مستخدم Google").trim();
        username = [...username].slice(0, 24).join("") || "مستخدم Google";
        await env.USERS_DB.prepare(
          "INSERT INTO users (user_id, username, email, password_hash, password_salt, balance, google_sub) VALUES (?, ?, ?, ?, ?, 0, ?)"
        ).bind(userId, username, email, "GOOGLE_OAUTH_NO_PASSWORD", "GOOGLE_OAUTH_NO_PASSWORD", googleSub).run();
      }
    }

    // One-time demo credit. Check the INSERT result explicitly before changing balance.
    const welcomeGrant = await env.USERS_DB.prepare(
      "INSERT OR IGNORE INTO wallet_transactions (id,user_id,amount,type,reference_id,note) VALUES (?,?,100,'adjustment','welcome-demo-v1','رصيد تجريبي غير قابل للسحب')"
    ).bind("WELCOME-" + userId, userId).run();
    if (Number(welcomeGrant.meta?.changes || 0) === 1) {
      await env.USERS_DB.prepare(
        "UPDATE users SET balance=balance+100, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=?"
      ).bind(userId).run();
    }

    const session = await issueSession(env.USERS_DB, userId);
    const user = await env.USERS_DB.prepare(
      "SELECT user_id, username, email, balance, created_at FROM users WHERE user_id = ? LIMIT 1"
    ).bind(userId).first();
    const headers = new Headers({
      Location: new URL("/?login=success", request.url).toString(),
      "Cache-Control": "no-store"
    });
    headers.append("Set-Cookie", session.cookie);
    headers.append("Set-Cookie", clearStateCookie());
    return new Response(null, { status: 302, headers });
  } catch (error) {
    return redirect(request, "google_failed");
  }
}
