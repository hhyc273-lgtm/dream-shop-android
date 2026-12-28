import { json, sameOrigin, hasDb, currentUser, clearSessionCookie } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "طلب غير مسموح." }, 403);
  if (hasDb(env)) {
    const user = await currentUser(request, env);
    if (user) {
      const cookie = request.headers.get("Cookie") || "";
      const token = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("ds_session="))?.slice(11);
      if (token) {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
        const hash = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
        await env.USERS_DB.prepare("DELETE FROM user_sessions WHERE token_hash = ?").bind(hash).run();
      }
    }
  }
  return json({ success: true }, 200, { "Set-Cookie": clearSessionCookie() });
}
