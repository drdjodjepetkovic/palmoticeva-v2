import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildLanguageSwitchUrl,
  normalizeActiveLanguage,
  resolveCyrillicRedirectPath,
} from '../src/lib/i18n/normalize-lang.ts';
import {
  appendTranscriptToInput,
  MAX_VOICE_QUESTION_CHARS,
  normalizeGeminiAudioMimeType,
  parseGeminiTranscriptionOutput,
  resolveAudioMimeType,
} from '../src/lib/ai/voice-utils.ts';
import {
  addOneCalendarYearBelgrade,
  computePapaReminderMeta,
  parseDateKeyToLocalNoon,
  resolveReminderOffsets,
} from '../src/lib/cycle-utils.ts';
import {
  buildLocalizedSeoMeta,
  isIndexableAppPath,
} from '../src/lib/seo/app-metadata.ts';
import {
  isAllowedMagicLinkHost,
  isAllowedSendEmailOrigin,
} from '../src/lib/auth/magic-link-origin.ts';
import { isPlayReviewerDemoSubmission } from '../src/lib/auth/account-deletion-guard.ts';
import {
  reconcileResultBadgeAfterDelete,
  reconcileResultNotesAfterDelete,
  validateSafePatientResultTarget,
} from '../src/lib/results/result-utils.ts';
import { validateAiReportPayload } from '../src/lib/ai/report-validation.ts';
import { defaultArticlesData } from '../src/lib/data/content/articles.ts';
import { getAllCategoriesForSlug } from '../src/lib/categories.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const TWA_MANIFEST_PATH =
  'C:\\Users\\djord\\nastavak\\palm-plus-android-signing\\twa-production-project\\twa-manifest.json';

describe('normalize-lang (Cyrillic retirement & query preservation — Bug #12)', () => {
  it('maps legacy Cyrillic ("se") and unknown values to Serbian Latin ("se-lat")', () => {
    assert.equal(normalizeActiveLanguage('se'), 'se-lat');
    assert.equal(normalizeActiveLanguage('SE'), 'se-lat');
    assert.equal(normalizeActiveLanguage('se-lat'), 'se-lat');
    assert.equal(normalizeActiveLanguage('en'), 'en');
    assert.equal(normalizeActiveLanguage('RU'), 'ru');
    assert.equal(normalizeActiveLanguage(''), 'se-lat');
    assert.equal(normalizeActiveLanguage(null), 'se-lat');
    assert.equal(normalizeActiveLanguage('de'), 'se-lat');
  });

  it('redirects /se and /se/* to /se-lat while leaving /se-lat and other paths untouched', () => {
    assert.equal(resolveCyrillicRedirectPath('/se'), '/se-lat');
    assert.equal(resolveCyrillicRedirectPath('/se/pricelist'), '/se-lat/pricelist');
    assert.equal(
      resolveCyrillicRedirectPath('/se/appointments', '?usluga=Labioplastika&date=2026-12-24'),
      '/se-lat/appointments?usluga=Labioplastika&date=2026-12-24'
    );
    assert.equal(resolveCyrillicRedirectPath('/se-lat'), null);
    assert.equal(resolveCyrillicRedirectPath('/se-lat/pricelist'), null);
    assert.equal(resolveCyrillicRedirectPath('/services'), null);
    assert.equal(resolveCyrillicRedirectPath('/en/pricelist'), null);
  });

  it('preserves query parameters (?usluga=..., ?date=..., Base64 padding) on language switch', () => {
    assert.equal(
      buildLanguageSwitchUrl('/se-lat/appointments', '?usluga=Labioplastika&date=2026-12-24', 'en'),
      '/en/appointments?usluga=Labioplastika&date=2026-12-24'
    );
    assert.equal(
      buildLanguageSwitchUrl('/en/appointments', '?token=abc123==&source=twa', 'ru'),
      '/ru/appointments?token=abc123%3D%3D&source=twa'
    );
    assert.equal(
      buildLanguageSwitchUrl('/se/pricelist', '?', 'se'),
      '/se-lat/pricelist'
    );
    assert.equal(buildLanguageSwitchUrl('/', '', 'en'), '/en');
  });
});

describe('voice-utils (iPhone PWA MediaRecorder + Gemini transcription — Paket A / Bug #1)', () => {
  it('strips codec parameters and normalizes iOS/Android audio MIME types for Gemini inlineData', () => {
    assert.equal(normalizeGeminiAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeGeminiAudioMimeType('audio/mp4; codecs="mp4a.40.2"'), 'audio/mp4');
    assert.equal(normalizeGeminiAudioMimeType('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeGeminiAudioMimeType('audio/mp4a-latm'), 'audio/mp4');
    assert.equal(normalizeGeminiAudioMimeType('audio/mp3'), 'audio/mpeg');
    assert.equal(normalizeGeminiAudioMimeType('application/pdf'), null);
    assert.equal(normalizeGeminiAudioMimeType('text/html'), null);
    assert.equal(normalizeGeminiAudioMimeType(''), null);
    assert.equal(normalizeGeminiAudioMimeType(null), null);
  });

  it('falls back to container magic bytes when iOS Blob.type is empty or generic', () => {
    // WebM EBML magic header
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(resolveAudioMimeType(webmBytes, ''), 'audio/webm');

    // MP4/M4A ISO BMFF 'ftyp' at offset 4..7
    const mp4Bytes = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    assert.equal(resolveAudioMimeType(mp4Bytes, 'application/octet-stream'), 'audio/mp4');

    // OggS
    const oggBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0, 0, 0, 0, 0]);
    assert.equal(resolveAudioMimeType(oggBytes, undefined), 'audio/ogg');

    // Non-audio bytes must return null
    const badBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]);
    assert.equal(resolveAudioMimeType(badBytes, ''), null);
  });

  it('parses JSON and fenced transcription outputs and rejects silence/noise markers', () => {
    assert.equal(
      parseGeminiTranscriptionOutput('{"transcript": "Koliko košta histeroskopija?"}'),
      'Koliko košta histeroskopija?'
    );
    assert.equal(
      parseGeminiTranscriptionOutput('```json\n{"transcript": "  PAPA test i kolposkopija  ",}\n```'),
      'PAPA test i kolposkopija'
    );
    assert.equal(parseGeminiTranscriptionOutput('{"transcript": "[silence]"}'), '');
    assert.equal(parseGeminiTranscriptionOutput('{"transcript": "   "}'), '');
    assert.equal(
      parseGeminiTranscriptionOutput(`{"transcript": "${'a'.repeat(1500)}"}`).length,
      MAX_VOICE_QUESTION_CHARS
    );
  });

  it('appends transcribed speech into input field for review without overwriting existing text', () => {
    assert.equal(appendTranscriptToInput('', '  Kada mogu zakazati kolposkopiju? '), 'Kada mogu zakazati kolposkopiju?');
    assert.equal(
      appendTranscriptToInput('Imam pitanje:', 'koliko košta labioplastika?'),
      'Imam pitanje: koliko košta labioplastika?'
    );
    assert.equal(appendTranscriptToInput('Postojeći tekst', '   '), 'Postojeći tekst');
  });
});

describe('cycle-utils (Bug #3 cron default daysBefore & Bug #13 Belgrade PAPA math)', () => {
  it('defaults fertileWindow and ovulation reminders to 1 day before (matching UI) while respecting explicit 0', () => {
    const defaults = resolveReminderOffsets(undefined);
    assert.equal(defaults.nextPeriodDaysBefore, 3);
    assert.equal(defaults.fertileDaysBefore, 1);
    assert.equal(defaults.ovulationDaysBefore, 1);

    const explicitZero = resolveReminderOffsets({
      nextPeriod: { enabled: true, daysBefore: 0 },
      fertileWindow: { enabled: true, daysBefore: 0 },
      ovulation: { enabled: false, daysBefore: 0 },
    });
    assert.equal(explicitZero.nextPeriodDaysBefore, 0);
    assert.equal(explicitZero.fertileDaysBefore, 0);
    assert.equal(explicitZero.ovulationDaysBefore, 0);
    assert.equal(explicitZero.ovulationEnabled, false);

    const clamped = resolveReminderOffsets({
      fertileWindow: { enabled: true, daysBefore: 42 },
      ovulation: { enabled: true, daysBefore: -5 },
    });
    assert.equal(clamped.fertileDaysBefore, 7);
    assert.equal(clamped.ovulationDaysBefore, 0);
  });

  it('computes Belgrade PAPA due dates accurately across leap years and 30-day threshold', () => {
    const leapPapa = parseDateKeyToLocalNoon('2024-02-29');
    const { dueDateKey } = addOneCalendarYearBelgrade(leapPapa);
    assert.equal(dueDateKey, '2025-02-28');

    const lastPapa = parseDateKeyToLocalNoon('2026-01-15');
    const dueSoonToday = parseDateKeyToLocalNoon('2026-12-20'); // 26 days until 2027-01-15
    const metaSoon = computePapaReminderMeta(lastPapa, dueSoonToday);
    assert.equal(metaSoon.dueDateKey, '2027-01-15');
    assert.equal(metaSoon.nextDayKey, '2027-01-16');
    assert.equal(metaSoon.daysUntilDue, 26);
    assert.equal(metaSoon.isDueSoon, true);

    const notYetToday = parseDateKeyToLocalNoon('2026-06-15');
    const metaNotYet = computePapaReminderMeta(lastPapa, notYetToday);
    assert.equal(metaNotYet.isDueSoon, false);
    assert.equal(metaNotYet.monthsRemaining, 7);
  });
});

describe('app-metadata (Bug #9 localized SEO titles, descriptions & hreflang)', () => {
  it('generates English and Russian metadata + hreflang alternates for indexable routes', () => {
    const enMeta = buildLocalizedSeoMeta({
      pathname: '/en/menstrual-calendar',
      language: 'en',
      siteUrl: 'https://ginekologija.palmoticeva.com',
      isPreview: false,
      yearsOfExperience: 28,
    });
    assert.equal(enMeta.htmlLang, 'en');
    assert.equal(enMeta.ogLocale, 'en_US');
    assert.equal(enMeta.shouldIndex, true);
    assert.equal(enMeta.title.includes('Menstrual Cycle Calendar'), true);
    assert.equal(enMeta.description.includes('Palmotićeva Gynecology Clinic'), true);
    assert.equal(
      enMeta.alternates['sr-Latn'],
      'https://ginekologija.palmoticeva.com/se-lat/menstrual-calendar'
    );
    assert.equal(
      enMeta.alternates.en,
      'https://ginekologija.palmoticeva.com/en/menstrual-calendar'
    );
    assert.equal(
      enMeta.alternates.ru,
      'https://ginekologija.palmoticeva.com/ru/menstrual-calendar'
    );

    const ruMeta = buildLocalizedSeoMeta({
      pathname: '/ru',
      language: 'ru',
      siteUrl: 'https://ginekologija.palmoticeva.com',
      isPreview: false,
      yearsOfExperience: 28,
    });
    assert.equal(ruMeta.htmlLang, 'ru');
    assert.equal(ruMeta.ogLocale, 'ru_RU');
    assert.equal(ruMeta.shouldIndex, true);
    assert.equal(ruMeta.title.includes('Клиника «Палмотичева»'), true);
  });

  it('marks /se, private routes, and preview environments as noindex', () => {
    assert.equal(isIndexableAppPath('/se', false), false);
    assert.equal(isIndexableAppPath('/se/menstrual-calendar', false), false);
    assert.equal(isIndexableAppPath('/en/my-profile/results', false), false);
    assert.equal(isIndexableAppPath('/se-lat', true), false);

    const seMeta = buildLocalizedSeoMeta({
      pathname: '/se/menstrual-calendar',
      language: 'se',
    });
    assert.equal(seMeta.shouldIndex, false);
    assert.equal(seMeta.htmlLang, 'sr-Latn');
  });
});

describe('isAllowedSendEmailOrigin (Bug #11 /api/send-email origin guard)', () => {
  it('allows production, palmoticeva-portal App Hosting backends, and Cloud Run APK previews', () => {
    assert.equal(isAllowedSendEmailOrigin(null), true);
    assert.equal(isAllowedSendEmailOrigin('https://ginekologija.palmoticeva.com'), true);
    assert.equal(
      isAllowedSendEmailOrigin('https://palmoticeva-v2--palmoticeva-portal.europe-west4.hosted.app'),
      true
    );
    assert.equal(
      isAllowedSendEmailOrigin('https://palmoticeva-v2-1--palmoticeva-portal.europe-west4.hosted.app'),
      true
    );
    assert.equal(
      isAllowedSendEmailOrigin('https://developmentnovi--palmoticeva-portal.europe-west4.hosted.app'),
      true
    );
    assert.equal(
      isAllowedSendEmailOrigin('https://palm-plus-apk-preview-103093476920.europe-west4.run.app'),
      true
    );
    assert.equal(isAllowedSendEmailOrigin('http://localhost:3000'), true);
  });

  it('rejects third-party .hosted.app, third-party .run.app, opaque "null", plain HTTP remote origins, and invalid strings', () => {
    assert.equal(
      isAllowedSendEmailOrigin('https://evil--attacker-project.europe-west4.hosted.app'),
      false
    );
    assert.equal(
      isAllowedMagicLinkHost('evil--attacker-project.europe-west4.hosted.app'),
      false
    );
    assert.equal(
      isAllowedMagicLinkHost('palmoticeva-v2--palmoticeva-portal.europe-west4.hosted.app'),
      true
    );
    assert.equal(
      isAllowedSendEmailOrigin('https://attacker-service-12345.europe-west4.run.app'),
      false
    );
    assert.equal(isAllowedSendEmailOrigin('null'), false);
    assert.equal(isAllowedSendEmailOrigin('data:text/html,hello'), false);
    assert.equal(isAllowedSendEmailOrigin('http://ginekologija.palmoticeva.com'), false);
    assert.equal(isAllowedSendEmailOrigin('not-a-valid-url'), false);
  });

  it('sandboxes Google Play reviewer demo submissions without blocking real patients', () => {
    // Google Play reviewer / Pre-launch bot submissions
    assert.equal(
      isPlayReviewerDemoSubmission({
        name: 'Ana Petrović (Demo)',
        email: 'play-review@palmoticeva.com',
        phone: '+381600000000',
      }),
      true
    );
    assert.equal(
      isPlayReviewerDemoSubmission({
        name: 'Play Tester',
        email: '  PLAY-REVIEW@palmoticeva.com ',
        phone: '+1 650 555 0100',
      }),
      true
    );
    assert.equal(
      isPlayReviewerDemoSubmission({
        name: 'Ana Petrović (Demo)',
        email: 'firebase-test-lab@example.com',
        phone: '+381 60 0000000',
      }),
      true
    );

    // Real patients (even a real patient named Ana Petrović!) must NEVER be blocked
    assert.equal(
      isPlayReviewerDemoSubmission({
        name: 'Ana Petrović',
        email: 'ana.petrovic.real@gmail.com',
        phone: '+381641234567',
      }),
      false
    );
    assert.equal(
      isPlayReviewerDemoSubmission({
        name: 'Natasa Mirosavljevic',
        email: 'natasamirosavljevic1@gmail.com',
        phone: '+46762085558',
      }),
      false
    );

    const routeSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src', 'app', 'api', 'send-email', 'route.ts'),
      'utf8'
    );
    assert.equal(routeSrc.includes('isPlayReviewerDemoSubmission(sanitizedPayload)'), true);
  });
});

describe('result-utils & storage.rules (Bug #6 safe PDF deletion & staff email parity)', () => {
  it('blocks path traversal and malformed targets in validateSafePatientResultTarget', () => {
    assert.equal(validateSafePatientResultTarget('uid_123', 'nalaz_papa.pdf').ok, true);
    assert.equal(validateSafePatientResultTarget('', 'nalaz.pdf').ok, false);
    assert.equal(validateSafePatientResultTarget('uid/../other', 'nalaz.pdf').ok, false);
    assert.equal(validateSafePatientResultTarget('uid_123', '../other/secret.pdf').ok, false);
    assert.equal(validateSafePatientResultTarget('uid_123', 'sub/nalaz.pdf').ok, false);
    assert.equal(validateSafePatientResultTarget('uid_123', '..').ok, false);
  });

  it('clears stale unreadResultsCount badge when deleting unread PDFs', () => {
    // Patient had 1 unread file and it gets deleted -> unreadResultsCount becomes 0
    const resZero = reconcileResultBadgeAfterDelete({
      deletedFileName: 'wrong_upload.pdf',
      remainingStorageFileNames: [],
      existingSeenResults: [],
    });
    assert.deepEqual(resZero, {
      nextSeenResults: [],
      nextUnreadResultsCount: 0,
    });

    // Patient had 2 seen + 1 unseen; unseen is deleted -> unread becomes 0, 2 seen preserved
    const resSeenKept = reconcileResultBadgeAfterDelete({
      deletedFileName: 'unseen_mistake.pdf',
      remainingStorageFileNames: ['papa_1.pdf', 'uz_2.pdf'],
      existingSeenResults: ['papa_1.pdf', 'uz_2.pdf', 'old_deleted.pdf'],
    });
    assert.deepEqual(resSeenKept, {
      nextSeenResults: ['papa_1.pdf', 'uz_2.pdf'],
      nextUnreadResultsCount: 0,
    });

    // Patient had 1 seen + 2 unseen; 1 seen is deleted -> unread stays 2
    const resTwoUnseen = reconcileResultBadgeAfterDelete({
      deletedFileName: 'seen.pdf',
      remainingStorageFileNames: ['unseen_a.pdf', 'unseen_b.pdf'],
      existingSeenResults: ['seen.pdf'],
    });
    assert.deepEqual(resTwoUnseen, {
      nextSeenResults: [],
      nextUnreadResultsCount: 2,
    });
  });

  it('deletes orphaned single-PDF resultNotes and strips deleted filenames from multi-PDF visit packages', () => {
    const reconciled = reconcileResultNotesAfterDelete(
      [
        { id: 'note_single_deleted', fileNames: ['wrong_upload.pdf'] },
        { id: 'note_visit_pkg', fileNames: ['wrong_upload.pdf', 'valid_uz.pdf'] },
        { id: 'note_other', fileNames: ['papa_2026.pdf'] },
      ],
      'wrong_upload.pdf'
    );
    assert.deepEqual(reconciled, {
      noteIdsToDelete: ['note_single_deleted'],
      noteUpdates: [{ id: 'note_visit_pkg', fileNames: ['valid_uz.pdf'] }],
    });
  });

  it('includes ordinacija@palmoticeva.com in storage.rules admin allowlist', () => {
    const storageRules = fs.readFileSync(path.join(ROOT_DIR, 'storage.rules'), 'utf8');
    for (const staffEmail of [
      'djordje007@gmail.com',
      'djordje@palmoticeva.com',
      'danka@palmoticeva.com',
      'ordinacija@palmoticeva.com',
    ]) {
      assert.equal(
        storageRules.includes(`'${staffEmail}'`),
        true,
        `Expected ${staffEmail} in storage.rules`
      );
    }
  });
});

describe('Unified articles, retired admin routes & Android TWA manifest (Bugs #2, #4, #15)', () => {
  it('provides all 6 unified articles including endometrioza, completed RU labiaplasty, and 4-day HP turnaround in loop', () => {
    const slugs = defaultArticlesData.articles.map((a) => a.slug);
    for (const expectedSlug of [
      'sta-je-papa-test',
      'histeroskopija',
      'bezbedan-prekid-trudnoce',
      'labioplastika-smanjenje-malih-usana',
      'loop',
      'endometrioza',
    ]) {
      assert.equal(slugs.includes(expectedSlug), true, `Missing article slug: ${expectedSlug}`);
      assert.equal(
        getAllCategoriesForSlug(expectedSlug).length >= 1,
        true,
        `Missing category mapping for: ${expectedSlug}`
      );
    }

    const labio = defaultArticlesData.articles.find(
      (a) => a.slug === 'labioplastika-smanjenje-malih-usana'
    )!;
    assert.equal(Boolean(labio.content.ru?.includes('Активность:')), true);
    assert.equal(Boolean(labio.content.ru?.includes('Каковы преимущества лабиопластики?')), true);
    assert.equal(Boolean(labio.content.ru?.includes('69 000 RSD')), true);

    const loop = defaultArticlesData.articles.find((a) => a.slug === 'loop')!;
    assert.equal(Boolean(loop.content['se-lat'].includes('4 dana')), true);
    assert.equal(Boolean(loop.content.en?.includes('4 days')), true);
    assert.equal(Boolean(loop.content.ru?.includes('4 дней')), true);
  });

  it('confirms retired admin routes are removed from src/app/[lang]/admin', () => {
    const adminBase = path.join(ROOT_DIR, 'src', 'app', '[lang]', 'admin');
    for (const retiredDir of ['storage-manager', 'articles', 'migration', 'ai-test']) {
      assert.equal(
        fs.existsSync(path.join(adminBase, retiredDir)),
        false,
        `Retired admin directory should be removed: ${retiredDir}`
      );
    }
  });

  it('synchronizes twa-manifest.json with app/build.gradle v3.0.1 / versionCode 2 / 4 shortcuts', () => {
    const twa = JSON.parse(fs.readFileSync(TWA_MANIFEST_PATH, 'utf8'));
    assert.equal(twa.appVersion, '3.0.1');
    assert.equal(twa.appVersionName, '3.0.1');
    assert.equal(twa.appVersionCode, 2);
    assert.equal(twa.enableSiteSettingsShortcut, false);
    assert.equal(Array.isArray(twa.shortcuts) && twa.shortcuts.length === 4, true);
    for (const s of twa.shortcuts) {
      assert.equal(s.url.startsWith('https://ginekologija.palmoticeva.com/se-lat/'), true);
      assert.equal(s.url.includes('source=twa'), true);
    }
  });

  it('enforces iOS MediaRecorder container safety, 4mb Server Action limit, and zero Cyrillic UI/email leaks', () => {
    const nextConfigSrc = fs.readFileSync(path.join(ROOT_DIR, 'next.config.mjs'), 'utf8');
    assert.equal(nextConfigSrc.includes("bodySizeLimit: '4mb'"), true);

    const voiceInputSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src', 'components', 'ai', 'voice-input.tsx'),
      'utf8'
    );
    assert.equal(voiceInputSrc.includes('recorder.start()'), true);
    assert.equal(voiceInputSrc.includes('recorder.start(250)'), false);
    assert.equal(voiceInputSrc.includes('isStartingRef'), true);
    assert.equal(voiceInputSrc.includes('aria-pressed'), false);

    const aiFeedbackSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src', 'app', '[lang]', 'admin', 'ai-feedback', 'page.tsx'),
      'utf8'
    );
    assert.equal(aiFeedbackSrc.includes('<SelectItem value="se">'), false);

    const mailerSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src', 'lib', 'email', 'results-mailer.ts'),
      'utf8'
    );
    assert.equal(mailerSrc.includes('normalizeActiveLanguage(params.language)'), true);
    assert.equal(mailerSrc.includes('normalizeActiveLanguage(lang)'), true);

    const reportRes = validateAiReportPayload({
      question: 'Test pitanje',
      aiResponse: 'Test odgovor',
      language: 'se',
      category: 'inaccurate',
    });
    assert.equal(reportRes.ok, true);
    if (reportRes.ok) {
      assert.equal(reportRes.data.language, 'se-lat');
    }
  });
});
