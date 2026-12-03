# Schedule Utilities

The Schedule Utilities sub-module translates stored schedule criteria and script overrides into editor state, device-preview filters, and mutation inputs.

## Responsibilities

- Normalize nullable criteria arrays into mutable editor arrays.
- Convert criteria to server-backed device filters and complete mutation input.
- Compare criteria as order-insensitive dimensions.
- Resolve effective script arguments and environment variables field by field.
- Preserve the difference between `null` inheritance and empty-array replacement.
- Emit sparse custom-parameter entries only when values differ from script defaults.
- Preserve masked secret values and the script-ID key for repeated script entries.

```mermaid
flowchart TD
    Stored["Stored Schedule Data"] --> Normalize["Normalize Criteria And Overrides"]
    Normalize --> Editor["Editor State"]
    Editor --> Preview["Device Preview Filter"]
    Editor --> Payload["Sparse Schedule Mutation Input"]
    Payload --> Server["Schedule API"]
```

## Detailed Reference

See the generated [Schedule Utilities reference](../../../schedule-utils.md) for data models, conversion functions, inheritance semantics, duplicate-script behavior, and correctness guidance.
