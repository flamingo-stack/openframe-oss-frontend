# Query String

The Query String module provides a small, deterministic helper for converting named string values into an HTTP query string. It belongs to the OpenFrame Frontend Core utility library and is consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

Its single exported function, `queryString`, omits parameters whose values are `undefined` and percent-encodes both parameter names and values with `encodeURIComponent`. The resulting format uses `%20` for spaces rather than `+`, which keeps it compatible with consumers that decode values with `decodeURIComponent`.

## Module Context

The Query String implementation is supplied by the OpenFrame OSS Library rather than defined locally in the OpenFrame OSS Frontend application.

| Item | Value |
| --- | --- |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source file | [query-string.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/query-string.ts) |
| Export | `queryString` |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Consumed version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |
| Local role | Utility used by applications that need to construct query strings |

The dependency is an upstream runtime library of OpenFrame OSS Frontend. Because the source implementation is assembled into that library, behavior changes should be made and reviewed in the OpenFrame OSS Library source.

## Purpose and Responsibilities

The module has one responsibility: serialize a record of optional string parameters into the query portion of a URL.

It performs four operations:

1. Read entries from the input record in the order returned by `Object.entries`.
2. Remove entries whose value is `undefined`.
3. Encode each remaining key and value with `encodeURIComponent`.
4. Join the encoded `key=value` pairs with `&`.

It does not add a leading `?`, parse an existing query string, coerce non-string values, sort keys, or interpret application-specific parameter semantics.

## Architecture Overview

```mermaid
flowchart LR
    App["Application Code"] --> QueryString["queryString Utility"]
    QueryString --> Filter["Remove undefined values"]
    Filter --> Encode["Encode keys and values"]
    Encode --> Join["Join pairs with ampersands"]
    Join --> Result["Query string result"]
    Library["OpenFrame Frontend Core Library"] --> QueryString
```

The application supplies a record, while the library utility owns serialization details. The result is returned to the caller, which decides whether to prepend `?` or combine it with a path.

## API Reference

### `queryString`

```typescript
queryString(params: Record<string, string | undefined>): string
```

#### Input

`params` is a record whose keys are query parameter names and whose values are either strings or `undefined`.

- A string value is included in the output, including an empty string.
- An `undefined` value is omitted entirely.
- Keys are encoded just like values, so reserved characters in names are safe.
- The function accepts strings only; it does not define conversion behavior for numbers, booleans, arrays, or objects.

#### Output

The function returns a string containing zero or more encoded `key=value` pairs separated by `&`.

- Multiple entries produce pairs in object-entry order.
- An empty input record returns an empty string.
- An input containing only `undefined` values returns an empty string.
- The return value has no leading `?`.

## Serialization Flow

```mermaid
flowchart TD
    Input["Record of optional string values"] --> Entries["Object.entries"]
    Entries --> Defined{{"Value is defined?"}}
    Defined -->|"No"| Skip["Omit entry"]
    Defined -->|"Yes"| EncodeKey["Encode parameter name"]
    EncodeKey --> EncodeValue["Encode parameter value"]
    EncodeValue --> Pair["Create key=value pair"]
    Skip --> Join["Join retained pairs with &"]
    Pair --> Join
    Join --> Output["Return string without leading ?"]
```

The filter runs before encoding. Consequently, `undefined` is not represented as the text `undefined`, while an empty string remains a valid encoded value and produces a trailing equals sign for that parameter.

## Encoding Behavior

Both sides of every pair are passed independently to `encodeURIComponent`:

```typescript
const encodedPair = `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
```

This protects query names and values from being confused with query syntax. For example, an ampersand inside a value is encoded instead of becoming a separator, and spaces become `%20` rather than `+`.

| Input | Result |
| --- | --- |
| `{ search: "open frame" }` | `search=open%20frame` |
| `{ "display name": "A&B" }` | `display%20name=A%26B` |
| `{ page: "2", filter: undefined }` | `page=2` |
| `{ empty: "" }` | `empty=` |
| `{}` | Empty string |

These examples describe the serialized fragment only. A caller that needs a complete URL must add the path and, when appropriate, a leading `?`.

## Ordering and Omitted Values

The implementation preserves the order produced by `Object.entries(params)`. It does not alphabetize or otherwise normalize the record. This makes output predictable for a given JavaScript object while leaving ordering policy with the caller.

Undefined values are omitted rather than serialized. This distinction is useful for optional filters and pagination fields where an absent value should not be sent to an endpoint.

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant Utility as Query String Utility
    participant Runtime as JavaScript Runtime
    Caller->>Utility: Pass parameter record
    Utility->>Runtime: Read object entries
    Runtime-->>Utility: Ordered key and value pairs
    Utility->>Utility: Filter undefined values
    Utility->>Runtime: Encode keys and values
    Runtime-->>Utility: Percent-encoded strings
    Utility->>Utility: Join pairs with ampersands
    Utility-->>Caller: Return query fragment
```

## Usage Pattern

```typescript
const query = queryString({
  search: "open frame",
  page: "2",
  sort: undefined,
});

const href = query ? `/records?${query}` : "/records";
```

The helper deliberately returns only the fragment so callers can choose the correct URL behavior when no parameters remain. In the example, the result is `search=open%20frame&page=2`, and the omitted `sort` field does not appear.

## Edge Cases and Constraints

### Empty Values

An empty string is defined and is therefore included. For `{ status: "" }`, the result is `status=`. Callers that want empty strings omitted must remove or transform them before invoking the utility.

### Undefined Values

`undefined` means “do not send this parameter.” It is filtered before encoding, so the output never contains `key=undefined` as a result of an omitted field.

### Special Characters

Reserved query characters in names and values are percent-encoded. This prevents user-provided text from introducing additional parameters or changing the interpretation of the generated string.

### Repeated Parameters

The input type is a record, so it represents one value per key. The function does not provide an array or repeated-key representation. Applications that require repeated parameters need a different serialization strategy or an upstream API that accepts another shape.

### Leading Question Mark

The helper does not add `?`. This avoids producing a dangling question mark when the input serializes to an empty string and allows callers to compose paths conditionally.

## Integration Boundaries

```mermaid
flowchart LR
    Params["Application parameters"] --> Serializer["queryString"]
    Serializer --> Fragment["Encoded query fragment"]
    Fragment --> UrlBuilder["Caller URL composition"]
    UrlBuilder --> Request["Navigation or HTTP request"]
    Decoder["Server or client decoder"] --> Fragment
```

The Query String module is intentionally independent of routing, HTTP clients, state management, and endpoint contracts. It only creates the serialized fragment. URL construction, request dispatch, decoding, validation, and interpretation remain outside the module.

## Maintenance Guidance

When changing this utility, preserve the following behavioral contract unless a coordinated API change is intended:

- Keep the input contract limited to `Record<string, string | undefined>`.
- Continue omitting `undefined` values.
- Encode both keys and values with `encodeURIComponent`.
- Preserve object-entry ordering rather than introducing implicit sorting.
- Return a fragment without a leading `?`.
- Keep spaces encoded as `%20`, not `+`.

Changes belong in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/query-string.ts), then flow to consuming applications through the pinned frontend-core artifact.

## Summary

The Query String module is a focused serialization boundary. It converts optional string records into safely encoded `key=value` pairs, omits undefined options, preserves entry order, and leaves URL composition to its caller. Its small surface area makes it suitable for reusable filters, search terms, pagination, and other optional request parameters without coupling those concerns to a router or HTTP implementation.
