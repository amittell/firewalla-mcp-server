'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { assertContainerNodeVersion, MINIMUM } = require('./assert-container-node.cjs');

for (const version of ['22.24.0', '22.24.1', '22.25.0']) {
  test(`accept patched Node 22 ${version}`, () => {
    assert.doesNotThrow(() => assertContainerNodeVersion(version));
  });
}

// The current pin and the November security release are both below the December floor.
// Later major versions need an explicit container/platform policy change;
// package compatibility tests remain free to run on Node 20 and 24.
for (const version of [
  '22.23.4', '22.23.5', '22.22.99', '20.19.0', '24.22.1', '26.12.1',
  'v22.24.0', '22.24.0-rc.1', '22.024.0', '22.24.0junk',
  '22.24.0\n', '22.24', '', null, undefined, 22,
  '22.9007199254740992.0',
]) {
  test(`reject runtime ${JSON.stringify(version)}`, () => {
    assert.throws(
      () => assertContainerNodeVersion(version),
      /Container requires a stable Node 22 release >= 22\.24\.0/
    );
  });
}

test('both container stages pin the same digest at the security floor', () => {
  const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'Dockerfile'), 'utf8');
  const stages = [...dockerfile.matchAll(/^FROM\s+(\S+)\s+AS\s+(builder|production)\s*$/gm)];
  assert.deepEqual(stages.map(([, , stage]) => stage), ['builder', 'production']);
  const [[, builder], [, production]] = stages;
  assert.equal(builder, production);
  const pin = /^node:([0-9.]+)-alpine[0-9.]+@sha256:[a-f0-9]{64}$/.exec(builder);
  assert.ok(pin, 'base must pin an explicit Alpine variant at a full index digest');
  assert.equal(pin[1], MINIMUM);
});
