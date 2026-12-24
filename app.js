/* ===== إعدادات سهلة التغيير ===== */
const API_BASE = "https://nabta-api.mahmoud11ashraf2.workers.dev"; // سيرفر التحليل
const MAX_PHOTOS = 4;
const MAX_SIDE = 720;      // أقصى بعد للصورة الواحدة بعد التصغير
const COLLAGE = 900;       // مقاس صورة التحليل النهائية
const $ = (id) => document.getElementById(id);
let files = [];
/* ===== رفع الصور ===== */
$("drop").addEventListener("click", () => $("file").click());
$("drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") $("file").click(); });
$("cambtn").addEventListener("click", openCamera);
$("camClose").addEventListener("click", closeCamera);
$("camShot").addEventListener("click", () => captureNow(true));
["dragover","dragenter"].forEach(ev => $("drop").addEventListener(ev, e => { e.preventDefault(); $("drop").classList.add("over"); }));
["dragleave","drop"].forEach(ev => $("drop").addEventListener(ev, e => { e.preventDefault(); $("drop").classList.remove("over"); }));
$("drop").addEventListener("drop", e => addFiles(e.dataTransfer.files));
$("file").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
$("cam").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
function addFiles(list) {
const incoming = Array.from(list || []).filter(f => f.type.startsWith("image/"));
if (!incoming.length) return;
if (files.length + incoming.length > MAX_PHOTOS) {
showErr("أقصى عدد صور " + MAX_PHOTOS + " في المرة الواحدة — شيل صورة الأول.");
}
for (const f of incoming) {
if (files.length >= MAX_PHOTOS) break;
if (f.size > 10 * 1024 * 1024) { showErr("الصورة " + f.name + " أكبر من 10 ميجا."); continue; }
files.push(f);
}
renderThumbs();
}
/* ===== كاميرا أوتوماتيك ===== */
let camStream = null, camTimer = null, camStill = 0, camSafety = null;
const camCanvas = document.createElement("canvas");
async function openCamera() {
hideErr();
if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
showErr("المتصفح ده مش بيدعم الكاميرا — ارفع صورة من الجهاز.");
return;
}
try {
camStream = await navigator.mediaDevices.getUserMedia({
video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 1280 } },
audio: false
});
} catch (e) {
showErr("مش قادر أفتح الكاميرا (يمكن الإذن مقفول) — ارفع صورة من الجهاز.");
return;
}
const v = $("camVideo");
v.srcObject = camStream;
try { await v.play(); } catch (_) {}
$("camHud").textContent = "قرّب الكاميرا على النبتة… هصوّر لوحدي لما الصورة تبقى واضحة";
$("camSheet").classList.add("on");
camStill = 0;
camTimer = setInterval(autoTick, 450);
clearTimeout(camSafety);
camSafety = setTimeout(() => {
if (camStream) {
$("camHud").textContent = "هصوّر دلوقتي وأحلّل — تقدر تجرّب تاني لو الصورة مش واضحة";
captureNow(false);
}
}, 15000);
}
function closeCamera() {
if (camSafety) { clearTimeout(camSafety); camSafety = null; }
if (camTimer) { clearInterval(camTimer); camTimer = null; }
if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
const v = $("camVideo"); if (v) v.srcObject = null;
$("camSheet").classList.remove("on");
}
function frameStats() {
const v = $("camVideo");
if (!v || !v.videoWidth) return null;
const w = 160, h = Math.max(1, Math.round(v.videoHeight / v.videoWidth * 160));
camCanvas.width = w; camCanvas.height = h;
const ctx = camCanvas.getContext("2d", { willReadFrequently: true });
ctx.drawImage(v, 0, 0, w, h);
const d = ctx.getImageData(0, 0, w, h).data;
let sum = 0, sum2 = 0, sharp = 0;
for (let y = 0; y < h; y++) {
for (let x = 0; x < w; x++) {
const i = (y * w + x) * 4;
const g = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
sum += g; sum2 += g * g;
if (x < w - 1 && y < h - 1) {
const r = (y * w + x + 1) * 4, b = ((y + 1) * w + x) * 4;
sharp += Math.abs(g - d[r]) + Math.abs(g - d[b]);
}
}
}
const n = w * h;
const mean = sum / n;
return { mean, sharp: sharp / n, var: sum2 / n - mean * mean };
}
function autoTick() {
const st = frameStats();
if (!st) return;
const bright = st.mean > 45 && st.mean < 225;
const sharpEnough = st.sharp > 9;
if (bright && sharpEnough) {
camStill++;
$("camHud").textContent = "ثبّت لحظة… " + Math.min(3, camStill) + "/3";
if (camStill >= 3) captureNow(false);
} else {
camStill = 0;
$("camHud").textContent = st.mean <= 45
? "الدنيا ضلمة — قرّب النبتة لضوء أحسن"
: (sharpEnough ? "ثبّت الكاميرا شوية…" : "قرّب الكاميرا على النبتة…");
}
}
function captureNow(manual) {
const v = $("camVideo");
if (!v || !v.videoWidth) { if (manual) showErr("الكاميرا لسه بتفتح — استنى لحظة."); return; }
const maxSide = 1280;
const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
const cw = Math.round(v.videoWidth * scale), ch = Math.round(v.videoHeight * scale);
const c = document.createElement("canvas");
c.width = cw; c.height = ch;
c.getContext("2d").drawImage(v, 0, 0, cw, ch);
c.toBlob(blob => {
if (!blob) { showErr("مش قادر آخد الصورة — جرّب تاني."); return; }
closeCamera();
addFiles([new File([blob], "camera.jpg", { type: "image/jpeg" })]);
analyze();
}, "image/jpeg", 0.88);
}
/* ===== مساعد النبتة ===== */
let lastPlant = null;
const ASK_SUGGEST = ["أرويها كل قد إيه؟", "ينفع أحطها في مية بدل التربة؟", "لو الورق بقى أصفر أعمل إيه؟", "هي سامة للقطط؟"];
function renderChips() {
const box = $("chatChips");
box.innerHTML = "";
ASK_SUGGEST.forEach(q => {
const b = document.createElement("button");
b.textContent = q;
b.onclick = () => askPlant(q);
box.appendChild(b);
});
}
function addMsg(text, who) {
const d = document.createElement("div");
d.className = "msg " + who;
d.textContent = text;
$("chatLog").appendChild(d);
$("chatLog").scrollTop = $("chatLog").scrollHeight;
return d;
}
const LOCAL_INTENTS = [
{ keys: ["ري", "سقي", "سقايه", "ميه", "مياه", "ماء", "اسقي", "بسقي", "تروي", "سقاية"], field: "water", label: "الري" },
{ keys: ["شمس", "ضوء", "اضاءه", "اضاء", "مكان", "نور", "شمش"], field: "light", label: "الإضاءة" },
{ keys: ["حراره", "حر", "برد", "بروده", "درجه", "جو"], field: "temp", label: "الحرارة" },
{ keys: ["تربه", "طين", "كومبوست"], field: "soil", label: "التربة" },
{ keys: ["عمر", "تعيش", "سنين", "سنه"], field: "life", label: "العمر" },
{ keys: ["صعب", "سهل", "عنايه", "مبتدئ"], field: "diff", label: "الصعوبة" },
{ keys: ["سام", "سميه", "قطط", "كلاب", "حيوان", "اطفال", "طفل"], field: "safety", label: "الأمان" },
];
function nameParts(n) {
return String(n || "").split(/[()\[\]{}\/،,·|—-]+/).map((x) => x.trim()).filter(Boolean);
}
function findTablePlant(q) {
const nq = arSearchNorm(q);
let best = null;
(GUIDE || []).forEach((x) => {
const raw = [x.name_ar, x.scientific, x.name_en].concat(Array.isArray(x.aliases) ? x.aliases : []).filter(Boolean);
const names = [];
raw.forEach((n) => { names.push(n); nameParts(n).forEach((p2) => names.push(p2)); });
names.forEach((n) => {
const nn = arSearchNorm(n);
if (nn.length >= 3 && nq.includes(nn) && (!best || nn.length > best.len)) best = { row: x, len: nn.length };
});
});
return best ? best.row : null;
}
function localAnswer(q) {
const row = findTablePlant(q);
if (!row) return null;
const nq = arSearchNorm(q);
const words = nq.split(" ").filter(Boolean);
const hasKey = (k) => {
const kk = arSearchNorm(k);
return words.some((w) => (kk.length >= 3 ? w.includes(kk) : w === kk));
};
const hits = LOCAL_INTENTS.filter((it) => it.keys.some(hasKey));
const nm = row.name_ar || row.name_en || row.scientific;
const note = "الرد ده من جدول العناية عندنا — مش من الموديل، عشان الموديل مش متاح دلوقتي.";
if (!hits.length) {
const parts = [];
if (row.water) parts.push("💧 الري: " + row.water);
if (row.light) parts.push("☀️ الإضاءة: " + row.light);
if (row.temp) parts.push("🌡️ الحرارة: " + row.temp);
if (row.soil) parts.push("🪴 التربة: " + row.soil);
parts.push(safeChips(row).text);
return nm + ":\n" + parts.join("\n") + "\n" + note;
}
const lines = hits.map((it) => {
if (it.field === "safety") return "الأمان — " + safeChips(row).full;
if (it.field === "life") return Array.isArray(row.life)
? "العمر في البيت عادة من " + row.life[0] + " لـ " + row.life[1] + " سنة (تقدير للنوع، مش للنبتة اللي عندك)."
: "العمر: مش متوفر عندنا";
return it.label + ": " + (row[it.field] || "مش متوفر عندنا");
});
return nm + ":\n" + lines.join("\n") + "\n" + note;
}
const SYMPTOM_KEYS = {
1: ["اصفر", "يصفر", "بتصفر", "صفار", "اصفرار"],
2: ["اطراف", "طرف", "مقرمش", "ناشف", "جاف", "جافه"],
3: ["تدبل", "بتدبل", "يدبل", "بيقع", "تساقط", "بيتساقط", "دبلان"],
4: ["بتكبر", "بطيء", "بطيئه", "قزمه", "مش بتطلع"],
5: ["تعفن", "عفن", "ريحه", "وحشه", "طري", "سودا", "مسود"],
6: ["عنكبوت", "خيوط", "بيهتر", "باهته"],
7: ["قطني", "قطنيه", "لزج", "لزجه"],
8: ["ذباب", "بتطير", "حوام"],
9: ["حرق", "فاتحه", "بقع", "شمس"],
10: ["براعم", "برعم", "ازهار"],
11: ["من", "منه", "بق", "نمل", "بتلزق", "ملتصقه"],
12: ["بياض", "دقيقي", "فطر", "طبقه", "بيضا"],
};
function localProblem(q) {
const nq = arSearchNorm(q);
const words = nq.split(" ").filter(Boolean);
const hit = (k) => {
const kk = arSearchNorm(k);
return words.some((w) => (kk.length >= 3 ? w.includes(kk) : w === kk));
};
let best = null;
Object.keys(SYMPTOM_KEYS).forEach((p2) => {
const score = SYMPTOM_KEYS[p2].reduce((n, k) => n + (hit(k) ? (arSearchNorm(k).length >= 5 ? 2 : 1) : 0), 0);
if (score > 0 && (!best || score > best.score)) best = { p: p2, score };
});
if (!best) return null;
const card = document.querySelector('#problems .prob[data-p="' + best.p + '"]');
if (!card) return null;
const title = (card.querySelector("h4") || {}).textContent || "";
const sym = (card.querySelector(".sym") || {}).textContent || "";
const caus = (card.querySelector(".caus") || {}).textContent || "";
const steps = [...card.querySelectorAll("ol li")].map((li, i) => (i + 1) + ") " + li.textContent.trim()).join("\n");
return title.replace(/^\s*\d+\)\s*/, "") + ":\n" + sym + "\n" + caus + "\n" + steps +
"\nالرد ده من قسم «مشاكل شائعة» عندنا — مش من الموديل. ولو عايز تشخيص لحالتك بالظبط، ارفع صورة للنبتة.";
}
const QUOTA_KEY = "doctorai_quota_until";
function quotaCooling() { try { return Number(sessionStorage.getItem(QUOTA_KEY) || 0) > Date.now(); } catch (_) { return false; } }
function markQuota() { try { sessionStorage.setItem(QUOTA_KEY, String(Date.now() + 10 * 60 * 1000)); } catch (_) {} }
function localAnswerTargeted(q) {
const row = findTablePlant(q);
if (row) {
const nq = arSearchNorm(q);
const words = nq.split(" ").filter(Boolean);
const hasKey = (k) => {
const kk = arSearchNorm(k);
return words.some((w) => (kk.length >= 3 ? w.includes(kk) : w === kk));
};
if (LOCAL_INTENTS.some((it) => it.keys.some(hasKey))) return localAnswer(q);
}
return localProblem(q);
}
async function localAnswerReady(q) {
let a = localAnswer(q);
if (!a && !GUIDE) {
try { await loadGuide(); } catch (_) {}
a = localAnswer(q);
}
if (!a) a = localProblem(q);
return a;
}
async function askPlant(question) {
const q = String(question || "").trim();
if (!q) return;
addMsg(q, "q");
$("chatText").value = "";
const pending = addMsg("بفكر…", "a");
if (!GUIDE) { try { await loadGuide(); } catch (_) {} }
const targeted = localAnswerTargeted(q);
if (targeted) {
pending.textContent = targeted;
const tt = document.createElement("span");
tt.className = "srcTag";
tt.textContent = targeted.indexOf("مشاكل شائعة") !== -1 ? "من قسم «مشاكل شائعة» — من غير موديل" : "من جدول العناية — من غير موديل";
pending.appendChild(document.createElement("br"));
pending.appendChild(tt);
return;
}
if (quotaCooling()) {
const quick = await localAnswerReady(q);
if (quick) {
pending.textContent = quick;
const tq = document.createElement("span");
tq.className = "srcTag";
tq.textContent = quick.indexOf("مشاكل شائعة") !== -1 ? "من قسم «مشاكل شائعة» — من غير موديل" : "من جدول العناية — من غير موديل";
pending.appendChild(document.createElement("br"));
pending.appendChild(tq);
return;
}
}
const mentioned = findTablePlant(q);
const curSci = (lastPlant && lastPlant.scientific) || "";
if (mentioned && curSci && arSearchNorm(mentioned.scientific) !== arSearchNorm(curSci)) {
const only = localAnswer(q);
if (only) {
pending.textContent = only;
const tag0 = document.createElement("span");
tag0.className = "srcTag";
tag0.textContent = "من جدول العناية — من غير موديل";
pending.appendChild(document.createElement("br"));
pending.appendChild(tag0);
return;
}
}
try {
const res = await fetch(API_BASE + "/ask", {
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({ question: q, plant: lastPlant || {} })
});
const data = await res.json().catch(() => ({}));
if (data.answer) {
pending.textContent = data.answer;
if (data.provider_ar) {
const tag = document.createElement("span");
tag.className = "srcTag";
tag.textContent = "اللي رد: " + data.provider_ar;
pending.appendChild(document.createElement("br"));
pending.appendChild(tag);
}
return;
}
const local = await localAnswerReady(q);
if (local) {
pending.textContent = local;
const tag = document.createElement("span");
tag.className = "srcTag";
tag.textContent = local.indexOf("مشاكل شائعة") !== -1
? "من قسم «مشاكل شائعة» — من غير موديل"
: "من جدول العناية — من غير موديل";
pending.appendChild(document.createElement("br"));
pending.appendChild(tag);
return;
}
pending.textContent = data.error || "مش قادر أجاوب دلوقتي — جرّب تاني.";
if (data.code === "quota" || /حصة|مش متاح/.test(String(data.error || ""))) {
markQuota();
const hint = document.createElement("div");
hint.className = "fineprint";
hint.style.marginTop = "6px";
hint.innerHTML = 'السؤال الحر بياخد من حصة الموديل. لحد ما ترجع: اكتب اسم النبتة في سؤالك (مثلاً «المونستيرا محتاجة شمس قد إيه؟») وأنا أجاوبك من جدول العناية، أو <a href="#guide">ابحث بالاسم في الدليل</a>، أو <a href="#top">ارفع صورة</a>.';
pending.appendChild(hint);
}
if (data.answer && data.provider_ar) {
const tag = document.createElement("span");
tag.className = "srcTag";
tag.textContent = "اللي رد: " + data.provider_ar;
pending.appendChild(document.createElement("br"));
pending.appendChild(tag);
}
} catch (e) {
const local = await localAnswerReady(q);
if (local) {
pending.textContent = local;
const tag = document.createElement("span");
tag.className = "srcTag";
tag.textContent = local.indexOf("مشاكل شائعة") !== -1
? "من قسم «مشاكل شائعة» — من غير موديل"
: "من جدول العناية — من غير موديل";
pending.appendChild(document.createElement("br"));
pending.appendChild(tag);
return;
}
pending.textContent = "مش قادر أوصل للسيرفر — جرّب تاني.";
}
}
if ("IntersectionObserver" in window && $("guide")) {
new IntersectionObserver((es, ob) => {
if (es.some((e) => e.isIntersecting)) { loadGuide(); ob.disconnect(); }
}, { rootMargin: "300px" }).observe($("guide"));
}
$("gq").addEventListener("input", (e) => renderGuide(e.target.value));
function careSummary(p) {
const lines = [];
const nm = [p.name_ar, p.scientific || p.name_en].filter(Boolean).join(" — ");
if (nm) lines.push("🌿 " + nm);
if (p.water) lines.push("💧 الري: " + p.water);
if (p.light) lines.push("☀️ الإضاءة: " + p.light);
if (p.temp) lines.push("🌡️ الحرارة: " + p.temp);
if (p.toxicity) lines.push("⚠️ السمية: " + p.toxicity);
lines.push("— من Doctor AI");
return lines.join("\n");
}
const copyBtn = $("copybtn");
if (copyBtn) copyBtn.addEventListener("click", async () => {
const p = lastPlant || {};
if (!p.name_ar && !p.scientific) return;
const text = careSummary(p);
const done = (ok) => { copyBtn.textContent = ok ? "✓ اتنسخ الملخص" : "مش قادر أنسخ — حدّد النص يدوي"; setTimeout(() => { copyBtn.textContent = "📋 انسخ ملخص العناية"; }, 2600); };
try { await navigator.clipboard.writeText(text); done(true); }
catch (_) {
const ta = document.createElement("textarea");
ta.value = text; document.body.appendChild(ta); ta.select();
let ok = false;
try { ok = document.execCommand("copy"); } catch (_) {}
ta.remove(); done(ok);
}
});
$("sharebtn").addEventListener("click", async () => {
const p = lastPlant || {};
const sci = p.scientific || p.name_en || "";
if (!sci) return;
const link = currentSpeciesLink(sci);
const btn = $("sharebtn");
const done = (ok) => { btn.textContent = ok ? "✓ اتنسخ اللينك" : "اللينك: " + link; setTimeout(() => { btn.textContent = "🔗 انسخ لينك النبتة دي"; }, 2600); };
try {
await navigator.clipboard.writeText(link);
done(true);
} catch (_) {
const ta = document.createElement("textarea");
ta.value = link; document.body.appendChild(ta); ta.select();
let ok = false;
try { ok = document.execCommand("copy"); } catch (_) {}
ta.remove();
done(ok);
}
});
async function openFromUrl() {
const p = new URLSearchParams(location.search).get("p");
if (!p) return;
try {
const r = await fetch(API_BASE + "/species?q=" + encodeURIComponent(p));
const d = await r.json();
const rows = Array.isArray(d.results) ? d.results : [];
const hit = rows.find((x) => (x.scientific || "").toLowerCase() === p.toLowerCase()) || rows[0];
if (hit) { showFromTable(hit, { noUrl: true }); $("result").classList.add("on"); }
} catch (_) {}
}
openFromUrl();
$("wrongbtn").addEventListener("click", () => {
const q = $("spq");
$("spq").scrollIntoView({ behavior: "smooth", block: "center" });
setTimeout(() => q.focus(), 400);
});
$("chatSend").addEventListener("click", () => askPlant($("chatText").value));
$("chatText").addEventListener("keydown", e => { if (e.key === "Enter") askPlant($("chatText").value); });
renderChips();
renderHist();
function renderThumbs() {
const box = $("thumbs");
box.innerHTML = "";
files.forEach((f, i) => {
const d = document.createElement("div");
d.className = "thumb";
const img = document.createElement("img");
img.alt = "صورة " + (i + 1);
img.src = URL.createObjectURL(f);
const b = document.createElement("button");
b.textContent = "×";
b.setAttribute("aria-label", "شيل الصورة");
b.onclick = () => { files.splice(i, 1); renderThumbs(); };
d.append(img, b);
box.appendChild(d);
});
if (files.length < MAX_PHOTOS) {
const add = document.createElement("div");
add.className = "thumb add";
add.textContent = "+";
add.onclick = () => $("file").click();
box.appendChild(add);
}
$("go").disabled = files.length === 0;
hideErr();
}
/* ===== تجهيز الصور: تصغير + تجميع في صورة واحدة ===== */
function loadImage(file) {
return new Promise((resolve, reject) => {
const url = URL.createObjectURL(file);
const im = new Image();
im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
im.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image")); };
im.src = url;
});
}
async function buildCollage(list) {
const imgs = await Promise.all(list.map(loadImage));
const n = imgs.length;
const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d");
let cols = 1, rows = 1;
if (n === 2) { cols = 2; rows = 1; }
if (n === 3 || n === 4) { cols = 2; rows = 2; }
const cell = Math.floor(COLLAGE / cols);
canvas.width = cell * cols;
canvas.height = cell * rows;
ctx.fillStyle = "#ffffff";
ctx.fillRect(0, 0, canvas.width, canvas.height);
imgs.forEach((im, i) => {
const cx = (i % cols) * cell;
const cy = Math.floor(i / cols) * cell;
const scale = Math.min(cell / im.width, cell / im.height);
const w = im.width * scale, h = im.height * scale;
ctx.drawImage(im, cx + (cell - w) / 2, cy + (cell - h) / 2, w, h);
});
const outW = n === 1 ? Math.min(canvas.width, MAX_SIDE) : canvas.width;
const outH = n === 1 ? Math.round(canvas.height * (outW / canvas.width)) : canvas.height;
const out = document.createElement("canvas");
out.width = outW; out.height = outH;
out.getContext("2d").drawImage(canvas, 0, 0, outW, outH);
return out.toDataURL("image/jpeg", 0.85);
}
/* ===== التحليل ===== */
let timerId = null;
let lastShot = "";
function startLoading() {
$("loading").classList.add("on");
$("go").disabled = true;
const t0 = Date.now();
const steps = $("steps").children;
const bar = $("bar");
const messages = [
[0, "بنجهّز الصور ونبعتهم للموديل", 10],
[2500, "الموديل بيشوف الصورة ويحدد النوع", 45],
[9000, "بنجهّز العناية والأمراض والعلاج بالعربي", 75],
[20000, "آخر خطوة… بنلمّ النتيجة", 92]
];
timerId = setInterval(() => {
const s = Math.round((Date.now() - t0) / 1000);
$("timer").textContent = s + " ثانية";
let idx = 0, pct = 10;
for (const [at, , p] of messages) if (Date.now() - t0 >= at) { pct = p; }
for (let i = 0; i < messages.length; i++) if (Date.now() - t0 >= messages[i][0]) idx = i;
bar.style.width = pct + "%";
for (let i = 0; i < steps.length; i++) steps[i].classList.toggle("on", i <= idx);
}, 400);
}
function stopLoading() {
clearInterval(timerId);
$("loading").classList.remove("on");
$("go").disabled = files.length === 0;
}
function showErr(msg, hintHtml) {
const e = $("err");
e.textContent = msg;
if (hintHtml) {
const d = document.createElement("div");
d.className = "fineprint";
d.style.marginTop = "8px";
d.innerHTML = hintHtml;
e.appendChild(d);
}
e.classList.add("on");
}
function hideErr() { $("err").classList.remove("on"); }
$("go").addEventListener("click", analyze);
$("again").addEventListener("click", () => {
files = []; renderThumbs();
$("result").classList.remove("on");
window.scrollTo({ top: $("tool").offsetTop - 70, behavior: "smooth" });
});
async function analyze() {
if (!files.length) return;
hideErr();
$("result").classList.remove("on");
startLoading();
try {
const image = await buildCollage(files);
lastShot = image;
const ctrl = new AbortController();
const killer = setTimeout(() => ctrl.abort(), 75000);
const res = await fetch(API_BASE + "/identify", {
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({ image }),
signal: ctrl.signal
});
clearTimeout(killer);
const data = await res.json().catch(() => ({}));
if (!res.ok || !data.ok) throw new Error(data.error || "حصلت مشكلة في التحليل — جرّب تاني");
render(data.plant, data.lang, data);
if (!data.plant.kid) fillKidFromGuide(data.plant);
} catch (e) {
const msg = e.name === "AbortError"
? "التحليل خد وقت أطول من المعتاد — جرّب صورة أوضح أو أعد المحاولة."
: (/failed to fetch|networkerror|load failed|aborted/i.test(String(e && e.message || ""))
? "مش جاهز دلوقتي — جرّب تاني بعد لحظة."
: (e.message || "حصلت مشكلة — جرّب تاني"));
const quotaish = /حصة|مش متاح|مشغول/.test(String(msg || ""));
showErr(msg, quotaish
? 'من غير حصة خالص: <a href="#spq">دوّر على النبتة بالاسم</a> (167 نوع بعنايتهم الكاملة)، أو شوف <a href="#problems">المشاكل الشائعة وعلاجها</a>.'
: '');
} finally {
stopLoading();
if ($("result").classList.contains("on")) scrollToResult();
}
}
function scrollToResult() {
const top = $("result").getBoundingClientRect().top + window.scrollY - 78;
window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}
function splitSteps(text) {
const t = String(text || "").trim();
if (!t) return [];
const parts = t.split(/\s*(?:^|\s)\d{1,2}[).\-]\s*/).map(x => x.trim()).filter(Boolean);
return parts.length > 1 ? parts : [];
}
async function searchSpecies() {
const q = ($("spq").value || "").trim();
const box = $("spres");
box.innerHTML = "";
box.classList.add("on");
const load = document.createElement("div");
load.className = "spnone";
load.textContent = "بندوّر…";
box.appendChild(load);
try {
const r = await fetch(API_BASE + "/species?q=" + encodeURIComponent(q));
const d = await r.json();
const rows = Array.isArray(d.results) ? d.results : [];
box.innerHTML = "";
if (!rows.length) {
const n = document.createElement("div");
n.className = "spnone";
n.textContent = "مفيش نوع بالاسم ده في الجدول. جرّب الاسم العلمي، أو ارفع صورة.";
box.appendChild(n);
return;
}
rows.slice(0, 8).forEach((r0) => {
const b = document.createElement("button");
b.type = "button";
b.className = "spitem";
const t = document.createElement("div");
const nm = document.createElement("b");
nm.textContent = r0.name_ar || r0.scientific;
const sc = document.createElement("span");
sc.textContent = (r0.name_en ? r0.name_en + " · " : "") + r0.scientific;
t.append(nm, document.createElement("br"), sc);
const go = document.createElement("span");
go.textContent = "اعرض العناية ←";
b.append(t, go);
b.addEventListener("click", () => showFromTable(r0));
box.appendChild(b);
});
const cnt = document.createElement("div");
cnt.className = "spnone";
cnt.textContent = "الجدول فيه " + d.total + " نوع · اللي فوق أول " + Math.min(8, rows.length) + " نتيجة";
box.appendChild(cnt);
} catch (e) {
box.innerHTML = "";
const n = document.createElement("div");
n.className = "spnone";
n.textContent = "مش قادر أوصل للجدول دلوقتي. جرّب تاني بعد شوية.";
box.appendChild(n);
}
}
const HIST_KEY = "doctorai_hist_v1";
function readHist() {
try { return JSON.parse(localStorage.getItem(HIST_KEY) || "[]").slice(0, 6); } catch (_) { return []; }
}
function pushHist(p) {
try {
const item = {
name_ar: p.name_ar || "", scientific: p.scientific || "", name_en: p.name_en || "",
lifespan: p.lifespan || "", life_source: p.life_source || "species",
water: p.water || "", light: p.light || "", soil: p.soil || "", temp: p.temp || "",
toxicity: p.toxicity || "", difficulty: p.difficulty || "", ts: Date.now(),
};
if (!item.name_ar && !item.scientific) return;
const list = readHist().filter((x) => (x.scientific || x.name_ar) !== (item.scientific || item.name_ar));
list.unshift(item);
localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, 6)));
renderHist();
} catch (_) {}
}
function renderHist() {
const box = $("hist");
if (!box) return;
box.innerHTML = "";
readHist().forEach((h) => {
const b = document.createElement("button");
b.type = "button";
b.className = "hchip";
b.textContent = "🕘 " + (h.name_ar || h.scientific);
b.addEventListener("click", () => {
lastShot = null;
render({
name_ar: h.name_ar, scientific: h.scientific, name_en: h.name_en,
confidence: 0, lifespan: h.lifespan, life_source: h.life_source || "species",
health: "من سجلّك، مش من تحليل جديد",
water: h.water, light: h.light, soil: h.soil, temp: h.temp,
toxicity: h.toxicity, difficulty: h.difficulty,
diseases: [], alternatives: [], uncertain: false,
}, "ar", { fromTable: true, fromHistory: true, provider_ar: "سجلّك (من غير صورة)" });
$("result").classList.add("on");
scrollToResult();
});
box.appendChild(b);
});
}
const PLANT_KEY = "doctorai_plants_v1";
function readPlants() {
try { return JSON.parse(localStorage.getItem(PLANT_KEY) || "[]"); } catch (_) { return []; }
}
function writePlants(list) {
try { localStorage.setItem(PLANT_KEY, JSON.stringify(list.slice(0, 40))); } catch (_) {}
renderPlants();
}
const WATER_UNITS = { "يومين": [2, 1], "يوم": [0, 1], "أيام": [0, 1], "ايام": [0, 1],
"أسبوعين": [2, 7], "اسبوعين": [2, 7], "أسابيع": [0, 7], "اسابيع": [0, 7], "أسبوع": [0, 7], "اسبوع": [0, 7],
"شهرين": [2, 30], "شهور": [0, 30], "شهر": [0, 30] };
const WATER_RE = /(\d+)?\s*(?:[-–]\s*(\d+))?\s*(يومين|يوم|أيام|ايام|أسبوعين|اسبوعين|أسابيع|اسابيع|أسبوع|اسبوع|شهرين|شهور|شهر)/;
function waterDays(txt) {
const t = String(txt || "").replace(/[\u0660-\u0669]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
if (!t) return 7;
const m = t.match(WATER_RE);
if (m) {
const u = WATER_UNITS[m[3]] || [0, 7];
const n = m[1] ? parseInt(m[1], 10) : (u[0] || 1);
if (n > 0) return Math.max(1, Math.min(120, Math.round(n * u[1])));
}
if (/دايما|دائمًا|دايمًا|باستمرار/.test(t) && /مبلول|رطب|مية|ميه/.test(t)) return 2;
return 7;
}
function plantDays(pl) {
if (pl && pl.customDays) return pl.customDays;
const sp = GUIDE && pl && pl.sci ? GUIDE.find((x) => x.scientific === pl.sci) : null;
const fromTable = sp && sp.water ? waterDays(sp.water) : 0;
return fromTable || (pl && pl.days) || waterDays(pl && pl.water) || 7;
}
function makeThumb(src) {
return new Promise((res) => {
if (!src) return res("");
const im = new Image();
im.onload = () => {
try {
const S = 96, c = document.createElement("canvas");
c.width = S; c.height = S;
const x = c.getContext("2d");
const k = Math.max(S / im.width, S / im.height);
const w = im.width * k, h = im.height * k;
x.drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
res(c.toDataURL("image/jpeg", 0.6));
} catch (_) { res(""); }
};
im.onerror = () => res("");
im.src = src;
});
}
async function addCurrentPlant() {
const p = lastPlant || {};
const sci = p.scientific || p.name_en || p.name_ar || "";
if (!sci) return;
const btn = $("addbtn");
const days = waterDays((GUIDE && GUIDE.find((x) => x.scientific === sci) || {}).water || p.water);
const thumb = await makeThumb(lastShot);
const list = readPlants().filter((x) => (x.sci || "") !== sci);
list.unshift({ sci, name_ar: p.name_ar || "", name_en: p.name_en || "", water: p.water || "", days, last: Date.now(), thumb });
writePlants(list);
if (btn) {
btn.textContent = "✓ اتضافت — الري كل " + days + " يوم";
setTimeout(() => { btn.textContent = "🌱 ضيفها لنباتاتي"; }, 2800);
}
}
let plantsLoadTried = false;
function renderPlants() {
const grid = $("mpgrid");
if (!grid) return;
const list = readPlants();
if (!GUIDE && list.length && !plantsLoadTried) {
plantsLoadTried = true;
setTimeout(() => { try { loadGuide().then(() => renderPlants()).catch(() => {}); } catch (e) {} }, 0);
}
grid.innerHTML = "";
let due = 0;
if (!list.length) {
const d = document.createElement("div");
d.className = "mpnone";
d.textContent = "لسه مفيش نباتات محفوظة. حلّل صورة نبتة واضغط «ضيفها لنباتاتي» وهيظهر هنا ميعاد ريها.";
grid.appendChild(d);
}
list.forEach((pl, i) => {
const days = plantDays(pl);
const dueAt = (pl.last || Date.now()) + days * 86400000;
const left = Math.ceil((dueAt - Date.now()) / 86400000);
if (left <= 0) due++;
const card = document.createElement("div");
card.className = "mp";
if (pl.thumb) {
const im = document.createElement("img");
im.src = pl.thumb; im.alt = pl.name_ar || pl.sci || "نبتة";
card.appendChild(im);
} else {
const ph = document.createElement("div");
ph.className = "ph"; ph.textContent = "🪴";
card.appendChild(ph);
}
const body = document.createElement("div");
const nm = document.createElement("div"); nm.className = "nm"; nm.textContent = pl.name_ar || pl.name_en || pl.sci;
const sc = document.createElement("div"); sc.className = "sc"; sc.textContent = pl.sci || "";
const dd = document.createElement("span");
dd.className = "due " + (left > 0 ? "ok" : (left === 0 ? "now" : "late"));
dd.textContent = (left > 0
? "الري بعد " + left + " يوم"
: (left === 0 ? "محتاجة ري النهاردة" : "فات معاد الري بـ " + Math.abs(left) + " يوم")) + " · كل " + days + " يوم";
const acts = document.createElement("div"); acts.className = "acts";
const b1 = document.createElement("button"); b1.type = "button"; b1.textContent = "💧 سقيتها النهاردة";
b1.addEventListener("click", () => {
const l = readPlants();
if (l[i]) { l[i].last = Date.now(); writePlants(l); }
renderPlants();
});
const b2 = document.createElement("button"); b2.type = "button"; b2.textContent = "مسح";
let armed = false;
b2.addEventListener("click", () => {
if (!armed) {
armed = true;
b2.textContent = "متأكد؟ اضغط تاني";
b2.classList.add("danger");
setTimeout(() => { if (armed) { armed = false; b2.textContent = "مسح"; b2.classList.remove("danger"); } }, 4000);
return;
}
const l = readPlants();
l.splice(i, 1);
writePlants(l);
renderPlants();
});
acts.append(b1, b2);
const lw = document.createElement("span");
lw.className = "last";
lw.textContent = pl.last ? ("آخر سقي: " + new Date(pl.last).toLocaleDateString("ar-EG", { day: "numeric", month: "long" })) : "لسه مفيش سقي مسجّل";
const sp = GUIDE ? GUIDE.find((x) => x.scientific === pl.sci) : null;
let sfl = null;
if (sp) {
const ch = safeChips(sp);
sfl = document.createElement("span");
sfl.className = "gsafe" + (ch.warn ? " warn" : (ch.ok ? " ok" : ""));
sfl.textContent = ch.text;
sfl.title = ch.full;
}
body.append(nm, sc, dd);
const sel = document.createElement("select");
sel.className = "mpdays";
sel.setAttribute("aria-label", "ميعاد الري كل كام يوم");
[2, 3, 5, 7, 10, 14, 21, 30].forEach((dv) => {
const o = document.createElement("option");
o.value = String(dv);
o.textContent = "كل " + dv + " يوم";
if (dv === days) o.selected = true;
sel.appendChild(o);
});
sel.addEventListener("change", () => {
const l = readPlants();
if (l[i]) { l[i].customDays = parseInt(sel.value, 10) || 0; writePlants(l); }
renderPlants();
});
body.append(sel);
if (sfl) body.append(sfl);
body.append(lw, acts);
card.appendChild(body);
grid.appendChild(card);
});
const badge = $("navcount");
if (badge) {
if (due) { badge.textContent = due; badge.style.display = "inline-block"; }
else badge.style.display = "none";
}
const bar = $("duebar");
if (bar) {
const today = new Date().toDateString();
const hidden = localStorage.getItem(DUE_KEY) === today;
if (due > 0 && !hidden) {
$("duetext").textContent = due === 1
? "عندك نبتة واحدة محتاجة ري النهاردة 💧"
: "عندك " + due + " نباتات محتاجين ري النهاردة 💧";
bar.style.display = "flex";
} else {
bar.style.display = "none";
}
}
}
const DUE_KEY = "doctorai_duebar_v1";
const dueDismiss = $("duedismiss");
if (dueDismiss) dueDismiss.addEventListener("click", () => {
try { localStorage.setItem(DUE_KEY, new Date().toDateString()); } catch (_) {}
$("duebar").style.display = "none";
});
function icsDay(ms) {
const d = new Date(ms), p = (n) => String(n).padStart(2, "0");
return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
}
function buildICS(list) {
const esc = (t) => String(t || "").replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\n/g, "\\n");
const stamp = icsDay(Date.now()) + "T000000Z";
const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Doctor AI//nabaty//AR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:ري نباتاتي"];
list.forEach((pl, i) => {
const days = plantDays(pl);
const due = (pl.last || Date.now()) + days * 86400000;
const nm = pl.name_ar || pl.name_en || pl.sci || "نبتة";
out.push(
"BEGIN:VEVENT",
"UID:doctorai-" + (pl.sci || pl.name_ar || i).toString().replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase() + "-" + Math.round(due) + "@doctor-ai",
"DTSTAMP:" + stamp,
"DTSTART;VALUE=DATE:" + icsDay(due),
"RRULE:FREQ=DAILY;INTERVAL=" + days,
"SUMMARY:" + esc("ري " + nm),
"DESCRIPTION:" + esc("من Doctor AI — كل " + days + " يوم، تقدير من جدول العناية"),
"BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", "DESCRIPTION:" + esc("ري " + nm), "END:VALARM",
"END:VEVENT"
);
});
out.push("END:VCALENDAR");
return out.join("\r\n") + "\r\n";
}
$("icsbtn").addEventListener("click", async () => {
const btn = $("icsbtn");
const list = readPlants();
const label = "📅 نزّل مواعيد الري (تقويم)";
if (list.length && !GUIDE) {
btn.textContent = "بجهّز الملف…";
try { await loadGuide(); } catch (_) {}
btn.textContent = label;
}
if (!list.length) {
btn.textContent = "ضيف نبتة الأول";
setTimeout(() => { btn.textContent = label; }, 2600);
return;
}
const blob = new Blob([buildICS(list)], { type: "text/calendar;charset=utf-8" });
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "doctor-ai-watering.ics";
document.body.appendChild(a); a.click(); a.remove();
setTimeout(() => URL.revokeObjectURL(url), 5000);
btn.textContent = "✓ نزّل الملف (" + list.length + " نبتة)";
setTimeout(() => { btn.textContent = label; }, 3000);
});
$("backupbtn").addEventListener("click", () => {
const btn = $("backupbtn");
const list = readPlants();
const label = "💾 احفظ نسخة من نباتاتي";
if (!list.length) {
btn.textContent = "ضيف نبتة الأول";
setTimeout(() => { btn.textContent = label; }, 2600);
return;
}
const blob = new Blob([JSON.stringify({ app: "doctor-ai", v: 1, saved_at: new Date().toISOString(), plants: list }, null, 2)], { type: "application/json" });
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url; a.download = "doctor-ai-plants.json";
document.body.appendChild(a); a.click(); a.remove();
setTimeout(() => URL.revokeObjectURL(url), 5000);
btn.textContent = "✓ اتحفظت (" + list.length + " نبتة)";
setTimeout(() => { btn.textContent = label; }, 3000);
});
$("restorebtn").addEventListener("click", () => $("restorefile").click());
$("restorefile").addEventListener("change", async (ev) => {
const btn = $("restorebtn");
const label = "⬆️ استرجع نسخة";
const f = ev.target.files && ev.target.files[0];
if (!f) return;
try {
const data = JSON.parse(await f.text());
const rows = Array.isArray(data) ? data : (Array.isArray(data.plants) ? data.plants : null);
if (!rows) throw new Error("bad");
const clean = rows.filter((x) => x && (x.sci || x.name_ar || x.name_en)).slice(0, 40).map((x) => ({
sci: String(x.sci || "").slice(0, 120),
name_ar: String(x.name_ar || "").slice(0, 120),
name_en: String(x.name_en || "").slice(0, 120),
water: String(x.water || "").slice(0, 200),
days: parseInt(x.days, 10) || 0,
customDays: parseInt(x.customDays, 10) || 0,
last: parseInt(x.last, 10) || Date.now(),
thumb: typeof x.thumb === "string" && x.thumb.startsWith("data:image") ? x.thumb : ""
}));
if (!clean.length) throw new Error("empty");
const had = readPlants().length;
if (had && !confirm("عندك " + had + " نبتة محفوظة — النسخة دي فيها " + clean.length + ". أستبدلها؟")) return;
writePlants(clean);
btn.textContent = "✓ اتسترجعوا (" + clean.length + " نبتة)";
} catch (_) {
btn.textContent = "الملف مش مفهوم";
}
ev.target.value = "";
setTimeout(() => { btn.textContent = label; }, 3200);
});
function matchPlants() {
const box = $("m-res");
if (!box) return;
const light = $("m-light").value, care = $("m-care").value;
const pets = $("m-pets") ? $("m-pets").value : "no";
const kids = $("m-kids") ? $("m-kids").value : "no";
const water = $("m-water") ? $("m-water").value : "any";
const safeOnly = pets === "yes" || kids === "yes";
const all = GUIDE || [];
if (!all.length) {
box.innerHTML = '<p class="fineprint">بنجيب الجدول… جرّب تاني بعد لحظة.</p>';
loadGuide().then(() => setTimeout(matchPlants, 400));
return;
}
const pass = (x) => {
const L = x.light || "", D = x.diff || "";
if (pets === "yes" && x.pet !== "safe") return false;
if (kids === "yes" && x.kid !== "ok") return false;
if (care === "easy" && D !== "سهل") return false;
if (water === "dry" && waterDays(x.water) < 10) return false;
const lv = Array.isArray(x.light_levels) ? x.light_levels : null;
if (light === "low") {
if (lv ? !lv.includes("low") : !/(ضعيف|يتحمل الإضاءة|متحمل)/.test(L)) return false;
}
if (light === "sun") {
if (lv ? !lv.includes("sun") : !/شمس/.test(L)) return false;
}
if (light === "mid") {
if (lv ? !lv.includes("mid") : !/(غير مباشر|متوسط|ساطع|يتحمل)/.test(L)) return false;
}
return true;
};
let ok = all.filter(pass);
box.innerHTML = "";
if (!ok.length) {
const who = pets === "yes" && kids === "yes" ? "الحيوانات والأطفال" : (pets === "yes" ? "الحيوانات" : "الأطفال");
const msg = document.createElement("p");
msg.className = "fineprint";
msg.style.textAlign = "start";
msg.textContent = safeOnly
? "مفيش نوع في الجدول حالته متأكدة إنه آمن مع " + who + " بالمواصفات دي — ومش هعرضلك بدائل غير آمنة كأنها قريبة. جرّب تغيّر شرط الإضاءة أو الصعوبة، أو شوف النباتات الآمنة كلها من غير باقي الشروط."
: "مفيش نوع مطابق للظروف دي في الجدول — جرّب تسمح بإضاءة أقوى أو بنوع مش سهل.";
box.appendChild(msg);
if (safeOnly) {
const b = document.createElement("button");
b.type = "button";
b.className = "btn";
b.style.cssText = "width:auto; margin-top:10px; padding:10px 18px; font-size:14px";
b.textContent = "شوف النباتات الآمنة كلها";
b.addEventListener("click", () => {
$("m-light").value = "any";
$("m-care").value = "any";
matchPlants();
});
box.appendChild(b);
}
return;
}
const head = document.createElement("p");
head.className = "fineprint";
head.style.textAlign = "start";
head.style.margin = "0";
head.textContent = "لقيت " + arCountPhrase(ok.length, "نوع واحد", "نوعين", "أنواع", "نوع") + " " + arCount(ok.length, "مناسب", "مناسبين", "مناسبة", "مناسب") + (safeOnly ? " (كلهم حالتهم متأكدة إنهم آمنين مع " + (pets === "yes" && kids === "yes" ? "الحيوانات والأطفال" : (pets === "yes" ? "الحيوانات" : "الأطفال")) + ")" : "") + (ok.length > 6 ? " — أول 6:" : ":");
box.appendChild(head);
const drawCards = (list) => {
list.forEach((x) => {
const c = document.createElement("div");
c.className = "mcard";
const b = document.createElement("b"); b.textContent = x.name_ar || x.scientific;
const sc = document.createElement("div"); sc.className = "sc"; sc.textContent = x.scientific || "";
const why = document.createElement("div"); why.className = "why";
const wd = waterDays(x.water);
const l1 = document.createElement("span"); l1.textContent = "💧 " + (wd === 1 ? "كل يوم" : (wd === 7 ? "كل أسبوع" : "كل " + wd + " يوم"));
const l2 = document.createElement("span"); l2.textContent = "☀️ " + (x.light || "—");
const l3 = document.createElement("span");
const petTxt = x.pet === "safe" ? "🐾 آمنة للحيوانات" : (x.pet === "toxic" ? "🐾 سامة للحيوانات" : "🐾 مش متأكد للحيوانات");
l3.textContent = (x.pet === "safe" ? "✅ " : (x.pet === "toxic" ? "⚠️ " : "❔ ")) + petTxt;
const l4 = document.createElement("span");
const kidTxt = x.kid === "ok" ? "👶 آمنة مع الأطفال" : (x.kid === "watch" ? "👶 فيها أشواك/حواف — بعيد عن إيد الأطفال" : (x.kid === "toxic" ? "👶 مش آمنة للأطفال" : "👶 مش متأكد"));
l4.textContent = (x.kid === "ok" ? "✅ " : (x.kid === "toxic" ? "⚠️ " : (x.kid === "watch" ? "⚠️ " : "❔ "))) + kidTxt;
why.append(l1, l2, l3, l4);
const btn = document.createElement("button");
btn.type = "button"; btn.textContent = "اعرض العناية";
btn.addEventListener("click", () => showFromTable(x));
c.append(b, sc, why, btn);
box.appendChild(c);
});
};
drawCards(ok.slice(0, 6));
if (ok.length > 6) {
const more = document.createElement("button");
more.type = "button";
more.className = "btn ghost";
more.style.cssText = "width:auto; margin-top:10px; padding:10px 18px; font-size:14px";
more.textContent = "اعرض الـ" + (ok.length - 6) + " الباقيين";
more.addEventListener("click", () => {
more.remove();
drawCards(ok.slice(6));
head.textContent = "كل النتايج: " + arCountPhrase(ok.length, "نوع واحد", "نوعين", "أنواع", "نوع") + (safeOnly ? " (كلهم حالتهم متأكدة إنهم آمنين مع " + (pets === "yes" && kids === "yes" ? "الحيوانات والأطفال" : (pets === "yes" ? "الحيوانات" : "الأطفال")) + ")" : "") + ":";
});
box.appendChild(more);
}
}
const mgo = $("m-go");
if (mgo) mgo.addEventListener("click", matchPlants);
$("addbtn").addEventListener("click", addCurrentPlant);
renderPlants();
var GUIDE = null;
var guideFilter = "all";
const GUIDE_CACHE_KEY = "docai_guide_v3";
const GUIDE_CACHE_DAYS = 7;
function guideFromCache() {
try {
const raw = localStorage.getItem(GUIDE_CACHE_KEY);
if (!raw) return null;
const o = JSON.parse(raw);
if (!o || !Array.isArray(o.rows) || !o.rows.length) return null;
// النسخة المحفوظة بتُستخدم حتى لو قديمة — أحسن من رسالة خطأ، والتحميل بيحدّثها في الخلفية
return o.rows;
} catch (_) { return null; }
}
function guideRetryButton(msg) {
const grid = $("ggrid");
if (!grid) return;
grid.innerHTML = "";
const p = document.createElement("p");
p.className = "fineprint";
p.style.textAlign = "start";
p.textContent = msg;
const b = document.createElement("button");
b.type = "button";
b.className = "btn";
b.style.cssText = "width:auto; margin-top:10px; padding:10px 18px; font-size:14px";
b.textContent = "جرّب تاني";
b.addEventListener("click", () => { GUIDE = null; loadGuide(); });
grid.append(p, b);
}
async function loadGuide() {
const grid = $("ggrid");
if (!grid || GUIDE) return;
const cached = guideFromCache();
if (cached) { GUIDE = cached; syncTotals(); renderGuide(($("gq") || {}).value || ""); }
else grid.innerHTML = '<p class="fineprint">بنجيب الدليل…</p>';
try {
const r = await fetch(API_BASE + "/species");
if (!r.ok) throw new Error("status " + r.status);
const d = await r.json();
const rows = Array.isArray(d.results) ? d.results : [];
if (!rows.length) throw new Error("empty");
GUIDE = rows;
try { localStorage.setItem(GUIDE_CACHE_KEY, JSON.stringify({ ts: Date.now(), rows })); } catch (_) {}
syncTotals();
renderGuide(($("gq") || {}).value || "");
} catch (e) {
if (cached) return; // عندنا نسخة محفوظة — الدليل شغال، مش محتاجين نزعّق
const busy = /status 429|status 5\d\d/.test(String(e && e.message || e));
guideRetryButton(busy
? "السيرفر مشغول دلوقتي — جرّب بعد شوية."
: "مش جاهز دلوقتي — جرّب تاني بعد لحظة.");
}
}
function syncTotals() {
const n = Array.isArray(GUIDE) ? GUIDE.length : 0;
if (!n) return;
const a = $("m-total");
if (a) a.textContent = n;
document.querySelectorAll(".js-total").forEach((el) => { el.textContent = n; });
const cnt = (f) => GUIDE.filter(f).length;
const set = (cls, v) => { const el = document.querySelector("." + cls); if (el) el.textContent = v; };
set("js-pet-safe", cnt((x) => x.pet === "safe"));
set("js-pet-toxic", cnt((x) => x.pet === "toxic"));
set("js-pet-unknown", cnt((x) => x.pet === "unknown"));
set("js-kid-ok", cnt((x) => x.kid === "ok"));
set("js-kid-watch", cnt((x) => x.kid === "watch"));
set("js-kid-toxic", cnt((x) => x.kid === "toxic"));
set("js-kid-unknown", cnt((x) => x.kid === "unknown"));
document.querySelectorAll(".js-probcount").forEach((el) => {
const n = document.querySelectorAll("#problems .prob").length;
if (n) el.textContent = String(n);
});
const low = (x) => Array.isArray(x.light_levels) ? x.light_levels.includes("low") : /(ضعيف|يتحمل|متحمل)/.test(x.light || "");
const chipCount = { all: n, petsafe: cnt((x) => x.pet === "safe"), kidsafe: cnt((x) => x.kid === "ok"), easy: cnt((x) => x.diff === "سهل"), lowlight: cnt(low) };
const chipLabel = { all: "الكل", petsafe: "🐾 آمن للحيوانات", kidsafe: "👶 آمن للأطفال", easy: "سهل العناية", lowlight: "يتحمل الضوء الضعيف" };
Object.keys(chipLabel).forEach((f) => {
const b = document.querySelector('#gfilters .symchip[data-f="' + f + '"]');
if (b) b.textContent = chipLabel[f] + " (" + chipCount[f] + ")";
});
}
function safeChips(x) {
const p = x.pet === "safe" ? "🐾 آمنة" : (x.pet === "toxic" ? "🐾 سامة" : "🐾 مش متأكد");
const k = x.kid === "ok" ? "👶 آمنة" : (x.kid === "watch" ? "👶 أشواك" : (x.kid === "toxic" ? "👶 مش للأطفال" : "👶 مش متأكد"));
const full = "الحيوانات: " + (x.pet === "safe" ? "آمنة" : (x.pet === "toxic" ? "سامة" : "مش متأكد")) +
" · الأطفال: " + (x.kid === "ok" ? "آمنة (غير سامة + مفيش أشواك)" : (x.kid === "watch" ? "غير سامة بس فيها أشواك/حواف — بعيد عن إيد الأطفال" : (x.kid === "toxic" ? "مش آمنة — سامة عند البلع" : "مش متأكد")));
return { text: p + " · " + k, full: full, warn: x.pet === "toxic" || x.kid === "toxic", ok: x.pet === "safe" && x.kid === "ok" };
}
function arSearchNorm(t) {
return String(t || "").toLowerCase()
.replace(/[\u064B-\u0652\u0670\u0640]/g, "")
.replace(/[أإآٱ]/g, "ا")
.replace(/[ىي]/g, "ي")
.replace(/[ةه]/g, "ه")
.replace(/\s+/g, " ")
.trim();
}
function arCount(n, one, two, few, many) {
if (n === 1) return one;
if (n === 2) return two;
if (n >= 3 && n <= 10) return few;
return many;
}
function arCountPhrase(n, one, two, few, many) {
return (n === 1 || n === 2) ? arCount(n, one, two, few, many) : n + " " + arCount(n, one, two, few, many);
}
function renderGuide(q) {
const grid = $("ggrid");
if (!grid || !GUIDE) return;
const t = String(q || "").trim().toLowerCase();
const nq = arSearchNorm(t);
const guideFields = (x) => [x.name_ar, x.scientific, x.name_en].concat(Array.isArray(x.aliases) ? x.aliases : []);
const nqNoAl = nq.replace(/^ال/, "");
let rows = nq
? GUIDE.filter((x) => guideFields(x).some((f) => {
const nf = arSearchNorm(f);
return nf.includes(nq) || (nqNoAl.length >= 2 && nf.includes(nqNoAl));
}))
: GUIDE;
if (nq && !rows.length) {
const sk = (t) => arSearchNorm(t).replace(/^ال/, "").replace(/[اهةيو\s]/g, "");
const nsk = sk(t);
if (nsk.length >= 3) rows = GUIDE.filter((x) => guideFields(x).some((f) => sk(f).includes(nsk)));
}
if (guideFilter === "petsafe") rows = rows.filter((x) => x.pet === "safe");
else if (guideFilter === "kidsafe") rows = rows.filter((x) => x.kid === "ok");
else if (guideFilter === "easy") rows = rows.filter((x) => x.diff === "سهل");
else if (guideFilter === "lowlight") rows = rows.filter((x) => Array.isArray(x.light_levels) ? x.light_levels.includes("low") : /(ضعيف|يتحمل|متحمل)/.test(x.light || ""));
grid.innerHTML = "";
rows.slice(0, 200).forEach((x) => {
const wrap = document.createElement("div");
wrap.className = "gwrap";
const b = document.createElement("button");
b.type = "button";
b.className = "gcard";
const n = document.createElement("b");
n.textContent = x.name_ar || x.scientific;
const sc = document.createElement("span");
sc.textContent = (x.name_en ? x.name_en + " · " : "") + (x.scientific || "");
b.append(n, sc);
const chips = safeChips(x);
const sf = document.createElement("span");
sf.className = "gsafe" + (chips.warn ? " warn" : (chips.ok ? " ok" : ""));
sf.textContent = chips.text;
sf.title = chips.full;
b.append(sf);
b.addEventListener("click", () => showFromTable(x));
const foot = document.createElement("div");
foot.className = "gfoot";
const w = document.createElement("span");
w.className = "gw";
const wd = waterDays(x.water);
w.textContent = wd === 1 ? "💧 كل يوم" : (wd === 7 ? "💧 كل أسبوع" : "💧 كل " + wd + " يوم");
const add = document.createElement("button");
add.type = "button";
add.className = "gadd" + (readPlants().some((pl) => pl.sci === x.scientific) ? " on" : "");
add.textContent = add.classList.contains("on") ? "✓ في نباتاتي" : "+ نباتاتي";
add.addEventListener("click", () => {
const sci = x.scientific || "";
if (!sci) return;
const list = readPlants().filter((pl) => pl.sci !== sci);
list.unshift({ sci, name_ar: x.name_ar || "", name_en: x.name_en || "", water: x.water || "", days: waterDays(x.water), last: Date.now(), thumb: "" });
writePlants(list);
add.classList.add("on");
add.textContent = "✓ في نباتاتي";
});
const share = document.createElement("button");
share.type = "button";
share.className = "gadd";
share.textContent = "🔗";
share.title = "انسخ لينك النبتة";
share.setAttribute("aria-label", "انسخ لينك " + (x.name_ar || x.scientific || ""));
share.addEventListener("click", async () => {
const link = currentSpeciesLink(x.scientific || "");
const done = (ok) => { share.textContent = ok ? "✓" : "…"; setTimeout(() => { share.textContent = "🔗"; }, 1600); };
try { await navigator.clipboard.writeText(link); done(true); }
catch (_) {
const ta = document.createElement("textarea");
ta.value = link; document.body.appendChild(ta); ta.select();
let ok = false;
try { ok = document.execCommand("copy"); } catch (_) {}
ta.remove(); done(ok);
}
});
foot.append(w, share, add);
wrap.append(b, foot);
grid.appendChild(wrap);
});
const c = $("gcount");
if (c) {
c.textContent = rows.length ? "الظاهر: " + arCountPhrase(rows.length, "نوع واحد", "نوعين", "أنواع", "نوع") + " من " + GUIDE.length
: (t ? "مفيش نوع بالاسم ده في الجدول." : (guideFilter !== "all" ? "مفيش نوع مطابق للفلتر ده." : "مفيش نوع."));
if (!rows.length) {
const hint = document.createElement("a");
hint.href = "#problems";
hint.className = "gohint";
hint.textContent = "لو بتدوّر على حل مشكلة (اصفرار، تساقط ورق، حشرات) → مشاكل شائعة";
c.appendChild(document.createElement("br"));
c.appendChild(hint);
const qq = arSearchNorm(t);
const hits = qq ? [...document.querySelectorAll("#problems .prob")]
.filter((el) => arSearchNorm(el.textContent).includes(qq)).slice(0, 3) : [];
if (hits.length) {
const wrap = document.createElement("div");
wrap.className = "probhits";
const lab = document.createElement("div");
lab.className = "fineprint";
lab.style.marginTop = "10px";
lab.textContent = "لقيت مشاكل شائعة بنفس الكلمة:";
wrap.appendChild(lab);
hits.forEach((el) => {
const bt = document.createElement("button");
bt.type = "button";
bt.className = "probhit";
const h = el.querySelector("h4");
bt.textContent = h ? h.textContent : "مشكلة";
bt.addEventListener("click", () => {
el.scrollIntoView({ behavior: "smooth", block: "center" });
el.classList.add("flash");
setTimeout(() => el.classList.remove("flash"), 1800);
});
wrap.appendChild(bt);
});
c.appendChild(wrap);
}
}
}
}
function currentSpeciesLink(sci) {
return location.origin + location.pathname + "?p=" + encodeURIComponent(sci) + "#guide";
}
function setSpeciesUrl(sci) {
try { history.replaceState(null, "", "?p=" + encodeURIComponent(sci) + "#guide"); } catch (_) {}
}
function showFromTable(r0, opts) {
if (!opts || !opts.noUrl) setSpeciesUrl(r0.scientific || "");
const life = Array.isArray(r0.life) ? r0.life[0] + "–" + r0.life[1] + " سنة" : "";
lastShot = null;
render({
name_ar: r0.name_ar,
scientific: r0.scientific,
confidence: 0,
lifespan: life,
life_source: "species",
health: "من الجدول، مش من تحليل صورة",
water: r0.water, light: r0.light, soil: r0.soil, temp: r0.temp,
toxicity: r0.tox, difficulty: r0.diff, pet: r0.pet, kid: r0.kid,
diseases: [], alternatives: [], uncertain: false,
}, "ar", { fromTable: true, provider_ar: "جدول العناية (من غير صورة)" });
$("result").classList.add("on");
scrollToResult();
}
async function fillKidFromGuide(p) {
try {
if (!Array.isArray(GUIDE) && typeof loadGuide === "function") await loadGuide();
if (!Array.isArray(GUIDE) || !p || !p.scientific) return;
const g = GUIDE.find((x) => String(x.scientific || "").toLowerCase() === String(p.scientific || "").toLowerCase());
if (!g || !g.kid) return;
p.kid = g.kid;
if (!p.pet && g.pet) p.pet = g.pet;
const kw = $("r-kidwrap"), kv = $("r-kid");
if (!kw || !kv) return;
kv.textContent = g.kid === "ok" ? "آمنة مع الأطفال (غير سامة عند البلع + مفيش أشواك/حواف حادة)"
: g.kid === "watch" ? "غير سامة، بس فيها أشواك/حواف — خليها بعيد عن إيد الأطفال"
: g.kid === "toxic" ? "مش آمنة للأطفال — سامة عند البلع" : "مش متأكد";
kw.style.display = "";
} catch (_) {}
}
function render(p, lang, meta) {
meta = meta || {};
lastPlant = p;
if (!meta.fromHistory) pushHist(p);
$("chatLog").innerHTML = "";
const shot = $("r-photo");
if (lastShot) { shot.src = lastShot; shot.classList.add("on"); } else { shot.classList.remove("on"); }
const src = $("r-src");
src.innerHTML = "";
const who = document.createElement("span");
who.className = "tag2";
who.textContent = "اللي رد: " + (meta.provider_ar || "Cloudflare Workers AI");
src.appendChild(who);
if (meta.provider === "plantnet") {
const a = document.createElement("a");
a.href = "https://plantnet.org/"; a.target = "_blank"; a.rel = "noopener";
a.textContent = "Powered by Pl@ntNet ↗";
src.appendChild(a);
}
if (meta.agreement === "genus") {
const ok = document.createElement("span");
ok.className = "tag2";
ok.style.background = "#eaf7ee";
ok.textContent = "✓ متوافق مع Pl@ntNet";
src.appendChild(ok);
}
if (meta.t && meta.t.total) {
const tm = document.createElement("span");
tm.textContent = "التحليل خد " + Math.round(meta.t.total / 1000) + " ثانية";
src.appendChild(tm);
}
const part = $("r-partial");
if (meta.partial) {
part.textContent = "التحليل ده اتعمل من غير الموديل الكامل (المزوّد اللي رد بيعرف النوع بس)، فحالة النبتة في الصورة والأمراض مش متاحة دلوقتي. جرّب تاني بعد شوية لو محتاجها.";
part.classList.add("on");
} else {
part.classList.remove("on");
}
$("r-name").textContent = p.name_ar || "—";
const nm = p.name_ar || p.scientific || "نبتة";
$("live").textContent = "تم التحليل: " + nm + (meta.fromTable || meta.fromHistory ? "" : (p.confidence ? " · الثقة " + Math.max(0, Math.min(100, p.confidence)) + "٪" : "")) + ". النتيجة والعناية ظاهرين تحت.";
if (!meta.fromTable && !meta.fromHistory) {
setTimeout(() => { try { $("r-name").focus({ preventScroll: true }); } catch (_) {} }, 80);
}
const unc = $("r-unc");
if (unc) unc.style.display = p.uncertain ? "inline-flex" : "none";
const alts = $("r-alts");
const altList = Array.isArray(p.alternatives) ? p.alternatives.filter(a => a && (a.sci || a.name_en)) : [];
if (p.uncertain && altList.length) {
alts.innerHTML = "";
const h = document.createElement("b");
h.textContent = "الصورة دي ممكن تكون كمان:";
const ul = document.createElement("ul");
altList.slice(0, 3).forEach(a => {
const li = document.createElement("li");
const ar = a.name_ar && a.name_ar !== a.sci ? a.name_ar + " — " : "";
li.textContent = ar + (a.sci || a.name_en);
ul.appendChild(li);
});
alts.append(h, ul);
alts.classList.add("on");
} else {
alts.classList.remove("on");
}
const sci = [p.name_en, p.scientific].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
$("r-sci").textContent = sci || "—";
const conf = Math.max(0, Math.min(100, p.confidence || 0));
$("r-ring").style.setProperty("--p", conf);
$("r-conf").textContent = meta.fromTable ? "—" : conf + "%";
$("r-life").textContent = p.lifespan || "—";
$("r-lifecap").textContent = p.life_source === "species"
? "تقدير ثابت للنوع ده في البيت"
: "تقدير الموديل للنوع ده";
$("r-health").textContent = p.health || "—";
const stEl = $("r-stage");
if (p.stage) {
stEl.innerHTML = "<b>المرحلة التقديرية:</b> " + p.stage + " · تقدير من الصورة، مش عمر بالسنين";
} else if (meta.partial) {
stEl.textContent = "المرحلة التقديرية: مش متاحة في المسار ده";
} else {
stEl.textContent = "المرحلة التقديرية: مش واضحة من الصورة";
}
$("r-water").textContent = p.water || "—";
$("r-light").textContent = p.light || "—";
$("r-soil").textContent = p.soil || "—";
$("r-temp").textContent = p.temp || "—";
$("r-tox").textContent = p.toxicity || "—";
const pw = $("r-petwrap"), pv = $("r-pet");
if (pw && pv) {
let petVal = p.pet;
if (!petVal && Array.isArray(GUIDE) && p.scientific) {
const g = GUIDE.find((x) => String(x.scientific || "").toLowerCase() === String(p.scientific).toLowerCase());
if (g) petVal = g.pet;
}
if (petVal) {
pv.textContent = petVal === "safe" ? "آمنة للقطط والكلاب (قوايم ASPCA)"
: petVal === "toxic" ? "سامة للقطط والكلاب (قوايم ASPCA)"
: "مفيش تصنيف مؤكد عندنا — مش معنى كده إنها آمنة";
pw.style.display = "";
} else {
pw.style.display = "none";
}
}
const kw = $("r-kidwrap"), kv = $("r-kid");
if (kw && kv) {
let kidVal = p.kid;
if (!kidVal && Array.isArray(GUIDE) && p.scientific) {
const g = GUIDE.find((x) => String(x.scientific || "").toLowerCase() === String(p.scientific).toLowerCase());
if (g) kidVal = g.kid;
}
if (kidVal) {
kv.textContent = kidVal === "ok" ? "آمنة مع الأطفال (غير سامة عند البلع + مفيش أشواك/حواف حادة)"
: kidVal === "watch" ? "غير سامة، بس فيها أشواك/حواف — خليها بعيد عن إيد الأطفال"
: kidVal === "toxic" ? "مش آمنة للأطفال — سامة عند البلع"
: "مش متأكد";
kw.style.display = "";
} else {
kw.style.display = "none";
}
}
$("r-diff").textContent = p.difficulty || "—";
const dis = $("r-dis");
dis.innerHTML = "";
const list = Array.isArray(p.diseases) ? p.diseases : [];
if (!list.length) {
dis.innerHTML = meta.fromTable
? '<div class="dis"><h5>الأمراض محتاجة صورة</h5><p>الجدول بيقول العناية والعمر بس. لو عايز نعرف حالة النبتة والأمراض، ارفع صورة.</p></div>'
: '<div class="dis"><h5>مفيش مشاكل واضحة</h5><p>الموديل ملقاش أمراض شائعة مسجّلة للنوع ده من الصورة.</p></div>';
} else {
list.forEach(d => {
const el = document.createElement("div");
el.className = "dis";
const h = document.createElement("h5"); h.textContent = d.name || "مشكلة";
const lab = document.createElement("span"); lab.className = "lab"; lab.textContent = "الأعراض";
const s = document.createElement("p"); s.className = "signs"; s.textContent = d.signs || "—";
const f = document.createElement("div"); f.className = "fix";
const fl = document.createElement("b"); fl.textContent = "خطوات العلاج";
f.appendChild(fl);
const steps = splitSteps(d.fix);
if (steps.length > 1) {
const ol = document.createElement("ol");
steps.forEach(st => { const li = document.createElement("li"); li.textContent = st; ol.appendChild(li); });
f.appendChild(ol);
} else {
const p2 = document.createElement("p"); p2.textContent = d.fix || "—"; f.appendChild(p2);
}
el.append(h, lab, s, f);
dis.appendChild(el);
});
}
const poss = Array.isArray(p.possibilities) ? p.possibilities : [];
const possBox = $("r-poss");
if (poss.length) {
possBox.innerHTML = "";
const b = document.createElement("b");
b.textContent = "احتمالات مش تشخيص (الثقة أقل من 60%):";
const ul = document.createElement("ul");
poss.forEach(d => {
const li = document.createElement("li");
li.textContent = (d.name || "") + (d.signs ? " — " + d.signs : "");
ul.appendChild(li);
});
possBox.append(b, ul);
possBox.classList.add("on");
} else {
possBox.classList.remove("on");
}
$("r-prev").textContent = p.prevention ? "الوقاية: " + p.prevention : "";
if (p.note) $("r-prev").textContent += ($("r-prev").textContent ? " · " : "") + "ملحوظة: " + p.note;
$("result").classList.add("on");
}
$("spgo").addEventListener("click", searchSpecies);
$("spq").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchSpecies(); } });
(function initSymChips() {
const box = $("symchips"), cntEl = $("symcount"), grid = document.querySelector("#problems .probs");
if (!box || !grid) return;
const SYMS = [
{ k: "yellow", t: "ورق أصفر", p: [1, 5] },
{ k: "brown", t: "أطراف بنّية ناشفة", p: [2] },
{ k: "wilt", t: "ورق بيدبل أو بيقع", p: [3, 5] },
{ k: "slow", t: "مش بتكبر من شهور", p: [4] },
{ k: "rot", t: "ساق طرية وريحة وحشة", p: [5] },
{ k: "mites", t: "نقط بيضاء وخيوط رفيعة", p: [6] },
{ k: "cotton", t: "كتل قطنية بيضاء", p: [7] },
{ k: "flies", t: "ذباب صغير من التربة", p: [8] },
{ k: "aphids", t: "حشرات صغيرة على الورق", p: [11] },
{ k: "mildew", t: "طبقة بيضاء زي الدقيق", p: [12] },
{ k: "sun", t: "بقع جافة في نص الورقة", p: [9] },
{ k: "buds", t: "البراعم بتقع قبل ما تفتح", p: [10] },
];
const picked = new Set();
const cards = [...grid.querySelectorAll(".prob")];
function apply() {
if (!picked.size) {
cards.forEach((c) => { c.hidden = false; });
if (cntEl) cntEl.textContent = "";
return;
}
const want = new Set();
SYMS.forEach((sy) => { if (picked.has(sy.k)) sy.p.forEach((n) => want.add(n)); });
let shown = 0;
cards.forEach((c) => {
const on = want.has(Number(c.dataset.p));
c.hidden = !on;
if (on) shown++;
});
if (cntEl) cntEl.textContent = shown
? "ظاهر " + shown + " احتمال من " + cards.length + " — ابدأ بالخطوات اللي تحت كل واحد."
: "مفيش مشكلة مطابقة للأعراض دي في القايمة.";
}
SYMS.forEach((sy) => {
const b = document.createElement("button");
b.type = "button";
b.className = "symchip";
b.textContent = sy.t;
b.setAttribute("aria-pressed", "false");
b.addEventListener("click", () => {
if (picked.has(sy.k)) { picked.delete(sy.k); b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); }
else { picked.add(sy.k); b.classList.add("on"); b.setAttribute("aria-pressed", "true"); }
apply();
});
box.appendChild(b);
});
const clear = document.createElement("button");
clear.type = "button";
clear.className = "symchip";
clear.textContent = "امسح الاختيار";
clear.style.display = "none";
clear.addEventListener("click", () => {
picked.clear();
[...box.querySelectorAll(".symchip")].forEach((b) => { if (b !== clear) { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); } });
clear.style.display = "none";
apply();
});
box.appendChild(clear);
box.addEventListener("click", () => { clear.style.display = picked.size ? "" : "none"; });
})();
(function initGuideFilters() {
const box = $("gfilters");
if (!box) return;
box.addEventListener("click", (e) => {
const b = e.target.closest(".symchip");
if (!b) return;
guideFilter = b.dataset.f || "all";
[...box.querySelectorAll(".symchip")].forEach((x) => x.classList.toggle("on", x === b));
renderGuide(($("gq") || {}).value || "");
});
})();
/* ===== ترقية 24 ديسمبر: لصق الصور، مثال فوري، حفظ النتيجة كصورة، شريط سفلي ===== */
(function(){
const $ = (id) => document.getElementById(id);
/* 1) لصق صورة من الكليبورد */
document.addEventListener("paste", (e) => {
const items = e.clipboardData && e.clipboardData.files ? Array.from(e.clipboardData.files) : [];
const imgs = items.filter(f => f.type && f.type.startsWith("image/"));
if (!imgs.length) return;
if (typeof window.addFiles === "function") window.addFiles(imgs);
else if (typeof addFiles === "function") addFiles(imgs);
e.preventDefault();
}, { passive: false });
/* 2) حالة السحب */
const drop = $("drop");
if (drop) {
["dragenter","dragover"].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave","drop"].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove("over")));
}
/* 3) زر الهيرو */
const go = $("heroGo");
if (go) go.addEventListener("click", () => {
const t = $("tool");
if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
setTimeout(() => { if (drop) { drop.classList.add("pulse"); setTimeout(() => drop.classList.remove("pulse"), 2600); } }, 500);
});
/* 4) مثال نتيجة محفوظ (من غير أي نداء موديل) */
const DEMO = {
name: "مونستيرا (قفاز الشيطان)",
sci: "Monstera deliciosa",
conf: "88",
life: "من 10 لـ 15 سنة في البيت",
water: "اسقي لما أول 3-5 سم من التربة تنشف — غالبًا كل 7-10 أيام",
light: "ضوء ساطع غير مباشر، بعيد عن الشمس المباشرة",
soil: "تربة خفيفة بتصريف كويس + أصيص فيه فتحة",
temp: "18-27°م",
tox: "سامة للقطط والكلاب لو اتاكلت — سيبها بعيدة عنهم"
};
function demoOpen(){
if ($("demoModal")) { $("demoModal").style.display = "flex"; return; }
const d = document.createElement("div");
d.id = "demoModal";
d.style.cssText = "position:fixed; inset:0; z-index:200; background:rgba(11,43,33,.55); display:flex; align-items:flex-end; justify-content:center; padding:0";
d.innerHTML = `
<div role="dialog" aria-modal="true" aria-label="مثال نتيجة" style="background:#fff; width:100%; max-width:560px; max-height:88vh; overflow:auto; border-radius:20px 20px 0 0; padding:20px 18px calc(20px + env(safe-area-inset-bottom)); text-align:start">
<div style="display:flex; justify-content:space-between; align-items:center; gap:10px">
<span style="font-size:12px; font-weight:900; color:#12634a; background:#eafaf2; padding:5px 10px; border-radius:999px">مثال محفوظ من تحليل سابق — مش تحليل جديد</span>
<button type="button" id="demoClose" aria-label="اقفل" style="border:0; background:#f2f5f4; width:34px; height:34px; border-radius:50%; font-size:18px; cursor:pointer">×</button>
</div><h3 style="margin:14px 0 2px; font-size:22px; font-weight:900">${DEMO.name}</h3><div style="color:#5b7a6e; font-size:13.5px; font-style:italic">${DEMO.sci} · ثقة الموديل ${DEMO.conf}%</div><div style="display:grid; gap:8px; margin-top:14px">
<div style="background:#f6fbf8; border:1px solid #dcefe6; border-radius:12px; padding:10px 12px"><b>⏳ العمر:</b> ${DEMO.life}</div><div style="background:#f6fbf8; border:1px solid #dcefe6; border-radius:12px; padding:10px 12px"><b>💧 الميّة:</b> ${DEMO.water}</div><div style="background:#f6fbf8; border:1px solid #dcefe6; border-radius:12px; padding:10px 12px"><b>☀️ الشمس:</b> ${DEMO.light}</div><div style="background:#f6fbf8; border:1px solid #dcefe6; border-radius:12px; padding:10px 12px"><b>🪴 التربة:</b> ${DEMO.soil}</div><div style="background:#f6fbf8; border:1px solid #dcefe6; border-radius:12px; padding:10px 12px"><b>🌡️ الحرارة:</b> ${DEMO.temp}</div><div style="background:#fff6ee; border:1px solid #f3dcc6; border-radius:12px; padding:10px 12px"><b>⚠️ للحيوانات:</b> ${DEMO.tox}</div></div>
<p style="font-size:12px; color:#5b7a6e; margin:12px 0 0">دي نتيجة محفوظة من تحليل حقيقي، بنفس شكل اللي هتشوفه لما ترفع صورتك — من غير ما تستهلك أي حصة.</p><button type="button" id="demoTry" class="btn-main" style="width:100%; justify-content:center; margin-top:14px">جرّب بصورتك دلوقتي</button>
</div>`;
document.body.appendChild(d);
const close = () => { d.style.display = "none"; };
d.addEventListener("click", (e) => { if (e.target === d) close(); });
d.querySelector("#demoClose").addEventListener("click", close);
d.querySelector("#demoTry").addEventListener("click", () => {
close();
const t = $("tool"); if (t) t.scrollIntoView({ behavior: "smooth" });
setTimeout(() => { if (drop) { drop.classList.add("pulse"); setTimeout(() => drop.classList.remove("pulse"), 2600); } }, 400);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}
const demo = $("heroDemo");
if (demo) demo.addEventListener("click", demoOpen);
/* 5) حفظ النتيجة كصورة */
function txt(id, fb){ const el = $(id); const v = el ? (el.textContent || "").trim() : ""; return v && v !== "—" ? v : (fb || "—"); }
function saveCard(){
const name = txt("r-name"), sci = txt("r-sci"), conf = txt("r-conf");
if (!name || name === "—") { if (typeof showErr === "function") showErr("مفيش نتيجة لسه — حلّل صورة الأول."); return; }
const W = 1080, H = 1350, c = document.createElement("canvas");
c.width = W; c.height = H;
const x = c.getContext("2d");
const g = x.createLinearGradient(0, 0, W, H);
g.addColorStop(0, "#0b2b21"); g.addColorStop(1, "#12634a");
x.fillStyle = g; x.fillRect(0, 0, W, H);
x.direction = "rtl"; x.textAlign = "right";
x.fillStyle = "rgba(255,255,255,.10)";
x.beginPath(); x.arc(940, 170, 300, 0, Math.PI*2); x.fill();
x.fillStyle = "#b6f09c"; x.font = "900 34px Cairo, system-ui, sans-serif";
x.fillText("Doctor AI — دكتور النباتات", W-70, 110);
x.fillStyle = "#ffffff"; x.font = "900 76px Cairo, system-ui, sans-serif";
const wrap = (text, maxW, lineH, startY) => { const words = text.split(" "); let line = "", y = startY;
for (const w of words) { const test = line ? line + " " + w : w; if (x.measureText(test).width > maxW && line) { x.fillText(line, W-70, y); y += lineH; line = w; } else line = test; }
if (line) { x.fillText(line, W-70, y); y += lineH; } return y; };
let y = wrap(name, W-140, 88, 230);
x.fillStyle = "#cfe8dc"; x.font = "600 34px Cairo, system-ui, sans-serif"; x.fillText(sci, W-70, y + 6);
y += 40;
x.fillStyle = "#34d399"; x.font = "900 44px Cairo, system-ui, sans-serif";
x.fillText("ثقة الموديل " + conf, W-70, y + 40);
y += 100;
const rows = [["⏳ العمر", txt("r-life")], ["💧 الميّة", txt("r-water")], ["☀️ الشمس", txt("r-light")],
["🪴 التربة", txt("r-soil")], ["🌡️ الحرارة", txt("r-temp")], ["⚠️ للحيوانات", txt("r-tox")]];
x.font = "700 30px Cairo, system-ui, sans-serif";
for (const [k, v] of rows) {
x.fillStyle = "rgba(255,255,255,.10)"; x.fillRect(60, y, W-120, 118);
x.fillStyle = "#b6f09c"; x.font = "900 28px Cairo, system-ui, sans-serif"; x.fillText(k, W-80, y + 40);
x.fillStyle = "#ffffff"; x.font = "600 27px Cairo, system-ui, sans-serif";
const t = v.length > 92 ? v.slice(0, 92) + "…" : v;
x.fillText(t, W-80, y + 82);
y += 130;
}
x.fillStyle = "rgba(255,255,255,.62)"; x.font = "600 24px Cairo, system-ui, sans-serif";
x.fillText("التحليل تقدير موديل ذكاء اصطناعي — مش تشخيص نهائي", W-70, H-52);
const a = document.createElement("a");
a.download = "doctor-ai-result.png";
a.href = c.toDataURL("image/png");
a.click();
}
const sbSave = $("sbSave"); if (sbSave) sbSave.addEventListener("click", saveCard);
/* 6) شريط سفلي: يظهر بعد ما النتيجة تطلع وتعدّي فوق */
const barEl = $("stickybar"), res = $("result");
function syncBar(){
if (!barEl || !res) return;
const on = res.classList.contains("on");
const passed = res.getBoundingClientRect().top < 80;
barEl.classList.toggle("show", on && passed);
}
window.addEventListener("scroll", syncBar, { passive: true });
const obs = new MutationObserver(syncBar);
if (res) obs.observe(res, { attributes: true, attributeFilter: ["class"] });
const sbShare = $("sbShare");
if (sbShare) sbShare.addEventListener("click", () => {
const b = $("sharebtn"); if (b) b.click();
});
})();