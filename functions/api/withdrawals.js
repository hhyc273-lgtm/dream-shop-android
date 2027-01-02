import { json, requireUser, readJson, newId } from "../_lib/market.js";
const DEVELOPER="DS-181CA0127232379B";
const METHODS=new Set(["binance","shamcash"]);
const MAX_AMOUNT=100000000;
function clean(value,max){return String(value??"").trim().slice(0,max);}
function validQr(url){return !url||(/^https:\/\/(?:api\.getpronto\.io|cdn\.getpronto\.io)\//.test(url));}
export async function onRequestGet({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 const admin=a.user.user_id===DEVELOPER;
 const rows=admin
  ? await env.USERS_DB.prepare("SELECT w.id,w.user_id,u.username,w.amount,w.method,w.recipient_name,w.recipient_account,w.qr_url,w.status,w.created_at FROM withdrawal_requests w JOIN users u ON u.user_id=w.user_id ORDER BY CASE w.status WHEN 'pending' THEN 0 ELSE 1 END,w.created_at DESC LIMIT 100").all()
  : await env.USERS_DB.prepare("SELECT id,user_id,amount,method,recipient_name,recipient_account,qr_url,status,created_at FROM withdrawal_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 30").bind(a.user.user_id).all();
 const user=await env.USERS_DB.prepare("SELECT balance FROM users WHERE user_id=?").bind(a.user.user_id).first();
 return json({success:true,admin,requests:rows.results||[],balance:Number(user?.balance||0)});
}
export async function onRequestPost({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات الطلب غير صالحة."},400)}
 const amount=Number(d.amount),method=String(d.method||""),recipientName=clean(d.recipientName,100),recipientAccount=clean(d.recipientAccount,160),qrUrl=clean(d.qrUrl,500);
 if(!Number.isSafeInteger(amount)||amount<1||amount>MAX_AMOUNT)return json({error:"أدخل عدد عملات صحيحاً."},400);
 if(!METHODS.has(method))return json({error:"طريقة السحب غير مدعومة."},400);
 if(recipientName.length<2||recipientAccount.length<3)return json({error:"أدخل اسم صاحب الحساب وبيانات الاستلام بشكل صحيح."},400);
 if(!validQr(qrUrl))return json({error:"رابط صورة QR غير صالح."},400);
 const id=newId("WD");
 await env.USERS_DB.batch([
  env.USERS_DB.prepare("INSERT INTO withdrawal_requests(id,user_id,amount,method,recipient_name,recipient_account,qr_url,status) SELECT ?,?,?,?,?,?,?, 'pending' FROM users WHERE user_id=? AND balance>=?").bind(id,a.user.user_id,amount,method,recipientName,recipientAccount,qrUrl||null,a.user.user_id,amount),
  env.USERS_DB.prepare("UPDATE users SET balance=balance-?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND EXISTS(SELECT 1 FROM withdrawal_requests WHERE id=? AND status='pending')").bind(amount,a.user.user_id,id),
  env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,user_id,-amount,'withdrawal',id,'حجز رصيد لطلب سحب قيد المراجعة' FROM withdrawal_requests WHERE id=? AND status='pending'").bind(newId("TX"),id)
 ]);
 const row=await env.USERS_DB.prepare("SELECT id,amount,method,status FROM withdrawal_requests WHERE id=? AND user_id=?").bind(id,a.user.user_id).first();
 if(!row)return json({error:"رصيدك غير كافٍ لإرسال طلب السحب."},400);
 const user=await env.USERS_DB.prepare("SELECT balance FROM users WHERE user_id=?").bind(a.user.user_id).first();
 return json({success:true,request:row,balance:Number(user?.balance||0)},201);
}
export async function onRequestPatch({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(a.user.user_id!==DEVELOPER)return json({error:"هذه العملية متاحة لإدارة المتجر فقط."},403);
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const id=clean(d.requestId,80),status=String(d.status||"");
 if(!/^WD-[A-F0-9]{32}$/.test(id)||!["paid","rejected"].includes(status))return json({error:"بيانات معالجة الطلب غير صحيحة."},400);
 if(status==="paid"){
  await env.USERS_DB.prepare("UPDATE withdrawal_requests SET status='paid',processed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),processed_by=? WHERE id=? AND status='pending'").bind(a.user.user_id,id).run();
 }else{
  await env.USERS_DB.batch([
   env.USERS_DB.prepare("UPDATE withdrawal_requests SET status='rejected',processed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),processed_by=? WHERE id=? AND status='pending'").bind(a.user.user_id,id),
   env.USERS_DB.prepare("UPDATE users SET balance=balance+(SELECT amount FROM withdrawal_requests WHERE id=? AND status='rejected') WHERE user_id=(SELECT user_id FROM withdrawal_requests WHERE id=? AND status='rejected') AND EXISTS(SELECT 1 FROM withdrawal_requests WHERE id=? AND status='rejected') AND NOT EXISTS(SELECT 1 FROM wallet_transactions WHERE type='adjustment' AND reference_id=?)").bind(id,id,id,id),
   env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,user_id,amount,'adjustment',id,'إرجاع العملات بعد رفض طلب السحب' FROM withdrawal_requests WHERE id=? AND status='rejected' AND NOT EXISTS(SELECT 1 FROM wallet_transactions WHERE type='adjustment' AND reference_id=?)").bind(newId("TX"),id,id)
  ]);
 }
 const row=await env.USERS_DB.prepare("SELECT id,status FROM withdrawal_requests WHERE id=?").bind(id).first();
 if(!row)return json({error:"طلب السحب غير موجود."},404);
 if(row.status!==status)return json({error:"تمت معالجة هذا الطلب مسبقاً."},409);
 return json({success:true,request:row});
}