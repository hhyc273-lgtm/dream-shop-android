import { json, sameOrigin, readJson, currentUser } from "./auth.js";
export { json, sameOrigin, readJson, currentUser };
export async function requireUser(request, env) {
 if (!sameOrigin(request)) return { error: json({error:"طلب غير مسموح."},403) };
 if (!env.USERS_DB) return { error: json({error:"قاعدة البيانات غير متاحة."},503) };
 const user=await currentUser(request,env);
 if (!user) return { error: json({error:"سجّل الدخول أولاً."},401) };
 return { user };
}
export function newId(prefix="DS") { return prefix+"-"+crypto.randomUUID().replaceAll("-","").toUpperCase(); }
export function asText(value,max=1000) { return String(value ?? "").trim().slice(0,max); }
