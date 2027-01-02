import { json, requireUser, readJson } from "../../_lib/market.js";

function oneEmoji(value){
 const text=String(value||"").trim();
 if(!text||text.length>32||/[\\s\\p{L}\\p{N}]/u.test(text)||! /\\p{Extended_Pictographic}/u.test(text))return false;
 try{return [...new Intl.Segmenter("en",{granularity:"grapheme"}).segment(text)].length===1}catch{return [...text].length<=8}
}

export async function onRequestPost({request,env}){
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const uid=auth.user.user_id,messageId=String(data.messageId||"").trim().slice(0,80),emoji=String(data.emoji||"").trim();
 if(!messageId||messageId.length>80)return json({error:"الرسالة غير صالحة."},400);
 const message=await env.USERS_DB.prepare(
  "SELECT m.id,m.conversation_id,CASE WHEN c.user_low=? THEN c.user_high ELSE c.user_low END AS other_id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=? AND (c.user_low=? OR c.user_high=?) AND NOT EXISTS(SELECT 1 FROM message_hidden h WHERE h.message_id=m.id AND h.user_id=?) LIMIT 1"
 ).bind(uid,messageId,uid,uid,uid).first();
 if(!message)return json({error:"الرسالة غير موجودة."},404);
 const blocked=await env.USERS_DB.prepare("SELECT 1 AS yes FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(uid,message.other_id,message.other_id,uid).first();
 if(blocked)return json({error:"لا يمكن التفاعل مع رسائل هذه المحادثة."},403);
 if(!emoji){
  await env.USERS_DB.prepare("DELETE FROM message_reactions WHERE message_id=? AND user_id=?").bind(messageId,uid).run();
 }else{
  if(!oneEmoji(emoji))return json({error:"اختر إيموجي واحداً صالحاً."},400);
  const current=await env.USERS_DB.prepare("SELECT emoji FROM message_reactions WHERE message_id=? AND user_id=?").bind(messageId,uid).first();
  if(current?.emoji===emoji)await env.USERS_DB.prepare("DELETE FROM message_reactions WHERE message_id=? AND user_id=?").bind(messageId,uid).run();
  else await env.USERS_DB.prepare("INSERT INTO message_reactions(message_id,user_id,emoji) VALUES(?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji,created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(messageId,uid,emoji).run();
 }
 const rows=await env.USERS_DB.prepare("SELECT emoji,COUNT(*) AS count,SUM(CASE WHEN user_id=? THEN 1 ELSE 0 END) AS mine FROM message_reactions WHERE message_id=? GROUP BY emoji ORDER BY MIN(created_at)").bind(uid,messageId).all();
 return json({success:true,reactions:(rows.results||[]).map(r=>({emoji:r.emoji,count:Number(r.count||0),mine:Number(r.mine||0)>0}))});
}
