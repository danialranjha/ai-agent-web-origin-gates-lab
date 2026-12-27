import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fixtures, runFixture, assertExpected, makeArtifact, serializedArtifact } from './experiment.mjs';
import { isApiRequestHostAllowed } from './upstream/request-security.ts';

const row = id => runFixture(fixtures.find(f => f.id === id));
test('all sixteen authored fixture pairs match, without mutating inputs', () => {
  assert.equal(fixtures.length, 16);
  assertExpected(fixtures.map(f => runFixture(f)));
});
test('cross-origin browser request differs while ordinary same-origin twin survives', () => {
  assert.deepEqual(row('cross-origin-post').observed,
    { hostOnly: true, hostAndBrowserOrigin: false, originHelperAlone: false });
  assert.equal(row('same-origin-post').observed.hostAndBrowserOrigin, true);
});
test('same-site and port mismatch are distinct negative controls', () => {
  for (const id of ['same-site-post','origin-port-mismatch']) {
    assert.equal(row(id).observed.hostOnly, true);
    assert.equal(row(id).observed.hostAndBrowserOrigin, false);
  }
});
test('missing browser metadata is accepted, not authenticated', () => {
  assert.equal(row('no-browser-metadata').observed.hostAndBrowserOrigin, true);
  assert.deepEqual(Object.keys(row('no-browser-metadata').input.headers), ['host']);
});
test('configured name does not override cross-origin rejection', () => {
  assert.equal(row('unconfigured-name').observed.hostOnly, false);
  assert.equal(row('configured-name').observed.hostAndBrowserOrigin, true);
  assert.equal(row('configured-name-cross-origin').observed.hostAndBrowserOrigin, false);
  assert.equal(row('configured-case-normalization').observed.hostAndBrowserOrigin, true);
});
test('narrow configured name list is not an IP allowlist', () => {
  const r = row('ip-literal-is-not-client-allowlist');
  assert.deepEqual(r.input.configuredHostnames, ['ui.invalid']);
  assert.equal(r.observed.hostAndBrowserOrigin, true);
});
test('missing Host is refused by both helpers', () => {
  const r = row('missing-host');
  assert.equal(r.observed.hostOnly, false);
  assert.equal(r.observed.hostAndBrowserOrigin, false);
});
test('documented clicked navigation exceptions differ from ordinary cross-site GET and POST', () => {
  for (const id of ['clicked-export-get','clicked-pdf-get']) {
    const r = row(id);
    assert.equal(r.observed.originHelperAlone, false);
    assert.equal(r.observed.hostAndBrowserOrigin, true);
  }
  for (const id of ['cross-site-generic-get','export-post-counterfactual']) {
    assert.equal(row(id).observed.hostAndBrowserOrigin, false);
  }
});
test('deliberately omitting origin enforcement is detected by the causal oracle', () => {
  const f = fixtures.find(f => f.id === 'cross-origin-post');
  const broken = runFixture(f, isApiRequestHostAllowed);
  assert.equal(broken.observed.hostAndBrowserOrigin, true); // mutated helper executed successfully
  assert.throws(() => assertExpected([broken]), { name: 'AssertionError' });
});
test('deny-everything cannot masquerade as a working intervention', () => {
  const f = fixtures.find(f => f.id === 'same-origin-post');
  const broken = runFixture(f, () => false);
  assert.throws(() => assertExpected([broken]), { name: 'AssertionError' });
});
test('pinned source bytes match recorded provenance and import adaptation reverses exactly', () => {
  const manifest = JSON.parse(readFileSync(new URL('./provenance.json', import.meta.url)));
  for (const entry of manifest.files) {
    const bytes = readFileSync(new URL('./'+entry.path, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.local_sha256);
    const original = entry.path.endsWith('request-security.ts')
      ? Buffer.from(bytes.toString().replace('from "./html-preview-sandbox.ts";', 'from "./html-preview-sandbox";'))
      : bytes;
    assert.equal(createHash('sha256').update(original).digest('hex'), entry.original_sha256);
    const header = Buffer.from('blob '+original.length+'\0');
    assert.equal(createHash('sha1').update(header).update(original).digest('hex'), entry.git_blob);
  }
});
test('run output repeats exactly and agrees with saved evidence', () => {
  const first = serializedArtifact();
  assert.equal(first, serializedArtifact());
  assert.equal(first, readFileSync(new URL('./results.json', import.meta.url),'utf8'));
  assert.deepEqual(makeArtifact().counts, { hostOnlyTrue: 14, combinedTrue: 7, differingPairs: 7 });
});
