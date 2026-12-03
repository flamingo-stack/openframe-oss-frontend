# Features Social Links Manager

The Features Social Links Manager module provides a controlled React editor for adding, changing, and removing social or website profile links. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this frontend's web application.

The manager is intentionally presentation-focused: it receives the current links and platform catalog from its parent, emits immutable-style array updates through `onChange`, and leaves persistence, authorization, URL validation, and server-side visibility enforcement to the integrating application.

## Module Scope

The module contains one primary component and two exported data contracts:

- `SocialLinksManager` renders the editable list and add/remove controls.
- `SocialLink` describes one configured link.
- `SocialPlatform` describes an option in the platform catalog.

There are no child modules in the supplied module tree. The implementation is located in the shared library source file [social-links-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/social-links-manager.tsx).

## Architecture Overview

The component sits between a parent-owned form model and shared presentation primitives. Platform metadata drives the selector, placeholder, and icon; the parent remains the source of truth for link state.

```mermaid
flowchart LR
    Parent["Parent Form"] -->|"links and onChange"| Manager["SocialLinksManager"]
    Parent -->|"platform catalog"| Manager
    Manager -->|"controlled updates"| Parent
    Manager -->|"platform normalization"| Normalize["normalizeSocialPlatform"]
    Normalize -->|"canonical icon key"| IconLookup["socialIcon"]
    IconLookup -->|"icon component"| Manager
    Manager --> Controls["Select, Input, and Button"]
```

### Runtime Ownership

`SocialLinksManager` does not own durable state. Its `links` prop is rendered directly, and every edit creates a new array before invoking `onChange`. A parent can therefore connect the component to a form library, local state, a draft model, or an API mutation without changing the manager.

The shared library owns the component implementation. In this repository, the relevant dependency is the pinned preview package `@flamingo-stack/openframe-frontend-core@0.0.977`. The module itself does not call a backend or access browser storage.

## Data Model

### Social Link

```typescript
interface SocialLink {
  platform: string;
  url: string;
  username?: string;
  visibility?: 'external' | 'internal';
}
```

Field behavior:

- `platform` is the platform name used to match an entry in the supplied catalog.
- `url` is the editable profile or website URL. The component does not validate or transform it.
- `username` is part of the public data shape but is not rendered or updated by this implementation.
- `visibility` controls the selector value. Missing visibility is displayed as `external` and is emitted as `external` only after the user changes the visibility selector. The comment on the source contract states that internal links are rendered only on company-hub and are server-enforced.

### Social Platform

```typescript
interface SocialPlatform {
  id: string;
  name: string;
  display_name: string;
  icon_name: string;
  url_pattern?: string;
  placeholder?: string;
  enabled: boolean;
}
```

The component currently uses these fields:

- `name` as the selector value and lookup key.
- `display_name` as the visible option label.
- `icon_name` as the preferred icon lookup key.
- `placeholder` as the URL input placeholder.

`id`, `url_pattern`, and `enabled` are accepted as catalog data but are not otherwise interpreted in this component. In particular, disabled platforms are not filtered here; callers should pass only selectable platforms if disabled entries must be hidden.

## Component API

The component accepts the following props:

| Prop | Shape | Default | Purpose |
| --- | --- | --- | --- |
| `links` | `SocialLink[]` | Required | Current ordered list of links to render. |
| `onChange` | `(links: SocialLink[]) => void` | Required | Receives the next link list after an add, edit, or removal. |
| `platforms` | `SocialPlatform[]` | `[]` | Platform options and display metadata. |
| `className` | `string` | `''` | Additional class names applied to the outer container. |

The default platform catalog is deliberately empty. When no catalog is supplied, the empty state is still usable, but adding a row creates a link whose platform is `website`; the platform selector then has no options unless the parent supplies a catalog.

## Component Structure

Each existing link is rendered as a horizontal card containing:

1. A platform icon in a fixed icon area.
2. A platform selector.
3. A URL input.
4. A visibility selector with `Public` and `Internal` options.
5. A delete button.

When `links` is empty, the component renders `No social links added yet.` followed by the `Add Social Link` button.

```mermaid
flowchart TD
    Start["Render links"] --> HasLinks{{"Links present?"}}
    HasLinks -->|"Yes"| Row["Render one editable row per link"]
    HasLinks -->|"No"| Empty["Render empty-state message"]
    Row --> Platform["Platform selector"]
    Row --> Url["URL input"]
    Row --> Visibility["Visibility selector"]
    Row --> Remove["Remove button"]
    Empty --> Add["Add Social Link button"]
    Platform --> Change["Call onChange with updated array"]
    Url --> Change
    Visibility --> Change
    Remove --> Change
    Add --> Change
```

## State And Update Flow

The manager uses four small operations. None mutates the caller's array in place at the top level:

- **Add:** appends `{ platform: firstPlatform, url: '' }`, where `firstPlatform` is the first catalog entry's `name`, or `website` when the catalog is empty.
- **Update:** shallow-copies the links array and replaces the selected item with a shallow copy containing the changed field.
- **Remove:** filters out the item at the requested index.
- **Render:** finds metadata by comparing `platform.name` with `link.platform`.

```mermaid
sequenceDiagram
    participant User as User
    participant Manager as SocialLinksManager
    participant Parent as Parent Form
    User->>Manager: Edit platform, URL, visibility, or remove
    Manager->>Manager: Copy links and apply index-based change
    Manager->>Parent: onChange(nextLinks)
    Parent->>Manager: Render with updated links
```

The URL input prevents the `Enter` key from submitting or propagating. This keeps keyboard interaction inside a surrounding form from accidentally triggering form submission while a URL is being edited.

## Platform And Icon Resolution

For each row, the component first finds the platform metadata whose `name` equals the link's `platform`. Icon resolution then follows this path:

1. Prefer `platform.icon_name` when platform metadata exists.
2. Otherwise use `link.platform`.
3. Normalize the value with `normalizeSocialPlatform`, which trims whitespace, lowercases the value, and applies a known alias map.
4. Look up the normalized key with `socialIcon`.
5. Create the returned icon component with the shared size and secondary-text classes.
6. Render no icon when the key is empty or no icon is registered.

```mermaid
flowchart TD
    Link["Social link"] --> Metadata["Find matching platform metadata"]
    Metadata --> Key["Choose icon_name or platform"]
    Key --> Normalize["Trim, lowercase, and alias"]
    Normalize --> Known{{"Registered icon?"}}
    Known -->|"Yes"| RenderIcon["Render platform icon"]
    Known -->|"No"| NoIcon["Render empty icon area"]
```

The normalization and icon lookup helpers are supplied by the same shared library. The manager does not implement platform-specific icon mappings itself.

## Add, Edit, And Remove Processes

### Adding A Link

1. The user selects `Add Social Link`.
2. The component chooses the first platform name, falling back to `website`.
3. It appends an empty-URL link.
4. It invokes `onChange`.
5. The parent re-renders the controlled list.

### Editing A Link

Changing the platform, URL, or visibility invokes the same `updateLink` operation. The field value is stored as a string, including the visibility values emitted by the select control.

### Removing A Link

The delete button calls `removeLink(index)`. The item at that index is omitted, and the resulting array is passed to `onChange`. There is no confirmation dialog in this component.

## Visibility Semantics

The visibility selector presents two user-facing choices:

| Stored value | Display label | Intended meaning |
| --- | --- | --- |
| `external` | Public | Link can be rendered to external or public surfaces. |
| `internal` | Internal | Link is intended for company-hub-only rendering, subject to server enforcement. |

The manager provides the editing control only. It does not hide internal links, enforce permissions, or decide which surface is displaying the data. Integrations must apply the server and presentation rules associated with the stored visibility value.

## Integration Guidance

A parent integrating this module should:

- Provide a non-empty, enabled platform catalog when users must choose among platforms.
- Treat `onChange` as the draft-state boundary and persist the resulting list separately.
- Validate URL syntax and allowed hosts outside this component.
- Decide whether duplicate platforms are allowed; the manager does not prevent duplicates.
- Filter disabled catalog entries before passing `platforms`, because `enabled` is not evaluated internally.
- Preserve unknown platform values if records may contain legacy data; the row can still display and edit the URL, although its selector may not contain the current value and its icon may be absent.
- Apply authorization and server-side filtering for `internal` links.
- Avoid relying on `username` being synchronized by this UI. If usernames are needed, add a separate integration control or normalize them before persistence.

## Dependencies And Boundaries

```mermaid
flowchart LR
    Catalog["Dynamic platform catalog"] --> Manager["SocialLinksManager"]
    LinkData["Controlled SocialLink array"] --> Manager
    Manager --> SharedUi["Shared UI primitives"]
    Manager --> PlatformUtils["Social platform utilities"]
    Manager --> Callback["onChange callback"]
    Callback --> FormState["Parent form or draft state"]
    FormState --> Persistence["Application persistence"]
    Persistence --> ServerRules["Server visibility and validation"]
```

Direct implementation dependencies are:

- React's `createElement` for rendering icons returned by the icon registry.
- Lucide's `Trash2` and `User` icons for remove and add actions.
- Shared `Button`, `Input`, and `Select` primitives for interaction.
- `normalizeSocialPlatform` and `socialIcon` for platform-aware icon rendering.

The following are deliberately outside the module boundary:

- API requests and persistence.
- URL pattern validation, despite `SocialPlatform.url_pattern` being available in the data contract.
- Platform enablement filtering, despite `SocialPlatform.enabled` being available.
- Server authorization and visibility filtering.
- Form submission, error messaging, and success notifications.

## Accessibility And Interaction Notes

- The visibility selector has the accessible label `Social link visibility`.
- The remove control is a button with `type="button"`, so it does not submit a surrounding form.
- The add control also has `type="button"`.
- The URL input prevents Enter-based form submission.
- The remove button uses a trash icon but has no explicit text label in the component; the surrounding UI or the shared button implementation should provide an accessible name if the icon-only control does not derive one automatically.
- Rows use the array index as their React key. Parent code should avoid reordering links in ways that depend on persistent per-row local state, because this component has no row-local state and index identity can change after removal.

## Testing Considerations

Tests or integration checks should cover:

- Rendering the empty state and add button.
- Adding with a populated catalog and with an empty catalog.
- Updating platform, URL, and visibility at a nonzero index.
- Defaulting a missing visibility value to `external` in the selector.
- Removing the first, middle, and last links.
- Applying platform placeholders when metadata exists and `Profile URL` otherwise.
- Using `icon_name` in preference to the link platform name.
- Handling aliases, blank platform names, and unknown icon keys without throwing.
- Ensuring Enter in the URL input does not submit a surrounding form.
- Confirming that the parent receives a new array for each change.

## Source And Version Context

The implementation documented here comes from the shared OpenFrame frontend library rather than a local source file in this repository:

- Source: [social-links-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/social-links-manager.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned dependency version recorded for this frontend: `0.0.977`

Changes to the component's behavior should therefore be coordinated with the library version consumed by the application. In particular, changes to platform catalogs, icon aliases, or visibility semantics may affect every application that imports the shared component.
