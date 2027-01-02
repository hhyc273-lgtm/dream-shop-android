import { json, readJson, requireUser, newId } from "../_lib/market.js";
export async function onRequestGet({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 const r=await env.USERS_DB.prepare("SELECT p.*,a.title,a.account_level,a.delivery_note_1,a.delivery_note_2 FROM purchases p JOIN ads a ON a.id=p.ad_id WHERE p.buyer_id=? ORDER BY p.created_at DESC").bind(a.user.user_id).all();
 return json({purchases:r.results||[]});
}
export async function onRequestPost({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const adId=String(d.adId||"");if(!adId)return json({error:"الإعلان غير محدد."},400);
 const purchaseId=newId("BUY"), buyer=a.user.user_id;
 try {
  await env.USERS_DB.batch([
   env.USERS_DB.prepare("INSERT INTO purchases(id,ad_id,buyer_id,seller_id,amount,status) SELECT ?,a.id,?,a.seller_id,a.price,'completed' FROM ads a JOIN users b ON b.user_id=? WHERE a.id=? AND a.status='active' AND a.seller_id<>? AND b.balance>=a.price").bind(purchaseId,buyer,buyer,adId,buyer),
   env.USERS_DB.prepare("UPDATE users SET balance=ROUND(balance-(SELECT amount FROM purchases WHERE id=?),2) WHERE user_id=? AND EXISTS(SELECT 1 FROM purchases WHERE id=?)").bind(purchaseId,buyer,purchaseId),
   env.USERS_DB.prepare("UPDATE users SET balance=ROUND(balance+(SELECT amount FROM purchases WHERE id=?),2) WHERE user_id=(SELECT seller_id FROM purchases WHERE id=?) AND EXISTS(SELECT 1 FROM purchases WHERE id=?)").bind(purchaseId,purchaseId,purchaseId),
   env.USERS_DB.prepare("UPDATE ads SET status='sold',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=(SELECT ad_id FROM purchases WHERE id=?) AND EXISTS(SELECT 1 FROM purchases WHERE id=?)").bind(purchaseId,purchaseId),
   env.USERS_DB.prepare("INSERT INTO image_cleanup_queue(id,file_id,ad_id,run_after,status,attempts,created_at) SELECT 'CLN-'||lower(hex(randomblob(12))),file_id,ad_id,datetime('now','+1 hour'),'pending',0,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM ad_images WHERE ad_id=(SELECT ad_id FROM purchases WHERE id=?) AND file_id IS NOT NULL AND EXISTS(SELECT 1 FROM purchases WHERE id=?)").bind(purchaseId,purchaseId),
   env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,buyer_id,-amount,'purchase',id,'شراء إعلان' FROM purchases WHERE id=?").bind(newId("TX"),purchaseId),
   env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,seller_id,amount,'sale',id,'بيع إعلان' FROM purchases WHERE id=?").bind(newId("TX"),purchaseId)
  ]);
 } catch(e) { return json({error:"تعذّر إتمام الشراء. ربما سبق بيع الإعلان."},409); }
 const done=await env.USERS_DB.prepare("SELECT id,amount FROM purchases WHERE id=? AND buyer_id=?").bind(purchaseId,buyer).first();
 if(!done){
  const bal=await env.USERS_DB.prepare("SELECT balance FROM users WHERE user_id=?").bind(buyer).first();
  const ad=await env.USERS_DB.prepare("SELECT price,status,seller_id FROM ads WHERE id=?").bind(adId).first();
  if(ad?.seller_id===buyer)return json({error:"لا يمكنك شراء إعلانك."},400);
  if(ad?.status!=="active")return json({error:"الإعلان لم يعد متاحاً."},409);
  if(Number(bal?.balance||0)<Number(ad?.price||0))return json({error:"رصيدك غير كافٍ لإتمام الشراء."},400);
  return json({error:"تعذّر إتمام الشراء."},409);
 }
 const fresh=await env.USERS_DB.prepare("SELECT balance FROM users WHERE user_id=?").bind(buyer).first();
 return json({success:true,purchaseId,amount:done.amount,balance:Number(fresh.balance)});
}
