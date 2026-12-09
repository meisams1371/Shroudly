'use strict';

const H = require('./helpers');
const P = require(require('path').join(H.ROOT, 'electron', 'network-profiles.js'));
const t = H.suite('network-profiles');

(() => {
  const ids = P.IRAN_SERVICE_PROFILES.map((profile) => profile.id);
  t.ok(ids.length >= 5 && new Set(ids).size === ids.length,
    'service profiles have unique IDs');
  for (const profile of P.IRAN_SERVICE_PROFILES) {
    t.ok(profile.hosts.length === 2 && profile.hosts.every((item) =>
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(item.host)),
    `${profile.id}: each profile uses two explicit hostname probes`);
  }

  const clear = P.summarizeServiceProfile([
    { ok: true, kind: 'clear', confidence: 'high' },
    { ok: true, kind: 'clear', confidence: 'high' },
  ]);
  t.ok(clear.kind === 'clear' && clear.confidence === 'high' && clear.checked === 2,
    'two unanimous clear results produce a high-confidence clear summary');

  const mixed = P.summarizeServiceProfile([
    { ok: true, kind: 'clear', confidence: 'high' },
    { ok: true, kind: 'tls_filter', confidence: 'medium' },
  ]);
  t.ok(mixed.kind === 'tls_filter' && mixed.confidence === 'low',
    'mixed domain results retain the detected issue but lower aggregate confidence');

  const conflicting = P.summarizeServiceProfile([
    { ok: true, kind: 'dns_poison', confidence: 'high' },
    { ok: true, kind: 'tls_filter', confidence: 'medium' },
  ]);
  t.ok(conflicting.kind === 'unknown' && conflicting.confidence === 'low',
    'different network-failure categories are not collapsed into a false single root cause');

  const incomplete = P.summarizeServiceProfile([
    { ok: true, kind: 'dns_poison', confidence: 'high' },
    { ok: false, error: 'failed' },
  ]);
  t.ok(incomplete.kind === 'dns_poison' && incomplete.confidence === 'low'
    && incomplete.checked === 1 && incomplete.total === 2,
  'failed samples are not treated as clear and reduce aggregate confidence');

  const empty = P.summarizeServiceProfile([]);
  t.ok(empty.kind === 'unknown' && empty.confidence === 'low',
    'an empty result set is never reported as healthy');

  const uncertain = P.summarizeServiceProfile([
    { ok: true, kind: 'unknown', confidence: 'low' },
    { ok: true, kind: 'unknown', confidence: 'low' },
  ]);
  t.ok(uncertain.kind === 'unknown' && uncertain.confidence === 'low',
    'unanimous inconclusive checks remain low-confidence');

  const guidance = P.serviceProfileGuidance('national_only');
  t.ok(guidance.fa && guidance.en && P.serviceProfileGuidance('unrecognized').fa,
    'every diagnosis can present localized next-step guidance with a safe fallback');

  console.log(`network-profiles: ${t.count} passed`);
  process.exit(0);
})();
