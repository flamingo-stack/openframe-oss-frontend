# Types User

The Types User module defines the shared TypeScript contracts for user identity, profile information, vendor engagement, and persisted preferences. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame OSS Frontend application through the pinned preview package version `0.0.977`.

The module is type-only: it does not make network requests, store state, validate runtime input, or render UI. Its purpose is to keep user-related data consistent across API clients, profile surfaces, vendor interactions, analytics, and preference-aware presentation.

## Module Scope

The module exports four object types from `src/types/user.ts`:

| Type | Responsibility | Primary Identity |
| --- | --- | --- |
| `UserProfile` | Represents the account and organizational profile for a user | String user identifier |
| `UserFavorite` | Represents a user’s saved vendor relationship | Numeric favorite identifier, user identifier, vendor identifier |
| `UserActivity` | Represents an interaction or lifecycle event associated with a user | Numeric activity identifier and user identifier |
| `UserPreferences` | Represents persisted presentation and notification settings | String preference identifier and user identifier |

`UserProfile` also embeds the `DepartmentRef` shape from the library’s department types. That reference contains a department `id`, `name`, and `slug`, with optional display ordering and an optional color.

## Architectural Role

Types User sits at the boundary between application features and the shared frontend library. Feature modules can use these contracts without coupling their data models to a specific component or transport implementation.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> UserTypes["Types User"]
    UserTypes --> Profile["UserProfile"]
    UserTypes --> Favorite["UserFavorite"]
    UserTypes --> Activity["UserActivity"]
    UserTypes --> Preferences["UserPreferences"]
    Profile --> Department["DepartmentRef"]
    Profile --> Identity["Account and organization data"]
    Favorite --> Vendor["Vendor engagement"]
    Activity --> History["Activity history"]
    Preferences --> Presentation["Theme and notification behavior"]
```

## Type Contracts

### User Profile

`UserProfile` is the canonical account representation. It combines authentication-adjacent identity, contact details, employment information, organization membership, role, and audit timestamps.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable user identifier |
| `full_name` | `string \| null` | User’s display name when available |
| `email` | `string` | User’s email address |
| `avatar_url` | `string \| null` | URL for the user’s avatar, if configured |
| `job_title` | `string \| null` | User’s job title |
| `company` | `string \| null` | Company name associated with the profile |
| `bio` | `string \| null` | Optional profile biography |
| `employee_id` | `string \| null` | External or internal employee identifier |
| `department_id` | `string \| null` | Department identifier, when assigned |
| `department` | `DepartmentRef \| null` | Embedded lightweight department reference |
| `role` | `'user' \| 'super_admin'` | Authorization role represented by the profile |
| `msp_id` | `string \| null` | MSP organization identifier, when applicable |
| `created_at` | `string` | Profile creation timestamp |
| `updated_at` | `string` | Most recent profile update timestamp |

The nullable fields indicate that a profile can be valid before optional enrichment is complete. Consumers should not assume that a name, avatar, department, company, or employee identifier exists.

The `role` field is a closed union. Code should handle the two declared values explicitly rather than treating arbitrary strings as valid roles.

### User Favorite

`UserFavorite` models a saved association between a user and a vendor. It is intentionally small and is suitable for list membership, favorite toggles, and persistence responses.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Numeric identifier for the favorite record |
| `user_id` | `string` | User who owns the favorite |
| `vendor_id` | `number` | Vendor associated with the favorite |
| `created_at` | `string` | Timestamp when the association was created |

The contract does not include vendor presentation data. A consumer that needs vendor name, logo, classification, or pricing must obtain that information from the vendor domain rather than assuming it is embedded in `UserFavorite`.

### User Activity

`UserActivity` records a user interaction or session lifecycle event. It can optionally identify a vendor and can carry event-specific metadata.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Numeric activity record identifier |
| `user_id` | `string` | User who generated the activity |
| `vendor_id` | `number \| null` | Related vendor, when the activity is vendor-specific |
| `activity_type` | Activity union | Normalized interaction or lifecycle event |
| `created_at` | `string` | Event timestamp |
| `metadata` | `Record<string, unknown> \| null` (optional) | Additional event-specific values |

The supported `activity_type` values are:

- `viewed`
- `favorited`
- `unfavorited`
- `upvoted`
- `downvoted`
- `commented`
- `compared`
- `login`
- `logout`

`vendor_id` is nullable because authentication events such as `login` and `logout` do not necessarily target a vendor. `metadata` is both optional and nullable, so consumers should treat its absence and an explicit null value as equivalent unless the transport layer distinguishes them.

### User Preferences

`UserPreferences` stores user-scoped settings that affect presentation and notification behavior.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable preference record identifier |
| `user_id` | `string` | User whose preferences are represented |
| `theme` | `'light' \| 'dark' \| 'system'` | Preferred color theme or operating-system default |
| `email_notifications` | `boolean` | Whether email notifications are enabled |
| `created_at` | `string` | Preference record creation timestamp |
| `updated_at` | `string` | Most recent preference update timestamp |

The `theme` union separates an explicit light or dark preference from `system`, which delegates the choice to the operating system or application theme resolver.

## Data Relationships

The four types are related by user identity but represent different concerns. Profile and preferences use string identifiers, while favorite and activity records use numeric record identifiers and numeric vendor identifiers.

```mermaid
flowchart TD
    User["User identified by user_id"] --> Profile["UserProfile"]
    User --> Preferences["UserPreferences"]
    User --> Favorite["UserFavorite"]
    User --> Activity["UserActivity"]
    Profile --> Department["Optional DepartmentRef"]
    Favorite --> Vendor["vendor_id"]
    Activity --> Vendor
    Activity --> Metadata["Optional metadata"]
```

This separation supports several independent read and write paths:

1. A profile flow reads identity and organization fields.
2. A preference flow reads or updates theme and email notification settings.
3. A vendor flow creates or removes favorite associations.
4. An activity flow appends interaction or authentication events.

## Typical Application Flow

Types User are compile-time contracts, so runtime behavior is implemented by the feature or data-access layer that uses them. A typical interaction flow looks like this:

```mermaid
sequenceDiagram
    participant Surface as UI surface
    participant Feature as Feature or data-access layer
    participant API as User-related API
    participant Model as Types User contracts
    Surface->>Feature: Request profile, preferences, or vendor state
    Feature->>API: Fetch or mutate user data
    API-->>Feature: Serialized response
    Feature->>Model: Interpret response as shared type
    Model-->>Feature: Compile-time shape guarantees
    Feature-->>Surface: Render normalized user data
```

The diagram describes type ownership rather than a runtime call from a type alias. TypeScript removes the type declarations during compilation; there is no `Model` object to instantiate at runtime.

## Nullability And Optionality

The module distinguishes between required fields, nullable values, and optional properties:

- Required scalar fields such as `id`, `email`, `created_at`, and `updated_at` are expected to be present in a complete record.
- Nullable fields represent known domain values that may be absent, such as `avatar_url`, `department`, or `vendor_id` for non-vendor activity.
- `UserActivity.metadata` is optional as well as nullable, allowing payloads that omit metadata entirely.
- `DepartmentRef.display_order` is optional, while `DepartmentRef.color` is optional and nullable.

When mapping API responses into these types, preserve the distinction between an absent property and an explicit null only when the API contract gives those states different meaning. Otherwise, normalize both to the same empty-state behavior in the UI.

## Integration Guidance

### Profile Consumers

Use `UserProfile` for identity and account presentation. Prefer `full_name` with an email or another stable fallback when rendering an identity label, and handle missing avatars without assuming a URL exists. Use `role` for role-aware behavior and avoid inferring authorization from optional profile fields.

### Preference Consumers

Use `UserPreferences.theme` as the source of the user’s explicit theme selection. Interpret `system` through the application’s theme-resolution mechanism. Persist `email_notifications` as a boolean rather than using truthy string values.

### Vendor Engagement Consumers

Use `UserFavorite` for saved vendor membership and `UserActivity` for event history. Do not use an activity record as a substitute for current favorite state: a `favorited` event can be followed by an `unfavorited` event, while `UserFavorite` represents the current association.

### Activity Metadata Consumers

Treat `metadata` as untrusted, event-specific data. Narrow or validate individual values before using them, because the contract deliberately types metadata as `Record<string, unknown>` rather than prescribing one schema for every activity type.

## Consistency Invariants

The types imply the following invariants for consumers and persistence code:

- `UserFavorite.user_id` identifies the same user concept represented by `UserProfile.id` and `UserPreferences.user_id`.
- `UserActivity.user_id` identifies the activity owner.
- `UserFavorite.vendor_id` and a vendor-specific `UserActivity.vendor_id` refer to numeric vendor identifiers.
- `UserProfile.department_id` and `UserProfile.department` may be independently unavailable; the embedded reference must not be assumed whenever the identifier exists.
- `created_at` and `updated_at` are serialized timestamp strings. Date parsing and timezone presentation belong to the consuming layer.

These are domain expectations, not runtime assertions. APIs and persistence adapters remain responsible for enforcing them.

## Testing Considerations

Because Types User contains type aliases only, it does not require a runtime unit-test suite. Testing should focus on consumers and adapters:

- Compile representative profile payloads with missing optional profile fields.
- Cover both `user` and `super_admin` role branches.
- Cover all declared activity values, including `login` and `logout` without a vendor identifier.
- Verify theme handling for `light`, `dark`, and `system`.
- Exercise favorite creation and removal independently from activity history.
- Validate metadata narrowing before accessing event-specific properties.

## Source And Ownership

Types User is implemented in the shared OpenFrame Frontend Core library rather than in the application repository. The source file is [openframe-frontend-core/src/types/user.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/user.ts).

The module’s department dependency is the library’s `DepartmentRef` type. User-facing components and domain-specific API adapters should depend on these exported contracts instead of duplicating user profile, favorite, activity, or preference shapes.
