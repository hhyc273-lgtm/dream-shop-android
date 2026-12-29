import { json, requireUser } from "../_lib/market.js";
export async function onRequestGet({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 const r=await env.USERS_DB.prepare("SELECT id,amount,type,reference_id,note,created_at FROM wallet_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 100").bind(a.user.user_id).all();
 const u=await env.USERS_DB.prepare("SELECT balance FROM users WHERE user_id=?").bind(a.user.user_id).first();
 return json({balance:Number(u?.balance||0),transactions:r.results||[]});
}
