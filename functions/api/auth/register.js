import { json, sameOrigin, readJson, hasDb, createUserId, hashPassword, issueSession, publicUser } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "طلب غير مسموح." }, 403);
  if (!hasDb(env)) return json({ error: "قاعدة بيانات المستخدمين غير مربوطة بعد." }, 503);

  let data;
  try { data = await readJson(request); }
  catch (error) {
    return json({ error: error.message === "BODY_TOO_LARGE" ? "حجم الطلب كبير." : "بيانات غير صالحة." }, 400);
  }

  const username = String(data.username || "").trim();
  const email = String(data.email || "").trim().toLowerCase();
  const password = String(data.password || "");
  if (username.length < 2 || [...username].length > 24) {
    return json({ error: "اسم المستخدم يجب أن يكون بين حرفين و24 حرفاً." }, 400);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "أدخل بريداً إلكترونياً صحيحاً." }, 400);
  }
  if (password.length < 10 || password.length > 128) {
    return json({ error: "كلمة المرور يجب أن تكون 10 أحرف على الأقل." }, 400);
  }

  const credentials = await hashPassword(password);
  const userId = createUserId();
  try {
    await env.USERS_DB.prepare(
      "INSERT INTO users (user_id, username, email, password_hash, password_salt, balance) VALUES (?, ?, ?, ?, ?, 0)"
    ).bind(userId, username, email, credentials.hash, credentials.salt).run();
  } catch (error) {
    const exists = await env.USERS_DB.prepare("SELECT user_id FROM users WHERE email = ? LIMIT 1").bind(email).first();
    if (exists) return json({ error: "هذا البريد مسجّل مسبقاً. سجّل الدخول بدلاً من إنشاء حساب جديد." }, 409);
    return json({ error: "تعذّر إنشاء الحساب حالياً. حاول مرة أخرى." }, 500);
  }

  const session = await issueSession(env.USERS_DB, userId);
  const user = await env.USERS_DB.prepare(
    "SELECT user_id, username, email, balance, created_at FROM users WHERE user_id = ?"
  ).bind(userId).first();

  return json({ user: publicUser(user) }, 201, { "Set-Cookie": session.cookie });
}
