# Notifications

The Notifications module defines the shared vocabulary used to classify OpenFrame notifications. It is a pure, server-safe TypeScript utility from the `@flamingo-stack/openframe-frontend-core` package and is published through the granular `./utils/notifications` subpath.

The module keeps notification severity and dashboard category values aligned between the OpenFrame application, announcement-related API requests, and announcement previews. It also supplies display labels and runtime type guards for values received from untyped boundaries.

## Module Responsibilities

The Notifications module provides four related capabilities:

- A closed set of notification severities and their human-readable labels.
- A closed set of dashboard categories and their navigation labels.
- Defaults for notifications that omit severity or category.
- Runtime predicates that narrow unknown values to valid notification types.

It does not render notification UI, persist notifications, fetch data, or perform network operations. Those concerns remain with the host applications and components that consume this shared vocabulary.

## Package And Source Ownership

This module is implemented by the OpenFrame OSS Library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

- Package: `@flamingo-stack/openframe-frontend-core`
- Granular import area: `./utils/notifications`
- Source file: [`notifications.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/notifications.ts)

The source is intentionally independent of React so that browser code, server code, API integrations, and preview tooling can share the same constants and type guards.

## Architecture Overview

The module sits at the boundary between backend-shaped enum values and frontend presentation. Producers and consumers exchange stable uppercase values, while the label maps provide navigation and display copy.

```mermaid
flowchart LR
    Backend["Backend Notification Enums"] --> Vocabulary["Notifications Vocabulary"]
    Vocabulary --> App["OpenFrame App"]
    Vocabulary --> API["Announcement API Requests"]
    Vocabulary --> Preview["Announcement Preview"]
    Vocabulary --> Labels["Display Label Maps"]
    Vocabulary --> Guards["Runtime Type Guards"]
```

The module does not transform notification payloads as a whole. Instead, it standardizes the fields that describe what a notification says about itself: its severity and the dashboard section to which it belongs.

## Public Vocabulary

### Notification Severities

`NOTIFICATION_SEVERITIES` is the ordered, readonly tuple of supported severity values:

| Backend Value | Display Label | Intended Presentation |
|---|---|---|
| `INFO` | Info | Informational notification |
| `SUCCESS` | Success | Successful or completed outcome |
| `WARNING` | Warning | Condition requiring attention |
| `DANGER` | Danger | Critical or potentially harmful condition |

`NotificationSeverity` is derived from the tuple, so TypeScript callers receive a union of the four supported values rather than an unconstrained string.

`NOTIFICATION_SEVERITY_LABELS` maps every valid severity to the label shown by a consuming interface. The map is readonly and total over `NotificationSeverity`, which prevents a valid severity from silently lacking display copy at compile time.

`DEFAULT_NOTIFICATION_SEVERITY` is `INFO`. Consumers can use it when an incoming notification does not specify a severity.

### Notification Categories

`NOTIFICATION_CATEGORIES` is the ordered, readonly tuple of dashboard sections recognized by the backend and frontend:

| Backend Value | Navigation Label | Menu Counter Behavior |
|---|---|---|
| `DASHBOARD` | Dashboard | Unread counter supported |
| `CUSTOMERS` | Customers | Unread counter supported |
| `DEVICES` | Devices | Unread counter supported |
| `SCRIPTS` | Scripts | Unread counter supported |
| `MONITORING` | Monitoring | Unread counter supported |
| `SOFTWARE` | Software | Unread counter supported |
| `LOGS` | Logs | Unread counter supported |
| `TICKETS` | Tickets | Unread counter supported |
| `INSIGHTS` | Insights | Unread counter supported |
| `MINGO` | Mingo | Unread counter supported |
| `INTEGRATIONS` | Integrations | Unread counter supported |
| `BILLING` | Billing | Unread counter supported |
| `GENERIC` | General | No category-specific unread counter |

`NotificationCategory` is derived from the category tuple. `NOTIFICATION_CATEGORY_LABELS` maps each category to the name used by application navigation. The backend value `GENERIC` intentionally renders as `General`.

`DEFAULT_NOTIFICATION_CATEGORY` is `GENERIC`. This provides a safe fallback for notifications that are not associated with a specific dashboard section.

## Runtime Validation

The module exposes two type guards for values crossing boundaries such as API responses, serialized state, or user-controlled input.

### `isNotificationSeverity`

`isNotificationSeverity(value: unknown): value is NotificationSeverity` returns `true` only when:

1. The value is a JavaScript string.
2. The string is present in `NOTIFICATION_SEVERITIES`.

Otherwise, it returns `false`. Because the function is a TypeScript type predicate, a successful check narrows the value to `NotificationSeverity` for subsequent code.

### `isNotificationCategory`

`isNotificationCategory(value: unknown): value is NotificationCategory` applies the same strategy to `NOTIFICATION_CATEGORIES`. It rejects non-string values and strings that are not recognized backend category values.

Both guards use exact, case-sensitive membership. For example, `INFO` and `DEVICES` are valid, while lowercase or differently formatted equivalents are not.

```typescript
import {
  DEFAULT_NOTIFICATION_CATEGORY,
  DEFAULT_NOTIFICATION_SEVERITY,
  isNotificationCategory,
  isNotificationSeverity,
} from '@flamingo-stack/openframe-frontend-core/utils/notifications';

function normalizeNotificationFields(input: {
  category?: unknown;
  severity?: unknown;
}) {
  const category = isNotificationCategory(input.category)
    ? input.category
    : DEFAULT_NOTIFICATION_CATEGORY;
  const severity = isNotificationSeverity(input.severity)
    ? input.severity
    : DEFAULT_NOTIFICATION_SEVERITY;

  return { category, severity };
}
```

The example preserves valid backend values and applies module defaults to missing or invalid values. It does not attempt to coerce casing or guess a category, which keeps validation behavior predictable.

## Data Flow

A typical notification field flow begins with an external or backend value, validates it against the shared vocabulary, applies a default when needed, and then selects presentation copy.

```mermaid
flowchart TD
    Input["Unknown Notification Field"] --> SeverityCheck{{"Valid Severity?"}}
    SeverityCheck -->|"Yes"| SeverityValue["Use NotificationSeverity"]
    SeverityCheck -->|"No"| SeverityDefault["Use INFO Default"]
    Input --> CategoryCheck{{"Valid Category?"}}
    CategoryCheck -->|"Yes"| CategoryValue["Use NotificationCategory"]
    CategoryCheck -->|"No"| CategoryDefault["Use GENERIC Default"]
    SeverityValue --> SeverityLabel["Read Severity Label"]
    SeverityDefault --> SeverityLabel
    CategoryValue --> CategoryLabel["Read Category Label"]
    CategoryDefault --> CategoryLabel
    SeverityLabel --> Render["Host Notification Presentation"]
    CategoryLabel --> Render
```

The module validates fields independently. A valid category does not imply a valid severity, and a valid severity does not imply a valid category.

## Component Interaction

The constants are the source of truth for both the derived TypeScript types and the runtime guards. The label maps depend on those types and provide presentation text without changing the backend values.

```mermaid
classDiagram
    class NotificationVocabulary {
        +NOTIFICATION_SEVERITIES
        +NOTIFICATION_CATEGORIES
        +DEFAULT_NOTIFICATION_SEVERITY
        +DEFAULT_NOTIFICATION_CATEGORY
    }
    class SeverityLabels {
        +NOTIFICATION_SEVERITY_LABELS
    }
    class CategoryLabels {
        +NOTIFICATION_CATEGORY_LABELS
    }
    class RuntimeGuards {
        +isNotificationSeverity(value)
        +isNotificationCategory(value)
    }
    NotificationVocabulary --> SeverityLabels : defines keys for
    NotificationVocabulary --> CategoryLabels : defines keys for
    RuntimeGuards --> NotificationVocabulary : validates membership in
```

This arrangement avoids duplicating enum strings in validation logic or display code. Adding a new backend value requires updating the corresponding tuple and its total label map together.

## Processing Flow

The following flow describes the intended use at an untyped boundary. The module itself only supplies the checks and defaults; the host owns the surrounding notification lifecycle.

```mermaid
sequenceDiagram
    participant Source as External Source
    participant Host as Host Application
    participant Module as Notifications Module
    participant View as Notification View
    Source->>Host: Provide notification fields
    Host->>Module: Validate category and severity
    Module-->>Host: Return type guard results
    Host->>Module: Read defaults for invalid fields
    Module-->>Host: Return GENERIC or INFO fallback
    Host->>Module: Read presentation labels
    Module-->>Host: Return category and severity copy
    Host->>View: Render normalized notification
```

## Design Invariants

The implementation establishes several invariants that consumers can rely on:

- Supported values are uppercase backend enum strings.
- Display labels are separate from transport values.
- Severity and category types are derived from their runtime tuples.
- Label maps are readonly and cover every value in their corresponding union.
- Runtime guards reject non-string values before performing membership checks.
- Validation is exact and case-sensitive.
- Missing severity falls back to `INFO`.
- Missing category falls back to `GENERIC`, displayed as `General`.
- The `GENERIC` category is not treated as a dashboard-specific menu counter category.

## Extension Guidance

When extending the module:

1. Add the new backend value to the appropriate readonly tuple.
2. Add its display label to the corresponding readonly label map.
3. Keep the label map total so TypeScript reports incomplete updates.
4. Confirm whether the new category should participate in unread menu counters.
5. Update all backend and frontend consumers that depend on the shared enum vocabulary.
6. Preserve the exact casing expected by backend contracts.

Avoid replacing the tuples with broad `string` types or duplicating membership checks in consuming applications. Doing so would weaken compile-time exhaustiveness and allow producer and consumer vocabularies to drift.

## Scope And Limitations

The Notifications module does not define:

- Notification payload fields beyond category and severity.
- Read, unread, dismissal, or persistence behavior.
- Notification transport, subscriptions, or API clients.
- Toast, tile, menu, or counter components.
- Authorization or tenant-specific filtering.
- Localization beyond the provided English labels.

Those behaviors must be documented with the host component or service that implements them. This module should remain a small, dependency-free vocabulary and validation layer.
