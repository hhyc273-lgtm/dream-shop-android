import { json, sameOrigin, readJson, hasDb, verifyPassword, issueSession, publicUser } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "طلب غير مسموح." }, 403);
  if (!hasDb(env)) return json({ error: "قاعدة بيانات المستخدمين غير مربوطة بعد." }, 503);

  let data;
  try { data = await readJson(request); }
  catch { return json({ error: "بيانات غير صالحة." }, 400); }

  const email = String(data.email || "").trim().toLowerCase();
  const password = String(data.password || "");
  if (!email || !password || email.length > 254 || password.length > 128) {
    return json({ error: "تحقق من البريد الإلكتروني وكلمة المرور." }, 400);
  }

  const user = await env.USERS_DB.prepare(
    "SELECT user_id, username, email, password_hash, password_salt, balance, created_at FROM users WHERE email = ? LIMIT 1"
  ).bind(email).first();

  if (!user || !(await verifyPassword(password, user.password_salt, user.password_hash))) {
    return json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة." }, 401);
  }

  const session = await issueSession(env.USERS_DB, user.user_id);
  return json({ user: publicUser(user) }, 200, { "Set-Cookie": session.cookie });
}
