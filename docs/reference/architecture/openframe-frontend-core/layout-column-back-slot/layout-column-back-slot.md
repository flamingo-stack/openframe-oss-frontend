# Layout Column Back Slot

The Layout Column Back Slot module provides a context-based handoff for a page's Back action. It lets a page-level title component register its Back button with the enclosing work-area column, where the application header can render it consistently at narrow widths. The module is published by the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame OSS Frontend web application.

The implementation is defined in the [column-back-slot.tsx source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/column-back-slot.tsx).

## Purpose And Scope

A page may normally provide a `backButton` to `TitleBlock`. On a narrow work-area column, however, the title region can hide or lose that control. Layout Column Back Slot separates ownership from presentation:

- `useHandColumnBack` is used by the page or title layer to offer a Back action.
- `ColumnBackSlot` owns the active action and exposes it to the column header through context.
- `useColumnBack` reads the active action from the header side.
- `ColumnBackSlotReset` creates a portal-safe boundary for modal or drawer chrome that must keep its own Back action.

The module is presentation infrastructure. It does not perform navigation itself, fetch data, or define route semantics. The supplied `onClick` callback remains responsible for navigation or other Back behavior.

## Architecture Overview

The module uses two React contexts. The registration context carries the slot's registration function and enabled state downward. The current-value context carries the most recently registered Back action to the enclosing column header.

```mermaid
flowchart LR
    Page["Page Or TitleBlock"] -->|"useHandColumnBack(back)"| Slot["ColumnBackSlot"]
    Slot -->|"Current ColumnBack"| Header["AppColumnHeader"]
    Header -->|"useColumnBack()"| Render["Header Back Control"]
    Portal["Modal Or Drawer Portal"] -->|"ColumnBackSlotReset"| Local["Local Title Back"]
```

### Runtime Relationships

1. The application renders `ColumnBackSlot` around the work-area column subtree.
2. A page-level title component calls `useHandColumnBack` with a `ColumnBack` object or `undefined`.
3. When the slot is enabled, the hook registers an entry and returns `true`, allowing the title component to omit its own Back control.
4. The slot selects the last registered entry. This supports transitions in which an old page is leaving while the next page is already registering.
5. The column header calls `useColumnBack` and renders the selected action.
6. A modal or drawer can wrap its content in `ColumnBackSlotReset` so the nested title is not captured by the outer column slot.

## Public Components And Hooks

### `ColumnBack`

`ColumnBack` is the data contract for a Back action:

```typescript
interface ColumnBack {
  label?: string;
  onClick: () => void;
}
```

- `label` is optional and can provide accessible or visual text for the host control.
- `onClick` is required and is invoked by the host when the user activates Back.

The interface is exported by the library as `npm:@flamingo-stack/openframe-frontend-core#ColumnBack`.

### `ColumnBackSlot`

Signature:

```typescript
function ColumnBackSlot(props: {
  enabled?: boolean;
  children: ReactNode;
}): ReactNode
```

`enabled` defaults to `true`. The component should remain mounted while the page changes; callers should toggle `enabled` rather than conditionally mounting and unmounting the slot. Keeping the subtree mounted prevents page remounts during responsive-layout changes.

Internally, the component:

- stores registered entries as `{ id, back }` records;
- assigns each registration a monotonically increasing identifier;
- removes an entry when its registration cleanup function runs;
- exposes `null` as the current value when disabled or when no page is registered;
- selects the last registered entry as the current page action;
- captures the first `enabled` value as `initialEnabled` for hydration-safe rendering.

### `useColumnBack`

Signature:

```typescript
function useColumnBack(): ColumnBack | null
```

This hook reads the current Back action from the nearest current-value context. It returns `null` when there is no active page action, when the slot is disabled, or when no `ColumnBackSlot` is present. The work-area column header uses this hook as the presentation boundary.

Because it reads React context, it can be used by components rendered through a portal as long as the portal remains under the relevant React provider tree.

### `ColumnBackSlotReset`

Signature:

```typescript
function ColumnBackSlotReset(props: {
  children: ReactNode;
}): ReactNode
```

This component replaces the registration context with `null` for its descendants. It prevents nested window chrome, such as a modal or drawer title, from registering its Back action with the outer work-area column. The reset is intentionally scoped to registration; the current-value context is not replaced, so outer header consumers continue to see the outer page action.

### `useHandColumnBack`

Signature:

```typescript
function useHandColumnBack(back: ColumnBack | undefined): boolean
```

This hook is the title-side adapter. Its return value indicates whether the caller should hand the Back action to the column slot:

- `true`: the nearest slot is enabled and `back` is defined; the caller should draw no local Back control.
- `false`: no enabled slot is available, or `back` is `undefined`; the caller should retain its normal local rendering behavior.

The hook registers once for a given label and keeps the latest `onClick` in a ref. As a result, a new callback identity on every render does not cause repeated registration, while activation still invokes the newest callback.

## Registration And Selection Flow

```mermaid
sequenceDiagram
    participant Page as Page Or TitleBlock
    participant Hook as useHandColumnBack
    participant Slot as ColumnBackSlot
    participant Header as AppColumnHeader

    Page->>Hook: Provide ColumnBack or undefined
    Hook->>Slot: Register action when enabled
    Slot-->>Hook: Cleanup function
    Slot->>Slot: Select last registered entry
    Header->>Slot: Read current action through useColumnBack
    Slot-->>Header: ColumnBack or null
    Header->>Page: Invoke onClick when Back is activated
    Page-->>Hook: Render with latest callback
    Hook->>Hook: Update callback ref without re-registering
```

### Overlapping Page Transitions

Registration order represents visual recency. If a previous page is unmounting while a new page mounts, both entries can temporarily exist. The last entry wins, so the visible page's Back action is selected. Cleanup removes the old entry after it leaves.

This behavior also avoids coupling the slot to route objects or transition libraries. The slot only tracks registration lifetime and ordering.

## Enabled State And Hydration

`ColumnBackSlot` maintains two related values:

- `enabled`: the current value, which controls registration and current-action exposure.
- `initialEnabled`: the value observed on the slot's first render, which represents how the server-rendered HTML was produced.

`useHandColumnBack` reads these values with `useSyncExternalStore`. Its client snapshot uses the current `enabled` value, while its server snapshot uses `initialEnabled`. This prevents a hydration mismatch when responsive information is unavailable during server rendering and the host disables the slot immediately after reading the browser environment.

The expected lifecycle is:

```mermaid
flowchart TD
    Server["Server Render Uses Initial Enabled"] --> Hydrate["Hydration Uses Matching Snapshot"]
    Hydrate --> Read["Host Reads Responsive Environment"]
    Read --> Update["Slot Receives Current Enabled"]
    Update --> Reconcile["React Re-renders Hook Result"]
    Reconcile --> State{{"Slot Enabled?"}}
    State -->|"Yes"| Register["Register Back And Return True"]
    State -->|"No"| Local["Keep Local Back And Return False"]
```

Do not derive a different initial enabled state independently in the title component. Let the slot and hook coordinate the server snapshot through the supplied context.

## Portal And Nested Chrome Behavior

React context crosses portals. Without an explicit reset, a title rendered inside a modal or drawer can register with the outer column and replace the page's header Back action. Wrap nested chrome in `ColumnBackSlotReset` when its Back control belongs to the nested window instead.

```mermaid
flowchart TD
    Outer["Outer ColumnBackSlot"] --> PageTitle["Page Title Registers Outer Back"]
    Outer --> Header["Column Header Reads Outer Back"]
    Outer --> Portal["Modal Or Drawer Portal"]
    Portal --> Reset["ColumnBackSlotReset"]
    Reset --> NestedTitle["Nested Title Keeps Local Back"]
```

The reset is appropriate for a self-contained window surface. It is not a general way to disable the outer header; use the `enabled` prop on the outer `ColumnBackSlot` when the whole column should stop accepting page Back actions.

## Integration Pattern

A host typically renders a slot around a work-area column and reads the current action in its header. A page or title component supplies the action through `useHandColumnBack`.

```tsx
function WorkAreaColumn({ children }: { children: React.ReactNode }) {
  return (
    <ColumnBackSlot enabled>
      <ColumnHeader />
      {children}
    </ColumnBackSlot>
  );
}

function ColumnHeader() {
  const back = useColumnBack();

  return <AppColumnHeader leading={back ? <BackControl back={back} /> : null} />;
}

function PageTitle({ onBack }: { onBack: () => void }) {
  const handedToColumn = useHandColumnBack({
    label: 'Back',
    onClick: onBack,
  });

  return <TitleBlock backButton={handedToColumn ? undefined : { label: 'Back', onClick: onBack }} />;
}
```

The exact header and title components belong to the consuming application or library integration. Layout Column Back Slot only defines the handoff contract.

## State And Ownership Model

| Concern | Owner | Behavior |
| --- | --- | --- |
| Back action semantics | Page | Supplies `onClick` and optional `label` |
| Registration lifetime | `useHandColumnBack` | Registers while the slot is enabled and the action exists |
| Active action selection | `ColumnBackSlot` | Uses the last registered entry |
| Header presentation | Column header host | Reads with `useColumnBack` |
| Nested window isolation | `ColumnBackSlotReset` | Stops descendants from registering with the outer slot |
| Responsive availability | Slot host | Toggles `enabled` without remounting the subtree |
| Hydration consistency | Slot and hook | Preserve the first-render enabled snapshot |

## Usage Guidance And Edge Cases

### Keep The Slot Mounted

Render `ColumnBackSlot` consistently around the column. Change `enabled` when the layout changes. Conditional mounting can remount the page subtree and disrupt local state, effects, or transition behavior.

### Pass `undefined` When There Is No Back Action

Use `undefined` rather than a placeholder callback when the page has no Back action. The hook then returns `false` and does not create a registration entry.

### Preserve The Latest Callback

The hook intentionally separates `label` from `onClick` identity. Changing the label creates a new registration entry, while changing only the callback updates the ref used by the existing entry. This avoids registration churn without invoking stale navigation logic.

### Treat `null` As A Normal Header State

`useColumnBack` returns `null` when no action is available. The header should render its empty or default leading area rather than assuming an action is always present.

### Use Reset For Nested Window Chrome

A modal or drawer title that owns its own Back behavior should be placed under `ColumnBackSlotReset`. Otherwise, it may temporarily become the action shown in the outer column header.

### Avoid Direct Context Access

The slot contexts are implementation details. Consumers should use `useHandColumnBack`, `useColumnBack`, and `ColumnBackSlotReset` so registration, hydration, and cleanup semantics remain centralized.

## Dependency And Delivery Context

Layout Column Back Slot is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The frontend application uses the module through its web application shell; the code graph identifies `ColumnBackSlot` in `manhattan-centre.tsx` and `useHandColumnBack` in the AI settings layout and the library's `TitleBlock` integration.

The source module depends on React primitives rather than application APIs:

```mermaid
flowchart LR
    React["React Context And Hooks"] --> Module["Layout Column Back Slot"]
    Module --> Core["openframe-frontend-core Artifact"]
    Core --> App["OpenFrame OSS Frontend Web App"]
    App --> Header["Work-Area Column Header"]
    App --> Title["Page Title Layout"]
```

The module therefore has no network endpoints, persistent storage, environment variables, or backend schema of its own. Its runtime contract is entirely in-process React context and callback registration.

## Testing Considerations

Tests for this module should verify behavior rather than implementation details:

- an enabled slot receives a page Back action and the header can read it;
- a disabled slot returns no current action and does not accept registrations;
- the last registered action wins during overlapping mounts;
- cleanup restores the previous action or `null`;
- changing `onClick` uses the latest callback without unnecessary re-registration;
- changing `label` updates the registered action;
- `ColumnBackSlotReset` prevents nested registration;
- server and hydration snapshots agree when the initial enabled state differs from the later client state.

The library graph records related tests in `openframe-frontend-core/src/components/layout/__tests__/column-back-slot.test.tsx` and `openframe-frontend-core/src/components/navigation/__tests__/app-column-header-back.test.tsx`.

## Source And Ownership

- [Layout Column Back Slot implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/column-back-slot.tsx)
- [OpenFrame OSS Library repository](https://github.com/flamingo-stack/openframe-oss-lib)

The implementation is owned by the OpenFrame OSS Library. This repository consumes the published frontend-core artifact rather than defining a local copy of the module.
