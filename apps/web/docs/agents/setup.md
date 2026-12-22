# Setup, environment, build and troubleshooting

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Quick Setup", "Environment Variables", "Testing & Deployment", "Development Testing", "Build & Deployment", "Troubleshooting", "Common Issues".

### Quick Setup
```bash
npm install
npm run generate-enums && npm run relay   # generated files are not in git; run again after schema.graphql or a query changes
npm run dev
```
Access: http://localhost:3000

`.env.local` is tracked in git and already points at a backend on `https://localhost`. For another backend, change
`NEXT_PUBLIC_TENANT_HOST_URL` (and `NEXT_PUBLIC_APP_MODE`) in it and leave that change out of your commits: the shells'
bundles are built with the committed file. `.env.example` lists the variables with their meaning.

### Environment Variables

**Required:**
```bash
NEXT_PUBLIC_TENANT_HOST_URL=https://localhost  # Backend API host
NEXT_PUBLIC_APP_MODE=oss-tenant                # App mode (CLAUDE.md, "App Modes")
```

**SaaS deployment:**
```bash
NEXT_PUBLIC_SHARED_HOST_URL=https://auth.openframe.ai   # Shared auth host
NEXT_PUBLIC_GTM_CONTAINER_ID=GTM-XXXXXXX                # Google Tag Manager
```

**Dev auth:**
```bash
NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER=true   # Dev ticket auth mode (Bearer tokens instead of cookies)
```

Feature flags are **not** env vars — they are server-loaded via GraphQL (`CLAUDE.md`, "Feature Flags"). Native-shell env split is documented in `.env.export.example`.

## Testing & Deployment

### Development Testing
| Command | Purpose |
|---------|---------|
| `npm run type-check` | TypeScript validation |
| `npm run lint` | ESLint (fast pass) |
| `npm run format` | Prettier formatting check |
| `npm run build` | Production build verification |

### Build & Deployment
```bash
npm run build       # Output: dist/ directory
npm run start:standalone   # Serve it
```

**Deployment Targets:**
- Docker image: the standalone Node server (`server-entry.js`)
- Static export: bundled into the desktop and mobile shells, and the mobile over-the-air bundle

## Troubleshooting

### Common Issues

**Port Conflicts:**
```bash
lsof -i:3000                    # Check port usage
PORT=3001 npm run dev           # Use different port
```

**Core Library Issues (when yalc-linked):**
```bash
# In the lib repo — rebuild + push into linked consumers
cd ~/flamingo/openframe-oss-lib/openframe-frontend-core
npm run build && yalc push

# In this repo — (re)link / unlink
npm run core:link && npm install
npm run core:unlink   # back to the pinned version
```

**Lint / format errors:**
```bash
npm run lint:fix          # Auto-fix most issues
npm run format:fix        # Fix formatting
```
An `// eslint-disable` comment will not silence anything — `noInlineConfig` is on. See
`docs/agents/lint.md` for what to do instead.

**API Connection:**
- Verify `NEXT_PUBLIC_TENANT_HOST_URL` matches backend
- Check CORS configuration
- For dev ticket mode, ensure `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER=true`

**State Management:**
```javascript
// Clear corrupted localStorage
localStorage.removeItem('auth-storage');
```
