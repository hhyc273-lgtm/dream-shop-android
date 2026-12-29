import { json, sameOrigin } from "../../_lib/auth.js";

export async function onRequestGet({request,env}) {
 if(!sameOrigin(request)) return json({error:"طلب غير مسموح."},403);
 if(!env.USERS_DB) return json({error:"قاعدة البيانات غير متاحة."},503);
 const url=new URL(request.url);
 const query=String(url.searchParams.get("q")||"").trim().slice(0,64);
 if(query.length<2) return json({users:[]});
 const id=query.toUpperCase();
 const rows=await env.USERS_DB.prepare(
  `SELECT u.user_id,u.username,u.created_at,
   (SELECT COUNT(*) FROM follows f WHERE f.followed_id=u.user_id) AS followers_count,
   (SELECT COUNT(*) FROM follows f WHERE f.follower_id=u.user_id) AS following_count,
   EXISTS(SELECT 1 FROM user_presence p WHERE p.user_id=u.user_id AND p.last_seen>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds')) AS is_online
   FROM users u
   LEFT JOIN user_settings s ON s.user_id=u.user_id
   WHERE COALESCE(s.public_profile,1)=1
    AND (u.user_id=? OR u.username LIKE ?)
   ORDER BY CASE WHEN u.user_id=? THEN 0 ELSE 1 END,u.username COLLATE NOCASE
   LIMIT 20`
 ).bind(id,"%"+query+"%",id).all();
 return json({users:(rows.results||[]).map(u=>({id:u.user_id,username:u.username,createdAt:u.created_at,followers:Number(u.followers_count||0),following:Number(u.following_count||0),isOnline:!!u.is_online}))});
}
