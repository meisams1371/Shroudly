'use strict';

const path = require('path');
const H = require('./helpers');
const C = require(path.join(H.ROOT, 'electron', 'custom-dns.js'));
const P = require(path.join(H.ROOT, 'electron', 'iran-dns-presets.js'));
const t = H.suite('iran-dns-presets');

(() => {
  const ids = P.IRAN_DNS_PRESETS.map((p) => p.id);
  t.ok(ids.length >= 5 && new Set(ids).size === ids.length, 'provider preset IDs are present and unique');

  for (const preset of P.IRAN_DNS_PRESETS) {
    const parsed = C.parse(preset.kind, preset.server);
    t.ok(!parsed.error && parsed.kind === preset.kind, `${preset.id}: preset is accepted by the existing DNS parser`);
    t.ok(preset.provider && preset.label && ['public', 'iran-network'].includes(preset.scope),
      `${preset.id}: provider metadata and network scope are explicit`);
  }

  const privateOnes = P.IRAN_DNS_PRESETS.filter((p) => p.scope === 'iran-network');
  t.ok(privateOnes.length >= 2 && privateOnes.every((p) => /^10\\.202\\./.test(p.server)),
    'private 10.202 addresses are clearly marked as Iranian-network-only');

  const selected = P.settingsForIranDnsPreset('shecan-doh');
  t.ok(selected && selected.kind === 'doh' && selected.server === 'https://free.shecan.ir/dns-query'
    && selected.strict === false && selected.proxy === '', 'selecting a preset creates a non-strict, proxy-free DNS profile');

  t.ok(P.getIranDnsPreset('not-a-provider') === null && P.settingsForIranDnsPreset('not-a-provider') === null,
    'unknown preset IDs are rejected without creating a profile');

  console.log(`iran-dns-presets: ${t.count} passed`);
  process.exit(0);
})();
