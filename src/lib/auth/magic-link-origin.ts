const PREVIEW_CLOUD_RUN_HOST_REGEX =
  /^palm-plus-apk-preview-[a-z0-9-]+(?:\.[a-z0-9-]+)?\.run\.app$/;

function extractHostnameSafe(originUrl: string): string | null {
  if (!originUrl) return null;
  try {
    return new URL(originUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isAllowedMagicLinkHost(hostRaw: string, configuredOrigin?: string): boolean {
  const host = (hostRaw || '').trim().toLowerCase();
  if (!host) return false;

  const configuredHost = configuredOrigin ? extractHostnameSafe(configuredOrigin) : null;
  if (configuredHost && host === configuredHost) {
    return true;
  }

  return (
    host === 'ginekologija.palmoticeva.com' ||
    host === 'palmoticeva-portal.web.app' ||
    host === 'palmoticeva-portal.firebaseapp.com' ||
    host.endsWith('.hosted.app') ||
    PREVIEW_CLOUD_RUN_HOST_REGEX.test(host) ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

export function resolveAllowedMagicLinkOrigin(params: {
  originHeader?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
  requestUrl?: string | null;
  defaultOrigin: string;
}): string {
  const cleanDefault = params.defaultOrigin.trim().replace(/\/+$/, '');
  const candidates: string[] = [];

  if (params.originHeader) {
    candidates.push(params.originHeader);
  }
  if (params.forwardedHost) {
    const hostToken = params.forwardedHost.split(',')[0]?.trim();
    const protoToken = (params.forwardedProto || 'https').split(',')[0]?.trim() || 'https';
    if (hostToken) {
      candidates.push(`${protoToken}://${hostToken}`);
    }
  }
  if (params.requestUrl) {
    candidates.push(params.requestUrl);
  }

  for (const raw of candidates) {
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      if (
        isAllowedMagicLinkHost(host, cleanDefault) &&
        (parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:'))
      ) {
        return parsed.origin.replace(/\/+$/, '');
      }
    } catch {
      // ignore invalid URL
    }
  }

  return cleanDefault;
}
