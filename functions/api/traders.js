import { json, readJson, requireUser, newId } from "../_lib/market.js";
const DEVELOPER="DS-181CA0127232379B";
export async function onRequestGet({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(a.user.user_id!==DEVELOPER)return json({error:"هذه الإدارة متاحة للمطوّر فقط."},403);
 const r=await env.USERS_DB.prepare("SELECT t.user_id,u.username,t.created_at FROM trusted_traders t JOIN users u ON u.user_id=t.user_id WHERE t.active=1 ORDER BY t.created_at DESC").all();
 return json({traders:r.results||[]});
}
export async function onRequestPost({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(a.user.user_id!==DEVELOPER)return json({error:"إضافة التجار متاحة للمطوّر فقط."},403);
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const id=String(d.userId||"").trim().toUpperCase();
 if(!/^DS-[A-F0-9]{16}$/.test(id)||id===DEVELOPER)return json({error:"رقم ID غير صحيح."},400);
 const user=await env.USERS_DB.prepare("SELECT user_id,username FROM users WHERE user_id=?").bind(id).first();
 if(!user)return json({error:"لم نعثر على حساب بهذا الرقم."},404);
 await env.USERS_DB.prepare("INSERT INTO trusted_traders(user_id,added_by,active) VALUES(?,?,1) ON CONFLICT(user_id) DO UPDATE SET active=1").bind(id,DEVELOPER).run();
 return json({success:true,trader:{id:user.user_id,username:user.username}});
}
export async function onRequestDelete({request,env}){
 const a=await requireUser(request,env);if(a.error)return a.error;
 if(a.user.user_id!==DEVELOPER)return json({error:"إدارة التجار متاحة للمطوّر فقط."},403);
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const id=String(d.userId||"").trim().toUpperCase();
 if(!/^DS-[A-F0-9]{16}$/.test(id))return json({error:"رقم ID غير صحيح."},400);
 await env.USERS_DB.prepare("UPDATE trusted_traders SET active=0 WHERE user_id=?").bind(id).run();
 return json({success:true});
}
