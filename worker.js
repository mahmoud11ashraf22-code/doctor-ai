// نبتة — Cloudflare Worker API (مفتوح المصدر، MIT)
// يتعرّف على النبتة من صورة + العمر الافتراضي + العناية + الأمراض والعلاج.
//
// خطوتين:
//  1) موديل رؤية يحدد النبتة ويجمع الحقائق (بالإنجليزي، أدق)، مع موديل رؤية احتياطي.
//  2) موديل نصي يحوّل النتيجة لعربي بسيط بنفس الأرقام، مع سلسلة موديلات احتياطية.
// كل حاجة على Cloudflare Workers AI (مجاني). لو الحصة خلصت بنرجّع رسالة واضحة مش خطأ اتصال.

const VISION_MODELS = [
  "@cf/meta/llama-3.2-11b-vision-instruct",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
];

const TEXT_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/ibm-granite/granite-4.0-h-micro",
];

const VISION_PROMPT = `You are a botanist and plant doctor. Identify the plant in the photo and answer about it.

Reply with ONLY one JSON object, no markdown, no text around it:
{"name_en":"","sci":"","conf":0,"life":"","light":"","water":"","soil":"","temp":"","tox":"","diff":"","health":"","d":[{"n":"","s":"","f":""},{"n":"","s":"","f":""}],"prev":"","note":""}

Rules:
- Answer in English. Max 10 words per value.
- name_en: common English name. sci: Latin (scientific) name. conf: integer 0-100, how sure you are of the species.
- life: expected lifetime of this plant in normal home conditions, always with a number or range and a unit (example: "10-15 years"). Never answer "forever" or "ongoing".
- light: light needs. water: how often to water. soil: soil type. temp: comfortable range in Celsius.
- tox: "toxic to pets and children" or "safe" or "unknown".
- diff: one word: "easy", "medium" or "hard".
- health: describe exactly what you see in THIS photo in one sentence of 8 to 14 words: leaf colour, spots, yellowing, drooping, pests, soil. Never answer with one word like "healthy".
- d: exactly 2 common problems for this species. n = problem name, s = how to recognise it, f = treatment steps.
- prev: one short sentence on prevention. note: one short sentence on a common mistake.
- If the photo is not a plant or you cannot tell: name_en="unknown", conf=0-20, d=[], and explain in note. Never invent a species you do not see.`;

const LOCALIZE_PROMPT = `You translate plant data into simple Egyptian-friendly Arabic.

You receive one JSON object with keys: name_en, sci, conf, life, light, water, soil, temp, tox, diff, health, d (array of {n,s,f}), prev, note.
Return ONLY one JSON object with exactly these keys:
{"n_ar":"","n_en":"","sci":"","conf":0,"life":"","light":"","water":"","soil":"","temp":"","tox":"","diff":"","health":"","d":[{"n":"","s":"","f":""}],"prev":"","note":""}

Rules:
- Translate every value faithfully into Arabic script only, no English words inside values. Keep numbers, ranges and the Celsius range as they are, and keep the lifespan numbers exactly.
- At most 10 words per value. Simple words a 16-year-old Egyptian understands.
- n_ar: the common Arabic name people actually use. If there is no common Arabic name, write the English name in Arabic letters (for example "مونستيرا"). Never invent a different plant.
- n_en and sci: keep exactly as received. conf: the same number.
- diff: one of "سهل", "متوسط", "صعب".
- tox: "سامة للحيوانات والأطفال" or "آمنة" or "مش متأكد".
- health: translate the description as a full Arabic sentence of 8 to 14 words, never one word.
- d: keep exactly 2 items, translate n (problem name in Arabic, e.g. "عفن الجذور", "حشرة المن"), s (how to recognise it) and f (treatment steps).
- prev and note: translate.
- Do not add information that is not in the input.`;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function extractJson(text) {
  if (!text) return null;
  if (typeof text !== "string") text = JSON.stringify(text);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  const slice = text.slice(start, end + 1);
  try {
    return JSON.parse(slice);
  } catch (_) {
    try {
      return JSON.parse(slice.replace(/,\s*([}\]])/g, "$1"));
    } catch (_) {
      return null;
    }
  }
}

const str = (v) => String(v == null ? "" : v).trim();


function arLifespan(v, fallback) {
  const s = String(v || "").trim();
  if (!s) return fallback || "";
  const years = s.match(/(\d+)\s*(?:-|–|to)\s*(\d+)\s*year/i);
  if (years) return "من " + years[1] + " لـ " + years[2] + " سنة";
  const upTo = s.match(/up\s*to\s*(\d+)\s*year/i);
  if (upTo) return "لحد " + upTo[1] + " سنة";
  const one = s.match(/(\d+)\s*year/i);
  if (one) return "حوالى " + one[1] + " سنة";
  const months = s.match(/(\d+)\s*(?:-|–|to)\s*(\d+)\s*month/i);
  if (months) return "من " + months[1] + " لـ " + months[2] + " شهر";
  const oneMonth = s.match(/(\d+)\s*month/i);
  if (oneMonth) return "حوالى " + oneMonth[1] + " شهر";
  return fallback || s;
}

function cleanDiseases(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 3)
    .map((d) => ({ name: str(d && d.n), signs: str(d && d.s), fix: str(d && d.f) }))
    .filter((d) => d.name);
}

function isQuotaError(msg) {
  const m = String(msg || "").toLowerCase();
  return (
    m.includes("capacity") ||
    m.includes("quota") ||
    m.includes("neuron") ||
    m.includes("rate limit") ||
    m.includes("429") ||
    m.includes("3036") ||
    m.includes("3040") ||
    m.includes("account limited")
  );
}

function textOf(out) {
  let raw = typeof out === "string" ? out : out?.response;
  if (!raw) raw = out?.choices?.[0]?.message?.content;
  if (raw && typeof raw !== "string") raw = JSON.stringify(raw);
  return raw || "";
}

async function visionOnce(env, model, bytes, prompt, maxTokens) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await env.AI.run(model, {
        image: Array.from(bytes),
        prompt,
        max_tokens: maxTokens,
        temperature: 0.2,
      });
      return { text: textOf(out), error: null };
    } catch (err) {
      const msg = String(err);
      if (msg.includes("5016")) {
        try {
          await env.AI.run(model, { prompt: "agree", max_tokens: 1 });
          continue;
        } catch (_) {}
      }
      return { text: "", error: msg };
    }
  }
  return { text: "", error: "vision model failed" };
}

async function textOnce(env, model, system, user, maxTokens) {
  try {
    const out = await env.AI.run(model, {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature: 0.2,
    });
    return { text: textOf(out), error: null };
  } catch (err) {
    return { text: "", error: String(err) };
  }
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      return json({ error: "حصل خطأ في السيرفر — جرّب تاني", code: "server" }, 500);
    }
  },
};

async function handle(request, env) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (url.pathname === "/health") {
    return json({ ok: true, vision: VISION_MODELS, text: TEXT_MODELS, service: "nabta" });
  }
  if (url.pathname !== "/identify") return json({ error: "الصفحة مش موجودة", code: "not_found" }, 404);
  if (request.method !== "POST") return json({ error: "لازم POST", code: "method" }, 405);

  let payload;
  try {
    payload = await request.json();
  } catch (_) {
    return json({ error: "الطلب مش سليم", code: "bad_request" }, 400);
  }

  const image = typeof payload?.image === "string" ? payload.image : "";
  if (!image) return json({ error: "مفيش صورة في الطلب", code: "no_image" }, 400);

  const comma = image.indexOf(",");
  if (comma === -1) return json({ error: "صيغة الصورة مش مفهومة", code: "bad_image" }, 400);
  if (!/^data:image\//i.test(image.slice(0, comma))) return json({ error: "الملف لازم يكون صورة", code: "bad_image" }, 400);

  let bytes;
  try {
    bytes = base64ToBytes(image.slice(comma + 1));
  } catch (_) {
    return json({ error: "مش قادر أقرا الصورة", code: "bad_image" }, 400);
  }
  if (bytes.length < 1024) return json({ error: "الصورة صغيرة أوي — جرّب صورة أوضح", code: "small_image" }, 400);
  if (bytes.length > 6 * 1024 * 1024) return json({ error: "الصورة كبيرة أوي — الحد 6 ميجا", code: "big_image" }, 413);

  // 1) الرؤية — بنجرّب موديلين ورا بعض
  let facts = null;
  let visionModel = "";
  const visionErrors = [];
  for (const model of VISION_MODELS) {
    const r = await visionOnce(env, model, bytes, VISION_PROMPT, 600);
    if (!r.text) {
      visionErrors.push(r.error || "");
      continue;
    }
    const parsed = extractJson(r.text);
    if (parsed && parsed.name_en) {
      facts = parsed;
      visionModel = model;
      break;
    }
    visionErrors.push("unparsed:" + r.text.slice(0, 80));
  }

  if (!facts) {
    if (visionErrors.some(isQuotaError)) {
      return json(
        { error: "خلصت الحصة المجانية دلوقتي — جرّب تاني بعد شوية (الحصة بترجع كل يوم)", code: "quota" },
        429
      );
    }
    return json({ error: "مش قادر أقرا الصورة دي — جرّب صورة أوضح أو أقرب للورق", code: "bad_result" }, 502);
  }

  // 2) التعريب — سلسلة موديلات
  let loc = null;
  for (const model of TEXT_MODELS) {
    const r = await textOnce(env, model, LOCALIZE_PROMPT, JSON.stringify(facts), 700);
    if (!r.text) continue;
    const parsed = extractJson(r.text);
    if (parsed && (parsed.n_ar || parsed.life)) {
      loc = parsed;
      break;
    }
  }

  const src = loc || facts;
  const plant = {
    name_ar: str(src.n_ar || facts.name_en),
    name_en: str(src.n_en || facts.name_en),
    scientific: str(src.sci || facts.sci),
    confidence: Math.max(0, Math.min(100, parseInt(src.conf, 10) || parseInt(facts.conf, 10) || 0)),
    lifespan: arLifespan(facts.life, str(src.life || facts.life)),
    light: str(src.light || facts.light),
    water: str(src.water || facts.water),
    soil: str(src.soil || facts.soil),
    temp: str(src.temp || facts.temp),
    toxicity: str(src.tox || facts.tox),
    difficulty: str(src.diff || facts.diff),
    health: str(src.health || facts.health),
    diseases: cleanDiseases(src.d || facts.d),
    prevention: str(src.prev || facts.prev),
    note: str(src.note || facts.note),
  };

  return json({ ok: true, plant, model: visionModel, lang: loc ? "ar" : "en" });
}
