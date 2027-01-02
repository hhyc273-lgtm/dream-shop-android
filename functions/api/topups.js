import { json, requireUser, readJson, newId } from "../_lib/market.js";
const DEVELOPER="DS-181CA0127232379B";
const MAX_AMOUNT=1000000;
const clean=(v,n)=>String(v??"").trim().slice(0,n);
export async function onRequestGet({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 const admin=a.user.user_id===DEVELOPER;
 const rows=admin
  ? await env.USERS_DB.prepare("SELECT t.id,t.user_id,u.username,t.amount,t.sender_name,t.transfer_reference,t.status,t.created_at,t.processed_at FROM topup_requests t JOIN users u ON u.user_id=t.user_id ORDER BY CASE t.status WHEN 'pending' THEN 0 ELSE 1 END,t.created_at DESC LIMIT 100").all()
  : await env.USERS_DB.prepare("SELECT id,amount,sender_name,transfer_reference,status,created_at,processed_at FROM topup_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 30").bind(a.user.user_id).all();
 return json({success:true,admin,requests:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات الطلب غير صالحة."},400)}
 const amount=Number(d.amount),senderName=clean(d.senderName,100),reference=clean(d.transferReference,100);
 if(!Number.isSafeInteger(amount)||![5,10,25,50,100].includes(amount))return json({error:"اختر إحدى باقات الشحن المتاحة."},400);
 if(senderName.length<2||reference.length<5)return json({error:"أدخل اسم المرسل ورقم العملية أو مرجع الحوالة بشكل صحيح."},400);
 const duplicate=await env.USERS_DB.prepare("SELECT id FROM topup_requests WHERE user_id=? AND transfer_reference=? AND status IN ('pending','approved') LIMIT 1").bind(a.user.user_id,reference).first();
 if(duplicate)return json({error:"رقم العملية مستخدم مسبقاً في طلب شحن."},409);
 const id=newId("TP");
 await env.USERS_DB.prepare("INSERT INTO topup_requests(id,user_id,amount,sender_name,transfer_reference,status) VALUES(?,?,?,?,?,'pending')").bind(id,a.user.user_id,amount,senderName,reference).run();
 return json({success:true,request:{id,amount,status:"pending"}},201);
}
export async function onRequestPatch({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(a.user.user_id!==DEVELOPER)return json({error:"هذه العملية متاحة لإدارة المتجر فقط."},403);
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const id=clean(d.requestId,80),status=String(d.status||"");
 if(!/^TP-[A-F0-9]{32}$/.test(id)||!["approved","rejected"].includes(status))return json({error:"بيانات معالجة الطلب غير صحيحة."},400);
 if(status==="approved"){
  await env.USERS_DB.batch([
   env.USERS_DB.prepare("UPDATE topup_requests SET status='approved',processed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),processed_by=? WHERE id=? AND status='pending'").bind(a.user.user_id,id),
   env.USERS_DB.prepare("UPDATE users SET balance=balance+(SELECT amount FROM topup_requests WHERE id=? AND status='approved') WHERE user_id=(SELECT user_id FROM topup_requests WHERE id=? AND status='approved') AND NOT EXISTS(SELECT 1 FROM wallet_transactions WHERE type='deposit' AND reference_id=?)").bind(id,id,id),
   env.USERS_DB.prepare("INSERT INTO wallet_transactions(id,user_id,amount,type,reference_id,note) SELECT ?,user_id,amount,'deposit',id,'شحن رصيد عبر شام كاش بعد التحقق اليدوي' FROM topup_requests WHERE id=? AND status='approved' AND NOT EXISTS(SELECT 1 FROM wallet_transactions WHERE type='deposit' AND reference_id=?)").bind(newId("TX"),id,id)
  ]);
 }else{
  await env.USERS_DB.prepare("UPDATE topup_requests SET status='rejected',processed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),processed_by=? WHERE id=? AND status='pending'").bind(a.user.user_id,id).run();
 }
 const row=await env.USERS_DB.prepare("SELECT id,status FROM topup_requests WHERE id=?").bind(id).first();
 if(!row)return json({error:"طلب الشحن غير موجود."},404);
 if(row.status!==status)return json({error:"تمت معالجة هذا الطلب مسبقاً."},409);
 return json({success:true,request:row});
}
