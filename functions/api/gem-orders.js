import { json, requireUser, readJson, newId } from "../_lib/market.js";
const DEVELOPER="DS-181CA0127232379B";
const MEMBERSHIPS=["monthly","weekly","weekly_lite"];
function validPlayerId(value){return /^[0-9]{5,20}$/.test(value);}
async function isTrader(db,id){if(id===DEVELOPER)return true;const r=await db.prepare("SELECT 1 AS yes FROM trusted_traders WHERE user_id=? AND active=1").bind(id).first();return !!r;}
async function refundOverdue(db,column,userId){
 const due=await db.prepare("SELECT id FROM gem_orders WHERE "+column+"=? AND status='pending' AND refunded_at IS NULL AND created_at<=datetime('now','-24 hours') LIMIT 100").bind(userId).all();
 for(const row of due.results||[]){
  await db.batch([
   db.prepare("INSERT OR IGNORE INTO gem_order_refunds(order_id,buyer_id,amount) SELECT id,buyer_id,amount FROM gem_orders WHERE id=? AND status='pending' AND refunded_at IS NULL AND created_at<=datetime('now','-24 hours')").bind(row.id),
   db.prepare("UPDATE users SET balance=ROUND(balance+(SELECT amount FROM gem_order_refunds WHERE order_id=?),2) WHERE user_id=(SELECT buyer_id FROM gem_order_refunds WHERE order_id=?) AND EXISTS(SELECT 1 FROM gem_order_refunds WHERE order_id=? AND refunded_at IS NULL)").bind(row.id,row.id,row.id),
   db.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,buyer_id,amount,'refund',order_id,'إرجاع تلقائي لطلب شحن تجاوز 24 ساعة' FROM gem_order_refunds WHERE order_id=? AND refunded_at IS NULL").bind(newId("RF"),row.id),
   db.prepare("UPDATE gem_order_refunds SET refunded_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id=? AND refunded_at IS NULL").bind(row.id),
   db.prepare("UPDATE gem_orders SET refunded_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND refunded_at IS NULL AND EXISTS(SELECT 1 FROM gem_order_refunds WHERE order_id=? AND refunded_at IS NOT NULL)").bind(row.id,row.id)
  ]);
 }
}
export async function onRequestGet({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(await isTrader(env.USERS_DB,a.user.user_id)){
  await refundOverdue(env.USERS_DB,"trader_id",a.user.user_id);
  const r=await env.USERS_DB.prepare("SELECT o.id,o.buyer_id,o.player_id,o.diamonds,o.membership_code,o.amount,o.status,o.refunded_at,o.created_at,u.username AS buyer_name FROM gem_orders o JOIN users u ON u.user_id=o.buyer_id LEFT JOIN gem_order_history_hidden h ON h.order_id=o.id AND h.user_id=? WHERE o.trader_id=? AND h.order_id IS NULL ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END,o.created_at DESC LIMIT 100").bind(a.user.user_id,a.user.user_id).all();
  return json({orders:r.results||[],view:"trader"});
 }
 await refundOverdue(env.USERS_DB,"buyer_id",a.user.user_id);
 const r=await env.USERS_DB.prepare("SELECT o.id,o.trader_id,o.player_id,o.diamonds,o.membership_code,o.amount,o.status,o.refunded_at,o.created_at,o.completed_at,u.username AS trader_name FROM gem_orders o JOIN users u ON u.user_id=o.trader_id LEFT JOIN gem_order_history_hidden h ON h.order_id=o.id AND h.user_id=? WHERE o.buyer_id=? AND h.order_id IS NULL ORDER BY o.created_at DESC LIMIT 100").bind(a.user.user_id,a.user.user_id).all();
 return json({orders:r.results||[],view:"buyer"});
}
export async function onRequestDelete({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 const trader=await isTrader(env.USERS_DB,a.user.user_id);
 await refundOverdue(env.USERS_DB,trader?"trader_id":"buyer_id",a.user.user_id);
 const column=trader?"trader_id":"buyer_id";
 await env.USERS_DB.prepare("INSERT OR IGNORE INTO gem_order_history_hidden(user_id,order_id) SELECT ?,id FROM gem_orders WHERE "+column+"=? AND (status='completed' OR refunded_at IS NOT NULL)").bind(a.user.user_id,a.user.user_id).run();
 return json({success:true});
}
export async function onRequestPost({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const traderId=String(d.traderId||"").trim().toUpperCase(),itemType=String(d.itemType||"diamonds"),playerId=String(d.playerId||"").trim();
 const membershipCode=itemType==="membership"?String(d.membershipCode||""):"";
 const diamonds=itemType==="membership"?100:Number(d.diamonds);
 if(!/^DS-[A-F0-9]{16}$/.test(traderId)||!validPlayerId(playerId)||(itemType!=="diamonds"&&itemType!=="membership")||(itemType==="diamonds"&&![100,500,1000,2500,5600].includes(diamonds))||(itemType==="membership"&&!MEMBERSHIPS.includes(membershipCode)))return json({error:"تحقق من التاجر والباقة ورقم ID فري فاير."},400);
 if(traderId===a.user.user_id)return json({error:"لا يمكنك تقديم طلب شحن لنفسك."},400);
 const orderId=newId("GEM");
 const insert=itemType==="membership"
  ? env.USERS_DB.prepare("INSERT OR IGNORE INTO gem_orders(id,buyer_id,trader_id,player_id,diamonds,amount,status,membership_code) SELECT ?,?,?,?,?,p.price,'pending',? FROM trader_membership_prices p WHERE p.trader_id=? AND p.membership_code=? AND (p.trader_id=? OR EXISTS(SELECT 1 FROM trusted_traders t WHERE t.user_id=p.trader_id AND t.active=1)) AND EXISTS(SELECT 1 FROM users b WHERE b.user_id=? AND b.balance>=p.price)").bind(orderId,a.user.user_id,traderId,playerId,diamonds,membershipCode,traderId,membershipCode,DEVELOPER,a.user.user_id)
  : env.USERS_DB.prepare("INSERT OR IGNORE INTO gem_orders(id,buyer_id,trader_id,player_id,diamonds,amount,status,membership_code) SELECT ?,?,?,?,?,p.price,'pending','' FROM trader_gem_prices p WHERE p.trader_id=? AND p.diamonds=? AND (p.trader_id=? OR EXISTS(SELECT 1 FROM trusted_traders t WHERE t.user_id=p.trader_id AND t.active=1)) AND EXISTS(SELECT 1 FROM users b WHERE b.user_id=? AND b.balance>=p.price)").bind(orderId,a.user.user_id,traderId,playerId,diamonds,traderId,diamonds,DEVELOPER,a.user.user_id);
 await env.USERS_DB.batch([
  insert,
  env.USERS_DB.prepare("UPDATE users SET balance=ROUND(balance-(SELECT amount FROM gem_orders WHERE id=?),2) WHERE user_id=? AND EXISTS(SELECT 1 FROM gem_orders WHERE id=?)").bind(orderId,a.user.user_id,orderId),
  env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,buyer_id,-amount,'purchase',id,CASE WHEN membership_code<>'' THEN 'حجز طلب عضوية فري فاير' ELSE 'حجز طلب شحن جواهر' END FROM gem_orders WHERE id=? AND buyer_id=?").bind(newId("TX"),orderId,a.user.user_id)
 ]);
 let order=await env.USERS_DB.prepare("SELECT id,amount,diamonds,membership_code FROM gem_orders WHERE id=? AND buyer_id=?").bind(orderId,a.user.user_id).first();
 const duplicate=!order;
 if(duplicate){
  order=await env.USERS_DB.prepare("SELECT id,amount,diamonds,membership_code FROM gem_orders WHERE buyer_id=? AND trader_id=? AND player_id=? AND diamonds=? AND membership_code=? AND status='pending' AND refunded_at IS NULL ORDER BY created_at DESC LIMIT 1").bind(a.user.user_id,traderId,playerId,diamonds,membershipCode).first();
 }
 if(!order){
  const priceExists=itemType==="membership"
   ? await env.USERS_DB.prepare("SELECT 1 AS yes FROM trader_membership_prices WHERE trader_id=? AND membership_code=?").bind(traderId,membershipCode).first()
   : await env.USERS_DB.prepare("SELECT 1 AS yes FROM trader_gem_prices WHERE trader_id=? AND diamonds=?").bind(traderId,diamonds).first();
  if(!priceExists)return json({error:"هذه الباقة غير متاحة لدى التاجر حالياً."},400);
  return json({error:"رصيدك غير كافٍ لإتمام الطلب."},400);
 }
 const balance=await env.USERS_DB.prepare("SELECT balance FROM users WHERE user_id=?").bind(a.user.user_id).first();
 return json({success:true,orderId:order.id,amount:Number(order.amount),balance:Number(balance?.balance||0),duplicate,membershipCode:order.membership_code||""});
}
export async function onRequestPatch({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(!await isTrader(env.USERS_DB,a.user.user_id))return json({error:"تأكيد الطلب متاح للتاجر المعتمد فقط."},403);
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const id=String(d.orderId||"").trim();
 if(!/^GEM-[A-F0-9]{32}$/.test(id))return json({error:"رقم الطلب غير صحيح."},400);
 await refundOverdue(env.USERS_DB,"trader_id",a.user.user_id);
 await env.USERS_DB.batch([
  env.USERS_DB.prepare("INSERT OR IGNORE INTO gem_order_payouts(order_id,trader_id,amount,credited) SELECT id,trader_id,amount,0 FROM gem_orders WHERE id=? AND trader_id=? AND status='pending' AND refunded_at IS NULL").bind(id,a.user.user_id),
  env.USERS_DB.prepare("UPDATE gem_orders SET status='completed',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND trader_id=? AND status='pending' AND refunded_at IS NULL AND EXISTS(SELECT 1 FROM gem_order_payouts WHERE order_id=? AND credited=0)").bind(id,a.user.user_id,id),
  env.USERS_DB.prepare("UPDATE users SET balance=ROUND(balance+(SELECT amount FROM gem_order_payouts WHERE order_id=?),2) WHERE user_id=? AND EXISTS(SELECT 1 FROM gem_order_payouts WHERE order_id=? AND credited=0) AND EXISTS(SELECT 1 FROM gem_orders WHERE id=? AND status='completed')").bind(id,a.user.user_id,id,id),
  env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,p.trader_id,p.amount,'sale',p.order_id,'استلام قيمة طلب شحن جواهر أو عضوية' FROM gem_order_payouts p JOIN gem_orders o ON o.id=p.order_id WHERE p.order_id=? AND p.credited=0 AND o.status='completed' AND NOT EXISTS(SELECT 1 FROM wallet_transactions w WHERE w.user_id=p.trader_id AND w.type='sale' AND w.reference_id=p.order_id)").bind(newId("TX"),id),
  env.USERS_DB.prepare("UPDATE gem_order_payouts SET credited=1 WHERE order_id=? AND credited=0 AND EXISTS(SELECT 1 FROM wallet_transactions WHERE user_id=? AND type='sale' AND reference_id=?)").bind(id,a.user.user_id,id)
 ]);
 const order=await env.USERS_DB.prepare("SELECT id,status,amount,refunded_at FROM gem_orders WHERE id=? AND trader_id=?").bind(id,a.user.user_id).first();
 if(!order)return json({error:"لم نعثر على الطلب أو أنه لا يتبع حسابك."},404);
 if(order.refunded_at)return json({error:"انتهت مهلة الطلب وتم إرجاع العملات إلى المشتري."},409);
 if(order.status!=="completed")return json({error:"تعذّر تأكيد الطلب. ربما تم تأكيده مسبقاً."},409);
 return json({success:true,order});
}
