# Architecture: stack, modules, structure, providers, backend

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Technology Stack", "Application Modules", "Project Structure", "Root Layout & Provider Stack", "Key Integration Points", "Backend Services (all via the gateway)", "API Client Architecture", "External Dependencies".

### Technology Stack
| Category | Technology | Version |
|----------|-----------|---------|
| Framework | Next.js | 16 (16.3.5) |
| UI Library | React | 19 (19.2.4) |
| Auto-memoization | React Compiler (`reactCompiler: true` + babel-plugin-react-compiler) | 1.0 |
| Type System | TypeScript | 5.9 (5.9.3) |
| Component Library | @flamingo-stack/openframe-frontend-core | pkg.pr.new build pinned in `package.json` |
| GraphQL Data Fetching | react-relay + relay-runtime + relay-compiler | 20.1 |
| REST / Legacy Data Fetching | @tanstack/react-query | 5.90 |
| Forms | react-hook-form + @hookform/resolvers | 7.71 + 5.2 |
| Validation | zod | 4.3 |
| State Management | Zustand + immer | 5.0.8 + 10.1 |
| Styling | Tailwind CSS (theme and plugins from the core library preset) | 3.4 |
| Terminal | @xterm/xterm + @xterm/addon-fit | 6.0 + 0.11 |
| Code Editor | @monaco-editor/react | 4.7 |
| GraphQL | graphql | 16.12 |
| Date Utils | date-fns | 4.1 |
| Icons | `@flamingo-stack/openframe-frontend-core/components/icons-v2` (no `lucide-react` — not a dependency; `import/no-extraneous-dependencies` rejects it) | — |
| Runtime Env | next-runtime-env | 3.3 |
| Linting | ESLint + `@flamingo-stack/openframe-frontend-core/eslint-config` | 9.39 |
| Formatting | Prettier + the shared preset (Tailwind class sorting) | 3.9 |
| Git Hooks | Husky | 9.1 |

### Application Modules

Routes live under the `(app)` / `(auth)` route groups. **Detail pages use query params** (`/x/details?id=`), not dynamic segments (static-export constraint; read via `useRequiredIdParam`). URL strings themselves come from the route registry above.

- **Authentication** (`/auth`) — Multi-provider SSO, signup, login, password reset, invite
- **Dashboard** (`/dashboard`) — Overview stats + the tenant Initial Setup card; standalone `/onboarding` (user Get Started tour). Where an OSS login lands. On a SaaS tenant it is the Mingo-first shell's dashboard (`mingo/home/mingo-dashboard.tsx`: Needs you, the same sections), the sidebar's Dashboard, and `/onboarding` forwards to `/mingo` (client-side, query and fragment carried; the saas-gateway lands a login whose user has not finished the tour there, so the shell draws it as Mingo's home and a landing route, `isSaasOnboardingRoute`: Start Work and its skeleton, never an "Onboarding" page column)
- **Devices** (`/devices`) — Fleet MDM, detail pages, MeshCentral remote shell/desktop/file manager
- **Logs** (`/logs-page`, `/log-details`) — Streaming, search, filtering
- **Scripts** (`/scripts`) — fully Relay; thin route wrappers over the implementation in `src/app/(app)/scripts/{script,schedule,shared}/`, Schedules under `/scripts/schedules/*` (not feature-flagged)
- **Customers** (`/customers`) — Customer/organization CRM (route renamed from `/organizations`; sidebar item id is still `organizations`)
- **Monitoring** (`/monitoring`) — Fleet osquery queries + policies (not feature-flagged)
- **Tickets** (`/tickets`) — Ticket board + AI chat dialogs (saas-tenant only; talks to `/chat/graphql`)
- **Mingo** (`/mingo` home, `/mingo/chat?id=`, `/mingo/archive`) — Admin AI assistant chat (saas-tenant only) — see Mingo-first Shell below
- **Needs approval** (`/approvals`) — saas-tenant only: pending Mingo and ticket approval requests
- **Knowledge Base** (`/knowledge-base`) — Articles/folders (fully Relay)
- **Help Center** (`/help-center/*`) — Content pages via core-lib `help-center-pages`
- **Worktime** (`/worktime`) — Time entries
- **Cloud Tenant Management** (`/cloud-tenant-management/*`) — Microsoft 365 / Google Workspace directory connections (sidebar item "Integrations"; flag `tenant-management`)
- **Notifications** (`/notifications`) — Relay reference implementation
- **Settings** (`/settings/*`) — ai-settings, api-keys, architecture (OSS-only), billing-usage (flag `billings`), employees, sso
- **Checkout** (`/checkout/success|cancel`) — Stripe checkout result pages

### Project Structure
```
src/
├── proxy.ts               # Next 16 middleware — server-side app-mode route blocking
├── app/                   # Next.js App Router (route groups)
│   ├── (auth)/auth/       # Authentication (login, signup, invite, password-reset, stores/auth-store.ts)
│   ├── (app)/             # All app pages, wrapped by AppLayout in (app)/layout.tsx
│   │   ├── dashboard/  onboarding/  devices/  logs-page/  log-details/
│   │   ├── scripts/       # route wrappers + {script,schedule,shared}/{components,hooks,types,utils}
│   │   ├── customers/  monitoring/  tickets/  knowledge-base/
│   │   ├── mingo/         # chat state (providers/, hooks/, stores/) + Mingo-first home/, chat/, archive/
│   │   ├── approvals/     # Mingo-first Needs approval page
│   │   ├── help-center/  worktime/  notifications/  settings/  checkout/
│   ├── hooks/             # Shared hooks (use-feature-flags-query, use-required-id-param, use-app-mode-redirect, …)
│   └── components/        # Shared components (notifications provider, subscription-lock, shared tables,
│                          #   app-layout.tsx = AppShell, mingo-shell/ = Mingo-first shell UI)
├── components/            # Root-level shared (route-guard, feature-flags-loader, assignments/)
├── stores/                # Zustand stores (feature-flags-store, devices-store [mostly unused])
├── graphql/               # LEGACY, frozen: Relay operations parked by domain; never extend, move them to their readers
├── __generated__/         # Relay artifacts (owned by relay-compiler — never import enums from here)
├── generated/             # schema-enums.ts (from npm run generate-enums)
├── lib/                   # Utilities & config
│   ├── api-client.ts          # Centralized REST API client (singleton, 401 refresh queue)
│   ├── auth-api-client.ts     # Auth endpoints against NEXT_PUBLIC_SHARED_HOST_URL
│   ├── fleet-api-client.ts    # Fleet MDM via /tools/fleetmdm-server
│   ├── relay/                 # Relay environment + provider (singleton, 401 refresh)
│   ├── relay-id.ts            # toGlobalId / global-id normalization
│   ├── token-store.ts  token-refresh-manager.ts  force-logout.ts  # auth token plumbing
│   ├── app-mode.ts  runtime-config.ts  feature-flags.ts
│   ├── nats/                  # NatsAppProvider + WS URL config
│   ├── platform.ts            # web | mobile | desktop shell detection (SSOT)
│   ├── native-shell.ts  native-login.ts  native-sso-signup.ts  # Capacitor/Tauri shell bridge, login, in-app signup
│   ├── register-embed-shims.ts  navigation-config.tsx  navigation-sidebar-state.ts
│   ├── subscription-lock-signal.ts  analytics.ts  openframe-core-ui.tsx
│   ├── query-client-provider.tsx  fonts.ts  handle-api-error.ts
│   ├── meshcentral/           # MeshCentral control/tunnel/desktop/file-manager protocol
│   └── platform-configs/      # Platform-specific config
```

## Root Layout & Provider Stack

The root layout (`src/app/layout.tsx`) establishes the global provider hierarchy:

```
<html> (dark mode, font variables)
  <head>
    <PublicEnvScript />              <!-- next-runtime-env (skipped in export builds) -->
    (sidebar-width FOUC script)
  </head>
  <body>
    <GoogleTagManager />             <!-- Analytics (if GTM ID set) -->
    <EmbedShimRegistration />        <!-- registers Next router/Link/Image into core-lib embed-shims, and the embed auth adapter -->
    <DeploymentInitializer />        <!-- Runtime detection -->
    <NativeShellInitializer />       <!-- Capacitor/Tauri shell bridge -->
    <RelayProvider>                  <!-- react-relay environment (singleton) -->
      <QueryClientProvider>          <!-- TanStack React Query -->
        <DevTicketObserver />        <!-- Dev auth (if auth enabled) -->
        <NatsAppProvider>            <!-- NATS live updates -->
          <BiometricLockBoundary>    <!-- Native-shell biometric cold-start lock -->
            <FeatureFlagsLoader>     <!-- Runs the flags query; does NOT gate render -->
              <AppAgentIdentityProvider>  <!-- AI agents' marks (Mingo, Fae), above the popups that draw them -->
                <NotificationsDataProvider>  <!-- Notifications drawer/popups (Relay) -->
                  <RouteGuard>         <!-- App mode route filtering -->
                    <DevicesViewConfig>  <!-- device href / image URL / mobile shell for the core lib's device views -->
                      {children}       <!-- Page content -->
                    </DevicesViewConfig>
                  </RouteGuard>
                </NotificationsDataProvider>
              </AppAgentIdentityProvider>
            </FeatureFlagsLoader>
          </BiometricLockBoundary>
        </NatsAppProvider>
      </QueryClientProvider>
    </RelayProvider>
    <Toaster />                      <!-- Toast notifications -->
  </body>
</html>
```

**Fonts:** DM Sans (body) + Azeret Mono (code) — loaded via `next/font/google`

**Rendering:** dual output — `standalone` (default) or full static `export` (`OPENFRAME_BUILD_TARGET=export`); `trailingSlash: true` everywhere, `skipTrailingSlashRedirect` only in standalone (export builds break without trailing slashes). This is why detail pages use `?id=` query params instead of dynamic segments.

## Key Integration Points

### Backend Services (all via the gateway)
- **REST** — `/api/*` — openframe-api
- **GraphQL** — `/api/graphql` — openframe-api (Relay + legacy); `/chat/graphql` — saas-ai-agent (tickets/mingo, raw-POST, SaaS only); `/sas/graphql` — auth server (the `/auth/error` page's `authErrorMessage` lookup, raw-POST, public)
- **Live updates** — NATS over WebSocket at `/ws/nats-api` (notifications, chat chunks); tool WS at `/ws/tools/{toolId}`
- **Authentication** — `/oauth/*` (gateway BFF: login/callback/refresh/logout/dev-exchange); registration via `/sas/oauth/*`
- **Tool proxies** — `/tools/{toolId}/*` (Fleet; API keys injected by the gateway)

### API Client Architecture

The `ApiClient` singleton (`src/lib/api-client.ts`) handles:
- Cookie-based auth (production) + header-based auth (dev ticket mode)
- Automatic 401 detection and token refresh
- Request queuing during refresh
- Force logout on auth failure

```typescript
import { apiClient } from '@/lib/api-client';

const response = await apiClient.get<Device[]>('/api/devices');
if (response.ok) {
  console.log(response.data);
} else {
  console.error(response.error);
}
```

### External Dependencies
- **Core Library** — `@flamingo-stack/openframe-frontend-core` (a pkg.pr.new build; yalc for local lib dev)
- **Terminal** — @xterm/xterm 6.0 integration
- **Code Editor** — Monaco Editor for script editing
- **Fleet MDM** — Device monitoring integration
- **MeshCentral** — Remote desktop/shell/file management (via `src/lib/meshcentral/`)
