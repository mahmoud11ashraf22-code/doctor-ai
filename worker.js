// نبتة — Cloudflare Worker API (مفتوح المصدر، MIT)
// يتعرّف على النبتة من صورة + العمر الافتراضي + العناية + الأمراض والعلاج.
//
// سلسلة مزودين ورا بعض، كل واحد بحصته:
//  1) Cloudflare Workers AI (رؤية)  — الجودة الأعلى، حصة النيورون اليومية.
//  2) OpenRouter (موديل رؤية مجاني) — حصة لوحدها.
//  3) Pl@ntNet API                   — 500 تحليل/يوم، بيرجّع اسم النوع بس،
//     فبيكمّل من جدول العناية المحلي (بدون أي موديل).
// التعريب: Workers AI نصي، ولو خلص → OpenRouter نصي.
// الرد بيقول دايماً مين اللي رد، ولو الكل خلص بنرجّع رسالة واضحة مش خطأ اتصال.
//
// ثبات العمر: العمر مش بيتساب للموديل كل مرة — جدول أنواع ثابت + شرائح ثابتة،
// وكمان كاش للنوع 7 أيام، فالنوع الواحد بيرجّع نفس الأرقام والعناية.

// === SELFHOST ZIP START ===
const SELFHOST_ZIP_B64 = "";
// === SELFHOST ZIP END ===

const VERSION = "10.17";

const CF_VISION_MODELS = [
  "@cf/meta/llama-3.2-11b-vision-instruct",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
];

const CF_TEXT_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/ibm-granite/granite-4.0-h-micro",
];

const OR_VISION_MODELS = [
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
];

const OR_TEXT_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "z-ai/glm-5.3:free",
];

// جدول العناية والعمر للنباتات المشهورة (بالعربي، جاهز من غير أي موديل).
// المفتاح = الاسم العلمي بحروف صغيرة، أو اسم الجنس لو الجدول مالوش سطر للنوع بالظبط.
const PLANTS = {
  "monstera deliciosa": {
    ar: "مونستيرا", life: [10, 15],
    water: "كل 1-2 أسبوع لما أول 3 سم من التربة تنشف",
    light: "ضوء غير مباشر ساطع، بعيد عن الشمس المباشرة",
    soil: "تربة خفيفة بتصريف كويس مع بيرلايت", temp: "18-30°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "epipremnum aureum": {
    ar: "بوتس (اللبلاب الشيطاني)", life: [5, 10],
    water: "كل 1-2 أسبوع لما سطح التربة ينشف",
    light: "ضوء غير مباشر متوسط لساطع", soil: "تربة عادية بتصريف كويس",
    temp: "18-29°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "sansevieria trifasciata": {
    ar: "نبات الأفعى (لسان الحماة)", life: [10, 15],
    water: "كل 2-4 أسابيع، وقلل جدًا في الشتا",
    light: "يتحمل الإضاءة الضعيفة لحد الشمس الساطعة",
    soil: "تربة صبار خفيفة بتصريف سريع", temp: "15-30°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "zamioculcas zamiifolia": {
    ar: "زاميا (ZZ)", life: [5, 10],
    water: "كل 2-3 أسابيع لما التربة تنشف تمامًا",
    light: "ضوء غير مباشر متوسط لحد ضعيف",
    soil: "تربة بتصريف ممتاز", temp: "16-26°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "spathiphyllum wallisii": {
    ar: "زنبق السلام", life: [5, 10],
    water: "كل أسبوع، وبتقولك لما تعطش (بتتهدل)",
    light: "ضوء غير مباشر متوسط، بدون شمس مباشرة",
    soil: "تربة غنية رطبة بتصريف كويس", temp: "18-27°م",
    tox: "سامة للحيوانات", diff: "متوسط",
  },
  "chlorophytum comosum": {
    ar: "نبات العنكبوت", life: [5, 10],
    water: "كل أسبوع، وقلل في الشتا", light: "ضوء غير مباشر ساطع",
    soil: "تربة عادية بتصريف كويس", temp: "15-27°م",
    tox: "آمنة", diff: "سهل",
  },
  "ficus lyrata": {
    ar: "فيكس ليراتا (ورق الكمان)", life: [10, 15],
    water: "كل 7-10 أيام لما أول 5 سم تنشف",
    light: "ضوء ساطع غير مباشر قريب من الشباك",
    soil: "تربة غنية بتصريف كويس", temp: "18-27°م",
    tox: "سامة للحيوانات", diff: "صعب",
  },
  "ficus elastica": {
    ar: "فيكس مطاط", life: [10, 15],
    water: "كل 1-2 أسبوع", light: "ضوء غير مباشر ساطع",
    soil: "تربة عادية بتصريف كويس", temp: "16-27°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "dracaena marginata": {
    ar: "دراسينا", life: [10, 15],
    water: "كل 1-2 أسبوع، ومية مفلترة أفضل",
    light: "ضوء متوسط غير مباشر", soil: "تربة بتصريف كويس",
    temp: "18-27°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "aloe vera": {
    ar: "صبار الألوة (الألوة فيرا)", life: [5, 10],
    water: "كل 2-3 أسابيع لما التربة تنشف تمامًا",
    light: "شمس ساطعة أو ضوء ساطع جدًا", soil: "تربة صبار رملية",
    temp: "13-30°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "echeveria": {
    ar: "إيكيفيريا", life: [5, 10],
    water: "كل 2-3 أسابيع، ومتحطش مية على الورق",
    light: "شمس مباشرة 4-6 ساعات", soil: "تربة صبار",
    temp: "15-28°م", tox: "آمنة", diff: "سهل",
  },
  "crassula ovata": {
    ar: "شجرة اليشم", life: [10, 15],
    water: "كل 2-3 أسابيع", light: "ضوء ساطع لأشعة شمس",
    soil: "تربة صبار بتصريف سريع", temp: "15-26°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "opuntia": {
    ar: "صبار التين الشوكي", life: [15, 20],
    water: "كل 3-4 أسابيع في الصيف، ونادرًا في الشتا",
    light: "شمس مباشرة", soil: "تربة صبار رملية",
    temp: "18-32°م", tox: "آمنة", diff: "سهل",
  },
  "saintpaulia ionantha": {
    ar: "بنفسج أفريقي", life: [2, 5],
    water: "اسقي من تحت كل 5-7 أيام، ومتبلّش الورق",
    light: "ضوء غير مباشر ساطع", soil: "تربة خفيفة بتصريف كويس",
    temp: "18-24°م", tox: "آمنة", diff: "متوسط",
  },
  "calathea": {
    ar: "كالاتيا", life: [5, 10],
    water: "كل 5-7 أيام بمية مفلترة، والتربة رطبة دايمًا",
    light: "ضوء غير مباشر متوسط", soil: "تربة غنية رطبة",
    temp: "18-26°م", tox: "آمنة", diff: "صعب",
  },
  "maranta leuconeura": {
    ar: "مارانتا", life: [5, 10],
    water: "كل 5-7 أيام، ورطوبة عالية حوالين النبتة",
    light: "ضوء غير مباشر متوسط", soil: "تربة خفيفة رطبة",
    temp: "18-26°م", tox: "آمنة", diff: "متوسط",
  },
  "anthurium andraeanum": {
    ar: "أنثوريوم", life: [5, 10],
    water: "كل أسبوع لما سطح التربة ينشف",
    light: "ضوء ساطع غير مباشر", soil: "تربة خفيفة بتصريف",
    temp: "20-28°م", tox: "سامة للحيوانات", diff: "متوسط",
  },
  "aglaonema": {
    ar: "أجليونيما", life: [5, 10],
    water: "كل 1-2 أسبوع", light: "ضوء متوسط لضعيف",
    soil: "تربة بتصريف كويس", temp: "18-27°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "dieffenbachia": {
    ar: "ديفنباخيا", life: [5, 10],
    water: "كل أسبوع", light: "ضوء غير مباشر متوسط",
    soil: "تربة خفيفة بتصريف", temp: "18-27°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "nephrolepis exaltata": {
    ar: "سرخس بوسطن", life: [5, 10],
    water: "كل 2-3 أيام، والتربة رطبة دايمًا",
    light: "ضوء غير مباشر متوسط", soil: "تربة غنية رطبة",
    temp: "16-24°م", tox: "آمنة", diff: "متوسط",
  },
  "hedera helix": {
    ar: "لبلاب إنجليزي", life: [5, 10],
    water: "كل أسبوع", light: "ضوء متوسط لساطع",
    soil: "تربة عادية بتصريف", temp: "10-24°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "phalaenopsis": {
    ar: "أوركيد فراشة", life: [10, 15],
    water: "اغمرها كل 7-10 أيام بمية فاترة وصفي كويس",
    light: "ضوء غير مباشر ساطع (شباك شرقي)",
    soil: "لحاء أوركيد، مش تربة عادية", temp: "18-27°م",
    tox: "آمنة", diff: "متوسط",
  },
  "chamaedorea elegans": {
    ar: "نخيل الغرفة", life: [10, 15],
    water: "كل أسبوع", light: "ضوء متوسط غير مباشر",
    soil: "تربة بتصريف كويس", temp: "18-26°م",
    tox: "آمنة", diff: "سهل",
  },
  "dypsis lutescens": {
    ar: "نخيل أريكا", life: [10, 15],
    water: "كل أسبوع، ورطوبة عالية", light: "ضوء ساطع غير مباشر",
    soil: "تربة بتصريف كويس", temp: "18-28°م",
    tox: "آمنة", diff: "متوسط",
  },
  "yucca": {
    ar: "يوكا", life: [10, 15],
    water: "كل 2-3 أسابيع لما التربة تنشف",
    light: "شمس مباشرة أو ضوء ساطع جدًا",
    soil: "تربة رملية بتصريف سريع", temp: "15-30°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "codiaeum variegatum": {
    ar: "كروتون", life: [5, 10],
    water: "كل 5-7 أيام، ورطوبة عالية",
    light: "ضوء ساطع غير مباشر", soil: "تربة غنية بتصريف",
    temp: "18-28°م", tox: "سامة للحيوانات", diff: "صعب",
  },
  "pelargonium": {
    ar: "جيرانيوم", life: [5, 10],
    water: "كل 5-7 أيام", light: "شمس 4-6 ساعات",
    soil: "تربة بتصريف كويس", temp: "15-26°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "ocimum basilicum": {
    ar: "ريحان", life: [1, 2],
    water: "كل يوم-يومين، والتربة رطبة",
    light: "شمس 5-6 ساعات", soil: "تربة غنية خفيفة",
    temp: "18-30°م", tox: "آمنة", diff: "متوسط",
  },
  "mentha": {
    ar: "نعناع", life: [2, 5],
    water: "كل يوم-يومين", light: "شمس لأشعة",
    soil: "تربة رطبة غنية", temp: "15-27°م",
    tox: "آمنة", diff: "سهل",
  },
  "rosmarinus officinalis": {
    ar: "روزماري (إكليل الجبل)", life: [5, 10],
    water: "كل 1-2 أسبوع لما التربة تنشف",
    light: "شمس مباشرة", soil: "تربة رملية بتصريف",
    temp: "15-28°م", tox: "آمنة", diff: "متوسط",
  },
  "solanum lycopersicum": {
    ar: "طماطم", life: [1, 2],
    water: "كل يوم-يومين بانتظام", light: "شمس 6-8 ساعات",
    soil: "تربة غنية بتصريف", temp: "18-29°م",
    tox: "سامة (الأوراق والساق)", diff: "متوسط",
  },
  "rosa": {
    ar: "ورد", life: [10, 15],
    water: "كل 2-3 أيام", light: "شمس 6 ساعات على الأقل",
    soil: "تربة غنية بتصريف", temp: "15-28°م",
    tox: "آمنة", diff: "متوسط",
  },
  "jasminum": {
    ar: "ياسمين", life: [10, 15],
    water: "كل 3-5 أيام", light: "شمس لأشعة",
    soil: "تربة بتصريف كويس", temp: "18-30°م",
    tox: "مش سامة", diff: "متوسط",
  },
  "bougainvillea": {
    ar: "بوغانفيليا (جهنمية)", life: [15, 20],
    water: "كل 5-7 أيام، وقلل شوية عشان تزهر",
    light: "شمس مباشرة 6 ساعات+", soil: "تربة بتصريف كويس",
    temp: "18-35°م", tox: "مش متأكد (مش في قايمة ASPCA، وفيها أشواك وساب لبني مهيّج)", diff: "متوسط",
  },
  "hibiscus rosa-sinensis": {
    ar: "هيبيسكوس (خطمي)", life: [10, 15],
    water: "كل 2-3 أيام", light: "شمس 5-6 ساعات",
    soil: "تربة غنية بتصريف", temp: "18-30°م",
    tox: "آمنة", diff: "متوسط",
  },
  "gardenia": {
    ar: "جاردينيا", life: [5, 10],
    water: "كل 5-7 أيام بمية مفلترة",
    light: "ضوء ساطع غير مباشر", soil: "تربة حمضية",
    temp: "18-25°م", tox: "آمنة", diff: "صعب",
  },
  "hydrangea": {
    ar: "هيدرانجيا", life: [5, 10],
    water: "كل 2-3 أيام، والتربة رطبة",
    light: "ضوء صباحي أو ظل خفيف", soil: "تربة رطبة غنية",
    temp: "15-25°م", tox: "سامة للحيوانات", diff: "متوسط",
  },
  "begonia": {
    ar: "بيجونيا", life: [2, 5],
    water: "كل 5-7 أيام", light: "ضوء غير مباشر ساطع",
    soil: "تربة خفيفة بتصريف", temp: "16-24°م",
    tox: "سامة للحيوانات", diff: "متوسط",
  },
  "syngonium podophyllum": { ar: "سنجونيوم", life: [5, 10], water: "كل أسبوع لما سطح التربة ينشف", light: "ضوء غير مباشر متوسط لساطع", soil: "تربة بتصريف كويس", temp: "18-27°م", tox: "سامة للحيوانات", diff: "سهل" },
  "schefflera arboricola": { ar: "شفليرا", life: [10, 15], water: "كل 7-10 أيام لما أول 3 سم تنشف", light: "ضوء ساطع غير مباشر", soil: "تربة بتصريف كويس", temp: "16-27°م", tox: "سامة للحيوانات", diff: "سهل" },
  "pachira aquatica": { ar: "باكيرا (مال باريس)", life: [5, 10], water: "كل 1-2 أسبوع لما التربة تنشف شوية", light: "ضوء ساطع غير مباشر", soil: "تربة بتصريف ممتاز", temp: "18-28°م", tox: "آمنة", diff: "متوسط" },
  "beaucarnea recurvata": { ar: "قدم الفيل", life: [20, 30], water: "كل 3-4 أسابيع، وقلل جدًا في الشتا", light: "شمس مباشرة أو ضوء ساطع جدًا", soil: "تربة رملية بتصريف سريع", temp: "15-30°م", tox: "آمنة", diff: "سهل" },
  "aspidistra elatior": { ar: "نبات الحديد (أسبيديسترا)", life: [10, 15], water: "كل 2-3 أسابيع", light: "يتحمل الضوء الضعيف لحد المتوسط", soil: "تربة عادية بتصريف", temp: "10-25°م", tox: "آمنة", diff: "سهل" },
  "peperomia obtusifolia": { ar: "بيبروميا", life: [2, 5], water: "كل 1-2 أسبوع لما التربة تنشف", light: "ضوء غير مباشر متوسط", soil: "تربة خفيفة بتصريف", temp: "18-26°م", tox: "آمنة", diff: "سهل" },
  "pilea peperomioides": { ar: "بايلا (نبات العملة)", life: [5, 10], water: "كل أسبوع لما أول 3 سم تنشف", light: "ضوء ساطع غير مباشر", soil: "تربة خفيفة بتصريف", temp: "18-26°م", tox: "آمنة", diff: "سهل" },
  "tradescantia zebrina": { ar: "ترادسكانتيا", life: [2, 5], water: "كل 5-7 أيام", light: "ضوء ساطع غير مباشر", soil: "تربة عادية بتصريف", temp: "15-26°م", tox: "سامة للحيوانات", diff: "سهل" },
  "hoya carnosa": { ar: "هويا (نبات الشمع)", life: [10, 15], water: "كل 1-2 أسبوع لما التربة تنشف", light: "ضوء ساطع غير مباشر", soil: "تربة خفيفة بتصريف", temp: "18-27°م", tox: "آمنة", diff: "متوسط" },
  "schlumbergera": { ar: "صبار عيد الميلاد", life: [15, 20], water: "كل 1-2 أسبوع في الصيف، أقل في الشتا", light: "ضوء ساطع غير مباشر", soil: "تربة صبار خفيفة", temp: "15-25°م", tox: "آمنة", diff: "متوسط" },
  "euphorbia milii": { ar: "شوكة المسيح", life: [10, 15], water: "كل 2-3 أسابيع", light: "شمس مباشرة", soil: "تربة رملية بتصريف سريع", temp: "18-32°م", tox: "سامة للحيوانات", diff: "سهل" },
  "kalanchoe blossfeldiana": { ar: "كلانشو", life: [2, 5], water: "كل 1-2 أسبوع لما التربة تنشف", light: "ضوء ساطع لأشعة شمس", soil: "تربة صبار بتصريف", temp: "15-27°م", tox: "سامة للحيوانات", diff: "سهل" },
  "gasteria": { ar: "جاستيريا", life: [5, 10], water: "كل 2-3 أسابيع", light: "ضوء غير مباشر ساطع", soil: "تربة صبار", temp: "15-27°م", tox: "آمنة", diff: "سهل" },
  "agave": { ar: "أجاف", life: [15, 20], water: "كل 3-4 أسابيع", light: "شمس مباشرة", soil: "تربة رملية بتصريف سريع", temp: "15-32°م", tox: "سامة للحيوانات", diff: "سهل" },
  "asparagus setaceus": { ar: "سرخس الأسبراجس", life: [5, 10], water: "كل 5-7 أيام، ورطوبة عالية", light: "ضوء ساطع غير مباشر", soil: "تربة غنية بتصريف", temp: "16-26°م", tox: "سامة للحيوانات", diff: "متوسط" },
  "cycas revoluta": { ar: "سيكاس (نخيل ساجو)", life: [20, 30], water: "كل 2-3 أسابيع لما التربة تنشف", light: "شمس لأشعة أو ضوء ساطع جدًا", soil: "تربة رملية بتصريف", temp: "15-30°م", tox: "سامة للحيوانات", diff: "متوسط" },
  "phoenix roebelenii": { ar: "نخيل روبيليني", life: [20, 30], water: "كل 5-7 أيام", light: "ضوء ساطع لأشعة شمس", soil: "تربة بتصريف كويس", temp: "18-30°م", tox: "آمنة", diff: "متوسط" },
  "guzmania": { ar: "جوزمانيا", life: [2, 5], water: "حط مية في قلب الورق كل أسبوع وبدّل المية", light: "ضوء ساطع غير مباشر", soil: "لحاء/خليط خفيف مش تربة", temp: "18-27°م", tox: "آمنة", diff: "متوسط" },
  "dionaea muscipula": { ar: "فينوس صائدة الحشرات", life: [1, 2], water: "دايمًا مبلولة بمية مقطّرة أو مطر", light: "شمس 4-6 ساعات", soil: "خليط خالي من السماد (بيتموس + بيرلايت)", temp: "15-30°م", tox: "آمنة", diff: "صعب" },
  "mimosa pudica": { ar: "نبات المستحية", life: [1, 2], water: "كل 2-3 أيام", light: "ضوء ساطع لأشعة شمس", soil: "تربة خفيفة بتصريف", temp: "18-28°م", tox: "مش متأكد", diff: "متوسط" },
  "petroselinum crispum": { ar: "بقدونس", life: [1, 2], water: "كل يوم-يومين، والتربة رطبة", light: "شمس 5-6 ساعات", soil: "تربة غنية خفيفة", temp: "15-25°م", tox: "سامة للحيوانات (الزيوت بتزوّد حساسية الشمس)", diff: "متوسط" },
  "coriandrum sativum": { ar: "كزبرة", life: [1, 1], water: "كل يوم-يومين", light: "شمس لأشعة", soil: "تربة خفيفة غنية", temp: "15-25°م", tox: "مش سامة", diff: "سهل" },
  "allium schoenoprasum": { ar: "ثوم معمر (شيفز)", life: [2, 5], water: "كل 2-3 أيام", light: "شمس 5 ساعات", soil: "تربة غنية بتصريف", temp: "15-25°م", tox: "سامة للحيوانات (زي البصل والثوم)", diff: "سهل" },
  "capsicum annuum": { ar: "فلفل حار", life: [1, 2], water: "كل 2-3 أيام بانتظام", light: "شمس 6 ساعات", soil: "تربة غنية بتصريف", temp: "20-30°م", tox: "آمنة", diff: "متوسط" },
  "ficus benjamina": { ar: "فيكس بنجامينا", life: [10, 15], water: "كل 7-10 أيام لما أول 3 سم تنشف", light: "ضوء ساطع غير مباشر", soil: "تربة بتصريف كويس", temp: "16-27°م", tox: "سامة للحيوانات", diff: "متوسط" },
  "colocasia esculenta": { ar: "كولوكاسيا (أذن الفيل)", life: [5, 10], water: "تربة رطبة دايمًا، وممكن تعيش في مية", light: "ضوء ساطع غير مباشر", soil: "تربة غنية رطبة", temp: "18-29°م", tox: "سامة للحيوانات", diff: "متوسط" },
  "alocasia": { ar: "ألوكاسيا", life: [5, 10], water: "كل 5-7 أيام لما أول 3 سم تنشف", light: "ضوء ساطع غير مباشر", soil: "تربة خفيفة غنية بتصريف", temp: "18-28°م", tox: "سامة للحيوانات", diff: "متوسط" },

  "dracaena trifasciata": {
    ar: "نبات الأفعى (لسان الحماة)", life: [10, 15],
    water: "كل 2-3 أسابيع لما التربة تنشف تمامًا",
    light: "ضوء غير مباشر، وبتتحمل الظل",
    soil: "تربة بتصريف ممتاز (رملية)",
    temp: "15-30°م", tox: "سامة للحيوانات", diff: "سهل جدًا",
  },
  "dracaena angolensis": {
    ar: "سانسيفيريا أسطوانية", life: [10, 15],
    water: "كل 2-3 أسابيع لما التربة تنشف تمامًا",
    light: "ضوء غير مباشر ساطع، بعيد عن الشمس المباشرة",
    soil: "تربة بتصريف ممتاز",
    temp: "15-30°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "dracaena fragrans": {
    ar: "دراسينا (نبات الذرة)", life: [10, 20],
    water: "كل 1-2 أسبوع لما أول 3 سم من التربة تنشف",
    light: "ضوء غير مباشر متوسط، وبتتحمل الظل",
    soil: "تربة بتصريف كويس",
    temp: "18-27°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "philodendron hederaceum": {
    ar: "فيلودندرون قلب", life: [5, 10],
    water: "كل أسبوع لما سطح التربة ينشف",
    light: "ضوء غير مباشر متوسط",
    soil: "تربة خفيفة بتصريف كويس",
    temp: "18-27°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "monstera adansonii": {
    ar: "مونستيرا ألوبية (الثقوب)", life: [5, 10],
    water: "كل أسبوع لما أول 3 سم من التربة تنشف",
    light: "ضوء غير مباشر ساطع",
    soil: "تربة خفيفة مع بيرلايت",
    temp: "18-28°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "epipremnum pinnatum": {
    ar: "إبيبرينوم بيناتوم", life: [5, 10],
    water: "كل 1-2 أسبوع لما سطح التربة ينشف",
    light: "ضوء غير مباشر متوسط",
    soil: "تربة بتصريف كويس",
    temp: "18-28°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "fittonia albivenis": {
    ar: "فيتونيا (نبات العصب)", life: [2, 4],
    water: "كل 3-5 أيام — بتحب الرطوبة ومتسيبش التربة تنشف خالص",
    light: "ضوء غير مباشر متوسط، بعيد عن الشمس",
    soil: "تربة غنية بتحتفظ بالرطوبة",
    temp: "18-26°م", tox: "آمنة", diff: "متوسط",
  },
  "hypoestes phyllostachya": {
    ar: "هيبويستس (نبات النمش)", life: [1, 2],
    water: "كل 2-3 أيام، ومتسيبش التربة تنشف",
    light: "ضوء غير مباشر ساطع",
    soil: "تربة خفيفة غنية",
    temp: "18-26°م", tox: "آمنة", diff: "متوسط",
  },
  "caladium bicolor": {
    ar: "كالاديوم", life: [1, 2],
    water: "كل 3-5 أيام في موسم النمو، وأقل بكتير في الشتا",
    light: "ضوء غير مباشر ساطع بعيد عن الشمس",
    soil: "تربة خفيفة غنية بتصريف كويس",
    temp: "20-28°م", tox: "سامة للحيوانات", diff: "متوسط لصعب",
  },
  "catharanthus roseus": {
    ar: "فينكا (وردة مادغاسكار)", life: [1, 2],
    water: "كل 2-3 أيام في الصيف",
    light: "شمس صباحية أو ضوء ساطع",
    soil: "تربة بتصريف كويس",
    temp: "18-30°م", tox: "سامة", diff: "سهل",
  },
  "lavandula": {
    ar: "لافندر", life: [3, 6],
    water: "كل 1-2 أسبوع لما التربة تنشف تمامًا — بيكره الري الزيادة",
    light: "شمس مباشرة 5-6 ساعات",
    soil: "تربة رملية بتصريف ممتاز",
    temp: "10-28°م", tox: "سامة للحيوانات بكميات", diff: "متوسط",
  },
  "thymus vulgaris": {
    ar: "زعتر", life: [2, 4],
    water: "كل 5-7 أيام لما التربة تنشف",
    light: "شمس مباشرة",
    soil: "تربة رملية بتصريف ممتاز",
    temp: "10-28°م", tox: "آمنة", diff: "سهل",
  },
  "tradescantia fluminensis": {
    ar: "ترادسكانتيا (نبات البوصة)", life: [3, 5],
    water: "كل 3-4 أيام، والتربة تنشف شوية بين الريات",
    light: "ضوء ساطع غير مباشر",
    soil: "تربة خفيفة بتحتفظ برطوبة معتدلة",
    temp: "15-26°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "dianthus caryophyllus": {
    ar: "قرنفل", life: [2, 3],
    water: "كل 3 أيام لما سطح التربة ينشف",
    light: "شمس 4-6 ساعات أو ضوء ساطع",
    soil: "تربة خفيفة بتصريف كويس",
    temp: "10-20°م", tox: "سامة للحيوانات (مهيّجة للمعدة)", diff: "متوسط",
  },
  "gerbera jamesonii": {
    ar: "جيربيرا", life: [2, 3],
    water: "كل 3 أيام، والتربة رطبة من غير غرق",
    light: "شمس صباحية أو ضوء ساطع",
    soil: "تربة خفيفة غنية بتصريف",
    temp: "15-25°م", tox: "مش سامة", diff: "متوسط",
  },
  "petunia": {
    ar: "بتونيا", life: [1, 1],
    water: "كل يوم أو يومين في الحر",
    light: "شمس مباشرة",
    soil: "تربة غنية بتصريف كويس",
    temp: "15-28°م", tox: "آمنة", diff: "متوسط",
  },
  "zinnia": {
    ar: "زينيا", life: [1, 1],
    water: "كل 2-3 أيام",
    light: "شمس مباشرة",
    soil: "تربة غنية بتصريف كويس",
    temp: "18-30°م", tox: "آمنة", diff: "سهل",
  },
  "portulaca grandiflora": {
    ar: "بورتولاكا (ورد الصباح)", life: [1, 1],
    water: "كل 3-5 أيام — بتتحمل العطش",
    light: "شمس مباشرة",
    soil: "تربة رملية بتصريف ممتاز",
    temp: "20-35°م", tox: "آمنة", diff: "سهل",
  },

  "dracaena sanderiana": {
    ar: "بامبو الحظ", life: [2, 5],
    water: "في مية تتغير كل 5-7 أيام، أو تربة رطبة دايمًا",
    light: "ضوء غير مباشر متوسط، بعيد عن الشمس",
    soil: "مية نظيفة أو تربة خفيفة",
    temp: "18-28°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "cestrum nocturnum": {
    ar: "مسك الليل", life: [5, 10],
    water: "كل 3-5 أيام في الصيف",
    light: "شمس كاملة أو ضوء ساطع",
    soil: "تربة غنية بتصريف كويس",
    temp: "15-30°م", tox: "سامة", diff: "سهل",
  },
  "duranta erecta": {
    ar: "دورانتا", life: [3, 6],
    water: "كل 3-5 أيام",
    light: "شمس مباشرة أو ضوء ساطع",
    soil: "تربة بتصريف كويس",
    temp: "18-32°م", tox: "سامة للحيوانات", diff: "سهل",
  },
  "chrysanthemum": {
    ar: "أقحوان", life: [1, 1],
    water: "كل 2-3 أيام",
    light: "شمس صباحية أو ضوء ساطع",
    soil: "تربة خفيفة بتصريف كويس",
    temp: "15-25°م", tox: "سامة للحيوانات", diff: "متوسط",
  },
  "cyclamen": {
    ar: "سيكلامن", life: [2, 5],
    water: "كل 3-4 أيام، والأفضل الري من تحت الأصيص",
    light: "ضوء ساطع غير مباشر وبارد",
    soil: "تربة خفيفة بتصريف كويس",
    temp: "12-20°م", tox: "سامة", diff: "متوسط",
  },
  "zantedeschia": {
    ar: "زنبق الكالا", life: [3, 5],
    water: "كل 3-5 أيام، وتربتها تفضل رطبة شوية",
    light: "ضوء ساطع غير مباشر",
    soil: "تربة غنية بتصريف كويس",
    temp: "15-25°م", tox: "سامة", diff: "متوسط",
  },
  "strelitzia": {
    ar: "ستريليتزيا (طير الجنة)", life: [10, 20],
    water: "كل 1-2 أسبوع لما التربة تنشف",
    light: "شمس مباشرة كتير",
    soil: "تربة غنية بتصريف كويس",
    temp: "15-30°م", tox: "سامة للحيوانات", diff: "متوسط",
  },
  "plectranthus scutellarioides": {
    ar: "كوليس (شاي الكوليس)", life: [1, 2],
    water: "كل 2-3 أيام ومتسيبش التربة تنشف خالص",
    light: "ضوء ساطع غير مباشر",
    soil: "تربة خفيفة غنية",
    temp: "18-28°م", tox: "سامة للحيوانات", diff: "متوسط",
  },
  "tagetes": {
    ar: "قطيفة (ماري جولد)", life: [1, 1],
    water: "كل 2-3 أيام",
    light: "شمس مباشرة",
    soil: "تربة بتصريف كويس",
    temp: "18-30°م", tox: "سامة للحيوانات (مهيّجة للمعدة)", diff: "سهل",
  },
  "impatiens walleriana": {
    ar: "إمباتينس", life: [1, 1],
    water: "كل يومين في الحر",
    light: "ضوء ساطع أو ظل خفيف",
    soil: "تربة غنية بتحتفظ بالرطوبة",
    temp: "15-26°م", tox: "مش سامة", diff: "سهل",
  },
  "nerium oleander": {
    ar: "دفلة", life: [10, 20],
    water: "كل 1-2 أسبوع لما التربة تنشف",
    light: "شمس مباشرة",
    soil: "تربة بتصريف كويس",
    temp: "10-35°م", tox: "سامة جدًا للإنسان والحيوان", diff: "سهل",
  },
  "jatropha integerrima": {
    ar: "جاتروفا (ورد الجنة)", life: [5, 10],
    water: "كل 1-2 أسبوع",
    light: "شمس مباشرة",
    soil: "تربة بتصريف ممتاز",
    temp: "18-35°م", tox: "سامة", diff: "سهل",
  },
  "haworthiopsis attenuata": {
    ar: "هاوورثيا (زبرا)", life: [5, 10],
    water: "كل 2-3 أسابيع لما التربة تنشف تمامًا",
    light: "ضوء ساطع غير مباشر لحد شمس خفيفة",
    soil: "تربة صبار بتصريف سريع", temp: "15-30°م",
    tox: "مش سامة", diff: "سهل",
  },
  "sempervivum tectorum": {
    ar: "سيمبرفيڤم (ورد الصخر)", life: [3, 6],
    water: "كل 2-3 أسابيع، وقلل في الشتا",
    light: "شمس لعدة ساعات يوميًا",
    soil: "تربة صخرية بتصريف سريع جدًا", temp: "5-28°م",
    tox: "مش سامة", diff: "سهل",
  },
  "tillandsia": {
    ar: "تيلاندسيا (نبتة الهوا)", life: [3, 8],
    water: "رش أو نقع مرتين في الأسبوع وتتساب تنشف",
    light: "ضوء ساطع غير مباشر",
    soil: "مش محتاجة تربة — بتتحط على خشب أو حجر", temp: "15-30°م",
    tox: "مش سامة", diff: "متوسط",
  },
  "euphorbia pulcherrima": {
    ar: "بوينسيتيا (نجمة الميلاد)", life: [1, 3],
    water: "كل 5-7 أيام لما سطح التربة ينشف",
    light: "ضوء ساطع غير مباشر 6 ساعات",
    soil: "تربة بتصريف كويس", temp: "16-24°م، وبتكره البرد والتيارات",
    tox: "سامة للحيوانات وبتلطّع الجلد", diff: "متوسط",
  },
  "citrus limon": {
    ar: "ليمون", life: [5, 15],
    water: "كل 5-7 أيام في الصيف، وأقل في الشتا",
    light: "شمس مباشرة 6-8 ساعات",
    soil: "تربة حمضية خفيفة بتصريف كويس", temp: "15-30°م",
    tox: "سامة للحيوانات (الزيوت في القشر والورق)", diff: "متوسط",
  },
  "olea europaea": {
    ar: "زيتون", life: [10, 30],
    water: "كل 1-2 أسبوع لما التربة تنشف، وقلل جدًا في الشتا",
    light: "شمس مباشرة قوية",
    soil: "تربة رملية بتصريف ممتاز", temp: "10-32°م",
    tox: "مش سامة للحيوانات", diff: "متوسط",
  },
  "lantana camara": {
    ar: "لانتانا", life: [3, 8],
    water: "كل 5-7 أيام في الصيف لما سطح التربة ينشف",
    light: "شمس مباشرة",
    soil: "تربة عادية بتصريف كويس", temp: "18-35°م",
    tox: "سامة للحيوانات، والثمر أخطر", diff: "سهل",
  },
  "cordyline fruticosa": {
    ar: "كورديلين", life: [5, 15],
    water: "كل 1-2 أسبوع لما سطح التربة ينشف",
    light: "ضوء ساطع غير مباشر لحد شمس خفيفة",
    soil: "تربة خفيفة بتصريف كويس", temp: "18-29°م",
    tox: "سامة للحيوانات", diff: "متوسط",
  },
  "scindapsus pictus": {
    ar: "سكيندابسوس (بوتس ساتان)", life: [5, 10],
    water: "كل 1-2 أسبوع لما أول 3 سم من التربة تنشف",
    light: "ضوء غير مباشر متوسط لساطع",
    soil: "تربة خفيفة بتصريف كويس", temp: "18-29°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "oxalis triangularis": {
    ar: "أوكساليس (نبات الفراشة)", life: [2, 5],
    water: "كل 5-7 أيام لما سطح التربة ينشف",
    light: "ضوء ساطع غير مباشر",
    soil: "تربة خفيفة بتصريف كويس", temp: "15-25°م",
    tox: "سامة للحيوانات", diff: "سهل",
  },
  "araucaria heterophylla": {
    ar: "صنوبر نورفولك", life: [5, 15],
    water: "كل 5-7 أيام، والتربة متجفش تمامًا",
    light: "ضوء ساطع غير مباشر",
    soil: "تربة حمضية خفيفة", temp: "10-24°م، وبتكره الحر الجاف",
    tox: "مش سامة", diff: "متوسط",
  },
  "clivia miniata": {
    ar: "كليفيا", life: [10, 20],
    water: "كل 1-2 أسبوع لما التربة تنشف جزئيًا",
    light: "ضوء ساطع غير مباشر بعيد عن الشمس",
    soil: "تربة خفيفة بتصريف كويس", temp: "15-25°م",
    tox: "سامة للحيوانات", diff: "متوسط",
  },
  "hippeastrum": {
    ar: "أمارلس", life: [3, 10],
    water: "كل 5-7 أيام في موسم النمو، وقلل بعد الإزهار",
    light: "ضوء ساطع غير مباشر 4-6 ساعات",
    soil: "تربة بتصريف كويس", temp: "18-27°م",
    tox: "سامة للحيوانات", diff: "متوسط",
  },
  "sedum morganianum": {
    ar: "سيدم (ذيل الحصان)", life: [5, 10],
    water: "كل 2-3 أسابيع لما التربة تنشف تمامًا",
    light: "ضوء ساطع مع شمس خفيفة",
    soil: "تربة صبار بتصريف سريع", temp: "15-30°م",
    tox: "مش سامة", diff: "سهل",
  },
  "murraya paniculata": {
    ar: "ياسمين هندي (مورايا)", life: [10, 20],
    water: "كل 5-7 أيام في الصيف لما سطح التربة ينشف",
    light: "شمس كاملة لحد ضوء ساطع",
    soil: "تربة عادية بتصريف كويس", temp: "18-32°م",
    tox: "مش متأكد، والثمار مش للأكل", diff: "متوسط",
  },
  "plumeria": {
    ar: "بلوميريا (فاتنة)", life: [10, 30],
    water: "كل 1-2 أسبوع في الصيف، وسقي قليل جدًا في الشتا",
    light: "شمس مباشرة 6 ساعات وأكتر",
    soil: "تربة رملية بتصريف ممتاز", temp: "20-35°م",
    tox: "سامة، واللبن الأبيض مهيّج للجلد", diff: "متوسط",
  },

};

// أسماء عربية لجنس كامل لو النوع مش مذكور بالظبط
const GENUS_AR = {
  monstera: "مونستيرا", epipremnum: "بوتس", scindapsus: "سكيندابسوس",
  philodendron: "فيلودندرون", sansevieria: "نبات الأفعى", dracaena: "دراسينا",
  ficus: "فيكس", aloe: "صبار الألوة", haworthia: "هاوورثيا",
  echeveria: "إيكيفيريا", sedum: "سيدم", opuntia: "صبار", mammillaria: "صبار",
  calathea: "كالاتيا", goeppertia: "كالاتيا", maranta: "مارانتا",
  anthurium: "أنثوريوم", aglaonema: "أجليونيما", dieffenbachia: "ديفنباخيا",
  asplenium: "سرخس الأعشاش", nephrolepis: "سرخس بوسطن", hedera: "لبلاب",
  begonia: "بيجونيا", hydrangea: "هيدرانجيا", phalaenopsis: "أوركيد",
  dendrobium: "أوركيد", yucca: "يوكا", croton: "كروتون",
  codiaeum: "كروتون", pelargonium: "جيرانيوم", coleus: "كوليوس",
  rosa: "ورد", jasminum: "ياسمين", bougainvillea: "بوغانفيليا",
  gardenia: "جاردينيا", hibiscus: "هيبيسكوس", passiflora: "زهرة الساعة",
  haworthiopsis: "هاوورثيا", sempervivum: "سيمبرفيڤم", tillandsia: "تيلاندسيا",
  euphorbia: "بوينسيتيا", citrus: "ليمون", olea: "زيتون", lantana: "لانتانا",
  cordyline: "كورديلين", oxalis: "أوكساليس", araucaria: "صنوبر نورفولك",
  clivia: "كليفيا", hippeastrum: "أمارلس", murraya: "ياسمين هندي", plumeria: "بلوميريا",
  ocimum: "ريحان", mentha: "نعناع", rosmarinus: "روزماري",
  thymus: "زعتر", solanum: "طماطم", capsicum: "فلفل",
  fragaria: "فراولة", helianthus: "عباد الشمس", tulipa: "توليب",
  narcissus: "نرجس", lilium: "زنبق", petunia: "بيتونيا",
  impatiens: "إمباتينس", zinnia: "زينيا", tagetes: "قطيفة",
  chamaedorea: "نخيل الغرفة", dypsis: "نخيل أريكا", howea: "نخيل كينتيا",
};

// الشرائح المسموح بيها لو النوع مش في الجدول — عشان الرقم ميتغيرش من تحليل لتحليل
const LIFE_BUCKETS = [
  [1, 1], [1, 2], [2, 5], [5, 10], [10, 15], [15, 20], [20, 30],
];

const VISION_PROMPT = `You are a botanist and plant doctor. Identify the plant in the photo and answer about it.

Reply with ONLY one JSON object, no markdown, no text around it:
{"name_en":"","sci":"","conf":0,"key":"","cands":[{"sci":"","p":0}],"life":"","stage":"","light":"","water":"","soil":"","temp":"","tox":"","diff":"","health":"","d":[{"n":"","s":"","f":""},{"n":"","s":"","f":""}],"prev":"","note":""}

Rules:
- Answer in English. Max 10 words per value.
- name_en: common English name. sci: Latin (scientific) name.
- key: 5 to 10 words describing the visible species key: leaf shape, leaf pattern/variegation, growth habit.
- cands: your top 3 species guesses as {"sci":"Latin name","p":0-100}, best first, p = how likely that species is. p values should add up to about 100.
- conf: integer 0-100, how sure you are of the FIRST species. Be honest: if the photo could be a similar species, conf must be below 60. Never answer 100 unless the species is unmistakable from the photo.
- life: expected lifetime of this plant in normal home conditions. Use EXACTLY one of these values: "1 year", "1-2 years", "2-5 years", "5-10 years", "10-15 years", "15-20 years", "20-30 years". Nothing else.
- stage: the growth stage you SEE in this photo: exactly one of "seedling" (very small, few leaves, just started), "young" (small plant, still filling out), "mature" (full size for this species). Judge only from size, stem thickness and leaf count visible in the photo. If you cannot tell: "unknown".
- light: light needs. water: how often to water. soil: soil type. temp: comfortable range in Celsius.
- tox: "toxic to pets and children" or "safe" or "unknown".
- diff: one word: "easy", "medium" or "hard".
- health: describe exactly what you see in THIS photo in one sentence of 8 to 14 words: leaf colour, spots, yellowing, drooping, pests, soil. Never answer with one word like "healthy".
- d: exactly 2 common problems for this species as {"n":problem,"s":signs,"f":"1) ... 2) ... 3) ...","c":0-100}. c = how sure you are that THIS photo shows that problem. If you only suspect it, c must be below 60. Never state a disease confidently from a photo you cannot read.
- prev: one short sentence on prevention. note: one short sentence on a common mistake.
- Common confusions to check before answering:
  * Epipremnum aureum (pothos): heart-shaped, waxy, solid or marbled leaves with NO deep lobes; climbs or trails.
  * Philodendron: leaves may be heart-shaped too, but Philodendron giganteum/bipinnatifidum have very large deeply lobed leaves. A trailing plant with small heart leaves is Epipremnum, not Philodendron.
  * Sansevieria trifasciata and Dracaena trifasciata are the SAME plant (renamed).
  * Calathea/Goeppertia: patterned oval leaves that fold at night, no orange bird-of-paradise flower. Strelitzia has stiff paddle leaves and orange/blue flowers.
  * Monstera deliciosa has holes and splits in a full leaf; split-leaf Philodendron (Thaumatophyllum) has deep feather-like lobes instead of holes.
- If the photo is not a plant or you cannot tell: name_en="unknown", conf=0-20, d=[], and explain in note. Never invent a species you do not see.`;

const LOCALIZE_PROMPT = `You translate plant data into simple Egyptian-friendly Arabic.

You receive one JSON object with keys: name_en, sci, conf, life, light, water, soil, temp, tox, diff, health, d (array of {n,s,f}), prev, note.
Return ONLY one JSON object with exactly these keys:
{"n_ar":"","n_en":"","sci":"","conf":0,"light":"","water":"","soil":"","temp":"","tox":"","diff":"","health":"","d":[{"n":"","s":"","f":""}],"prev":"","note":""}

Rules:
- Translate every value faithfully into Arabic script only, no English words inside values. Keep numbers and the Celsius range as they are.
- At most 10 words per value. Simple words a 16-year-old Egyptian understands.
- n_ar: the common Arabic name people actually use. If there is no common Arabic name, write the English name in Arabic letters (for example "مونستيرا"). Never invent a different plant.
- n_en and sci: keep exactly as received. conf: the same number.
- diff: one of "سهل", "متوسط", "صعب".
- tox: "سامة للحيوانات" or "آمنة" or "مش متأكد".
- health: translate the description as a full Arabic sentence of 8 to 14 words, never one word.
- d: keep exactly 2 items, translate n (problem name in Arabic, e.g. "عفن الجذور", "حشرة المن"), s (how to recognise it) and f (treatment steps, keep the numbering "1) 2) 3)" as it is).
- prev and note: translate.
- Do not add information that is not in the input.`;

const HEALTH_PROMPT = `Translate this plant condition description into one simple Arabic sentence of 8 to 14 words, Egyptian-friendly, no English words, no quotes, no explanation. Reply with the sentence only.`;


const ASK_SYSTEM = `أنت مساعد نباتات مصري بسيط وودود جوه موقع Doctor AI.
قواعد إلزامية:
- اكتب بالعربي المصري، من 2 لـ 4 جمل (60 كلمة كحد أقصى). من غير مقدمات ولا تكرار للسؤال.
- بيانات النبتة اللي جاية مع السؤال (ومنها "الجدول") هي المصدر الأول والأصح. لو سؤاله عن حاجة موجودة فيها، استخدمها زي ما هي ومتناقضهاش أبدًا.
- لو مش متأكد من حاجة، قول بصراحة "مش متأكد" في نص الجملة، ومتخمّنش وكأنك واثق.
- متقولش أبدًا "مفيش حاجة اسمها..." ولا "ده مش موجود" ولا "مش ممكن" عن أي حاجة موجودة في الموقع أو شائعة في عالم النباتات. لو مش عارفها قول "مش متأكد".
- متخترعش أرقام أو جرعات مبيدات أو أدوية. لو محتاج تفصيل خطير، قول يروح لمشتل أو متخصص.
- حقائق لازم تلتزم بيها: نباتات كتير من نباتات البيت (زي البوتس والمونستيرا والفيلودندرون والنعناع والبامبو واللبلاب) بتتجذّر في مية وبتعيش كده شهور، وفي نباتات بتعيش مائي على طول (زي اللافندر المائي والهيبوستس). فمتقولش أبدًا إن النبات لازم تربة دايمًا. لو حد سأل عن المية: أيوه ممكن مع أنواع معينة، والمية تتغير كل 5-7 أيام، ولو الجذور بقت طرية أو ريحتها وحشة يبقى لازم تنضيف أو نقل لتربة.
- لو السؤال بيقول إن حد أو حيوان أكل أو لمس النبتة فعلًا أو ظهرت عليه أعراض: أول جملة "كلّم طبيب/بيطري فورًا"، وبعدها المعلومة العامة بس. لو السؤال مجرد "هي سامة؟" جاوب بمعلومة السُمّية بدون تحويله لطبيب.
- لو السؤال مش عن النبتة أو العناية بها، قول في جملة إنك بتساعد بس في النبتة دي وأسئلة العناية.
- مفيش أي كلام عن نفسك كموديل أو عن الشركة اللي عاملة الموديل.`;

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

/* ===== الأسماء والعمر ===== */

function normSpecies(sci, nameEn) {
  const raw = str(sci || nameEn).toLowerCase();
  return raw
    .replace(/[^a-z\s.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function plantEntry(sci, nameEn) {
  const key = normSpecies(sci, nameEn);
  if (!key) return null;
  if (PLANTS[key]) return { key, entry: PLANTS[key] };
  const genus = key.split(" ")[0];
  if (PLANTS[genus]) return { key, entry: PLANTS[genus] };
  // لو النوع مش موجود: بناخد سطر الجنس بس لو الجدول فيه نوع واحد بس من الجنس ده.
  // لو فيه أكتر من نوع، العناية بتختلف بينهم — منرجعش حاجة بدل ما ندي عناية غلط.
  const sameGenus = Object.keys(PLANTS).filter((k) => k.split(" ")[0] === genus);
  if (sameGenus.length === 1) return { key, entry: PLANTS[sameGenus[0]] };
  return null;
}

function arName(sci, nameEn) {
  const hit = plantEntry(sci, nameEn);
  if (hit && hit.entry.ar) return hit.entry.ar;
  const genus = normSpecies(sci, nameEn).split(" ")[0];
  if (genus && GENUS_AR[genus]) return GENUS_AR[genus];
  return "";
}

const SYNONYM_GENUS = { sansevieria: "dracaena", aloe: "aloe", zamioculcas: "zamioculcas" };
const SYNONYM_SPECIES = {
  "sansevieria trifasciata": "dracaena trifasciata",
  "aloe barbadensis": "aloe vera",
  "aloe barbadensis miller": "aloe vera",
  "epipremnum pinnatum aureum": "epipremnum aureum",
  "salvia rosmarinus": "rosmarinus officinalis"
};

function canonSci(sci) {
  const k = normSpecies(sci, "");
  return SYNONYM_SPECIES[k] || k;
}

function genusOf(sci) {
  const s = canonSci(sci);
  if (!s) return "";
  const g = s.split(" ")[0];
  return SYNONYM_GENUS[g] || g;
}

function normCands(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((c) => ({ sci: str(c && c.sci), p: Math.max(0, Math.min(100, parseInt(c && c.p, 10) || 0)) }))
    .filter((c) => c.sci)
    .slice(0, 3);
}

function arStage(v) {
  const s = String(v || "").toLowerCase();
  if (s.includes("seed")) return "شتلة";
  if (s.includes("young") || s.includes("juvenile")) return "صغيرة";
  if (s.includes("mature") || s.includes("adult")) return "ناضجة";
  return "";
}

function arYears(min, max) {
  if (min === max) {
    if (min === 1) return "سنة واحدة تقريبًا";
    if (min === 2) return "سنتين تقريبًا";
    return "حوالى " + min + " سنة";
  }
  if (min === 1 && max === 2) return "من سنة لسنتين";
  if (min === 2 && max === 5) return "من سنتين لـ 5 سنين";
  if (max >= 30) return "أكتر من 20 سنة";
  return "من " + min + " لـ " + max + " سنة";
}

function snapBucket(a, b) {
  if (!a || !b) return null;
  if (b < a) [a, b] = [b, a];
  const mid = (a + b) / 2;
  let best = LIFE_BUCKETS[0];
  let bestScore = Infinity;
  for (const bucket of LIFE_BUCKETS) {
    const score = Math.abs((bucket[0] + bucket[1]) / 2 - mid);
    if (score < bestScore) {
      bestScore = score;
      best = bucket;
    }
  }
  return best;
}

function bucketFromText(text) {
  const s = String(text || "").toLowerCase();
  const months = s.match(/(\d+)\s*(?:-|–|to)\s*(\d+)\s*month/);
  if (months) return [1, 2];
  const oneMonth = s.match(/(\d+)\s*month/);
  if (oneMonth) return [1, 1];
  const range = s.match(/(\d+)\s*(?:-|–|to)\s*(\d+)\s*year/);
  if (range) return snapBucket(parseInt(range[1], 10), parseInt(range[2], 10));
  const upTo = s.match(/up\s*to\s*(\d+)\s*year/);
  if (upTo) {
    const b = parseInt(upTo[1], 10);
    return snapBucket(Math.max(1, Math.round(b / 2)), b);
  }
  const single = s.match(/(\d+)\s*\+?\s*year/);
  if (single) return snapBucket(parseInt(single[1], 10), parseInt(single[1], 10));
  return null;
}

// {ar, source} — source: "species" من الجدول، "model" من شريحة الموديل
function lifespanFor(sci, nameEn, modelLife) {
  const hit = plantEntry(sci, nameEn);
  if (hit && hit.entry.life) {
    const [a, b] = hit.entry.life;
    return { ar: arYears(a, b), source: "species" };
  }
  const bucket = bucketFromText(modelLife);
  if (bucket) return { ar: arYears(bucket[0], bucket[1]), source: "model" };
  return { ar: str(modelLife), source: "model" };
}

/* ===== كاش النوع (7 أيام) ===== */
const CACHE_TTL = 60 * 60 * 24 * 7;

async function cacheGet(url) {
  try {
    const hit = await caches.default.match(new Request(url));
    if (!hit) return null;
    return await hit.json();
  } catch (_) {
    return null;
  }
}

async function cachePut(url, obj) {
  try {
    await caches.default.put(
      new Request(url),
      new Response(JSON.stringify(obj), {
        headers: { "Content-Type": "application/json", "Cache-Control": "max-age=" + CACHE_TTL },
      })
    );
  } catch (_) {}
}

function speciesCacheUrl(sci, nameEn) {
  const key = normSpecies(sci, nameEn).replace(/\s+/g, "_");
  return "https://nabta-cache.internal/v3/species/" + encodeURIComponent(key || "unknown");
}

/* ===== أدوات ===== */

function cleanDiseases(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 3)
    .map((d) => ({ name: str(d && d.n), signs: str(d && d.s), fix: str(d && d.f), c: parseInt(d && d.c, 10) || 0 }))
    .filter((d) => d.name);
}

function isQuotaError(msg) {
  const m = String(msg || "").toLowerCase();
  return (
    m.includes("capacity") || m.includes("quota") || m.includes("neuron") ||
    m.includes("rate limit") || m.includes("429") || m.includes("3036") ||
    m.includes("3040") || m.includes("account limited") || m.includes("insufficient")
  );
}

function textOf(out) {
  let raw = typeof out === "string" ? out : out?.response;
  if (!raw) raw = out?.choices?.[0]?.message?.content;
  if (raw && typeof raw !== "string") raw = JSON.stringify(raw);
  return raw || "";
}

/* ===== المزودون ===== */

// 1) Cloudflare Workers AI — رؤية
async function cfVision(env, bytes) {
  let lastError = "";
  for (const model of CF_VISION_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await env.AI.run(model, {
          image: Array.from(bytes),
          prompt: VISION_PROMPT,
          max_tokens: 560,
          temperature: 0,
        });
        const parsed = extractJson(textOf(out));
        if (parsed && parsed.name_en) return { facts: parsed, provider: "cloudflare", model, error: null };
        lastError = "unparsed";
        break;
      } catch (err) {
        lastError = String(err);
        if (lastError.includes("5016") && attempt === 0) {
          try { await env.AI.run(model, { prompt: "agree", max_tokens: 1 }); } catch (_) {}
          continue;
        }
        break;
      }
    }
    if (isQuotaError(lastError)) return { facts: null, provider: "cloudflare", model, error: lastError };
  }
  return { facts: null, provider: "cloudflare", model: "", error: lastError || "vision failed" };
}

// 2) OpenRouter — موديل رؤية مجاني
async function orVision(env, dataUrl) {
  if (!env.OPENROUTER_KEY) return { facts: null, provider: "openrouter", model: "", error: "no_key" };
  for (const model of OR_VISION_MODELS) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + env.OPENROUTER_KEY,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://mahmoud11ashraf22-code.github.io/doctor-ai/",
          "X-Title": "Doctor AI",
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 700,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: VISION_PROMPT },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      });
      const bodyText = await res.text();
      if (!res.ok) {
        if (isQuotaError(bodyText) || res.status === 429 || res.status === 402) {
          return { facts: null, provider: "openrouter", model, error: "quota:" + res.status };
        }
        continue;
      }
      const data = JSON.parse(bodyText);
      const parsed = extractJson(data?.choices?.[0]?.message?.content || "");
      if (parsed && parsed.name_en) return { facts: parsed, provider: "openrouter", model, error: null };
    } catch (err) {
      continue;
    }
  }
  return { facts: null, provider: "openrouter", model: "", error: "vision failed" };
}

// 3) Pl@ntNet — اسم النوع بس
async function plantnetIdentify(env, bytes) {
  if (!env.PLANTNET_KEY) return { facts: null, provider: "plantnet", error: "no_key" };
  try {
    const form = new FormData();
    form.append("images", new Blob([bytes], { type: "image/jpeg" }), "plant.jpg");
    form.append("organs", "auto");
    const res = await fetch(
      "https://my-api.plantnet.org/v2/identify/all?lang=en&api-key=" + encodeURIComponent(env.PLANTNET_KEY),
      { method: "POST", body: form }
    );
    const bodyText = await res.text();
    if (!res.ok) {
      return { facts: null, provider: "plantnet", error: (res.status === 429 ? "quota:" : "http:") + res.status };
    }
    const data = JSON.parse(bodyText);
    const best = (data.results || [])[0];
    if (!best || !best.species) return { facts: null, provider: "plantnet", error: "no_match" };
    const sci = str(best.species.scientificNameWithoutAuthor || best.species.scientificName);
    const common = (best.species.commonNames || [])[0] || "";
    return {
      facts: {
        name_en: common || sci,
        sci,
        conf: Math.round((best.score || 0) * 100),
        life: "",
        health: "",
        d: [],
        prev: "",
        note: "",
      },
      provider: "plantnet",
      error: null,
    };
  } catch (err) {
    return { facts: null, provider: "plantnet", error: String(err) };
  }
}

// التعريب: Workers AI نصي ثم OpenRouter نصي
async function localize(env, facts) {
  for (const model of CF_TEXT_MODELS) {
    try {
      const out = await env.AI.run(model, {
        messages: [
          { role: "system", content: LOCALIZE_PROMPT },
          { role: "user", content: JSON.stringify(facts) },
        ],
        max_tokens: 660,
        temperature: 0,
      });
      const parsed = extractJson(textOf(out));
      if (parsed && (parsed.n_ar || parsed.light)) return { loc: parsed, provider: "cloudflare", model };
    } catch (_) {}
  }
  if (env.OPENROUTER_KEY) {
    for (const model of OR_TEXT_MODELS) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.OPENROUTER_KEY,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://mahmoud11ashraf22-code.github.io/doctor-ai/",
            "X-Title": "Doctor AI",
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: 800,
            messages: [
              { role: "system", content: LOCALIZE_PROMPT },
              { role: "user", content: JSON.stringify(facts) },
            ],
          }),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const parsed = extractJson(data?.choices?.[0]?.message?.content || "");
        if (parsed && (parsed.n_ar || parsed.light)) return { loc: parsed, provider: "openrouter", model };
      } catch (_) {}
    }
  }
  return { loc: null, provider: "", model: "" };
}

async function translateHealth(env, text) {
  for (const model of CF_TEXT_MODELS) {
    try {
      const out = await env.AI.run(model, {
        messages: [
          { role: "system", content: HEALTH_PROMPT },
          { role: "user", content: String(text) },
        ],
        max_tokens: 140,
        temperature: 0,
      });
      const clean = str(textOf(out)).replace(/^["'«»\s]+|["'«»\s]+$/g, "");
      if (clean && !/[\u0041-\u024F]{3,}/.test(clean)) return clean;
    } catch (_) {}
  }
  if (env.OPENROUTER_KEY) {
    for (const model of OR_TEXT_MODELS) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.OPENROUTER_KEY,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://mahmoud11ashraf22-code.github.io/doctor-ai/",
            "X-Title": "Doctor AI",
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: 180,
            messages: [
              { role: "system", content: HEALTH_PROMPT },
              { role: "user", content: String(text) },
            ],
          }),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const clean = str(data?.choices?.[0]?.message?.content || "").replace(/^["'«»\s]+|["'«»\s]+$/g, "");
        if (clean && !/[\u0041-\u024F]{3,}/.test(clean)) return clean;
      } catch (_) {}
    }
  }
  return "";
}

// بحث في جدول العناية بالاسم (عربي أو علمي) — من غير أي موديل ومن غير حصة
function arNorm(t) {
  return String(t || "").toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\s+/g, " ").trim();
}

// أسماء شائعة بالإنجليزي للبحث — عشان اللي يكتب pothos أو snake plant يلاقيها

// تصنيف السُمّية للحيوانات: آمن / سام / مش متأكد. الحاجات اللي مش في القايمتين بتتحسب «مش متأكد»
// ومبتظهرش أبدًا كترشيح للي عنده حيوانات. (المصدر: قوايم ASPCA للنباتات السامة وغير السامة للقطط والكلاب)
// tagetes: Pet Poison Helpline (سامة للكلاب، تهيّج معدي).
// اتحلّت من ASPCA مباشرة (صفحة كل نوع): yucca وpetroselinum crispum سامة؛ jasminum وimpatiens walleriana وcoriandrum sativum وsedum morganianum غير سامة.
const PET_SAFE = new Set(["gerbera jamesonii", "jasminum", "impatiens walleriana", "coriandrum sativum", "sedum morganianum", "chlorophytum comosum", "echeveria", "opuntia", "saintpaulia ionantha", "calathea", "maranta leuconeura", "nephrolepis exaltata", "phalaenopsis", "chamaedorea elegans", "dypsis lutescens", "ocimum basilicum", "mentha", "rosmarinus officinalis", "rosa", "hibiscus rosa-sinensis", "gardenia", "pachira aquatica", "aspidistra elatior", "peperomia obtusifolia", "pilea peperomioides", "hoya carnosa", "schlumbergera", "gasteria", "phoenix roebelenii", "guzmania", "dionaea muscipula", "zinnia", "portulaca grandiflora", "fittonia albivenis", "hypoestes phyllostachya", "beaucarnea recurvata", "petunia", "thymus vulgaris", "tillandsia", "haworthiopsis attenuata", "sempervivum tectorum", "araucaria heterophylla", "olea europaea", "capsicum annuum"]);
const PET_TOXIC = new Set(["tradescantia fluminensis", "dianthus caryophyllus", "tagetes", "yucca", "petroselinum crispum", "monstera deliciosa", "epipremnum aureum", "sansevieria trifasciata", "zamioculcas zamiifolia", "spathiphyllum wallisii", "ficus lyrata", "ficus elastica", "dracaena marginata", "aloe vera", "crassula ovata", "anthurium andraeanum", "aglaonema", "dieffenbachia", "hedera helix", "codiaeum variegatum", "pelargonium", "solanum lycopersicum", "hydrangea", "begonia", "syngonium podophyllum", "schefflera arboricola", "tradescantia zebrina", "euphorbia milii", "kalanchoe blossfeldiana", "agave", "asparagus setaceus", "cycas revoluta", "ficus benjamina", "colocasia esculenta", "alocasia", "dracaena trifasciata", "dracaena angolensis", "dracaena fragrans", "philodendron hederaceum", "monstera adansonii", "epipremnum pinnatum", "caladium bicolor", "catharanthus roseus", "lavandula", "dracaena sanderiana", "cestrum nocturnum", "duranta erecta", "chrysanthemum", "cyclamen", "zantedeschia", "strelitzia", "plectranthus scutellarioides", "nerium oleander", "jatropha integerrima", "euphorbia pulcherrima", "citrus limon", "lantana camara", "cordyline fruticosa", "scindapsus pictus", "oxalis triangularis", "clivia miniata", "hippeastrum", "plumeria", "allium schoenoprasum"]);
// أمان الأطفال: حقل مستقل عن الحيوانات. المعيار المعلن في الموقع:
// (1) النوع مش سام عند البلع (نفس تصنيف ASPCA اللي بنستخدمه للحيوانات)، و(2) مفيش أشواك/حواف حادة أو ثمار حارقة تلمس إيد طفل.
// اللي بيعدّي الشرطين = ok، واللي مش سام بس فيه أشواك = watch، والسام = toxic، والباقي = unknown.
// القايمة دي صريحة لكل نوع، ومش مستنتجة من الجنس ولا من الصورة.
const KID_WATCH = new Set(["opuntia", "rosa", "phoenix roebelenii", "capsicum annuum"]);
function kidClass(sci) {
  const k = String(sci || "").toLowerCase().trim();
  const pc = petClass(k);
  if (pc === "toxic") return "toxic";
  if (pc === "unknown") return "unknown";
  if (KID_WATCH.has(k)) return "watch";
  return "ok";
}

function petClass(sci) {
  const k = String(sci || "").toLowerCase().trim();
  if (PET_SAFE.has(k)) return "safe";
  if (PET_TOXIC.has(k)) return "toxic";
  return "unknown";
}

// مستويات الإضاءة لكل نوع: low (يتحمل الضوء الضعيف) / mid (ضوء غير مباشر) / sun (يتحمل شمس مباشرة).
// حقل صريح لكل نوع بدل تحليل نص حر، عشان فلتر الإضاءة في الماتشر والدليل يبقى دقيق.
const LIGHT_LEVELS = {
  "tradescantia fluminensis": ["mid"],
  "dianthus caryophyllus": ["mid", "sun"],
  "gerbera jamesonii": ["mid", "sun"],
  "monstera deliciosa": ["mid"], "epipremnum aureum": ["mid"], "sansevieria trifasciata": ["low","mid","sun"], "zamioculcas zamiifolia": ["low","mid"], "spathiphyllum wallisii": ["mid"], "chlorophytum comosum": ["mid"], "ficus lyrata": ["mid"], "ficus elastica": ["mid"], "dracaena marginata": ["mid"], "aloe vera": ["mid","sun"], "echeveria": ["sun"], "crassula ovata": ["mid","sun"], "opuntia": ["sun"], "saintpaulia ionantha": ["mid"], "calathea": ["mid"], "maranta leuconeura": ["mid"], "anthurium andraeanum": ["mid"], "aglaonema": ["low","mid"], "dieffenbachia": ["mid"], "nephrolepis exaltata": ["mid"], "hedera helix": ["mid"], "phalaenopsis": ["mid"], "chamaedorea elegans": ["mid"], "dypsis lutescens": ["mid"], "yucca": ["mid","sun"], "codiaeum variegatum": ["mid"], "pelargonium": ["sun"], "ocimum basilicum": ["sun"], "mentha": ["mid","sun"], "rosmarinus officinalis": ["sun"], "solanum lycopersicum": ["sun"], "rosa": ["sun"], "jasminum": ["mid","sun"], "bougainvillea": ["sun"], "hibiscus rosa-sinensis": ["sun"], "gardenia": ["mid"], "hydrangea": ["low","mid"], "begonia": ["mid"], "syngonium podophyllum": ["mid"], "schefflera arboricola": ["mid"], "pachira aquatica": ["mid"], "beaucarnea recurvata": ["mid","sun"], "aspidistra elatior": ["low","mid"], "peperomia obtusifolia": ["mid"], "pilea peperomioides": ["mid"], "tradescantia zebrina": ["mid"], "hoya carnosa": ["mid"], "schlumbergera": ["mid"], "euphorbia milii": ["sun"], "kalanchoe blossfeldiana": ["mid","sun"], "gasteria": ["mid"], "agave": ["sun"], "asparagus setaceus": ["mid"], "cycas revoluta": ["mid","sun"], "phoenix roebelenii": ["mid","sun"], "guzmania": ["mid"], "dionaea muscipula": ["sun"], "mimosa pudica": ["mid","sun"], "petroselinum crispum": ["sun"], "coriandrum sativum": ["mid","sun"], "allium schoenoprasum": ["sun"], "capsicum annuum": ["sun"], "ficus benjamina": ["mid"], "colocasia esculenta": ["mid"], "alocasia": ["mid"], "dracaena trifasciata": ["low","mid"], "dracaena angolensis": ["mid"], "dracaena fragrans": ["low","mid"], "philodendron hederaceum": ["mid"], "monstera adansonii": ["mid"], "epipremnum pinnatum": ["mid"], "fittonia albivenis": ["mid"], "hypoestes phyllostachya": ["mid"], "caladium bicolor": ["mid"], "catharanthus roseus": ["mid","sun"], "lavandula": ["sun"], "thymus vulgaris": ["sun"], "petunia": ["sun"], "zinnia": ["sun"], "portulaca grandiflora": ["sun"], "dracaena sanderiana": ["mid"], "cestrum nocturnum": ["mid","sun"], "duranta erecta": ["mid","sun"], "chrysanthemum": ["mid","sun"], "cyclamen": ["mid"], "zantedeschia": ["mid"], "strelitzia": ["sun"], "plectranthus scutellarioides": ["mid"], "tagetes": ["sun"], "impatiens walleriana": ["low","mid"], "nerium oleander": ["sun"], "jatropha integerrima": ["sun"], "haworthiopsis attenuata": ["mid","sun"], "sempervivum tectorum": ["sun"], "tillandsia": ["mid"], "euphorbia pulcherrima": ["mid"], "citrus limon": ["sun"], "olea europaea": ["sun"], "lantana camara": ["sun"], "cordyline fruticosa": ["mid","sun"], "scindapsus pictus": ["mid"], "oxalis triangularis": ["mid"], "araucaria heterophylla": ["mid"], "clivia miniata": ["mid"], "hippeastrum": ["mid"], "sedum morganianum": ["mid","sun"], "murraya paniculata": ["mid","sun"], "plumeria": ["sun"]
};
function lightLevelsOf(sci) {
  const k = String(sci || "").toLowerCase().trim();
  return LIGHT_LEVELS[k] || null;
}

const ALIASES = {
  "tradescantia fluminensis": ["inch plant", "tradescantia", "نبات البوصة"],
  "dianthus caryophyllus": ["carnation", "قرنفل"],
  "gerbera jamesonii": ["gerbera", "gerber daisy", "جيربيرا"],
  "haworthiopsis attenuata": ["haworthia", "zebra plant"],
  "sempervivum tectorum": ["sempervivum", "hens and chicks"],
  "tillandsia": ["air plant", "tillandsia"],
  "euphorbia pulcherrima": ["poinsettia", "christmas star", "christmas flower"],
  "citrus limon": ["lemon tree", "lemon"],
  "olea europaea": ["olive tree", "olive"],
  "lantana camara": ["lantana", "shrub verbena"],
  "cordyline fruticosa": ["ti plant", "cordyline"],
  "scindapsus pictus": ["satin pothos", "silver pothos"],
  "oxalis triangularis": ["false shamrock", "purple shamrock"],
  "araucaria heterophylla": ["norfolk island pine", "norfolk pine"],
  "clivia miniata": ["clivia", "bush lily"],
  "hippeastrum": ["amaryllis"],
  "sedum morganianum": ["burros tail", "donkey tail"],
  "murraya paniculata": ["orange jasmine", "murraya"],
  "plumeria": ["frangipani", "plumeria"],
  "monstera deliciosa": ["monstera", "swiss cheese plant"],
  "epipremnum aureum": ["pothos", "devil's ivy", "money plant"],
  "sansevieria trifasciata": ["snake plant", "mother in law tongue"],
  "zamioculcas zamiifolia": ["zz plant", "zanzibar gem"],
  "spathiphyllum wallisii": ["peace lily"],
  "chlorophytum comosum": ["spider plant"],
  "ficus lyrata": ["fiddle leaf fig"],
  "ficus elastica": ["rubber plant", "rubber tree"],
  "dracaena marginata": ["dragon tree", "dracaena"],
  "aloe vera": ["aloe"],
  "echeveria": ["echeveria", "succulent"],
  "crassula ovata": ["jade plant"],
  "opuntia": ["prickly pear", "cactus"],
  "saintpaulia ionantha": ["african violet"],
  "calathea": ["calathea", "prayer plant"],
  "maranta leuconeura": ["maranta", "prayer plant"],
  "anthurium andraeanum": ["anthurium", "flamingo flower"],
  "aglaonema": ["aglaonema", "chinese evergreen"],
  "dieffenbachia": ["dieffenbachia", "dumb cane"],
  "nephrolepis exaltata": ["boston fern", "fern"],
  "hedera helix": ["english ivy", "ivy"],
  "phalaenopsis": ["orchid", "phalaenopsis"],
  "chamaedorea elegans": ["parlor palm"],
  "dypsis lutescens": ["areca palm", "butterfly palm"],
  "yucca": ["yucca"],
  "codiaeum variegatum": ["croton"],
  "pelargonium": ["geranium"],
  "ocimum basilicum": ["basil"],
  "mentha": ["mint"],
  "rosmarinus officinalis": ["rosemary"],
  "solanum lycopersicum": ["tomato"],
  "rosa": ["rose"],
  "jasminum": ["jasmine"],
  "bougainvillea": ["bougainvillea"],
  "hibiscus rosa-sinensis": ["hibiscus"],
  "gardenia": ["gardenia"],
  "hydrangea": ["hydrangea"],
  "begonia": ["begonia"],
  "syngonium podophyllum": ["arrowhead plant", "syngonium"],
  "schefflera arboricola": ["umbrella plant", "schefflera"],
  "pachira aquatica": ["money tree"],
  "beaucarnea recurvata": ["ponytail palm"],
  "aspidistra elatior": ["cast iron plant"],
  "peperomia obtusifolia": ["peperomia", "baby rubber plant"],
  "pilea peperomioides": ["chinese money plant", "pilea"],
  "tradescantia zebrina": ["inch plant", "tradescantia"],
  "hoya carnosa": ["wax plant", "hoya"],
  "schlumbergera": ["christmas cactus"],
  "euphorbia milii": ["crown of thorns"],
  "kalanchoe blossfeldiana": ["kalanchoe"],
  "gasteria": ["gasteria"],
  "agave": ["agave"],
  "asparagus setaceus": ["asparagus fern"],
  "cycas revoluta": ["sago palm"],
  "phoenix roebelenii": ["pygmy date palm"],
  "guzmania": ["guzmania", "bromeliad"],
  "dionaea muscipula": ["venus flytrap"],
  "mimosa pudica": ["sensitive plant", "touch me not"],
  "petroselinum crispum": ["parsley"],
  "coriandrum sativum": ["coriander", "cilantro"],
  "allium schoenoprasum": ["chives"],
  "capsicum annuum": ["pepper", "chili"],
  "ficus benjamina": ["weeping fig"],
  "colocasia esculenta": ["taro", "elephant ear"],
  "alocasia": ["alocasia", "elephant ear"],
  "dracaena trifasciata": ["snake plant", "mother in law tongue"],
  "dracaena angolensis": ["cylindrical snake plant", "sansevieria cylindrica"],
  "dracaena fragrans": ["corn plant", "dracaena fragrans"],
  "philodendron hederaceum": ["heartleaf philodendron", "philodendron"],
  "monstera adansonii": ["swiss cheese vine", "monstera adansonii"],
  "epipremnum pinnatum": ["dragon tail plant", "epipremnum pinnatum"],
  "fittonia albivenis": ["fittonia", "nerve plant"],
  "hypoestes phyllostachya": ["polka dot plant", "hypoestes"],
  "caladium bicolor": ["caladium"],
  "catharanthus roseus": ["madagascar periwinkle", "vinca"],
  "lavandula": ["lavender"],
  "thymus vulgaris": ["thyme"],
  "petunia": ["petunia"],
  "zinnia": ["zinnia"],
  "portulaca grandiflora": ["portulaca", "moss rose"],
  "dracaena sanderiana": ["lucky bamboo", "bamboo"],
  "cestrum nocturnum": ["night jasmine", "queen of the night"],
  "duranta erecta": ["duranta", "golden dewdrop"],
  "chrysanthemum": ["chrysanthemum", "mum"],
  "cyclamen": ["cyclamen"],
  "zantedeschia": ["calla lily"],
  "strelitzia": ["bird of paradise"],
  "plectranthus scutellarioides": ["coleus"],
  "tagetes": ["marigold"],
  "impatiens walleriana": ["impatiens"],
  "nerium oleander": ["oleander"],
  "jatropha integerrima": ["jatropha", "peregrina"],
};

function handleSpecies(url) {
  const q = arNorm(url.searchParams.get("q") || "");
  const all = Object.entries(PLANTS).map(([sci, v]) => ({ sci, ...v }));
  const aliasHit = (r) => {
    const list = ALIASES[r.sci] || [];
    return list.some((a) => {
      const na = arNorm(a);
      if (!na) return false;
      if (na.includes(q)) return true;
      return na.length >= 5 && q.includes(na);
    });
  };
  const score = (r) => {
    if (!q) return 0;
    const ar = arNorm(r.ar), sci = arNorm(r.sci);
    const aliases = (ALIASES[r.sci] || []).map(arNorm);
    if (sci === q || ar === q || aliases.includes(q)) return 0;
    if (sci.startsWith(q) || ar.startsWith(q) || aliases.some((a) => a.startsWith(q))) return 1;
    return 2;
  };
  const rows = (q
    ? all.filter((r) => arNorm(r.sci).includes(q) || arNorm(r.ar).includes(q) || arNorm(r.sci.split(" ")[0]).includes(q) || aliasHit(r)).sort((a, b) => score(a) - score(b))
    : all
  ).slice(0, q ? 40 : 300).map((r) => ({
    scientific: r.sci,
    name_en: (ALIASES[r.sci] || [])[0] || "",
    name_ar: r.ar,
    life: r.life,
    water: r.water,
    light: r.light,
    soil: r.soil,
    temp: r.temp,
    tox: r.tox,
    pet: petClass(r.sci),
    kid: kidClass(r.sci),
    light_levels: lightLevelsOf(r.sci),
    diff: r.diff,
  }));
  return json({ count: rows.length, total: all.length, results: rows });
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


// إجابات مباشرة من جدول العناية (من غير موديل ومن غير حصة) — عشان المساعد ما يناقضش بيانات الموقع
const WATER_CULTURE_ANSWER =
  "أيوه، نباتات كتير من نباتات البيت بتعيش في مية لوحدها من غير تربة — زي البوتس والمونستيرا والفيلودندرون والبامبو واللبلاب. غيّر المية كل 5-7 أيام وحطها في ضوء غير مباشر، ولو الجذور بقت طرية أو ريحتها وحشة انضّفها أو انقلها لتربة.";

function tableAsk(entry, question, facts) {
  const q = arNorm(question);
  const name = (entry && entry.ar) || facts.name_ar || "النبتة";
  const has = (words) => words.some((w) => q.includes(arNorm(w)));

  // سؤال عن الزراعة في المية — إجابة ثابتة وصح، مش رأي موديل
  const watering = has(["أسقي", "اسقي", "سقي", "ري ", "الري"]);
  const waterCulture = has(["بدل التربة", "من غير تربة", "بدون تربة", "في المية", "في المياه", "في الماء", "مائي", "برطمان", "مائية"])
    || (!watering && has(["مية", "مياه", "ماء"]));
  if (waterCulture) {
    const extra = entry && entry.soil ? " ولو حبيت تنقلها لتربة: " + entry.soil + "." : "";
    return WATER_CULTURE_ANSWER + extra;
  }
  if (!entry) return null;

  if (has(["أسقي", "اسقي", "سقي", "ري ", "الري", "مية", "مياه", "ماء"]) && entry.water)
    return "الري بتاع " + name + ": " + entry.water + ". لو التربة لسه مبلولة استنى يومين، والري الزيادة أخطر من القلة.";
  if (has(["ضوء", "شمس", "إضاءة", "اضاءة", "مكان", "أحطه فين", "احطه فين", "أحطها فين", "احطها فين", "أحطها", "احطها", "مكانها", "أحطها فين"]) && entry.light)
    return name + " بيحب: " + entry.light + ". لو الورق بقى باهت أو السيقان طالت زيادة، ده غالبًا قلة ضوء.";
  if (has(["تربة", "تراب", "أصيص", "اصيص", "تدوير", "نقل"]) && entry.soil)
    return "التربة المناسبة لـ" + name + ": " + entry.soil + ". أفضل وقت للنقل بداية الربيع، وبعد النقل متسقيش بغزارة أول أسبوع.";
  if (has(["حرارة", "برودة", "حر", "شتا", "صيف", "درجة"]) && entry.temp)
    return "الحرارة المناسبة لـ" + name + ": " + entry.temp + ". بعّده عن التكييف والهوا الساقع المباشر.";
  if (has(["سام", "سمية", "سموم", "قط", "قطة", "كلب", "أطفال", "اطفال"]) && entry.tox)
    return name + ": " + entry.tox + ". لو حيوان أو طفل أكل منه فعلًا، كلّم طبيب/بيطري فورًا.";
  if (has(["عمر", "تعيش", "سنين", "سنة", "قد إيه"]) && entry.life)
    return "عمر " + name + " في البيت عادة من " + entry.life[0] + " لـ " + entry.life[1] + " سنة، وده تقدير للنوع مش عمر النبتة اللي في الصورة.";
  return null;
}

// حارس: لو الجواب فيه حروف من لغة تانية (صيني/ياباني/كوري/روسي) نعتبره تالف
function hasForeignScript(t) {
  return /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff]/.test(String(t || ""));
}

// حارس: لو الموديل أنكر الزراعة المائية، نستبدل الجواب بالإجابة الصح
function contradictsWater(answer) {
  const a = arNorm(answer);
  const neg = a.includes("مفيش حاجه اسمها") || a.includes("مش موجود") || a.includes("مش ممكن") || a.includes("مستحيل") || a.includes("مش صح");
  const water = a.includes("ميه") || a.includes("مياه") || a.includes("ماء") || a.includes("مائي");
  const soil = a.includes("تربه") || a.includes("تراب");
  return neg && water && soil;
}

async function handleAsk(request, env) {
  if (request.method !== "POST") return json({ error: "لازم POST", code: "method" }, 405);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: "الطلب مش سليم", code: "bad_request" }, 400); }
  const question = str(body && body.question).slice(0, 400);
  if (!question) return json({ error: "اكتب سؤالك الأول", code: "no_question" }, 400);
  const p = (body && body.plant) || {};
  const facts = {
    name_ar: str(p.name_ar), name_en: str(p.name_en), sci: str(p.scientific),
    lifespan: str(p.lifespan), stage: str(p.stage),
    light: str(p.light), water: str(p.water), soil: str(p.soil), temp: str(p.temp),
    toxicity: str(p.toxicity), difficulty: str(p.difficulty),
    condition: str(p.health), problems: (Array.isArray(p.diseases) ? p.diseases.map(d => d.name).join(", ") : "")
  };
  const hit = plantEntry(facts.sci, facts.name_en);
  const tableEntry = hit ? hit.entry : null;
  const direct = tableAsk(tableEntry, question, facts);
  if (direct) return json({ ok: true, answer: direct, provider_ar: "جدول العناية (من غير موديل)" });

  const tableData = tableEntry
    ? { الاسم: tableEntry.ar, العمر: tableEntry.life, الري: tableEntry.water, الضوء: tableEntry.light, التربة: tableEntry.soil, الحرارة: tableEntry.temp, السمية: tableEntry.tox, الصعوبة: tableEntry.diff }
    : null;
  const user = "بيانات النبتة من الموقع (مصدر أول، ممنوع تناقضها): " + JSON.stringify(facts) +
    (tableData ? "\nالجدول: " + JSON.stringify(tableData) : "") +
    "\n\nسؤال المستخدم: " + question;

  for (const model of CF_TEXT_MODELS) {
    try {
      const out = await env.AI.run(model, {
        messages: [{ role: "system", content: ASK_SYSTEM }, { role: "user", content: user }],
        max_tokens: 220,
        temperature: 0.3
      });
      const answer = str(textOf(out)).trim();
      if (answer && answer.length > 5 && !hasForeignScript(answer)) {
        if (contradictsWater(answer)) return json({ ok: true, answer: WATER_CULTURE_ANSWER, provider_ar: "جدول العناية (من غير موديل)" });
        return json({ ok: true, answer, provider_ar: "Cloudflare Workers AI" });
      }
    } catch (_) {}
  }
  if (env.OPENROUTER_KEY) {
    for (const model of OR_TEXT_MODELS) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.OPENROUTER_KEY,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://mahmoud11ashraf22-code.github.io/doctor-ai/",
            "X-Title": "Doctor AI"
          },
          body: JSON.stringify({
            model, temperature: 0.3, max_tokens: 260,
            messages: [{ role: "system", content: ASK_SYSTEM }, { role: "user", content: user }]
          })
        });
        if (!res.ok) continue;
        const data = await res.json();
        const answer = str(data?.choices?.[0]?.message?.content).trim();
        if (answer && answer.length > 5 && !hasForeignScript(answer)) {
          if (contradictsWater(answer)) return json({ ok: true, answer: WATER_CULTURE_ANSWER, provider_ar: "جدول العناية (من غير موديل)" });
          return json({ ok: true, answer, provider_ar: "OpenRouter" });
        }
      } catch (_) {}
    }
  }
  if (tableEntry) {
    return json({
      ok: true,
      answer: "من غير ما أفتي: " + tableEntry.ar + " بيتسقى " + tableEntry.water + "، ويحب " + tableEntry.light + ". لو سؤالك عن حاجة تانية في النبتة قولها بتفصيل أكتر.",
      provider_ar: "جدول العناية (من غير موديل)",
    });
  }
  return json({ error: "المساعد مش متاح دلوقتي — جرّب بعد شوية", code: "quota" }, 429);
}

// رأي تاني من Pl@ntNet + مقارنة، عشان نقلل التسمية الواثقة الغلط
async function crossCheck(env, bytes, facts, provider) {
  const visionTop = str(facts.sci || facts.name_en);
  const cands = normCands(facts.cands);
  const visionConf = Math.max(0, Math.min(100, parseInt(facts.conf, 10) || 0));
  const result = {
    primary: visionTop,
    uncertain: visionConf < 55,
    confidence: visionConf,
    alternatives: cands.filter((c) => genusOf(c.sci) !== genusOf(visionTop)).map((c) => c.sci),
    agreement: "none",
    plantnet_top: ""
  };
  if (provider === "plantnet") return result;
  const pn = await plantnetIdentify(env, bytes);
  if (!pn.facts || !pn.facts.sci) return result;
  const pnTop = str(pn.facts.sci);
  result.plantnet_top = pnTop;
  const vGenus = genusOf(visionTop);
  const pGenus = genusOf(pnTop);
  if (vGenus && pGenus && vGenus === pGenus) {
    result.agreement = "genus";
    result.uncertain = visionConf < 45;
    result.confidence = Math.min(95, Math.max(visionConf, 60));
    result.alternatives = visionConf < 70
      ? cands.filter((c) => genusOf(c.sci) !== vGenus).map((c) => c.sci)
      : [];
    return result;
  }
  const pnInCands = cands.some((c) => genusOf(c.sci) === pGenus);
  const pnConf = Math.max(0, Math.min(100, parseInt(pn.facts.conf, 10) || 0));
  result.uncertain = true;
  // لو فيه اختلاف في الجنس: Pl@ntNet متخصص نباتات ودرجاته معايرة، فبناخد اسمه
  // والموديل بيتحفظ كبديل — والنتيجة بتفضل معلّمة «مش متأكد»
  if (!pnInCands && pnConf >= 35) {
    result.primary = pnTop;
    result.alternatives = [visionTop].concat(cands.map((c) => c.sci));
    result.confidence = Math.min(pnConf, 80);
    const seenPn = new Set([pGenus]);
    result.alternatives = result.alternatives.filter((a) => {
      const g = genusOf(a);
      if (!g || seenPn.has(g)) return false;
      seenPn.add(g);
      return true;
    }).slice(0, 3);
    return result;
  }
  if (pnInCands) {
    result.primary = pnTop;
    result.alternatives = [visionTop].concat(cands.filter((c) => genusOf(c.sci) !== pGenus).map((c) => c.sci));
  } else {
    result.alternatives = [pnTop].concat(cands.map((c) => c.sci));
  }
  result.confidence = Math.min(visionConf, 55);
  const seen = new Set([genusOf(result.primary)]);
  result.alternatives = result.alternatives.filter((a) => {
    const g = genusOf(a);
    if (!g || seen.has(g)) return false;
    seen.add(g);
    return true;
  }).slice(0, 3);
  return result;
}

async function handle(request, env) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (url.pathname === "/selfhost.zip") {
    const bin = Uint8Array.from(atob(SELFHOST_ZIP_B64), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="doctor-ai-selfhost.zip"', "Cache-Control": "public, max-age=300" } });
  }
  if (url.pathname === "/health") {
    return json({
      ok: true,
      v: VERSION,
      vision: { cloudflare: CF_VISION_MODELS, openrouter: OR_VISION_MODELS },
      text: { cloudflare: CF_TEXT_MODELS, openrouter: OR_TEXT_MODELS },
      plantnet: Boolean(env.PLANTNET_KEY),
      openrouter: Boolean(env.OPENROUTER_KEY),
      species_table: Object.keys(PLANTS).length,
      service: "nabta",
    });
  }
  if (url.pathname === "/species") return handleSpecies(url);
  if (url.pathname === "/ask") return handleAsk(request, env);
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

  const t0 = Date.now();
  const attempts = [];
  let facts = null;
  let provider = "";
  let visionModel = "";
  // للاختبار: force=openrouter / force=plantnet بيتخطى المزودين اللي قبله
  const force = str(payload?.force).toLowerCase();

  // 1) Cloudflare Workers AI
  if (force !== "openrouter" && force !== "plantnet") {
    const cf = await cfVision(env, bytes);
    attempts.push({ p: "cloudflare", err: cf.error ? String(cf.error).slice(0, 120) : null });
    if (cf.facts) {
      facts = cf.facts;
      provider = "cloudflare";
      visionModel = cf.model;
    }
  }

  // 2) OpenRouter
  if (!facts && force !== "plantnet") {
    const or = await orVision(env, image);
    attempts.push({ p: "openrouter", err: or.error ? String(or.error).slice(0, 120) : null });
    if (or.facts) {
      facts = or.facts;
      provider = "openrouter";
      visionModel = or.model;
    }
  }

  // 3) Pl@ntNet (اسم النوع بس)
  if (!facts) {
    const pn = await plantnetIdentify(env, bytes);
    attempts.push({ p: "plantnet", err: pn.error ? String(pn.error).slice(0, 120) : null });
    if (pn.facts) {
      facts = pn.facts;
      provider = "plantnet";
      visionModel = "plantnet";
    }
  }

  const tVision = Date.now() - t0;

  if (!facts) {
    const allQuota = attempts.every((a) => a.err && isQuotaError(a.err));
    if (allQuota) {
      return json(
        { error: "خلصت حصة التحليل المجانية دلوقتي — جرّب بعد شوية (بترجع كل يوم)", code: "quota", attempts },
        429
      );
    }
    return json(
      { error: "مش قادر أقرا الصورة دي — جرّب صورة أوضح أو أقرب للورق", code: "bad_result", attempts },
      502
    );
  }

  const xcheck = await crossCheck(env, bytes, facts, provider);
  // لو المقارنة غيّرت النوع، بنمشي على النوع الجديد في الاسم والتعريب والكاش
  if (xcheck.primary && genusOf(xcheck.primary) !== genusOf(facts.sci)) {
    facts.sci = xcheck.primary;
    facts.name_en = xcheck.primary;
    facts.n_ar = "";
  }
  const life = lifespanFor(xcheck.primary || facts.sci, facts.name_en, facts.life);
  const table = plantEntry(xcheck.primary || facts.sci, facts.name_en);
  const tableEntry = table ? table.entry : null;
  const localName = arName(facts.sci, facts.name_en);

  // مسار Pl@ntNet: من غير موديل — اسم + عناية من الجدول المحلي
  if (provider === "plantnet") {
    const plant = {
      name_ar: (tableEntry && tableEntry.ar) || localName || str(facts.name_en),
      name_en: str(facts.name_en),
      scientific: str(facts.sci),
      confidence: Math.max(0, Math.min(100, parseInt(facts.conf, 10) || 0)),
      uncertain: false,
      alternatives: [],
      species_key: "",
      lifespan: life.ar,
      life_source: life.source,
      light: tableEntry ? tableEntry.light : "",
      water: tableEntry ? tableEntry.water : "",
      soil: tableEntry ? tableEntry.soil : "",
      temp: tableEntry ? tableEntry.temp : "",
      toxicity: tableEntry ? tableEntry.tox : "",
      difficulty: tableEntry ? tableEntry.diff : "",
      stage: "",
      health: "",
      diseases: [],
      prevention: "",
      note: tableEntry ? "" : "النوع ده مش في جدول العناية المحلي، فالعناية والأمراض محتاجة الموديل الكامل.",
    };
    return json({
      ok: true,
      plant,
      provider,
      model: visionModel,
      provider_ar: "Pl@ntNet",
      partial: !tableEntry,
      lang: "ar",
      cached: false,
      t: { vision: tVision, text: 0, total: Date.now() - t0 },
      attempts,
    });
  }

  // مسار الموديلات: كاش النوع، وإلا تعريب كامل
  const cacheUrl = speciesCacheUrl(facts.sci, facts.name_en);
  const cached = await cacheGet(cacheUrl);
  let loc = null;
  let healthAr = "";
  let textProvider = "";
  let cacheHit = false;

  if (cached && cached.n_ar) {
    cacheHit = true;
    if (facts.health) healthAr = await translateHealth(env, facts.health);
  } else {
    const res = await localize(env, facts);
    loc = res.loc;
    textProvider = res.provider;
  }

  const tText = Date.now() - t0 - tVision;

  if (cacheHit) {
    const plant = {
      name_ar: str((tableEntry && tableEntry.ar) || cached.n_ar),
      name_en: str(cached.n_en || facts.name_en),
      scientific: str(cached.sci || facts.sci),
      confidence: xcheck.confidence,
      uncertain: xcheck.uncertain,
      alternatives: xcheck.alternatives.map((a) => ({ sci: a, name_ar: arName(a, ""), name_en: a })),
      species_key: str(facts.key),
      lifespan: life.ar,
      life_source: life.source,
      care_source: tableEntry ? "species" : "model",
      light: tableEntry ? tableEntry.light : str(cached.light),
      water: tableEntry ? tableEntry.water : str(cached.water),
      soil: tableEntry ? tableEntry.soil : str(cached.soil),
      temp: tableEntry ? tableEntry.temp : str(cached.temp),
      toxicity: tableEntry ? tableEntry.tox : str(cached.tox),
      difficulty: tableEntry ? tableEntry.diff : str(cached.diff),
      stage: arStage(facts.stage),
      health: healthAr || str(facts.health),
      diseases: Array.isArray(cached.diseases) ? cached.diseases : [],
      prevention: str(cached.prev),
      note: str(cached.note),
    };
    return json({
      ok: true, plant, provider, model: visionModel,
      provider_ar: provider === "cloudflare" ? "Cloudflare Workers AI" : "OpenRouter",
      lang: healthAr ? "ar" : "en", cached: true,
      agreement: xcheck.agreement,
      t: { vision: tVision, text: tText, total: Date.now() - t0 }, attempts,
    });
  }

  const src = loc || facts;
  // العناية: لو النوع في الجدول المحلي بنستخدمه (ثابت وأدق من صياغة الموديل)
  const care = tableEntry || null;
  const pick = (localValue, modelValue) => (localValue ? localValue : str(modelValue));
  const plant = {
    name_ar: str((tableEntry && tableEntry.ar) || src.n_ar || localName || facts.name_en),
    name_en: str(src.n_en || facts.name_en),
    scientific: str(src.sci || facts.sci),
    confidence: xcheck.confidence,
    uncertain: xcheck.uncertain,
    alternatives: xcheck.alternatives.map((a) => ({ sci: a, name_ar: arName(a, ""), name_en: a })),
    species_key: str(facts.key),
    lifespan: life.ar,
    life_source: life.source,
    care_source: care ? "species" : "model",
    light: pick(care && care.light, src.light || facts.light),
    water: pick(care && care.water, src.water || facts.water),
    soil: pick(care && care.soil, src.soil || facts.soil),
    temp: pick(care && care.temp, src.temp || facts.temp),
    toxicity: pick(care && care.tox, src.tox || facts.tox),
    difficulty: pick(care && care.diff, src.diff || facts.diff),
    stage: arStage(facts.stage),
    health: str(src.health || facts.health),
    diseases: cleanDiseases(src.d || facts.d),
    prevention: str(src.prev || facts.prev),
    note: str(src.note || facts.note),
  };

  // نفصل الأمراض المؤكدة عن الاحتمالات (ثقة أقل من 60 = احتمال مش تشخيص)
  const allDis = Array.isArray(plant.diseases) ? plant.diseases : [];
  plant.possibilities = allDis.filter((d) => (d.c || 0) < 60);
  plant.diseases = allDis.filter((d) => (d.c || 0) >= 60);

  // كاش حقول النوع بس (من غير حالة الصورة، عشان دي بتتغير مع كل صورة)
  if (loc && plant.name_ar) {
    await cachePut(cacheUrl, {
      n_ar: plant.name_ar, n_en: plant.name_en, sci: plant.scientific,
      light: plant.light, water: plant.water, soil: plant.soil, temp: plant.temp,
      tox: plant.toxicity, diff: plant.difficulty, diseases: plant.diseases,
      prev: plant.prevention, note: plant.note,
    });
  }

  return json({
    ok: true, plant, provider, model: visionModel,
    provider_ar: provider === "cloudflare" ? "Cloudflare Workers AI" : "OpenRouter",
    text_provider: textProvider || (cacheHit ? "cache" : ""),
    lang: loc ? "ar" : "en", cached: false,
    agreement: xcheck.agreement,
    t: { vision: tVision, text: tText, total: Date.now() - t0 }, attempts,
  });
}
