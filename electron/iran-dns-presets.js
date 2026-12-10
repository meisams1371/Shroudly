'use strict';

/*
 * Public DNS presets commonly used on Iranian networks.
 *
 * These are user-selectable starting points, not endorsements or guarantees.
 * Endpoints can change, be rate-limited, or be unreachable outside the
 * provider's supported networks. The UI always tests a preset before saving.
 * Private 10.202.0.0/16 addresses are only reachable where the ISP routes them.
 *
 * DNS is not a VPN: it does not change the public IP address and cannot by
 * itself defeat IP-based geo-blocking or every form of DPI/network blocking.
 */

const IRAN_DNS_PRESETS = Object.freeze([
  Object.freeze({
    id: 'shecan-doh',
    code: 1,
    provider: 'Shecan',
    label: 'شکن (DoH)',
    labelEn: 'Shecan · DoH',
    kind: 'doh',
    server: 'https://free.shecan.ir/dns-query',
    scope: 'public',
  }),
  Object.freeze({
    id: '403-doh',
    code: 2,
    provider: '403.online',
    label: '403 (DoH)',
    labelEn: '403.online · DoH',
    kind: 'doh',
    server: 'https://dns.403.online/dns-query',
    scope: 'public',
  }),
  Object.freeze({
    id: '403-private',
    code: 3,
    provider: '403.online',
    label: '403 (شبکهٔ داخلی ایران)',
    labelEn: '403.online · private Iran DNS',
    kind: 'udp',
    server: '10.202.10.202',
    scope: 'iran-network',
  }),
  Object.freeze({
    id: 'radar-private',
    code: 4,
    provider: 'Radar',
    label: 'رادار (شبکهٔ داخلی ایران)',
    labelEn: 'Radar · private Iran DNS',
    kind: 'udp',
    server: '10.202.10.10',
    scope: 'iran-network',
  }),
  Object.freeze({
    id: 'electro-udp',
    code: 5,
    provider: 'Electro',
    label: 'الکترو (UDP)',
    labelEn: 'Electro · UDP',
    kind: 'udp',
    server: '78.157.42.100',
    scope: 'public',
  }),
  Object.freeze({
    id: 'begzar-doh',
    code: 6,
    provider: 'Begzar',
    label: 'بگذر (DoH)',
    labelEn: 'Begzar · DoH',
    kind: 'doh',
    server: 'https://dns.begzar.ir/dns-query',
    scope: 'public',
  }),
]);

function getIranDnsPreset(id) {
  return IRAN_DNS_PRESETS.find((preset) => preset.id === id) || null;
}

function getIranDnsPresetByCode(code) {
  const n = Number(code);
  return IRAN_DNS_PRESETS.find((preset) => preset.code === n) || null;
}

function settingsForIranDnsPreset(id) {
  const preset = getIranDnsPreset(id);
  if (!preset) return null;
  return {
    kind: preset.kind,
    server: preset.server,
    strict: false,
    proxy: '',
    presetId: preset.id,
  };
}

module.exports = { IRAN_DNS_PRESETS, getIranDnsPreset, getIranDnsPresetByCode, settingsForIranDnsPreset };
