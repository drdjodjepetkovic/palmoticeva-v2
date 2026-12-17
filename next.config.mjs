import { withSentryConfig } from "@sentry/nextjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,

    experimental: {
        serverActions: {
            bodySizeLimit: '4mb',
        },
    },

    async redirects() {
        return [
            {
                source: '/:lang/admin/storage-manager',
                destination: '/:lang/admin/send-result',
                permanent: false,
            },
        ];
    },

    async rewrites() {
        return [
            // First-party Firebase Auth handler proxy (prevents iOS Safari ITP blocking in Standalone PWA)
            {
                source: '/__/auth/:path*',
                destination: 'https://palmoticeva-portal.firebaseapp.com/__/auth/:path*',
            },
            {
                source: '/__/firebase/init.json',
                destination: 'https://palmoticeva-portal.firebaseapp.com/__/firebase/init.json',
            },
        ];
    },

    async headers() {
        return [
            {
                source: '/.well-known/assetlinks.json',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'application/json; charset=utf-8',
                    },
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=300, must-revalidate',
                    },
                ],
            },
            {
                source: '/(sw\\.js|firebase-messaging-sw\\.js|manifest\\.json|offline\\.html)',
                headers: [
                    {
                        key: 'Cache-Control',
                        value: 'no-cache, no-store, must-revalidate',
                    },
                ],
            },
            {
                source: '/(.*)',
                headers: [
                    {
                        key: 'Strict-Transport-Security',
                        value: 'max-age=63072000; includeSubDomains',
                    },
                    {
                        key: 'X-Content-Type-Options',
                        value: 'nosniff',
                    },
                    {
                        key: 'X-Frame-Options',
                        value: 'SAMEORIGIN',
                    },
                    {
                        key: 'Referrer-Policy',
                        value: 'strict-origin-when-cross-origin',
                    },
                    {
                        key: 'Permissions-Policy',
                        value: 'camera=(), geolocation=()',
                    },
                ],
            },
        ];
    },

    images: {
        formats: ['image/avif', 'image/webp'],
        remotePatterns: [
            // Firebase Storage JSON API
            {
                protocol: "https",
                hostname: "firebasestorage.googleapis.com",
                pathname: "/v0/b/**",
            },
            // (opciono) Google Cloud Storage direct
            {
                protocol: "https",
                hostname: "storage.googleapis.com",
                pathname: "/**",
            },
        ],
    },
};

export default withSentryConfig(nextConfig, {
    // For all available options, see:
    // https://www.npmjs.com/package/@sentry/webpack-plugin#options

    org: "ginekoloska-ordinacija-palmoti",

    project: "javascript-nextjs",

    // Only print logs for uploading source maps in CI
    silent: !process.env.CI,

    // For all available options, see:
    // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

    // Upload a larger set of source maps for prettier stack traces (increases build time)
    widenClientFileUpload: true,

    // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
    // This can increase your server load as well as your hosting bill.
    // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
    // side errors will fail.
    tunnelRoute: "/monitoring",

    // Automatically tree-shake Sentry logger statements to reduce bundle size
    disableLogger: true,

    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,
});
