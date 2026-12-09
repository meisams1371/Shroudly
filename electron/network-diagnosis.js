'use strict';

const net = require('net');

/* Input from the renderer is untrusted. Accept a host name, optionally with
 * an http(s) scheme, path or port; never accept credentials or arbitrary URLs. */
function normalizeHost(input) {
  let value = String(input || '').trim();
  if (!value || value.length > 2048) return null;
  value = value.replace(/^https?:\/\//i, '').split(/[/?#]/, 1)[0];
  if (!value || value.includes('@')) return null;

  // Diagnostics always use HTTPS, so a valid optional port is discarded;
  // malformed or out-of-range ports must not be silently accepted.
  const colon = value.lastIndexOf(':');
  if (colon !== -1) {
    if (value.indexOf(':') !== colon) return null; // IPv6 literals are not hostnames here.
    const portText = value.slice(colon + 1);
    if (!/^\d{1,5}$/.test(portText)) return null;
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    value = value.slice(0, colon);
  }

  value = value.replace(/\.$/, '').toLowerCase();
  if (!value || value.length > 253 || net.isIP(value)) return null;
  const labels = value.split('.');
  if (labels.length < 2) return null;
  if (!labels.every((label) => label.length >= 1 && label.length <= 63
    && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) return null;
  return value;
}

/* This is deliberately evidence-based. A quiet HTTP response is not proof
 * of geo-blocking; only an explicit regional refusal is. IP reachability is
 * compared with independent public control addresses by blockcheck.js. */
function classify({
  internet = null,
  nationalOnly = null,
  dnsProbe = null,
  hostCheck = null,
  ipReachability = null,
  service = null,
  conflicts = [],
  durationMs = 0,
} = {}) {
  const hits = Array.isArray(dnsProbe && dnsProbe.hits) ? dnsProbe.hits : [];
  const dnsAnswered = Math.max(0, Number(dnsProbe && dnsProbe.answered) || 0);
  const dnsAsked = Math.max(0, Number(dnsProbe && dnsProbe.asked) || 0);
  const blocked = !!(hostCheck && hostCheck.blocked);
  let kind = 'unknown';
  let confidence = 'low';

  if (internet === false && nationalOnly) {
    kind = 'national_only';
    confidence = 'high';
  } else if (internet === false) {
    kind = 'offline';
    confidence = 'high';
  } else if (service === 'region') {
    kind = 'geo';
    confidence = 'high';
  } else if (hits.length) {
    kind = 'dns_poison';
    confidence = 'high';
  } else if (internet === true && dnsAsked > 0 && dnsAnswered === 0) {
    kind = 'dns_unavailable';
    confidence = 'high';
  } else if (blocked && hostCheck.how === 'dns') {
    kind = 'dns_target';
    confidence = 'medium';
  } else if (blocked && ipReachability === false) {
    kind = 'ip_block';
    confidence = 'medium';
  } else if (blocked && hostCheck.how === 'tls') {
    kind = 'tls_filter';
    confidence = 'medium';
  } else if (service === 'stall') {
    kind = 'connection_cut';
    confidence = 'low';
  } else if (hostCheck && hostCheck.blocked === false && hostCheck.unknown !== true) {
    kind = 'clear';
    confidence = 'high';
  }

  return {
    kind,
    confidence,
    evidence: {
      internet: internet === true ? true : internet === false ? false : null,
      nationalOnly: typeof nationalOnly === 'string' ? nationalOnly : nationalOnly ? 'detected' : null,
      dnsAnswered,
      dnsAsked,
      forgedCount: hits.length,
      ipReachability: ipReachability === true ? true : ipReachability === false ? false : null,
      blockHow: hostCheck && hostCheck.how || null,
      hostUnknown: !!(hostCheck && hostCheck.unknown),
      service: service === 'region' || service === 'stall' ? service : null,
      conflicts: [...new Set((Array.isArray(conflicts) ? conflicts : [])
        .filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim()))].slice(0, 12),
      durationMs: Math.max(0, Number(durationMs) || 0),
    },
  };
}

module.exports = { normalizeHost, classify };
