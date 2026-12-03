# Layout Back Button

The Layout Back Button module provides the standard back-navigation control for OpenFrame detail pages. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application through the shared frontend component library.

The control consistently renders a left chevron and label above a page title. It can behave as either a semantic button or a real link, and it can optionally preserve the browser's same-site history behavior while still providing a safe fallback destination for direct arrivals.

## Module Overview

| Area | Details |
| --- | --- |
| Library | `@flamingo-stack/openframe-frontend-core` |
| Source file | `src/components/layout/back-button.tsx` |
| Primary export | `BackButton` |
| Props contract | `BackButtonProps` |
| Default export | `BackButton` |
| Default label | `Back` |
| Default element mode | Button |
| Link mode | Enabled when `href` is supplied |
| History-aware mode | Enabled with `historyBack` and `href` |

The verified implementation source is [`back-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/back-button.tsx).

## Responsibilities

The module has four closely related responsibilities:

1. **Provide a shared visual language.** Every instance uses the generated `Chevron02LeftIcon`, a text label, and the shared `Button` component's link styling.
2. **Choose the correct interaction primitive.** Without `href`, the control is a button that invokes button behavior and `onClick`. With `href`, it is rendered as an anchor through the shared `Link` shim.
3. **Support resilient navigation.** `historyBack` returns to an earlier same-site page when one is available, preserving the prior URL and its filters, pagination, and sorting. Otherwise, the supplied `href` remains the destination.
4. **Preserve layout stability.** The exported skeleton class describes the expected loading footprint so a loading state can reserve space without shifting the title or surrounding content.

## Architecture

The component is a small adapter around shared presentation and navigation primitives. The `BackButton` owns mode selection and history policy; the underlying library components own button styling, link behavior, icon rendering, and class-name composition.

```mermaid
flowchart TD
    Page["Detail Page"] --> BackButton["BackButton"]
    BackButton --> Mode["Select button or link mode"]
    BackButton --> Layout["Apply layout and label structure"]
    Mode --> Button["Shared Button"]
    Mode --> Link["Shared Next Link shim"]
    Layout --> Icon["Chevron02LeftIcon"]
    Layout --> Text["Label text"]
    BackButton --> History["Same-site history check"]
    History --> Browser["Browser Navigation API or History API"]
```

### Source-Level Dependencies

The implementation imports the following collaborators:

- `Link` from the library's Next navigation shim. This allows link mode to retain application-specific routing behavior while presenting an anchor-like interface.
- `cn` from the library's class-name utility. It combines the fixed placement class with an optional caller-provided class.
- `Chevron02LeftIcon` from the generated icon set. It supplies the leading visual affordance.
- `Button` from the shared UI layer. In button mode it renders the control directly; in link mode, `asChild` makes the shared button styling wrap the link.

The module does not fetch data, call an API, mutate application stores, or own route definitions. Navigation is delegated to the browser or to the `href` supplied by the caller.

## Component Contract

### `BackButtonProps`

`BackButtonProps` extends `React.ButtonHTMLAttributes<HTMLButtonElement>` while omitting `children`. This prevents callers from replacing the module's required chevron-and-label structure. The component still accepts common button attributes, including accessibility attributes, IDs, titles, data attributes, and event handlers.

| Prop | Type | Default | Meaning |
| --- | --- | --- | --- |
| `label` | `string` | `Back` | Visible text rendered beside the chevron. |
| `href` | `string` | Not set | Destination that turns the control into a real link. It is also the fallback destination for history-aware mode. |
| `historyBack` | `boolean` | `false` | When true, use same-site browser history for an ordinary primary click when an earlier same-site entry exists. Requires `href` to have an effect. |
| `onClick` | `React.MouseEventHandler<HTMLButtonElement>` | Not set | Button handler in button mode, or shared click handler in link mode. |
| `type` | `React.ButtonHTMLAttributes` value | `button` | Button type used only in button mode. |
| `className` | `string` | Not set | Additional classes merged with the component's fixed placement class. |
| Other button attributes | React button attributes | — | Forwarded in button mode; compatible shared attributes are forwarded in link mode. |

The component intentionally does not expose `children`. The chevron and label remain consistent across pages, which prevents individual pages from creating visually divergent back controls.

## Rendering Modes

### Button Mode

When `href` is absent, `BackButton` renders the shared `Button` with `variant="link"`, `noPaddingX`, and the requested button `type`. The remaining props are forwarded to that button. This mode is appropriate when the caller owns the navigation action, such as closing a view, changing local state, or invoking a guarded transition.

```tsx
<BackButton
  label="Cancel"
  onClick={() => closeEditor()}
/>
```

The default `type` is `button`, which avoids accidental form submission when the control is placed inside a form. Callers can explicitly provide another button type when that behavior is intentional.

### Link Mode

When `href` is present, the component renders the shared `Button` with `asChild`. The child is the library's `Link` component, so the resulting control behaves as a real link. This preserves browser and accessibility behaviors such as opening the destination in a new tab, prefetching where supported, and using link context-menu actions.

```tsx
<BackButton
  label="All Devices"
  href="/devices"
/>
```

Button-only attributes that do not apply to anchors are removed before the remaining shared props are passed to `Link`. The omitted attributes are `disabled`, `form`, `formAction`, `formEncType`, `formMethod`, `formNoValidate`, `formTarget`, `name`, and `value`.

### History-Aware Link Mode

`historyBack` is meaningful only when `href` is also supplied. In that configuration, an ordinary primary click first checks whether the current tab has an earlier same-site entry:

1. The Navigation API is preferred when available.
2. Its `canGoBack` flag must be true.
3. The current entry index must be greater than zero.
4. If the Navigation API is unavailable, the implementation falls back to `window.history.length` and a same-origin `document.referrer`.
5. If the check succeeds, the click is prevented and `window.history.back()` is called.
6. If the check fails, the normal `href` navigation proceeds.

This gives users browser-like back behavior during in-app navigation while keeping shared links, direct arrivals, and new-tab entry points functional.

## Navigation Decision Flow

```mermaid
flowchart TD
    Start["User activates BackButton"] --> HasHref{"href supplied?"}
    HasHref -->|"No"| ButtonAction["Run button behavior and onClick"]
    HasHref -->|"Yes"| HistoryEnabled{"historyBack enabled?"}
    HistoryEnabled -->|"No"| LinkAction["Follow href as a real link"]
    HistoryEnabled -->|"Yes"| Modified{"Modified or non-primary click?"}
    Modified -->|"Yes"| LinkAction
    Modified -->|"No"| SameSite{"Earlier same-site history exists?"}
    SameSite -->|"Yes"| BrowserBack["Prevent default and call history.back()"]
    SameSite -->|"No"| LinkAction
```

## Click Handling Semantics

History-aware link mode deliberately avoids overriding browser link gestures. The handler returns to native link behavior when any of the following is true:

- The event was already prevented by a caller handler.
- The click is not the primary left-button click.
- `metaKey`, `ctrlKey`, `shiftKey`, or `altKey` is pressed.
- No earlier same-site history entry is available.

The caller's `onClick` is invoked before the history decision. Consequently, a caller can prevent navigation by calling `event.preventDefault()`. If the event remains eligible and same-site history exists, the component prevents the link's default navigation and calls the browser history API.

```mermaid
sequenceDiagram
    participant User
    participant Back as BackButton
    participant Handler as Caller handler
    participant Browser
    User->>Back: Primary click
    Back->>Handler: Invoke shared onClick
    alt Event is prevented or modified
        Handler-->>Back: Prevented or modified event
        Back-->>Browser: Keep native link behavior unchanged
    else Same-site history is available
        Back->>Browser: Prevent default
        Back->>Browser: history.back()
    else No same-site history
        Back-->>Browser: Follow href
    end
```

## Layout and Visual Structure

The rendered content is fixed to two children:

1. `Chevron02LeftIcon` with `size-6 shrink-0` classes.
2. A span containing the selected label and the `text-h4` class.

The outer control receives `self-start`, placing it at the start of the page column. Horizontal padding is removed through `noPaddingX`, while the shared link variant supplies the common interactive treatment.

The component is intended to sit above a page title rather than inside the title itself. Its layout contract is summarized by the implementation comment and the fixed `BACK_BUTTON_LAYOUT_CLASS` constant.

### Loading Footprint

`BACK_BUTTON_SKELETON_CLASS` is exported for loading states:

```text
h-11 w-40 rounded-md md:h-12
```

It reserves a default button height of 44 pixels, increasing to 48 pixels at the medium breakpoint, with a representative label width. A page can use this class for a skeleton or placeholder without reproducing the component's internal markup.

## Integration Guidance

Use the Layout Back Button when a detail page needs the standard back affordance. Select the mode based on who owns the transition:

| Situation | Recommended configuration |
| --- | --- |
| Local action or guarded state transition | Omit `href` and provide `onClick`. |
| Stable destination known by the page | Provide `href`. |
| Return to the previous in-app list while preserving its URL state | Provide both `href` and `historyBack`. |
| User may open the destination in a new tab | Use `href`; link mode preserves modified-click behavior. |
| Button appears in a form | Keep the default `type="button"` unless submission is explicitly required. |
| Loading state precedes the control | Use `BACK_BUTTON_SKELETON_CLASS` for the reserved footprint. |

A typical history-aware detail-page integration is:

```tsx
<BackButton
  label="Back to Tickets"
  href="/tickets"
  historyBack
/>
```

The `href` should be a valid, intentional fallback route. History-aware behavior is an enhancement to that destination, not a replacement for it.

## Runtime Behavior and Boundaries

### Same-Site Detection

`hasSameSiteHistory` is client-only. It immediately returns false when `window` is unavailable, making the component safe to render during server-side rendering or static generation.

When the Navigation API exists, the implementation uses its same-origin entry model and checks both `canGoBack` and the current entry index. In older environments, it attempts to parse `document.referrer` and compares its origin with `window.location.origin`. Malformed or inaccessible referrers are treated as having no same-site history.

### Fallback Guarantees

The component never calls `history.back()` merely because `historyBack` is true. It requires a positive same-site history result. This protects users who arrive through a shared URL, open the detail page in a new tab, or enter the application from another origin: those users follow the supplied `href` instead of leaving the application unpredictably.

### Prop Forwarding Boundary

Button mode forwards the remaining button props directly. Link mode performs a deliberate compatibility boundary: anchor-safe shared props and handlers are forwarded, while button-only form and state attributes are omitted. This keeps the rendered element semantically aligned with its interaction mode.

## Testing Considerations

Tests or manual verification should cover both rendering modes and each navigation branch:

- Default label renders as `Back`.
- A custom `label` renders beside the left chevron.
- No `href` produces button behavior and invokes `onClick`.
- `href` produces link behavior and preserves the destination for ordinary and modified clicks.
- `historyBack` without `href` does not attempt browser history navigation.
- An eligible primary click uses `history.back()` when same-site history exists.
- A missing same-site history entry follows `href`.
- A caller's `preventDefault()` suppresses history navigation.
- Modified clicks do not get intercepted.
- Button-only props do not leak into link mode.
- The skeleton class reserves the expected responsive footprint.
- Server-side rendering does not access `window` or `document`.

## Maintenance Notes

Keep navigation policy in this module rather than recreating back links in individual pages. Changes to the shared `Button`, `Link`, icon, or class-name utility may affect the rendered result, but the Layout Back Button should remain the single place where the standard back affordance and history fallback policy are defined.

When changing the history algorithm, preserve these invariants:

- Ordinary link gestures remain native.
- Caller click handlers run before the component applies its history policy.
- A valid `href` remains available as the direct-arrival fallback.
- Server-rendering paths do not require browser globals.
- The visual structure remains a chevron plus label.
