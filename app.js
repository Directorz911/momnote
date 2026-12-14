"use strict";
/* MOMNOTE — ข้อมูลทั้งหมดเก็บใน localStorage ของเครื่องผู้ใช้เท่านั้น */
const KEY = "momnote.v1";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const thDate = (d, o = { day: "numeric", month: "long", year: "numeric" }) => d.toLocaleDateString("th-TH", o);
const thTime = d => d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

const DEFAULT = { profile: { name: "", hn: "", hospital: "", doctor: "", baby: "", lmp: "", gdm: true, tPre: 95, tPost: 120 }, appts: [], meals: {}, uterus: [], lastWeek: null };
let S = load();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null");
    if (d) return { ...DEFAULT, ...d, profile: { ...DEFAULT.profile, ...(d.profile || {}) } };
  } catch (e) { /* ใช้ค่าเริ่มต้น */ }
  return JSON.parse(JSON.stringify(DEFAULT));
}
/* เก็บข้อมูล 2 ที่: localStorage และ IndexedDB (สำเนาสำรอง กู้คืนอัตโนมัติถ้าที่แรกหาย) */
let idbReady = false, lsWarned = false;
function idbOpen() { return new Promise((res, rej) => { const r = indexedDB.open("momnote", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbPutKey(k, v) { try { const db = await idbOpen(); db.transaction("kv", "readwrite").objectStore("kv").put(v, k); } catch (e) { } }
async function idbGetKey(k) { try { const db = await idbOpen(); return await new Promise(res => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch (e) { return null; } }
async function idbSet(v) { try { const db = await idbOpen(); db.transaction("kv", "readwrite").objectStore("kv").put(v, "state"); } catch (e) { } }
async function idbGet() { try { const db = await idbOpen(); return await new Promise(res => { const q = db.transaction("kv").objectStore("kv").get("state"); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch (e) { return null; } }
function save() {
  S.savedAt = Date.now();
  const j = JSON.stringify(S);
  try { localStorage.setItem(KEY, j); } catch (e) { if (!lsWarned) { lsWarned = true; toast("เบราว์เซอร์นี้ไม่ให้เก็บข้อมูลถาวร (อาจเป็นโหมดส่วนตัว)"); } }
  if (idbReady) idbSet(j);
  if (typeof syncPush === "function") syncPush();
  if (typeof scheduleBackup === "function") scheduleBackup();
}
async function restoreCheck() {
  let hadLocal = false; try { hadLocal = !!localStorage.getItem(KEY); } catch (e) { }
  if (!hadLocal) {
    const j = await idbGet();
    if (j) { try { const d = JSON.parse(j); S = { ...DEFAULT, ...d, profile: { ...DEFAULT.profile, ...(d.profile || {}) } }; idbReady = true; save(); fillProfile(); render(); toast("กู้คืนข้อมูลเดิมแล้ว 💕"); return; } catch (e) { } }
  }
  idbReady = true; if (hadLocal) idbSet(JSON.stringify(S));
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
}
let toastTimer;
function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2400); }

/* ---------- อายุครรภ์ ---------- */
function ga(now = new Date()) {
  if (!S.profile.lmp) return null;
  const lmp = parseYmd(S.profile.lmp);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - lmp) / 864e5);
  if (days < 0) return null;
  const week = Math.floor(days / 7), day = days % 7;
  const edd = addDays(lmp, 280);
  return { days, week, day, edd, left: Math.round((edd - today) / 864e5), tri: week < 14 ? 1 : week < 28 ? 2 : 3, info: Math.min(40, Math.max(1, week)) };
}
const apptTime = a => new Date(`${a.date}T${a.time}`);

/* ---------- นำทาง ---------- */
function show(p) {
  $$(".page").forEach(x => x.hidden = x.id !== "p-" + p);
  $$("#nav button").forEach(b => b.classList.toggle("on", b.dataset.p === p));
  render(); window.scrollTo(0, 0);
}
function moreTab(t) {
  ["baby", "ex", "me", "set"].forEach(k => $("#t-" + k).hidden = k !== t);
  $$("#moreTabs button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
}
$("#nav").addEventListener("click", e => { const b = e.target.closest("button"); if (b) show(b.dataset.p); });
$("#moreTabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) moreTab(b.dataset.t); });
function go(p, t) { show(p); if (t) moreTab(t); }

/* ---------- หน้าหลัก ---------- */
function sugarFlag(v, kind) {
  if (v === "" || v == null) return null;
  const n = +v, lim = kind === "pre" ? S.profile.tPre : S.profile.tPost;
  return n < 70 ? "lo" : n > lim ? "hi" : "ok";
}
function renderHome() {
  const g = ga(), p = S.profile, now = new Date(), today = ymd(now);
  let h = "";
  if (!g) {
    h += `<div class="card hero"><div class="hi">ยินดีต้อนรับสู่ MOMNOTE 🌷</div><div class="big">เริ่มต้นกันเลย</div>
      <p>กรอกข้อมูลคุณแม่และวันแรกของประจำเดือนครั้งสุดท้าย (หรือกำหนดคลอด) เพื่อให้แอปนับอายุครรภ์อัตโนมัติ</p>
      <button class="primary" data-go="more:me">กรอกข้อมูลคุณแม่</button></div>`;
  } else {
    const w = WEEKS[g.info], pct = Math.min(100, Math.round(g.days / 280 * 100));
    h += `<div class="card hero"><div class="fruit" aria-hidden="true">${w.e}</div>
      <div class="hi">สวัสดีค่ะ ${esc(p.name ? "คุณแม่" + p.name.split(" ")[0] : "คุณแม่")} 🌷</div>
      <div class="big">${g.week} สัปดาห์ ${g.day} วัน</div>
      <div>${p.baby ? "น้อง" + esc(p.baby) : "ลูกน้อย"}ตัวประมาณ <b>${esc(w.like)}</b>${w.len ? ` • ยาว ~${w.len} ซม.` : ""}${w.wt ? ` • หนัก ~${fmtWt(w.wt)}` : ""}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <small>${g.left >= 0 ? `อีก ${g.left} วันถึงกำหนดคลอด (${thDate(g.edd)})` : `เลยกำหนดคลอดมา ${-g.left} วัน ควรปรึกษาคุณหมอ`}</small>
      <div class="tri">${[1, 2, 3].map(i => `<span class="${g.tri === i ? "on" : ""}">ไตรมาส ${i}</span>`).join("")}</div></div>`;
  }

  // ข้อมูลสำคัญ
  const al = [];
  const up = S.appts.filter(a => apptTime(a) >= now).sort((a, b) => apptTime(a) - apptTime(b));
  if (up.length) {
    const a = up[0], t = apptTime(a), dd = Math.round((parseYmd(a.date) - parseYmd(today)) / 864e5);
    al.push(["📅", `<b>นัดถัดไป: ${esc(a.title)}</b><br>${thDate(t)} เวลา ${a.time} น. (${dd === 0 ? "วันนี้" : dd === 1 ? "พรุ่งนี้" : "อีก " + dd + " วัน"})${a.note ? "<br><small>" + esc(a.note) + "</small>" : ""}`]);
  } else al.push(["📅", `ยังไม่มีนัดหมอที่กำลังจะถึง <button class="ghost small" data-go="appt">เพิ่มนัด</button>`]);
  if (g) al.push(["👶", `<b>สัปดาห์ที่ ${g.info}:</b> ${esc(WEEKS[g.info].t)} <button class="ghost small" data-go="more:baby">ดูเพิ่ม</button>`]);
  if (p.gdm) {
    const m = S.meals[today] || {}, miss = [["b", "เช้า"], ["l", "กลางวัน"], ["d", "เย็น"]].filter(([k]) => !(m[k] && m[k].food)).map(x => x[1]);
    const bad = [];
    [["b", "เช้า"], ["l", "กลางวัน"], ["d", "เย็น"], ["n", "นอน"]].forEach(([k, n]) => {
      const x = m[k] || {};
      const f1 = sugarFlag(x.pre, "pre"), f2 = sugarFlag(x.post, "post");
      if (f1 === "hi") bad.push(`ก่อน${n} ${x.pre} สูงกว่าเป้า`); if (f1 === "lo") bad.push(`ก่อน${n} ${x.pre} ต่ำ`);
      if (f2 === "hi") bad.push(`หลัง${n} ${x.post} สูงกว่าเป้า`); if (f2 === "lo") bad.push(`หลัง${n} ${x.post} ต่ำ`);
    });
    if (bad.length) al.push(["🩸", `<span class="bad">ค่าน้ำตาลวันนี้: ${esc(bad.join(" • "))}</span><br><small>หากผิดปกติต่อเนื่องหรือมีอาการ ควรแจ้งคุณหมอ</small>`]);
    al.push(["🍚", miss.length ? `วันนี้ยังไม่ได้บันทึกมื้อ${miss.join(" / ")} <button class="ghost small" data-go="food">บันทึก</button>` : "บันทึกอาหารครบ 3 มื้อแล้ว เก่งมากค่ะ 💕"]);
  }
  const hr = S.uterus.filter(u => u.type === "tight" && now - u.ts < 36e5).length;
  if (hr) al.push(["🤰", `<span class="${hr >= 6 ? "bad" : ""}">มดลูกหน่วง ${hr} ครั้งใน 1 ชั่วโมงที่ผ่านมา</span>${hr >= 6 ? "<br><small>หน่วงถี่ ควรติดต่อโรงพยาบาล</small>" : ""}`]);
  else if (g && g.week >= 28) al.push(["🤰", `เข้าไตรมาส 3 แล้ว หากรู้สึกมดลูกหน่วง บันทึกเวลาไว้ได้ <button class="ghost small" data-go="uterus">บันทึก</button>`]);
  h += `<div class="card"><h3>🔔 ข้อมูลสำคัญวันนี้</h3><ul class="alerts">${al.map(a => `<li><span class="ic">${a[0]}</span><div>${a[1]}</div></li>`).join("")}</ul></div>`;

  if (g) {
    const last = lastSugar();
    h += `<div class="grid">
      <div class="card tile peach"><small>อายุครรภ์</small><b>${g.week} สัปดาห์</b><small>+ ${g.day} วัน</small></div>
      <div class="card tile mint"><small>ไตรมาส</small><b>ที่ ${g.tri}</b><small>${["สัปดาห์ 1-13", "สัปดาห์ 14-27", "สัปดาห์ 28-40"][g.tri - 1]}</small></div>
      <div class="card tile sky"><small>กำหนดคลอด</small><b>${g.edd.getDate()} ${MONTHS_SHORT[g.edd.getMonth()]}</b><small>${g.edd.getFullYear() + 543}</small></div>
      <div class="card tile butter"><small>น้ำตาลล่าสุด</small><b>${last ? last.v : "–"}</b><small>${last ? esc(last.label) : "ยังไม่มีข้อมูล"}</small></div></div>`;
  }
  if (p.name || p.hn || p.hospital || p.doctor) {
    h += `<div class="card"><h3>🪪 บัตรคุณแม่</h3><dl class="idcard">
      <dt>ชื่อ - สกุล</dt><dd>${esc(p.name) || "–"}</dd><dt>HN</dt><dd>${esc(p.hn) || "–"}</dd>
      <dt>โรงพยาบาล</dt><dd>${esc(p.hospital) || "–"}</dd><dt>คุณหมอ</dt><dd>${esc(p.doctor) || "–"}</dd>
      <dt>ชื่อลูก</dt><dd>${esc(p.baby) || "–"}</dd></dl></div>`;
  }
  $("#p-home").innerHTML = h;
}
function fmtWt(g) { return g >= 1000 ? (g / 1000).toFixed(1) + " กก." : g + " ก."; }
function lastSugar() {
  const ds = Object.keys(S.meals).sort().reverse();
  const order = [["n", "post", "หลังมื้อก่อนนอน"], ["n", "pre", "ก่อนนอน"], ["d", "post", "หลังเย็น"], ["d", "pre", "ก่อนเย็น"], ["l", "post", "หลังกลางวัน"], ["l", "pre", "ก่อนกลางวัน"], ["b", "post", "หลังเช้า"], ["b", "pre", "ก่อนเช้า"]];
  for (const d of ds) for (const [k, f, n] of order) { const v = S.meals[d][k] && S.meals[d][k][f]; if (v !== "" && v != null) return { v, label: `${n} ${parseYmd(d).getDate()} ${MONTHS_SHORT[parseYmd(d).getMonth()]}` }; }
  return null;
}
$("#p-home").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) { const [p, t] = b.dataset.go.split(":"); go(p, t); } });

/* ---------- นัดหมอ ---------- */
let calM = new Date(); calM.setDate(1); let calSel = ymd(new Date());
function renderAppt() {
  $("#calTitle").textContent = calM.toLocaleDateString("th-TH", { month: "long", year: "numeric" });
  const first = new Date(calM.getFullYear(), calM.getMonth(), 1), n = new Date(calM.getFullYear(), calM.getMonth() + 1, 0).getDate();
  const has = new Set(S.appts.map(a => a.date)), today = ymd(new Date());
  let h = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"].map(d => `<div class="dow">${d}</div>`).join("") + "<div></div>".repeat(first.getDay());
  for (let i = 1; i <= n; i++) {
    const d = ymd(new Date(calM.getFullYear(), calM.getMonth(), i));
    h += `<button type="button" data-d="${d}" class="${d === today ? "today " : ""}${has.has(d) ? "has " : ""}${d === calSel ? "sel" : ""}" aria-label="${i}${has.has(d) ? " มีนัด" : ""}">${i}</button>`;
  }
  $("#cal").innerHTML = h;
  const f = $("#apptForm"); if (!f.date.value) f.date.value = calSel;
  const now = new Date(), list = [...S.appts].sort((a, b) => apptTime(a) - apptTime(b));
  const upc = list.filter(a => apptTime(a) >= now), past = list.filter(a => apptTime(a) < now).reverse();
  $("#apptList").innerHTML = [...upc, ...past].map(a => {
    const t = apptTime(a);
    return `<div class="card item ${t < now ? "past" : ""}"><div class="when"><b>${t.getDate()}</b>${MONTHS_SHORT[t.getMonth()]}</div>
      <div class="body"><b>${esc(a.title)}</b><br>${a.time} น.${a.note ? " • " + esc(a.note) : ""}
      <div class="acts"><button class="ghost small" data-ics="${a.id}">เพิ่มลงปฏิทินมือถือ</button><button class="ghost small" data-del="${a.id}">ลบ</button></div></div></div>`;
  }).join("") || `<p class="hint">ยังไม่มีนัดหมาย</p>`;
}
$("#calPrev").onclick = () => { calM.setMonth(calM.getMonth() - 1); renderAppt(); };
$("#calNext").onclick = () => { calM.setMonth(calM.getMonth() + 1); renderAppt(); };
$("#cal").addEventListener("click", e => { const b = e.target.closest("button[data-d]"); if (!b) return; calSel = b.dataset.d; $("#apptForm").date.value = calSel; renderAppt(); });
$("#apptForm").addEventListener("submit", e => {
  e.preventDefault(); const f = e.target;
  S.appts.push({ id: uid(), title: f.elements.title.value.trim(), date: f.date.value, time: f.time.value, note: f.note.value.trim(), remind: $$("input[name=r]:checked", f).map(x => +x.value), fired: {} });
  save(); f.elements.title.value = ""; f.note.value = ""; renderAppt(); toast("บันทึกนัดหมายแล้ว 📅"); askNotif(true);
  calAskAppt = S.appts[S.appts.length - 1]; $("#calAskText").textContent = `${calAskAppt.title} • ${thDate(apptTime(calAskAppt))} เวลา ${calAskAppt.time} น.`; $("#calAsk").hidden = false;
});
$("#apptList").addEventListener("click", e => {
  const d = e.target.closest("[data-del]"), i = e.target.closest("[data-ics]");
  if (d && confirm("ลบนัดหมายนี้?")) { S.appts = S.appts.filter(a => a.id !== d.dataset.del); save(); renderAppt(); }
  if (i) downloadIcs(S.appts.find(a => a.id === i.dataset.ics));
});
let calAskAppt = null;
$("#calAskYes").onclick = () => { $("#calAsk").hidden = true; if (calAskAppt) downloadIcs(calAskAppt); };
$("#calAskNo").onclick = () => { $("#calAsk").hidden = true; };
function downloadIcs(a) {
  const t = apptTime(a), f = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const x = s => String(s).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const al = (a.remind.length ? a.remind : [0]).map(m => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${x(a.title)}\r\nTRIGGER:-PT${m}M\r\nEND:VALARM`).join("\r\n");
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//MOMNOTE//TH\r\nBEGIN:VEVENT\r\nUID:${a.id}@momnote\r\nDTSTAMP:${f(new Date())}\r\nDTSTART:${f(t)}\r\nDTEND:${f(new Date(+t + 36e5))}\r\nSUMMARY:${x("นัดหมอ: " + a.title)}\r\nDESCRIPTION:${x(a.note || "")}\r\nLOCATION:${x(S.profile.hospital || "")}\r\n${al}\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  // มือถือ: เปิดไฟล์ปฏิทินผ่านลิงก์ https เพื่อให้ระบบขึ้นหน้า "เพิ่มลงปฏิทิน" (หน้าต่างแชร์ไม่มีแอปปฏิทินให้เลือก)
  if (isTouch() && typeof PUSH_URL === "string" && PUSH_URL) {
    const b64 = u8ToB64(new TextEncoder().encode(ics)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const l = document.createElement("a"); l.href = PUSH_URL + "/ics?d=" + b64; l.target = "_blank"; l.rel = "noopener"; document.body.append(l); l.click(); l.remove(); return;
  }
  dl(new Blob([ics], { type: "text/calendar" }), "momnote-appointment.ics");
}
// ส่งไฟล์ให้ผู้ใช้: บนมือถือเปิดหน้าต่างแชร์ (แอปบนหน้าจอโฮมของ iPhone ดาวน์โหลดตรง ๆ ไม่ได้) บนคอมพิวเตอร์ดาวน์โหลด
const isTouch = () => matchMedia("(pointer:coarse)").matches;
function deliver(blob, name, type) {
  try {
    const file = new File([blob], name, { type });
    if (isTouch() && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(e => { if (e && e.name !== "AbortError") { dl(blob, name); } });
      return;
    }
  } catch (e) { }
  dl(blob, name);
}
function dl(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

/* ---------- อาหาร / น้ำตาล ---------- */
const MEALS = [["b", "🌤️ อาหารเช้า"], ["l", "☀️ อาหารกลางวัน"], ["d", "🌙 อาหารเย็น"], ["n", "🌛 ก่อนนอน"]];
let foodDay = ymd(new Date());
function renderFood() {
  $("#foodDate").value = foodDay;
  const m = S.meals[foodDay] || {};
  if (!S.profile.gdm) {
    $("#foodForm").innerHTML = `<div class="card"><p>โหมดบันทึกสำหรับภาวะเบาหวานขณะตั้งครรภ์ปิดอยู่</p><button type="button" class="primary" id="gdmOn">เปิดใช้งาน</button></div>`;
    $("#gdmOn").onclick = () => { S.profile.gdm = true; save(); render(); };
    $("#foodHist").innerHTML = ""; return;
  }
  $("#foodForm").innerHTML = MEALS.map(([k, n]) => {
    const x = m[k] || {}, f1 = sugarFlag(x.pre, "pre"), f2 = sugarFlag(x.post, "post");
    const fl = f => f ? `<span class="flag ${f}">${{ ok: "อยู่ในเป้า", hi: "สูงกว่าเป้า", lo: "ต่ำ" }[f]}</span>` : "";
    const L = x.locked ? " disabled" : "";
    return `<div class="card meal${x.locked ? " locked" : ""}"><h3>${n}${x.locked ? `<span class="flag ok">✓ บันทึกแล้ว</span>` : ""}</h3>
      <label>กินอะไรไปบ้าง?<textarea name="${k}_food"${L} placeholder="เช่น ข้าวกล้อง 2 ทัพพี แกงจืดเต้าหู้ ปลานึ่ง">${esc(x.food)}</textarea></label>
      <div class="row"><label>น้ำตาลก่อนอาหาร (มก./ดล.)<input type="number" inputmode="numeric" min="20" max="600" name="${k}_pre"${L} value="${esc(x.pre)}" placeholder="ไม่บังคับ">${fl(f1)}</label>
      <label>หลังอาหาร 2 ชม. (มก./ดล.)<input type="number" inputmode="numeric" min="20" max="600" name="${k}_post"${L} value="${esc(x.post)}" placeholder="ไม่บังคับ">${fl(f2)}</label></div>
      ${x.locked ? `<button type="button" class="ghost wide" data-edit="${k}">✏️ แก้ไข</button>` : `<button type="button" class="primary" data-save="${k}">บันทึก${n.replace(/^\S+\s/, "")}</button>`}</div>`;
  }).join("") + `<p class="hint">เป้าหมาย: ก่อนอาหารไม่เกิน ${S.profile.tPre} • หลังอาหาร 2 ชม. ไม่เกิน ${S.profile.tPost} มก./ดล. (ปรับได้ที่ ข้อมูลคุณแม่)</p>`;
  let h = `<tr><th>วันที่</th><th>ก่อนเช้า</th><th>หลังเช้า</th><th>ก่อนกลางวัน</th><th>หลังกลางวัน</th><th>ก่อนเย็น</th><th>หลังเย็น</th><th>ก่อนนอน</th></tr>`;
  const rec = Object.keys(S.meals).filter(hasRecord).sort().reverse().slice(0, 7);
  if (!rec.length) h += `<tr><td colspan="8">ยังไม่มีบันทึก</td></tr>`;
  for (const key of rec) {
    const d = parseYmd(key), r = S.meals[key] || {};
    h += `<tr><td>${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}</td>` + ["b", "l", "d"].map(k => ["pre", "post"].map(f => { const v = r[k] && r[k][f]; const c = sugarFlag(v, f); return `<td class="${c && c !== "ok" ? c : ""}">${v !== "" && v != null ? esc(v) : "–"}</td>`; }).join("")).join("") + (() => { const v = r.n && r.n.pre; const c = sugarFlag(v, "pre"); return `<td class="${c && c !== "ok" ? c : ""}">${v !== "" && v != null ? esc(v) : "–"}</td>`; })() + "</tr>";
  }
  $("#foodHist").innerHTML = h;
}
function collectFood() {
  const f = $("#foodForm"), o = {}; if (!f.elements.b_food) return false;
  const prev = S.meals[foodDay] || {};
  MEALS.forEach(([k]) => { o[k] = { food: f.elements[k + "_food"].value.trim(), pre: f.elements[k + "_pre"].value, post: f.elements[k + "_post"].value }; if (prev[k] && prev[k].locked) o[k].locked = true; });
  S.meals[foodDay] = o; save(); return true;
}
$("#foodForm").addEventListener("submit", e => e.preventDefault());
// ปุ่มบันทึก/แก้ไขของแต่ละมื้อ: บันทึกแล้วล็อกช่องไว้ จนกว่าจะกดแก้ไข
$("#foodForm").addEventListener("click", e => {
  const sv = e.target.closest("[data-save]"), ed = e.target.closest("[data-edit]");
  if (sv) {
    if (!collectFood()) return;
    const x = S.meals[foodDay][sv.dataset.save];
    if (!x.food && x.pre === "" && x.post === "") { toast("ยังไม่ได้กรอกข้อมูลมื้อนี้"); return; }
    x.locked = true; save(); renderFood(); toast("บันทึกแล้ว 💕");
  }
  if (ed) {
    collectFood(); delete S.meals[foodDay][ed.dataset.edit].locked; save(); renderFood();
    const t = $(`#foodForm [name=${ed.dataset.edit}_food]`); if (t) t.focus();
  }
});
// บันทึกอัตโนมัติทุกครั้งที่พิมพ์ ไม่ต้องรอกดปุ่ม
$("#foodForm").addEventListener("input", collectFood);
$("#foodDate").onchange = e => { if (e.target.value) { foodDay = e.target.value; renderFood(); } };
$("#foodPrev").onclick = () => { foodDay = ymd(addDays(parseYmd(foodDay), -1)); renderFood(); };
$("#foodNext").onclick = () => { foodDay = ymd(addDays(parseYmd(foodDay), 1)); renderFood(); };

/* ---------- พิมพ์แบบฟอร์มส่งคุณหมอ ---------- */
const PRINT_ROWS = [["b", "มื้อเช้า"], ["l", "มื้อกลางวัน"], ["d", "มื้อเย็น"], ["n", "ก่อนนอน"]];
const beDate = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear() + 543}`;
function hasRecord(day) { const m = S.meals[day]; return !!m && Object.values(m).some(x => x && (x.food || (x.pre !== "" && x.pre != null) || (x.post !== "" && x.post != null))); }
function setRange(from, to) { $("#pFrom").value = ymd(from); $("#pTo").value = ymd(to); }
let lastPages = [];
function buildPrint() {
  let a = $("#pFrom").value, b = $("#pTo").value;
  if (!a || !b) { toast("เลือกช่วงวันที่ก่อน"); return false; }
  if (a > b) [a, b] = [b, a];
  let days = []; for (let d = parseYmd(a); ymd(d) <= b && days.length < 366; d = addDays(d, 1)) days.push(new Date(d));
  // ข้ามวันที่ไม่ได้บันทึก เพื่อให้ตารางต่อเนื่องกัน
  if ($("#pSkip").checked) days = days.filter(d => hasRecord(ymd(d)));
  if (!days.length) { toast("ช่วงที่เลือกยังไม่มีบันทึก"); return false; }
  const p = S.profile, pages = []; for (let i = 0; i < days.length; i += 7) pages.push(days.slice(i, i + 7));
  lastPages = pages;
  const v = x => x !== "" && x != null ? esc(x) : "";
  $("#printArea").innerHTML = pages.map((pg, pi) => {
    while (pg.length < 7) pg.push(null); // เติมแถวว่างให้ครบ 7 วันเหมือนแบบฟอร์ม
    return `<div class="sheet"><div class="phead"><div class="ptitle">ตารางบันทึกค่าน้ำตาลในเลือดและอาหารที่รับประทาน
        <div class="pbox pname">ชื่อ-สกุล <u>${esc(p.name) || "&nbsp;"}</u><br>HN <u>${esc(p.hn) || "&nbsp;"}</u></div></div>
      <div class="pbox pinfo"><b>ก่อนอาหาร</b><br>เช้า / กลางวัน / เย็น<br><b>หลังอาหาร 2 ชั่วโมง</b><br>วันละ 1 ครั้ง มื้อไหนก็ได้</div></div>
      <div class="ptarget"><b>เป้าหมายควบคุม ก่อนอาหาร ต่ำกว่า ${esc(p.tPre)} mg/dl</b><b>หลังอาหารครบ 2 ชั่วโมง ต่ำกว่า ${esc(p.tPost)} mg/dl</b></div>
      <table class="ptbl"><colgroup><col style="width:27mm"><col style="width:24mm"><col style="width:19mm"><col style="width:19mm"><col></colgroup><thead><tr><th rowspan="2" class="c1">ว/ด/ป</th><th rowspan="2" class="c2">มื้ออาหาร</th><th colspan="2">ค่าน้ำตาล</th><th rowspan="2">บันทึกอาหารที่รับประทาน</th></tr><tr><th class="c3">ก่อน</th><th class="c3">หลัง</th></tr></thead><tbody>
      ${pg.map(d => { const m = d ? S.meals[ymd(d)] || {} : {};
        return PRINT_ROWS.map(([k, n], i) => { const x = m[k] || {};
          return `<tr class="${i === 3 ? "last" : ""}">${i === 0 ? `<td rowspan="4" class="c1">${d ? beDate(d) : ""}</td>` : ""}<td class="c2">${n}</td><td class="c3">${v(x.pre)}</td><td class="c3">${v(x.post)}</td><td class="food${(x.food || "").length > 200 ? " xs" : (x.food || "").length > 100 ? " sm" : ""}">${v(x.food)}</td></tr>`; }).join(""); }).join("")}
      </tbody></table><div class="pfoot">MOMNOTE • หน้า ${pi + 1}/${pages.length}</div></div>`;
  }).join("");
  return true;
}
$("#pWeek").onclick = () => { const t = new Date(); setRange(addDays(t, -6), t); };
$("#pMonth").onclick = () => { const t = parseYmd(foodDay); setRange(new Date(t.getFullYear(), t.getMonth(), 1), new Date(t.getFullYear(), t.getMonth() + 1, 0)); };
$("#pAll").onclick = () => { const k = Object.keys(S.meals).filter(hasRecord).sort(); if (!k.length) return toast("ยังไม่มีบันทึก"); setRange(parseYmd(k[0]), parseYmd(k[k.length - 1])); };
$("#pDay").onclick = () => { const t = parseYmd(foodDay); setRange(t, t); };
$("#pBrowser").onclick = () => { if (buildPrint()) window.print(); };

/* ---- สร้างไฟล์ PDF จริง (วาดแบบฟอร์มลง canvas แล้วฝังเป็นหน้า PDF) ใช้ได้ทั้งมือถือและคอมพิวเตอร์ ---- */
const PX = 1240 / 210, FONT = '"Sarabun","Thonburi","Leelawadee UI",sans-serif';
function wrapText(c, text, maxW) {
  let parts; try { parts = [...new Intl.Segmenter("th", { granularity: "word" }).segment(text)].map(x => x.segment); } catch (e) { parts = Array.from(text); }
  const lines = []; let cur = "";
  const push = seg => { if (c.measureText(cur + seg).width <= maxW || !cur) cur += seg; else { lines.push(cur.trim()); cur = seg.trimStart(); } };
  for (const seg of parts) { if (c.measureText(seg).width > maxW) Array.from(seg).forEach(push); else push(seg); }
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}
function drawSheet(pg, pi, total) {
  const cv = document.createElement("canvas"); cv.width = 1240; cv.height = 1754;
  const c = cv.getContext("2d"), mm = v => v * PX, p = S.profile;
  c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = "#000"; c.strokeStyle = "#000"; c.textBaseline = "middle";
  const font = (px, w = 400) => c.font = `${w} ${px}px ${FONT}`;
  const text = (t, x, y, align = "left") => { c.textAlign = align; c.fillText(t, mm(x), mm(y)); };
  const box = (x, y, w, h, lw = 1.5) => { c.lineWidth = lw; c.strokeRect(mm(x), mm(y), mm(w), mm(h)); };
  const line = (x1, y1, x2, y2, lw = 1.5) => { c.lineWidth = lw; c.beginPath(); c.moveTo(mm(x1), mm(y1)); c.lineTo(mm(x2), mm(y2)); c.stroke(); };
  // หัวกระดาษ
  font(27, 700); text("ตารางบันทึกค่าน้ำตาลในเลือดและอาหารที่รับประทาน", 73, 15, "center");
  box(36, 21, 76, 20); font(23);
  text("ชื่อ-สกุล", 40, 27.5); text("HN", 40, 35.5);
  c.setLineDash([2, 4]); line(56, 30, 108, 30, 1.2); line(48, 38, 108, 38, 1.2); c.setLineDash([]);
  text(p.name || "", 58, 27.5); text(p.hn || "", 50, 35.5);
  box(139, 11, 60, 31);
  font(23, 700); text("ก่อนอาหาร", 169, 16, "center"); font(23); text("เช้า / กลางวัน / เย็น", 169, 22.5, "center");
  font(23, 700); text("หลังอาหาร 2 ชั่วโมง", 169, 29, "center"); font(22); text("วันละ 1 ครั้ง มื้อไหนก็ได้", 169, 36, "center");
  font(22, 700); text(`เป้าหมายควบคุม ก่อนอาหาร ต่ำกว่า ${p.tPre} mg/dl`, 50, 49, "center"); text(`หลังอาหารครบ 2 ชั่วโมง ต่ำกว่า ${p.tPost} mg/dl`, 150, 49, "center");
  // ตาราง
  const X = [11, 38, 62, 81, 100, 199], top = 54, hh = 8, rh = 7.6, body = top + hh * 2, bottom = body + rh * 28;
  box(X[0], top, X[5] - X[0], bottom - top, 2);
  [1, 2, 4].forEach(i => line(X[i], top, X[i], bottom)); line(X[3], top + hh, X[3], bottom); line(X[2], top + hh, X[4], top + hh); line(X[0], body, X[5], body);
  font(23); text("ว/ด/ป", (X[0] + X[1]) / 2, top + hh, "center"); text("มื้ออาหาร", (X[1] + X[2]) / 2, top + hh, "center");
  text("ค่าน้ำตาล", (X[2] + X[4]) / 2, top + hh / 2, "center"); text("ก่อน", (X[2] + X[3]) / 2, top + hh * 1.5, "center"); text("หลัง", (X[3] + X[4]) / 2, top + hh * 1.5, "center");
  text("บันทึกอาหารที่รับประทาน", (X[4] + X[5]) / 2, top + hh, "center");
  const has = v => v !== "" && v != null;
  for (let di = 0; di < 7; di++) {
    const d = pg[di], m = d ? S.meals[ymd(d)] || {} : {}, y0 = body + di * 4 * rh;
    if (di) line(X[0], y0, X[5], y0, 2.4);
    if (d) { font(23); text(beDate(d), (X[0] + X[1]) / 2, y0 + rh * 2, "center"); }
    PRINT_ROWS.forEach(([k, n], i) => {
      const y = y0 + i * rh, x = m[k] || {}, cy = y + rh / 2;
      if (i) line(X[1], y, X[5], y);
      font(23); text(n, (X[1] + X[2]) / 2, cy, "center");
      font(26, 600); if (has(x.pre)) text(String(x.pre), (X[2] + X[3]) / 2, cy, "center"); if (has(x.post)) text(String(x.post), (X[3] + X[4]) / 2, cy, "center");
      if (x.food) {
        const maxW = mm(X[5] - X[4] - 3); let lines, size, lh;
        for (size of [20, 17, 15, 13, 11]) { font(size); lh = size * 1.18; lines = wrapText(c, x.food, maxW); if (lines.length * lh <= mm(rh) - 4) break; }
        const fit = Math.max(1, Math.floor((mm(rh) - 4) / lh)); if (lines.length > fit) { lines = lines.slice(0, fit); lines[fit - 1] = lines[fit - 1].slice(0, -1) + "…"; }
        c.textAlign = "left"; lines.forEach((t, li) => c.fillText(t, mm(X[4] + 1.5), mm(cy) + (li - (lines.length - 1) / 2) * lh));
      }
    });
  }
  font(15); c.fillStyle = "#555"; text(`MOMNOTE • หน้า ${pi + 1}/${total}`, X[5], bottom + 4, "right");
  return cv;
}
function makePdf(jpegs) { // jpegs: [{bytes,w,h}] → ไฟล์ PDF หน้า A4
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const add = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n`); body(); add(`\nendobj\n`); };
  add("%PDF-1.4\n%âãÏÓ\n");
  const N = jpegs.length, kids = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => add("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => add(`<< /Type /Pages /Count ${N} /Kids [${kids}] >>`));
  jpegs.forEach((j, i) => {
    const pn = 3 + i * 3, cn = pn + 1, im = pn + 2, cs = "q 595.28 0 0 841.89 0 0 cm /Im0 Do Q";
    obj(pn, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${cn} 0 R >>`));
    obj(cn, () => add(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(im, () => { add(`<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.bytes.length} >>\nstream\n`); add(j.bytes); add("\nendstream"); });
  });
  const xref = len, total = 3 + N * 3;
  add(`xref\n0 ${total}\n0000000000 65535 f \n`); for (let n = 1; n < total; n++) add(String(offs[n]).padStart(10, "0") + " 00000 n \n");
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
let pdfBlob = null, pdfName = "";
async function exportPdf() {
  if (!buildPrint()) return;
  const btn = $("#pPrint"), old = btn.textContent; btn.disabled = true; btn.textContent = "กำลังสร้างไฟล์…";
  try {
    try { await Promise.race([Promise.all([document.fonts.load(`400 20px "Sarabun"`, "ก"), document.fonts.load(`600 20px "Sarabun"`, "ก")]), new Promise(r => setTimeout(r, 2500))]); } catch (e) { }
    const jpegs = [], imgs = [];
    lastPages.forEach((pg, i) => {
      const cv = drawSheet(pg, i, lastPages.length), url = cv.toDataURL("image/jpeg", 0.9), bin = atob(url.split(",")[1]), bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      jpegs.push({ bytes, w: cv.width, h: cv.height }); imgs.push(url);
    });
    pdfBlob = makePdf(jpegs);
    const a = $("#pFrom").value, b = $("#pTo").value;
    pdfName = `MOMNOTE-น้ำตาล-${a}${a !== b ? "_ถึง_" + b : ""}.pdf`;
    $("#pdfPages").innerHTML = imgs.map((u, i) => `<img src="${u}" alt="แบบฟอร์มหน้า ${i + 1}">`).join("");
    $("#pdfSend").textContent = isTouch() ? "แชร์ / พิมพ์ / บันทึก PDF" : "ดาวน์โหลด PDF";
    $("#pdfInfo").textContent = `${lastPages.length} หน้า`;
    $("#pdfView").hidden = false; $("#pdfView").scrollTop = 0;
  } catch (e) { toast("สร้างไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง"); }
  btn.disabled = false; btn.textContent = old;
}
$("#pPrint").onclick = exportPdf;
$("#pdfSend").onclick = () => { if (pdfBlob) deliver(pdfBlob, pdfName, "application/pdf"); };
$("#pdfClose").onclick = () => { $("#pdfView").hidden = true; $("#pdfPages").innerHTML = ""; };
setRange(addDays(new Date(), -6), new Date());

/* ---------- มดลูก ---------- */
const localIso = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
function renderUterus() {
  const f = $("#utForm"); if (!f.ts.value) f.ts.value = localIso(new Date());
  const list = [...S.uterus].sort((a, b) => b.ts - a.ts), asc = [...list].reverse();
  const tights = asc.filter(u => u.type === "tight"), now = Date.now();
  const hr = tights.filter(u => now - u.ts < 36e5 && u.ts <= now);
  let sum = "";
  if (tights.length) {
    const gaps = []; for (let i = 1; i < hr.length; i++) gaps.push((hr[i].ts - hr[i - 1].ts) / 6e4);
    const avg = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
    sum = `<div class="grid" style="grid-template-columns:1fr 1fr"><div class="card tile peach"><small>ใน 1 ชั่วโมงที่ผ่านมา</small><b>${hr.length} ครั้ง</b><small>ที่หน่วง</small></div>
      <div class="card tile mint"><small>ระยะห่างเฉลี่ย</small><b>${avg != null ? avg + " นาที" : "–"}</b><small>ระหว่างการหน่วงแต่ละครั้ง</small></div></div>`;
  }
  $("#utSummary").innerHTML = sum;
  $("#utList").innerHTML = list.slice(0, 40).map(u => {
    const d = new Date(u.ts); let extra = "";
    if (u.type === "relax") { const prev = asc.filter(x => x.ts < u.ts).pop(); if (prev && prev.type === "tight") { const s = Math.round((u.ts - prev.ts) / 1000); extra = ` • หน่วงนาน ${s >= 60 ? Math.floor(s / 60) + " นาที " : ""}${s % 60} วินาที`; } }
    return `<div class="card log ${u.type}"><div><b>${u.type === "tight" ? "😣 หน่วง" : "😌 คลาย"}</b><br><small>${thDate(d, { day: "numeric", month: "short" })} ${thTime(d)} น.${extra}</small></div><button class="ghost small" data-del="${u.id}">ลบ</button></div>`;
  }).join("") || `<p class="hint">ยังไม่มีบันทึก</p>`;
}
$("#utNow").onclick = () => { $("#utForm").ts.value = localIso(new Date()); };
$("#utForm").addEventListener("submit", e => {
  e.preventDefault(); const f = e.target;
  // ถ้าเวลาในช่องตรงกับนาทีปัจจุบัน ให้เก็บละเอียดถึงวินาที
  const picked = new Date(f.ts.value), n = new Date();
  const ts = localIso(n) === f.ts.value ? n.getTime() : picked.getTime();
  const type = f.type.value;
  S.uterus.push({ id: uid(), type, ts }); save();
  f.type.value = type === "tight" ? "relax" : "tight"; f.ts.value = localIso(new Date());
  renderUterus(); toast(type === "tight" ? "บันทึก: หน่วง" : "บันทึก: คลาย");
});
$("#utList").addEventListener("click", e => { const d = e.target.closest("[data-del]"); if (d) { S.uterus = S.uterus.filter(u => u.id !== d.dataset.del); save(); renderUterus(); } });

/* ---------- ลูกน้อยรายสัปดาห์ ---------- */
let weekSel = null;
function renderBaby() {
  const g = ga(), cur = g ? g.info : null; if (weekSel == null) weekSel = cur || 1;
  const w = WEEKS[weekSel], tri = weekSel < 14 ? 1 : weekSel < 28 ? 2 : 3;
  $("#t-baby").innerHTML = `<h2>พัฒนาการลูกน้อยรายสัปดาห์</h2>
    <div class="weekpick" id="weekPick">${Object.keys(WEEKS).map(k => `<button type="button" data-w="${k}" class="${+k === weekSel ? "on " : ""}${+k === cur ? "now" : ""}" aria-label="สัปดาห์ที่ ${k}">${k}</button>`).join("")}</div>
    <div class="card babycard"><div class="fruit" aria-hidden="true">${w.e}</div>
      <h3>สัปดาห์ที่ ${weekSel} • ไตรมาส ${tri}${weekSel === cur ? " (ตอนนี้)" : ""}</h3>
      <div>ขนาดประมาณ <b>${esc(w.like)}</b></div>
      <div class="stats"><div><small>ความยาว</small><b>${w.len ? "~" + w.len + " ซม." : "–"}</b></div><div><small>น้ำหนัก</small><b>${w.wt ? "~" + fmtWt(w.wt) : "–"}</b></div></div>
      <p>${esc(w.t)}</p></div>
    <p class="hint">ขนาดและน้ำหนักเป็นค่าเฉลี่ยโดยประมาณ ลูกแต่ละคนโตไม่เท่ากัน คุณหมอจะประเมินจากอัลตราซาวด์ • พัฒนาการเรียบเรียงจาก <a href="https://medlineplus.gov/ency/article/002398.htm" target="_blank" rel="noopener">MedlinePlus: Fetal development</a></p>`;
  const on = $("#weekPick .on"); if (on && on.scrollIntoView) on.scrollIntoView({ inline: "center", block: "nearest" });
}
$("#t-baby").addEventListener("click", e => { const b = e.target.closest("[data-w]"); if (b) { weekSel = +b.dataset.w; renderBaby(); } });

/* ---------- อาหารแลกเปลี่ยน ---------- */
function renderEx() {
  const q = $("#exSearch").value.trim().toLowerCase();
  $("#exList").innerHTML = EXCHANGE.map(c => {
    const items = c.items.filter(i => !q || (i[0] + i[1] + c.name).toLowerCase().includes(q)); if (!items.length) return "";
    const blk = c.id === "veg" || c.id === "meat";
    return `<div class="card ex"><h3><span class="dot" style="background:${c.color}">${c.emoji}</span>${esc(c.name)}</h3><p class="hint">${esc(c.per)}</p>
      <ul>${items.map(i => `<li class="${blk ? "blk" : ""}"><span>${blk ? "<b>" + esc(i[0]) + "</b>" : esc(i[0])}</span><span>${esc(i[1])}</span></li>`).join("")}</ul></div>`;
  }).join("") || `<p class="hint">ไม่พบรายการที่ค้นหา</p>`;
  $("#exRefs").innerHTML = `<b>แหล่งอ้างอิง</b>` + EXCHANGE_REFS.map(r => `<a href="${r[1]}" target="_blank" rel="noopener">${esc(r[0])}</a>`).join("") + `<p class="hint">ปริมาณเป็นค่าโดยประมาณ ควรปรับตามคำแนะนำของคุณหมอหรือนักกำหนดอาหาร</p>`;
}
$("#exSearch").addEventListener("input", renderEx);

/* ---------- ข้อมูลคุณแม่ ---------- */
function fillProfile() {
  const f = $("#t-me"), p = S.profile;
  ["name", "hn", "hospital", "doctor", "baby", "lmp", "tPre", "tPost"].forEach(k => f.elements[k].value = p[k] ?? "");
  f.edd.value = p.lmp ? ymd(addDays(parseYmd(p.lmp), 280)) : ""; f.gdm.checked = !!p.gdm;
}
$("#t-me").lmp.addEventListener("change", e => { $("#t-me").edd.value = e.target.value ? ymd(addDays(parseYmd(e.target.value), 280)) : ""; });
$("#t-me").edd.addEventListener("change", e => { $("#t-me").lmp.value = e.target.value ? ymd(addDays(parseYmd(e.target.value), -280)) : ""; });
function saveProfile() {
  const f = $("#t-me");
  Object.assign(S.profile, { name: f.elements.name.value.trim(), hn: f.hn.value.trim(), hospital: f.hospital.value.trim(), doctor: f.doctor.value.trim(), baby: f.baby.value.trim(), lmp: f.lmp.value, gdm: f.gdm.checked, tPre: +f.tPre.value || 95, tPost: +f.tPost.value || 120 });
  save(); weekSel = null;
}
$("#t-me").addEventListener("submit", e => { e.preventDefault(); saveProfile(); toast("บันทึกข้อมูลแล้ว 🌷"); show("home"); });
$("#t-me").addEventListener("input", saveProfile);
$("#t-me").addEventListener("change", saveProfile);

/* ---------- แจ้งเตือน: เสียง + สั่น + ขึ้นจอ ---------- */
let actx;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) { } }
document.addEventListener("pointerdown", unlockAudio, { passive: true });
function chime() {
  unlockAudio(); if (!actx) return;
  const t0 = actx.currentTime;
  [0, .28, .56, 1.2, 1.48, 1.76].forEach((dt, i) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "sine"; o.frequency.value = [880, 1175, 1568][i % 3];
    g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.5, t0 + dt + .03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + .26);
    o.connect(g).connect(actx.destination); o.start(t0 + dt); o.stop(t0 + dt + .3);
  });
}
async function notify(title, body, tag) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const opt = { body, tag, icon: "icon-192.png", badge: "icon-192.png", vibrate: [300, 150, 300, 150, 500], renotify: true, requireInteraction: true };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) return reg.showNotification(title, opt); } catch (e) { }
  try { new Notification(title, opt); } catch (e) { }
}
function alarm(title, body, tag) {
  $("#alarmTitle").textContent = title; $("#alarmBody").textContent = body; $("#alarm").hidden = false;
  chime(); if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 500]);
  notify(title, body, tag);
}
$("#alarmOk").onclick = () => { $("#alarm").hidden = true; if (navigator.vibrate) navigator.vibrate(0); };
function askNotif(quiet) {
  if (!("Notification" in window)) { if (!quiet) toast("เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนขึ้นจอ"); return; }
  if (Notification.permission === "default") Notification.requestPermission().then(renderSet);
  else if (!quiet) toast(Notification.permission === "granted" ? "เปิดการแจ้งเตือนอยู่แล้ว" : "การแจ้งเตือนถูกบล็อก ต้องเปิดในการตั้งค่าเบราว์เซอร์");
}
function renderSet() {
  const st = !("Notification" in window) ? "เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนขึ้นจอ (ยังมีเสียงและหน้าต่างเตือนในแอป)" : { granted: "✅ เปิดการแจ้งเตือนขึ้นจอแล้ว", denied: "⛔ การแจ้งเตือนถูกบล็อก ต้องเปิดในการตั้งค่าเบราว์เซอร์", default: "ยังไม่ได้เปิดการแจ้งเตือนขึ้นจอ" }[Notification.permission];
  const sv = $("#saveState"); if (sv) sv.textContent = S.savedAt ? "บันทึกล่าสุด: " + thDate(new Date(S.savedAt), { day: "numeric", month: "short" }) + " " + thTime(new Date(S.savedAt)) + " น. • ข้อมูลบันทึกอัตโนมัติทุกครั้งที่กรอก" : "ยังไม่มีข้อมูลที่บันทึก";
  $("#bkCard").hidden = !bkOn(); $("#bkOnBox").hidden = !S.backupCode; $("#bkEnable").hidden = !!S.backupCode;
  $("#bkCode").textContent = S.backupCode ? bkFmt(S.backupCode) : "";
  const at = +lsGet(".bkAt"); $("#bkState").textContent = !S.backupCode ? "ยังไม่ได้เปิด" : at ? "✅ สำรองออนไลน์ล่าสุด: " + thDate(new Date(at), { day: "numeric", month: "short" }) + " " + thTime(new Date(at)) + " น." : "เปิดแล้ว รอสำรองครั้งแรก";
  $("#pushBox").hidden = !(typeof PUSH_URL === "string" && PUSH_URL);
  idbGetKey("pushLog").then(log => { const el = $("#pushLog"); if (!el) return; const x = Array.isArray(log) && log.length ? log[log.length - 1] : null;
    el.textContent = x ? `เครื่องนี้ได้รับสัญญาณเตือนล่าสุด: ${thDate(new Date(x.t), { day: "numeric", month: "short" })} ${thTime(new Date(x.t))} น. — ${x.err ? "แสดงไม่สำเร็จ: " + x.err : "แสดงแจ้งเตือนแล้ว"} (รวม ${log.length} ครั้งล่าสุด)` : "เครื่องนี้ยังไม่เคยได้รับสัญญาณเตือนจากเซิร์ฟเวอร์"; });
  $("#pushState").textContent = lsGet(".pushMsg") || (S.pushEnabled ? "✅ เปิดอยู่" : "ยังไม่ได้เปิด");
  $("#notifState").textContent = st + (navigator.vibrate ? "" : " • อุปกรณ์นี้ไม่รองรับการสั่นจากเว็บ");
}
$("#notifAsk").onclick = () => askNotif(false);
$("#pushAsk").onclick = enablePush; $("#pushTest").onclick = testPush;
$("#bkEnable").onclick = bkEnable; $("#bkRestoreBtn").onclick = bkRestore;
$("#bkNow").onclick = async () => toast(!bkCount() ? "ยังไม่มีข้อมูลให้สำรอง" : await bkUpload(true) ? "สำรองออนไลน์แล้ว ☁️" : "สำรองไม่สำเร็จ ตรวจอินเทอร์เน็ต");
$("#bkCopy").onclick = async () => { const c = bkFmt(S.backupCode); try { await navigator.clipboard.writeText(c); toast("คัดลอกรหัสกู้คืนแล้ว"); } catch (e) { if (navigator.share) navigator.share({ text: "รหัสกู้คืน MOMNOTE: " + c }).catch(() => { }); else toast(c); } };
$("#notifTest").onclick = () => alarm("ทดสอบการแจ้งเตือน", "เสียง สั่น และแจ้งเตือนขึ้นจอทำงานแบบนี้ค่ะ", "test");

/* ---------- สำรองออนไลน์อัตโนมัติ: เข้ารหัสในเครื่องก่อนส่ง เซิร์ฟเวอร์อ่านไม่ได้ ---------- */
const BK_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const bkOn = () => typeof PUSH_URL === "string" && !!PUSH_URL && !!(window.crypto && crypto.subtle);
const bkNorm = c => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const bkFmt = c => bkNorm(c).replace(/(.{5})(?=.)/g, "$1-");
const bkNewCode = () => [...crypto.getRandomValues(new Uint8Array(20))].map(x => BK_ALPHA[x % 32]).join("");
const hexOf = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
async function bkKeys(code) {
  const e = new TextEncoder(), c = bkNorm(code);
  const id = hexOf(await crypto.subtle.digest("SHA-256", e.encode("momnote-id:" + c)));
  const base = await crypto.subtle.importKey("raw", e.encode(c), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: e.encode("momnote-backup-v1"), iterations: 100000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { id, key };
}
const u8ToB64 = u => { let t = ""; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
async function bkEncrypt(code, text) {
  const { id, key } = await bkKeys(code), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return { id, body: u8ToB64(out) };
}
async function bkDecrypt(code, b64) {
  const { key } = await bkKeys(code), raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.subarray(0, 12) }, key, raw.subarray(12)));
}
const bkCount = () => Object.keys(S.meals).filter(hasRecord).length + S.appts.length + S.uterus.length + (S.profile.name || S.profile.lmp ? 1 : 0);
const bkSig = () => { const j = JSON.stringify({ ...S, savedAt: 0 }); let h = 5381; for (let i = 0; i < j.length; i++) h = ((h << 5) + h + j.charCodeAt(i)) | 0; return h + ":" + j.length; };
const lsGet = k => { try { return localStorage.getItem(KEY + k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch (e) { } };
let bkTimer, bkBusy = false;
async function bkUpload(force) {
  if (!bkOn() || !S.backupCode || bkBusy) return false;
  if (!bkCount()) return false; // ไม่ส่งข้อมูลว่างไปทับสำรองที่มีอยู่
  const sig = bkSig(); if (!force && sig === lsGet(".bkSig")) return true;
  bkBusy = true;
  try {
    const { id, body } = await bkEncrypt(S.backupCode, JSON.stringify(S));
    const r = await fetch(PUSH_URL + "/backup/" + id, { method: "POST", headers: { "Content-Type": "text/plain" }, body, keepalive: body.length < 60000 });
    if (r.ok) { lsSet(".bkSig", sig); lsSet(".bkAt", String(Date.now())); renderSet(); return true; }
  } catch (e) { } finally { bkBusy = false; }
  return false;
}
function scheduleBackup() { // อัปโหลดเองหลังหยุดแก้ไข 20 วินาที และไม่ถี่กว่า 5 นาทีครั้ง
  if (!bkOn() || !S.backupCode) return; clearTimeout(bkTimer);
  bkTimer = setTimeout(() => bkUpload(false), Math.max(20000, 5 * 60000 - (Date.now() - (+lsGet(".bkAt") || 0))));
}
async function bkEnable() {
  if (!bkOn()) return toast("อุปกรณ์นี้ยังไม่รองรับ");
  if (!S.backupCode) { S.backupCode = bkNewCode(); save(); }
  renderSet();
  toast(bkCount() ? (await bkUpload(true) ? "เปิดสำรองออนไลน์แล้ว ☁️ อย่าลืมเก็บรหัสกู้คืน" : "เปิดแล้ว แต่ส่งครั้งแรกไม่สำเร็จ จะลองใหม่อัตโนมัติ") : "เปิดแล้ว จะเริ่มสำรองเมื่อมีข้อมูล");
}
async function bkRestore() {
  const code = bkNorm($("#bkCodeIn").value), date = $("#bkDateIn").value;
  if (code.length !== 20) return toast("รหัสกู้คืนต้องมี 20 ตัวอักษร");
  const btn = $("#bkRestoreBtn"); btn.disabled = true;
  try {
    const { id } = await bkKeys(code), r = await fetch(PUSH_URL + "/backup/" + id + (date ? "?date=" + date : ""), { cache: "no-store" });
    if (r.status === 404) { toast(date ? "ไม่พบข้อมูลสำรองของวันที่เลือก" : "ไม่พบข้อมูลสำรองของรหัสนี้"); return; }
    if (!r.ok) throw 0;
    const d = JSON.parse(await bkDecrypt(code, await r.text())); if (!d || typeof d !== "object" || !d.profile) throw 0;
    const days = Object.keys(d.meals || {}).length, when = d.savedAt ? thDate(new Date(d.savedAt)) + " " + thTime(new Date(d.savedAt)) + " น." : "-";
    if (!confirm(`พบข้อมูลสำรอง (บันทึกเมื่อ ${when})\nบันทึกอาหาร/น้ำตาล ${days} วัน • นัดหมอ ${(d.appts || []).length} รายการ\n\nแทนที่ข้อมูลในเครื่องนี้ด้วยข้อมูลสำรอง?`)) return;
    S = { ...DEFAULT, ...d, profile: { ...DEFAULT.profile, ...d.profile }, backupCode: code }; save(); lsSet(".bkSig", bkSig());
    $("#bkCodeIn").value = ""; fillProfile(); render(); toast("กู้คืนข้อมูลแล้ว 💕");
  } catch (e) { toast("กู้คืนไม่สำเร็จ ตรวจรหัสและอินเทอร์เน็ตอีกครั้ง"); } finally { btn.disabled = false; }
}

/* ---------- แจ้งเตือนแม้ปิดแอป (Web Push) ---------- */
const pushOn = () => typeof PUSH_URL === "string" && !!PUSH_URL && "serviceWorker" in navigator && "PushManager" in window;
const b64ToU8 = s => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
let swReg = null;
if ("serviceWorker" in navigator) navigator.serviceWorker.ready.then(r => { swReg = r; }).catch(() => { });
const pushKey = () => b64ToU8(PUSH_KEY);
async function getSub(create) {
  const reg = swReg || await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
  if (!sub && create) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey() });
  return sub;
}
function pushTimes() { // เวลาที่ต้องปลุก: เตือนนัดหมอ + ขึ้นสัปดาห์ใหม่ (09:00)
  const now = Date.now(), set = new Set();
  for (const a of S.appts) { const t = +apptTime(a); for (const m of a.remind) { const due = t - m * 6e4; if (due > now && !(a.fired && a.fired[m])) set.add(due); } }
  if (S.profile.lmp) { const lmp = parseYmd(S.profile.lmp); for (let w = 1; w <= 40; w++) { const d = addDays(lmp, 7 * w); d.setHours(9, 0, 0, 0); if (+d > now) set.add(+d); } }
  return [...set].sort((x, y) => x - y).slice(0, 300);
}
const pushMsg = m => { lsSet(".pushMsg", m); const el = $("#pushState"); if (el) el.textContent = m; };
// ส่งรายการเวลาเตือนไปที่เซิร์ฟเวอร์ คืนข้อความผลลัพธ์ (ว่าง = ไม่ต้องส่ง)
async function doSync(force) {
  const times = pushTimes(), sig = JSON.stringify(times);
  if (!force && sig === lsGet(".pushsig") && Date.now() - (+lsGet(".pushAt") || 0) < 12 * 36e5) return "";
  const sub = await getSub(false); if (!sub) { pushMsg("⚠️ เครื่องนี้ยังไม่ได้ลงทะเบียนรับแจ้งเตือน กดปุ่มเปิดอีกครั้ง"); return "nosub"; }
  const r = await fetch(PUSH_URL + "/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sub: { endpoint: sub.endpoint }, times }) });
  if (!r.ok) { pushMsg(`⚠️ ลงทะเบียนกับเซิร์ฟเวอร์ไม่สำเร็จ (รหัส ${r.status})`); return "fail"; }
  lsSet(".pushsig", sig); lsSet(".pushAt", String(Date.now()));
  pushMsg(`✅ เปิดอยู่ • ตั้งเวลาเตือนไว้ ${times.length} รายการ${times.length ? " • ครั้งถัดไป " + thDate(new Date(times[0]), { day: "numeric", month: "short" }) + " " + thTime(new Date(times[0])) + " น." : " (ยังไม่มีนัดหมอที่จะถึง)"}`);
  return "ok";
}
let syncTimer;
function syncPush(force) {
  if (!pushOn() || !S.pushEnabled) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { doSync(force).catch(() => { }); }, force ? 0 : 1500);
}
async function enablePush() {
  if (!pushOn()) { pushMsg("⚠️ เปิดไม่ได้: ต้องเปิดแอปจากไอคอนบนหน้าจอโฮม (iPhone ต้องเป็น iOS 16.4 ขึ้นไป)"); return; }
  pushMsg("กำลังเปิด…");
  try {
    const reg = swReg || await navigator.serviceWorker.ready, opt = { userVisibleOnly: true, applicationServerKey: pushKey() };
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      try { sub = await reg.pushManager.subscribe(opt); } // เรียกทันทีหลังแตะปุ่ม ให้ระบบถามสิทธิ์เอง
      catch (e1) { if (Notification.permission === "denied") throw e1; const perm = await Notification.requestPermission(); if (perm !== "granted") throw e1; sub = await reg.pushManager.subscribe(opt); }
    }
    S.pushEnabled = true; save();
    const res = await doSync(true); if (res === "ok") toast("เปิดแจ้งเตือนแม้ปิดแอปแล้ว 🔔");
  } catch (e) {
    pushMsg(Notification.permission === "denied" ? "⚠️ การแจ้งเตือนถูกปิดไว้ เปิดได้ที่ การตั้งค่า iPhone → การแจ้งเตือน → MOMNOTE" : `⚠️ เปิดไม่สำเร็จ: ${e && e.name || ""} ${e && e.message || e}`);
  }
}
async function testPush() {
  try {
    const sub = await getSub(false); if (!sub) return pushMsg("⚠️ ยังไม่ได้เปิดแจ้งเตือนแม้ปิดแอป กดปุ่มเปิดก่อน");
    const send = () => fetch(PUSH_URL + "/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sub: { endpoint: sub.endpoint } }) });
    let r = await send(); if (r.status === 404) { await doSync(true); r = await send(); }
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) { toast("ส่งแล้ว ปิดแอปรอดูได้เลย"); pushMsg(`✅ ส่งทดสอบแล้ว (ผู้ให้บริการ push ตอบ ${j.status}) ปิดแอปแล้วรอไม่กี่วินาที`); }
    else pushMsg(`⚠️ ส่งทดสอบไม่สำเร็จ (เซิร์ฟเวอร์ ${r.status}${j.status ? ", ผู้ให้บริการ push " + j.status : ""}${j.error ? ", " + j.error : ""})`);
  } catch (e) { pushMsg(`⚠️ ส่งทดสอบไม่สำเร็จ: ${e && e.message || e}`); }
}
// ถ้าเคยอนุญาตการแจ้งเตือนไว้แล้ว ให้ลงทะเบียน push เองตอนเปิดแอป ไม่ต้องรอกดปุ่ม
async function pushAutoHeal() {
  if (!pushOn() || Notification.permission !== "granted") return;
  try { const sub = await getSub(true); if (sub && !S.pushEnabled) { S.pushEnabled = true; save(); } await doSync(!lsGet(".pushAt")); } catch (e) { }
}
// รายการที่ service worker แจ้งไปแล้วตอนปิดแอป → ไม่ต้องเด้งซ้ำตอนเปิดแอป
async function applyPushFired() {
  const list = await idbGetKey("pushFired"); if (!Array.isArray(list) || !list.length) return;
  let ch = false; for (const a of S.appts) for (const m of a.remind) if (list.includes(a.id + ":" + m)) { a.fired = a.fired || {}; if (!a.fired[m]) { a.fired[m] = 1; ch = true; } }
  await idbPutKey("pushFired", []); if (ch) save();
}

function tick() {
  const now = Date.now(); let changed = false;
  for (const a of S.appts) {
    const t = +apptTime(a); if (now > t + 6 * 36e5) continue;
    a.fired = a.fired || {};
    const due = a.remind.filter(m => now >= t - m * 6e4 && !a.fired[m]);
    if (!due.length) continue;
    due.forEach(m => a.fired[m] = 1); changed = true;
    const m = Math.min(...due), mins = Math.round((t - now) / 6e4);
    const whenTxt = mins <= 0 ? "ถึงเวลานัดแล้ว" : mins < 90 ? `อีก ${mins} นาที` : mins < 1440 * 1.5 ? (mins < 1440 ? `อีก ${Math.round(mins / 60)} ชั่วโมง` : "พรุ่งนี้") : `อีก ${Math.round(mins / 1440)} วัน`;
    alarm(`📅 นัดหมอ: ${a.title}`, `${whenTxt} • ${thDate(new Date(t))} เวลา ${a.time} น.${S.profile.hospital ? " • " + S.profile.hospital : ""}${a.note ? " • " + a.note : ""}`, "appt-" + a.id + "-" + m);
    break;
  }
  const g = ga();
  if (g && g.week >= 1 && g.week <= 42 && S.lastWeek !== g.week) {
    const first = S.lastWeek == null; S.lastWeek = g.week; changed = true;
    if (!first && $("#alarm").hidden) alarm(`👶 ${S.profile.baby ? "น้อง" + S.profile.baby : "ลูกน้อย"}อายุครรภ์ ${g.week} สัปดาห์แล้ว`, `ไตรมาส ${g.tri} • ตัวประมาณ${WEEKS[g.info].like} • ${WEEKS[g.info].t}`, "week-" + g.week);
  }
  if (changed) { save(); if (!$("#p-home").hidden) renderHome(); }
}

/* ---------- สำรองข้อมูล ---------- */
$("#exportBtn").onclick = () => deliver(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }), `momnote-backup-${ymd(new Date())}.json`, "application/json");
$("#importFile").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!d || typeof d !== "object" || !d.profile) throw 0;
    if (!confirm("แทนที่ข้อมูลในเครื่องนี้ด้วยไฟล์สำรอง?")) return;
    S = { ...DEFAULT, ...d, profile: { ...DEFAULT.profile, ...d.profile } }; save(); fillProfile(); render(); toast("นำเข้าข้อมูลแล้ว");
  } catch (err) { toast("ไฟล์ไม่ถูกต้อง"); }
  e.target.value = "";
};

/* ---------- เริ่มทำงาน ---------- */
function render() {
  $("#todayText").textContent = thDate(new Date(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  renderHome(); renderAppt(); renderFood(); renderUterus(); renderBaby(); renderEx(); renderSet();
}
fillProfile(); render(); restoreCheck().then(applyPushFired).then(() => { tick(); syncPush(); pushAutoHeal(); });
// บันทึกซ้ำอีกครั้งตอนสลับ/ปิดแอป กันข้อมูลที่กำลังพิมพ์ค้างหาย
const flush = () => { if (!$("#p-food").hidden) collectFood(); else save(); if (S.backupCode && Date.now() - (+lsGet(".bkAt") || 0) > 60000) bkUpload(false); };
window.addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
setInterval(tick, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) applyPushFired().then(() => { renderHome(); tick(); }); });
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => { });
