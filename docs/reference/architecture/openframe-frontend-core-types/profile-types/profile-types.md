# Profile Types

The Profile Types module defines the TypeScript contracts used to represent an OpenMSP user profile and the profile-related data displayed around it. It is provided by the OpenFrame Frontend Core artifact and consumed by the web application as a shared type boundary for profile details, favorite vendors, vendor comments, activity history, API envelopes, and profile-oriented component props.

The module is type-only: it contains interfaces and no runtime functions, classes, constants, validation, fetching, or state management. Its primary responsibility is to keep data returned by profile APIs and data passed into profile components structurally consistent.

## Source And Ownership

The definitions are implemented in `openframe-frontend-core/src/types/profile.ts` in the OpenFrame OSS Library. The frontend repository consumes them through the `@flamingo-stack/openframe-frontend-core` artifact.

[View the Profile Types source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/profile.ts)

## Responsibilities

Profile Types covers five related contract groups:

- **Profile identity**: `ProfileResponse` describes the user and authentication metadata.
- **Vendor engagement**: `VendorInfo` and `FavoriteResponse` describe vendors a user has favorited.
- **Community feedback**: `CommentResponse` describes a pro or con comment attached to a vendor.
- **Profile history**: `ActivityResponse` describes an activity item and its optional vendor context.
- **Presentation and transport**: `ProfileData`, API response envelopes, component props, and loading state coordinate the data across screens and components.

## Architecture Overview

Profile Types sits between profile-oriented data sources and the profile presentation layer. API clients or hooks produce response envelopes, application code composes the aggregate profile model, and components receive narrowly scoped props.

```mermaid
flowchart LR
    ProfileApi["Profile API Responses"] --> Contracts["Profile Types"]
    Contracts --> Aggregate["Profile Data Aggregate"]
    Contracts --> ProfileComponents["Profile Components"]
    Aggregate --> ProfileComponents
    Loading["Loading State"] --> ProfileComponents
    VendorDomain["Vendor Domain Data"] --> Contracts
    DepartmentDomain["Department References"] --> Contracts
```

The module does not define the API client or component implementations. It defines the shared shapes that those layers exchange.

## Type Inventory

| Interface | Role | Main Consumers |
|---|---|---|
| `ProfileResponse` | User profile record | Profile header, profile editor, aggregate profile data |
| `VendorInfo` | Detailed vendor summary | Favorite records and vendor-oriented profile views |
| `FavoriteResponse` | Favorite relationship and vendor | Favorite grid and favorites API envelope |
| `CommentResponse` | Vendor comment with moderation metadata | Comment cards and comments section |
| `ActivityResponse` | Profile activity event | Activity list and activity item |
| `ProfileData` | Combined profile view model | Profile page orchestration |
| `FavoritesApiResponse` | Favorites collection envelope | Favorites data loading |
| `CommentsApiResponse` | Paginated comments envelope | Comments data loading and load-more behavior |
| `ActivitiesApiResponse` | Activities collection envelope | Activity data loading |
| `ProfileHeaderProps` | Header input contract | Profile header component |
| `FavoriteProductsGridProps` | Favorites presentation contract | Favorite products grid |
| `CommentCardProps` | Single comment presentation and actions | Comment card |
| `CommentsSectionProps` | Comment list presentation and pagination | Comments section |
| `ActivityItemProps` | Single activity presentation contract | Activity item |
| `ProfileLoadingState` | Independent loading flags | Profile page and profile sections |

## Profile Identity Model

`ProfileResponse` is the canonical user-facing profile record. It combines identity, authentication, organization, membership, and sign-in information.

### Identity And Organization Fields

- `id`: String identifier for the user.
- `name`: Display name.
- `email`: Email address.
- `profilePicture`: Optional profile image reference. `null` means no image is available.
- `companyName`: Optional company name.
- `jobTitle`: Optional job title.
- `department`: Optional `DepartmentRef` imported from the department types module.
- `employeeId`: Optional employee identifier.

### Authentication Fields

`authProvider` is required and contains:

- `type`: A closed union of `google`, `microsoft`, `slack`, `slack_oidc`, or `email`.
- `providers`: An optional string array for additional provider information.

The provider union gives consumers a finite set of supported primary authentication methods while preserving room for provider-specific details in the optional array.

### Membership And Session Fields

- `isCommunityMember`: Boolean indicating whether the user is a community member.
- `joinDate`: String representation of the account join date.
- `lastSignIn`: Optional string representation of the most recent sign-in. `null` represents an unavailable value.

The module intentionally leaves date serialization unspecified. Consumers should use the application’s established date parsing and formatting conventions rather than assuming a particular format from the type alone.

## Vendor And Favorites Model

### Vendor Information

`VendorInfo` is the detailed vendor summary embedded in a favorite. It includes:

- Stable identifiers: `id` and URL-friendly `slug`.
- Display content: `title`, `description`, and optional `logo`.
- Classification: optional `category` and `subcategory`.
- Evaluation: `isOpenSource`, optional `openMSPRating`, and optional `avgRating`.
- Commercial and repository metadata: optional `pricingModel`, `repository`, and `githubStars`.

Most vendor metadata is nullable because a vendor may not have every enrichment, rating, image, or repository field populated.

### Favorite Records

`FavoriteResponse` represents the relationship between the profile and a vendor:

- `id`: Numeric favorite record identifier.
- `createdAt`: String timestamp for when the favorite was created.
- `vendor`: The associated `VendorInfo` record.

This separation allows a favorite to retain relationship metadata while keeping vendor presentation data grouped under `vendor`.

## Comments Model

`CommentResponse` represents a user-authored vendor comment and the information needed to display and manage it.

- `id`: String comment identifier.
- `content`: Comment body.
- `title`: Comment title.
- `type`: Closed union of `pro` or `con`.
- `importance`: Closed union of `Critical`, `Important`, or `Nice-to-have`.
- `createdAt`: String creation timestamp.
- `vendor`: Compact vendor reference containing `id`, `title`, `slug`, optional `logo`, and optional `category`.
- `canDelete`: Whether the current user may delete the comment.

The comment embeds a smaller vendor projection instead of the full `VendorInfo` shape. This keeps comment payloads focused while still providing enough data for display and navigation.

## Activity Model

`ActivityResponse` represents an event in the profile’s activity history.

- `id`: Numeric activity identifier.
- `type`: Activity type string.
- `description`: Human-readable activity description.
- `createdAt`: String creation timestamp.
- `vendor`: Optional compact vendor reference with `id`, `title`, `slug`, and optional `logo`.
- `metadata`: Optional `Record<string, unknown>` for activity-specific details.

The `type` field is intentionally an open string rather than a union. This supports activity types that can evolve independently of the shared frontend artifact. Consumers should treat unknown values defensively and use `metadata` only after checking the activity type they understand.

## Aggregate Profile Model

`ProfileData` combines the four principal profile data domains:

```mermaid
flowchart TD
    Profile["Profile Data"] --> User["Profile Response"]
    Profile --> Favorites["Favorite Response List"]
    Profile --> Comments["Comment Response List"]
    Profile --> Activities["Activity Response List"]
    Favorites --> Vendors["Vendor Information"]
    Comments --> CommentVendor["Compact Vendor Reference"]
    Activities --> ActivityVendor["Optional Compact Vendor Reference"]
```

The aggregate requires all four collections or records:

- `profile`: One `ProfileResponse`.
- `favorites`: An array of `FavoriteResponse`.
- `comments`: An array of `CommentResponse`.
- `activities`: An array of `ActivityResponse`.

This shape is suitable for a profile page that coordinates multiple sections. It does not itself describe whether individual sections are loaded, stale, or failed; those concerns are represented separately by `ProfileLoadingState` and by the application’s data-fetching layer.

## API Response Envelopes

The module defines response envelopes for independently loaded profile sections.

### Favorites API Response

`FavoritesApiResponse` contains:

- `favorites`: Favorite records.
- `total`: Total number of favorites represented by the API query or resource.

### Comments API Response

`CommentsApiResponse` contains:

- `comments`: Comment records for the current page or result set.
- `total`: Total available comments.
- `hasMore`: Whether another page or batch can be requested.

`hasMore` is the explicit pagination signal for the comments section. It is not derived from the array length by this contract.

### Activities API Response

`ActivitiesApiResponse` contains:

- `activities`: Activity records.
- `total`: Total activity count represented by the endpoint.

```mermaid
sequenceDiagram
    participant Page as Profile Page
    participant Data as Profile Data Layer
    participant Api as Profile APIs
    participant View as Profile Sections
    Page->>Data: Request profile sections
    Data->>Api: Fetch profile, favorites, comments, and activities
    Api-->>Data: Typed response envelopes
    Data-->>Page: Profile data and loading state
    Page->>View: Pass section props
    View-->>Page: Request more comments when available
```

The sequence illustrates the contract boundary, not a prescribed implementation. The module does not require one request per section or dictate whether calls are parallel.

## Component Property Contracts

The component prop interfaces keep presentation components independent from API envelope details.

### Profile Header

`ProfileHeaderProps` requires:

- `user`: A complete `ProfileResponse`.
- `onEditProfile`: A no-argument callback invoked when the user chooses to edit the profile.

The callback has no return value contract, so navigation, dialog opening, or local state changes remain the responsibility of the caller.

### Favorite Products Grid

`FavoriteProductsGridProps` requires:

- `favorites`: Favorite records to render.
- `loading`: Whether favorite data is currently loading.
- `onViewAll`: Optional no-argument callback for a view-all action.

The optional callback allows the same grid to be used in compact profile layouts where a view-all action is not available.

### Comment Card

`CommentCardProps` requires:

- `comment`: One `CommentResponse`.
- `onViewProduct`: Callback receiving the vendor slug for product navigation.
- `onDeleteComment`: Callback receiving the comment identifier.

The card does not perform navigation or deletion itself. It reports user intent to its parent through typed callbacks.

### Comments Section

`CommentsSectionProps` requires:

- `comments`: Comments currently available to display.
- `loading`: Whether comments are loading.
- `onLoadMore`: Optional callback for requesting additional comments.

The optional load-more callback aligns with `CommentsApiResponse.hasMore`; the parent can omit the callback when no pagination action is available.

### Activity Item

`ActivityItemProps` requires one `ActivityResponse`. An activity item has no action callback in this contract, so it is a display-focused boundary.

## Loading State

`ProfileLoadingState` provides independent flags for each profile section:

- `profile`
- `favorites`
- `comments`
- `activities`

Independent flags allow a page to render available data while another section is still loading. A consumer should not collapse these flags into one global loading state unless the user experience specifically requires an all-sections loading gate.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> ProfileReady: profile false
    Loading --> FavoritesReady: favorites false
    Loading --> CommentsReady: comments false
    Loading --> ActivitiesReady: activities false
    ProfileReady --> Complete: all required sections ready
    FavoritesReady --> Complete: all required sections ready
    CommentsReady --> Complete: all required sections ready
    ActivitiesReady --> Complete: all required sections ready
    Complete --> [*]
```

The state diagram describes independent readiness transitions conceptually. The interface itself stores booleans and does not define a state machine or error state.

## Data Flow And Relationships

The principal relationships are:

1. A `ProfileResponse` identifies the user and their account context.
2. A `FavoriteResponse` links the user to a fully described `VendorInfo` record.
3. A `CommentResponse` links a comment to a compact vendor projection and exposes deletion permission.
4. An `ActivityResponse` optionally links an event to a compact vendor projection and optional metadata.
5. `ProfileData` aggregates the four domains for page-level coordination.
6. API envelopes preserve collection totals and, for comments, pagination state.
7. Component props narrow the data and callbacks required by each visual section.
8. `ProfileLoadingState` lets each section reflect its own request lifecycle.

## Nullability And Optionality

The contracts use `null` and optional properties for different meanings:

- A nullable property is part of the response shape but has no value for a particular record. Examples include `profilePicture`, `companyName`, `lastSignIn`, and vendor enrichment fields.
- An optional property may be omitted by the caller or response. Examples include `authProvider.providers`, `onViewAll`, `onLoadMore`, and `ActivityResponse.metadata`.
- Arrays such as `favorites`, `comments`, and `activities` are required and should be represented as empty arrays when there are no records.

Consumers should preserve these distinctions when mapping API data to component props.

## Usage Guidelines

- Keep profile API mapping at the data boundary and pass typed records into components.
- Treat authentication provider values as a closed set and provide a fallback display path if external data is not yet normalized.
- Check nullable vendor fields before rendering images, ratings, repository links, or category labels.
- Use `CommentResponse.canDelete` to decide whether deletion is available; do not infer permission from the user identifier in the component.
- Treat `ActivityResponse.metadata` as untrusted, type-unknown data and narrow it based on the activity type before reading fields.
- Use `CommentsApiResponse.hasMore` to control pagination affordances.
- Keep loading indicators section-specific by using the corresponding `ProfileLoadingState` flag.
- Preserve vendor slugs when invoking `onViewProduct`, because the callback contract is based on the slug rather than the numeric vendor identifier.
- Do not add runtime validation assumptions to these interfaces. If an API boundary needs validation, implement it in the consuming data layer.

## Boundaries And Non-Responsibilities

Profile Types does not define:

- Profile API routes or HTTP methods.
- Authentication or authorization behavior.
- Date parsing, localization, or formatting.
- Vendor navigation or deletion side effects.
- Pagination request parameters.
- Error response shapes.
- Runtime schema validation.
- Loading, caching, or retry behavior.
- Visual layout, styling, or accessibility implementation.

Those concerns belong to the application services, hooks, components, or platform conventions that consume these contracts.

## Change Considerations

Changes to these interfaces can affect both the OpenFrame OSS Library artifact and every frontend consumer that imports the profile types. In particular:

- Changing a required field is a breaking change for object literals and API mappers.
- Narrowing a union can reject existing provider, comment, or importance values at compile time.
- Replacing `null` with an optional property changes how consumers distinguish absent values from explicit empty values.
- Renaming callback parameters or changing callback argument types affects component wiring.
- Removing `hasMore` changes comments pagination behavior.
- Expanding `ActivityResponse.metadata` from unknown data to a narrower structure should be coordinated with all activity producers and renderers.

When extending the model, prefer additive optional fields for data that may be unavailable and preserve the existing compact-versus-detailed vendor projections unless the payload boundary is intentionally being redesigned.

## Summary

Profile Types is the shared type contract for the OpenMSP profile experience. It models user identity, authentication metadata, vendor favorites, vendor comments, activity history, aggregate profile data, API collection envelopes, component callbacks, and independent loading indicators. The module provides strong compile-time boundaries while deliberately leaving transport, validation, state management, and presentation behavior to the consuming application.
