'use strict';

/* Small, explicit service samples for a user-requested network check.
 * These are representative entry points, not a promise that every app API,
 * CDN, login endpoint or media stream is reachable. Probes run serially. */
const IRAN_SERVICE_PROFILES = Object.freeze([
  Object.freeze({
    id: 'video',
    label: 'ویدئو و پخش آنلاین',
    labelEn: 'Video and streaming',
    hosts: Object.freeze([
      Object.freeze({ name: 'YouTube', host: 'youtube.com' }),
      Object.freeze({ name: 'YouTube short links', host: 'youtu.be' }),
    ]),
  }),
  Object.freeze({
    id: 'ai',
    label: 'هوش مصنوعی',
    labelEn: 'AI services',
    hosts: Object.freeze([
      Object.freeze({ name: 'OpenAI', host: 'openai.com' }),
      Object.freeze({ name: 'ChatGPT', host: 'chatgpt.com' }),
    ]),
  }),
  Object.freeze({
    id: 'social',
    label: 'شبکه‌های اجتماعی',
    labelEn: 'Social networks',
    hosts: Object.freeze([
      Object.freeze({ name: 'Instagram', host: 'instagram.com' }),
      Object.freeze({ name: 'X', host: 'x.com' }),
    ]),
  }),
  Object.freeze({
    id: 'messaging',
    label: 'پیام‌رسان‌ها و گفتگو',
    labelEn: 'Messaging and chat',
    hosts: Object.freeze([
      Object.freeze({ name: 'Telegram', host: 'telegram.org' }),
      Object.freeze({ name: 'Discord', host: 'discord.com' }),
    ]),
  }),
  Object.freeze({
    id: 'gaming',
    label: 'بازی و گیمینگ',
    labelEn: 'Games and gaming',
    hosts: Object.freeze([
      Object.freeze({ name: 'Roblox', host: 'roblox.com' }),
      Object.freeze({ name: 'League of Legends', host: 'leagueoflegends.com' }),
    ]),
  }),
]);

const DIAGNOSIS_PRIORITY = Object.freeze([
  'offline',
  'national_only',
  'dns_poison',
  'dns_unavailable',
  'geo',
  'ip_block',
  'tls_filter',
  'dns_target',
  'connection_cut',
  'unknown',
]);

/* A conservative summary: a category is high-confidence only when every
 * sampled hostname agrees and each underlying result says high. */
function summarizeServiceProfile(rows) {
  const valid = Array.isArray(rows) ? rows.filter((row) => row && row.ok && row.kind) : [];
  if (!valid.length) return { kind: 'unknown', confidence: 'low', checked: 0, total: Array.isArray(rows) ? rows.length : 0 };
  const kinds = valid.map((row) => row.kind);
  const kind = kinds.every((item) => item === 'clear')
    ? 'clear'
    : DIAGNOSIS_PRIORITY.find((candidate) => kinds.includes(candidate)) || 'unknown';
  const unanimous = valid.length === (Array.isArray(rows) ? rows.length : 0)
    && kinds.every((item) => item === kind);
  const confidence = !unanimous || kind === 'unknown' || valid.some((row) => row.confidence === 'low')
    ? 'low'
    : valid.every((row) => row.confidence === 'high') ? 'high' : 'medium';
  return {
    kind,
    confidence,
    checked: valid.length,
    total: Array.isArray(rows) ? rows.length : 0,
  };
}

const SERVICE_PROFILE_GUIDANCE = Object.freeze({
  offline: Object.freeze({
    fa: 'ابتدا Wi‑Fi، روتر و اتصال پایه را بررسی کنید؛ تغییر DNS یا روش ضد DPI جای اینترنت قطع‌شده را نمی‌گیرد.',
    en: 'Check Wi-Fi, the router and basic connectivity first; DNS or DPI settings cannot restore a disconnected network.',
  }),
  national_only: Object.freeze({
    fa: 'این الگو با دسترسی صرفاً داخلی سازگار است؛ تغییر DNS یا روش‌های ضد DPI به‌تنهایی دسترسی بین‌المللی را بازنمی‌گرداند.',
    en: 'This fits a domestic-network-only outage; changing DNS or DPI settings alone cannot restore international connectivity.',
  }),
  dns_poison: Object.freeze({
    fa: 'محافظت DNS رمزگذاری‌شده را روشن نگه دارید و resolver انتخابی را جداگانه آزمایش کنید.',
    en: 'Keep encrypted DNS protection enabled and test the selected resolver separately.',
  }),
  dns_unavailable: Object.freeze({
    fa: 'مسیر DNS سیستم یا resolver را بررسی کنید؛ مقایسهٔ DNS را اجرا کنید و فقط پس از مشاهدهٔ پاسخ معتبر، سرور را دستی انتخاب کنید.',
    en: 'Check the system DNS path; run the DNS benchmark and manually choose a server only after it returns valid answers.',
  }),
  geo: Object.freeze({
    fa: 'سرویس صریحاً محدودیت منطقه‌ای اعلام کرده است؛ DNS یا تغییر مسیر شبکه این محدودیت سمت سرویس را برطرف نمی‌کند.',
    en: 'The service explicitly reports a regional restriction; DNS or network routing changes do not remove a service-side restriction.',
  }),
  ip_block: Object.freeze({
    fa: 'اتصال IP مقصد را در زمان دیگری یا از شبکه‌ای مستقل مقایسه کنید؛ اختلال موقت سرور هم می‌تواند همین الگو را ایجاد کند.',
    en: 'Compare target-IP reachability later or from another network; a temporary server fault can produce the same pattern.',
  }),
  tls_filter: Object.freeze({
    fa: 'حالت خودکار Shroudly را بررسی کنید؛ تشخیص TLS به‌تنهایی علت قطعی را ثابت نمی‌کند.',
    en: 'Check Shroudly Auto mode; a TLS-stage failure alone does not prove a single cause.',
  }),
  dns_target: Object.freeze({
    fa: 'محافظت DNS رمزگذاری‌شده را روشن نگه دارید و resolver را با ابزار مقایسه بسنجید.',
    en: 'Keep encrypted DNS protection enabled and compare available resolvers.',
  }),
  connection_cut: Object.freeze({
    fa: 'آزمایش را دوباره اجرا کنید و وضعیت همان سرویس را از یک شبکهٔ مستقل مقایسه کنید؛ توقف اتصال به‌تنهایی تشخیص قطعی نیست.',
    en: 'Repeat the check and compare the service from an independent network; a stalled connection is not a definitive diagnosis.',
  }),
  clear: Object.freeze({
    fa: 'مسیر پایهٔ شبکه پاسخ داده است؛ مرورگر، نشست ورود، برنامه یا endpointهای فرعی را بررسی کنید.',
    en: 'The basic network path answered; check the browser, sign-in session, app or secondary endpoints.',
  }),
  unknown: Object.freeze({
    fa: 'شواهد کافی نیست؛ آزمایش را در زمان دیگری تکرار کنید و گزارش محلی Shroudly را بررسی کنید.',
    en: 'Evidence is inconclusive; repeat the check later and review Shroudly’s local report.',
  }),
});

function serviceProfileGuidance(kind) {
  return SERVICE_PROFILE_GUIDANCE[kind] || SERVICE_PROFILE_GUIDANCE.unknown;
}

module.exports = { IRAN_SERVICE_PROFILES, summarizeServiceProfile, serviceProfileGuidance };
