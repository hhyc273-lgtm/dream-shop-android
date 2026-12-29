import { json, readJson, requireUser } from "../_lib/market.js";
export async function onRequestGet({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let s=await env.USERS_DB.prepare("SELECT notifications,public_profile FROM user_settings WHERE user_id=?").bind(a.user.user_id).first();
 if(!s){await env.USERS_DB.prepare("INSERT OR IGNORE INTO user_settings(user_id) VALUES(?)").bind(a.user.user_id).run();s={notifications:1,public_profile:1};}
 return json({settings:{notifications:!!s.notifications,publicProfile:!!s.public_profile}});
}
export async function onRequestPatch({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const n=d.notifications?1:0,p=d.publicProfile?1:0;
 await env.USERS_DB.prepare("INSERT INTO user_settings(user_id,notifications,public_profile) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET notifications=excluded.notifications,public_profile=excluded.public_profile,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(a.user.user_id,n,p).run();
 return json({success:true,settings:{notifications:!!n,publicProfile:!!p}});
}
