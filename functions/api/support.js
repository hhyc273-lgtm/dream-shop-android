import { json, readJson, requireUser, newId } from "../_lib/market.js";
export async function onRequestGet({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 const r=await env.USERS_DB.prepare("SELECT id,subject,message,status,reply,created_at,updated_at FROM support_tickets WHERE user_id=? ORDER BY created_at DESC").bind(a.user.user_id).all();
 return json({tickets:r.results||[]});
}
export async function onRequestPost({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const subject=String(d.subject||"").trim().slice(0,100),message=String(d.message||"").trim().slice(0,3000);
 if(subject.length<3||message.length<10)return json({error:"اكتب عنواناً واضحاً ورسالة لا تقل عن 10 أحرف."},400);
 const id=newId("TKT");
 await env.USERS_DB.prepare("INSERT INTO support_tickets(id,user_id,subject,message) VALUES(?,?,?,?)").bind(id,a.user.user_id,subject,message).run();
 return json({success:true,id},201);
}
