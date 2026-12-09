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
  const confidence = unanimous && valid.every((row) => row.confidence === 'high')
    ? 'high'
    : unanimous ? 'medium' : 'low';
  return {
    kind,
    confidence,
    checked: valid.length,
    total: Array.isArray(rows) ? rows.length : 0,
  };
}

module.exports = { IRAN_SERVICE_PROFILES, summarizeServiceProfile };
