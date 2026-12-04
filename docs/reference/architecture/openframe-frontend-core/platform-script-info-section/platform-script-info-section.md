# Platform Script Info Section

The Platform Script Info Section is a reusable presentation component from the `@flamingo-stack/openframe-frontend-core` artifact. It renders a script's identity and metadata in a responsive card: a headline and optional description are followed by shell type, supported platforms, category, and optional author information.

The component is consumed by this repository's web application through the shared frontend-core artifact. Its implementation is maintained in [ScriptInfoSection.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/ScriptInfoSection.tsx).

## Purpose and Scope

The Platform Script Info Section provides a consistent visual summary for a script detail surface. It is deliberately presentational:

- It accepts already-available script metadata through props.
- It normalizes shell and operating-system identifiers for display.
- It supplies an avatar image or generated initials for the author.
- It adapts the metadata layout for mobile, tablet, and desktop content widths.
- It does not fetch data, manage server state, submit forms, or perform navigation.

The component belongs to the platform-oriented presentation layer alongside related script and platform badges in the shared frontend-core library. Those neighboring components are separate concerns; the Platform Script Info Section composes the metadata into one card rather than defining a new script data model.

## Architecture Overview

The component has one public React component and two exported TypeScript interfaces. An internal `InfoCell` component handles the repeated label-and-value presentation, while a private formatter converts platform identifiers into human-readable labels.

```mermaid
flowchart TD
    Consumer["Script Detail Consumer"] --> Props["ScriptInfoSectionProps"]
    Props --> Section["ScriptInfoSection"]
    Section --> Formatter["Platform Formatter"]
    Section --> Cell["InfoCell"]
    Cell --> Avatar["Author Avatar"]
    Section --> Header["Headline and Description"]
    Section --> Details["Metadata Grid"]
    Formatter --> OSUtils["Operating-System Label Utility"]
    Section --> ShellUtils["Shell Label Utility"]
    Avatar --> ImageShim["Next Image Shim"]
    Section --> ClassNames["Class Name Utility"]
```

### Public Components and Types

#### `ScriptAuthor`

`ScriptAuthor` describes the optional author display:

- `name` is required and is used as the displayed value and image alternative text.
- `initials` is optional and takes precedence when no photo is available.
- `photoUrl` is optional and enables an image-backed avatar.

#### `ScriptInfoSectionProps`

`ScriptInfoSectionProps` defines the component contract:

| Property | Type | Required | Presentation Role |
| --- | --- | --- | --- |
| `headline` | `string` | Yes | Script title shown in the card header |
| `subheadline` | `string` | No | Script description shown below the headline |
| `shellType` | `string` | No | Shell identifier converted through the shell utility |
| `supportedPlatforms` | `string[]` | No | Platform identifiers converted through the operating-system utility |
| `category` | `string` | Yes | Script category |
| `author` | `ScriptAuthor` | No | Author name and optional avatar |
| `className` | `string` | No | Additional classes applied to the outer card |

#### `ScriptInfoSection`

`ScriptInfoSection` derives the shell and platform display values, then renders the card. The component sets `displayName` to `ScriptInfoSection`, which improves its identity in React tooling and diagnostics.

## Rendering Structure

The rendered card has two major regions.

1. **Header:** A bordered row contains the required `headline` and the optional `subheadline`. The description is allowed to wrap so long script descriptions do not force horizontal overflow.
2. **Details:** A grid contains metadata cells for shell type, supported platforms, category, and author. Category and author are rendered in different grid placements depending on the content breakpoint.

Each `InfoCell` places the value above its label. Values are truncated visually and expose the complete value through a `title` attribute. This keeps long platform lists, category names, and author names within the available cell width.

```mermaid
flowchart LR
    Card["Outer Card"] --> Header["Header Row"]
    Header --> Headline["Headline"]
    Header --> Description["Optional Description"]
    Card --> Metadata["Metadata Area"]
    Metadata --> Shell["Shell Type Cell"]
    Metadata --> Platforms["Supported Platforms Cell"]
    Metadata --> Category["Category Cell"]
    Metadata --> Author["Optional Added By Cell"]
    Author --> Photo["Photo or Initials"]
```

## Data Transformation and Display Rules

The component performs small, deterministic transformations before rendering.

### Shell Type

The `shellType` prop is passed to `getShellLabel`. The component does not maintain its own shell-label dictionary, so supported identifiers and fallback behavior are defined by the shared shell utility. The resulting label is used as the value of the `Shell Type` cell.

Because `shellType` is optional, callers can omit it when the source record does not provide a shell. The component still requests a display label from the utility, allowing the shared utility to determine the appropriate representation.

### Supported Platforms

The private `formatSupportedPlatforms` function applies the following rule:

- An absent or empty array becomes `All Platforms`.
- A non-empty array is mapped through `getOSLabel` and joined with `, `.

For example, identifiers such as `windows`, `darwin`, and `linux` become a comma-separated human-readable list according to the operating-system utility. The component does not sort, deduplicate, or otherwise alter the input order.

```mermaid
flowchart TD
    Input["supportedPlatforms"] --> HasValues{{"Has Platform Values?"}}
    HasValues -->|"No"| All["All Platforms"]
    HasValues -->|"Yes"| Map["Map Each Identifier Through getOSLabel"]
    Map --> Join["Join Labels With Commas"]
    All --> PlatformValue["Platform Cell Value"]
    Join --> PlatformValue
```

### Author Avatar

The author cell is rendered only when `author` is present. Its avatar behavior is:

1. If `photoUrl` is available, render the image through the frontend-core image shim.
2. If no photo is available, use the explicit `initials` value when supplied.
3. Otherwise, derive initials with `nameInitials(author.name)`.

The image uses the author's name as alternative text, the `logo` fixed image slot for sizing, and `unoptimized` image behavior. The avatar is visually clipped to a circular, bordered frame.

```mermaid
flowchart TD
    Author["author"] --> Exists{{"Author Present?"}}
    Exists -->|"No"| NoAuthor["No Author Cell"]
    Exists -->|"Yes"| PhotoCheck{{"photoUrl Present?"}}
    PhotoCheck -->|"Yes"| Photo["Render Author Photo"]
    PhotoCheck -->|"No"| InitialsCheck{{"Explicit Initials Present?"}}
    InitialsCheck -->|"Yes"| Explicit["Render Explicit Initials"]
    InitialsCheck -->|"No"| Derived["Derive Initials From Name"]
```

## Responsive Layout

The component uses content-width breakpoints rather than viewport-specific JavaScript. Below the large content breakpoint, the details are split into two rows with two columns:

- First row: Shell Type and Supported Platforms
- Second row: Category and, when available, Added by

At the large content breakpoint and above, all available metadata appears in one four-column row. Category and author have desktop-only cells in the first grid, while the second grid is hidden. This avoids duplicating visible metadata at the same breakpoint while preserving the two-row layout on smaller surfaces.

```mermaid
flowchart TD
    Details["Details Area"] --> Breakpoint{{"Large Content Width?"}}
    Breakpoint -->|"No"| Small["Two Rows, Two Columns"]
    Small --> SmallFirst["Shell Type and Supported Platforms"]
    Small --> SmallSecond["Category and Optional Added By"]
    Breakpoint -->|"Yes"| Large["One Row, Up To Four Columns"]
    Large --> LargeCells["Shell, Platforms, Category, Optional Added By"]
```

The outer card applies overflow clipping, a rounded border, a card background, and the shared design-system border and text classes. The optional `className` is merged onto this outer element with `cn`, allowing a consumer to add layout-specific classes without replacing the component's baseline styling.

## Component Interaction and Runtime Flow

The Platform Script Info Section has no asynchronous runtime flow. Its lifecycle is a synchronous render transformation:

```mermaid
sequenceDiagram
    participant Consumer as Script Detail Consumer
    participant Section as ScriptInfoSection
    participant Shell as Shell Label Utility
    participant OS as Operating-System Utility
    participant Cell as InfoCell
    participant Image as Image Shim
    Consumer->>Section: Provide script metadata props
    Section->>Shell: Resolve shellType label
    Section->>OS: Resolve each supported platform label
    Section->>Cell: Render normalized metadata values
    Cell->>Image: Render photo when photoUrl exists
    Image-->>Cell: Display author avatar
    Cell-->>Section: Return metadata cell markup
    Section-->>Consumer: Return responsive information card
```

The only conditional branches are local presentation decisions: whether to render the description, whether to render the author, whether to use a photo or initials, and whether to use the all-platforms fallback.

## Dependency Map

The implementation imports the following shared services and utilities from the frontend-core artifact:

| Dependency | Responsibility in this module |
| --- | --- |
| `embed-shims/next-image` | Supplies the image component abstraction used for author photos |
| `styles/image-sizes.fixedImageSlot` | Provides the `logo` image sizing value |
| `utils/cn` | Merges baseline and caller-provided CSS classes |
| `utils/format.nameInitials` | Derives avatar initials from an author name |
| `utils/os-utils.getOSLabel` | Converts platform identifiers into display labels |
| `utils/shell-utils.getShellLabel` | Converts shell identifiers into display labels |

```mermaid
flowchart LR
    Section["ScriptInfoSection"] --> Image["next-image Shim"]
    Section --> Sizes["fixedImageSlot"]
    Section --> CN["cn"]
    Section --> Initials["nameInitials"]
    Section --> OS["getOSLabel"]
    Section --> Shell["getShellLabel"]
```

These dependencies are presentation and formatting utilities. No GraphQL client, REST client, NATS client, browser storage, or application store is used by this component.

## Usage Pattern

A consumer supplies normalized script metadata and leaves label formatting to the component's shared utilities.

```tsx
import { ScriptInfoSection } from '@flamingo-stack/openframe-frontend-core';

export function ScriptSummary() {
  return (
    <ScriptInfoSection
      headline="System Backup Script"
      subheadline="Creates a comprehensive backup of a Linux system."
      shellType="BASH"
      supportedPlatforms={['linux']}
      category="System Maintenance"
      author={{ name: 'Jordan Lee', photoUrl: '/avatars/jordan.jpg' }}
    />
  );
}
```

When the source record has no platform restriction, pass an empty or absent `supportedPlatforms` value to display `All Platforms`. When author data is unavailable, omit `author`; the details remain valid without an Added by cell.

## Maintenance and Extension Guidance

When changing this module, preserve the following invariants:

- Keep `headline` and `category` required because they define the minimum useful script summary.
- Route new shell or operating-system identifiers through the existing shared utilities rather than duplicating label maps here.
- Preserve the all-platforms fallback for absent and empty platform arrays.
- Keep author photo alternative text tied to the author's name.
- Maintain the paired responsive layouts so category and author do not appear twice at the same breakpoint.
- Use `cn` when adding consumer classes so baseline styling remains intact.
- Keep documentation and examples aligned with the actual prop names, especially `headline` and `subheadline`.

The component is best extended with additional display-only cells or presentation props. Data loading, authorization, mutation handling, and script execution controls should remain in the consuming feature rather than being introduced into this shared card component.

## Source and Ownership

The source implementation is in the `flamingo-stack/openframe-oss-lib` repository and is consumed as the `@flamingo-stack/openframe-frontend-core` package. The source file used for this documentation is [ScriptInfoSection.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/ScriptInfoSection.tsx). The frontend application uses the shared artifact rather than maintaining a separate local implementation of this module.
