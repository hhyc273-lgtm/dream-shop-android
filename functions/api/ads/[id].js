import { json, readJson, requireUser, asText } from "../../_lib/market.js";
export async function onRequestPatch({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const price=Number(data.price),description=asText(data.description,1500);
 if(!Number.isFinite(price)||price<=0||price>100000000||Math.abs(price-Math.round(price*100)/100)>1e-8)return json({error:"السعر غير صالح. استخدم حتى منزلتين عشريتين."},400);
 const r=await env.USERS_DB.prepare("UPDATE ads SET price=?,description=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND seller_id=? AND status='active'").bind(price,description,params.id,auth.user.user_id).run();
 return r.meta.changes?json({success:true}):json({error:"الإعلان غير موجود أو لم يعد قابلاً للتعديل."},404);
}
export async function onRequestDelete({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const r=await env.USERS_DB.prepare("UPDATE ads SET status='deleted',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND seller_id=? AND status='active'").bind(params.id,auth.user.user_id).run();
 return r.meta.changes?json({success:true}):json({error:"الإعلان غير موجود."},404);
}
