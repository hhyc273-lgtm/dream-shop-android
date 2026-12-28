import { json, hasDb, currentUser, publicUser } from "../../_lib/auth.js";

export async function onRequestGet({ request, env }) {
  if (!hasDb(env)) return json({ error: "قاعدة بيانات المستخدمين غير مربوطة بعد." }, 503);
  const user = await currentUser(request, env);
  if (!user) return json({ authenticated: false }, 401);
  return json({ authenticated: true, user: publicUser(user) });
}
