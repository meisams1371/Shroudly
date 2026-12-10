#include "probe.h"

/* Comfortably inside the app's engine-liveness window. */
#define PROBE_BUDGET_MS 25000
#include "platform.h"
#include "proto.h"
#include "desync.h"
#include "doh.h"
#include <string.h>
#include <stdlib.h>
#include <stdio.h>

/* Build a minimal but realistic TLS 1.2+ ClientHello for `host` with an SNI
 * extension, so the probe exercises the same code path as a real browser. */
static int build_clienthello(uint8_t *b, const char *host) {
  int hl = (int)strlen(host);
  if (hl > 200) return -1;
  int p = 0;
  /* TLS record header filled at end */
  int rec = p; p += 5;
  int hs = p;
  b[p++] = 0x01;                 /* ClientHello */
  int hslen = p; p += 3;         /* handshake length */
  b[p++] = 0x03; b[p++] = 0x03;  /* version 1.2 */
  for (int i = 0; i < 32; i++) b[p++] = (uint8_t)(now_ms() + i); /* random */
  b[p++] = 0;                    /* session id len */
  b[p++] = 0x00; b[p++] = 0x08;  /* cipher suites len = 8 */
  b[p++]=0x13;b[p++]=0x01; b[p++]=0x13;b[p++]=0x02;
  b[p++]=0xc0;b[p++]=0x2f; b[p++]=0x00;b[p++]=0xff;
  b[p++] = 0x01; b[p++] = 0x00;  /* compression: null */
  int ext = p; p += 2;           /* extensions length */
  /* SNI */
  b[p++]=0x00;b[p++]=0x00;
  int snilen = 2 + 1 + 2 + hl;
  b[p++]=(snilen>>8)&0xff; b[p++]=snilen&0xff;
  b[p++]=((hl+3)>>8)&0xff; b[p++]=(hl+3)&0xff;
  b[p++]=0x00;
  b[p++]=(hl>>8)&0xff; b[p++]=hl&0xff;
  memcpy(b+p, host, hl); p += hl;
  /* supported_versions (TLS 1.3) */
  b[p++]=0x00;b[p++]=0x2b; b[p++]=0x00;b[p++]=0x03; b[p++]=0x02; b[p++]=0x03;b[p++]=0x04;
  int extend = p;
  b[ext] = ((extend-ext-2)>>8)&0xff; b[ext+1] = (extend-ext-2)&0xff;
  int hsend = p;
  int hlen = hsend - hs - 4;
  b[hslen] = (hlen>>16)&0xff; b[hslen+1]=(hlen>>8)&0xff; b[hslen+2]=hlen&0xff;
  int reclen = hsend - rec - 5;
  b[rec]=0x16; b[rec+1]=0x03; b[rec+2]=0x01;
  b[rec+3]=(reclen>>8)&0xff; b[rec+4]=reclen&0xff;
  return hsend;
}

static sock_t dial_probe(const char *host, int use_doh, int *fam) {
  struct sockaddr_storage sa; socklen_t sl;
  if (use_doh) {
    if (doh_resolve(host, 443, 0, &sa, &sl) != 0) return SOCK_INVALID;
  } else {
    struct addrinfo h, *r=NULL; memset(&h,0,sizeof(h));
    h.ai_family=AF_INET; h.ai_socktype=SOCK_STREAM;
    if (getaddrinfo(host,"443",&h,&r)!=0||!r) return SOCK_INVALID;
    memcpy(&sa,r->ai_addr,r->ai_addrlen); sl=(socklen_t)r->ai_addrlen; freeaddrinfo(r);
  }
  sock_t s = socket(sa.ss_family, SOCK_STREAM, IPPROTO_TCP);
  if (s==SOCK_INVALID) return s;
  if (sock_connect_timeout(s,(struct sockaddr*)&sa,(int)sl,5000)!=0){sock_close(s);return SOCK_INVALID;}
  sock_set_nodelay(s,1);
  if (fam) *fam = sa.ss_family;
  return s;
}

/* Returns 1 if the server answered with a TLS handshake (ServerHello/alert that
 * is a real TLS record, i.e. not a reset/timeout from DPI). */
static int test_strategy(const char *host, const strategy *st, int use_doh) {
  int fam=0;
  sock_t s = dial_probe(host, use_doh, &fam);
  if (s==SOCK_INVALID) return 0;

  uint8_t ch[512];
  int chlen = build_clienthello(ch, host);
  if (chlen<0){sock_close(s);return 0;}
  proto_info pi; proto_inspect(ch,(size_t)chlen,&pi);

  if (st) desync_send_first(s, fam, ch, chlen, (int)sizeof(ch), &pi, st, NULL);
  else sock_send_all(s, ch, (size_t)chlen, 0);

  int ok = 0;
  if (sock_wait_readable(s, 4000) == 1) {
    uint8_t r[16];
    int n = recv(s,(char*)r,sizeof(r),0);
    /* 0x16 = handshake (ServerHello), 0x15 = alert. Either means the server
     * received a coherent ClientHello -> DPI did not swallow it. */
    if (n>=1 && (r[0]==0x16 || r[0]==0x15)) ok = 1;
  }
  sock_close(s);
  return ok;
}

/* Is this name censored at the DNS layer? The OS resolver (system DNS) is asked
 * directly; if it answers with a known block-page / bogon address, the name is
 * DNS-blocked here. Shroudly's own resolver (DoH forwarder) sidesteps this, so
 * the site can still work while DNS is blocked. */
static int dns_is_censored(const char *host) {
  struct addrinfo hints, *res = NULL;
  memset(&hints, 0, sizeof(hints));
  hints.ai_family = AF_INET; hints.ai_socktype = SOCK_STREAM;
  if (getaddrinfo(host, "443", &hints, &res) != 0 || !res) { if (res) freeaddrinfo(res); return 0; }
  struct sockaddr_storage sa; memset(&sa, 0, sizeof(sa));
  memcpy(&sa, res->ai_addr, res->ai_addrlen);
  freeaddrinfo(res);
  return doh_addr_is_block(&sa);
}

/* The host reaches us from the UI, so it cannot be pasted into JSON as-is:
 * one quote would corrupt the line the app parses, and every line after it. */
static void json_host(char *out, size_t cap, const char *in) {
  size_t j = 0;
  for (size_t i = 0; in && in[i] && j + 1 < cap; i++) {
    unsigned char c = (unsigned char)in[i];
    int ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
             (c >= '0' && c <= '9') || c == '.' || c == '-' || c == ':' || c == '_';
    out[j++] = ok ? (char)c : '?';
  }
  out[j] = 0;
}

int probe_host(const char *host_in, const engine_config *cfg) {
  char hbuf[256];
  json_host(hbuf, sizeof(hbuf), host_in);
  const char *host = host_in;
  const char *dnsb = dns_is_censored(host) ? "true" : "false";
  /* 1. Baseline: does a plain handshake already work? Then the host isn't
   *    blocked here and no desync is needed. */
  if (test_strategy(host, NULL, cfg->use_doh)) {
    engine_printf("{\"type\":\"probe\",\"host\":\"%s\",\"ok\":true,\"strategy\":\"none\","
                  "\"blocked\":false,\"dns_blocked\":%s}\n", hbuf, dnsb);
    return -2; /* -2 = not blocked, relay as-is */
  }

  /* 2. Try the techniques in turn. This runs inside the engine's command loop,
   *    which the app watches for liveness, so it has to finish well inside
   *    that window: a test that walked every technique against an unreachable
   *    host would look like a hang and get the running engine killed under the
   *    user. Bounded by wall clock, not by count, because what costs time is a
   *    host that never answers. */
  int n = strategy_preset_count();
  uint64_t deadline = now_ms() + PROBE_BUDGET_MS;
  for (int i = 0; i < n; i++) {
    if (now_ms() >= deadline) {
      engine_printf("{\"type\":\"probe\",\"host\":\"%s\",\"ok\":false,\"blocked\":true,"
                    "\"suggest\":\"advanced\",\"partial\":true,\"tried\":%d,\"dns_blocked\":%s}\n",
                    hbuf, i, dnsb);
      return -1;
    }
    const strategy *st = strategy_preset(i);
    if (test_strategy(host, st, cfg->use_doh)) {
      engine_printf("{\"type\":\"probe\",\"host\":\"%s\",\"strategy\":\"%s\",\"ok\":true,"
                    "\"blocked\":true,\"dns_blocked\":%s}\n", hbuf, st->name, dnsb);
      engine_learn(host, i);
      return i;
    }
  }

  /* 3. Nothing at this level worked. The host is blocked by DPI that userspace
   *    split/disorder cannot defeat (likely stateful reassembly, e.g. Iran/China).
   *    Signal the UI to offer Advanced (packet-layer) mode. */
  engine_printf("{\"type\":\"probe\",\"host\":\"%s\",\"ok\":false,\"blocked\":true,"
                "\"suggest\":\"advanced\",\"dns_blocked\":%s}\n", hbuf, dnsb);
  return -1;
}

/* A DNS profile is an additional per-site method, not a global DNS mode.
 * It is tested only after the normal TLS/desync ladder has failed. With an
 * upstream proxy configured, normal traffic is not a direct socket, so this
 * direct-socket probe must stay disabled rather than learn a false positive.
 * The best
 * technique proven on this network is reused with each resolver; if none is
 * known, the unmodified ClientHello is the conservative test. */
static atomic_int dns_profile_busy = 0;

static int dns_profile_available(const engine_config *cfg) {
  struct sockaddr_in local;
  return cfg && cfg->auto_probe && !cfg->use_doh && cfg->upstream_kind == 0
      && doh_local_addr(&local) == 0;
}

static int test_strategy_dns_addresses(const char *host, const strategy *st,
                                        const struct sockaddr_storage *addrs,
                                        const socklen_t *lens, int count,
                                        int strategy_index, uint64_t deadline,
                                        int *used_strategy) {
  if (!host || !addrs || !lens || count < 1) return 0;

  uint8_t ch[512];
  int chlen = build_clienthello(ch, host);
  if (chlen < 0) return 0;
  proto_info pi;
  proto_inspect(ch, (size_t)chlen, &pi);

  for (int i = 0; i < count; i++) {
    if (!engine_is_running() || now_ms() >= deadline) break;
    sock_t s = socket(addrs[i].ss_family, SOCK_STREAM, IPPROTO_TCP);
    if (s == SOCK_INVALID) continue;
    if (sock_connect_timeout(s, (struct sockaddr *)&addrs[i], (int)lens[i], 1500) != 0) {
      sock_close(s);
      continue;
    }
    sock_set_nodelay(s, 1);
    if (st) desync_send_first(s, addrs[i].ss_family, ch, chlen, (int)sizeof(ch), &pi, st, NULL);
    else sock_send_all(s, ch, (size_t)chlen, 0);
    int ok = 0;
    if (sock_wait_readable(s, 1800) == 1) {
      uint8_t r[16];
      int n = recv(s, (char *)r, sizeof(r), 0);
      /* Require a TLS handshake record, not merely an alert: an alert can
       * mean the destination itself rejected this client or request. */
      if (n >= 3 && r[0] == 0x16 && r[1] == 0x03 && r[2] <= 0x04) ok = 1;
    }
    sock_close(s);
    if (ok) {
      if (used_strategy) *used_strategy = strategy_index;
      return 1;
    }
  }
  return 0;
}

static void dns_profile_found(const char *host, int profile, int strategy_index) {
  const strategy *st = strategy_index >= 0 ? strategy_preset(strategy_index) : NULL;
  engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":true,\"profile\":%d,\"strategy\":\"%s\"}\n",
                host, profile, st ? st->name : "none");
  if (strategy_index >= 0) engine_learn(host, strategy_index);
}

static void probe_dns_profiles_run(const char *host_in, const engine_config *cfg) {
  char hbuf[256];
  json_host(hbuf, sizeof(hbuf), host_in);
  if (!engine_is_running()) return;
  if (!dns_profile_available(cfg)) {
    engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":false,\"reason\":\"probe_unavailable\"}\n", hbuf);
    return;
  }

  int best = engine_best_strategy();
  int strategy_count = strategy_preset_count();
  /* Private Iranian resolvers first (fast when the ISP routes them), then
   * public alternatives. IDs match electron/iran-dns-presets.js. */
  static const int order[DOH_PROFILE_COUNT] = { 3, 4, 5, 1, 2, 6 };
  uint64_t deadline = now_ms() + 30000;
  for (int p = 0; p < DOH_PROFILE_COUNT; p++) {
    if (!engine_is_running() || now_ms() >= deadline) return;
    const int profile = order[p];
    int used = -2;
    struct sockaddr_storage addrs[DOH_MAX_ADDRS];
    socklen_t lens[DOH_MAX_ADDRS];

    /* Resolve once per preset, then reuse the exact same addresses for every
     * packet technique. Re-querying DNS for every strategy wasted most of
     * the 30-second scan budget and could prevent later resolvers being tried. */
    int count = doh_resolve_profile_all(host_in, 443, 0, profile, addrs, lens, DOH_MAX_ADDRS);
    if (count < 1) continue;

    /* Try the unmodified connection first: an alternate DNS answer alone
     * may be the missing piece. */
    if (test_strategy_dns_addresses(host_in, NULL, addrs, lens, count, -1, deadline, &used)) {
      if (engine_is_running()) dns_profile_found(hbuf, profile, used);
      return;
    }

    /* Then the network's best known packet technique, followed by every
     * other per-site technique. A DNS profile is paired with techniques;
     * it does not replace the normal strategy search. */
    if (best >= 0 && best < strategy_count) {
      if (test_strategy_dns_addresses(host_in, strategy_preset(best), addrs, lens, count, best, deadline, &used)) {
        if (engine_is_running()) dns_profile_found(hbuf, profile, used);
        return;
      }
    }
    for (int s = 0; s < strategy_count; s++) {
      if (s == best || !engine_is_running() || now_ms() >= deadline) continue;
      if (test_strategy_dns_addresses(host_in, strategy_preset(s), addrs, lens, count, s, deadline, &used)) {
        if (engine_is_running()) dns_profile_found(hbuf, profile, used);
        return;
      }
    }
  }
  if (engine_is_running())
    engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":false}\n", hbuf);
}

/* Auto-probing must not occupy the engine's command loop: STOP, STATS and
 * other site probes remain responsive while a resolver is being tested. */
typedef struct {
  char host[256];
  engine_config cfg;
} dns_profile_job;

static void *dns_profile_worker(void *arg) {
  dns_profile_job *job = (dns_profile_job *)arg;
  if (job) {
    probe_dns_profiles_run(job->host, &job->cfg);
    free(job);
  }
  atomic_store(&dns_profile_busy, 0);
  return NULL;
}

void probe_dns_profiles(const char *host_in, const engine_config *cfg) {
  char hbuf[256];
  json_host(hbuf, sizeof(hbuf), host_in);
  if (!dns_profile_available(cfg)) {
    engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":false,\"reason\":\"probe_unavailable\"}\n", hbuf);
    return;
  }
  int expected = 0;
  if (!atomic_compare_exchange_strong(&dns_profile_busy, &expected, 1)) {
    engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":false,\"reason\":\"busy\"}\n", hbuf);
    return;
  }
  dns_profile_job *job = (dns_profile_job *)calloc(1, sizeof(*job));
  if (!job) {
    atomic_store(&dns_profile_busy, 0);
    engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":false,\"reason\":\"memory\"}\n", hbuf);
    return;
  }
  snprintf(job->host, sizeof(job->host), "%s", hbuf);
  job->cfg = *cfg;
  if (thread_spawn(dns_profile_worker, job, 0) != 0) {
    free(job);
    atomic_store(&dns_profile_busy, 0);
    engine_printf("{\"type\":\"dns_profile\",\"host\":\"%s\",\"ok\":false,\"reason\":\"thread\"}\n", hbuf);
  }
}
