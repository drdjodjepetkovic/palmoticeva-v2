import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  checkAccountDeletionEligibility,
  collectVerifiedDeletionEmails,
  evaluatePreverifiedCleanup,
  isPlayReviewerDemoAccount,
  isPlayReviewerDemoEmail,
  isProtectedStaffAccount,
  isProtectedStaffEmail,
  isValidDeletionConfirmation,
  PLAY_REVIEWER_DEMO_EMAIL,
} from '../src/lib/auth/account-deletion-guard.ts';
import {
  isAllowedMagicLinkHost,
  resolveAllowedMagicLinkOrigin,
} from '../src/lib/auth/magic-link-origin.ts';
import { evaluateAndroidTwaSignals } from '../src/lib/auth/twa-detect.ts';
import { validateAiReportPayload } from '../src/lib/ai/report-validation.ts';
import {
  buildCanonicalSharePayload,
  DEFAULT_CANONICAL_APP_URL,
  DEFAULT_GOOGLE_PLAY_URL,
  DEFAULT_SHARE_IMAGE_PATH,
  isGooglePlayStoreLive,
  resolveCanonicalShareUrl,
  shouldShareWithImageFile,
} from '../src/lib/pwa/share-config.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

describe('account-deletion-guard', () => {
  it('protects all four clinic staff/admin emails while identifying Google Play reviewer sandbox separately', () => {
    const protectedList = [
      'djordje007@gmail.com',
      '  DJORDJE007@GMAIL.COM ',
      'ordinacija@palmoticeva.com',
      'Danka@Palmoticeva.com',
      'djordje@palmoticeva.com',
    ];
    for (const email of protectedList) {
      assert.equal(isProtectedStaffEmail(email), true, `Expected ${email} to be protected`);
    }
    // Reviewer account must NOT hide the client delete button (handled via non-destructive server sandbox reset)
    assert.equal(isProtectedStaffEmail(PLAY_REVIEWER_DEMO_EMAIL), false);
    assert.equal(isPlayReviewerDemoEmail('  PLAY-REVIEW@palmoticeva.com '), true);
    assert.equal(isPlayReviewerDemoAccount(['other@example.com', ' Play-Review@palmoticeva.com ']), true);
    assert.equal(isPlayReviewerDemoAccount(['djordje@palmoticeva.com']), false);
    assert.equal(isProtectedStaffEmail('pacijentkinja.test@gmail.com'), false);
    assert.equal(isProtectedStaffEmail(''), false);
    assert.equal(isProtectedStaffEmail(null), false);
  });

  it('blocks deletion when protected email appears only in secondary linkedEmails or role is admin', () => {
    const viaLinked = checkAccountDeletionEligibility({
      uid: 'user_123',
      role: 'verified',
      emails: ['privatni.nalog@gmail.com', 'DANKA@palmoticeva.com'],
      confirmationText: 'OBRIŠI',
    });
    assert.deepEqual(viaLinked, { allowed: false, code: 'PROTECTED_ACCOUNT' });

    const viaAdminRole = checkAccountDeletionEligibility({
      uid: 'admin_999',
      role: 'admin',
      emails: ['other-admin@example.com'],
      confirmationText: 'DELETE',
    });
    assert.deepEqual(viaAdminRole, { allowed: false, code: 'PROTECTED_ACCOUNT' });

    assert.equal(
      isProtectedStaffAccount({ role: 'authenticated', emails: ['ana.test@gmail.com'] }),
      false
    );
  });

  it('rejects missing, empty, or path-traversal UIDs', () => {
    assert.deepEqual(
      checkAccountDeletionEligibility({
        uid: '',
        role: 'authenticated',
        emails: ['ana@example.com'],
        confirmationText: 'OBRIŠI',
      }),
      { allowed: false, code: 'MISSING_UID' }
    );
    assert.deepEqual(
      checkAccountDeletionEligibility({
        uid: 'users/evil',
        role: 'authenticated',
        emails: ['ana@example.com'],
        confirmationText: 'OBRIŠI',
      }),
      { allowed: false, code: 'MISSING_UID' }
    );
  });

  it('enforces explicit typed confirmation token across all supported locales', () => {
    for (const bad of ['', '   ', 'da', 'yes', 'obris', 'delete account', null, undefined, 123]) {
      assert.equal(isValidDeletionConfirmation(bad), false);
    }
    for (const good of ['OBRIŠI', '  obriši ', 'obrisi', 'ОБРИШИ', 'DELETE', 'delete', 'УДАЛИТЬ']) {
      assert.equal(isValidDeletionConfirmation(good), true);
    }

    assert.deepEqual(
      checkAccountDeletionEligibility({
        uid: 'patient_uid_1',
        role: 'verified',
        emails: ['patient@example.com'],
        confirmationText: 'pogresno',
      }),
      { allowed: false, code: 'INVALID_CONFIRMATION' }
    );

    assert.deepEqual(
      checkAccountDeletionEligibility({
        uid: 'patient_uid_1',
        role: 'verified',
        emails: ['patient@example.com'],
        confirmationText: '  OBRIŠI  ',
      }),
      { allowed: true }
    );
  });

  it('collects strictly verified emails for preverified_emails cleanup and blocks unverified/staff/other-uid docs', () => {
    const emails = collectVerifiedDeletionEmails({
      tokenEmail: 'unverified@example.com',
      tokenEmailVerified: false,
      authEmail: '  Ana.Test@Gmail.com ',
      authEmailVerified: true,
      providers: [
        { providerId: 'google.com', email: 'ana.google@gmail.com' },
        { providerId: 'password', email: 'untrusted.pw@example.com' },
      ],
      linkedEmails: ['ana.kartoteka@yahoo.com', 'danka@palmoticeva.com', 'bad/path@example.com'],
    });
    assert.deepEqual(emails.sort(), [
      'ana.google@gmail.com',
      'ana.kartoteka@yahoo.com',
      'ana.test@gmail.com',
    ]);

    // Safe preverified_emails doc owned by uid or unclaimed
    const ownedCleanup = evaluatePreverifiedCleanup(
      {
        claimedByUid: 'uid_ana',
        pendingFiles: [
          { storagePath: 'pending_results/ana/nalaz1.pdf' },
          { storagePath: 'pending_results/../files/other/secret.pdf' },
          { storagePath: 'files/other/secret.pdf' },
        ],
      },
      'uid_ana'
    );
    assert.deepEqual(ownedCleanup, {
      shouldDeleteDoc: true,
      pendingStoragePaths: ['pending_results/ana/nalaz1.pdf'],
    });

    // Must refuse deletion if preverified_emails doc was claimed by a different uid
    const otherOwner = evaluatePreverifiedCleanup({ claimedByUid: 'uid_someone_else' }, 'uid_ana');
    assert.deepEqual(otherOwner, { shouldDeleteDoc: false, pendingStoragePaths: [] });
  });
});

describe('twa-detect', () => {
  it('detects Android TWA via android-app:// referrer, ?source=twa query marker, and cached sessionStorage', () => {
    assert.deepEqual(
      evaluateAndroidTwaSignals({
        referrer: 'android-app://com.palmoticeva.portal.preview',
        search: '',
        cachedSession: null,
      }),
      { isTwa: true, shouldPersistSession: true }
    );

    assert.deepEqual(
      evaluateAndroidTwaSignals({
        referrer: '',
        search: '?source=twa',
        cachedSession: null,
      }),
      { isTwa: true, shouldPersistSession: true }
    );

    assert.deepEqual(
      evaluateAndroidTwaSignals({
        referrer: 'https://palm-plus-apk-preview-103093476920.europe-west4.run.app/se-lat',
        search: '',
        cachedSession: '1',
      }),
      { isTwa: true, shouldPersistSession: false }
    );

    assert.deepEqual(
      evaluateAndroidTwaSignals({
        referrer: 'https://www.google.com/',
        search: '?utm_source=instagram',
        cachedSession: null,
      }),
      { isTwa: false, shouldPersistSession: false }
    );
  });
});

describe('magic-link-origin', () => {
  it('allows production, Firebase Hosting, and isolated palm-plus-apk-preview Cloud Run hosts', () => {
    assert.equal(isAllowedMagicLinkHost('ginekologija.palmoticeva.com'), true);
    assert.equal(isAllowedMagicLinkHost('palmoticeva-portal.firebaseapp.com'), true);
    assert.equal(isAllowedMagicLinkHost('palmoticeva-v2--palmoticeva-portal.europe-west4.hosted.app'), true);
    assert.equal(
      isAllowedMagicLinkHost('palm-plus-apk-preview-103093476920.europe-west4.run.app'),
      true
    );
    assert.equal(
      isAllowedMagicLinkHost('palm-plus-apk-preview-xyz987-ez.a.run.app'),
      true
    );
  });

  it('rejects arbitrary third-party .run.app and external hosts to prevent open redirects', () => {
    assert.equal(isAllowedMagicLinkHost('attacker-service-999999.europe-west4.run.app'), false);
    assert.equal(isAllowedMagicLinkHost('evil-palmoticeva.com'), false);
    assert.equal(isAllowedMagicLinkHost(''), false);
  });

  it('resolves HTTPS preview origin from Origin or X-Forwarded-Host and falls back safely on untrusted input', () => {
    const defaultOrigin = 'https://ginekologija.palmoticeva.com';

    assert.equal(
      resolveAllowedMagicLinkOrigin({
        originHeader: 'https://palm-plus-apk-preview-103093476920.europe-west4.run.app',
        requestUrl: 'http://0.0.0.0:8080/api/auth/send-magic-link',
        defaultOrigin,
      }),
      'https://palm-plus-apk-preview-103093476920.europe-west4.run.app'
    );

    assert.equal(
      resolveAllowedMagicLinkOrigin({
        originHeader: null,
        forwardedHost: 'palm-plus-apk-preview-103093476920.europe-west4.run.app',
        forwardedProto: 'https',
        requestUrl: 'http://0.0.0.0:8080/api/auth/send-magic-link',
        defaultOrigin,
      }),
      'https://palm-plus-apk-preview-103093476920.europe-west4.run.app'
    );

    // Reject plain HTTP on remote host
    assert.equal(
      resolveAllowedMagicLinkOrigin({
        originHeader: 'http://ginekologija.palmoticeva.com',
        requestUrl: 'http://ginekologija.palmoticeva.com/api/auth/send-magic-link',
        defaultOrigin,
      }),
      defaultOrigin
    );

    // Reject attacker origin
    assert.equal(
      resolveAllowedMagicLinkOrigin({
        originHeader: 'https://phishing.example.org',
        requestUrl: 'https://phishing.example.org/api/auth/send-magic-link',
        defaultOrigin,
      }),
      defaultOrigin
    );
  });
});

describe('validateAiReportPayload', () => {
  it('rejects empty, missing, or oversized AI responses and comments', () => {
    assert.equal(validateAiReportPayload(null).ok, false);
    assert.equal(validateAiReportPayload({ aiResponse: '   ' }).ok, false);
    assert.equal(
      validateAiReportPayload({ aiResponse: 'x'.repeat(8001), language: 'se-lat' }).ok,
      false
    );
    assert.equal(
      validateAiReportPayload({
        aiResponse: 'Valid answer',
        comment: 'c'.repeat(501),
      }).ok,
      false
    );
    assert.equal(
      validateAiReportPayload({
        aiResponse: 'Valid answer',
        category: 'unknown_cat',
      }).ok,
      false
    );
  });

  it('normalizes valid guest and member AI report payloads cleanly', () => {
    const res = validateAiReportPayload({
      question: '  Koliko košta pregled?  ',
      aiResponse: '  Ginekološki pregled košta...  ',
      language: 'se-lat',
      category: 'inaccurate',
      comment: '  Cena je drugačija u cenovniku  ',
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.question, 'Koliko košta pregled?');
      assert.equal(res.data.aiResponse, 'Ginekološki pregled košta...');
      assert.equal(res.data.category, 'inaccurate');
      assert.equal(res.data.comment, 'Cena je drugačija u cenovniku');
    }
  });
});

describe('PWA / Android TWA static assets & manifest compliance', () => {
  it('validates manifest.json naming, standalone display, and separated any vs maskable icons', () => {
    const manifestPath = path.join(ROOT_DIR, 'public', 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    assert.equal(manifest.name, 'Palm +: Ordinacija Palmotićeva');
    assert.equal(manifest.name.length, 30);
    assert.equal(manifest.short_name, 'Palm +');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.theme_color, '#003561');
    assert.equal(manifest.background_color, '#003561');
    assert.equal(manifest.prefer_related_applications, false);
    assert.equal(Array.isArray(manifest.related_applications), true);
    const relatedIds = manifest.related_applications.map((r: { id: string }) => r.id);
    assert.equal(relatedIds.includes('com.palmoticeva.portal'), true);
    assert.equal(relatedIds.includes('com.palmoticeva.portal.preview'), true);

    const purposes = manifest.icons.map((i: { purpose: string }) => i.purpose);
    assert.equal(purposes.includes('any maskable'), false, 'Must not combine "any maskable"');
    assert.equal(purposes.includes('any'), true);
    assert.equal(purposes.includes('maskable'), true);
    assert.equal(purposes.includes('monochrome'), true);

    for (const icon of manifest.icons) {
      const diskPath = path.join(ROOT_DIR, 'public', icon.src.replace(/^\//, ''));
      assert.equal(fs.existsSync(diskPath), true, `Missing icon on disk: ${icon.src}`);

      // Verify PNG header & exact width/height in IHDR chunk
      const buf = fs.readFileSync(diskPath);
      assert.equal(buf[0], 0x89);
      assert.equal(buf.toString('ascii', 1, 4), 'PNG');
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      assert.equal(`${width}x${height}`, icon.sizes, `Dimension mismatch on ${icon.src}`);
    }
  });

  it('validates .well-known/assetlinks.json contains real SHA-256 fingerprint for preview & prod packages', () => {
    const assetLinksPath = path.join(ROOT_DIR, 'public', '.well-known', 'assetlinks.json');
    const entries = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'));
    assert.equal(Array.isArray(entries) && entries.length >= 1, true);

    const sha256Regex = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
    const packages = new Set<string>();
    for (const item of entries) {
      assert.equal(item.relation.includes('delegate_permission/common.handle_all_urls'), true);
      assert.equal(item.target.namespace, 'android_app');
      packages.add(item.target.package_name);
      for (const fp of item.target.sha256_cert_fingerprints) {
        assert.match(fp, sha256Regex);
      }
    }
    assert.equal(packages.has('com.palmoticeva.portal.preview'), true);
    assert.equal(packages.has('com.palmoticeva.portal'), true);

    const prodEntry = entries.find(
      (e: { target: { package_name: string } }) => e.target.package_name === 'com.palmoticeva.portal'
    );
    assert.equal(
      prodEntry.target.sha256_cert_fingerprints.includes(
        '8D:D0:06:E1:40:21:64:C0:F4:79:8B:6B:19:76:01:91:51:18:7A:A6:32:FC:88:81:80:69:A3:A2:3D:B9:9E:45'
      ),
      true,
      'Must include official Google Play App Signing SHA-256'
    );
    assert.equal(
      prodEntry.target.sha256_cert_fingerprints.includes(
        'FC:A1:46:6D:95:0A:DA:4E:2A:5C:EF:87:29:91:89:C5:5C:BC:F5:F2:6D:F2:C1:20:F5:15:62:45:C7:87:5C:64'
      ),
      true,
      'Must include local Upload Key SHA-256'
    );
  });

  it('validates offline.html and sw.js offline navigation fallback', () => {
    const offlineHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'offline.html'), 'utf8');
    assert.equal(offlineHtml.includes('#003561'), true);
    assert.equal(offlineHtml.includes('"se-lat"'), true);
    assert.equal(offlineHtml.includes('"se"'), true);
    assert.equal(offlineHtml.includes('"en"'), true);
    assert.equal(offlineHtml.includes('"ru"'), true);
    assert.equal(offlineHtml.includes('window.location.pathname'), true);
    // Must not depend on external network stylesheets, scripts, or images
    assert.equal(/<(?:link|script|img)\b[^>]*(?:href|src)=["']https?:\/\//i.test(offlineHtml), false);

    const swJs = fs.readFileSync(path.join(ROOT_DIR, 'public', 'sw.js'), 'utf8');
    assert.equal(swJs.includes("'palm-plus-sw-v3'"), true);
    assert.equal(swJs.includes("'/offline.html'"), true);
    assert.equal(swJs.includes("request.mode !== 'navigate'"), true);
    assert.equal(swJs.includes("pathname.startsWith('/__/')"), true);
    assert.equal(swJs.includes("pathname.startsWith('/api/')"), true);
  });
});

describe('share-config ("Preporuči prijateljici" & Google Play live flag)', () => {
  it('never leaks internal .run.app, .hosted.app, or localhost origins in shared URLs', () => {
    assert.equal(
      resolveCanonicalShareUrl('https://palm-plus-apk-preview-103093476920.europe-west4.run.app'),
      DEFAULT_CANONICAL_APP_URL
    );
    assert.equal(
      resolveCanonicalShareUrl('https://palmoticeva-v2--palmoticeva-portal.europe-west4.hosted.app'),
      DEFAULT_CANONICAL_APP_URL
    );
    assert.equal(resolveCanonicalShareUrl('http://localhost:3000'), DEFAULT_CANONICAL_APP_URL);
    assert.equal(
      resolveCanonicalShareUrl('https://ginekologija.palmoticeva.com/se-lat'),
      'https://ginekologija.palmoticeva.com'
    );
  });

  it('omits Play Store link before launch (googlePlayLive=false) and includes both Android + iPhone links once live', () => {
    assert.equal(isGooglePlayStoreLive(undefined), false);
    assert.equal(isGooglePlayStoreLive('false'), false);
    assert.equal(isGooglePlayStoreLive('true'), true);
    assert.equal(isGooglePlayStoreLive('1'), true);

    const preLaunch = buildCanonicalSharePayload({
      title: 'Palm +: Ordinacija Palmotićeva',
      baseText: 'Preporučujem ti Palm + aplikaciju.',
      googlePlayLive: false,
    });
    assert.equal(preLaunch.url, 'https://ginekologija.palmoticeva.com');
    assert.equal(preLaunch.text.includes('play.google.com'), false);
    assert.equal(
      preLaunch.clipboardText,
      'Preporučujem ti Palm + aplikaciju.\nhttps://ginekologija.palmoticeva.com'
    );

    const postLaunch = buildCanonicalSharePayload({
      title: 'Palm +: Ordinacija Palmotićeva',
      baseText: 'Preporučujem ti Palm + aplikaciju.',
      playStoreLabel: 'Android (Google Play):',
      webLabel: 'iPhone i web:',
      googlePlayLive: true,
    });
    assert.equal(postLaunch.url, 'https://ginekologija.palmoticeva.com');
    assert.equal(postLaunch.text.includes(DEFAULT_GOOGLE_PLAY_URL), true);
    assert.equal(postLaunch.clipboardText.includes(DEFAULT_GOOGLE_PLAY_URL), true);
    assert.equal(postLaunch.clipboardText.includes('https://ginekologija.palmoticeva.com'), true);

    // First URL in smartLinkShareText & clipboardText must be /preuzmi so WhatsApp renders our 1200x630 Google Play card
    const firstUrlMatch = postLaunch.smartLinkShareText.match(/https?:\/\/\S+/);
    assert.equal(firstUrlMatch?.[0], 'https://ginekologija.palmoticeva.com/preuzmi');
    assert.equal(postLaunch.fileCaptionText.includes(DEFAULT_GOOGLE_PLAY_URL), true);
    assert.equal(postLaunch.fileCaptionText.includes('https://ginekologija.palmoticeva.com'), true);
  });

  it('enables photo file+caption sharing strictly on Android and keeps share/OG images well under WhatsApp 600KB limit', () => {
    assert.equal(
      shouldShareWithImageFile(
        'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36'
      ),
      true
    );
    assert.equal(
      shouldShareWithImageFile(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
      ),
      false
    );
    assert.equal(shouldShareWithImageFile('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
    assert.equal(shouldShareWithImageFile(''), false);

    const sqImgPath = path.join(ROOT_DIR, 'public', DEFAULT_SHARE_IMAGE_PATH.replace(/^\//, ''));
    const ogImgPath = path.join(ROOT_DIR, 'public', 'images', 'palm-plus-og-1200x630.jpg');
    assert.equal(fs.existsSync(sqImgPath), true);
    assert.equal(fs.existsSync(ogImgPath), true);
    assert.equal(fs.statSync(sqImgPath).size < 300 * 1024, true, 'Square share JPG must stay under 300 KB');
    assert.equal(fs.statSync(ogImgPath).size < 300 * 1024, true, 'OG 1200x630 JPG must stay under 300 KB');
  });
});
