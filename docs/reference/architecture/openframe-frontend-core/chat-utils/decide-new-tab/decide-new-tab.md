# Decide New Tab

The Decide New Tab module is a pure navigation-policy helper from the OpenFrame Frontend Core library. It determines whether a chat-originated destination should open in a new browser tab or remain in the current tab. The helper centralizes the decision so host applications and reusable chat components apply the same precedence rules.

The module is implemented in the external [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/decide-new-tab.ts). This repository consumes it through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose And Scope

The module addresses one narrowly defined question:

> Given a destination, runtime mode, caller override, platform context, and current chat source, should navigation open in a new tab?

It does not perform navigation, create browser windows, mutate application state, or inspect the browser directly. It returns a boolean that a caller can use when building anchor properties or executing navigation.

The module has two exported core components:

- `DecideNewTabInput` describes the complete decision context.
- `decideNewTab` evaluates that context and returns `true` for new-tab navigation or `false` for same-tab navigation.

## Architectural Position

The helper sits at the boundary between chat destination resolution and navigation execution. Callers supply runtime information, destination metadata, and the current platform. The helper applies a shared policy, while a separate navigation layer performs the resulting action.

```mermaid
flowchart LR
    ChatAction["Chat Action"] --> Destination["Destination Metadata"]
    Runtime["Chat Runtime"] --> Decision["decideNewTab"]
    Destination --> Decision
    CurrentSource["Current Platform"] --> Decision
    Decision --> Navigation["Navigation Layer"]
    Navigation --> Browser["Browser Tab"]
    OriginCheck["isCrossOriginUrl"] --> Decision
```

### Library And Application Boundary

The implementation belongs to the OpenFrame Frontend Core library, while this application consumes the published package. This arrangement keeps the policy consistent across multiple OpenFrame surfaces without requiring each application or chat component to implement its own copy.

```mermaid
flowchart TD
    App["OpenFrame Application"] --> CorePackage["OpenFrame Frontend Core Package"]
    CorePackage --> Module["Decide New Tab Module"]
    Module --> OriginHelper["Cross-Origin URL Helper"]
    App --> Caller["Navigation Caller"]
    Caller --> Module
```

## Core Components

### Decide New Tab Input

`DecideNewTabInput` is a TypeScript interface containing the values needed to make the policy decision.

| Field | Type | Role |
| --- | --- | --- |
| `href` | `string \| null \| undefined` | Destination URL used by the legacy origin-comparison fallback. |
| `targetPlatform` | `string \| null \| undefined` | Platform associated with the destination. When present with a non-empty current source, it enables platform comparison. |
| `openIn` | `'new-tab' \| 'same-tab'` | Explicit caller preference. This override takes precedence over legacy and platform-based rules. |
| `alwaysNewTab` | `boolean` | Legacy compatibility flag. Only the value `true` forces a new tab. |
| `runtimeMode` | `'host' \| 'embed'` | Chat runtime context. Embed mode always forces a new tab. |
| `currentSource` | `string` | Current chat source or platform identifier. An empty string disables platform comparison and selects the URL fallback when available. |

`currentSource` is required even though the platform-comparison branch is optional. The caller threads this value into the helper instead of allowing the helper to read global platform state. This makes the function deterministic and usable by both host application code and reusable library components.

### Decide New Tab Function

`decideNewTab(input: DecideNewTabInput): boolean` is a pure function. Its result depends only on the supplied input and the cross-origin URL helper used by the final fallback.

The function does not normalize platform names, resolve routes, validate that a URL is reachable, or distinguish browser capabilities. Those responsibilities remain with the caller or with the navigation utilities that consume the result.

## Decision Precedence

The function evaluates rules from highest to lowest priority. Evaluation stops as soon as a branch determines the result.

```mermaid
flowchart TD
    Start["Evaluate Input"] --> Embed{"Embed Runtime?"}
    Embed -->|"Yes"| NewTab["Return New Tab"]
    Embed -->|"No"| ExplicitNew{"Explicit New Tab?"}
    ExplicitNew -->|"Yes"| NewTab
    ExplicitNew -->|"No"| LegacyNew{"Legacy New Tab Flag?"}
    LegacyNew -->|"Yes"| NewTab
    LegacyNew -->|"No"| ExplicitSame{"Explicit Same Tab?"}
    ExplicitSame -->|"Yes"| SameTab["Return Same Tab"]
    ExplicitSame -->|"No"| PlatformData{"Platform Data Available?"}
    PlatformData -->|"Yes"| Compare["Compare Target And Current Platform"]
    Compare --> Different{"Platforms Differ?"}
    Different -->|"Yes"| NewTab
    Different -->|"No"| SameTab
    PlatformData -->|"No"| HasHref{"Destination Exists?"}
    HasHref -->|"No"| SameTab
    HasHref -->|"Yes"| Origin["Compare URL Origin"]
    Origin --> OriginResult["Return Origin Result"]
```

### Priority One: Embed Runtime

When `runtimeMode` is `'embed'`, the function returns `true` immediately. This branch overrides every other input, including an explicit `'same-tab'` preference, because embedded chat content must leave the embedded context through a new tab.

When `runtimeMode` is omitted or set to `'host'`, this branch does not affect behavior.

### Priority Two: Explicit New-Tab Preference

When `openIn` is `'new-tab'`, the function returns `true`. This is the caller's direct navigation instruction and takes precedence over the legacy flag, platform comparison, and URL origin comparison.

### Priority Three: Legacy New-Tab Flag

When `alwaysNewTab` is exactly `true`, the function returns `true`. This preserves compatibility with older callers that used a boolean flag rather than the `openIn` option.

The check is strict: false, null-like values, and omitted values do not activate this branch.

### Priority Four: Explicit Same-Tab Preference

When `openIn` is `'same-tab'`, the function returns `false`, provided that a higher-priority branch has not already returned `true`.

In particular, embed mode wins over this preference. This ordering is intentional and is part of the module's public behavior.

### Priority Five: Platform Comparison

Platform comparison is used only when both conditions are met:

1. `targetPlatform` is neither `undefined` nor `null`.
2. `currentSource` is a non-empty string.

The result is `true` when the target platform differs from the current source, and `false` when they are equal. The policy therefore treats cross-platform navigation as new-tab navigation and same-platform navigation as same-tab navigation.

An empty `currentSource` deliberately disables this branch. This avoids treating an unavailable current platform as a meaningful platform value.

### Priority Six: URL Origin Fallback

If platform comparison is unavailable, the function uses `href` and delegates origin comparison to `isCrossOriginUrl`:

- No `href` returns `false`.
- A cross-origin URL returns `true`.
- A same-origin URL returns `false`.

This fallback preserves behavior for callers that do not provide platform metadata. In production, where applications commonly use distinct hosts, it can identify cross-application navigation. In development, where applications may share an origin, it can degrade to same-tab behavior even when the logical platforms differ.

## Data Flow

The following sequence shows how a caller typically supplies context and consumes the result. The helper itself remains synchronous and side-effect free.

```mermaid
sequenceDiagram
    participant Caller as Navigation Caller
    participant Decision as decideNewTab
    participant Origin as Origin Helper
    participant Browser as Browser Navigation
    Caller->>Decision: Provide destination and runtime context
    Decision->>Decision: Apply precedence rules
    alt Platform comparison is available
        Decision-->>Caller: Return platform comparison result
    else URL fallback is required
        Decision->>Origin: Check destination origin
        Origin-->>Decision: Return origin comparison result
        Decision-->>Caller: Return fallback result
    end
    Caller->>Browser: Navigate using returned tab decision
```

## Behavioral Examples

The examples below illustrate the precedence rules. They are conceptual inputs and expected outputs rather than executable tests.

| Scenario | Important Input | Result |
| --- | --- | --- |
| Embedded chat links to an internal page | `runtimeMode: 'embed'` | New tab |
| Caller explicitly requests a new tab | `openIn: 'new-tab'` | New tab |
| Legacy caller forces a new tab | `alwaysNewTab: true` | New tab |
| Caller requests same tab in host mode | `openIn: 'same-tab'` | Same tab |
| Destination belongs to another platform | `targetPlatform: 'fleet'`, `currentSource: 'tickets'` | New tab |
| Destination belongs to the current platform | `targetPlatform: 'tickets'`, `currentSource: 'tickets'` | Same tab |
| Platform context is unavailable and URL is cross-origin | `currentSource: ''`, cross-origin `href` | New tab |
| No destination is available | `href: null` without an earlier forcing rule | Same tab |

A high-priority rule can override a lower-priority example. For example, an embedded caller with `openIn: 'same-tab'` still receives `true` because embed mode is evaluated first.

## Integration Guidance

A caller should pass the platform context it already owns rather than reconstructing the decision locally. Host application code can pass its current platform identifier, while reusable chat code can pass the runtime source when available.

A typical integration follows this pattern:

```typescript
import { decideNewTab } from '@flamingo-stack/openframe-frontend-core';

const shouldOpenInNewTab = decideNewTab({
  href: destination.href,
  targetPlatform: destination.platform,
  openIn: destination.openIn,
  runtimeMode: runtime.mode,
  currentSource: runtime.source ?? '',
});
```

The returned boolean should then be translated by the caller's navigation layer into anchor target attributes or imperative navigation behavior. The helper should not be called as a substitute for URL safety checks, permission checks, route resolution, or navigation error handling.

## Compatibility And Design Rationale

The module preserves the legacy behavior for host-mode callers while adding two explicit capabilities:

- A caller-threaded `currentSource` value replaces hidden reads of global platform state.
- Embed mode has a dedicated highest-priority rule that always opens destinations in a new tab.

The `alwaysNewTab` option remains supported as a compatibility synonym for the newer `openIn: 'new-tab'` preference. The explicit `openIn` field is preferred for new integrations because it can express both new-tab and same-tab intent.

Centralizing the policy prevents small differences between chat chips, host navigation, and other destination renderers. Any future policy change should be made in this helper and verified against the precedence order rather than implemented independently at each call site.

## Testing Considerations

Tests for this module should cover each precedence boundary and the fallback behavior:

- Embed mode overrides explicit same-tab intent.
- Explicit new-tab intent overrides every lower-priority branch.
- The legacy flag forces a new tab only when it is true.
- Explicit same-tab intent prevents platform and origin fallback decisions.
- Different platforms return true.
- Equal platforms return false.
- A missing or empty current source bypasses platform comparison.
- A missing `href` returns false when no earlier branch applies.
- The URL fallback is used when platform comparison is unavailable.

Because the function is pure, these tests can invoke it directly with table-driven inputs. No browser, router, network connection, or application store is required.

## Operational Notes

The module has no configuration, persistent state, network activity, timers, or asynchronous behavior. Its operational behavior is determined entirely by the values provided by the caller and by the semantics of the cross-origin URL helper.

When diagnosing unexpected tab behavior, inspect values in this order:

1. Runtime mode.
2. Explicit `openIn` preference.
3. Legacy `alwaysNewTab` flag.
4. Target platform and current source.
5. Destination URL and its origin.

This order mirrors the implementation and usually identifies the controlling branch quickly.

## Source And Ownership

- Implementation: [OpenFrame Frontend Core `decide-new-tab.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/decide-new-tab.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
