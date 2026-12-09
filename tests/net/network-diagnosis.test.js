'use strict';

const H = require('./helpers');
const D = require(require('path').join(H.ROOT, 'electron', 'network-diagnosis.js'));
const t = H.suite('network-diagnosis');

(() => {
  t.ok(D.normalizeHost('https://www.example.com/path?q=1') === 'www.example.com',
    'a URL is reduced to its hostname');
  t.ok(D.normalizeHost('Example.COM:443') === 'example.com'
    && D.normalizeHost('https://example.com:65535/path') === 'example.com',
    'hostnames are normalized and a valid optional port is removed');
  t.ok(D.normalizeHost('example.com:0') === null
    && D.normalizeHost('example.com:65536') === null
    && D.normalizeHost('example.com:99999') === null
    && D.normalizeHost('example.com:abc') === null,
    'invalid and out-of-range ports are rejected instead of silently stripped');
  t.ok(D.normalizeHost('not a host') === null && D.normalizeHost('127.0.0.1') === null
    && D.normalizeHost('https://user:pass@example.com') === null,
    'invalid hosts, IP literals and credential-bearing URLs are rejected');

  const result = (e) => D.classify(e).kind;
  t.ok(result({ internet: false }) === 'offline',
    'no direct IP connectivity is classified as an offline network');
  t.ok(result({ internet: false, nationalOnly: 'IR' }) === 'national_only',
    'domestic sites answering while international controls fail are classified as a national-only network');
  t.ok(result({ internet: true, service: 'region' }) === 'geo',
    'only an explicit regional refusal is classified as geo restriction');
  t.ok(result({ internet: true, dnsProbe: { hits: [{ host: 'x', addrs: ['127.0.0.1'] }], answered: 3, asked: 6 } }) === 'dns_poison',
    'known forged resolver answers are classified as DNS poisoning');
  t.ok(result({ internet: true, dnsProbe: { hits: [], answered: 0, asked: 6 } }) === 'dns_unavailable',
    'working IP connectivity with no DNS answers is classified as DNS outage');
  t.ok(result({ internet: true, hostCheck: { blocked: true, how: 'dns' } }) === 'dns_target',
    'a site-specific DNS failure is distinguished from TLS filtering');
  t.ok(result({ internet: true, hostCheck: { blocked: true, how: 'tls' }, ipReachability: false }) === 'ip_block',
    'unreachable target IPs with working control connectivity are classified separately');
  t.ok(result({ internet: true, hostCheck: { blocked: true, how: 'tls' }, ipReachability: true }) === 'tls_filter',
    'reachable target IPs with a failed direct TLS handshake indicate a TLS/DPI filter');
  t.ok(result({ internet: true, hostCheck: { blocked: false }, service: 'stall' }) === 'connection_cut',
    'an unanswered page after TLS remains explicitly ambiguous');
  t.ok(result({ internet: true, hostCheck: { blocked: false } }) === 'clear',
    'a working direct handshake is not reported as blocked');
  t.ok(result({ internet: null, hostCheck: { unknown: true } }) === 'unknown',
    'incomplete evidence is not converted into a confident diagnosis');

  const conflicts = D.classify({ conflicts: [' zapret ', 'zapret', 'VPN'] }).evidence.conflicts;
  t.ok(conflicts.length === 2 && conflicts[0] === 'zapret',
    'conflicting tools are deduplicated and normalized in the report');

  console.log(`network-diagnosis: ${t.count} passed`);
  process.exit(0);
})();
