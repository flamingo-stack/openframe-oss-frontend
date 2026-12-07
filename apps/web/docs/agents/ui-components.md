# Core-lib UI integration

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Core Library Integration", "Import Patterns", "Client Boundary Pattern", "Component Categories", "Embedded Page Components (standalone + tab reuse)", "Inverted Progress Bar".

## Core Library Integration

### Import Patterns

```typescript
// Styles (import in root layout only)
import '@flamingo-stack/openframe-frontend-core/styles';

// UI components — direct import
import {
  Button, Card, CardHeader, CardContent, CardFooter,
  Input, Label, Badge, Skeleton,
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
  Tabs, TabsList, TabsTrigger, TabsContent,
  ContentPageContainer, DetailPageContainer,
  DeviceCard, StatusTag, CardLoader, CompactPageLoader,
  DashboardInfoCard, OrganizationCard, BenefitCard,
} from '@flamingo-stack/openframe-frontend-core/components/ui';

// Feature components
import {
  AuthProvidersList,
} from '@flamingo-stack/openframe-frontend-core/components/features';

// Navigation
import { AppLayout } from '@flamingo-stack/openframe-frontend-core/components/navigation';

// Icons
import { MingoIcon } from '@flamingo-stack/openframe-frontend-core/components/icons';
import {
  DashboardIcon, DevicesIcon, LogsIcon, ScriptsIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';

// Hooks — CRITICAL: useToast is MANDATORY for all API operations
import {
  useToast,           // REQUIRED for all API feedback
  useApiParams,       // URL state management
  useDebounce,
  useLocalStorage,
  useTablePagination,
} from '@flamingo-stack/openframe-frontend-core/hooks';

// Utilities
import {
  cn,                             // Tailwind class merging
  getPlatformAccentColor,
  getProxiedImageUrl,
  normalizeToolTypeWithFallback,
  getSlackCommunityJoinUrl,
  DEFAULT_OS_PLATFORM,
} from '@flamingo-stack/openframe-frontend-core/utils';

// Types
import type { NavigationSidebarItem, NavigationSidebarConfig } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import type { OSPlatformId } from '@flamingo-stack/openframe-frontend-core/utils';
```

### Client Boundary Pattern

Server Components cannot import client-side UI barrel exports directly. Use the re-export wrapper:

**File:** `src/lib/openframe-core-ui.tsx`
```typescript
'use client';
export * from '@flamingo-stack/openframe-frontend-core/components/ui';
```

**Usage:**
```typescript
// In server-adjacent code (layout.tsx, etc.)
import { Toaster } from '@/lib/openframe-core-ui';
```

For regular client components, import directly from the core library.

### Component Categories
- **Core UI** — Button, Card, Input, Dialog, Tabs, Badge, Skeleton, etc.
- **Page Containers** — ContentPageContainer, DetailPageContainer
- **Data Display** — DeviceCard, StatusTag, DashboardInfoCard, OrganizationCard
- **Feature Components** — AuthProvidersList, Terminal, ToolBadge
- **Navigation** — AppLayout, sidebar config types

### Embedded Page Components (standalone + tab reuse)

Some page components render their own `PageLayout` and are used **both** as a standalone route
**and** embedded inside another page's tab (e.g. `LogsTable`, `DevicesPanel` inside customer/device
details). Core `PageLayout`/`TitleBlock` are **FROZEN** — the `TitleBlock` has a hardcoded leading
`pt-[var(--spacing-system-l)]` that is correct standalone but leaves a redundant gap under the tab bar
when embedded.

**Convention:** such a component accepts an `embedded?: boolean` prop. When `embedded`, forward
`EMBEDDED_PAGE_OFFSET` (a `-mt-[var(--spacing-system-l)]` from `@/app/components/shared`) into its
`PageLayout` `className` to cancel that top padding. The header stays; only the top gap is removed.
Callers in tabs just pass `embedded`:

```tsx
<LogsTable organizationId={organizationId} embedded />
<DevicesPanel embedded /* ... */ />
```

Do **not** modify `PageLayout`/`TitleBlock` to fix this — they are frozen.

### Inverted Progress Bar
```typescript
// Disk usage: high = bad (red)
<ProgressBar progress={diskUsage} inverted={false} />

// Battery health: high = good (green)
<ProgressBar progress={batteryHealth} inverted={true} />
```
