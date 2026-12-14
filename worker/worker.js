/* MOMNOTE push server (Cloudflare Worker)
   เก็บเฉพาะ "ที่อยู่สำหรับส่ง push ของเครื่อง" และ "เวลาที่ต้องปลุก" เท่านั้น
   ไม่เก็บชื่อ, HN, รายละเอียดนัด หรือค่าน้ำตาล — ข้อความแจ้งเตือนถูกสร้างในเครื่องผู้ใช้เอง
   สำรองออนไลน์: เก็บเฉพาะข้อมูลที่เข้ารหัสมาจากเครื่องแล้ว (อ่านไม่ได้ถ้าไม่มีรหัสกู้คืน) ล่าสุด 1 ชุด + สำเนารายวันย้อนหลัง 45 วัน
   ต้องผูก KV namespace ชื่อตัวแปร KV และตั้ง Cron Trigger: * * * * * */
const ALLOWED_ORIGIN = "https://directorz911.github.io";
const SUBJECT = "https://directorz911.github.io/momnote/";
const PUSH_HOSTS = [".push.apple.com", "fcm.googleapis.com", ".push.services.mozilla.com", ".notify.windows.com"];
const MAX_SUBS = 20, MAX_TIMES = 300;

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
const cors = { "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...cors } });

async function vapid(env) {
  let v = await env.KV.get("vapid", "json");
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = { publicKey: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), privateJwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
    await env.KV.put("vapid", JSON.stringify(v));
  }
  return v;
}
function validEndpoint(ep) {
  try { const u = new URL(ep); return u.protocol === "https:" && PUSH_HOSTS.some(h => u.hostname === h || u.hostname.endsWith(h)); } catch (e) { return false; }
}
// push แบบไม่มีเนื้อหา: service worker ในเครื่องจะอ่านข้อมูลในเครื่องแล้วสร้างข้อความเอง
async function sendPush(endpoint, v) {
  const unsigned = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT });
  const key = await crypto.subtle.importKey("jwk", v.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return fetch(endpoint, { method: "POST", headers: { Authorization: `vapid t=${unsigned}.${b64u(sig)}, k=${v.publicKey}`, TTL: "3600", Urgency: "high" } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const m = url.pathname.match(/^\/backup\/([0-9a-f]{64})$/);
      if (m && req.method === "GET") {
        const d = url.searchParams.get("date") || "";
        const val = await env.KV.get("b:" + m[1] + (/^\d{4}-\d{2}-\d{2}$/.test(d) ? ":" + d : ""));
        return val ? new Response(val, { headers: cors }) : json({ error: "none" }, 404);
      }
      if (m && req.method === "POST") {
        if (req.headers.get("Origin") !== ALLOWED_ORIGIN) return json({ error: "origin" }, 403);
        const body = await req.text();
        if (!body || body.length > 600000 || !/^[A-Za-z0-9+\/=]+$/.test(body)) return json({ error: "body" }, 400);
        const day = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
        await env.KV.put("b:" + m[1], body);
        await env.KV.put("b:" + m[1] + ":" + day, body, { expirationTtl: 45 * 86400 });
        return json({ ok: true, day });
      }
      if (req.method === "GET" && url.pathname === "/ics") {
        const raw = Uint8Array.from(atob((url.searchParams.get("d") || "").replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        if (raw.length < 20 || raw.length > 6000 || new TextDecoder().decode(raw.subarray(0, 15)) !== "BEGIN:VCALENDAR") return json({ error: "ics" }, 400);
        return new Response(raw, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="momnote.ics"', "Cache-Control": "no-store" } });
      }
      if (req.method === "GET" && url.pathname === "/key") return json({ publicKey: (await vapid(env)).publicKey });
      if (req.method === "POST" && (url.pathname === "/sync" || url.pathname === "/test")) {
        if (req.headers.get("Origin") !== ALLOWED_ORIGIN) return json({ error: "origin" }, 403);
        const b = await req.json(), ep = b && b.sub && b.sub.endpoint;
        if (!validEndpoint(ep)) return json({ error: "endpoint" }, 400);
        const subs = (await env.KV.get("subs", "json")) || {};
        if (url.pathname === "/test") {
          if (!subs[ep]) return json({ error: "unknown" }, 404);
          const r = await sendPush(ep, await vapid(env));
          return json({ ok: r.ok, status: r.status });
        }
        const now = Date.now();
        const times = [...new Set((Array.isArray(b.times) ? b.times : []).map(Number).filter(t => Number.isFinite(t) && t > now && t < now + 400 * 864e5))].sort((x, y) => x - y).slice(0, MAX_TIMES);
        if (!subs[ep] && Object.keys(subs).length >= MAX_SUBS) return json({ error: "full" }, 429);
        subs[ep] = { times, at: now };
        await env.KV.put("subs", JSON.stringify(subs));
        return json({ ok: true, count: times.length });
      }
      if (req.method === "GET" && url.pathname === "/") return new Response("MOMNOTE push ok", { headers: cors });
      return json({ error: "not found" }, 404);
    } catch (e) { return json({ error: "server" }, 500); }
  },
  async scheduled(event, env) {
    const subs = (await env.KV.get("subs", "json")) || {}, now = Date.now(); let changed = false, v = null;
    for (const ep of Object.keys(subs)) {
      const s = subs[ep], due = s.times.filter(t => t <= now + 30000);
      if (!due.length) continue;
      changed = true; s.times = s.times.filter(t => t > now + 30000);
      if (!due.some(t => t > now - 15 * 60000)) continue; // เก่าเกิน 15 นาที ไม่ส่ง
      try { v = v || await vapid(env); const r = await sendPush(ep, v); if (r.status === 404 || r.status === 410) delete subs[ep]; } catch (e) { }
    }
    if (changed) await env.KV.put("subs", JSON.stringify(subs));
  }
};
