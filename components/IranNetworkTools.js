'use client';

import { useMemo, useRef, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { IRAN_DNS_PRESETS } from '../electron/iran-dns-presets';
import { IRAN_SERVICE_PROFILES, serviceProfileGuidance, summarizeServiceProfile } from '../electron/network-profiles';
import { bestDnsResult, medianLatency, rankDnsResults } from '../electron/dns-benchmark';

const DIAG_COPY = {
  offline: ['اینترنت پایه در دسترس نیست', 'Basic internet connectivity unavailable'],
  national_only: ['فقط شبکهٔ داخلی پاسخ‌گو است', 'Only the domestic network is reachable'],
  geo: ['محدودیت منطقه‌ای از سمت سرویس', 'The service applies a regional restriction'],
  dns_poison: ['پاسخ جعلی یا دستکاری DNS', 'Forged or altered DNS answers'],
  dns_unavailable: ['DNS سیستم پاسخ‌گو نیست', 'System DNS is not answering'],
  dns_target: ['اختلال DNS برای این دامنه', 'A DNS problem affects this hostname'],
  ip_block: ['احتمال مسدودسازی IP مقصد', 'The destination IP may be blocked'],
  tls_filter: ['احتمال فیلتر TLS یا DPI', 'Possible TLS or DPI filtering'],
  connection_cut: ['اتصال در میانهٔ مسیر متوقف شد', 'The connection stalled along the path'],
  clear: ['مانع شبکه‌ای مشخصی پیدا نشد', 'No clear network block was found'],
  unknown: ['شواهد برای تشخیص کافی نیست', 'There is not enough evidence to diagnose'],
};

const KIND_TONE = {
  clear: 'var(--ok)',
  offline: 'var(--warn)',
  national_only: 'var(--warn)',
  dns_poison: 'var(--warn)',
  dns_unavailable: 'var(--warn)',
  geo: 'var(--warn)',
  ip_block: 'var(--warn)',
  tls_filter: 'var(--warn)',
  dns_target: 'var(--warn)',
  connection_cut: 'var(--warn)',
  unknown: 'var(--text-dim)',
};

function diagnosticLabel(kind, fa) {
  const pair = DIAG_COPY[kind] || DIAG_COPY.unknown;
  return fa ? pair[0] : pair[1];
}

export default function IranNetworkTools({ active }) {
  const { language } = useLanguage();
  const fa = language === 'fa';
  const [benchmark, setBenchmark] = useState({ running: false, done: false, current: 0, rows: [] });
  const networkBusyRef = useRef(false);
  const [profileId, setProfileId] = useState('ai');
  const [profileRun, setProfileRun] = useState({ running: false, rows: [], error: null, done: false });

  const profile = useMemo(
    () => IRAN_SERVICE_PROFILES.find((item) => item.id === profileId) || IRAN_SERVICE_PROFILES[0],
    [profileId],
  );
  const rankedDns = useMemo(() => rankDnsResults(benchmark.rows), [benchmark.rows]);
  const bestDns = useMemo(() => bestDnsResult(benchmark.rows), [benchmark.rows]);
  const aggregate = useMemo(() => summarizeServiceProfile(profileRun.rows), [profileRun.rows]);

  async function runDnsBenchmark() {
    if (networkBusyRef.current) return;
    if (typeof window === 'undefined' || !window.electron?.testDns) {
      setBenchmark({ running: false, done: true, current: 0, rows: [], error: 'unavailable' });
      return;
    }
    networkBusyRef.current = true;
    setBenchmark({ running: true, done: false, current: 0, rows: [], error: null });
    const rows = [];
    try {
      for (let index = 0; index < IRAN_DNS_PRESETS.length; index += 1) {
        const preset = IRAN_DNS_PRESETS[index];
        setBenchmark({ running: true, done: false, current: index + 1, rows: rows.slice(), error: null });
        const samples = [];
        const errors = [];
        let address = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const result = await window.electron.testDns({
              kind: preset.kind,
              server: preset.server,
              proxy: '',
            });
            if (result && result.ok && typeof result.ms === 'number' && Number.isFinite(result.ms) && result.ms >= 0) {
              samples.push(Number(result.ms));
              address = result.address || address;
            } else {
              errors.push((result && (result.error || result.invalid)) || 'no answer');
            }
          } catch (error) {
            errors.push(String(error && error.message || 'test failed').slice(0, 80));
          }
        }
        rows.push({
          id: preset.id,
          provider: preset.provider,
          label: fa ? preset.label : preset.labelEn,
          scope: preset.scope,
          samples,
          successes: samples.length,
          median: medianLatency(samples),
          address,
          error: errors[0] || null,
        });
        setBenchmark({ running: true, done: false, current: index + 1, rows: rows.slice(), error: null });
      }
      setBenchmark({ running: false, done: true, current: IRAN_DNS_PRESETS.length, rows: rows.slice(), error: null });
    } catch {
      setBenchmark({ running: false, done: true, current: rows.length, rows: rows.slice(), error: 'failed' });
    } finally {
      networkBusyRef.current = false;
    }
  }

  async function runServiceProfile() {
    if (networkBusyRef.current) return;
    if (!active) {
      setProfileRun({ running: false, rows: [], error: 'not_active', done: false });
      return;
    }
    if (typeof window === 'undefined' || !window.electron?.diagnoseNetwork) {
      setProfileRun({ running: false, rows: [], error: 'unavailable', done: false });
      return;
    }
    networkBusyRef.current = true;
    setProfileRun({ running: true, rows: [], error: null, done: false });
    const rows = [];
    try {
      for (const target of profile.hosts) {
        let result;
        try {
          result = await window.electron.diagnoseNetwork(target.host);
        } catch {
          result = { ok: false, error: 'failed' };
        }
        if (!result || !result.ok) {
          setProfileRun({ running: false, rows: rows.slice(), error: result && result.error || 'failed', done: false });
          return;
        }
        rows.push({
          name: target.name,
          host: target.host,
          ok: true,
          kind: result.kind || 'unknown',
          confidence: result.confidence || 'low',
          evidence: result.evidence || {},
        });
        setProfileRun({ running: true, rows: rows.slice(), error: null, done: false });
      }
      setProfileRun({ running: false, rows: rows.slice(), error: null, done: true });
    } finally {
      networkBusyRef.current = false;
    }
  }

  const panelClass = 'mt-3 rounded-[var(--radius-sm)] border p-3';
  const panelStyle = { borderColor: 'var(--line)', background: 'var(--surface-2)' };
  const buttonClass = 'btn btn-primary rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--line)' }} dir={fa ? 'rtl' : 'ltr'}>
      <p className="m-0 text-[13px] font-semibold" style={{ color: 'var(--text)' }}>
        {fa ? 'آزمایشگاه شبکه' : 'Network lab'}
      </p>
      <p className="mb-3 mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
        {fa
          ? 'آزمایش‌ها فقط اتصال را بررسی می‌کنند؛ هیچ DNS یا تنظیم سیستمی را تغییر نمی‌دهند.'
          : 'These checks only measure connectivity; they do not change DNS or system settings.'}
      </p>
      <p className="mb-3 -mt-2 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
        {fa
          ? 'تشخیص و جمع‌بندی روی دستگاه انجام می‌شود و گزارش جداگانه‌ای به سرور ارسال نمی‌شود؛ اما درخواست DNS و اتصال عادی به دامنه‌های آزمایشی، طبق ماهیت آزمایش، از شبکه عبور می‌کند.'
          : 'Diagnosis and summaries run on-device; no separate diagnostic report is uploaded. Normal DNS and connection requests to the tested hosts still travel over the network.'}
      </p>

      <details className={panelClass} style={panelStyle}>
        <summary className="cursor-pointer text-[13px] font-semibold" style={{ color: 'var(--text)' }}>
          {fa ? 'مقایسهٔ سرعت سرورهای DNS ایران' : 'Benchmark Iranian DNS servers'}
        </summary>
        <p className="mb-2 mt-2 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
          {fa
            ? 'هر سرور دو بار و به‌ترتیب آزمایش می‌شود. زمان میانهٔ پاسخ‌ها نمایش داده می‌شود؛ نتیجه فقط مربوط به همین شبکه و همین لحظه است.'
            : 'Each server is tested twice, serially. Median response time is shown; results describe this network at this moment only.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} onClick={runDnsBenchmark} disabled={benchmark.running || profileRun.running}>
            {benchmark.running
              ? (fa ? 'در حال آزمایش…' : 'Testing…')
              : (fa ? 'شروع مقایسه' : 'Run benchmark')}
          </button>
          {benchmark.running && (
            <span className="text-[11.5px]" style={{ color: 'var(--text-faint)' }}>
              {fa ? `سرور ${benchmark.current} از ${IRAN_DNS_PRESETS.length}` : `Server ${benchmark.current} of ${IRAN_DNS_PRESETS.length}`}
            </span>
          )}
        </div>
        {benchmark.rows.length > 0 && (
          <div className="mt-3 space-y-2" aria-live="polite">
            {rankedDns.map((row, index) => (
              <div key={row.id} className="flex items-start justify-between gap-3 rounded-[8px] px-2.5 py-2"
                   style={{ background: 'var(--surface)' }}>
                <div className="min-w-0">
                  <p className="m-0 text-[12px] font-semibold" style={{ color: 'var(--text)' }}>
                    {index + 1}. {row.label}
                  </p>
                  <p className="m-0 mt-0.5 text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                    {row.scope === 'iran-network'
                      ? (fa ? 'فقط شبکه‌هایی با مسیر‌دهی اپراتور ایران' : 'Iranian ISP-routed networks only')
                      : (fa ? 'سرور عمومی' : 'Public endpoint')}
                    {' · '}
                    {row.successes}/2 {fa ? 'موفق' : 'successful'}
                  </p>
                  {row.error && (
                    <p className="m-0 mt-0.5 text-[10px]" style={{ color: 'var(--warn)' }}>
                      {fa ? 'خطای یکی از تلاش‌ها: ' : 'One probe failed: '}{row.error}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[12px] font-semibold tabular-nums" style={{ color: 'var(--ok)' }}>
                  {row.median} ms
                </span>
              </div>
            ))}
            {benchmark.rows.filter((row) => row.median == null).map((row) => (
              <div key={row.id} className="flex items-start justify-between gap-3 rounded-[8px] px-2.5 py-2"
                   style={{ background: 'var(--surface)' }}>
                <div className="min-w-0">
                  <p className="m-0 text-[12px] font-semibold" style={{ color: 'var(--text)' }}>{row.label}</p>
                  <p className="m-0 mt-0.5 text-[10.5px]" style={{ color: 'var(--warn)' }}>
                    {row.scope === 'iran-network'
                      ? (fa ? 'شبکهٔ مخصوص ایران' : 'Iran-network only')
                      : (fa ? 'سرور عمومی' : 'Public endpoint')}
                    {' · '}{fa ? 'بدون پاسخ' : 'No response'}
                  </p>
                </div>
                <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  {row.error || '—'}
                </span>
              </div>
            ))}
          </div>
        )}
        {benchmark.done && bestDns && (
          <p className="mb-0 mt-3 text-[12px] leading-relaxed" role="status" style={{ color: 'var(--ok)' }}>
            {fa
              ? `کمترین زمان معتبر: ${bestDns.label} با ${bestDns.median} میلی‌ثانیه (${bestDns.successes}/2 پاسخ موفق؛ ${bestDns.scope === 'iran-network' ? 'مخصوص شبکه‌های دارای مسیر‌دهی اپراتور ایران' : 'سرور عمومی'}). ${bestDns.successes < 2 ? 'این نتیجه ناقص و موقت است؛ هر دو تلاش پاسخ نداده‌اند.' : 'هر دو تلاش پاسخ داده‌اند.'} انتخاب نهایی را دستی انجام دهید؛ هیچ سروری خودکار فعال نمی‌شود.`
              : `Best measured result: ${bestDns.label} at ${bestDns.median} ms (${bestDns.successes}/2 successful probes; ${bestDns.scope === 'iran-network' ? 'Iranian ISP-routed networks only' : 'public endpoint'}). ${bestDns.successes < 2 ? 'This is provisional because not both probes answered.' : 'Both probes answered.'} Choose manually; no server is applied automatically.`}
          </p>
        )}
        {benchmark.done && !bestDns && !benchmark.error && (
          <p className="mb-0 mt-3 text-[12px]" role="status" style={{ color: 'var(--warn)' }}>
            {fa ? 'هیچ اندازه‌گیری معتبر DNS در این نوبت ثبت نشد.' : 'No valid DNS measurements were recorded in this run.'}
          </p>
        )}
        {benchmark.error && (
          <p className="mb-0 mt-2 text-[11.5px]" role="status" style={{ color: 'var(--warn)' }}>
            {fa ? 'ابزار آزمایش DNS در این نسخه در دسترس نیست یا اجرای آزمایش کامل نشد.' : 'The DNS test bridge is unavailable or the benchmark could not be completed.'}
          </p>
        )}
      </details>

      <details className={panelClass} style={panelStyle}>
        <summary className="cursor-pointer text-[13px] font-semibold" style={{ color: 'var(--text)' }}>
          {fa ? 'پروفایل‌های آزمایش سرویس‌ها' : 'Service test profiles'}
        </summary>
        <p className="mb-2 mt-2 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
          {fa
            ? 'برای هر دسته دو دامنهٔ نمونه به‌صورت پشت‌سرهم بررسی می‌شود. این آزمایش سلامت کامل برنامه، ورود، APIها یا CDNها را تضمین نمی‌کند.'
            : 'Two representative hostnames are checked serially for each category. This does not verify every app feature, login endpoint, API or CDN.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <select className="field min-w-[170px] flex-1 px-3 py-2 text-[12.5px]" value={profileId}
                  disabled={profileRun.running}
                  onChange={(event) => { setProfileId(event.target.value); setProfileRun({ running: false, rows: [], error: null, done: false }); }}>
            {IRAN_SERVICE_PROFILES.map((item) => (
              <option key={item.id} value={item.id}>{fa ? item.label : item.labelEn}</option>
            ))}
          </select>
          <button type="button" className={buttonClass} onClick={runServiceProfile} disabled={profileRun.running || benchmark.running || !active}>
            {profileRun.running
              ? (fa ? 'در حال بررسی…' : 'Checking…')
              : (fa ? 'آزمایش پروفایل' : 'Test profile')}
          </button>
        </div>
        {!active && (
          <p className="mb-0 mt-2 text-[11.5px]" style={{ color: 'var(--warn)' }}>
            {fa ? 'برای تشخیص دامنه‌ها، ابتدا حفاظت Shroudly را روشن کنید.' : 'Turn on Shroudly protection before running service diagnostics.'}
          </p>
        )}
        {profileRun.running && (
          <p className="mb-0 mt-2 text-[11.5px]" style={{ color: 'var(--text-faint)' }} aria-live="polite">
            {fa ? 'بررسی‌ها ترتیبی هستند؛ نتیجهٔ هر دامنه پس از پایان همان بررسی نمایش داده می‌شود.' : 'Checks run one at a time; each hostname appears as its check completes.'}
          </p>
        )}
        {profileRun.rows.length > 0 && (
          <div className="mt-3 space-y-2">
            {profileRun.rows.map((row) => (
              <div key={row.host} className="rounded-[8px] px-2.5 py-2" style={{ background: 'var(--surface)' }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="m-0 text-[12px] font-semibold" style={{ color: 'var(--text)' }}>{row.name}</p>
                    <p className="m-0 text-[10.5px]" dir="ltr" style={{ color: 'var(--text-faint)', textAlign: fa ? 'right' : 'left' }}>{row.host}</p>
                  </div>
                  <span className="shrink-0 text-[11.5px] font-medium" style={{ color: KIND_TONE[row.kind] || 'var(--text-dim)' }}>
                    {diagnosticLabel(row.kind, fa)}
                  </span>
                </div>
                <p className="mb-0 mt-1 text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                  {fa ? 'اطمینان' : 'Confidence'}: {row.confidence}
                  {row.evidence.durationMs ? ` · ${Math.round(row.evidence.durationMs / 100) / 10}s` : ''}
                </p>
                {(row.evidence.forgedCount > 0 || row.evidence.dnsAsked > 0 || row.evidence.ipReachability !== null || (row.evidence.conflicts && row.evidence.conflicts.length > 0)) && (
                  <p className="mb-0 mt-1 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
                    {row.evidence.forgedCount > 0 && (fa ? `DNS دستکاری‌شده: ${row.evidence.forgedCount}` : `Forged DNS answers: ${row.evidence.forgedCount}`)}
                    {row.evidence.dnsAsked > 0 && (fa
                      ? ` · پاسخ DNS: ${row.evidence.dnsAnswered}/${row.evidence.dnsAsked}`
                      : ` · DNS answers: ${row.evidence.dnsAnswered}/${row.evidence.dnsAsked}`)}
                    {row.evidence.ipReachability === true && (fa ? ' · IP مقصد در دسترس' : ' · Target IP reachable')}
                    {row.evidence.ipReachability === false && (fa ? ' · IP مقصد در دسترس نبود' : ' · Target IP unreachable')}
                    {row.evidence.conflicts && row.evidence.conflicts.length > 0 && (fa
                      ? ` · ابزارهای متداخل: ${row.evidence.conflicts.join(', ')}`
                      : ` · Conflicting tools: ${row.evidence.conflicts.join(', ')}`)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
        {profileRun.error && (
          <p className="mb-0 mt-2 text-[11.5px]" role="status" style={{ color: 'var(--warn)' }}>
            {profileRun.error === 'not_active'
              ? (fa ? 'حفاظت Shroudly فعال نیست؛ ابتدا آن را روشن کنید.' : 'Shroudly protection is not active; turn it on first.')
              : profileRun.error === 'unavailable'
                ? (fa ? 'این قابلیت در نسخهٔ فعلی در دسترس نیست.' : 'This feature is unavailable in this build.')
                : profileRun.error === 'busy'
                  ? (fa ? 'یک تشخیص شبکهٔ دیگر در حال اجراست؛ پس از پایان آن دوباره تلاش کنید.' : 'Another network diagnosis is already running; retry after it completes.')
                  : (fa ? 'یکی از بررسی‌ها کامل نشد؛ نتایج ناقص را سالم تلقی نکنید.' : 'A check did not complete; incomplete results must not be treated as healthy.')}
          </p>
        )}
        {profileRun.done && (
          <div className="mt-3 rounded-[8px] p-2.5" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
            <p className="m-0 text-[12px] font-semibold" style={{ color: KIND_TONE[aggregate.kind] || 'var(--text-dim)' }}>
              {fa ? 'جمع‌بندی پروفایل: ' : 'Profile summary: '}{diagnosticLabel(aggregate.kind, fa)}
            </p>
            <p className="mb-0 mt-1 text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
              {fa
                ? `${aggregate.checked} از ${aggregate.total} دامنه بررسی شد؛ سطح اطمینان تجمیعی: ${aggregate.confidence}.`
                : `${aggregate.checked} of ${aggregate.total} hosts checked; aggregate confidence: ${aggregate.confidence}.`}
            </p>
            <p className="mb-0 mt-2 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-dim)' }}>
              {fa ? serviceProfileGuidance(aggregate.kind).fa : serviceProfileGuidance(aggregate.kind).en}
            </p>
          </div>
        )}
      </details>
    </div>
  );
}
