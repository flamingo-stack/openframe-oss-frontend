# Layout Page Picture

The Layout Page Picture module provides a small React context and title component for rendering a complete product page inside another page, such as a product-demo frame. It preserves the pictured page's visual title treatment while preventing the embedded page from contributing an additional document heading.

The module is implemented by the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. Its source is [page-picture.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-picture.tsx).

## Purpose And Scope

A pictured page is a real page UI drawn inside a host page. Reusing the real page components is useful because the demonstration remains faithful to the product, but it creates a document-structure problem: the pictured page's title would normally render as an `h1`, even though the host page already owns the document heading.

The Layout Page Picture module solves that problem without requiring every page component to receive a special prop:

- `PagePicture` establishes a context boundary around the pictured page.
- `useIsPagePicture` exposes whether the current component is inside that boundary.
- `PageTitle` preserves the title's visual box while selecting a non-heading element when the page is pictured or loading.
- Outside those special scopes, `PageTitle` renders the normal `h1` heading.

This keeps the embedded page visually consistent and prevents duplicate or empty headings from being exposed to crawlers and assistive technology.

## Module Architecture

The module has one context provider, one context-reading hook, one title abstraction, and one integration point with the shared loading-scope system.

```mermaid
flowchart TD
    HostPage["Host Page"] --> PictureBoundary["PagePicture Context"]
    PictureBoundary --> PicturedPage["Reused Product Page"]
    PicturedPage --> PageTitle["PageTitle"]
    PageTitle --> PictureState["Page Picture State"]
    PageTitle --> LoadingState["Loading Scope State"]
    PictureState --> RenderDecision["Element Selection"]
    LoadingState --> RenderDecision
    RenderDecision --> Heading["h1 Outside Special Scopes"]
    RenderDecision --> PlainBox["div Inside Picture Or Loading Scope"]
```

### Core Components

#### `PagePicture`

`PagePicture` is a provider component with a single `children` prop. It places `true` in `PagePictureContext`, so every descendant can determine that it is being rendered as a pictured page.

The component does not transform, clone, or otherwise modify its children. Its responsibility is limited to establishing the rendering context.

#### `useIsPagePicture`

`useIsPagePicture` reads `PagePictureContext` and returns a boolean:

- `true` when called below a `PagePicture` provider.
- `false` when called outside a provider, because the context default is `false`.

The hook is useful when another page-level component needs to adapt behavior to the pictured-page environment. The supplied `PageTitle` implementation reads the context directly because it needs the value during element selection.

#### `PageTitle`

`PageTitle` is a `forwardRef` component with the same attribute shape as an HTML heading. It receives `HTMLAttributes<HTMLHeadingElement>` and forwards the supplied ref to the rendered element.

Its element-selection rule is:

| Rendering context | Element | Reason |
| --- | --- | --- |
| Normal page | `h1` | The page title is the document's primary heading. |
| Inside `PagePicture` | `div` | The pictured page must not introduce a second `h1`. |
| Inside a loading scope | `div` | Loading markup is rendered beside or in place of the loaded page and must not create duplicate or empty headings. |

The component deliberately keeps the same props and visual box in both branches. Class names, IDs, accessibility attributes, and other supplied attributes are spread onto whichever element is selected.

## Rendering Flow

The following sequence shows how a page title is resolved when a page is rendered normally, as a picture, or in a loading state.

```mermaid
sequenceDiagram
    participant HostPage as Host Page
    participant Boundary as PagePicture
    participant TitleComp as PageTitle
    participant LoadScope as Loading Scope
    HostPage->>Boundary: Render pictured page
    Boundary->>TitleComp: Provide picture context
    TitleComp->>LoadScope: Read loading scope
    LoadScope-->>TitleComp: Return loading state
    TitleComp->>TitleComp: Evaluate picture or loading
    TitleComp-->>HostPage: Render div title box when special scope is active
```

The normal-page path omits the `PagePicture` boundary and uses a non-loading scope. In that case, both conditions are false and `PageTitle` renders `h1`.

## Element Selection Logic

The implementation uses a short-circuit condition:

```typescript
const picture = useContext(PagePictureContext);
const loading = useLoadingScope();
return picture || loading ? <div {...props} ref={ref} /> : <h1 {...props} ref={ref} />;
```

Conceptually, the decision can be represented as follows:

```mermaid
flowchart TD
    Start["PageTitle Renders"] --> ReadPicture["Read Page Picture Context"]
    ReadPicture --> ReadLoading["Read Loading Scope"]
    ReadLoading --> SpecialScope{"Picture Or Loading Active?"}
    SpecialScope -->|"Yes"| DivElement["Render div"]
    SpecialScope -->|"No"| H1Element["Render h1"]
```

The `or` condition is intentional. Either state is sufficient to suppress heading semantics:

- A pictured page is subordinate to the host page.
- A loading representation is not the final page heading and may coexist with loaded or streamed content.

## Loading Scope Integration

`PageTitle` calls `useLoadingScope` from the shared loading-scope module. The loading scope is treated as a structural rendering state, not merely as a visual spinner state.

When loading markup is present, the module changes only the semantic element. The title's surrounding box remains the same, which avoids layout movement when the loaded content replaces the loading representation. The source comments also describe the SEO motivation: streamed or colocated loading markup could otherwise cause crawlers to observe duplicate headings or an empty heading.

```mermaid
flowchart LR
    LoadingProvider["Loading Scope Provider"] --> LoadingTitle["PageTitle In Loading State"]
    LoadingTitle --> SameBox["Preserve Title Box"]
    SameBox --> SuppressHeading["Suppress h1 Semantics"]
    LoadedPage["Loaded Page"] --> LoadedTitle["PageTitle Outside Loading State"]
    LoadedTitle --> NormalHeading["Use h1 Semantics"]
```

The module therefore supports a stable transition:

1. Loading content renders a title-shaped `div`.
2. The title box occupies the same layout position.
3. Loaded content renders the same title through `PageTitle`.
4. The final page exposes one appropriate `h1` when it is not itself pictured.

## Component Interaction

The principal interaction is between the page boundary, title abstraction, and loading-scope state.

```mermaid
classDiagram
    class PagePictureContext {
        +boolean defaultValue
    }
    class PagePicture {
        +children ReactNode
        +provide true
    }
    class PageTitle {
        +HTMLAttributes<HTMLHeadingElement> props
        +ref HTMLHeadingElement
        +render h1 or div
    }
    class useIsPagePicture {
        +return boolean
    }
    class useLoadingScope {
        +return loading state
    }
    PagePicture --> PagePictureContext : provides
    useIsPagePicture --> PagePictureContext : reads
    PageTitle --> PagePictureContext : reads
    PageTitle --> useLoadingScope : reads
```

## Usage Pattern

A host page wraps the reused page composition with `PagePicture`. Page components should use `PageTitle` wherever they would otherwise render their top-level title.

```tsx
<PagePicture>
  <ProductPage />
</PagePicture>
```

A page-level title component can then use the shared abstraction without receiving a picture-specific prop:

```tsx
<PageTitle className="page-title">Device Overview</PageTitle>
```

The same page composition can be rendered in both contexts:

```mermaid
flowchart TD
    ReusedPage["Reused Product Page"] --> NormalRoute["Normal Route"]
    ReusedPage --> DemoRoute["Product Demo Route"]
    NormalRoute --> NormalPageTitle["PageTitle renders h1"]
    DemoRoute --> PictureWrapper["PagePicture wrapper"]
    PictureWrapper --> DemoPageTitle["PageTitle renders div"]
```

The examples illustrate the contract rather than prescribing a particular route or product-demo implementation. The module itself does not perform navigation, data loading, styling, or demo orchestration.

## Props And Ref Behavior

`PageTitle` is intentionally compatible with heading attributes:

- It accepts standard `HTMLAttributes<HTMLHeadingElement>`.
- It forwards a ref through `forwardRef`.
- It spreads the same props onto either the `div` or `h1` branch.
- It does not add a required mode prop or require callers to inspect the current context.

Because the implementation forwards a heading-typed ref while the runtime element can be a `div`, consumers should treat the ref as a reference to the title element's DOM node rather than rely on heading-only behavior. The component's public purpose is semantic element selection with visual continuity.

## Accessibility And SEO Considerations

The module addresses document semantics rather than styling alone:

- A normal page title remains an `h1`.
- A pictured page does not create a competing top-level heading inside the host document.
- Loading markup does not create an empty or duplicate heading while the final page is unavailable.
- The title's visual container remains stable during loading and replacement.
- No extra prop needs to be threaded through nested page components, reducing the chance that one title renderer forgets to adapt.

`PagePicture` should surround the entire pictured page composition so that all title renderers below it observe the same context. A narrowly scoped provider can leave some nested page title outside the picture boundary and reintroduce duplicate heading semantics.

## Boundaries And Non-Responsibilities

The Layout Page Picture module does not:

- Decide whether a page should be shown in a demo.
- Fetch or transform page data.
- Manage loading state itself.
- Apply page layout or title styling.
- Change routing or browser history.
- Replace heading semantics for arbitrary components that do not use `PageTitle`.

Its contract is deliberately small: establish pictured-page state and select the correct title element for the current rendering scope.

## Dependency And Runtime Context

The module runs in the shared frontend-core library rather than defining a local application service. Its direct runtime dependency is the shared loading-scope hook, while React supplies the context, hook, node, attribute, and ref primitives.

```mermaid
flowchart LR
    FrontendApp["OpenFrame Frontend App"] --> CoreArtifact["openframe-frontend-core"]
    CoreArtifact --> PagePictureModule["Layout Page Picture"]
    PagePictureModule --> ReactRuntime["React Runtime"]
    PagePictureModule --> LoadingScope["Shared Loading Scope"]
```

The dependency is consumed at the pinned package source recorded for this repository: `@flamingo-stack/openframe-frontend-core@0.0.977` from the package preview URL in the repository ecosystem metadata.

## Maintenance Guidance

When modifying this module:

1. Preserve the default context value as `false` so ordinary pages remain unchanged.
2. Keep `PagePicture` transparent to its children.
3. Keep `PageTitle`'s picture-or-loading rule aligned with the document-semantic contract.
4. Preserve prop forwarding and ref forwarding in both render branches.
5. Avoid adding layout-specific behavior to this semantic boundary; styling belongs to the caller or shared layout components.
6. Test normal, pictured, and loading renders independently.

Useful test cases include:

- `PageTitle` outside all special scopes renders `h1`.
- `PageTitle` below `PagePicture` renders `div`.
- `PageTitle` inside a loading scope renders `div`.
- A pictured title remains `div` when both pictured and loading states are active.
- Attributes and refs are passed to the selected element.
- Nested consumers of `useIsPagePicture` observe `true` only below `PagePicture`.

## Summary

Layout Page Picture is a semantic compatibility layer for reused page UIs. `PagePicture` marks a subtree as a pictured page, `useIsPagePicture` exposes that state, and `PageTitle` converts the page's `h1` into an equivalent title box when picture or loading context makes heading semantics inappropriate. This lets the application reuse real product components inside demos and loading representations without introducing duplicate, empty, or misleading document headings.
