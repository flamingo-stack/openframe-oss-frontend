# Types Profile

The Types Profile module defines the shared TypeScript contracts for OpenMSP user profiles and the profile experience. It models profile identity, authentication, organizational information, vendor favorites, vendor comments, activity history, API envelopes, component properties, and independent loading state.

The module is type-only: it does not fetch data, render UI, mutate state, or define routes. Applications use these interfaces to keep profile APIs and profile-oriented React components aligned across the frontend.

## Module Scope

The Types Profile module is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository's web application. Its source is maintained in the OpenFrame OSS Library:

[Profile type definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/profile.ts)

The module contains 14 exported interfaces:

- **Profile domain models:** `ProfileResponse`, `VendorInfo`, `FavoriteResponse`, `CommentResponse`, and `ActivityResponse`.
- **Composite data:** `ProfileData`.
- **API envelopes:** `FavoritesApiResponse`, `CommentsApiResponse`, and `ActivitiesApiResponse`.
- **Component contracts:** `ProfileHeaderProps`, `FavoriteProductsGridProps`, `CommentCardProps`, `CommentsSectionProps`, and `ActivityItemProps`.
- **Loading state:** `ProfileLoadingState`.

## Architecture Overview

The module separates transport models from view contracts. Profile and vendor records describe data returned by services, API response interfaces describe collection-level metadata, and component props describe how presentation components consume that data.

```mermaid
flowchart TD
    Source["Profile Type Definitions"] --> Domain["Domain Models"]
    Source --> Envelopes["API Response Envelopes"]
    Source --> Props["Component Props"]
    Source --> Loading["Profile Loading State"]
    Domain --> Aggregate["Profile Data Aggregate"]
    Envelopes --> Collections["Profile Collections"]
    Aggregate --> ProfileView["Profile Experience"]
    Collections --> ProfileView
    Props --> ProfileView
    Loading --> ProfileView
```

## Domain Models

### ProfileResponse

`ProfileResponse` represents the signed-in user's profile as returned by the profile service.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable profile identifier. |
| `name` | `string` | Display name. |
| `email` | `string` | Primary email address. |
| `profilePicture` | `string \| null` | Profile image reference, when available. |
| `joinDate` | `string` | Date or timestamp representing when the user joined. |
| `authProvider` | Object | Authentication provider and optional provider details. |
| `companyName` | `string \| null` | Associated company name. |
| `jobTitle` | `string \| null` | User's job title. |
| `isCommunityMember` | `boolean` | Whether the user is an OpenMSP community member. |
| `lastSignIn` | `string \| null` | Most recent sign-in timestamp, when known. |
| `department` | `DepartmentRef \| null` | Department reference, when assigned. |
| `employeeId` | `string \| null` | Organization employee identifier, when available. |

The `authProvider.type` field is a closed union with these supported values:

- `google`
- `microsoft`
- `slack`
- `slack_oidc`
- `email`

The optional `providers` array allows a response to carry additional provider identifiers without changing the primary provider discriminator.

### VendorInfo

`VendorInfo` is the vendor snapshot embedded in a favorite. It contains both presentation data and comparison metadata:

- Identity and discovery: `id`, `title`, `slug`, and `description`.
- Branding: nullable `logo`.
- Classification: nullable `category` and `subcategory`.
- Evaluation: nullable `openMSPRating` and `avgRating`.
- Commercial details: nullable `pricingModel`.
- Open-source details: `isOpenSource`, nullable `repository`, and nullable `githubStars`.

The nullable fields allow the profile surface to represent incomplete vendor catalog data without inventing defaults.

### FavoriteResponse

`FavoriteResponse` represents one saved vendor:

- `id` identifies the favorite record.
- `createdAt` records when the favorite was created.
- `vendor` contains the associated `VendorInfo` snapshot.

### CommentResponse

`CommentResponse` represents a user-authored vendor comment. It includes:

- `id`, `content`, and `title` for the comment itself.
- `type`, restricted to `pro` or `con`.
- `importance`, restricted to `Critical`, `Important`, or `Nice-to-have`.
- `createdAt` for chronology.
- A compact vendor reference containing `id`, `title`, `slug`, nullable `logo`, and nullable `category`.
- `canDelete`, which tells the UI whether the current user may remove the comment.

The vendor shape is intentionally smaller than `VendorInfo`, keeping comment payloads focused on the information needed for cards and navigation.

### ActivityResponse

`ActivityResponse` represents one profile activity event:

- `id` is numeric.
- `type` identifies the activity category as supplied by the service.
- `description` is display-ready activity text.
- `createdAt` supports chronological presentation.
- `vendor` is either a compact vendor reference or `null`, because not every activity is vendor-specific.
- `metadata` is either a `Record<string, unknown>` or `null`, allowing activity-specific extensions while preserving an explicit unknown-value boundary.

## Composite Profile Data

`ProfileData` groups the four principal profile resources into one view-oriented object:

```typescript
interface ProfileData {
  profile: ProfileResponse;
  favorites: FavoriteResponse[];
  comments: CommentResponse[];
  activities: ActivityResponse[];
}
```

This aggregate is useful when a page loads the complete profile experience in one orchestration layer. It does not replace the individual API envelopes; collection endpoints can still be loaded independently and progressively.

```mermaid
flowchart LR
    Profile["ProfileResponse"] --> Aggregate["ProfileData"]
    Favorites["FavoriteResponse[]"] --> Aggregate
    Comments["CommentResponse[]"] --> Aggregate
    Activities["ActivityResponse[]"] --> Aggregate
    Aggregate --> Header["Profile Header"]
    Aggregate --> FavoriteGrid["Favorite Products Grid"]
    Aggregate --> CommentSection["Comments Section"]
    Aggregate --> ActivityList["Activity List"]
```

## API Response Envelopes

The collection response interfaces define the payload shape expected from profile-related endpoints.

| Interface | Collection | Metadata |
| --- | --- | --- |
| `FavoritesApiResponse` | `favorites: FavoriteResponse[]` | `total: number` |
| `CommentsApiResponse` | `comments: CommentResponse[]` | `total: number`, `hasMore: boolean` |
| `ActivitiesApiResponse` | `activities: ActivityResponse[]` | `total: number` |

`CommentsApiResponse.hasMore` is the only explicit pagination indicator in this module. It supports an incremental comments experience through `CommentsSectionProps.onLoadMore`.

```mermaid
sequenceDiagram
    participant View as Profile View
    participant Service as Profile Service
    participant State as Profile State

    View->>Service: Request profile collections
    Service-->>State: ProfileResponse
    Service-->>State: FavoritesApiResponse
    Service-->>State: CommentsApiResponse
    Service-->>State: ActivitiesApiResponse
    State-->>View: Render loaded sections
    View->>Service: Request more comments when available
    Service-->>State: Additional CommentsApiResponse
    State-->>View: Append comments and update hasMore
```

## Component Contracts

The component prop interfaces connect the shared models to the profile UI without coupling this module to a component implementation.

### ProfileHeaderProps

`ProfileHeaderProps` requires:

- `user: ProfileResponse` for identity and organization details.
- `onEditProfile: () => void` for the edit action.

### FavoriteProductsGridProps

`FavoriteProductsGridProps` requires:

- `favorites: FavoriteResponse[]` for vendor cards.
- `loading: boolean` for loading and placeholder states.
- An optional `onViewAll: () => void` callback for navigating to the complete favorites collection.

### CommentCardProps

`CommentCardProps` requires:

- `comment: CommentResponse` for content and vendor context.
- `onViewProduct: (vendorSlug: string) => void` for vendor navigation.
- `onDeleteComment: (commentId: string) => void` for deletion handling.

The callbacks deliberately accept stable identifiers rather than whole objects, which keeps event handling independent from rendering details.

### CommentsSectionProps

`CommentsSectionProps` requires:

- `comments: CommentResponse[]`.
- `loading: boolean`.
- An optional `onLoadMore: () => void` callback for progressive loading.

The optional callback accommodates both finite lists and paginated implementations.

### ActivityItemProps

`ActivityItemProps` contains one required `activity: ActivityResponse`. Activity item rendering can therefore handle both vendor-linked and general activity records through the nullable `vendor` field.

## Loading State

`ProfileLoadingState` tracks loading independently for each profile surface:

| Field | Purpose |
| --- | --- |
| `profile` | Loading state for the primary user profile. |
| `favorites` | Loading state for favorite vendors. |
| `comments` | Loading state for comments. |
| `activities` | Loading state for activity history. |

Independent flags allow the page to render available sections while another collection is still loading. They also prevent a slow activity or comments request from blocking the profile header.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> ProfileReady: profile loaded
    Loading --> FavoritesReady: favorites loaded
    Loading --> CommentsReady: comments loaded
    Loading --> ActivitiesReady: activities loaded
    ProfileReady --> Complete: all required sections loaded
    FavoritesReady --> Complete: all required sections loaded
    CommentsReady --> Complete: all required sections loaded
    ActivitiesReady --> Complete: all required sections loaded
    Complete --> [*]
```

The state diagram describes independent section transitions conceptually. The interface itself stores four booleans and does not impose a state machine or require all sections to finish together.

## End-to-End Data Flow

A typical profile screen uses the module in the following order:

1. A data-access layer requests the profile, favorites, comments, and activities resources.
2. The response bodies are represented by the corresponding domain models or API envelopes.
3. The application stores one `ProfileLoadingState` flag per resource.
4. `ProfileHeaderProps` receives the profile record.
5. `FavoriteProductsGridProps`, `CommentsSectionProps`, and `ActivityItemProps` receive their collections.
6. Comment cards use vendor slugs for product navigation and comment IDs for deletion.
7. If the comments envelope reports `hasMore`, the comments section invokes `onLoadMore`.

```mermaid
flowchart TD
    Request["Profile Requests"] --> Responses["Typed API Responses"]
    Responses --> Store["Profile Data and Loading State"]
    Store --> HeaderProps["ProfileHeaderProps"]
    Store --> FavoritesProps["FavoriteProductsGridProps"]
    Store --> CommentsProps["CommentsSectionProps"]
    Store --> ActivityProps["ActivityItemProps"]
    CommentsProps --> More["Optional Load More"]
    More --> Request
    HeaderProps --> Render["Profile Experience"]
    FavoritesProps --> Render
    CommentsProps --> Render
    ActivityProps --> Render
```

## Type Relationships and Invariants

- Every `FavoriteResponse` contains a complete `VendorInfo` object.
- A `CommentResponse` contains a reduced vendor reference and a deletion permission flag.
- An `ActivityResponse` may be unrelated to a vendor, so its vendor reference is nullable.
- `ProfileData` requires all four top-level collections, while the API envelopes allow each collection to be retrieved independently.
- Dates and timestamps are represented as strings; parsing and display formatting belong to consuming applications.
- Nullable fields represent unavailable data and should not be rendered as the literal string `null`.
- `metadata` is intentionally unknown-valued. Consumers should narrow individual metadata properties before using them.
- The module defines data contracts only. Authorization, validation, persistence, pagination requests, error handling, and routing remain outside its boundary.

## Integration Guidance

### Consuming Profile Data

Use the narrowest contract that matches the operation:

- Use `ProfileResponse` for identity and profile-header data.
- Use `FavoriteResponse` for favorite lists and vendor cards.
- Use `CommentResponse` for comment cards and comment actions.
- Use `ActivityResponse` for timeline rows.
- Use the API envelope interfaces when collection totals or pagination metadata are needed.
- Use `ProfileData` only when a coordinator has assembled the complete page model.

### Handling Partial Loading

Keep the four `ProfileLoadingState` properties independent. A component should render its available data and use its own loading flag for placeholders, rather than waiting for an unrelated section.

### Handling Optional Values

Treat nullable profile picture, organization, department, employee ID, vendor branding, ratings, pricing, repository data, activity vendors, and activity metadata as normal cases. The type definitions intentionally expose those cases so consumers can provide appropriate empty states.

### Maintaining Compatibility

When extending a profile response:

1. Prefer optional or nullable additions when the backend may omit a field.
2. Preserve existing literal unions unless the service contract is changing intentionally.
3. Update both the full vendor model and compact vendor references only when both payloads expose the new field.
4. Keep callback parameters identifier-based unless a component genuinely needs a larger object.
5. Update consumers and tests in the package that publishes the shared types.

## Dependency Boundary

The module imports `DepartmentRef` from the sibling department type definition within the OpenFrame OSS Library. All other contracts are self-contained. Runtime behavior comes from the consuming application and from the profile APIs; this file contributes no runtime dependency or side effect.

```mermaid
flowchart LR
    Department["DepartmentRef"] --> Profile["ProfileResponse"]
    ProfileTypes["Types Profile"] --> App["Consuming Web Application"]
    ProfileApi["Profile APIs"] --> App
    ProfileTypes -.->|"compile-time contracts"| App
    ProfileApi -->|"profile, favorites, comments, activities"| App
```

## Summary

The Types Profile module is the contract layer for the OpenMSP profile experience. Its interfaces provide a consistent vocabulary for user identity, vendor favorites, vendor comments, activity history, collection metadata, UI callbacks, and independent loading behavior. Keeping these concerns in shared types lets data-access code and presentation components evolve independently while retaining explicit nullability, literal unions, and pagination semantics.
