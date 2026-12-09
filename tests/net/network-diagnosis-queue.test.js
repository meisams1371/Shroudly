'use strict';

const path = require('path');
const H = require('./helpers');
const { createDiagnosisQueue } = require(path.join(H.ROOT, 'electron', 'network-diagnosis-queue.js'));
const t = H.suite('network-diagnosis-queue');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function main() {
  const queue = createDiagnosisQueue({ maxConcurrent: 1 });
  const gate = deferred();
  let executions = 0;

  const first = queue.run('Example.com', () => {
    executions++;
    return gate.promise;
  });
  const duplicate = queue.run('example.COM', () => {
    executions++;
    return { ok: false, error: 'must_not_run' };
  });

  t.ok(first === duplicate && queue.activeCount === 1,
    'the same hostname shares one in-flight diagnosis');
  await Promise.resolve();
  t.ok(executions === 1,
    'a duplicate request does not start a second set of probes');

  const blocked = await queue.run('another.example', () => {
    executions++;
    return { ok: true };
  });
  t.ok(blocked.error === 'busy' && blocked.retryable === true && executions === 1,
    'a different hostname is refused with a retryable busy response while the slot is occupied');

  gate.resolve({ ok: true, kind: 'clear' });
  const results = await Promise.all([first, duplicate]);
  t.ok(results[0].kind === 'clear' && results[1].kind === 'clear' && queue.activeCount === 0,
    'all duplicate callers receive the same result and the slot is released');

  const next = await queue.run('another.example', () => ({ ok: true, kind: 'tls_filter' }));
  t.ok(next.ok && next.kind === 'tls_filter',
    'a new hostname can run as soon as the previous diagnosis completes');

  const failed = queue.run('failure.example', () => Promise.reject(new Error('expected')));
  await failed.catch(() => null);
  const recovered = await queue.run('failure.example', () => ({ ok: true }));
  t.ok(recovered.ok && queue.activeCount === 0,
    'a rejected diagnosis still releases its slot for later requests');

  const invalid = await queue.run('', () => ({ ok: true }));
  t.ok(invalid.error === 'invalid_request',
    'empty host keys are rejected');

  console.log('network-diagnosis-queue: ' + t.count + ' passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
