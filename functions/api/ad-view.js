import { json, readJson } from "../_lib/market.js";

export async function onRequestPost({request,env}) {
 let data;
 try { data=await readJson(request); } catch { return json({error:"بيانات غير صالحة."},400); }
 const adId=String(data.adId||"").trim();
 if(!adId || adId.length>100) return json({error:"الإعلان غير صالح."},400);
 const result=await env.USERS_DB.prepare(
  "UPDATE ads SET views_count=COALESCE(views_count,0)+1 WHERE id=? AND status IN ('active','sold') RETURNING views_count"
 ).bind(adId).first();
 if(!result) return json({error:"الإعلان غير متاح."},404);
 return json({success:true,views:Number(result.views_count||0)});
}
