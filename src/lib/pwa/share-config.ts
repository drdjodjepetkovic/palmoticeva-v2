export const DEFAULT_CANONICAL_APP_URL = 'https://ginekologija.palmoticeva.com';
export const DEFAULT_GOOGLE_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.palmoticeva.portal';
export const DEFAULT_SHARE_IMAGE_PATH = '/images/palm-plus-share-1080x1080.jpg';
export const DEFAULT_SHARE_IMAGE_FILENAME = 'palm-plus-ordinacija-palmoticeva.jpg';

export function isGooglePlayStoreLive(
  envFlag: string | undefined = process.env.NEXT_PUBLIC_GOOGLE_PLAY_LIVE
): boolean {
  if (!envFlag) return false;
  const normalized = envFlag.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

/**
 * Android Chrome & TWA reliably pass `{ files: [jpgFile], text: caption }` as Photo + Caption
 * in WhatsApp, Viber, Telegram, and Messages. iOS Safari / iOS WhatsApp drops `text` whenever
 * `files` is attached, so iOS devices use the smart `/preuzmi` Open Graph card share instead.
 */
export function shouldShareWithImageFile(userAgent: string | undefined | null): boolean {
  if (!userAgent) return false;
  return /Android/i.test(userAgent) && !/iPhone|iPad|iPod/i.test(userAgent);
}

export function resolveCanonicalShareUrl(
  configuredCanonicalUrl: string | undefined = process.env.NEXT_PUBLIC_CANONICAL_APP_URL
): string {
  const candidate = configuredCanonicalUrl?.trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (
        parsed.protocol === 'https:' &&
        !parsed.hostname.endsWith('.run.app') &&
        !parsed.hostname.endsWith('.hosted.app') &&
        parsed.hostname !== 'localhost'
      ) {
        return parsed.origin;
      }
    } catch {
      // Fall back to default production URL
    }
  }
  return DEFAULT_CANONICAL_APP_URL;
}

export interface SharePayloadInput {
  title: string;
  baseText: string;
  playStoreLabel?: string;
  webLabel?: string;
  googlePlayLive?: boolean;
  googlePlayUrl?: string;
  canonicalUrl?: string;
}

export interface CanonicalSharePayload {
  title: string;
  text: string;
  url: string;
  clipboardText: string;
  /** Full caption (with direct Google Play & iPhone links) attached below the 1080x1080 photo on Android */
  fileCaptionText: string;
  /** Universal `/preuzmi` URL serving the 1200x630 Google Play OG card and redirecting Android -> Play Store */
  smartLinkUrl: string;
  /** Text payload for iOS / non-file share where `/preuzmi` is the FIRST URL so WhatsApp renders our OG card */
  smartLinkShareText: string;
}

/**
 * Builds the "Preporuči prijateljici" Web Share & clipboard payload:
 * - Always shares clean production URLs (`https://ginekologija.palmoticeva.com`),
 *   never leaking internal Cloud Run `.run.app`, `.hosted.app`, or `localhost` origins.
 * - On Android (`shouldShareWithImageFile`), `fileCaptionText` pairs with the 1080x1080
 *   square Google Play image attachment.
 * - On iOS & clipboard fallback, `/preuzmi` appears as the FIRST URL so WhatsApp/Viber
 *   always render our 1200x630 Google Play card (and tapping the card opens Play Store on Android).
 */
export function buildCanonicalSharePayload(input: SharePayloadInput): CanonicalSharePayload {
  const url = resolveCanonicalShareUrl(input.canonicalUrl);
  const smartLinkUrl = `${url}/preuzmi`;
  const playLive =
    typeof input.googlePlayLive === 'boolean'
      ? input.googlePlayLive
      : isGooglePlayStoreLive();
  const playUrl = input.googlePlayUrl?.trim() || DEFAULT_GOOGLE_PLAY_URL;

  if (!playLive) {
    return {
      title: input.title,
      text: input.baseText,
      url,
      clipboardText: `${input.baseText}\n${url}`,
      fileCaptionText: `${input.baseText}\n\n${url}`,
      smartLinkUrl: url,
      smartLinkShareText: `${input.baseText}\n${url}`,
    };
  }

  const playPrefix = input.playStoreLabel?.trim() || 'Android (Google Play):';
  const webPrefix = input.webLabel?.trim() || 'iPhone / Web:';
  const enrichedText = `${input.baseText}\n\n${playPrefix} ${playUrl}\n${webPrefix}`;
  const fileCaptionText = `${input.baseText}\n\n${playPrefix} ${playUrl}\n${webPrefix} ${url}`;
  const smartLinkShareText = `${input.baseText}\n${smartLinkUrl}\n\n${playPrefix} ${playUrl}\n${webPrefix} ${url}`;

  return {
    title: input.title,
    text: enrichedText,
    url,
    clipboardText: smartLinkShareText,
    fileCaptionText,
    smartLinkUrl,
    smartLinkShareText,
  };
}
