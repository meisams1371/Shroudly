'use strict';

/* Pure helpers for the local DNS benchmark. Values come from the existing
 * engine testDns() call and are never persisted as application settings. */
function medianLatency(values) {
  const sorted = (Array.isArray(values) ? values : [])
    .filter((value) => typeof value === 'number'
      || (typeof value === 'string' && value.trim() !== ''))
    .map(Number)
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function rankDnsResults(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row && typeof row.median === 'number' && Number.isFinite(row.median)
      && row.median >= 0 && Number.isInteger(row.successes) && row.successes > 0)
    .slice()
    .sort((a, b) => Number(b.successes >= 2) - Number(a.successes >= 2)
      || Number(b.successes) - Number(a.successes)
      || Number(a.median) - Number(b.median)
      || String(a.id || '').localeCompare(String(b.id || '')));
}

function bestDnsResult(rows) {
  const ranked = rankDnsResults(rows);
  return ranked.find((row) => Number(row.successes) >= 2) || ranked[0] || null;
}

module.exports = { medianLatency, rankDnsResults, bestDnsResult };
