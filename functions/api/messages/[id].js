import { json, requireUser, newId, readJson } from "../../_lib/market.js";

async function getConversation(db,id,uid) {
 return db.prepare(
  `SELECT c.id,c.user_low,c.user_high,
    CASE WHEN c.user_low=? THEN u2.user_id ELSE u1.user_id END AS other_id,
    CASE WHEN c.user_low=? THEN u2.username ELSE u1.username END AS other_name,
    (SELECT us.avatar_url FROM user_settings us WHERE us.user_id=(CASE WHEN c.user_low=? THEN u2.user_id ELSE u1.user_id END) LIMIT 1) AS other_avatar_url
   FROM conversations c JOIN users u1 ON u1.user_id=c.user_low JOIN users u2 ON u2.user_id=c.user_high
   WHERE c.id=? AND (c.user_low=? OR c.user_high=?) LIMIT 1`
 ).bind(uid,uid,uid,id,uid,uid).first();
}
export async function onRequestGet({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const uid=auth.user.user_id,id=String(params.id||"").slice(0,80);
 const conversation=await getConversation(env.USERS_DB,id,uid);
 if(!conversation)return json({error:"المحادثة غير موجودة."},404);
 const blocked=await env.USERS_DB.prepare("SELECT 1 AS yes FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(uid,conversation.other_id,conversation.other_id,uid).first();
 if(blocked)return json({error:"لا يمكن فتح هذه المحادثة بسبب إعدادات الحظر."},403);
 await env.USERS_DB.prepare("UPDATE messages SET read_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL").bind(id,uid).run();
 const [rows,presence,mute]=await Promise.all([
  env.USERS_DB.prepare("SELECT messages.id,messages.sender_id,messages.body,messages.created_at,messages.read_at,messages.reply_to_id,rm.body AS reply_body,ru.username AS reply_sender_name FROM messages LEFT JOIN messages rm ON rm.id=messages.reply_to_id LEFT JOIN users ru ON ru.user_id=rm.sender_id WHERE messages.conversation_id=? AND NOT EXISTS(SELECT 1 FROM message_hidden mh WHERE mh.message_id=messages.id AND mh.user_id=?) ORDER BY messages.created_at DESC LIMIT 100").bind(id,uid).all(),
  env.USERS_DB.prepare("SELECT 1 AS online FROM user_presence WHERE user_id=? AND last_seen>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds')").bind(conversation.other_id).first(),
  env.USERS_DB.prepare("SELECT 1 AS muted FROM conversation_mutes WHERE user_id=? AND conversation_id=?").bind(uid,id).first()
 ]);
 const otherOnline=!!presence;
 const messages=(rows.results||[]).reverse().map(m=>({...m,receipt:m.sender_id!==uid?null:(m.read_at?"read":otherOnline?"delivered":"sent"),reactions:[]}));
 const reactions=messages.length?await env.USERS_DB.prepare(
  "SELECT message_id,emoji,COUNT(*) AS count,SUM(CASE WHEN user_id=? THEN 1 ELSE 0 END) AS mine FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id=? AND NOT EXISTS(SELECT 1 FROM message_hidden h WHERE h.message_id=messages.id AND h.user_id=?) ORDER BY created_at DESC LIMIT 100) GROUP BY message_id,emoji ORDER BY MIN(created_at)"
 ).bind(uid,id,uid).all():{results:[]};
 const byMessage=new Map();
 for(const r of reactions.results||[]){if(!byMessage.has(r.message_id))byMessage.set(r.message_id,[]);byMessage.get(r.message_id).push({emoji:r.emoji,count:Number(r.count||0),mine:Number(r.mine||0)>0});}
 for(const m of messages)m.reactions=byMessage.get(m.id)||[];
 return json({conversation:{id:conversation.id,otherId:conversation.other_id,otherName:conversation.other_name,otherAvatarUrl:conversation.other_avatar_url||null,otherOnline,isMuted:!!mute},messages});
}
export async function onRequestPost({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const uid=auth.user.user_id,id=String(params.id||"").slice(0,80);
 const conversation=await getConversation(env.USERS_DB,id,uid);
 if(!conversation)return json({error:"المحادثة غير موجودة."},404);
 const blocked=await env.USERS_DB.prepare("SELECT 1 AS yes FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(uid,conversation.other_id,conversation.other_id,uid).first();
 if(blocked)return json({error:"لا يمكن إرسال رسائل بين هذين الحسابين."},403);
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const body=String(data.body||"").trim();
 const imageUrl=String(data.imageUrl||"").trim();
 const replyToId=String(data.replyToId||"").slice(0,80)||null;
 if(replyToId){const target=await env.USERS_DB.prepare("SELECT id FROM messages WHERE id=? AND conversation_id=? LIMIT 1").bind(replyToId,id).first();if(!target)return json({error:"الرسالة التي تريد الرد عليها غير موجودة."},404)}
 const validImage=!imageUrl || (()=>{try{const u=new URL(imageUrl);return u.protocol==="https:"&&(u.hostname==="api.getpronto.io"||u.hostname==="cdn.getpronto.io")&&u.pathname.length>1}catch{return false}})();
 if(!validImage)return json({error:"رابط الصورة غير صالح."},400);
 if(imageUrl&&body)return json({error:"أرسل صورة أو رسالة نصية في كل مرة."},400);
 if(imageUrl&&imageUrl.length>1000)return json({error:"رابط الصورة طويل جداً."},400);
 if(!imageUrl&&(!body||body.length>2000))return json({error:"اكتب رسالة من حرف واحد إلى 2000 حرف."},400);
 const storedBody=imageUrl?"[[IMAGE]]"+imageUrl:body;
 const messageId=newId("MSG");
 await env.USERS_DB.batch([
  env.USERS_DB.prepare("INSERT INTO messages(id,conversation_id,sender_id,body,reply_to_id) VALUES(?,?,?,?,?)").bind(messageId,id,uid,storedBody,replyToId),
  env.USERS_DB.prepare("UPDATE conversations SET last_message_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id)
 ]);
 const message=await env.USERS_DB.prepare("SELECT id,sender_id,body,created_at,read_at,reply_to_id FROM messages WHERE id=?").bind(messageId).first();
 return json({success:true,message},201);
}

export async function onRequestDelete({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const uid=auth.user.user_id,id=String(params.id||"").slice(0,80);
 const conversation=await getConversation(env.USERS_DB,id,uid);
 if(!conversation)return json({error:"المحادثة غير موجودة."},404);
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const messageId=String(data.messageId||"").slice(0,80),scope=String(data.scope||"");
 if(!messageId||!["me","everyone"].includes(scope))return json({error:"طلب الحذف غير صالح."},400);
 const message=await env.USERS_DB.prepare("SELECT id,sender_id FROM messages WHERE id=? AND conversation_id=? LIMIT 1").bind(messageId,id).first();
 if(!message)return json({error:"الرسالة غير موجودة."},404);
 if(scope==="everyone"){
  if(message.sender_id!==uid)return json({error:"يمكنك حذف رسائلك أنت لدى الجميع فقط."},403);
  await env.USERS_DB.prepare("DELETE FROM messages WHERE id=? AND conversation_id=?").bind(messageId,id).run();
  await env.USERS_DB.prepare("UPDATE conversations SET last_message_at=COALESCE((SELECT MAX(created_at) FROM messages WHERE conversation_id=?),created_at) WHERE id=?").bind(id,id).run();
 }else{
  await env.USERS_DB.prepare("INSERT OR IGNORE INTO message_hidden(user_id,message_id) VALUES(?,?)").bind(uid,messageId).run();
 }
 return json({success:true});
}
