import { json, requireUser } from "../_lib/market.js";

export async function onRequestPost({request,env}) {
 const auth=await requireUser(request,env);if(auth.error)return auth.error;
 await env.USERS_DB.prepare("INSERT INTO user_presence(user_id,last_seen) VALUES(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(user_id) DO UPDATE SET last_seen=excluded.last_seen WHERE user_presence.last_seen < strftime('%Y-%m-%dT%H:%M:%fZ','now','-35 seconds')").bind(auth.user.user_id).run();
 return json({success:true});
}
