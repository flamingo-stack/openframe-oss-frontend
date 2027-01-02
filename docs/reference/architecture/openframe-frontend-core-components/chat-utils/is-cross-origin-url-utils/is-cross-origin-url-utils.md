# Is Cross Origin Url Utils

The Is Cross Origin Url Utils module is a small frontend utility boundary supplied by the `@flamingo-stack/openframe-frontend-core` artifact. It provides a deterministic classification for navigation URLs and exposes the shared device-wallpaper CSS class used by device-oriented UI surfaces.

The module runs in the OpenFrame OSS Frontend web application through the pinned prerelease dependency `@flamingo-stack/openframe-frontend-core@0.0.1124`. The implementation is maintained in the OpenFrame OSS Library repository rather than this repository.

## Module Scope

The module contains two exports from two source files:

| Export | Responsibility | Source |
| --- | --- | --- |
| `isCrossOriginUrl` | Classifies whether a URL has an explicit host and should be treated as cross-origin | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/is-cross-origin-url.ts) |
| `DEVICE_WALLPAPER_CLASS` | Provides the standard device-screen gradient class | [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/device-wallpaper.ts) |

The URL classifier is the functional core of this module. The wallpaper export is a presentation constant grouped here because it is included in the module tree, but it does not participate in URL resolution or navigation decisions.

## Architecture Overview

The module is intentionally dependency-light. URL classification is pure and does not read browser globals, while the wallpaper constant is a static string consumed by UI components.

```mermaid
flowchart TD
    Consumer["Chat navigation or anchor consumer"] --> Classifier["isCrossOriginUrl"]
    Classifier --> Decision["Cross-origin boolean"]
    Classifier --> SameOrigin["Same-document or relative URL"]
    Classifier --> ExplicitHost["Absolute or protocol-relative URL"]
    DeviceSurface["Device-oriented UI surface"] --> Wallpaper["DEVICE_WALLPAPER_CLASS"]
    Wallpaper --> Gradient["Shared device-screen gradient"]
```

## URL Classification

`isCrossOriginUrl` accepts a string, `null`, or `undefined`, and returns a boolean. It does not parse the URL with the browser's `URL` constructor and does not compare against `window.location.origin`. Instead, it applies a stable syntactic convention:

- Empty, `null`, and `undefined` inputs are treated as same-origin.
- A bare fragment beginning with `#` stays within the current document.
- A query-only reference beginning with `?` stays within the current page origin.
- A root-relative path beginning with `/`, but not `//`, is same-origin.
- Every remaining non-empty value is treated as cross-origin because it is assumed to have an explicit host, such as `https://example.com` or `//example.com`.

The function is therefore a navigation policy helper, not a complete URL validator. Its contract is based on the application's convention that internal same-app links use relative paths.

### Decision Flow

```mermaid
flowchart TD
    Start["Receive URL"] --> Present{{"Value present?"}}
    Present -->|"No"| SameOriginResult["Return false"]
    Present -->|"Yes"| FragmentOrQuery{{"Starts with fragment or query marker?"}}
    FragmentOrQuery -->|"Yes"| SameOriginResult
    FragmentOrQuery -->|"No"| RootRelative{{"Starts with one slash only?"}}
    RootRelative -->|"Yes"| SameOriginResult
    RootRelative -->|"No"| CrossOriginResult["Return true"]
```

### Classification Examples

| Input shape | Result | Rationale |
| --- | --- | --- |
| `null` or `undefined` | `false` | No navigable host is present |
| `''` | `false` | Empty input is treated as same-origin |
| `#settings` | `false` | Same-document fragment |
| `?tab=activity` | `false` | Same-origin query reference |
| `/support` | `false` | Root-relative path |
| `/devices/123` | `false` | Root-relative application route |
| `//support.example.com/path` | `true` | Protocol-relative URL with an explicit host |
| `https://support.example.com` | `true` | Absolute URL with an explicit host |
| `mailto:support@example.com` | `true` | Non-relative scheme is outside the relative-path convention |
| `support` | `true` | The helper treats non-empty non-relative input as external by convention |

## Server-Side Rendering Behavior

The classifier is SSR-deterministic. It does not inspect `window`, `location`, or any other browser-only state, so the same input produces the same result during server rendering and client hydration.

This avoids hydration mismatches in anchor rendering. In particular, absolute URLs with hosts are consistently classified as external even when the server cannot know the eventual browser origin. The navigation layer can then make target and new-tab decisions without changing the rendered result after hydration.

```mermaid
sequenceDiagram
    participant Render as "Server or client render"
    participant Utility as "isCrossOriginUrl"
    participant Navigation as "Navigation decision"

    Render->>Utility: URL string or nullable value
    Utility-->>Render: Stable boolean
    Render->>Navigation: Apply anchor or tab policy
    Navigation-->>Render: Consistent navigation props
```

## Integration With Navigation Decisions

The utility is used by chat navigation decisions and the extracted `decideNewTab` helper in the upstream frontend core library. It is a fallback-level origin check rather than a replacement for platform-aware routing.

Platform-aware navigation can make a stronger decision when a target platform is available. The cross-origin helper is relevant when that platform information is absent and the URL itself must determine whether the destination is external. Same-platform absolute URLs are expected to be handled by the platform branch before this fallback is reached.

When changing this utility, preserve the distinction between:

1. **Platform policy**, which can determine whether a destination belongs to another application or platform.
2. **URL-shape policy**, which treats explicit-host URLs as external and relative paths as internal.
3. **Rendering determinism**, which requires identical server and client results.

## Device Wallpaper Constant

`DEVICE_WALLPAPER_CLASS` is a reusable Tailwind-style class string for the wallpaper of a drawn device screen. It combines the OpenFrame cyan and pink brand colors through a diagonal gradient with the surface color in the middle.

The constant is presentation-only:

- It has no runtime inputs.
- It does not affect URL classification.
- It gives device previews and remote-desktop or phone mockups a consistent visual treatment.
- Consumers should apply the exported class rather than reproducing the gradient string locally.

The source implementation is documented in [the upstream device wallpaper file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/device-wallpaper.ts).

## Maintenance Guidance

### Preserve The Relative-Path Convention

Internal same-application navigation should use relative paths such as `/devices` or `#details`. Do not broaden the helper's semantics casually by resolving every string against a browser origin; doing so would reintroduce environment-dependent behavior and weaken SSR determinism.

### Treat The Function As A Policy Helper

The function does not validate URL syntax, normalize hosts, compare ports, or canonicalize schemes. Callers that need those behaviors should perform them explicitly and should not assume that a `true` result is a security verdict.

### Test Boundary Cases

Changes should cover at least the following boundaries:

- Missing and empty values.
- Fragment-only and query-only references.
- Root-relative paths versus protocol-relative URLs.
- Absolute HTTP and HTTPS URLs.
- Non-HTTP schemes and non-empty strings without a leading slash.
- Identical behavior in browser and SSR-like environments.

## Dependency And Delivery Context

OpenFrame OSS Frontend consumes this module from the `@flamingo-stack/openframe-frontend-core` package published by OpenFrame OSS Library at the pinned prerelease URL recorded for version `0.0.1124`. The frontend application does not publish this module as a separate package; it is delivered as part of the frontend core dependency.

The source of truth for both exports is the OpenFrame OSS Library repository. The links in this document intentionally point to that repository's pinned source revision rather than implying that the implementation lives in OpenFrame OSS Frontend.

## Related Module Boundaries

The module tree places this utility beside other navigation helpers, including URL-to-navigation and new-tab utilities. Those helpers are separate responsibilities: this module answers whether a URL has an explicit host, while navigation helpers decide link targets, relationship attributes, and platform-specific behavior. No additional local documentation is linked here because the corresponding sibling files were not generated or verified in this documentation run.
