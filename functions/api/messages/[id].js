import { json, requireUser, newId, readJson } from "../../_lib/market.js";

async function getConversation(db,id,uid) {
 return db.prepare(
  `SELECT c.id,c.user_low,c.user_high,
    CASE WHEN c.user_low=? THEN u2.user_id ELSE u1.user_id END AS other_id,
    CASE WHEN c.user_low=? THEN u2.username ELSE u1.username END AS other_name
   FROM conversations c JOIN users u1 ON u1.user_id=c.user_low JOIN users u2 ON u2.user_id=c.user_high
   WHERE c.id=? AND (c.user_low=? OR c.user_high=?) LIMIT 1`
 ).bind(uid,uid,id,uid,uid).first();
}
export async function onRequestGet({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const uid=auth.user.user_id,id=String(params.id||"").slice(0,80);
 const conversation=await getConversation(env.USERS_DB,id,uid);
 if(!conversation)return json({error:"المحادثة غير موجودة."},404);
 await env.USERS_DB.prepare("UPDATE messages SET read_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL").bind(id,uid).run();
 const rows=await env.USERS_DB.prepare("SELECT id,sender_id,body,created_at,read_at FROM messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 100").bind(id).all();
 return json({conversation:{id:conversation.id,otherId:conversation.other_id,otherName:conversation.other_name},messages:(rows.results||[]).reverse()});
}
export async function onRequestPost({request,env,params}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 const uid=auth.user.user_id,id=String(params.id||"").slice(0,80);
 const conversation=await getConversation(env.USERS_DB,id,uid);
 if(!conversation)return json({error:"المحادثة غير موجودة."},404);
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const body=String(data.body||"").trim();
 if(!body||body.length>2000)return json({error:"اكتب رسالة من حرف واحد إلى 2000 حرف."},400);
 const messageId=newId("MSG");
 await env.USERS_DB.batch([
  env.USERS_DB.prepare("INSERT INTO messages(id,conversation_id,sender_id,body) VALUES(?,?,?,?)").bind(messageId,id,uid,body),
  env.USERS_DB.prepare("UPDATE conversations SET last_message_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id)
 ]);
 const message=await env.USERS_DB.prepare("SELECT id,sender_id,body,created_at,read_at FROM messages WHERE id=?").bind(messageId).first();
 return json({success:true,message},201);
}
