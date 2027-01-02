import { json, sameOrigin, currentUser } from "../../_lib/auth.js";
export async function onRequestGet({request,env,params}) {
 if(!sameOrigin(request))return json({error:"طلب غير مسموح."},403);
 if(!env.USERS_DB)return json({error:"قاعدة البيانات غير متاحة."},503);
 const id=String(params.id||"").trim().toUpperCase().slice(0,40);
 if(!/^DS-[A-F0-9]{16}$/.test(id))return json({error:"رقم ID غير صحيح."},400);
 const viewer=await currentUser(request,env);
 const user=await env.USERS_DB.prepare(`SELECT u.user_id,u.username,u.created_at,COALESCE(s.public_profile,1) AS public_profile,COALESCE(s.bio,'') AS bio,s.avatar_url,
 CASE WHEN u.user_id='DS-181CA0127232379B' OR EXISTS(SELECT 1 FROM trusted_traders t WHERE t.user_id=u.user_id AND t.active=1) THEN 1 ELSE 0 END AS is_trader
 FROM users u LEFT JOIN user_settings s ON s.user_id=u.user_id WHERE u.user_id=? LIMIT 1`).bind(id).first();
 if(!user||(!user.public_profile&&viewer?.user_id!==user.user_id))return json({error:"هذا الحساب غير موجود أو أن صفحته خاصة."},404);
 const [counts,follow,ads]=await Promise.all([
  env.USERS_DB.prepare("SELECT (SELECT COUNT(*) FROM follows WHERE followed_id=?) AS followers,(SELECT COUNT(*) FROM follows WHERE follower_id=?) AS following").bind(id,id).first(),
  viewer&&viewer.user_id!==id?env.USERS_DB.prepare("SELECT 1 AS yes FROM follows WHERE follower_id=? AND followed_id=?").bind(viewer.user_id,id).first():Promise.resolve(null),
  env.USERS_DB.prepare(`SELECT a.id,a.title,a.account_level,a.skins_count,a.upgraded_weapons,a.max_weapons,a.price,a.description,a.created_at,(SELECT group_concat(image_url,'|') FROM (SELECT image_url FROM ad_images WHERE ad_id=a.id ORDER BY sort_order)) AS images FROM ads a WHERE a.seller_id=? AND a.status='active' ORDER BY a.created_at DESC LIMIT 12`).bind(id).all()
 ]);
 const presence=await env.USERS_DB.prepare("SELECT 1 AS online FROM user_presence WHERE user_id=? AND last_seen>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds')").bind(id).first();
 return json({profile:{id:user.user_id,username:user.username,createdAt:user.created_at,bio:user.bio||"",avatarUrl:user.avatar_url||null,isOnline:!!presence,isDeveloper:user.user_id==="DS-181CA0127232379B",isTrader:!!user.is_trader,followers:Number(counts?.followers||0),following:Number(counts?.following||0),isFollowing:!!follow,canFollow:!viewer||viewer.user_id!==id},ads:ads.results||[]});
}
