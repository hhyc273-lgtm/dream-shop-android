import { json, readJson } from "../_lib/market.js";
import { currentUser } from "../_lib/auth.js";

function cookieValue(request,name){
 const raw=request.headers.get("Cookie")||"";
 for(const part of raw.split(";")){const item=part.trim();if(item.startsWith(name+"="))return item.slice(name.length+1)}
 return "";
}
export async function onRequestPost({request,env}) {
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const adId=String(data.adId||"").trim();
 if(!adId||adId.length>100)return json({error:"الإعلان غير صالح."},400);
 const ad=await env.USERS_DB.prepare("SELECT seller_id,views_count FROM ads WHERE id=? AND status IN ('active','sold') LIMIT 1").bind(adId).first();
 if(!ad)return json({error:"الإعلان غير متاح."},404);
 const user=await currentUser(request,env);
 if(user?.user_id===ad.seller_id)return json({success:true,views:Number(ad.views_count||0),counted:false});
 let viewerId=user?.user_id||cookieValue(request,"ds_viewer"),setCookie="";
 if(!viewerId||!/^[A-Za-z0-9-]{20,80}$/.test(viewerId)){
  viewerId="V-"+crypto.randomUUID();
  setCookie="ds_viewer="+viewerId+"; Max-Age=31536000; Path=/; Secure; SameSite=Lax";
 }
 const inserted=await env.USERS_DB.prepare("INSERT OR IGNORE INTO ad_views(ad_id,viewer_id,created_at) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(adId,viewerId).run();
 if(Number(inserted.meta?.changes||0)>0){
  const updated=await env.USERS_DB.prepare("UPDATE ads SET views_count=COALESCE(views_count,0)+1 WHERE id=? RETURNING views_count").bind(adId).first();
  return json({success:true,views:Number(updated?.views_count||0),counted:true},200,setCookie?{"Set-Cookie":setCookie}:{});
 }
 const current=await env.USERS_DB.prepare("SELECT views_count FROM ads WHERE id=?").bind(adId).first();
 return json({success:true,views:Number(current?.views_count||0),counted:false},200,setCookie?{"Set-Cookie":setCookie}:{});
}
