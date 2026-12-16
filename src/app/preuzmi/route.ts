import { NextResponse } from 'next/server';
import {
  DEFAULT_CANONICAL_APP_URL,
  DEFAULT_GOOGLE_PLAY_URL,
  isGooglePlayStoreLive,
  resolveCanonicalShareUrl,
} from '@/lib/pwa/share-config';

const OG_TITLE = 'Palm + · Ordinacija Palmotićeva';
const OG_DESCRIPTION =
  'Besplatan ženski kalendar ciklusa bez reklama, PDF nalazi, cenovnik i brzo zakazivanje.';

function buildDownloadBridgeHtml(): string {
  const canonicalOrigin = resolveCanonicalShareUrl() || DEFAULT_CANONICAL_APP_URL;
  const pageUrl = `${canonicalOrigin}/preuzmi`;
  const ogImageUrl = `${canonicalOrigin}/images/palm-plus-og-1200x630.jpg`;
  const webAppUrl = `${canonicalOrigin}/se-lat`;
  const playLive = isGooglePlayStoreLive();
  const playUrl = DEFAULT_GOOGLE_PLAY_URL;

  return `<!doctype html>
<html lang="sr-Latn">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${OG_TITLE}</title>
  <meta name="description" content="${OG_DESCRIPTION}" />
  <meta name="robots" content="noindex, follow" />
  <meta name="theme-color" content="#003561" />

  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Palm + · Ginekologija Palmotićeva" />
  <meta property="og:url" content="${pageUrl}" />
  <meta property="og:title" content="${OG_TITLE}" />
  <meta property="og:description" content="${OG_DESCRIPTION}" />
  <meta property="og:image" content="${ogImageUrl}" />
  <meta property="og:image:secure_url" content="${ogImageUrl}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Palm + aplikacija Ginekološke ordinacije Palmotićeva — dostupno na Google Play i za iPhone" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${OG_TITLE}" />
  <meta name="twitter:description" content="${OG_DESCRIPTION}" />
  <meta name="twitter:image" content="${ogImageUrl}" />

  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: linear-gradient(145deg, #00203d 0%, #003561 55%, #004e7a 100%);
      color: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      text-align: center;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 24px;
      padding: 32px 24px;
      box-shadow: 0 24px 50px rgba(0, 10, 24, 0.45);
    }
    .icon {
      width: 76px;
      height: 76px;
      border-radius: 20px;
      border: 1.5px solid rgba(242, 201, 76, 0.65);
      margin: 0 auto 16px;
      display: block;
    }
    h1 {
      font-size: 28px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    h1 span { color: #F2C94C; }
    p {
      font-size: 15px;
      line-height: 1.45;
      color: rgba(255, 255, 255, 0.88);
      margin-bottom: 24px;
    }
    .btn {
      display: block;
      width: 100%;
      padding: 14px 18px;
      border-radius: 14px;
      font-size: 16px;
      font-weight: 700;
      text-decoration: none;
      margin-bottom: 12px;
    }
    .btn-primary {
      background: #F2C94C;
      color: #002342;
    }
    .btn-secondary {
      background: rgba(255, 255, 255, 0.12);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.25);
      margin-bottom: 0;
    }
  </style>
  <script>
    (function () {
      var playLive = ${playLive ? 'true' : 'false'};
      var playUrl = ${JSON.stringify(playUrl)};
      var webUrl = ${JSON.stringify(webAppUrl)};
      var ua = navigator.userAgent || '';
      var isAndroid = /Android/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua);
      if (playLive && isAndroid) {
        window.location.replace(playUrl);
      } else {
        window.location.replace(webUrl);
      }
    })();
  </script>
</head>
<body>
  <main class="card">
    <img class="icon" src="${canonicalOrigin}/pwa/icon-192x192.png" alt="Palm +" />
    <h1>Palm <span>+</span></h1>
    <p>${OG_DESCRIPTION}</p>
    ${
      playLive
        ? `<a class="btn btn-primary" href="${playUrl}">Preuzmi na Google Play (Android)</a>`
        : ''
    }
    <a class="btn ${playLive ? 'btn-secondary' : 'btn-primary'}" href="${webAppUrl}">Otvori Palm + (iPhone / Web)</a>
  </main>
</body>
</html>`;
}

export const dynamic = 'force-dynamic';

export async function GET() {
  return new NextResponse(buildDownloadBridgeHtml(), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
    },
  });
}
