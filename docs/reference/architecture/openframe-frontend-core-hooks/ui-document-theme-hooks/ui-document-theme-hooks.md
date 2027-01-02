# Ui Document Theme Hooks

The Ui Document Theme Hooks module provides a small, client-side React interface for reading and reactively following the resolved theme on the document root. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by OpenFrame frontend applications that need theme-aware rendering, including icon presentation.

The module has two public components:

- `readDocumentTheme` reads the current theme synchronously for event handlers or other imperative code.
- `useDocumentTheme` exposes the same theme to React rendering and updates when the document theme attribute changes.

## Module Context

Ui Document Theme Hooks belongs to the UI hooks area of OpenFrame Frontend Core. It does not own theme selection or persistence. Instead, it observes the theme attribute on the root HTML element and normalizes the attribute value through the shared `namedIconTheme` utility.

The implementation is in the upstream library source:

- [`use-document-theme.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-document-theme.ts)

The consuming application receives this behavior through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The dependency is currently recorded as `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` in the OpenFrame OSS Frontend ecosystem metadata.

## Responsibilities

Ui Document Theme Hooks has four focused responsibilities:

1. Read the theme attribute from `document.documentElement`.
2. Normalize the raw attribute value to the `NamedIconTheme` union.
3. Subscribe to changes of only the relevant document attribute.
4. Provide a server-render fallback that resolves to the library's default theme.

It intentionally does not:

- Write or mutate the document theme.
- Store a user preference.
- Listen to system color-scheme media queries.
- Fetch configuration from an API.
- Coordinate a broader dynamic-theme context.

## Architecture Overview

The module is an adapter between the DOM theme state and React's external-store subscription model.

```mermaid
flowchart LR
    ThemeOwner["Theme owner"] --> RootHtml["document.documentElement"]
    RootHtml --> ThemeAttribute["Theme attribute"]
    ThemeAttribute --> ReadTheme["readDocumentTheme"]
    ThemeAttribute --> MutationObserver["MutationObserver"]
    MutationObserver --> Subscribe["subscribe"]
    Subscribe --> SyncStore["useSyncExternalStore"]
    ReadTheme --> SyncStore
    SyncStore --> ReactView["Theme-aware React view"]
    NamedTheme["namedIconTheme"] --> ReadTheme
    NamedTheme --> ServerSnapshot["Server snapshot"]
    ServerSnapshot --> SyncStore
```

### Component Relationships

| Component | Role | Input | Output |
| --- | --- | --- | --- |
| `readDocumentTheme` | Imperative DOM reader | The current root theme attribute | `NamedIconTheme` |
| `subscribe` | External-store subscription | React change callback | Observer cleanup function |
| `useDocumentTheme` | React hook | No arguments | Current `NamedIconTheme` |
| `namedIconTheme` | Shared normalizer | A nullable string | `light` or `dark` |
| `MutationObserver` | DOM change detector | Root attribute mutations | Change notification |

`subscribe` is an internal implementation detail. It is included in the relationship table because it explains how `useDocumentTheme` remains synchronized without polling.

## Theme Resolution

Theme resolution is deliberately conservative. The shared normalizer returns `light` only when the raw value is exactly `light`; every other value, including `dark`, a missing attribute, an empty value, or an unexpected value, resolves to `dark`.

```typescript
function namedIconTheme(value: string | null | undefined): NamedIconTheme {
  return value === 'light' ? 'light' : 'dark'
}
```

This behavior gives the hook a stable default and prevents unrecognized document state from producing an invalid theme value.

### Resolution Matrix

| Root theme attribute | Resolved theme |
| --- | --- |
| `light` | `light` |
| `dark` | `dark` |
| Missing | `dark` |
| Empty | `dark` |
| Any other value | `dark` |

The implementation reads the attribute through the shared theme-attribute constant rather than hard-coding the attribute name in the hook. The source documentation describes that attribute as the page's `data-theme` value on the root HTML element.

## `readDocumentTheme`

`readDocumentTheme` is the imperative access point:

```typescript
export function readDocumentTheme(): NamedIconTheme {
  return namedIconTheme(document.documentElement.getAttribute(THEME_ATTRIBUTE))
}
```

### Behavior

1. Access the document root through `document.documentElement`.
2. Read the configured theme attribute.
3. Pass the nullable attribute value to `namedIconTheme`.
4. Return either `light` or `dark`.

This function is useful when code is already running in an event handler or another browser-only callback and needs the current theme without introducing a separate render dependency. It is not a server-safe reader because it directly accesses `document`.

## `useDocumentTheme`

`useDocumentTheme` adapts the document theme to React with `useSyncExternalStore`:

```typescript
export function useDocumentTheme(): NamedIconTheme {
  return useSyncExternalStore(
    subscribe,
    readDocumentTheme,
    () => namedIconTheme(null),
  )
}
```

The three arguments have distinct purposes:

- **Subscribe function:** Registers a `MutationObserver` and invokes React's callback whenever the theme attribute changes.
- **Client snapshot:** Reuses `readDocumentTheme` to obtain the current browser value.
- **Server snapshot:** Resolves `null` through `namedIconTheme`, producing `dark` during server rendering.

The hook has no arguments and returns a normalized `NamedIconTheme`. Consumers should treat the result as the resolved theme, not as the raw attribute value.

## Change Detection

The internal subscription observes the root element with an attribute filter containing only the theme attribute:

```typescript
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [THEME_ATTRIBUTE],
  })
  return () => observer.disconnect()
}
```

This design has several important properties:

- It reacts to theme changes without polling.
- It ignores unrelated root attributes.
- It creates a cleanup function that disconnects the observer.
- It lets React decide when to re-read the snapshot and re-render.
- It avoids coupling the hook to the code that changes the theme.

### Theme Update Flow

```mermaid
sequenceDiagram
    participant Owner as Theme owner
    participant Root as Root HTML element
    participant Observer as MutationObserver
    participant React as React external store
    participant View as Theme-aware view
    Owner->>Root: Update theme attribute
    Root-->>Observer: Attribute mutation
    Observer->>React: Invoke onChange
    React->>Root: Read current attribute
    Root-->>React: Raw theme value
    React->>React: Normalize to light or dark
    React->>View: Re-render when snapshot changes
```

The observer callback does not itself parse or store the theme. It only signals React that the external store may have changed. React then obtains the current snapshot through `readDocumentTheme`.

## Rendering and Hydration

The hook supplies a server snapshot because `useSyncExternalStore` requires a consistent value during server rendering. The server snapshot calls `namedIconTheme(null)`, which resolves to `dark`.

```mermaid
flowchart TD
    RenderStart["Render begins"] --> Environment{{"Browser or server?"}}
    Environment -->|"Browser"| ClientRead["Read root theme attribute"]
    Environment -->|"Server"| ServerRead["Use null server snapshot"]
    ClientRead --> Normalize["Normalize theme"]
    ServerRead --> Normalize
    Normalize --> ThemeValue["NamedIconTheme result"]
    ThemeValue --> RenderOutput["Render theme-aware output"]
```

Applications should ensure that the initial document theme is established consistently when server-rendered markup is hydrated. The hook itself supplies the deterministic server fallback, but it does not set the root attribute or resolve an application-specific preference.

## Public API

### `readDocumentTheme`

| Property | Description |
| --- | --- |
| Signature | `readDocumentTheme(): NamedIconTheme` |
| Arguments | None |
| Environment | Browser-only because it reads `document` |
| Result | `light` when the theme attribute is exactly `light`, otherwise `dark` |
| Side effects | None; performs a synchronous read |

### `useDocumentTheme`

| Property | Description |
| --- | --- |
| Signature | `useDocumentTheme(): NamedIconTheme` |
| Arguments | None |
| Result | The current normalized document theme |
| Updates | Re-renders after the root theme attribute changes |
| Server behavior | Returns `dark` through the server snapshot |
| Cleanup | Disconnects its `MutationObserver` subscription |

## Usage Pattern

A theme-aware component can use the hook during rendering and use the reader in an imperative callback when it needs the current value at callback time:

```typescript
'use client'

import { readDocumentTheme, useDocumentTheme } from '@flamingo-stack/openframe-frontend-core'

export function ThemeAwareIcon() {
  const theme = useDocumentTheme()

  function inspectTheme() {
    const currentTheme = readDocumentTheme()
    console.log(currentTheme)
  }

  return (
    <button type="button" data-theme={theme} onClick={inspectTheme}>
      Inspect theme
    </button>
  )
}
```

The example illustrates the intended division of labor:

- `useDocumentTheme` drives rendered output.
- `readDocumentTheme` reads the latest browser state inside an event handler.
- Neither API changes the theme; another application-owned mechanism must update the root attribute.

## Lifecycle and Resource Management

The lifecycle is managed by React and the external-store contract:

```mermaid
stateDiagram-v2
    [*] --> Unsubscribed
    Unsubscribed --> Subscribed: "Component subscribes"
    Subscribed --> Notified: "Theme attribute changes"
    Notified --> Subscribed: "React reads snapshot"
    Subscribed --> Unsubscribed: "Component unmounts"
    Unsubscribed --> [*]
```

When a component using `useDocumentTheme` mounts, React may establish the subscription. The hook creates one `MutationObserver` for that subscription. When React removes the subscription, the returned cleanup function disconnects the observer, preventing the observer from retaining unnecessary work after unmount.

## Integration Boundaries

Ui Document Theme Hooks sits at the boundary of several concerns:

- **Theme producer:** An application or theme system writes the root theme attribute.
- **Theme normalizer:** `namedIconTheme` converts arbitrary or absent values to the supported union.
- **DOM platform:** `MutationObserver` reports changes to the root element.
- **React rendering:** `useSyncExternalStore` provides consistent snapshots and lifecycle-safe subscriptions.
- **Theme-aware consumers:** Components use the returned value to select icons or other visual variants.

```mermaid
flowchart LR
    Producer["Application theme producer"] --> Dom["Root theme attribute"]
    Dom --> Reader["readDocumentTheme"]
    Dom --> Observer["MutationObserver"]
    Reader --> Normalizer["namedIconTheme"]
    Observer --> Store["useSyncExternalStore"]
    Normalizer --> Store
    Store --> Consumers["Theme-aware consumers"]
```

The module remains intentionally narrow: theme ownership stays outside the hook, while observation and React synchronization stay inside it.

## Operational Considerations

### Browser Availability

`readDocumentTheme` and the client snapshot require a browser document. Components importing the hook should follow the application's client-component conventions. The server snapshot prevents server rendering from needing a document, but it does not make imperative calls to `readDocumentTheme` server-safe.

### Unexpected Values

Consumers should not branch on raw strings from the DOM. The public APIs already normalize values to `light` or `dark`, and unknown values intentionally fall back to `dark`.

### Attribute Ownership

The hook observes but does not write the root theme attribute. If a theme switcher changes a different attribute, changes a nested element, or changes a value outside the configured theme attribute, Ui Document Theme Hooks will not receive a notification.

### Observer Scope

The observer is restricted to attributes on `document.documentElement` and filtered to the theme attribute. This keeps unrelated DOM changes from causing theme reads and React updates.

## Testing Guidance

Tests for this module should cover the observable contract rather than the internal observer implementation alone:

1. A `light` root attribute returns `light`.
2. A `dark` root attribute returns `dark`.
3. A missing or unexpected attribute returns `dark`.
4. A subscribed component updates after the theme attribute changes.
5. Unrelated root attribute changes do not trigger theme updates.
6. Subscription cleanup disconnects the observer on unmount.
7. The server snapshot resolves to `dark` without accessing the document.

When testing the hook in a DOM environment, mock or provide `MutationObserver` and mutate the root element's configured theme attribute. Avoid testing the hook by changing implementation details such as the private `subscribe` function's name or local structure.

## Summary

Ui Document Theme Hooks is a focused document-theme adapter from OpenFrame Frontend Core. `readDocumentTheme` provides a synchronous normalized browser read, while `useDocumentTheme` provides a React-compatible subscription backed by `MutationObserver` and `useSyncExternalStore`. Exact `light` is preserved, all other values resolve to `dark`, and server rendering uses the same deterministic dark fallback. The module observes theme state without owning or mutating it, allowing application-level theme systems and theme-aware components to remain decoupled.
