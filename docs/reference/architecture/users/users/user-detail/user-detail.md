# User Detail

The User Detail area handles account actions that require a single directory record: linking the record to an OpenFrame device and changing its suspended state.

## Device Linking

`LinkRecord` identifies the directory record, its provider-facing origin label, and suggested fleet machines. The modal initially selects the first suggestion, then permits a search across up to 50 eligible devices.

The device query applies a status filter for pending, active, inactive, maintenance, and managed devices. Suggestions are shown first, and search results are appended without duplicates. A debounced and deferred search keeps the prior answer visible while the next query loads. If the selected machine is no longer visible, the selection is cleared so the mutation cannot link a hidden result.

```mermaid
sequenceDiagram
    participant User
    participant Modal
    participant Fleet
    participant Directory
    User->>Modal: Open link device
    Modal->>Fleet: Read eligible devices and suggestions
    Fleet-->>Modal: Machine list
    User->>Modal: Search and select machine
    Modal->>Directory: linkDirectoryDevice
    Directory-->>Modal: Device or user errors
    Modal-->>User: Success or failure toast
    Modal-->>User: Refresh account devices after success
```

The modal reports Relay failures separately from GraphQL `userErrors`. A failed device read clears the pick and offers a retry boundary. There is intentionally no unlink action in this flow.

## Suspension

`SuspendTarget` contains the account ID, customer organization ID, and display name. `useSuspendUser` sends `setDirectoryUserSuspended` with a boolean state, then reads the user detail fragments needed to update the header and details tab.

A successful mutation marks the `directoryUsers` list as changed. Provider synchronization errors with code `SYNC_PENDING` are treated as a warning when a person is returned, because the write landed even though the provider read has not caught up. Other user errors are destructive failures.

When suspending a Google account, the provider may close sessions itself. For Microsoft, existing sessions remain open; the flow includes that fact in the success message when `sessionsStillOpen` is true.

## Error And Loading Boundaries

Device loading is isolated in a `LoadingSuspense` island and protected by a content error boundary. The user remains able to close the modal or retry without losing the surrounding detail page. Suspension keeps its confirmation open until the mutation settles and invokes the optional settled callback for the owning dialog.

## Maintenance Notes

Do not broaden the device status filter without checking the directory linking contract. Preserve list refresh signaling after both ordinary success and synchronization-pending success, and keep provider-specific session behavior in the user-facing result rather than treating it as a transport error.
