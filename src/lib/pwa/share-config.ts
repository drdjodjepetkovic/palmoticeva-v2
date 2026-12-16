export const DEFAULT_CANONICAL_APP_URL = 'https://ginekologija.palmoticeva.com';
export const DEFAULT_GOOGLE_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.palmoticeva.portal';

export function isGooglePlayStoreLive(
  envFlag: string | undefined = process.env.NEXT_PUBLIC_GOOGLE_PLAY_LIVE
): boolean {
  if (!envFlag) return false;
  const normalized = envFlag.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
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
}

/**
 * Builds the "Preporuči prijateljici" Web Share & clipboard payload:
 * - Always shares the clean production URL (`https://ginekologija.palmoticeva.com`),
 *   never leaking internal Cloud Run `.run.app`, `.hosted.app`, or `localhost` origins.
 * - Before Google Play launch (`googlePlayLive === false`), omits any Play Store URL
 *   so recipients never hit a 404 Play Store listing.
 * - Once Google Play is live (`googlePlayLive === true`), includes BOTH the Google Play
 *   link (for Android friends) and the canonical web/PWA URL (for iPhone & browser friends).
 */
export function buildCanonicalSharePayload(input: SharePayloadInput): CanonicalSharePayload {
  const url = resolveCanonicalShareUrl(input.canonicalUrl);
  const playLive =
    typeof input.googlePlayLive === 'boolean'
      ? input.googlePlayLive
      : isGooglePlayStoreLive();
  const playUrl = (input.googlePlayUrl?.trim() || DEFAULT_GOOGLE_PLAY_URL);

  if (!playLive) {
    return {
      title: input.title,
      text: input.baseText,
      url,
      clipboardText: `${input.baseText}\n${url}`,
    };
  }

  const playPrefix = input.playStoreLabel?.trim() || 'Android (Google Play):';
  const webPrefix = input.webLabel?.trim() || 'iPhone / Web:';
  const enrichedText = `${input.baseText}\n\n${playPrefix} ${playUrl}\n${webPrefix}`;

  return {
    title: input.title,
    text: enrichedText,
    url,
    clipboardText: `${input.baseText}\n${playPrefix} ${playUrl}\n${webPrefix} ${url}`,
  };
}
