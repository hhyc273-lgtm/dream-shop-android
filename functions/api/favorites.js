import { json, readJson, requireUser } from "../_lib/market.js";
export async function onRequestGet({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 const r=await env.USERS_DB.prepare("SELECT a.*,u.username AS seller_name FROM favorites f JOIN ads a ON a.id=f.ad_id JOIN users u ON u.user_id=a.seller_id WHERE f.user_id=? AND a.status!='deleted' ORDER BY f.created_at DESC").bind(a.user.user_id).all();
 return json({favorites:r.results||[]});
}
export async function onRequestPost({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const id=String(d.adId||"");
 const ad=await env.USERS_DB.prepare("SELECT id FROM ads WHERE id=? AND status='active'").bind(id).first();
 if(!ad)return json({error:"الإعلان غير متاح."},404);
 await env.USERS_DB.prepare("INSERT OR IGNORE INTO favorites(user_id,ad_id) VALUES(?,?)").bind(a.user.user_id,id).run();
 return json({success:true});
}
export async function onRequestDelete({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 await env.USERS_DB.prepare("DELETE FROM favorites WHERE user_id=? AND ad_id=?").bind(a.user.user_id,String(d.adId||"")).run();
 return json({success:true});
}
