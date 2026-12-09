'use strict';

const H = require('./helpers');
const B = require(require('path').join(H.ROOT, 'electron', 'dns-benchmark.js'));
const t = H.suite('dns-benchmark');

(() => {
  t.ok(B.medianLatency([40, 10, 30]) === 30,
    'an odd sample count returns the middle latency');
  t.ok(B.medianLatency([10, 40]) === 25,
    'an even sample count returns the rounded arithmetic median');
  t.ok(B.medianLatency([null, 'bad', -1, 20]) === 20,
    'invalid and negative measurements are excluded');
  t.ok(B.medianLatency([]) === null,
    'no successful measurements have no median');

  const rows = [
    { id: 'slow', median: 80, successes: 2 },
    { id: 'partial-fast', median: 10, successes: 1 },
    { id: 'fast', median: 15, successes: 2 },
    { id: 'failed', median: null, successes: 0 },
    { id: 'null-success', median: null, successes: 2 },
    { id: 'string-success', median: '1', successes: 2 },
    { id: 'invalid', median: -1, successes: 2 },
  ];
  const ranked = B.rankDnsResults(rows);
  t.ok(ranked.map((row) => row.id).join(',') === 'fast,slow,partial-fast',
    'fully successful two-probe results rank ahead of partial one-probe results, then by latency');
  t.ok(B.bestDnsResult(rows).id === 'fast',
    'a fully successful two-probe result is preferred over a single partial win');
  t.ok(B.bestDnsResult([{ id: 'only', median: 7, successes: 1 }]).id === 'only',
    'a partial result is usable only when no fully successful row exists');
  t.ok(B.bestDnsResult([]) === null,
    'an empty benchmark has no recommendation');

  console.log(`dns-benchmark: ${t.count} passed`);
  process.exit(0);
})();
