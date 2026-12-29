import { json, requireUser, readJson } from "../../_lib/market.js";

export async function onRequestPost({request,env}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 let data;try{data=await readJson(request)}catch{return json({error:"بيانات غير صالحة."},400)}
 const uid=auth.user.user_id,action=String(data.action||""),id=String(data.conversationId||"").slice(0,80);
 const conversation=await env.USERS_DB.prepare("SELECT id,user_low,user_high,CASE WHEN user_low=? THEN user_high ELSE user_low END AS other_id FROM conversations WHERE id=? AND (user_low=? OR user_high=?)").bind(uid,id,uid,uid).first();
 if(!conversation)return json({error:"المحادثة غير موجودة."},404);
 if(action==="mute"||action==="unmute"){
  if(action==="mute")await env.USERS_DB.prepare("INSERT OR IGNORE INTO conversation_mutes(user_id,conversation_id) VALUES(?,?)").bind(uid,id).run();
  else await env.USERS_DB.prepare("DELETE FROM conversation_mutes WHERE user_id=? AND conversation_id=?").bind(uid,id).run();
  return json({success:true,muted:action==="mute"});
 }
 if(action==="delete"){
  await env.USERS_DB.prepare("INSERT INTO conversation_hidden(user_id,conversation_id,hidden_at) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(user_id,conversation_id) DO UPDATE SET hidden_at=excluded.hidden_at").bind(uid,id).run();
  return json({success:true,deleted:true});
 }
 if(action==="block"||action==="unblock"){
  const target=conversation.other_id;
  if(action==="block")await env.USERS_DB.prepare("INSERT OR IGNORE INTO user_blocks(blocker_id,blocked_id) VALUES(?,?)").bind(uid,target).run();
  else await env.USERS_DB.prepare("DELETE FROM user_blocks WHERE blocker_id=? AND blocked_id=?").bind(uid,target).run();
  return json({success:true,blocked:action==="block"});
 }
 return json({error:"الإجراء غير معروف."},400);
}
