import { json, requireUser, newId, asText } from "../_lib/market.js";

function validImageUrl(value) {
 if (typeof value !== "string" || value.length > 1000) return false;
 try {
  const url = new URL(value);
  return url.protocol === "https:" &&
   (url.hostname === "api.getpronto.io" || url.hostname === "cdn.getpronto.io");
 } catch { return false; }
}

export async function onRequestGet({request,env}) {
 const user=await (async()=>{try{return await (await import("../_lib/auth.js")).currentUser(request,env)}catch{return null}})();
 const mine=new URL(request.url).searchParams.get("mine")==="1";
 if(mine&&!user)return json({error:"سجّل الدخول أولاً."},401);
 const rows=mine
  ? await env.USERS_DB.prepare("SELECT a.*, (SELECT group_concat(image_url, '|') FROM ad_images i WHERE i.ad_id=a.id ORDER BY i.sort_order) AS images FROM ads a WHERE a.seller_id=? AND a.status!='deleted' ORDER BY a.created_at DESC").bind(user.user_id).all()
  : await env.USERS_DB.prepare("SELECT a.id,a.seller_id,a.title,a.account_level,a.skins_count,a.upgraded_weapons,a.max_weapons,a.price,a.description,a.link_info,a.server,a.status,a.created_at,a.updated_at,a.views_count,u.username AS seller_name,(SELECT group_concat(image_url, '|') FROM ad_images i WHERE i.ad_id=a.id ORDER BY i.sort_order) AS images FROM ads a JOIN users u ON u.user_id=a.seller_id WHERE a.status='active' ORDER BY a.created_at DESC LIMIT 100").all();
 return json({ads:rows.results||[]});
}

export async function onRequestPost({request,env}) {
 const auth=await requireUser(request,env); if(auth.error)return auth.error;
 if(auth.user.user_id!=="DS-181CA0127232379B")return json({error:"نشر الإعلانات متاح لحساب المطوّر فقط حالياً."},403);
 const length=Number(request.headers.get("Content-Length")||0);
 if(length>20000)return json({error:"بيانات الإعلان كبيرة جداً."},413);
 let data;try{data=await request.json()}catch{return json({error:"بيانات غير صالحة."},400)}
 const level=Number(data.level),skins=Number(data.skins),upgraded=Number(data.upgraded),max=Number(data.max),price=Number(data.price),description=asText(data.description,1500),linkInfo=asText(data.linkInfo,2000),deliveryNote1=asText(data.deliveryNote1,2000),deliveryNote2=asText(data.deliveryNote2,2000),server=asText(data.server,80);
 const images=Array.isArray(data.images)?data.images:[];
 if(!Number.isInteger(level)||level<1||level>500||![skins,upgraded,max].every(Number.isSafeInteger)||skins<0||upgraded<0||max<0||!Number.isFinite(price)||price<=0||price>100000000||Math.abs(price-Math.round(price*100)/100)>1e-8)return json({error:"تحقق من بيانات الإعلان والسعر (حتى منزلتين عشريتين)."},400);
 if(images.length<1||images.length>20||images.some(x=>!x||!validImageUrl(typeof x==="string"?x:x.imageUrl)||((typeof x==="object"&&x.fileId!=null)&&!/^[-A-Za-z0-9_]{1,160}$/.test(String(x.fileId)))))return json({error:"أرفق صورة واحدة على الأقل (حتى 20 صورة) بصيغة صالحة."},400);
 if(!server)return json({error:"حدد سيرفر الحساب."},400);
 const id=newId("AD"), statements=[
  env.USERS_DB.prepare("INSERT INTO ads (id,seller_id,title,account_level,skins_count,upgraded_weapons,max_weapons,price,description,link_info,delivery_note_1,delivery_note_2,server) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,auth.user.user_id,"حساب فري فاير - مستوى "+level,level,skins,upgraded,max,price,description,linkInfo,deliveryNote1,deliveryNote2,server),
  ...images.map((item,i)=>env.USERS_DB.prepare("INSERT INTO ad_images(id,ad_id,image_url,sort_order,file_id) VALUES(?,?,?,?,?)").bind(newId("IMG"),id,typeof item==="string"?item:item.imageUrl,i,typeof item==="string"?null:item.fileId))
 ];
 await env.USERS_DB.batch(statements);
 return json({success:true,id},201);
}
