const CACHE = "momnote-v14";
const FILES = ["./", "index.html", "data.js", "push-config.js", "app.js", "style.css", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png", "manifest.webmanifest"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network first, fall back to cache (so updates arrive, and the app still opens offline)
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then(r => {
      if (r.ok && new URL(e.request.url).origin === location.origin) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html")))
  );
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    if (cs.length) return cs[0].focus();
    return self.clients.openWindow("./");
  }));
});

/* ---------- push ตอนปิดแอป: เซิร์ฟเวอร์แค่ปลุก ข้อความสร้างจากข้อมูลในเครื่อง ---------- */
try { importScripts("data.js"); } catch (e) { }
function kvOpen() { return new Promise((res, rej) => { const r = indexedDB.open("momnote", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function kvGet(k) { const db = await kvOpen(); return new Promise(res => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); }
async function kvPut(k, v) { const db = await kvOpen(); return new Promise(res => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); }
async function pushMessage(now) {
  let title = "MOMNOTE 🔔", body = "มีการแจ้งเตือนจาก MOMNOTE แตะเพื่อเปิดแอป", tag = "momnote";
  try {
    const raw = await kvGet("state"), S = raw ? JSON.parse(raw) : null;
    if (S) {
      let best = null;
      for (const a of S.appts || []) { const t = new Date(`${a.date}T${a.time}`).getTime(); for (const m of a.remind || []) { const due = t - m * 6e4; if (now >= due - 9e4 && now - due < 20 * 6e4 && (!best || due > best.due)) best = { a, m, t, due }; } }
      if (best) {
        const { a, m, t } = best, mins = Math.round((t - now) / 6e4), d = new Date(t);
        const when = mins <= 0 ? "ถึงเวลานัดแล้ว" : mins < 90 ? `อีก ${mins} นาที` : mins < 1440 ? `อีก ${Math.round(mins / 60)} ชั่วโมง` : mins < 2160 ? "พรุ่งนี้" : `อีก ${Math.round(mins / 1440)} วัน`;
        title = `📅 นัดหมอ: ${a.title}`; tag = `appt-${a.id}-${m}`;
        body = `${when} • ${d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })} เวลา ${a.time} น.${S.profile && S.profile.hospital ? " • " + S.profile.hospital : ""}${a.note ? " • " + a.note : ""}`;
        const fired = (await kvGet("pushFired")) || []; for (const x of a.remind || []) if (now >= t - x * 6e4 - 9e4) fired.push(a.id + ":" + x); await kvPut("pushFired", fired.slice(-200));
      } else if (S.profile && S.profile.lmp) {
        const [y, mo, dd] = S.profile.lmp.split("-").map(Number), n = new Date(now);
        const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(y, mo - 1, dd)) / 864e5), week = Math.floor(days / 7);
        if (days % 7 === 0 && week >= 1 && week <= 42 && typeof WEEKS !== "undefined") {
          const w = WEEKS[Math.min(40, week)], tri = week < 14 ? 1 : week < 28 ? 2 : 3;
          title = `👶 ${S.profile.baby ? "น้อง" + S.profile.baby : "ลูกน้อย"}อายุครรภ์ ${week} สัปดาห์แล้ว`; body = `ไตรมาส ${tri} • ตัวประมาณ${w.like} • ${w.t}`; tag = "week-" + week;
        }
      }
    }
  } catch (e) { }
  return { title, body, tag };
}
self.addEventListener("push", e => e.waitUntil((async () => {
  const now = Date.now(); let m = null, err = "";
  try { m = await pushMessage(now); await self.registration.showNotification(m.title, { body: m.body, tag: m.tag, icon: "icon-192.png", badge: "icon-192.png" }); }
  catch (x) { err = String(x && x.message || x); try { await self.registration.showNotification("MOMNOTE 🔔", { body: "มีการแจ้งเตือนจาก MOMNOTE แตะเพื่อเปิดแอป" }); } catch (y) { err += " / " + String(y && y.message || y); } }
  // บันทึกไว้ให้หน้าตั้งค่าแสดงว่าเครื่องได้รับสัญญาณจริงหรือไม่
  try { const log = (await kvGet("pushLog")) || []; log.push({ t: now, title: m && m.title, err }); await kvPut("pushLog", log.slice(-10)); } catch (z) { }
})()));
