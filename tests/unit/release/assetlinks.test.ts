// ADR-0002 §5, production/release/google-play-plan.md A3: the Digital Asset Links file that lets the
// Android app open strata.pbbgvault.com without a browser bar. A wrong file shows the bar, so it is checked here.
import { describe, expect, it } from 'vitest';
import { assetLinks, parseFingerprints } from '../../../tools/android/assetlinks';
import twa from '../../../android/twa-manifest.json';

/** A made-up fingerprint: 32 bytes, the shape keytool prints. */
const UPLOAD = 'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89';
const PLAY = '10:32:54:76:98:BA:DC:FE:10:32:54:76:98:BA:DC:FE:10:32:54:76:98:BA:DC:FE:10:32:54:76:98:BA:DC:FE';

describe('assetLinks', () => {
  it('builds one statement that lets the app handle every link on the site', () => {
    // Arrange / Act
    const links = assetLinks('com.pbbgvault.strata', [UPLOAD, PLAY]);
    // Assert
    expect(links).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'com.pbbgvault.strata', sha256_cert_fingerprints: [UPLOAD, PLAY] },
      },
    ]);
  });

  it('accepts fingerprints without colons or in lower case, and writes them the way Android expects', () => {
    const bare = UPLOAD.replace(/:/g, '').toLowerCase();
    expect(assetLinks('com.pbbgvault.strata', [bare])[0].target.sha256_cert_fingerprints).toEqual([UPLOAD]);
  });

  it('lists a fingerprint given twice only once', () => {
    expect(assetLinks('com.pbbgvault.strata', [UPLOAD, UPLOAD.toLowerCase()])[0].target.sha256_cert_fingerprints).toEqual([UPLOAD]);
  });

  it('refuses no fingerprints, because the app would then show a browser bar', () => {
    expect(() => assetLinks('com.pbbgvault.strata', [])).toThrow(/fingerprint/);
  });

  it('refuses a fingerprint that is not 32 bytes, such as a SHA-1 one', () => {
    const sha1 = 'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01';
    expect(() => assetLinks('com.pbbgvault.strata', [sha1])).toThrow(/SHA-256/);
  });

  it('refuses a package name Android would not accept', () => {
    expect(() => assetLinks('strata', [UPLOAD])).toThrow(/package/);
    expect(() => assetLinks('com.pbbgvault.1strata', [UPLOAD])).toThrow(/package/);
  });
});

describe('parseFingerprints', () => {
  it('splits a list on commas, spaces or new lines and drops empty entries', () => {
    expect(parseFingerprints(` ${UPLOAD},\n${PLAY} , `)).toEqual([UPLOAD, PLAY]);
  });

  it('gives an empty list for an unset value', () => {
    expect(parseFingerprints(undefined)).toEqual([]);
  });
});

describe('the Android project', () => {
  it('opens the host the site is deployed to, over the same package name the links name', () => {
    expect(twa.host).toBe('strata.pbbgvault.com');
    expect(() => assetLinks(twa.packageId, [UPLOAD])).not.toThrow();
  });
});
