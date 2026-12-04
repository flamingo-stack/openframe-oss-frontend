# Presentation Utilities

The Presentation Utilities area contains small transformations shared by Users list, group membership, device linking, and user editing.

## Device Origins

`deviceOrigin` identifies a directory device using its source ID prefix before falling back to the directory provider. It distinguishes Intune, ChromeOS, mobile, Entra ID, and Google Workspace records. The result supplies a short list label and a member-list label.

`recordDetail` adds a relative last-seen time when one is valid. `matchedKeysLabel` turns directory matching keys into labels such as Hostname, OS, and Serial Number. `machineSummary` combines a normalized device type and operating-system version, while `machineLinkFacts` reports the serial number and whether a directory record already exists.

## Phone Sources

`readUserPhone` reads three wire locations but exposes one `UserPhone` value. It chooses mobile first, then the first business phone, then the local account phone. The returned `target` tells the edit flow where a changed value must be written, and `otherBusinessPhones` preserves business numbers not displayed in the form.

```mermaid
flowchart TD
    Account["Directory account"] --> Mobile["Mobile phone"]
    Account --> Business["Business phones"]
    Account --> Local["Local phone"]
    Mobile --> Choose["Choose displayed phone"]
    Business --> Choose
    Local --> Choose
    Choose --> Target["PhoneTarget and preserved values"]
    Target --> Edit["Edit user input"]
```

## Design Constraints

These helpers intentionally encode product language and precedence rules rather than generic formatting. Keep provider and source identifiers at their boundaries, validate dates before relative formatting, and preserve all undisplayed business phone values during writes.
