import { json, requireUser, readJson } from "../_lib/market.js";
const DEVELOPER="DS-181CA0127232379B";
const PACKS=[100,500,1000,2500,5600];
async function isTrader(db,id){if(id===DEVELOPER)return true;const r=await db.prepare("SELECT 1 AS yes FROM trusted_traders WHERE user_id=? AND active=1").bind(id).first();return !!r;}
export async function onRequestGet({request,env}){
 const url=new URL(request.url),traderId=String(url.searchParams.get("traderId")||"").trim().toUpperCase();
 if(traderId){
  const trader=await env.USERS_DB.prepare("SELECT u.user_id,u.username FROM users u WHERE u.user_id=? AND (u.user_id=? OR EXISTS(SELECT 1 FROM trusted_traders t WHERE t.user_id=u.user_id AND t.active=1))").bind(traderId,DEVELOPER).first();
  if(!trader)return json({error:"التاجر غير متاح حالياً."},404);
  const r=await env.USERS_DB.prepare("SELECT diamonds,price FROM trader_gem_prices WHERE trader_id=? ORDER BY diamonds").bind(traderId).all();
  return json({trader:{id:trader.user_id,username:trader.username},prices:r.results||[]});
 }
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(!await isTrader(env.USERS_DB,a.user.user_id))return json({error:"هذه الصفحة مخصصة للتجار المعتمدين."},403);
 const r=await env.USERS_DB.prepare("SELECT diamonds,price FROM trader_gem_prices WHERE trader_id=? ORDER BY diamonds").bind(a.user.user_id).all();
 return json({prices:r.results||[]});
}
export async function onRequestPut({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(!await isTrader(env.USERS_DB,a.user.user_id))return json({error:"إدارة الأسعار متاحة للتجار المعتمدين فقط."},403);
 if(a.user.user_id===DEVELOPER)await env.USERS_DB.prepare("INSERT OR IGNORE INTO trusted_traders(user_id,added_by,active) VALUES(?,?,1)").bind(DEVELOPER,DEVELOPER).run();
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 if(!Array.isArray(d.prices)||d.prices.length!==PACKS.length)return json({error:"أدخل أسعار الباقات الخمس."},400);
 const seen=new Set(),rows=[];
 for(const item of d.prices){const diamonds=Number(item.diamonds),price=Number(item.price);if(!PACKS.includes(diamonds)||seen.has(diamonds)||!Number.isSafeInteger(price)||price<1||price>100000000)return json({error:"تحقق من أسعار باقات الجواهر."},400);seen.add(diamonds);rows.push({diamonds,price});}
 if(PACKS.some(n=>!seen.has(n)))return json({error:"يجب تحديد سعر كل باقة."},400);
 await env.USERS_DB.batch(rows.map(x=>env.USERS_DB.prepare("INSERT INTO trader_gem_prices(trader_id,diamonds,price) VALUES(?,?,?) ON CONFLICT(trader_id,diamonds) DO UPDATE SET price=excluded.price,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(a.user.user_id,x.diamonds,x.price)));
 return json({success:true,prices:rows});
}
