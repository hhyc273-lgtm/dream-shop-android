import { json, readJson, requireUser } from "../_lib/market.js";

const allowedLanguages = new Set(["ar", "en"]);

export async function onRequestGet({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let s=await env.USERS_DB.prepare("SELECT notifications,public_profile,language,bio,avatar_url,avatar_file_id FROM user_settings WHERE user_id=?").bind(a.user.user_id).first();
 if(!s){await env.USERS_DB.prepare("INSERT OR IGNORE INTO user_settings(user_id) VALUES(?)").bind(a.user.user_id).run();s={notifications:1,public_profile:1,language:"ar",bio:"",avatar_url:null,avatar_file_id:null};}
 return json({settings:{notifications:!!s.notifications,publicProfile:!!s.public_profile,language:allowedLanguages.has(s.language)?s.language:"ar",bio:s.bio||"",avatarUrl:s.avatar_url||null,avatarFileId:s.avatar_file_id||null}});
}

export async function onRequestPatch({request,env}) {
 const a=await requireUser(request,env);if(a.error)return a.error;
 let d;try{d=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const existing=await env.USERS_DB.prepare("SELECT notifications,public_profile,language,bio,avatar_url,avatar_file_id FROM user_settings WHERE user_id=?").bind(a.user.user_id).first();
 const notifications=typeof d.notifications==="boolean"?(d.notifications?1:0):Number(existing?.notifications??1);
 const publicProfile=typeof d.publicProfile==="boolean"?(d.publicProfile?1:0):Number(existing?.public_profile??1);
 const language=d.language===undefined?(existing?.language||"ar"):String(d.language);
 if(!allowedLanguages.has(language))return json({error:"اللغة المختارة غير مدعومة."},400);
 const bio=d.bio===undefined?(existing?.bio||""):String(d.bio).trim();
 if([...bio].length>500)return json({error:"يجب ألا يتجاوز نص الملف الشخصي 500 حرف."},400);
 let avatarUrl=d.avatarUrl===undefined?(existing?.avatar_url||null):(d.avatarUrl===null?null:String(d.avatarUrl));
 let avatarFileId=d.avatarFileId===undefined?(existing?.avatar_file_id||null):(d.avatarFileId===null?null:String(d.avatarFileId));
 if(avatarUrl && !/^https:\/\/(?:api\.getpronto\.io|cdn\.getpronto\.io)\//.test(avatarUrl))return json({error:"رابط الصورة غير صالح."},400);
 if(avatarFileId && avatarFileId.length>180)return json({error:"معرّف الصورة غير صالح."},400);
 await env.USERS_DB.prepare(
  "INSERT INTO user_settings(user_id,notifications,public_profile,language,bio,avatar_url,avatar_file_id) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET notifications=excluded.notifications,public_profile=excluded.public_profile,language=excluded.language,bio=excluded.bio,avatar_url=excluded.avatar_url,avatar_file_id=excluded.avatar_file_id,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')"
 ).bind(a.user.user_id,notifications,publicProfile,language,bio,avatarUrl,avatarFileId).run();
 return json({success:true,settings:{notifications:!!notifications,publicProfile:!!publicProfile,language,bio,avatarUrl,avatarFileId}});
}
