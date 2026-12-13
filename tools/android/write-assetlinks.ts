/**
 * Writes `dist/.well-known/assetlinks.json` for the Android app (ADR-0002 §5).
 * usage (from the repo root, after `npm run build`):
 *   ANDROID_CERT_SHA256="<upload key SHA-256>,<Play app-signing key SHA-256>" node tools/android/write-assetlinks.ts
 * The package name comes from android/twa-manifest.json. Fingerprints are public (they are in every
 * copy of the app), so they live in a repository variable, not a secret. Exits non-zero if any is missing or malformed.
 * Needs Node 22.18 or newer, which runs TypeScript files directly.
 */
// @ts-expect-error node:fs types are not installed (no @types/node)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { assetLinks, parseFingerprints } from './assetlinks.ts';

declare const process: { env: Record<string, string | undefined> };

const twa = JSON.parse(readFileSync('android/twa-manifest.json', 'utf8')) as { packageId: string };
const links = assetLinks(twa.packageId, parseFingerprints(process.env.ANDROID_CERT_SHA256));
mkdirSync('dist/.well-known', { recursive: true });
writeFileSync('dist/.well-known/assetlinks.json', `${JSON.stringify(links, null, 2)}\n`);
console.log(`dist/.well-known/assetlinks.json: ${twa.packageId}, ${links[0].target.sha256_cert_fingerprints.length} key(s)`);
