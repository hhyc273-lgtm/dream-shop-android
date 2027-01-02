import { json, requireUser, newId } from "../_lib/market.js";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function prontoRequest(path, apiKey, body) {
 const response = await fetch("https://api.getpronto.io/v1" + path, {
  method: "POST",
  headers: {
   "Authorization": "ApiKey " + apiKey,
   "Content-Type": "application/json",
   "Accept": "application/json"
  },
  body: JSON.stringify(body)
 });
 const data = await response.json().catch(() => ({}));
 if (!response.ok) {
  const message = data.error?.message || data.message || data.error || "تعذّر الاتصال بخدمة الصور.";
  throw new Error(String(message).slice(0, 220));
 }
 return data;
}

export async function onRequestPost({request, env}) {
 const auth = await requireUser(request, env);
 if (auth.error) return auth.error;

 const apiKey = env.GETPRONTO_API_KEY;
 if (!apiKey) return json({error:"مفتاح خدمة الصور غير مضبوط في Cloudflare."}, 503);

 const length = Number(request.headers.get("Content-Length") || 0);
 if (length > 3_000_000) return json({error:"حجم الصورة كبير جداً."}, 413);

 let data;
 try { data = await request.json(); }
 catch { return json({error:"بيانات الصورة غير صالحة."}, 400); }

 const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(String(data.image || ""));
 if (!match) return json({error:"صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WebP."}, 400);

 const mimeType = match[1];
 if (!ALLOWED_TYPES.has(mimeType)) return json({error:"نوع الصورة غير مدعوم."}, 400);

 let binary;
 try {
  const raw = atob(match[2]);
  if (raw.length > MAX_IMAGE_BYTES) return json({error:"يجب ألا يتجاوز حجم الصورة 2 ميغابايت."}, 413);
  binary = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) binary[i] = raw.charCodeAt(i);
 } catch {
  return json({error:"تعذّر قراءة الصورة."}, 400);
 }

 const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
 const filename = "dream-shop-" + newId("IMG").toLowerCase() + "." + ext;

 try {
  const presign = await prontoRequest("/upload/presign", apiKey, {
   filename,
   mimetype: mimeType,
   size: binary.byteLength,
   folderName: data.folderName === "dream-shop-chat" ? "dream-shop-chat" : data.folderName === "dream-shop-profile" ? "dream-shop-profile" : data.folderName === "dream-shop-withdrawals" ? "dream-shop-withdrawals" : "dream-shop-ads"
  });
  const uploadUrl = presign.uploadUrl || presign.data?.uploadUrl;
  const pendingUploadId = presign.pendingUploadId || presign.data?.pendingUploadId;
  if (!uploadUrl || !pendingUploadId) throw new Error("استجابة خدمة الصور غير مكتملة.");

  const stored = await fetch(uploadUrl, {
   method: "PUT",
   headers: {"Content-Type": mimeType},
   body: binary
  });
  if (!stored.ok) throw new Error("فشل رفع الصورة إلى مساحة التخزين.");

  const confirmed = await prontoRequest("/upload/confirm", apiKey, {pendingUploadId});
  const file = confirmed.file || confirmed.data?.file;
  const imageUrl = file?.secureUrl || file?.rawUrl;
  if (!imageUrl || !/^https:\/\/(?:api\.getpronto\.io|cdn\.getpronto\.io)\//.test(imageUrl)) {
   throw new Error("لم تُرجع خدمة الصور رابطاً صالحاً.");
  }

  return json({success:true, imageUrl, fileId:file.id || null}, 201);
 } catch (error) {
  return json({error: String(error.message || "تعذّر رفع الصورة.").slice(0, 240)}, 502);
 }
}
