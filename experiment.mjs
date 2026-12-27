import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import {
  isApiRequestHostAllowed,
  isApiRequestAllowed,
  isApiRequestOriginAllowed,
} from './upstream/request-security.ts';

// Authored expected pairs, not derived from either helper.
// Every Request stays in memory. Nothing calls fetch() or opens a socket.
const local = 'http://localhost:30141';
const own = { host: 'localhost:30141', origin: local, 'sec-fetch-site': 'same-origin' };
const clicked = { host: 'localhost:30141', 'sec-fetch-site': 'cross-site',
  'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-user': '?1' };

export const fixtures = [
  { id: 'same-origin-post', method: 'POST', url: local+'/api/fixture', headers: own, hosts: [], expected: [true,true] },
  { id: 'cross-origin-post', method: 'POST', url: local+'/api/fixture',
    headers: { host: 'localhost:30141', origin: 'https://outside.invalid', 'sec-fetch-site': 'cross-site' },
    hosts: [], expected: [true,false] },
  { id: 'same-site-post', method: 'POST', url: local+'/api/fixture',
    headers: { host: 'localhost:30141', origin: 'http://localhost:30142', 'sec-fetch-site': 'same-site' },
    hosts: [], expected: [true,false] },
  { id: 'origin-port-mismatch', method: 'POST', url: local+'/api/fixture',
    headers: { host: 'localhost:30141', origin: 'http://localhost:30142' }, hosts: [], expected: [true,false] },
  { id: 'no-browser-metadata', method: 'POST', url: local+'/api/fixture',
    headers: { host: 'localhost:30141' }, hosts: [], expected: [true,true] },
  { id: 'missing-host', method: 'POST', url: local+'/api/fixture', headers: {}, hosts: [], expected: [false,false] },
  { id: 'unconfigured-name', method: 'POST', url: 'http://ui.invalid/api/fixture',
    headers: { host: 'ui.invalid', origin: 'http://ui.invalid', 'sec-fetch-site': 'same-origin' },
    hosts: [], expected: [false,false] },
  { id: 'configured-name', method: 'POST', url: 'http://ui.invalid/api/fixture',
    headers: { host: 'ui.invalid', origin: 'http://ui.invalid', 'sec-fetch-site': 'same-origin' },
    hosts: ['ui.invalid'], expected: [true,true] },
  { id: 'configured-name-cross-origin', method: 'POST', url: 'http://ui.invalid/api/fixture',
    headers: { host: 'ui.invalid', origin: 'https://outside.invalid', 'sec-fetch-site': 'cross-site' },
    hosts: ['ui.invalid'], expected: [true,false] },
  { id: 'ip-literal-is-not-client-allowlist', method: 'POST', url: 'http://192.0.2.10/api/fixture',
    headers: { host: '192.0.2.10' }, hosts: ['ui.invalid'], expected: [true,true] },
  { id: 'opaque-origin', method: 'POST', url: local+'/api/fixture',
    headers: { host: 'localhost:30141', origin: 'null' }, hosts: [], expected: [true,false] },
  { id: 'cross-site-generic-get', method: 'GET', url: local+'/api/fixture',
    headers: { host: 'localhost:30141', 'sec-fetch-site': 'cross-site' }, hosts: [], expected: [true,false] },
  { id: 'clicked-export-get', method: 'GET', url: local+'/api/sessions/fixture/export',
    headers: clicked, hosts: [], expected: [true,true] },
  { id: 'export-post-counterfactual', method: 'POST', url: local+'/api/sessions/fixture/export',
    headers: clicked, hosts: [], expected: [true,false] },
  { id: 'clicked-pdf-get', method: 'GET', url: local+'/api/files/fixture.pdf?type=read',
    headers: clicked, hosts: [], expected: [true,true] },
  { id: 'configured-case-normalization', method: 'POST', url: 'http://ui.invalid/api/fixture',
    headers: { host: 'UI.INVALID', origin: 'http://ui.invalid', 'sec-fetch-site': 'same-origin' },
    hosts: ['Ui.Invalid'], expected: [true,true] },
];

export function runFixture(fixture, combined = isApiRequestAllowed) {
  const request = new Request(fixture.url, { method: fixture.method, headers: fixture.headers });
  const before = JSON.stringify(fixture);
  const row = {
    id: fixture.id,
    input: { method: request.method, url: request.url,
      headers: Object.fromEntries(request.headers), configuredHostnames: [...fixture.hosts] },
    expected: { hostOnly: fixture.expected[0], hostAndBrowserOrigin: fixture.expected[1] },
    observed: {
      hostOnly: isApiRequestHostAllowed(request, fixture.hosts),
      hostAndBrowserOrigin: combined(request, fixture.hosts),
      originHelperAlone: isApiRequestOriginAllowed(request),
    },
  };
  assert.equal(JSON.stringify(fixture), before, 'fixture mutated');
  return row;
}

export function assertExpected(rows) {
  for (const row of rows) {
    assert.equal(row.observed.hostOnly, row.expected.hostOnly, row.id+': host-only');
    assert.equal(row.observed.hostAndBrowserOrigin, row.expected.hostAndBrowserOrigin,
      row.id+': host-and-browser-origin');
  }
}

export function makeArtifact() {
  const rows = fixtures.map(f => runFixture(f));
  assertExpected(rows);
  return {
    scope: 'Offline source-helper returns from synthetic Request objects. No browser, server, network, authentication, AI model or route action.',
    sourceCommit: '953695b11ab5c0b2d9a63eaf6378156ba10b3879',
    comparison: {
      hostOnly: 'Actual host helper used as diagnostic ablation; not product default API behavior.',
      hostAndBrowserOrigin: 'Actual combined API helper, including its documented navigation exceptions.',
    },
    fixtureCount: rows.length,
    pairedReturnCount: rows.length * 2,
    diagnosticOriginReturnCount: rows.length,
    counts: {
      hostOnlyTrue: rows.filter(r => r.observed.hostOnly).length,
      combinedTrue: rows.filter(r => r.observed.hostAndBrowserOrigin).length,
      differingPairs: rows.filter(r => r.observed.hostOnly !== r.observed.hostAndBrowserOrigin).length,
    },
    rows,
  };
}

export function serializedArtifact() {
  return JSON.stringify(makeArtifact(), null, 2)+'\n';
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const out = fileURLToPath(new URL('./results.json', import.meta.url));
  writeFileSync(out, serializedArtifact());
  console.log(JSON.stringify(makeArtifact().counts));
}
