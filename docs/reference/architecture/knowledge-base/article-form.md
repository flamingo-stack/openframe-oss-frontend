# Article Form

The Article Form module provides the create and edit workflow for knowledge-base articles. It combines Relay-backed article data, assignment data, validated form state, attachment staging, and create or update mutations behind a page-level form experience.

The module supports two entry modes:

- **New Article**: starts with empty defaults and an optional initial folder.
- **Edit Article**: loads the article record and its assignments before enabling editing or saving.

The form can save an article as a draft or publish it. Attachments are uploaded before the article mutation and are attached or removed as part of the save request.

## Responsibilities

The module owns the following concerns:

- Translating a Relay `KnowledgeBaseItem` fragment into form-ready values.
- Waiting for both the article record and assigned targets before seeding an edit form.
- Rendering page actions and the article fields.
- Validating values with React Hook Form and the article schema.
- Uploading new files to temporary attachment storage.
- Deferring deletion of existing files until the article is saved.
- Building create and update mutation inputs.
- Refreshing knowledge-base, archive, assignment, and article-detail data after a successful save.

## Module Components

| Component | Role |
| --- | --- |
| `ArticleFormView` | Page coordinator for new and edit flows, loading state, navigation, and save actions. |
| `ArticleFormRecord` | Relay fragment adapter that normalizes article data into form state. |
| `useArticleAttachments` | Tracks existing, added, removed, uploading, and failed attachments. |
| `useArticleForm` | Owns React Hook Form state, seeding, validation, save-click protection, and post-save navigation. |
| `useSaveArticle` | Converts form state into GraphQL create or update mutations and invalidates affected data. |
| `ArticleFormFields` | Presents the title, folder, content, tags, assignments, and attachment controls. |
| `ArticleRecordLoader` | Suspense boundary that resolves the edit article and reports it to the page coordinator. |

The field renderer uses shared UI components from OpenFrame Frontend Core, including input, field wrapper, and file-upload primitives. It also uses the knowledge-base folder picker and native file selection utilities.

## Architecture Overview

```mermaid
flowchart TD
    Page["Article Form View"] --> Loader["Article Record Loader"]
    Page --> Assignments["Assigned Items Query"]
    Page --> FormHook["Article Form Hook"]
    FormHook --> Fields["Article Form Fields"]
    FormHook --> Attachments["Article Attachments Hook"]
    FormHook --> Save["Save Article Hook"]
    Loader --> Record["Article Form Record"]
    Record --> FormHook
    Assignments --> FormHook
    Fields --> CoreUI["OpenFrame Frontend Core UI"]
    Attachments --> TempAPI["Temporary Attachment GraphQL API"]
    Save --> ArticleAPI["Article GraphQL API"]
    Save --> Refresh["List and Query Refresh"]
```

## Data Model

### Form Values

`ArticleFormData` is inferred from `articleFormSchema`. The code uses the following fields when constructing and saving the form:

- `title`, mapped to the article `name` field.
- `folderId`, mapped to `parentId` for create and update operations.
- `body`, mapped to `content`.
- `tags`, represented as tag identifiers.
- `assignments`, represented by the assignment selector state.

New forms use `ARTICLE_FORM_DEFAULTS` and replace the default folder with `initialFolderId` when one is supplied.

### Loaded Article Record

`readArticleFormRecord` reads an inline Relay fragment containing:

- `name`
- `parentId`
- `content`
- `status`
- `tags`, with `id` and `key`
- `attachments`, with identifier, file name, size, and content type

It maps these fields as follows:

| Relay field | Form or view value |
| --- | --- |
| `name` | `values.title` |
| `parentId` | `values.folderId`, with a root article represented as `null` |
| `content` | `values.body`, defaulting to an empty string |
| `tags[].id` | `values.tags` |
| `tags[]` | `ArticleFormRecord.tags`, used to draw initial tag chips |
| `attachments[]` | `ArticleFormRecord.attachments`, with safe defaults for missing size or content type |
| `status` | Normalized through `toArticleStatus` |

Assignments are deliberately not part of `ArticleFormRecord`. They arrive through a separate request and are combined into `StoredArticle` only when both data sources are ready.

```mermaid
flowchart LR
    Relay["Relay Article Fragment"] --> Normalize["Read Article Form Record"]
    AssignmentQuery["Assigned Items Request"] --> Combine["Build Stored Article"]
    Normalize --> Combine
    Combine --> Seed["Seed Form Once"]
```

### Stored Article

`StoredArticle` captures the complete edit seed:

- Form values, including assignments.
- The original article status.
- Existing stored attachments.

The original status is important when updating an archived article. A successful draft or published save causes the archive listing to refresh because the article is restored from the archive by the server.

## Create and Edit Lifecycle

### New Article

1. `ArticleFormView` receives a `null` `articleId`.
2. The page uses the knowledge-base list as its safe-back destination.
3. No record loader or assignment request is required.
4. `useArticleForm` creates a form immediately from defaults and `initialFolderId`.
5. The user edits fields, optionally uploads files, and chooses **Save as Draft** or **Save and Publish**.
6. `useSaveArticle` calls `createArticle` with the selected folder, form content, tags, assignments, and temporary attachment identifiers.
7. On success, the page navigates to the newly created article details route.

### Edit Article

1. `ArticleFormView` receives an article identifier.
2. The safe-back destination is the article details route.
3. `ArticleRecordLoader` resolves the Relay article fragment.
4. `useAssignedItems` loads the article's knowledge-article assignments.
5. The page creates `StoredArticle` only when the record exists and assignments report readiness.
6. `useSeedForm` seeds the form from the combined values.
7. Fields and save actions remain disabled until the combined seed is ready.
8. The update mutation sends changed article data, attachment changes, and assignment changes.
9. On success, the page navigates back to the article details route.

This two-source loading rule prevents an edit save from treating assignments as empty merely because the article record arrived first.

```mermaid
sequenceDiagram
    participant User
    participant View as Article Form View
    participant Record as Relay Record
    participant Assignments as Assigned Items
    participant Form as Form State
    participant API as Article API

    User->>View: Open new or edit page
    alt Edit article
        View->>Record: Load article fragment
        View->>Assignments: Load assigned targets
        Record-->>View: Article record
        Assignments-->>View: Ready assignments
        View->>Form: Seed combined stored article
    else New article
        View->>Form: Initialize defaults and folder
    end
    User->>View: Choose save action
    View->>Form: Validate values
    Form->>API: Create or update article
    API-->>View: Saved article identifier
    View-->>User: Show success and navigate
```

## Loading and Locking Behavior

The page intentionally renders its title, back button, and save actions on the first paint. On an edit page, the fields show their loading states until the article and assignments are both ready.

The save buttons are locked when any of these conditions is true:

- The edit seed is not loaded.
- A create or update mutation is in progress.
- An attachment upload is still in progress.

`ArticleFormFields` receives `disabled` while the edit seed is unavailable or a save is submitting. This prevents incomplete loaded state or unfinished uploads from being committed.

## Form Validation and Save Protection

`useArticleForm` configures React Hook Form with `zodResolver(articleFormSchema)`. The save path is:

1. Set an in-flight ref before invoking `handleSubmit`.
2. Run schema validation.
3. Clear the ref when validation fails or when the valid callback begins.
4. Show all available validation messages in a destructive toast when validation fails.
5. Pass valid values and the requested draft or published status to `useSaveArticle`.

The in-flight ref closes a small race window in which a second click could occur before the asynchronous mutation state disables the buttons.

## Attachment Workflow

Attachments use a staged lifecycle separate from the article record.

### Adding a File

1. The field UI obtains an `UploadSource` from native file selection.
2. `useArticleAttachments` creates a stable local upload key and displays the row as `uploading`.
3. A GraphQL mutation requests a temporary attachment and presigned upload URL.
4. `putUploadSource` uploads the source to that URL.
5. A successful upload changes the row to `uploaded` and stores the temporary attachment identifier.
6. A failed mutation or upload changes the row to `error` and shows an error toast.

### Removing a File

- Removing an existing article file adds its identifier to `removedIds`; the server does not delete it yet.
- Removing a newly added file removes it from local rows immediately.
- If the temporary upload already exists, a delete-temporary-attachment mutation discards it.
- Failures during temporary discard produce a warning toast, while the article's eventual save still controls existing-file deletion.

A save is blocked while any added upload remains in the `uploading` state. The save receives `tempIds` for uploaded additions and `removedIds` for existing files marked for deletion.

```mermaid
stateDiagram-v2
    [*] --> Uploading: Add file
    Uploading --> Uploaded: Presigned upload succeeds
    Uploading --> Error: Mutation or upload fails
    Uploaded --> Removed: Remove new file
    Error --> Removed: Remove failed row
    Stored --> MarkedForDeletion: Remove existing file
    MarkedForDeletion --> Stored: Cancel or discard local change
    Uploaded --> [*]: Save attaches temporary file
    MarkedForDeletion --> [*]: Save deletes stored file
```

## Save Request Construction

`useSaveArticle` prepares one logical article payload for either mutation.

### Common Fields

- `name` comes from `values.title`.
- `content` comes from `values.body`.
- `summary` is the first 160 characters of the body.
- `status` is either draft or published.
- `tagIds` excludes optimistic tag identifiers that the server does not know yet.
- `attachmentTempIds` contains successfully uploaded temporary files.
- Assignment identifiers are supplied only for assignment kinds reported as changed.

The server limits assignments to 50 identifiers per kind. The hook checks this before committing and reports a save error when the limit is exceeded.

### Create

The create mutation receives the common article payload plus `parentId`. The returned article identifier is used for success feedback and navigation to the article details page.

### Update

The update mutation receives the article identifier, common payload, and attachment deletion identifiers. Folder behavior is explicit:

- A non-null `folderId` becomes `parentId`.
- A null `folderId` becomes `moveToRoot: true`.

The hook does not issue an update when an edit request has no stored article yet, avoiding a write over an unseeded form.

```mermaid
flowchart TD
    Input["Validated Form Values"] --> Summary["Build Name, Content, Summary, Status"]
    Summary --> Tags["Remove Optimistic Tag IDs"]
    Tags --> Assignments["Include Changed Assignment IDs"]
    Assignments --> Attachments["Include Temporary and Deleted Attachments"]
    Attachments --> Decision{{"Create or Update?"}}
    Decision -->|"Create"| Create["createArticle"]
    Decision -->|"Update"| Update["updateArticle"]
    Create --> Refresh["Refresh Affected Data"]
    Update --> Refresh
    Refresh --> Navigate["Toast and Navigate"]
```

## Cache and List Refresh Behavior

After a successful save, the hook:

- Marks the knowledge-base listing as changed.
- Marks archived articles as changed when the saved article started archived.
- Marks assigned-article data as changed when organization or device assignments changed.
- Invalidates the assigned-items React Query key.
- Provides the saved identifier to the page for navigation.

The update mutation also requests the article fields needed by the detail view and list rows, including name, content, summary, status, dates, folder, author, tags, and attachments.

## Error Handling

The module reports failures through toast notifications:

- Form validation: lists schema messages or asks the user to fix highlighted fields.
- Temporary upload creation: reports server user errors or missing attachment data.
- File transfer: reports the native upload error.
- Temporary attachment discard: reports a warning without pretending the discard succeeded.
- Article create or update: converts Relay errors through `getRelayErrorMessage`.
- Assignment limit: reports the per-kind limit before making a mutation.

## Extension and Maintenance Notes

When changing this module:

- Preserve the two-source edit seed. Adding a new loaded field should not make the form ready before its required data is available.
- Keep existing attachments and newly uploaded attachments distinct. Stored files use server identifiers; new rows use stable local keys until the temporary identifier arrives.
- Add new mutation fields to both the request construction and the update mutation selection when the detail or list view needs the returned value.
- Decide whether a new field belongs in `ArticleFormRecord`, `StoredArticle`, or both. Assignments are intentionally separate because they use a separate request.
- Keep draft and published as the only statuses exposed by this form. Archive transitions are handled elsewhere, while saving an archived article restores it through the server's status behavior.
- Update refresh markers and query invalidation when introducing a new data consumer.

## Source Files

The implementation is located under `apps/web/src/app/(app)/knowledge-base/components/article-form/`:

- `article-form-record.ts`
- `article-form-view.tsx`
- `use-article-attachments.ts`
- `use-article-form.ts`
- `use-save-article.ts`

The field renderer and record loader are in the same directory and complete the page composition described above.
