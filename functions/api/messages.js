import { json, requireUser, newId, readJson } from "../_lib/market.js";

export async function onRequestGet({request,env}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const uid=auth.user.user_id;
 const rows=await env.USERS_DB.prepare(
  `SELECT c.id,c.last_message_at,
    CASE WHEN c.user_low=? THEN u2.user_id ELSE u1.user_id END AS other_id,
    CASE WHEN c.user_low=? THEN u2.username ELSE u1.username END AS other_name,
    (SELECT us.avatar_url FROM user_settings us WHERE us.user_id=(CASE WHEN c.user_low=? THEN u2.user_id ELSE u1.user_id END) LIMIT 1) AS other_avatar_url,
    (SELECT CASE WHEN body LIKE '[[IMAGE]]%' THEN '📷 صورة' ELSE body END FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
    (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.sender_id<>? AND m.read_at IS NULL) AS unread,
    EXISTS(SELECT 1 FROM conversation_mutes cm WHERE cm.user_id=? AND cm.conversation_id=c.id) AS is_muted,
    EXISTS(SELECT 1 FROM user_presence p WHERE p.user_id=(CASE WHEN c.user_low=? THEN c.user_high ELSE c.user_low END) AND p.last_seen>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds')) AS other_online
   FROM conversations c
   JOIN users u1 ON u1.user_id=c.user_low
   JOIN users u2 ON u2.user_id=c.user_high
   WHERE (c.user_low=? OR c.user_high=?)
    AND NOT EXISTS(SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=(CASE WHEN c.user_low=? THEN c.user_high ELSE c.user_low END)) OR (b.blocker_id=(CASE WHEN c.user_low=? THEN c.user_high ELSE c.user_low END) AND b.blocked_id=?))
    AND NOT EXISTS(SELECT 1 FROM conversation_hidden h WHERE h.user_id=? AND h.conversation_id=c.id AND h.hidden_at>=c.last_message_at)
   ORDER BY c.last_message_at DESC LIMIT 100`
 ).bind(uid,uid,uid,uid,uid,uid,uid,uid,uid,uid,uid,uid,uid).all();
 const conversations=rows.results||[];
 const unread=await env.USERS_DB.prepare(
  "SELECT COUNT(*) AS total FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE (c.user_low=? OR c.user_high=?) AND m.sender_id<>? AND m.read_at IS NULL AND NOT EXISTS(SELECT 1 FROM conversation_mutes cm WHERE cm.user_id=? AND cm.conversation_id=c.id) AND NOT EXISTS(SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=(CASE WHEN c.user_low=? THEN c.user_high ELSE c.user_low END)) OR (b.blocker_id=(CASE WHEN c.user_low=? THEN c.user_high ELSE c.user_low END) AND b.blocked_id=?))"
 ).bind(uid,uid,uid,uid,uid,uid,uid,uid).first();
 return json({conversations,unreadCount:Number(unread?.total||0)});
}

export async function onRequestPost({request,env}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const target=String(data.userId||"").trim().toUpperCase().slice(0,40);
 if(!/^DS-[A-F0-9]{16}$/.test(target))return json({error:"رقم الحساب غير صحيح."},400);
 if(target===auth.user.user_id)return json({error:"لا يمكنك مراسلة نفسك."},400);
 const exists=await env.USERS_DB.prepare(
  "SELECT u.user_id FROM users u LEFT JOIN user_settings s ON s.user_id=u.user_id WHERE u.user_id=? AND COALESCE(s.public_profile,1)=1"
 ).bind(target).first();
 if(!exists)return json({error:"هذا الحساب غير متاح للمراسلة."},404);
 const blocked=await env.USERS_DB.prepare("SELECT 1 AS yes FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(auth.user.user_id,target,target,auth.user.user_id).first();
 if(blocked)return json({error:"لا يمكن بدء محادثة مع هذا الحساب."},403);
 const low=[auth.user.user_id,target].sort()[0],high=[auth.user.user_id,target].sort()[1];
 await env.USERS_DB.prepare("INSERT OR IGNORE INTO conversations(id,user_low,user_high) VALUES(?,?,?)").bind(newId("CHAT"),low,high).run();
 const conversation=await env.USERS_DB.prepare("SELECT id FROM conversations WHERE user_low=? AND user_high=?").bind(low,high).first();
 return json({conversationId:conversation.id},201);
}
