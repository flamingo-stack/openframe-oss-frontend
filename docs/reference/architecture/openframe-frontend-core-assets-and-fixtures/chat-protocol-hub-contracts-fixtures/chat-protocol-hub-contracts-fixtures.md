# Chat Protocol Hub Contracts Fixtures

The Chat Protocol Hub Contracts Fixtures module provides test-only access to the canonical chat, playbook, and record-link contracts served by the OpenFrame hub. It does not duplicate contract fixtures in the frontend package. Instead, it downloads the contract files from the configured hub, verifies each response against the hub manifest, and converts the served representation into strongly typed values used by integration and compatibility tests.

The module belongs to the OpenFrame frontend core library and is consumed at runtime by the repository's web application tests. The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/chat-protocol/__fixtures__/hub-contracts.ts).

## Purpose and Scope

The module establishes one source of truth for wire-level test data shared by the hub, the frontend library, and other clients that implement the same protocols. Its responsibilities are:

- Authenticate requests to the hub's contract endpoints.
- Load the `hub-contracts` manifest once per test process.
- Download named JSON contract files.
- Verify every downloaded file with the SHA-256 digest recorded in the manifest.
- Parse chat, playbook, and record-link contracts into TypeScript shapes.
- Expand the chat wire's named stream references into actual stream arrays.
- Provide a safe empty chat-wire value for test files that must load when contracts are unavailable.
- Fail loudly for partial configuration, missing manifest entries, failed HTTP requests, malformed stream references, or digest mismatches.

This module is test support only. The source explicitly states that no entry of the published package exports it for application use.

## Position in the System

The module is a child of the frontend core assets and fixtures area. Its data models describe behavior implemented by the chat protocol layer, while its test consumers exercise message types, message parts, UI chunks, and slash-command overrides from the frontend core. The actual contract bytes remain owned by the hub that serves them.

```mermaid
flowchart LR
    Hub["OpenFrame Hub"] -->|"Manifest and contract JSON"| Fixture["Chat Protocol Hub Contracts Fixtures"]
    Fixture -->|"Verified ChatWire"| ChatTests["Chat Protocol Tests"]
    Fixture -->|"Verified PlaybookWire"| PlaybookTests["Playbook Tests"]
    Fixture -->|"Verified RecordLinkVectors"| RecordTests["Record Link Tests"]
    ChatProtocol["Frontend Chat Protocol Types"] --> Fixture
    ChatTypes["ChatMessage, ChatPart, UiChunk"] --> Fixture
```

## Contract Ownership Model

The hub owns the contract files. The fixture module owns only the retrieval, verification, typing, and test-facing normalization logic. This separation prevents a stale copy in the frontend package from silently diverging from the server implementation.

```mermaid
flowchart TD
    Owner["Hub Contract Owner"] --> Manifest["hub-contracts Manifest"]
    Owner --> Files["chat-wire.json, playbook-wire.json, record-link-vectors.json"]
    Manifest --> Digest["Expected SHA-256 Digest"]
    Files --> Download["Authenticated Download"]
    Download --> Verify["Digest Verification"]
    Digest --> Verify
    Verify --> Parsed["Typed Test Fixture"]
    Verify --> Failure["Failing Contract Test Setup"]
```

## Configuration

Configuration is read when the module is imported. Values are trimmed, and trailing slashes are removed from the hub origin.

| Variable | Purpose | Behavior |
| --- | --- | --- |
| `FLAMINGO_HUB_BASE_URL` | Origin of the hub serving the contracts | Required together with the secret for contract reads |
| `FLAMINGO_HUB_SECRET` | Fleet secret in CI or a deployment API key outside CI | Sent as a Bearer token on every request |
| `FLAMINGO_HUB_CONTRACTS_REQUIRED` | Forces contract availability | Causes missing credentials to fail instead of producing a skip warning |

A run is considered configured only when both the base URL and secret are present. The following cases are intentional:

1. **Both credentials are present.** Contract tests can execute.
2. **Only one credential is present.** Import-time initialization throws because the configuration is incomplete.
3. **Neither credential is present and required mode is disabled.** The module emits a warning and marks contract access as unavailable. Tests can load and skip contract-dependent cases.
4. **Neither credential is present and required mode is enabled.** Import-time initialization throws, preventing a CI run from passing without contract coverage.

The base URL may point to a preview deployment, such as a branch-specific hub preview. The secret must be valid for that deployment.

## Public Test-Facing Components

### `HUB_CONTRACTS_CONFIGURED`

A boolean constant indicating whether both hub credentials were available. It is also the gate used by contract reads. When credentials are absent in optional mode, the value is `false` and contract reads return `null`.

### `RecordLinkVectors`

An interface describing the shared record URI and record-link grammar. It contains:

- `uris`: canonical record types, identifiers, and URI or href values.
- `readHrefs`: href values that must resolve back to a type and identifier.
- `notRecords`: strings that must not be interpreted as records.
- `collections`: collection-level links.
- `markdown`: expected record-link markdown renderings.
- `links`: text containing one or more extracted record links.

These vectors allow the library, hub, and Java agent to validate the same parsing and rendering cases.

### `ChatWire`

An interface describing the complete chat protocol fixture. It combines identity values, stored message parts, request and history payloads, stream sequences, and approval-specific messages and payloads.

The identity fields include fixture URIs and URLs for blog, ticket, collection, video, and task records, plus conversation, assistant, and proposal identifiers. The message fields include stored answer, user, and receipt parts and an approval card message.

The request and response fields include:

- `HISTORY_RESPONSE`, representing conversation history lookup.
- `CHAT_REQUEST_BODY`, including the conversation identifier, messages, and `WireCommandOverride`.
- `APPROVAL_REQUEST_BODY`, constrained to the `submit-message` trigger.
- Approval response, rejection, and refusal streams.

The stream fields include ordinary answer behavior, collection citations, tool errors, turn failures, aborts, approvals, approval batches, and groups of whole message streams.

### `PlaybookWire`

An interface describing playbook protocol vocabulary and representative payloads. It includes numeric limits, valid start modes, answer origins, step states, settled states, the record field name, the form tool name, command parsing cases, one run value, and one question value.

The `run` and question `form` fields are intentionally typed as `unknown`. Their exact structures are supplied by the hub contract and are validated by consumers that understand the corresponding playbook payload.

### `readHubContract`

The generic primitive for reading one hub-owned JSON contract:

```typescript
readHubContract<T>(file: string): Promise<T | null>
```

It returns a parsed value of type `T` when contract access is configured, or `null` when optional contract access is unavailable. It throws when the manifest cannot be read, the requested file is not listed, the file request fails, the SHA-256 digest differs, or the response is not valid JSON.

### `readChatWire`

Reads `chat-wire.json` through `readHubContract`, then normalizes its two stream groups. The served JSON uses string keys to refer to stream properties because JSON cannot contain object references. This function resolves those keys into actual `UiChunk[]` arrays before returning the `ChatWire`.

### `readPlaybookWire`

Reads `playbook-wire.json` and returns a `PlaybookWire` or `null`.

### `readRecordLinkVectors`

Reads `record-link-vectors.json` and returns `RecordLinkVectors` or `null`.

### `NO_CHAT_WIRE`

A complete empty `ChatWire` value used to keep test modules loadable when the hub is unavailable. Its values preserve the shape of the real fixture: strings are empty, arrays are empty, the history response reports no found conversation, and approval payloads use their required structural fields.

`NO_CHAT_WIRE` is not a substitute for contract coverage. Tests that require real cases should use the configured flag or the presence of a loaded wire to skip explicitly.

## Retrieval and Verification Flow

All contract reads use the same request pipeline. The manifest promise is cached, so the manifest endpoint is fetched at most once for the lifetime of the module instance.

```mermaid
sequenceDiagram
    participant Test as Test Suite
    participant Fixture as Fixture Module
    participant Hub as OpenFrame Hub
    participant Manifest as Contract Manifest

    Test->>Fixture: readHubContract(file)
    Fixture->>Fixture: Check HUB_CONTRACTS_CONFIGURED
    alt Contracts unavailable
        Fixture-->>Test: null
    else Contracts configured
        Fixture->>Manifest: GET manifest with Bearer token
        Manifest-->>Fixture: File-to-digest map
        Fixture->>Hub: GET requested contract with Bearer token
        Hub-->>Fixture: Contract text
        Fixture->>Fixture: Compute SHA-256
        Fixture->>Fixture: Compare actual and expected digest
        alt Digest matches
            Fixture->>Fixture: Parse JSON
            Fixture-->>Test: Typed contract value
        else Digest differs
            Fixture-->>Test: Throw verification error
        end
    end
```

## Chat Wire Normalization

The hub serves `NEW_MESSAGE_STREAMS` and `CARD_MESSAGE_STREAMS` as maps from a consumer-facing name to a property key in the same JSON object. This is necessary because JSON has no references to another property by identity.

The internal `ServedChatWire` type models that transport representation. The `streamsByName` helper then performs three operations for each named stream:

1. Iterates over the name-to-key entries.
2. Looks up the referenced property on the served wire.
3. Verifies that the property is an array and stores it under the consumer-facing name.

If a referenced property is missing or is not an array, normalization throws an error identifying the missing stream key. The returned `ChatWire` therefore exposes the more useful shape expected by tests: `Record<string, UiChunk[]>` rather than `Record<string, keyof ChatWire>`.

```mermaid
flowchart TD
    Served["Served Chat Wire"] --> Names["Named Stream References"]
    Served --> Properties["UiChunk Array Properties"]
    Names --> Lookup["streamsByName Lookup"]
    Properties --> Lookup
    Lookup -->|"Array found"| Normalized["Named UiChunk Arrays"]
    Lookup -->|"Missing or non-array"| Error["Normalization Error"]
```

## Data Contracts

### Chat Message and Stream Data

`ChatWire` imports `ChatMessage` and `ChatPart` from the frontend chat message types and `UiChunk` from the UI chunk types. This keeps the fixture contract aligned with the same types used by chat rendering and stream processing rather than introducing fixture-only message definitions.

The stream fixtures model complete protocol scenarios, not just individual chunks. Examples represented by the named fields include:

- A normal assistant answer.
- A response containing a collection citation.
- A tool failure.
- A failed turn.
- An aborted turn.
- A single approval request.
- An approval batch.
- Approval response, rejection, and refusal outcomes.
- A new message stream that opens its own assistant message.
- A card continuation stream that continues the message containing a card.

### Request and History Shapes

The history response contains a conversation identifier, a found flag, and an ordered message list. The chat request contains an identifier, ordered messages, and a slash-command override. Approval requests contain an identifier, the fixed `submit-message` trigger, and the messages involved in the approval interaction.

### Record-Link Data

`RecordLinkVectors` is deliberately expressed as arrays of small structural objects. That makes the same fixture usable for URI generation, href parsing, collection links, markdown rendering, and multi-link extraction without coupling the vectors to one implementation's internal classes.

## Error and Skip Semantics

The module distinguishes environmental unavailability from contract corruption:

| Condition | Result |
| --- | --- |
| Optional credentials absent | Warning, `HUB_CONTRACTS_CONFIGURED === false`, reads return `null` |
| Required credentials absent | Import-time error |
| Only one credential present | Import-time error |
| Manifest request fails | Error from the manifest request |
| Contract is absent from manifest | Error naming the missing file |
| Contract request returns non-success | Error containing the request path and status |
| SHA-256 mismatch | Error containing the actual and expected digests |
| Stream reference is not an array | Error naming the invalid stream property |
| Valid contract JSON | Parsed typed value |

This design lets local development load the test suite without requiring access to a hub while making CI enforcement explicit. A CI job that must verify protocol compatibility should set both credentials and, preferably, `FLAMINGO_HUB_CONTRACTS_REQUIRED`.

## Caching and Request Behavior

The module uses two levels of in-process reuse:

- `manifest` starts as `null` and becomes a promise after the first manifest read. Concurrent callers share that promise.
- Contract files themselves are not cached by this module. Each call to `readHubContract` downloads the requested file and verifies it against the cached manifest.

Every request uses the configured base URL and sends `Authorization: Bearer <secret>`. The base URL is normalized once so a trailing slash does not create a double slash in endpoint paths.

## Typical Test Usage

A test can load a wire and skip cases when contract access is optional. The exact test framework is outside this module, but the intended pattern is represented below:

```typescript
const wire = (await readChatWire()) ?? NO_CHAT_WIRE;

describe.skipIf(!HUB_CONTRACTS_CONFIGURED)('hub chat wire', () => {
  it('replays the canonical answer stream', () => {
    expect(wire.ANSWER_STREAM).not.toHaveLength(0);
  });
});
```

When the hub is configured, tests should assert the real contract behavior rather than relying on `NO_CHAT_WIRE`. When it is not configured, the empty value allows test files to import and construct their cases without dereferencing `null`.

## Design Invariants

The following invariants are important when changing this module or the served contract files:

1. The hub remains the source of truth for contract bytes.
2. A contract is accepted only when its digest matches the manifest.
3. A manifest entry is required for every requested file.
4. The public fixture types match the shapes consumed by chat and protocol tests.
5. Named chat streams are returned as actual `UiChunk[]` arrays, not unresolved property names.
6. Optional local runs may skip contract-dependent tests, but required CI runs must fail without credentials.
7. Missing or malformed stream references must fail rather than silently producing partial fixtures.
8. This module remains test support and must not become an application runtime dependency.

## Change Guidance

Changes to the hub's JSON contracts should be made in coordination with the hub contract owner. After a contract shape changes, update the corresponding TypeScript interface only when the served data and all protocol consumers have been updated together. Preserve digest verification and the configured-versus-skipped distinction; weakening either makes compatibility tests less trustworthy.

When adding a new contract file:

1. Add the file to the hub's `hub-contracts` manifest.
2. Add or update the corresponding TypeScript interface.
3. Add a reader that delegates to `readHubContract`.
4. Define the expected unavailable behavior, normally `null` from the reader.
5. Add tests that exercise the real contract when configuration is available.
6. Keep all contract-dependent test cases explicitly skippable in optional local environments.

## Summary

Chat Protocol Hub Contracts Fixtures is a verification boundary between the frontend test suite and the hub-owned protocol contracts. It centralizes authentication, manifest caching, digest validation, JSON parsing, and chat-stream normalization so that tests consume the same wire definitions as the systems they validate. Its empty fallback supports developer ergonomics, while its strict configuration and integrity checks preserve CI confidence in chat, playbook, and record-link compatibility.
