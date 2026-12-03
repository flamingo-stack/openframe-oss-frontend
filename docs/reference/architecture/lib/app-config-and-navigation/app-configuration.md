# App Configuration

The App Configuration module is the typed application contract for the OpenFrame web frontend. It centralizes branding, SEO metadata, layout behavior, navigation, footer content, contact information, social links, and runtime-aware UI decisions.

The module currently supports the `openframe-auth` and `openframe-dashboard` application types. Both types resolve to the OpenFrame configuration, while the selected type is determined from the runtime environment. The implementation is located in [`apps/web/src/lib/app-config.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/app-config.tsx).

## Responsibilities

The module provides five related capabilities:

- Defines the `AppConfig` schema and the smaller navigation and footer schemas.
- Selects the current application type from runtime configuration.
- Returns the configuration for one application or all configured applications.
- Produces platform asset paths and schema.org structured data.
- Supplies reusable predicates for menus, components, routes, and header presentation.

## Position in the Frontend

App Configuration sits below the app-and-navigation configuration layer. It consumes the concrete OpenFrame configuration, runtime environment accessors, and the URL utility used to normalize deployment URLs. Consumers can use the resulting configuration without knowing how environment values or platform defaults are resolved.

```mermaid
flowchart TD
    RuntimeEnv["Runtime Environment"] --> AppType["Current App Type"]
    RuntimeEnv --> AppUrl["Deployment URL"]
    OpenFrameConfig["OpenFrame Configuration"] --> Registry["Application Configuration Registry"]
    AppType --> Registry
    Registry --> AppConfig["Resolved App Configuration"]
    AppUrl --> AssetPaths["Platform Asset Paths"]
    AppConfig --> StructuredData["SEO Structured Data"]
    AppConfig --> UiPredicates["UI And Route Predicates"]
    AssetPaths --> Browser["Browser Metadata"]
    StructuredData --> Browser
    UiPredicates --> Shell["Application Shell"]
```

## Configuration Model

### Application Types

`AppType` is a closed union:

- `openframe-auth` identifies the authentication application surface.
- `openframe-dashboard` identifies the main dashboard application surface.

`APP_CONFIGS` is a registry keyed by `AppType`. In the current frontend, both keys point to `openframeConfig`, so application-specific behavior is represented by one shared OpenFrame configuration rather than duplicated objects.

### Application Identity

The identity fields describe the public application and its brand:

- `name` and `legalName` identify the product and organization.
- `description` and `slogan` provide descriptive and marketing text.
- `url` identifies the configured application URL.
- `logo` identifies the primary logo asset.
- `platform` is currently restricted to `openframe`.
- `brandColors` contains `primary`, `accent`, `background`, and `text` colors.

### SEO Metadata

The `seo` object contains the browser and social metadata inputs:

- `title` is the default page title.
- `titleTemplate` describes how page-specific titles are composed.
- `description` and `keywords` provide search metadata.
- `ogImage` and `twitterImage` identify social preview images.

`generateStructuredData` additionally creates WebSite and Organization JSON-LD objects from this identity information.

### Layout Configuration

The `layout` object controls application-shell regions:

| Field | Meaning |
| --- | --- |
| `showHeader` | Displays the application header when enabled. |
| `showFooter` | Displays the footer when enabled. |
| `showAnnouncement` | Enables the announcement region. |
| `showSidebar` | Enables the sidebar region. |
| `headerType` | Selects the `platform` or `admin` header family. |
| `backgroundColor` | Optionally overrides the shell background color. |

### Navigation Configuration

Navigation is modeled as data so desktop, mobile, and administrative shells can share the same contract.

`NavigationMenuItem` supports:

- Required `id` and `label` values.
- An optional internal or external `href`.
- An optional React `icon`.
- A `badge` containing `vendorCount`, `selectionsCount`, or a numeric value.
- `isExternal` for link behavior.
- `onClick` for action-only items.
- Recursive `children` for nested menus.

`NavigationSection` groups menu items and can represent a single entry or dropdown. It supports header and mobile visibility, an icon or lazy `getIcon` function, custom dropdown content, divider behavior, CSS class names, and a `mainHref` for the section's primary destination.

The `navigation` object also controls:

- The application logo link, text, icon, and optional rendered element.
- Platform and administrative navigation visibility.
- Whether an administrative menu appears in the header.
- Explicitly allowed and restricted route prefixes.
- Optional header menu, mobile menu, and administrative sidebar definitions.

### User Interface Configuration

The `ui` object controls common shell affordances:

- `showUserMenu`, `showMobileNav`, and `showSearchBar` toggle shared controls.
- `headerStyle` selects `default`, `minimal`, or `admin` styling.
- `headerAutoHide` controls automatic header visibility behavior.
- `headerCta` optionally adds a header call to action with a text, URL, visual variant, external-link flag, and custom element.
- `headerBackground`, `headerBorder`, and `headerClassName` customize header presentation.
- `mobileNav` optionally supplies menu and close icons.
- `mobileNavClassName` customizes the mobile navigation container.
- `getHeaderActions` receives the current user, router, pathname, sign-up callback, and administrative-sidebar callback, then returns left and right header action elements.

### Footer Configuration

`FooterConfig` supports an optional waitlist, call to action, logo, name, and custom component. Its `sections` array is composed of `FooterSection` objects, each containing a title and `FooterLink` entries. `FooterCta` groups the title, description, button text, and button destination for a footer call to action.

### Contact, Social, And Blog Settings

The remaining fields provide integration points for shared shell and content features:

- `contact.email` is required; `supportUrl` is optional.
- `social` optionally contains GitHub, Twitter, LinkedIn, and Slack URLs.
- `blog.cardVariant` selects the `default` or `flamingo` card presentation.

## Runtime Resolution

The configuration lookup path is deliberately small and deterministic.

```mermaid
sequenceDiagram
    participant Consumer as "UI Consumer"
    participant Resolver as "App Configuration Resolver"
    participant Runtime as "Runtime Environment"
    participant Registry as "Application Registry"
    Consumer->>Resolver: "getAppConfig()"
    Resolver->>Runtime: "appType()"
    Runtime-->>Resolver: "Configured App Type"
    Resolver->>Registry: "Read Configuration"
    Registry-->>Resolver: "OpenFrame Configuration"
    Resolver-->>Consumer: "AppConfig"
```

### `getCurrentAppType`

Reads `runtimeEnv.appType()` and treats it as `AppType`. If the result is empty, it falls back to `openframe-dashboard`. The function is the single defaulting point for callers that do not provide an explicit application type.

### `getAppConfig`

Returns the configuration for an explicitly supplied `AppType`, or for the type returned by `getCurrentAppType` when no argument is supplied. Because the registry is keyed by the closed union, unsupported application types are outside the intended API contract.

### `getAllAppConfigs`

Returns the complete `Record<AppType, AppConfig>` registry. This is useful for tooling or code that needs to inspect every configured application rather than only the active one.

### `isCurrentApp`

Compares a supplied application type with the runtime-selected type and returns a boolean. It avoids repeating runtime lookup and comparison logic in consumers.

### `getCurrentPlatform`

Returns the literal `openframe`. The literal return type communicates that this frontend is currently platform-specific rather than dynamically selecting among multiple platforms.

## Asset And Metadata Generation

### `getPlatformAssetPaths`

Builds paths for the OpenFrame favicon, Apple touch icon, web manifest, Open Graph image, and Twitter image. It uses `getAppUrl()` as the base URL, which in turn resolves the deployment URL for the OpenFrame dashboard from the runtime app URL.

The optional `appType` parameter is accepted for API symmetry, but the current implementation does not vary the generated asset paths by type.

```mermaid
flowchart LR
    Caller["Metadata Consumer"] --> AssetFn["getPlatformAssetPaths"]
    AssetFn --> UrlFn["getAppUrl"]
    UrlFn --> Deployment["Deployment URL Resolver"]
    Deployment --> BaseUrl["Base URL"]
    BaseUrl --> Paths["OpenFrame Asset Paths"]
    Paths --> Favicon["Favicon"]
    Paths --> Manifest["Web Manifest"]
    Paths --> SocialImages["Social Images"]
```

### `generateStructuredData`

Accepts an `AppConfig` and returns two JSON-LD objects:

1. `schemaLd`, a `WebSite` object containing the site name, alternate names, URL, description, and a search action whose query parameter is `search_term_string`.
2. `organizationLd`, an `Organization` object containing legal identity, slogan, industry, founding date, logo metadata, social profiles, customer-service contact information, and a United States postal address.

The function uses `getAppUrl()` for canonical URLs and prefixes relative logo paths with the resolved base URL. Social values are filtered so absent links are not emitted in `sameAs`.

## UI And Route Decisions

### `shouldShowAdminMenu`

Returns `true` only when both conditions hold:

- The active configuration enables `navigation.showAdminMenuInHeader`.
- The supplied role is exactly `super_admin`.

This keeps the configuration decision and the authorization-role check together for the header menu entry. It is a visibility helper, not a replacement for server-side authorization.

### `shouldShowComponent`

Maps a component name to a configuration flag:

| Component | Configuration field |
| --- | --- |
| `userMenu` | `ui.showUserMenu` |
| `mobileNav` | `ui.showMobileNav` |
| `searchBar` | `ui.showSearchBar` |
| `platformNav` | `navigation.showPlatformNav` |
| `adminNav` | `navigation.showAdminNav` |

The switch has a defensive `false` default even though TypeScript restricts the public argument to known component names.

### `isRouteAllowed`

Evaluates a pathname in three stages:

1. If `restrictedRoutes` contains `*`, only exact or descendant paths covered by `allowedRoutes` are accepted.
2. Otherwise, any pathname beginning with a restricted route is rejected.
3. If `allowedRoutes` is non-empty, a pathname must equal an allowed route or begin with that route followed by `/`.
4. If neither restriction nor allow-list applies, the route is accepted.

This prefix-based behavior supports route groups while avoiding accidental matches such as allowing `/settings-extra` when only `/settings` is configured.

```mermaid
flowchart TD
    Start["Pathname"] --> Wildcard{"Wildcard Restriction?"}
    Wildcard -->|"Yes"| AllowedOnly["Match Allowed Routes"]
    Wildcard -->|"No"| Restricted{"Matches Restricted Prefix?"}
    Restricted -->|"Yes"| Deny["Reject Route"]
    Restricted -->|"No"| AllowList{"Allowed Routes Configured?"}
    AllowList -->|"No"| Permit["Allow Route"]
    AllowList -->|"Yes"| MatchAllowed{"Matches Allowed Route Or Descendant?"}
    MatchAllowed -->|"Yes"| Permit
    MatchAllowed -->|"No"| Deny
    AllowedOnly --> MatchAllowed
```

### `getHeaderStyle`

Returns the active configuration's `ui.headerStyle`, preserving the three-value union: `default`, `minimal`, or `admin`.

## Component Interaction Summary

```mermaid
classDiagram
    class AppConfig {
        +string name
        +string legalName
        +string url
        +BrandColors brandColors
        +SeoConfig seo
        +LayoutConfig layout
        +NavigationConfig navigation
        +UiConfig ui
        +FooterConfig footer
        +ContactConfig contact
        +SocialConfig social
    }
    class NavigationSection {
        +string id
        +NavigationMenuItem[] items
        +string type
        +boolean showInHeader
        +boolean showInMobile
    }
    class NavigationMenuItem {
        +string id
        +string label
        +string href
        +NavigationMenuItem[] children
    }
    class FooterConfig {
        +FooterSection[] sections
        +FooterCta ctaContent
        +boolean showWaitlist
        +boolean showCta
    }
    class FooterSection {
        +string title
        +FooterLink[] links
    }
    class FooterLink {
        +string href
        +string label
    }
    class FooterCta {
        +string title
        +string description
        +string buttonText
        +string buttonHref
    }
    AppConfig --> NavigationSection
    NavigationSection --> NavigationMenuItem
    AppConfig --> FooterConfig
    FooterConfig --> FooterSection
    FooterConfig --> FooterCta
    FooterSection --> FooterLink
```

## Operational Considerations

- Treat `AppConfig` as the source of truth for presentation and navigation defaults, but do not rely on client-side route checks as an authorization boundary.
- Keep navigation IDs stable because they are suitable for matching, analytics, and rendering state.
- Prefer route prefixes that end at a segment boundary; `isRouteAllowed` intentionally distinguishes `/admin` from `/administrator`.
- Keep asset paths relative when the same configuration must work across deployment hosts; `getPlatformAssetPaths` resolves them against the runtime deployment URL.
- When adding a new application type, update the `AppType` union, `APP_CONFIGS`, and any platform-specific asset or navigation behavior together.
- When adding a new component predicate, update the `shouldShowComponent` union and switch in the same change.

## Related Configuration Boundaries

The App Configuration module is intentionally focused on the application shell. Navigation-specific state and runtime NATS settings belong to adjacent configuration areas in the parent app-and-navigation layer. Shared deployment URL behavior is provided by the frontend core package's platform-domain utilities, while this module remains responsible for composing OpenFrame-specific asset paths and metadata.
