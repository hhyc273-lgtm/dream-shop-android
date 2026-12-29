import { json, sameOrigin, currentUser, readJson } from "../_lib/auth.js";

export async function onRequestPost({request,env}) {
 if(!sameOrigin(request)) return json({error:"طلب غير مسموح."},403);
 if(!env.USERS_DB) return json({error:"قاعدة البيانات غير متاحة."},503);
 const viewer=await currentUser(request,env);
 if(!viewer) return json({error:"سجّل الدخول أولاً."},401);
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const targetId=String(data.userId||"").trim().toUpperCase().slice(0,40);
 if(!/^DS-[A-F0-9]{16}$/.test(targetId)) return json({error:"رقم الحساب غير صحيح."},400);
 if(targetId===viewer.user_id) return json({error:"لا يمكنك متابعة حسابك."},400);
 const target=await env.USERS_DB.prepare(
  "SELECT u.user_id FROM users u LEFT JOIN user_settings s ON s.user_id=u.user_id WHERE u.user_id=? AND COALESCE(s.public_profile,1)=1"
 ).bind(targetId).first();
 if(!target) return json({error:"هذا الحساب غير متاح للمتابعة."},404);
 await env.USERS_DB.prepare("INSERT OR IGNORE INTO follows(follower_id,followed_id) VALUES(?,?)").bind(viewer.user_id,targetId).run();
 const count=await env.USERS_DB.prepare("SELECT COUNT(*) AS n FROM follows WHERE followed_id=?").bind(targetId).first();
 return json({success:true,following:true,followers:Number(count?.n||0)});
}

export async function onRequestDelete({request,env}) {
 if(!sameOrigin(request)) return json({error:"طلب غير مسموح."},403);
 if(!env.USERS_DB) return json({error:"قاعدة البيانات غير متاحة."},503);
 const viewer=await currentUser(request,env);
 if(!viewer) return json({error:"سجّل الدخول أولاً."},401);
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const targetId=String(data.userId||"").trim().toUpperCase().slice(0,40);
 if(!/^DS-[A-F0-9]{16}$/.test(targetId)) return json({error:"رقم الحساب غير صحيح."},400);
 await env.USERS_DB.prepare("DELETE FROM follows WHERE follower_id=? AND followed_id=?").bind(viewer.user_id,targetId).run();
 const count=await env.USERS_DB.prepare("SELECT COUNT(*) AS n FROM follows WHERE followed_id=?").bind(targetId).first();
 return json({success:true,following:false,followers:Number(count?.n||0)});
}
