# Toast Hooks

The Toast Hooks module provides the frontend's small, consistent notification API. It accepts either a message string or structured toast options, translates the public variant vocabulary into the toaster component's vocabulary, and delegates rendering to the shared toaster implementation. It also exposes selected Sonner controls for dismissing notifications and tracking asynchronous promises.

The module is implemented in the OpenFrame OSS Library and consumed at runtime by applications in OpenFrame OSS Frontend. The source file is [`use-toast.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-toast.ts).

## Purpose and Scope

Toast Hooks separates notification callers from the rendering details of the shared toaster. Callers do not need to construct Sonner notifications or know how the UI toaster maps notification variants to visual treatment.

The module is intentionally narrow:

- `ToastOptions` defines the supported structured input.
- `toast` is the primary notification entry point.
- `useToast` returns the notification entry point plus dismiss and promise helpers.
- `normalizeVariant` translates the public `destructive` variant to the toaster's `error` variant.

It does not own notification layout, animation, stacking, or the mounted toast container. Those responsibilities belong to the shared toaster component and the Sonner runtime.

## Module Architecture

```mermaid
flowchart LR
    Caller["Application Caller"] --> ToastApi["toast API"]
    HookApi["useToast Hook"] --> ToastApi
    ToastApi --> Normalize["Variant Normalization"]
    Normalize --> ShowToast["Shared showToast"]
    ShowToast --> ToastUi["Toaster UI"]
    ShowToast --> Sonner["Sonner Runtime"]
    HookApi --> Dismiss["Sonner dismiss"]
    HookApi --> Promise["Sonner promise"]
```

The two public access paths converge on the same `toast` function:

- Direct consumers can call `toast(...)`.
- Hook consumers can call `useToast().toast(...)`, `useToast().dismiss(...)`, or `useToast().promise(...)`.

## Public API

### `ToastOptions`

`ToastOptions` is the structured input contract:

| Property | Type | Description |
| --- | --- | --- |
| `title` | `string` | The primary notification text. |
| `description` | `string` | Optional supporting text. |
| `variant` | `default`, `success`, `destructive`, `info`, `warning`, or `error` | Controls the notification style. |
| `duration` | `number` | Optional display duration passed to the toaster and Sonner. |
| `dismissible` | `boolean` | Optional control for whether the notification can be dismissed. |

Every property is optional. The implementation therefore permits a minimal structured call, although callers should provide a meaningful title or description so the resulting notification is useful.

### `toast`

```typescript
const toast = (options: ToastOptions | string) => ReturnType<typeof showToast>
```

The function supports two input forms:

1. A string is treated as the notification title.
2. An object is destructured and forwarded as structured notification data.

For object input, the function forwards `title`, `description`, `duration`, and `dismissible` unchanged. The `variant` is normalized before it reaches the shared toaster.

### `useToast`

```typescript
const useToast = () => {
  toast: typeof toast
  dismiss: typeof sonnerToast.dismiss
  promise: typeof sonnerToast.promise
}
```

Despite its hook-shaped name, `useToast` does not use React state or lifecycle behavior. It returns an object containing stable module-level behavior and Sonner methods. It can be used where a component or application convention expects a hook-based API.

- `toast` creates a notification through the shared toaster.
- `dismiss` delegates to `sonnerToast.dismiss` and can dismiss an individual notification or the active notifications according to Sonner's API.
- `promise` delegates to `sonnerToast.promise` for promise-based loading, success, and failure notification flows.

## Variant Normalization

The public API accepts `destructive` because it expresses an action or result that should be presented as an error-like notification. The shared toaster uses `error` for that visual category. `normalizeVariant` performs this single compatibility conversion.

```mermaid
flowchart TD
    Input["Incoming ToastOptions"] --> VariantCheck{{"Variant is destructive?"}}
    VariantCheck -->|"Yes"| ErrorVariant["Use error"]
    VariantCheck -->|"No"| MissingCheck{{"Variant is missing?"}}
    MissingCheck -->|"Yes"| DefaultVariant["Use default"]
    MissingCheck -->|"No"| PreserveVariant["Preserve supplied variant"]
    ErrorVariant --> Shared["Call shared showToast"]
    DefaultVariant --> Shared
    PreserveVariant --> Shared
```

The normalization behavior is:

| Input variant | Forwarded variant |
| --- | --- |
| `destructive` | `error` |
| `undefined` | `default` |
| `default`, `success`, `info`, `warning`, or `error` | The same value |

This keeps callers compatible with the public API while ensuring the shared toaster receives its expected variant type.

## Notification Flow

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant Hook as useToast or toast
    participant Normalize as Variant Normalizer
    participant Shared as Shared Toaster API
    participant Sonner as Sonner Runtime
    Caller->>Hook: Supply string or ToastOptions
    alt String input
        Hook->>Shared: Send title from string
    else Structured input
        Hook->>Normalize: Normalize variant
        Normalize-->>Hook: Return default, error, or supplied variant
        Hook->>Shared: Send normalized options
    end
    Shared->>Sonner: Create custom toast
    Sonner-->>Caller: Return toast result
```

The shared `showToast` implementation supplies the rendering boundary. It applies its own defaults for a missing variant, duration, and dismissibility, then creates a custom Sonner toast backed by the shared toast card. Toast Hooks does not duplicate those rendering defaults; it forwards optional values and leaves final presentation behavior to the shared implementation.

## Component Interaction

```mermaid
flowchart TD
    StringInput["String Input"] --> ToastFunction["toast"]
    OptionsInput["ToastOptions Input"] --> ToastFunction
    ToastFunction --> StringBranch{{"Input is a string?"}}
    StringBranch -->|"Yes"| TitleObject["Create title object"]
    StringBranch -->|"No"| OptionObject["Read structured options"]
    OptionObject --> NormalizeVariant["Normalize variant"]
    TitleObject --> ShowToastFunction["showToast"]
    NormalizeVariant --> ShowToastFunction
    ShowToastFunction --> CustomToast["Sonner custom toast"]
    CustomToast --> ToastCard["Shared toast card"]
```

This arrangement gives the module a clear boundary:

- **Toast Hooks** owns the caller-facing contract and variant compatibility.
- **The shared toaster** owns notification defaults and UI composition.
- **Sonner** owns toast lifecycle primitives such as creation, dismissal, and promise handling.

## Usage Patterns

### Simple Message

Use a string when only a title is required:

```typescript
import { toast } from '@flamingo-stack/openframe-frontend-core';

toast('Device saved');
```

The string becomes `{ title: 'Device saved' }` before it is passed to the shared toaster.

### Structured Notification

Use `ToastOptions` when the notification needs supporting text or a specific visual category:

```typescript
import { toast } from '@flamingo-stack/openframe-frontend-core';

toast({
  title: 'Device saved',
  description: 'The device is now available in the inventory.',
  variant: 'success',
  duration: 5000,
  dismissible: true,
});
```

### Destructive Notification

Use `destructive` when the caller is expressing an error-like or destructive outcome. Toast Hooks converts it to the shared toaster's `error` variant:

```typescript
import { toast } from '@flamingo-stack/openframe-frontend-core';

toast({
  title: 'Unable to save device',
  variant: 'destructive',
});
```

### Hook-Based Controls

Use `useToast` when a component needs the common notification function together with Sonner lifecycle helpers:

```typescript
import { useToast } from '@flamingo-stack/openframe-frontend-core';

const { toast, dismiss, promise } = useToast();

toast({ title: 'Starting sync', variant: 'info' });

promise(saveDevice(), {
  loading: 'Saving device',
  success: 'Device saved',
  error: 'Device could not be saved',
});
```

The exact options accepted by `promise` are defined by the installed Sonner version. Toast Hooks does not wrap or transform those arguments.

## Defaults and Error Boundaries

There are two defaulting layers:

1. **Toast Hooks** defaults a missing variant to `default` through `normalizeVariant`.
2. **The shared toaster** defaults duration to 4000 milliseconds and dismissibility to `true` when those values are omitted.

Because Toast Hooks forwards optional values, the shared toaster remains the source of truth for final notification behavior. In particular, the hook does not validate title content, clamp durations, or catch errors from Sonner.

The module also does not catch failures from the application operation associated with a toast. Callers are responsible for choosing success and failure messages, while `useToast().promise` can be used when Sonner's promise lifecycle is appropriate.

## Integration and Dependency Boundaries

Toast Hooks runs as part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its direct runtime dependencies are:

- **Sonner**: supplies the underlying toast runtime, including dismissal and promise helpers.
- **The shared toaster component**: supplies `showToast` and the toaster variant type, and renders the custom toast card.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> CoreArtifact["openframe-frontend-core"]
    CoreArtifact --> ToastHooks["Toast Hooks"]
    ToastHooks --> SharedToaster["Shared Toaster Component"]
    ToastHooks --> SonnerDependency["Sonner"]
    SharedToaster --> SonnerDependency
```

The module has no network protocol, persistence, or server-side state. Notifications are client-side UI effects initiated by application code.

## Maintenance Guidance

When changing Toast Hooks:

- Preserve the string shorthand unless all callers are migrated together.
- Keep public variants and shared toaster variants synchronized.
- Prefer adding normalization at this boundary rather than duplicating variant conversions across callers.
- Avoid moving rendering defaults into the hook unless the shared toaster contract changes intentionally.
- Keep `dismiss` and `promise` aligned with the installed Sonner API so consumers do not receive stale helper behavior.
- Test both string input and structured input, including `destructive` and an omitted variant.

## Testing Considerations

A focused test suite should verify the following observable behavior:

| Scenario | Expected result |
| --- | --- |
| String input | `showToast` receives an object containing the string as `title`. |
| Structured input | Supported fields are forwarded to `showToast`. |
| `destructive` variant | `showToast` receives `error`. |
| Missing variant | `showToast` receives `default`. |
| `success`, `info`, `warning`, and `error` | The supplied variant is preserved. |
| `useToast().dismiss` | The Sonner dismiss function is exposed. |
| `useToast().promise` | The Sonner promise function is exposed. |

These tests should focus on the adapter contract rather than the visual appearance of the shared toast card, which belongs to the toaster component's test surface.

## Summary

Toast Hooks is a lightweight adapter over the shared toaster and Sonner. It standardizes notification inputs, preserves a concise string API, translates `destructive` to `error`, and exposes lifecycle helpers through `useToast`. Its narrow responsibility makes it a stable integration point for frontend features while keeping rendering and notification lifecycle behavior in their respective dependencies.
