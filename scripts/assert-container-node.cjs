// Container policy for the December 2026 Node security release. This does not change npm's engines field.
// Keep the image on Node 22 to preserve linux/arm/v7. A future major upgrade
// must update this policy and verify every published platform deliberately.
'use strict';

const MINIMUM = '22.24.0';
const [MINIMUM_MAJOR, MINIMUM_MINOR, MINIMUM_PATCH] = MINIMUM.split('.').map(Number);

function assertContainerNodeVersion(version) {
  const match = typeof version === 'string' &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  const parts = match && match[0] === version ? match.slice(1).map(Number) : [];
  const [major, minor, patch] = parts;
  if (
    parts.length !== 3 ||
    !parts.every(Number.isSafeInteger) ||
    major !== MINIMUM_MAJOR ||
    minor < MINIMUM_MINOR ||
    (minor === MINIMUM_MINOR && patch < MINIMUM_PATCH)
  ) {
    throw new Error(
      `Container requires a stable Node ${MINIMUM_MAJOR} release >= ${MINIMUM}; got ${String(version)}`
    );
  }
}

module.exports = { assertContainerNodeVersion, MINIMUM };

if (require.main === module) {
  try {
    assertContainerNodeVersion(process.versions.node);
    console.log(
      `Container Node ${process.versions.node} on ${process.platform}/${process.arch}: security floor ${MINIMUM} satisfied`
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
