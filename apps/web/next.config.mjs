import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withRouteStyles } from '@flamingo-stack/openframe-frontend-core/next-styles';
import { getPlatformCanonicalUrl } from '@flamingo-stack/openframe-frontend-core/platform-domains';
import withBundleAnalyzer from '@next/bundle-analyzer';

const projectRoot = dirname(fileURLToPath(import.meta.url));

// Build target selector. `export` produces a static SPA bundle for the native
// shells (Capacitor mobile / Tauri desktop); anything else keeps the SSR
// `standalone` server build used by the web deployment. Gating on env lets ONE
// codebase serve browser + desktop + mobile.
// Build-time only (not NEXT_PUBLIC_): never shipped to the client bundle.
const isStaticExport = process.env.OPENFRAME_BUILD_TARGET === 'export';

// The version this bundle reports in `X-OpenFrame-Client` (src/lib/client-identity.ts).
// The Docker build is handed the release version as a build-arg: its context has
// no .git, and the desktop build in the same release gets the same version.
// Everything else describes the checkout — a mobile build from a local checkout
// still traces back to a commit (`1.0.125-4-geae0416-dirty`); `--match` keeps
// non-release tags out of it. No version at all is '' and
// goes out as `bundle/-`.
// apps/mobile/scripts/build-web.sh restates this `git describe`: change the two together.
function resolveBundleVersion() {
  if (process.env.OPENFRAME_BUNDLE_VERSION) return process.env.OPENFRAME_BUNDLE_VERSION;
  try {
    return execFileSync('git', ['describe', '--tags', '--match', '[0-9]*', '--always', '--dirty', '--abbrev=7'], {
      cwd: projectRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

// Search engines may read the production sign-in host, `openframe.ai`, and no other: dev, QA, stage and
// `auth.openframe.ai` run the same image and keep `src/app/robots.ts`, which blocks everything. The gateway appends
// the visitor's host to `X-Forwarded-Host`, so only the last value counts.
const signInHost = new URL(getPlatformCanonicalUrl('openframe-dashboard')).host;
const signInRobots = {
  source: '/robots.txt',
  has: [{ type: 'header', key: 'x-forwarded-host', value: `(?:.*,\\s*)?${signInHost.replaceAll('.', '\\.')}` }],
  destination: '/assets/openframe/sign-in-robots.txt',
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: isStaticExport ? 'export' : 'standalone',
  // `outputFileTracingRoot` only matters for the standalone Node server bundle;
  // it has no meaning under `output: 'export'`.
  ...(isStaticExport ? {} : { outputFileTracingRoot: projectRoot }),
  transpilePackages: ['@flamingo-stack/openframe-frontend-core'],
  trailingSlash: true,
  // `skipTrailingSlashRedirect` suppresses the automatic /x -> /x/ redirect.
  // It exists ONLY for the standalone `/content/*` chat proxy (so the gateway
  // sees the un-slashed path before the rewrite). Under `output: export` it is
  // harmful: it makes the App Router navigate to slash-less paths (`/dashboard`)
  // that a static file host (capacitor://localhost) can't resolve to
  // `dashboard/index.html`, so client navigation AND its hard-nav fallback fail
  // ("Failed to fetch RSC payload … Load failed"). Standalone-only so the export
  // build uses the canonical `/dashboard/` form the webview can serve.
  ...(isStaticExport ? {} : { skipTrailingSlashRedirect: true }),
  distDir: 'dist',
  env: {
    OPENFRAME_BUNDLE_VERSION: resolveBundleVersion(),
    // The hub's Supabase project host: every environment reaches the one hub, so it is one public
    // value for the Docker image and both shell bundles. A build env var overrides it.
    NEXT_PUBLIC_SUPABASE_HOST: process.env.NEXT_PUBLIC_SUPABASE_HOST || 'shdrojejslhgnojzkzak.supabase.co',
  },
  images: {
    unoptimized: true,
  },
  // Auto-memoizes components and hooks (client bundles only). Needs
  // `babel-plugin-react-compiler` — the compiler is still a Babel plugin; only the
  // file filter is SWC. Defaults: `infer` mode, `panicThreshold: 'none'` (a function
  // it cannot compile is skipped, never a build failure).
  reactCompiler: true,
  // CI runners are thrown away, so nothing reads the cache back.
  experimental: { turbopackFileSystemCacheForBuild: !process.env.CI },
  compiler: {
    relay: {
      src: './src',
      language: 'typescript',
      artifactDirectory: './src/__generated__',
    },
  },
  poweredByHeader: false,
  // Proxy the embedded-chat `/content/*` calls to the tenant gateway from the
  // Next server so the browser always sees a same-origin URL — the lib's
  // `embedAuthedFetch` rejects cross-origin URLs in production builds.
  //
  // NOTE: `rewrites()` is evaluated at BUILD time, so the destination is fixed
  // by the env present when `next build` runs. The deployed Docker image builds
  // with no `NEXT_PUBLIC_TENANT_HOST_URL` (`.env*` is dockerignored), so this
  // leaves `/content` out there and the platform's same-origin reverse proxy answers
  // `/content/*` directly. The rewrite exists for LOCAL `next dev` / `next build`
  // (and any image built with the host set), where the dev/build-time env
  // supplies the gateway so chat works without the dev-only cross-origin hatch.
  //
  // `rewrites()` is unsupported under `output: 'export'` (no server to run
  // them), so it is omitted in export mode; the embedded-chat proxy is replaced
  // there by absolute gateway URLs + Bearer + CORS (migration item 7).
  ...(isStaticExport
    ? {}
    : {
        async rewrites() {
          const tenantHost = (process.env.NEXT_PUBLIC_TENANT_HOST_URL || '').replace(/\/+$/, '');
          const content = { source: '/content/:path*', destination: `${tenantHost}/content/:path*` };
          return { beforeFiles: [signInRobots, ...(tenantHost ? [content] : [])] };
        },
      }),
};

const configForPhase = phase => {
  // Cap Turbopack's native memory in the dev server only ('phase-development-server' ===
  // PHASE_DEVELOPMENT_SERVER); the prod `next build` (also Turbopack) stays uncapped so
  // CI/Docker can use available RAM.
  const config =
    phase === 'phase-development-server'
      ? { ...nextConfig, experimental: { turbopackMemoryLimit: 8 * 1024 * 1024 * 1024 } }
      : nextConfig;
  // Every page's stylesheet goes inside its HTML, so it paints without a second request, and under
  // `next-styles build` that sheet holds only the rules the page renders (the lib's next-styles).
  return withBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' })(config);
};

export default withRouteStyles(configForPhase);
