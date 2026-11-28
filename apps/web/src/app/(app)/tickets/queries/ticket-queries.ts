// Ticket GraphQL queries and mutations (openframe-saas-ai-agent service via /chat/graphql)

import { POLICY_REVIEW_SELECTION } from '../../mingo/queries/policy-review-selection';

export const CREATE_TICKET_MUTATION = `
  mutation CreateTicket($input: CreateTicketInput!) {
    createTicket(input: $input) {
      ticket {
        id
        ticketId
        ticketNumber
        title
        description
        owner {
          ... on ClientTicketOwner {
            type
            machineId
          }
          ... on AdminTicketOwner {
            type
            userId
          }
        }
        deviceId
        deviceHostname
        organizationId
        organizationName
        assignedTo
        assignedName
        tags {
          id
          key
          color
        }
        attachments {
          id
          ticketId
          fileName
          contentType
          fileSize
          uploadedAt
          uploadedBy
        }
        createdAt
        updatedAt
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const CREATE_TEMP_ATTACHMENT_UPLOAD_URL = `
  mutation CreateTempAttachmentUploadUrl($input: CreateTempAttachmentInput!) {
    createTempAttachmentUploadUrl(input: $input) {
      tempAttachment {
        id
        fileName
        contentType
        fileSize
        uploadUrl
        createdAt
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const DELETE_TEMP_ATTACHMENT = `
  mutation DeleteTempAttachment($input: DeleteByIdInput!) {
    deleteTempAttachment(input: $input) {
      userErrors {
        field
        message
      }
    }
  }
`;

export const DELETE_TICKET_ATTACHMENT = `
  mutation DeleteTicketAttachment($input: DeleteByIdInput!) {
    deleteTicketAttachment(input: $input) {
      userErrors {
        field
        message
      }
    }
  }
`;

export const GET_TICKET_QUERY = `
  query GetTicket($id: ID!) {
    ticket(id: $id) {
      id
      ticketId
      ticketNumber
      title
      description
      statusDefinition {
        id
        name
        color
        kind
      }
      availableTransitions {
        id
        name
        color
      }
      pendingApproval {
        id
        approvalType
      }
      creationSource
      owner {
        ... on ClientTicketOwner {
          type
          machineId
          machine {
            id
            machineId
            hostname
            nickname
            organizationId
          }
        }
        ... on AdminTicketOwner {
          type
          userId
          user {
            id
            firstName
            lastName
          }
        }
      }
      deviceId
      deviceHostname
      organizationId
      organizationName
      organizationImage {
        imageUrl
        hash
      }
      assignedTo
      assignedName
      assigneeImage {
        imageUrl
        hash
      }
      tags {
        id
        key
        color
      }
      dialog {
        id
        dialogId
        currentMode
        tokenUsage {
          chatType
          inputTokensSize
          outputTokensSize
          totalTokensSize
          contextSize
        }
      }
      attachments {
        id
        ticketId
        fileName
        contentType
        fileSize
        uploadedAt
        uploadedBy
      }
      notes {
        id
        ticketId
        content
        authorId
        author {
          id
          firstName
          lastName
        }
        authorImage {
          imageUrl
          hash
        }
        createdAt
        updatedAt
      }
      createdAt
      updatedAt
      resolvedAt
      order
    }
  }
`;

/**
 * The board position order. `GET_TICKETS_QUERY` takes its sort as a REQUIRED
 * variable so no caller can forget it; every caller but the tickets table
 * (which sorts by number, `FetchTicketsParams.sort`) passes this.
 */
export const TICKETS_DEFAULT_SORT = { field: 'order', direction: 'ASC' } as const;

export const GET_TICKETS_QUERY = `
  query GetTickets($filter: TicketFilterInput, $first: Int, $after: String, $search: String, $sort: SortInput!) {
    tickets(filter: $filter, first: $first, after: $after, search: $search, sort: $sort) {
      edges {
        cursor
        node {
          id
          ticketId
          ticketNumber
          title
          statusDefinition {
            id
            name
            color
            kind
          }
          owner {
            ... on ClientTicketOwner {
              type
              machineId
              machine {
                id
                machineId
                hostname
                nickname
                organizationId
              }
            }
            ... on AdminTicketOwner {
              type
              userId
              user {
                id
                firstName
                lastName
              }
            }
          }
          deviceId
          deviceHostname
          organizationId
          organizationName
          organizationImage {
            imageUrl
            hash
          }
          assignedTo
          assignedName
          assigneeImage {
            imageUrl
            hash
          }
          tags {
            id
            key
            color
          }
          # Must not outrun the backend — see BOARD_CARD_TICKET_FRAGMENT.
          unreadMessageCount
          createdAt
          updatedAt
          resolvedAt
          order
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
    }
  }
`;

/**
 * A row of a paged ticket list: the same fields `GET_TICKETS_QUERY` selects for the ticket picker and the assignment
 * search, which keep their own document (they page forward through `first` / `after` only). Change both together; the
 * deploy-ordering note below holds for this selection too.
 */
const TICKET_LIST_ROW_FRAGMENT = `
  fragment TicketListRow on Ticket {
    id
    ticketId
    ticketNumber
    title
    statusDefinition {
      id
      name
      color
      kind
    }
    owner {
      ... on ClientTicketOwner {
        type
        machineId
        machine {
          id
          machineId
          hostname
          nickname
          organizationId
        }
      }
      ... on AdminTicketOwner {
        type
        userId
        user {
          id
          firstName
          lastName
        }
      }
    }
    deviceId
    deviceHostname
    organizationId
    organizationName
    organizationImage {
      imageUrl
      hash
    }
    assignedTo
    assignedName
    assigneeImage {
      imageUrl
      hash
    }
    tags {
      id
      key
      color
    }
    unreadMessageCount
    createdAt
    updatedAt
    resolvedAt
    order
  }
`;

/**
 * One page of a ticket list (the /tickets table, its archive, a device's and a customer's Tickets tab): `first` /
 * `after` read forward, `last` / `before` the page before a cursor (CU-17tkuw68auf; when both are sent, `last` /
 * `before` wins, so the unused pair goes as null). A cursor is valid only under the sort it was issued for: one from
 * another sort, or one the server cannot read, is refused with `INVALID_CURSOR`. `filteredCount` counts the filter and
 * the search across every page.
 */
export const GET_TICKETS_PAGE_QUERY = `
  query GetTicketsPage(
    $filter: TicketFilterInput
    $first: Int
    $after: String
    $last: Int
    $before: String
    $search: String
    $sort: SortInput!
  ) {
    tickets(filter: $filter, first: $first, after: $after, last: $last, before: $before, search: $search, sort: $sort) {
      edges {
        cursor
        node {
          ...TicketListRow
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
    }
  }
  ${TICKET_LIST_ROW_FRAGMENT}
`;

// ===== Lifecycle board (custom statuses) =====

/**
 * Deploy-ordering requirement: any field here that the deployed saas-ai-agent
 * does not declare fails validation for the entire document, and
 * `extractGraphQlData` throws on the first GraphQL error — the board columns, the
 * tickets table and the ticket picker (`use-ticket-options.ts`, same document)
 * all come back empty rather than merely missing a badge. So the saas-ai-agent
 * carrying a new field must ship BEFORE a frontend selecting it. Same constraint
 * at the `GET_TICKETS_QUERY` selection. Fields added that way:
 * `unreadMessageCount` (openframe-saas-tenant#3301), `lastActivityAt` /
 * `activityState` (#2938), `machine.nickname` on every
 * `ClientTicketOwner.machine` selection in this file (#3020), and the raw
 * `ticketId` / `dialog.dialogId` companions plus `first` / `after` (#3719).
 */
const BOARD_CARD_TICKET_FRAGMENT = `
  fragment BoardCardTicket on Ticket {
    id
    ticketId
    ticketNumber
    title
    statusDefinition {
      id
      name
      color
      kind
    }
    availableTransitions {
      id
      name
      color
    }
    dialog {
      id
      dialogId
      currentMode
    }
    owner {
      ... on ClientTicketOwner {
        type
        machineId
        machine {
          id
          machineId
          hostname
          nickname
          organizationId
        }
      }
      ... on AdminTicketOwner {
        type
        userId
        user {
          id
          firstName
          lastName
        }
      }
    }
    deviceId
    deviceHostname
    organizationId
    organizationName
    assignedTo
    assignedName
    assigneeImage {
      imageUrl
      hash
    }
    tags {
      id
      key
      color
    }
    unreadMessageCount
    lastActivityAt
    activityState
    escalatedByUser
    resolvedBy
    pendingApproval {
      id
      approvalType
      command
      explanation
      createdAt
      toolCalls {
        toolExecutionRequestId
        toolName
        toolTitle
        toolExplanation
        toolType
        requiresApproval
        approvalType
        toolCallArguments
        ${POLICY_REVIEW_SELECTION}
      }
    }
    createdAt
    updatedAt
    resolvedAt
    order
  }
`;

export const GET_BOARD_COLUMN_TICKETS_QUERY = `
  query GetBoardColumnTickets($statusId: ID!, $limit: Int!, $cursor: String, $search: String, $organizationIds: [ID!], $assigneeIds: [ID!], $tagIds: [ID!], $hasUnreadNotifications: Boolean, $activity: [TicketActivityFilter!]) {
    tickets(
      filter: { statusIds: [$statusId], organizationIds: $organizationIds, assigneeIds: $assigneeIds, tagIds: $tagIds, hasUnreadNotifications: $hasUnreadNotifications, activity: $activity }
      first: $limit
      after: $cursor
      search: $search
      sort: { field: "order", direction: ASC }
    ) {
      edges {
        cursor
        node {
          ...BoardCardTicket
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
    }
  }
  ${BOARD_CARD_TICKET_FRAGMENT}
`;

/**
 * The tickets of one lane whose chat waits on an approval request, in the board's order:
 * the Needs approval page reads the Tech Required lane through it. Its own document, so
 * the board's query does not ask for `hasPendingApproval` on its behalf.
 */
export const GET_PENDING_APPROVAL_TICKETS_QUERY = `
  query GetPendingApprovalTickets($statusId: ID!, $limit: Int!, $cursor: String) {
    tickets(
      filter: { statusIds: [$statusId], hasPendingApproval: true }
      first: $limit
      after: $cursor
      sort: { field: "order", direction: ASC }
    ) {
      edges {
        cursor
        node {
          ...BoardCardTicket
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
    }
  }
  ${BOARD_CARD_TICKET_FRAGMENT}
`;

/** How many tickets of one lane wait on an approval request: the sidebar badge's share. */
export const GET_PENDING_APPROVAL_TICKETS_COUNT_QUERY = `
  query GetPendingApprovalTicketsCount($statusId: ID!) {
    tickets(filter: { statusIds: [$statusId], hasPendingApproval: true }, first: 1) {
      filteredCount
    }
  }
`;

/**
 * The tickets of the given lanes that the end user escalated, newest first (by ticket number,
 * the tickets table's own sort): the home's "Needs you" queue reads the Tech Required lanes
 * through it and lists what is newest, so its first few must be the newest, not the top of a lane.
 */
export const GET_ESCALATED_TICKETS_QUERY = `
  query GetEscalatedTickets($statusIds: [ID!]!, $limit: Int!) {
    tickets(
      filter: { statusIds: $statusIds, escalatedByUser: true }
      first: $limit
      sort: { field: "ticketNumber", direction: DESC }
    ) {
      edges {
        node {
          ...BoardCardTicket
        }
      }
      filteredCount
    }
  }
  ${BOARD_CARD_TICKET_FRAGMENT}
`;

export const GET_TICKET_STATUS_TRANSITION_RULES_QUERY = `
  query TicketStatusTransitionRules {
    ticketStatusTransitionRules {
      from {
        id
      }
      to {
        id
      }
    }
  }
`;

export const TRANSITION_TICKET_MUTATION = `
  mutation TransitionTicket($input: TransitionTicketInput!) {
    transitionTicket(input: $input) {
      ticket {
        id
        statusDefinition {
          id
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const GET_TICKET_TAGS_QUERY = `
  query TicketTags {
    ticketTags {
      id
      key
      description
      color
      createdAt
      createdBy
    }
  }
`;

export const GET_TICKET_ATTACHMENT_DOWNLOAD_URL = `
  query TicketAttachmentDownloadUrl($attachmentId: ID!) {
    ticketAttachmentDownloadUrl(attachmentId: $attachmentId)
  }
`;

export const ADD_TICKET_NOTE_MUTATION = `
  mutation AddTicketNote($input: AddTicketNoteInput!) {
    addTicketNote(input: $input) {
      note {
        id
        ticketId
        content
        authorId
        author {
          id
          firstName
          lastName
        }
        authorImage {
          imageUrl
          hash
        }
        createdAt
        updatedAt
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const UPDATE_TICKET_NOTE_MUTATION = `
  mutation UpdateTicketNote($input: UpdateTicketNoteInput!) {
    updateTicketNote(input: $input) {
      note {
        id
        ticketId
        content
        authorId
        author {
          id
          firstName
          lastName
        }
        authorImage {
          imageUrl
          hash
        }
        createdAt
        updatedAt
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const DELETE_TICKET_NOTE_MUTATION = `
  mutation DeleteTicketNote($input: DeleteByIdInput!) {
    deleteTicketNote(input: $input) {
      userErrors {
        field
        message
      }
    }
  }
`;

export const UPDATE_TICKET_MUTATION = `
  mutation UpdateTicket($input: UpdateTicketInput!) {
    updateTicket(input: $input) {
      ticket {
        id
        ticketNumber
        title
        description
        owner {
          ... on ClientTicketOwner {
            type
            machineId
          }
          ... on AdminTicketOwner {
            type
            userId
          }
        }
        deviceId
        deviceHostname
        organizationId
        organizationName
        assignedTo
        assignedName
        tags {
          id
          key
          color
        }
        attachments {
          id
          ticketId
          fileName
          contentType
          fileSize
          uploadedAt
          uploadedBy
        }
        createdAt
        updatedAt
      }
      userErrors {
        field
        message
      }
    }
  }
`;

/**
 * The reopen verb (ClickUp 86ajnyctz): flips a Resolved/Archived ticket back
 * open, records the optional reason (backend trims, <=1000 chars), and fires
 * the TICKET_EVENT chat card + the TICKET_REOPENED notification. Idempotent:
 * on an already-open ticket it returns success with the current kind.
 * `targetStatusKind` is the kind-token the backend reopened into
 * (AI_ASSISTANCE / TECH_REQUIRED / ...), same vocabulary as the chat event.
 */
export const REQUEST_TICKET_REOPEN_MUTATION = `
  mutation RequestTicketReopen($input: TicketReopenInput!) {
    requestTicketReopen(input: $input) {
      ticketId
      targetStatusKind
      userErrors { field message }
    }
  }
`;

/**
 * Resets the caller's side of the dialog's unread client-message counter
 * (`Dialog.unreadMessageCount`). For an admin token that is the side every
 * technician shares, so one technician reading the chat clears the board's
 * "New Message" badge for all of them. Idempotent; a reply resets it too.
 */
export const MARK_DIALOG_MESSAGES_READ_MUTATION = `
  mutation MarkDialogMessagesRead($input: DialogIdInput!) {
    markDialogMessagesRead(input: $input) {
      dialog { id unreadMessageCount }
      userErrors { field message }
    }
  }
`;

export const REORDER_TICKET_MUTATION = `
  mutation ReorderTicket($input: ReorderTicketInput!) {
    reorderTicket(input: $input) {
      ticket { id order }
      userErrors { field message }
    }
  }
`;

export const ASSIGN_TICKET_MUTATION = `
  mutation AssignTicket($input: AssignTicketInput!) {
    assignTicket(input: $input) {
      ticket { id assignedTo assignedName }
      userErrors { field message }
    }
  }
`;

// Atomic take-over: transition + assign + switch (or create) the client
// dialog in DIRECT mode in one backend transaction. An invalid transition
// comes back as a userError, like transitionTicket.
export const TAKE_OVER_TICKET_MUTATION = `
  mutation TakeOverTicket($input: TakeOverTicketInput!) {
    takeOverTicket(input: $input) {
      ticket {
        id
        statusDefinition { id name color kind }
        assignedTo
        assignedName
      }
      userErrors { field message }
    }
  }
`;

export const UNASSIGN_TICKET_MUTATION = `
  mutation UnassignTicket($input: TicketIdInput!) {
    unassignTicket(input: $input) {
      ticket { id }
      userErrors { field message }
    }
  }
`;

export const UNLINK_DEVICE_FROM_TICKET_MUTATION = `
  mutation UnlinkDeviceFromTicket($input: TicketIdInput!) {
    unlinkDeviceFromTicket(input: $input) {
      ticket { id deviceId deviceHostname }
      userErrors { field message }
    }
  }
`;

export const UNLINK_ORGANIZATION_FROM_TICKET_MUTATION = `
  mutation UnlinkOrganizationFromTicket($input: TicketIdInput!) {
    unlinkOrganizationFromTicket(input: $input) {
      ticket { id organizationId organizationName }
      userErrors { field message }
    }
  }
`;

export const GET_TICKET_STATISTICS_QUERY = `
  query GetTicketStatistics {
    ticketStatistics {
      totalCount
      statusDefinitionCounts {
        status {
          kind
          color
        }
        count
      }
      averageResolutionTimeFormatted
      averageRating
    }
  }
`;

export const ARCHIVE_RESOLVED_TICKETS_MUTATION = `
  mutation ArchiveResolvedTickets($filter: TicketFilterInput) {
    archiveResolvedTickets(filter: $filter) {
      count
      userErrors {
        field
        message
      }
    }
  }
`;
