# Hooks Use Toast

The Hooks Use Toast module provides the application-facing API for displaying transient toast notifications. It is implemented in the OpenFrame Frontend Core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The module offers a small, stable wrapper around two notification layers:

- `showToast`, from the shared toaster component, renders the application's toast card and applies the visual variant.
- `sonner`, used directly for lifecycle-oriented operations such as dismissal and promise-backed notifications.

Source implementation: [OpenFrame Frontend Core `use-toast.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-toast.ts).

## Module Position

Hooks Use Toast belongs to the `hooks` area of OpenFrame Frontend Core. The current application consumes that library through the pinned package preview artifact `@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    Caller["Application Feature"] --> Hook["Hooks Use Toast"]
    Hook --> Normalizer["Variant Normalization"]
    Normalizer --> ShowToast["Shared showToast API"]
    ShowToast --> Card["Toast Card"]
    Card --> Sonner["Sonner Renderer"]
    Hook --> Lifecycle["Sonner Lifecycle API"]
    Lifecycle --> Sonner
```

## Responsibilities

Hooks Use Toast has four focused responsibilities:

1. Accept either a short string or a structured toast configuration.
2. Normalize the public `destructive` variant to the toaster's `error` variant.
3. Delegate visual notification creation to `showToast`.
4. Expose imperative notification operations through `useToast`.

The module does not own application state, persist notifications, call a backend, or render the global toaster container itself. Rendering is supplied by the shared toaster implementation and its mounted `Toaster` component.

## Public API

### `ToastOptions`

`ToastOptions` describes the structured input accepted by `toast`:

| Field | Type | Purpose |
| --- | --- | --- |
| `title` | `string` | Primary notification text. |
| `description` | `string` | Supporting notification text. |
| `variant` | `default \| success \| destructive \| info \| warning \| error` | Semantic and visual notification category. |
| `duration` | `number` | Display duration passed to the toaster implementation. |
| `dismissible` | `boolean` | Controls whether the user can dismiss the notification. |

Every field is optional. The implementation therefore supports minimal notifications such as a title-only toast and allows the shared toaster to apply its own defaults when duration or dismissibility is omitted.

### `toast`

`toast` is the primary notification function. It accepts either a string or a `ToastOptions` object:

```typescript
import { toast } from '@flamingo-stack/openframe-frontend-core/hooks/use-toast';

toast('Changes saved');

toast({
  title: 'Device Updated',
  description: 'The device configuration is now active.',
  variant: 'success',
  duration: 5000,
  dismissible: true,
});
```

When passed a string, the function creates a title-only notification. When passed an object, it forwards the supported fields to `showToast` after variant normalization.

The function returns the value returned by `showToast`. The exact identifier or handle is owned by the underlying Sonner integration and should be treated as opaque by callers.

### `useToast`

`useToast` returns an object containing three operations:

| Operation | Source | Use |
| --- | --- | --- |
| `toast` | Module-level `toast` wrapper | Create a standard application toast. |
| `dismiss` | `sonnerToast.dismiss` | Dismiss one notification or the active notification set according to Sonner's API. |
| `promise` | `sonnerToast.promise` | Bind notification states to an asynchronous operation according to Sonner's promise API. |

Although `toast` is a module-level function, `useToast` makes it convenient to consume the notification API from React components while keeping the lifecycle operations available from the same returned object.

## Variant Normalization

The public API retains `destructive` for compatibility with common UI naming, while the shared toaster uses `error` for the rendered error state. The private normalization function performs the only translation required by this module.

```mermaid
flowchart TD
    Input["Toast Variant"] --> Decision{"Is Variant Destructive?"}
    Decision -->|"Yes"| Error["Use error"]
    Decision -->|"No"| Present{"Was A Variant Provided?"}
    Present -->|"No"| Default["Use default"]
    Present -->|"Yes"| Preserve["Preserve Variant"]
```

The normalization behavior is:

| Input | Value sent to `showToast` |
| --- | --- |
| `destructive` | `error` |
| `undefined` | `default` |
| Any other supported variant | The same variant |

This keeps callers insulated from the shared toaster's internal naming while preserving the other semantic variants unchanged.

## Request Flow

A standard notification follows this path:

```mermaid
sequenceDiagram
    participant Feature as Application Feature
    participant Hook as Hooks Use Toast
    participant Shared as Shared showToast
    participant Sonner as Sonner
    participant Surface as Toast Card Surface
    Feature->>Hook: Call toast with string or options
    Hook->>Hook: Normalize variant
    Hook->>Shared: Pass normalized options
    Shared->>Sonner: Create custom toast
    Sonner->>Surface: Mount Toast Card
    Surface-->>Feature: Display notification to user
```

For a string input, Hooks Use Toast constructs a title-only request before delegating. For an object input, it forwards `title`, `description`, `duration`, and `dismissible`, together with the normalized variant.

## Rendering And Defaults

The shared `showToast` implementation supplies the presentation boundary. It accepts either a string or structured options, applies defaults, and calls Sonner's custom-toast API with a `ToastCard` renderer.

The observed defaults in the shared implementation are:

- Variant: `default`
- Duration: `4000` milliseconds
- Dismissibility: `true`

These defaults apply when the corresponding fields are omitted. Hooks Use Toast does not duplicate the duration or dismissibility defaults; it passes omitted values through so the shared toaster remains the source of truth.

The global `Toaster` component is responsible for mounting Sonner's notification surface. Its observed defaults place notifications at the bottom-right with a `24`-pixel offset and an `8`-pixel gap. A consuming application must mount the shared toaster surface for calls to be visible.

## Promise And Dismissal Operations

The `toast` wrapper is intended for ordinary notifications. For asynchronous workflows, `useToast().promise` exposes Sonner's promise operation directly. This is useful when a caller wants notification behavior tied to pending, fulfilled, and rejected states rather than manually issuing separate notifications.

Likewise, `useToast().dismiss` exposes Sonner's dismissal behavior without adding another abstraction layer. Because these methods are delegated directly, their accepted arguments and return values follow the installed Sonner version rather than `ToastOptions`.

```typescript
const { toast: notify, promise, dismiss } = useToast();

notify({ title: 'Starting Import', variant: 'info' });

await promise(importRecords(), {
  loading: 'Importing records',
  success: 'Records imported',
  error: 'Import failed',
});

dismiss();
```

The promise example illustrates the intended delegation model. Callers should consult the installed Sonner type definitions when relying on advanced promise or dismissal options.

## Integration Model

Hooks Use Toast is a library module rather than a feature-specific service. Feature modules can call it after local validation, mutation completion, or error handling without needing to know how toast cards are rendered.

```mermaid
flowchart TD
    Event["Feature Event"] --> Decision{"User Feedback Needed?"}
    Decision -->|"No"| Return["Continue Feature Flow"]
    Decision -->|"Yes"| Build["Build Toast Input"]
    Build --> Adapter["Hooks Use Toast"]
    Adapter --> Normalize["Normalize Variant"]
    Normalize --> Render["Shared Toaster Rendering"]
    Render --> Feedback["User Sees Feedback"]
```

This separation provides a consistent notification vocabulary across unrelated features while keeping presentation and lifecycle behavior centralized.

## Usage Guidance

### Choose A String For Simple Confirmation

Use a string when the notification needs only a short title.

```typescript
toast('Profile updated');
```

### Choose Structured Options For Context

Use `ToastOptions` when the user needs a description, semantic variant, custom duration, or explicit dismissibility.

```typescript
toast({
  title: 'Unable to Save',
  description: 'Check the required fields and try again.',
  variant: 'error',
});
```

### Use `destructive` When Matching Existing UI Vocabulary

`destructive` is intentionally supported and is converted to `error` before rendering. New code may use either supported spelling, but teams should choose one convention consistently within a feature.

### Keep Toasts Actionable

Toast content should explain what happened and, when appropriate, what the user can do next. Avoid placing sensitive data, credentials, or large payloads in transient notification text.

### Use Promise Notifications For Long-Running Work

When an operation has clear pending, success, and error states, prefer the promise method returned by `useToast` over manually coordinating several independent notifications.

## Error And Lifecycle Considerations

Hooks Use Toast does not catch or transform errors from Sonner or from application operations. A caller remains responsible for handling rejected promises and deciding whether an error should be surfaced.

The module also does not retain a registry of active notifications. Dismissal and promise state are handled by Sonner. This means lifecycle behavior, notification identifiers, and promise-specific options should be treated as implementation details of the installed Sonner integration.

## Testing Considerations

Tests for callers should generally verify the notification contract at the module boundary:

- A string input becomes a title-only request.
- A structured input preserves title, description, duration, and dismissibility.
- `destructive` is translated to `error`.
- An omitted variant becomes `default`.
- `useToast().dismiss` and `useToast().promise` are exposed.

Tests should avoid asserting Sonner's internal DOM structure or generated identifiers. Those concerns belong to the shared toaster implementation and the Sonner dependency.

## Maintenance Notes

When changing this module, preserve the following boundaries:

1. Keep `ToastOptions` as the application-facing contract.
2. Continue normalizing `destructive` before calling `showToast`.
3. Avoid duplicating shared toaster defaults in this hook.
4. Keep direct Sonner lifecycle methods delegated through `useToast` unless the public contract intentionally changes.
5. Update callers and tests if a variant name or option semantics changes.

The implementation is small by design: visual behavior belongs to the shared UI toaster, while Hooks Use Toast provides the stable convenience API used by application code.
