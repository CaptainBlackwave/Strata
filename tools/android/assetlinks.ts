/**
 * The Digital Asset Links file (`/.well-known/assetlinks.json`) for the Trusted Web Activity
 * (ADR-0002 §5, production/release/google-play-plan.md A3). It tells Chrome that the Android app
 * signed with these keys may open the site full screen. Pure: no file or network access, so it is
 * unit-tested in `tests/unit/release/assetlinks.test.ts`. `write-assetlinks.ts` writes it at deploy time.
 */

/** One Digital Asset Links statement for an Android app. */
export interface AssetLink {
  relation: string[];
  target: { namespace: 'android_app'; package_name: string; sha256_cert_fingerprints: string[] };
}

/** An Android application id: two or more dot-separated parts, each starting with a letter. */
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

/**
 * A SHA-256 certificate fingerprint written as Android expects: 32 upper-case hex bytes joined by
 * colons. Accepts colons or none, any case. Throws on anything that is not 32 bytes.
 * Example: `normaliseFingerprint('ab'.repeat(32))` gives `'AB:AB:…:AB'`.
 */
export function normaliseFingerprint(raw: string): string {
  const hex = raw.replace(/:/g, '').toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hex)) {
    throw new Error(`Not a SHA-256 certificate fingerprint (32 bytes): "${raw}"`);
  }
  return hex.match(/../g)!.join(':');
}

/**
 * The statements for `packageName` signed by any of `fingerprints` (the upload key and Play's
 * app-signing key). Duplicates are dropped. Throws on a bad package name or no fingerprints, because
 * either would ship a file that silently shows a browser bar in the app.
 * Example: `assetLinks('com.pbbgvault.strata', [uploadSha256, playSha256])`.
 */
export function assetLinks(packageName: string, fingerprints: readonly string[]): AssetLink[] {
  if (!PACKAGE.test(packageName)) throw new Error(`Not an Android package name: "${packageName}"`);
  const prints = [...new Set(fingerprints.map(normaliseFingerprint))];
  if (prints.length === 0) throw new Error('No certificate fingerprint given: the app would open with a browser bar');
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: packageName, sha256_cert_fingerprints: prints },
    },
  ];
}

/** Splits a list of fingerprints on commas and white space, as kept in one CI variable. `undefined` gives `[]`. */
export function parseFingerprints(value: string | undefined): string[] {
  return (value ?? '').split(/[\s,]+/).filter((s) => s.length > 0);
}
