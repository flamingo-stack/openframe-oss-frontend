# Utils Notifications

The Utils Notifications module is a small, pure TypeScript vocabulary and validation layer for OpenFrame notifications. It centralizes the notification severities and dashboard categories shared by notification producers, APIs, previews, and user-interface components. Because it has no React or browser dependencies, it can be imported safely by both client and server code.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application. Its source is maintained in the [OpenFrame OSS Library notifications utility](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/notifications.ts).

## Purpose And Scope

Utils Notifications provides four related capabilities:

- A closed vocabulary for notification severity values.
- Human-readable labels for each severity.
- A closed vocabulary for dashboard notification categories.
- Runtime type guards for validating unknown values at API and boundary points.

The module does not fetch notifications, persist notification state, render tiles, manage unread counts, or decide when notifications are delivered. Those behaviors belong to higher-level notification and navigation features. This module supplies the shared contract those features use.

## Architecture Overview

The module sits at the boundary between backend-shaped enum values and frontend presentation code. Producers can use the exported constants when constructing notification data, while consumers can use the labels and type guards when displaying or validating that data.

```mermaid
flowchart LR
    Backend["Backend Notification Enums"] --> Vocabulary["Utils Notifications"]
    Producers["Notification Producers"] --> Vocabulary
    Vocabulary --> Validation["Runtime Type Guards"]
    Vocabulary --> Labels["Human-Readable Labels"]
    Validation --> Consumers["Notification Consumers"]
    Labels --> Consumers
    Consumers --> Tiles["Notification Tiles"]
    Consumers --> Navigation["Navigation And Unread Counters"]
```

The implementation is intentionally dependency-light:

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Package["openframe-frontend-core Package"]
    Package --> Module["utils/notifications.ts"]
    Module --> Client["Client-Side Features"]
    Module --> Server["Server-Safe Features"]
    Module --> Preview["Announcement Preview"]
    Module --> Api["Announcement API Requests"]
```

## Notification Severity Model

A notification severity describes the notification's urgency or outcome and is also used as the tile's color category. The allowed values are represented by `NOTIFICATION_SEVERITIES`:

| Value | Display Label | Intended Meaning |
| --- | --- | --- |
| `INFO` | Info | Informational content without a success, warning, or danger emphasis. |
| `SUCCESS` | Success | A positive result or completed operation. |
| `WARNING` | Warning | A condition that may require attention but is not necessarily failing. |
| `DANGER` | Danger | A critical, harmful, or failure-oriented condition. |

`NotificationSeverity` is derived from the constant tuple, so TypeScript consumers receive a union of the four permitted string literals rather than a general `string` type.

### Severity Defaults

`DEFAULT_NOTIFICATION_SEVERITY` is `INFO`. Higher-level code can use this value when an incoming notification omits severity, while still preserving a valid backend-compatible value.

### Severity Validation

`isNotificationSeverity(value)` accepts an unknown value and returns `true` only when the value is a string contained in `NOTIFICATION_SEVERITIES`. The type predicate narrows the value to `NotificationSeverity` after a successful check.

```typescript
import {
  DEFAULT_NOTIFICATION_SEVERITY,
  isNotificationSeverity,
} from '@flamingo-stack/openframe-frontend-core/utils/notifications'

const severity: unknown = payload.severity ?? DEFAULT_NOTIFICATION_SEVERITY

if (isNotificationSeverity(severity)) {
  // severity is narrowed to NotificationSeverity here.
  renderSeverityStyle(severity)
}
```

The guard rejects non-string values, including `null`, numbers, objects, and arrays. It also rejects strings that differ in case, such as `warning` or `Danger`.

## Notification Category Model

A notification category identifies the dashboard section associated with the notification. Categories are backend enum values, while `NOTIFICATION_CATEGORY_LABELS` provides the names used by application navigation.

| Value | Display Label | Navigation Relationship |
| --- | --- | --- |
| `DASHBOARD` | Dashboard | Dashboard-related notifications. |
| `CUSTOMERS` | Customers | Customer management notifications. |
| `DEVICES` | Devices | Device and endpoint notifications. |
| `SCRIPTS` | Scripts | Script execution or scheduling notifications. |
| `MONITORING` | Monitoring | Monitoring and alerting notifications. |
| `SOFTWARE` | Software | Software inventory or update notifications. |
| `LOGS` | Logs | Log-related notifications. |
| `TICKETS` | Tickets | Ticket and support workflow notifications. |
| `INSIGHTS` | Insights | Insight and analytical notifications. |
| `MINGO` | Mingo | Mingo assistant notifications. |
| `INTEGRATIONS` | Integrations | External integration notifications. |
| `BILLING` | Billing | Billing and account usage notifications. |
| `GENERIC` | General | Notifications that do not belong to a specific dashboard section. |

`NotificationCategory` is derived from `NOTIFICATION_CATEGORIES` and therefore represents exactly these thirteen values.

### Category Defaults And Unread Behavior

`DEFAULT_NOTIFICATION_CATEGORY` is `GENERIC`. The source contract states that every category except `GENERIC` can show an unread counter on its corresponding menu item. The utility does not calculate counters; it provides the category value that allows navigation features to make that decision consistently.

```mermaid
flowchart TD
    Incoming["Incoming Notification"] --> CategoryCheck{"Category Provided?"}
    CategoryCheck -->|"No"| Generic["Use GENERIC"]
    CategoryCheck -->|"Yes"| Validate["isNotificationCategory"]
    Validate -->|"Valid Specific Category"| Section["Associate With Dashboard Section"]
    Validate -->|"Valid GENERIC"| General["Associate With General Notifications"]
    Validate -->|"Invalid"| Fallback["Apply Boundary Error Handling"]
    Section --> Counter["Section May Show Unread Counter"]
    General --> NoCounter["No Category-Specific Counter"]
```

### Category Validation

`isNotificationCategory(value)` validates an unknown value against `NOTIFICATION_CATEGORIES`. On success, TypeScript narrows the value to `NotificationCategory`.

```typescript
import {
  DEFAULT_NOTIFICATION_CATEGORY,
  isNotificationCategory,
} from '@flamingo-stack/openframe-frontend-core/utils/notifications'

const category: unknown = payload.category ?? DEFAULT_NOTIFICATION_CATEGORY

if (isNotificationCategory(category)) {
  const label = NOTIFICATION_CATEGORY_LABELS[category]
  displayNotificationSection(label)
}
```

As with severity validation, the check is case-sensitive and rejects values outside the declared tuple.

## Exported Components

### `NOTIFICATION_SEVERITIES`

A readonly tuple containing `INFO`, `SUCCESS`, `WARNING`, and `DANGER`. It is the runtime source of truth for severity membership checks and the compile-time source for `NotificationSeverity`.

### `NotificationSeverity`

A TypeScript union derived from `NOTIFICATION_SEVERITIES`. Use it for notification models, component properties, and functions that accept a validated severity.

### `NOTIFICATION_SEVERITY_LABELS`

A readonly record mapping every `NotificationSeverity` to its display label. Consumers should use this record instead of duplicating presentation strings.

### `DEFAULT_NOTIFICATION_SEVERITY`

The fallback severity, set to `INFO`.

### `NOTIFICATION_CATEGORIES`

A readonly tuple containing all supported dashboard category enum values. It is the runtime source of truth for category validation and the compile-time source for `NotificationCategory`.

### `NotificationCategory`

A TypeScript union derived from `NOTIFICATION_CATEGORIES`. Use it for notification models and section-aware application logic.

### `NOTIFICATION_CATEGORY_LABELS`

A readonly record mapping every `NotificationCategory` to the navigation-facing display label. `GENERIC` intentionally maps to `General` so the backend enum does not leak into user-facing copy.

### `DEFAULT_NOTIFICATION_CATEGORY`

The fallback category, set to `GENERIC`.

### `isNotificationSeverity(value)`

A type guard that checks whether an unknown value is one of the supported severity strings.

### `isNotificationCategory(value)`

A type guard that checks whether an unknown value is one of the supported category strings.

## Data Flow

The typical boundary flow is validation first, presentation second:

```mermaid
sequenceDiagram
    participant Source as "API Or Producer"
    participant Utils as "Utils Notifications"
    participant Feature as "Notification Feature"
    participant User as "OpenFrame User"
    Source->>Feature: Receive notification payload
    Feature->>Utils: Validate category and severity
    Utils-->>Feature: Return type-safe enum result
    Feature->>Utils: Resolve display label
    Utils-->>Feature: Return navigation or severity label
    Feature->>User: Render notification tile or navigation state
```

This separation keeps untrusted input handling close to the application boundary while keeping the shared vocabulary independent of rendering frameworks.

## Integration Guidance

### Import The Granular Utility Path

The source explicitly publishes the utility as the granular subpath `./utils/notifications`. Consumers should import from that subpath when they need only the notification vocabulary, especially in server-side code where importing broader React-oriented exports would be unnecessary.

```typescript
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_SEVERITIES,
  NOTIFICATION_SEVERITY_LABELS,
  isNotificationCategory,
  isNotificationSeverity,
} from '@flamingo-stack/openframe-frontend-core/utils/notifications'
```

### Validate At External Boundaries

Use the type guards when handling API responses, persisted data, message payloads, or configuration values typed as `unknown`. Do not assume that a TypeScript annotation alone validates runtime data.

### Use Constants For Construction

When creating notifications in application code, use the exported tuples or derived types to avoid spelling drift. This keeps producers aligned with the backend enum vocabulary consumed by notification tiles, announcement requests, and announcement previews.

### Use Label Records For Presentation

Use `NOTIFICATION_SEVERITY_LABELS` and `NOTIFICATION_CATEGORY_LABELS` for user-facing text. This ensures that enum values remain stable protocol identifiers while labels remain centralized presentation copy.

## Design Characteristics And Constraints

- **Pure:** The module performs no I/O, mutation, rendering, or network access.
- **Server-safe:** It does not depend on React, browser globals, or application runtime providers.
- **Enum-aligned:** Values mirror the backend's notification severity and category names.
- **Case-sensitive:** Validation accepts only the exact uppercase enum values.
- **Exhaustive:** Label records are typed against the corresponding unions, so adding a new enum value requires a corresponding label.
- **Fallback-aware:** `INFO` and `GENERIC` provide explicit defaults for incomplete notification data.
- **Shared:** The same vocabulary can be used by notification tiles, Backoffice announcement requests, and hub announcement previews.

## Testing Considerations

Tests for this module should verify both runtime membership and type-safe mappings:

1. Every value in `NOTIFICATION_SEVERITIES` passes `isNotificationSeverity`.
2. Every value in `NOTIFICATION_CATEGORIES` passes `isNotificationCategory`.
3. Lowercase, mixed-case, empty, null, numeric, and object values fail the corresponding guard.
4. Every severity has a label in `NOTIFICATION_SEVERITY_LABELS`.
5. Every category has a label in `NOTIFICATION_CATEGORY_LABELS`.
6. The default severity is `INFO` and the default category is `GENERIC`.
7. `GENERIC` presents as `General`, not as the backend enum spelling.

## Relationship To Higher-Level Features

Utils Notifications is a foundational contract rather than a standalone feature surface. Higher-level notification components can use it to render severity styling, category labels, notification drawers, popups, approval request tiles, and unread navigation indicators. The utility intentionally leaves those behaviors to their owning features so that server code and shared data models can reuse the same vocabulary without importing UI code.

For implementation details and the authoritative source, see the [OpenFrame OSS Library notifications utility](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/notifications.ts).
