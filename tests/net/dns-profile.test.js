'use strict';

/* Per-site DNS is a method in Auto-probe, not a global resolver switch.
 * These tests cover the private tag used only between the native engine and
 * the local forwarder, strict removal before an upstream query, exact domain
 * matching, and keeping every unrelated name on the usual route. */

const path = require('path');
const { ROOT, suite } = require('./helpers');
const F = require(path.join(ROOT, 'electron', 'doh-forwarder.js'));
const t = suite('dns-profile');

function response(query) {
  const out = Buffer.from(query);
  out[2] = 0x81; // QR + RD
  out[3] = 0x80; // RA, no error
  return out;
}

(async () => {
  const tagged = F.buildProfileQuery('gemini.google.com', 1, 3);
  t.ok(F.dnsProfileOption(tagged) === 3, 'the native probe tags a query with its selected DNS preset');

  const clean = F.stripDnsProfileOption(tagged);
  t.ok(F.dnsProfileOption(clean) === 0
    && F.questionName(clean) === 'gemini.google.com'
    && clean.readUInt16BE(4) === 1,
  'the private preset tag is removed before a DNS provider sees the question');

  const f = new F(() => {});
  f.setHostProfiles({
    'gemini.google.com': 3,
    'google.com': 5,
  });
  t.ok(f.profileForHost('gemini.google.com') === 3
    && f.profileForHost('mail.gemini.google.com') === 3,
  'a learned resolver applies to a domain and its subdomains');
  t.ok(f.profileForHost('youtube.com') === 0
    && f.profileForHost('evilgemini.google.com') === 5,
  'unrelated domains never inherit another domain’s DNS preset');

  t.ok(f.profileResolver(1).spec.kind === 'doh'
    && f.profileResolver(1).spec.host === 'free.shecan.ir'
    && f.profileResolver(3).spec.kind === 'udp'
    && f.profileResolver(3).spec.host === '10.202.10.202',
  'the saved numeric IDs select the intended built-in DoH and Iranian UDP providers');

  let upstreamTag = -1;
  f.profileResolver = () => ({
    query: async (query) => {
      upstreamTag = F.dnsProfileOption(query);
      return response(query);
    },
  });
  const answer = await f.resolveProfile(tagged, 3);
  t.ok(upstreamTag === 0 && F.questionName(answer) === 'gemini.google.com',
    'a profile-specific lookup is answered by that resolver without leaking its internal tag');

  let picked = 0;
  let ordinary = 0;
  f.resolveProfile = async (query, profile) => { picked = profile; return response(query); };
  f.resolveRoutes = async (query) => { ordinary++; return response(query); };

  await f.resolve(F.buildQuery('api.gemini.google.com', 1));
  t.ok(picked === 3 && ordinary === 0,
    'a Gemini subdomain uses only its learned resolver first');

  await f.resolve(F.buildQuery('youtube.com', 1));
  t.ok(ordinary === 1,
    'YouTube and all unlearned sites continue through the ordinary resolver');

  f.resolveProfile = async () => { throw new Error('preset unavailable'); };
  await f.resolve(F.buildQuery('gemini.google.com', 1));
  t.ok(ordinary === 2,
    'a failed learned resolver safely falls back without changing other domains');

  f.stop();
  console.log(`dns-profile: ${t.count} passed`);
})().catch((e) => {
  console.error('FAIL', e.stack || e.message);
  process.exit(1);
});
