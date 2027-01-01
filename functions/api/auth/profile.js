import { json, sameOrigin, readJson, hasDb, currentUser, publicUser } from "../../_lib/auth.js";

export async function onRequestPatch({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "طلب غير مسموح." }, 403);
  if (!hasDb(env)) return json({ error: "قاعدة بيانات المستخدمين غير مربوطة بعد." }, 503);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "سجّل الدخول أولاً." }, 401);

  let data;
  try { data = await readJson(request); }
  catch { return json({ error: "بيانات غير صالحة." }, 400); }

  const username = String(data.username || "").trim();
  if (username.length < 2 || [...username].length > 24) {
    return json({ error: "اسم المستخدم يجب أن يكون بين حرفين و24 حرفاً." }, 400);
  }

  await env.USERS_DB.prepare(
    "UPDATE users SET username = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ?"
  ).bind(username, user.user_id).run();

  const updated = await env.USERS_DB.prepare(
    "SELECT u.user_id,u.username,u.email,u.balance,u.created_at,us.language,us.bio,us.avatar_url FROM users u LEFT JOIN user_settings us ON us.user_id=u.user_id WHERE u.user_id = ?"
  ).bind(user.user_id).first();

  return json({ user: publicUser(updated) });
}
