# Features Provider Button

The Features Provider Button module provides a reusable client-side sign-in button for supported identity providers. It presents a provider-specific label and icon, prevents duplicate submissions, supports caller-controlled loading state, and isolates click handling from parent surfaces such as modal backdrops.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source component is [`provider-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/provider-button.tsx).

## Purpose And Scope

Features Provider Button standardizes the visible and interactive part of provider-based authentication. It does not perform authentication itself and does not construct provider-specific requests. Instead, the parent authentication flow supplies an `onClick` callback, while the button manages presentation and submission lifecycle concerns.

The module supports these providers:

| Provider Value | Visible Label | Icon Reference |
| --- | --- | --- |
| `microsoft` | Continue with Microsoft | `MicrosoftIcon` |
| `google` | Continue with Google | `GoogleLogoClassicIcon` |
| `slack` | Continue with Slack | `SlackIcon` |
| `github` | Continue with GitHub | `GithubClassicIcon` |
| `apple` | Continue with Apple | `AppleClassicIcon` |

## Architectural Position

The component belongs to the feature-oriented component layer of the shared OpenFrame frontend library. The consuming application supplies authentication behavior, and the shared UI layer supplies the button primitive and deferred icon resolution.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend App"] --> Auth["Authentication Flow"]
    Auth --> Provider["ProviderButton"]
    Provider --> Button["Shared Button Primitive"]
    Provider --> Icons["Deferred Icon Loader"]
    Auth --> Callback["Provider Sign-In Callback"]
    Callback --> Identity["Identity Provider Flow"]
```

### Runtime Dependencies

- **React:** `useState` stores internal submission state, while `createElement` renders the resolved icon component.
- **Shared button primitive:** `Button` receives the semantic button type, outline styling, size, disabled state, icon slot, label, and click handler.
- **Icon loading utility:** `requireIcon` resolves an `IconRef` at render time. The provider configuration stores icon names rather than importing every icon component directly.
- **Application authentication flow:** `onClick` represents the provider-specific sign-in action and may be synchronous or asynchronous.

The component is part of the library artifact pinned by this application at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The provider button itself is defined in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/provider-button.tsx), rather than in the application repository.

## Public Component Contract

The exported component is `ProviderButton`. Its props are defined by the component implementation as follows:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `provider` | `'microsoft' \| 'google' \| 'slack' \| 'github' \| 'apple'` | Required | Selects the display label and icon from `PROVIDER_CONFIG`. |
| `onClick` | `() => Promise<void> \| void` | Required | Runs the parent-provided sign-in action after the event is accepted. |
| `disabled` | `boolean` | `false` | Prevents activation when true. |
| `loading` | `boolean` | `false` | Lets the parent own loading state and prevents activation while true. |

The component does not expose an event object to the callback. Event cancellation, duplicate-activation checks, and loading transitions remain internal to the button.

## Provider Configuration

`PROVIDER_CONFIG` is a closed mapping from the `provider` union to two presentation values:

1. `displayName`, which is used for the button text and accessible label.
2. `icon`, an `IconRef` containing the icon set name resolved by `requireIcon`.

This mapping keeps provider-specific presentation data in one place. Adding a provider requires extending the provider prop union and adding a corresponding configuration entry; otherwise the TypeScript contract and runtime mapping would be out of sync.

The configuration deliberately stores icon references instead of eagerly importing icon implementations. This keeps the button source independent from individual icon modules and allows the icon loader to resolve the required mark when the button is rendered.

## Rendering And Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Button as ProviderButton
    participant Loader as Icon Loader
    participant Parent as Authentication Flow
    participant IdP as Identity Provider
    User->>Button: Select provider button
    Button->>Button: Stop propagation and prevent default
    Button->>Button: Check disabled and loading state
    alt Activation is blocked
        Button-->>User: Keep current state
    else Activation is accepted
        Button->>Button: Set internal loading when externally unmanaged
        Button->>Parent: Invoke onClick callback
        Parent->>IdP: Start provider sign-in
        IdP-->>Parent: Resolve or reject sign-in action
        Parent-->>Button: Resolve or reject callback
        Button->>Button: Clear internal loading when applicable
    end
    Button->>Loader: Resolve provider icon during render
    Loader-->>Button: Return icon component
```

### Initial Render

On each render, the component:

1. Looks up the selected provider in `PROVIDER_CONFIG`.
2. Combines the external `loading` prop with internal loading state.
3. Resolves the provider icon only when the button is not loading.
4. Renders the shared `Button` with an outline variant and default size.

The button has a fixed height of `56px`, full width, bold H6-sized text, and responsive content width styling. The cursor communicates whether the control is ready or waiting.

### Accepted Click

The click handler first calls `stopPropagation()` and `preventDefault()`. This protects authentication controls placed inside clickable containers or modal surfaces from triggering an unrelated parent action.

If neither `disabled` nor the effective loading state is true, the handler invokes `onClick` and waits for its returned promise when applicable.

### Blocked Click

The handler returns without invoking `onClick` when either condition is true:

- `disabled` is true.
- `loading` is true or internal loading is already active.

The rendered `Button` also receives `disabled={disabled || isLoading}`, so the semantic control state matches the handler guard.

## Loading State Model

Features Provider Button supports two loading ownership modes:

```mermaid
flowchart TD
    Start["Render ProviderButton"] --> External["Read external loading prop"]
    External --> Combine["Compute loading as external or internal"]
    Combine --> Ready{{"Is loading active?"}}
    Ready -->|"Yes"| Wait["Disable button, hide icon, show Signing in..."]
    Ready -->|"No"| Idle["Enable button, show provider icon and label"]
    Idle --> Click["Accepted click"]
    Click --> Managed{{"Is external loading managed?"}}
    Managed -->|"No"| Set["Set internal loading true"]
    Managed -->|"Yes"| Invoke["Invoke onClick"]
    Set --> Invoke
    Invoke --> Finish["Wait for callback completion"]
    Finish --> Clear{{"Is external loading managed?"}}
    Clear -->|"No"| Reset["Set internal loading false"]
    Clear -->|"Yes"| Parent["Parent updates loading state"]
    Reset --> Idle
    Parent --> External
```

### Internally Managed Loading

When `loading` is false, an accepted click sets `internalLoading` to true before the callback runs. The button then:

- Becomes disabled.
- Replaces the provider icon with no left icon.
- Displays `Signing in...`.
- Uses a wait cursor.
- Clears internal loading in `finally`, whether the callback resolves or rejects.

This prevents repeated submissions while an asynchronous sign-in operation is in progress.

### Externally Managed Loading

When `loading` is true, the component does not modify `internalLoading`. The parent is responsible for changing the prop after the authentication operation progresses or completes. This mode is useful when the surrounding authentication flow owns a broader loading state or coordinates several controls.

The component still blocks activation and renders the loading presentation while the external prop is true.

## Error Handling

The component catches errors thrown by `onClick` and logs a provider-specific message using `console.error`:

```text
<provider> sign-in error: <error>
```

Errors are not rethrown by the button. The `finally` block still resets internal loading when the component owns that state. User-facing error reporting, retry behavior, and authentication-specific recovery remain responsibilities of the parent flow.

## Accessibility And Interaction Semantics

- The underlying control is explicitly rendered with `type="button"`, preventing accidental form submission when placed inside a form.
- `aria-label` matches the provider-specific display label, such as `Continue with Google`.
- The semantic disabled state is applied whenever the caller disables the button or a sign-in action is loading.
- The provider icon is omitted during loading so the status text has visual priority.
- The click event is prevented from bubbling and from invoking a default browser action.

The component does not define a separate progress indicator or status announcement. Consumers that need richer status announcements should provide them in the surrounding authentication flow.

## Styling And Visual States

The shared `Button` receives these visual inputs:

- `variant="outline"`
- `size="default"`
- `h-[56px]`
- `w-full`
- Bold H6 text styling
- Hover background styling from the shared design system
- `cursor-pointer` when ready
- `cursor-wait` while loading

Provider-specific branding is represented by the resolved icon. The text remains consistent across providers through the `Continue with ...` label pattern.

## Integration Guidance

A consuming authentication surface should:

1. Pass one of the five supported provider values.
2. Implement `onClick` as the provider-specific sign-in operation.
3. Decide whether loading is local to this button or owned by the parent flow.
4. Use `disabled` for policy or availability constraints that are independent of an active sign-in request.
5. Handle user-facing authentication failures outside the button, because the component only logs callback errors.

Conceptually, the integration boundary is:

```typescript
<ProviderButton
  provider="google"
  onClick={startGoogleSignIn}
  loading={isAuthenticationPending}
  disabled={isAuthenticationUnavailable}
/>
```

The example illustrates the component contract; the actual authentication callback and state variables belong to the consuming application.

## Operational Considerations

- **Duplicate submissions:** Internal or external loading state prevents repeated callback invocation.
- **Parent event interference:** Event cancellation keeps the control isolated from modal backdrops and clickable ancestors.
- **Icon loading:** Icon resolution is reference-based and occurs through the shared icon-loading utility.
- **Failure recovery:** Internally managed loading always resets after callback completion, including rejected promises.
- **Provider expansion:** New providers must be added to the union and configuration map together, with a corresponding icon reference.
- **Authentication ownership:** The component is presentation-oriented; token exchange, redirects, popup handling, and session establishment are outside its scope.

## Source And Ownership

The Features Provider Button module is owned by the shared OpenFrame frontend library and consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package. The definitive implementation and its current source context are available in [`provider-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/provider-button.tsx).
