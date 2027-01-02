# User Types

The User Types module defines the shared TypeScript data contracts for user identity, profile presentation, vendor engagement, activity history, and notification preferences. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and consumed by this repository's web application.

The module is type-only: it does not implement persistence, authentication, API calls, validation, or UI behavior. Its purpose is to keep user-related data consistent across those layers.

## Module Location And Ownership

| Item | Value |
|---|---|
| Source file | `openframe-frontend-core/src/types/user.ts` |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend web application |
| Upstream repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source reference | [user.ts at the pinned source revision](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/user.ts) |
| Direct local dependency | `DepartmentRef` from the department types module |

The frontend consumes this package through the pinned package artifact recorded for the repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

User Types sits at the boundary between shared domain contracts and application features. The web application can use the contracts for profile screens, vendor activity displays, favorites, personalization, and administrative role handling without duplicating object shapes.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"publishes shared types"| Package["Frontend Core Package"]
    Package -->|"exports user contracts"| UserTypes["User Types"]
    UserTypes --> Profile["Profile And Identity Features"]
    UserTypes --> Engagement["Vendor Engagement Features"]
    UserTypes --> Preferences["Preference And Notification Features"]
    UserTypes --> Department["Department Reference"]
```

The module models four related but independently usable records:

- `UserProfile` represents the user's identity and organization-facing profile.
- `UserFavorite` represents a user's favorite vendor association.
- `UserActivity` represents an auditable interaction or session event.
- `UserPreferences` represents persisted presentation and notification choices.

## Type Inventory

| Type | Primary purpose | Identity key | Related records |
|---|---|---|---|
| `UserProfile` | Identity, profile, organization, and role data | `id: string` | `DepartmentRef`, `msp_id` |
| `UserFavorite` | User-to-vendor favorite relationship | `id: number` | `user_id`, `vendor_id` |
| `UserActivity` | User interaction or session history | `id: number` | `user_id`, optional `vendor_id` |
| `UserPreferences` | Theme and email notification settings | `id: string` | `user_id` |

## User Profile

`UserProfile` is the broadest contract in the module. It combines account identity, optional professional information, organization membership, authorization role, and lifecycle timestamps.

| Field | Type | Meaning |
|---|---|---|
| `id` | `string` | Stable user identifier. |
| `full_name` | `string \| null` | Display name when supplied. |
| `email` | `string` | User email address. |
| `avatar_url` | `string \| null` | Optional avatar location. |
| `job_title` | `string \| null` | Optional job title. |
| `company` | `string \| null` | Optional company name. |
| `bio` | `string \| null` | Optional biography or profile description. |
| `employee_id` | `string \| null` | Optional organization employee identifier. |
| `department_id` | `string \| null` | Optional department identifier. |
| `department` | `DepartmentRef \| null` | Optional embedded department reference used when the related department is available. |
| `role` | `'user' \| 'super_admin'` | Application role, limited to the two declared values. |
| `msp_id` | `string \| null` | Optional MSP or organization association. |
| `created_at` | `string` | Creation timestamp in serialized string form. |
| `updated_at` | `string` | Last-update timestamp in serialized string form. |

### Profile Nullability And Relationships

The profile deliberately distinguishes required identity values from optional enrichment. A consumer should tolerate missing names, avatars, job titles, company information, biography, employee identifiers, department information, and MSP association.

The `department_id` and `department` fields provide two representations of the same relationship:

- `department_id` is the scalar reference suitable for writes, filtering, or joins.
- `department` is an optional `DepartmentRef` suitable for read models that include related department information.

The source contract does not define the shape of `DepartmentRef`; that shape belongs to the department types module in the same upstream package.

## User Favorites

`UserFavorite` is a compact association record between a user and a vendor. It does not embed either the complete user or vendor object, so consumers should resolve those entities separately when they need display data.

| Field | Type | Meaning |
|---|---|---|
| `id` | `number` | Favorite record identifier. |
| `user_id` | `string` | User associated with the favorite. |
| `vendor_id` | `number` | Vendor associated with the favorite. |
| `created_at` | `string` | Time at which the favorite was created. |

A favorite is therefore modeled as a user-scoped vendor relation rather than a property on `UserProfile`. This allows favorite records to be listed, created, or removed independently of profile updates.

## User Activity

`UserActivity` captures both vendor-specific interactions and account-session events. The `vendor_id` is nullable because activities such as login and logout do not necessarily refer to a vendor.

| Field | Type | Meaning |
|---|---|---|
| `id` | `number` | Activity record identifier. |
| `user_id` | `string` | User who performed or caused the activity. |
| `vendor_id` | `number \| null` | Related vendor when the activity is vendor-specific. |
| `activity_type` | Literal union | Controlled interaction or session event. |
| `created_at` | `string` | Time at which the activity occurred. |
| `metadata` | `Record<string, unknown> \| null` | Optional event-specific values. |

The supported activity values are:

| Value | Interpretation |
|---|---|
| `viewed` | A vendor or related item was viewed. |
| `favorited` | A vendor was added to favorites. |
| `unfavorited` | A vendor was removed from favorites. |
| `upvoted` | A vendor or related item received an upvote. |
| `downvoted` | A vendor or related item received a downvote. |
| `commented` | A user submitted a comment. |
| `compared` | A vendor or vendors were compared. |
| `login` | A user login occurred. |
| `logout` | A user logout occurred. |

`metadata` is optional and intentionally open-ended. Consumers should inspect it according to `activity_type` and should not assume that a particular key exists for every event.

## User Preferences

`UserPreferences` stores user-scoped presentation and notification settings independently from the profile record.

| Field | Type | Meaning |
|---|---|---|
| `id` | `string` | Preferences record identifier. |
| `user_id` | `string` | User who owns the preferences. |
| `theme` | `'light' \| 'dark' \| 'system'` | Preferred visual theme or system-following behavior. |
| `email_notifications` | `boolean` | Whether email notifications are enabled. |
| `created_at` | `string` | Creation timestamp. |
| `updated_at` | `string` | Last-update timestamp. |

The `theme` union is closed. A consumer should handle all three values rather than treating an unknown string as valid. `email_notifications` is a required boolean, so preference consumers do not need to infer an unset state from `null` or `undefined`.

## Relationships And Data Flow

The following flow illustrates how the contracts can be assembled into user-facing behavior without implying a specific API or storage implementation.

```mermaid
flowchart TD
    Identity["User Identity"] --> Profile["UserProfile"]
    Identity --> Preferences["UserPreferences"]
    Identity --> Favorites["UserFavorite Records"]
    Identity --> Activities["UserActivity Records"]
    Favorites --> Vendor["Vendor Reference"]
    Activities --> VendorOptional{{"Vendor Related?"}}
    VendorOptional -->|"yes"| Vendor
    VendorOptional -->|"no"| Session["Login Or Logout Event"]
    Profile --> Department["Optional DepartmentRef"]
```

The contracts support these common read paths:

1. Load `UserProfile` for identity, role, and organization context.
2. Load `UserPreferences` to select theme and notification behavior.
3. Load `UserFavorite` records and resolve each `vendor_id` for favorite lists.
4. Load `UserActivity` records for activity history or analytics.
5. Use `metadata` only when the selected activity type requires additional event context.

## Type-Level Behavior And Guarantees

The source file provides compile-time guarantees rather than runtime behavior:

- Role and theme values are constrained by literal unions.
- Activity names are constrained by a literal union.
- Nullable fields explicitly communicate incomplete or absent related data.
- Vendor relations use numeric identifiers, while user, department, and MSP identifiers use strings.
- Timestamps are serialized as strings; the module does not convert them into `Date` instances.
- `metadata` accepts unknown values, preserving forward compatibility for event-specific payloads.

No runtime parser, defaulting function, formatter, or authorization check is defined in this module. API boundaries and persistence layers remain responsible for validating and transforming untrusted data before it is treated as these types.

## Integration Guidance

### Consuming Profile Data

Use `UserProfile` when a feature needs more than an identifier or email address. Render nullable profile fields with appropriate fallbacks, and treat `role` as an authorization-related value rather than merely a display label.

### Consuming Engagement Data

Use `UserFavorite` for current favorite relationships and `UserActivity` for historical events. Do not infer that every activity has a vendor: `vendor_id` is nullable by design.

### Consuming Preferences

Use `UserPreferences` as the source for theme and email notification choices. The `system` theme should defer to the host application's system preference logic; the type itself does not perform that resolution.

### Evolving The Contracts

When adding a role, theme, or activity value, update every consumer that switches over the corresponding union. When adding profile or preference fields, preserve the existing nullability semantics unless the backing data contract has also changed. For activity metadata, prefer documenting event-specific keys rather than narrowing the shared record to one event shape.

## Boundary Conditions

- The module does not define authentication tokens, password data, or session credentials.
- `UserProfile.role` contains only `user` and `super_admin`; it is not a general-purpose permission model.
- `UserFavorite` and `UserActivity` refer to vendors by ID and do not carry vendor display fields.
- `UserActivity.metadata` may be absent, explicitly `null`, or an object with arbitrary values.
- Timestamp strings have no parsing or timezone behavior in this file; callers must apply the conventions of the producing API.
- The source file imports `DepartmentRef`, so changes to department contracts may affect profile consumers even though the department definition is outside this module.

## Summary

User Types is the shared contract layer for user-centered data in the OpenFrame frontend. `UserProfile` covers identity and organization context, `UserFavorite` models vendor favorites, `UserActivity` records interactions and session events, and `UserPreferences` stores display and notification choices. Together, the four types keep user data boundaries explicit while leaving transport, validation, storage, and presentation behavior to their respective application layers.
