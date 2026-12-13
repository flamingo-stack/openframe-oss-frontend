// AI logic config (tenant-wide per agent). A quick action is a one-message playbook: its message is read under that
// name through an alias of `instructions`, which every tenant API has (`message` itself only since playbooks, and a
// field the API does not know refuses the whole query). Avatar/appearance live on ClientView.
const AGENT_AI_CONFIG_FIELDS = `
  id
  agentType
  llmProvider
  providerModel
  answerStyle
  customPrompt
  quickActionsIsDefault
  quickActions {
    id
    name
    message: instructions
    iconName
    iconUrl
    iconProps
  }
  createdAt
  updatedAt
`;

const CLIENT_VIEW_FIELDS = `
  id
  organizationId
  assistantName
  assistantAvatar {
    imageUrl
    hash
  }
  accentColor
  createdAt
  updatedAt
`;

export const GET_CLIENT_AI_CONFIG_QUERY = `
  query ClientAiConfig {
    clientAiConfig {
      ${AGENT_AI_CONFIG_FIELDS}
    }
  }
`;

export const GET_ADMIN_AI_CONFIG_QUERY = `
  query AdminAiConfig {
    adminAiConfig {
      ${AGENT_AI_CONFIG_FIELDS}
    }
  }
`;

export const GET_CLIENT_VIEW_QUERY = `
  query ClientView($organizationId: ID) {
    clientView(organizationId: $organizationId) {
      ${CLIENT_VIEW_FIELDS}
    }
  }
`;

export const UPDATE_CLIENT_AI_CONFIG_MUTATION = `
  mutation UpdateClientAiConfig($input: AgentAiConfigInput!) {
    updateClientAiConfig(input: $input) {
      aiConfig {
        ${AGENT_AI_CONFIG_FIELDS}
      }
      userErrors {
        message
      }
    }
  }
`;

export const UPDATE_ADMIN_AI_CONFIG_MUTATION = `
  mutation UpdateAdminAiConfig($input: AgentAiConfigInput!) {
    updateAdminAiConfig(input: $input) {
      aiConfig {
        ${AGENT_AI_CONFIG_FIELDS}
      }
      userErrors {
        message
      }
    }
  }
`;

export const UPDATE_CLIENT_VIEW_MUTATION = `
  mutation UpdateClientView($organizationId: ID, $input: ClientViewInput!) {
    updateClientView(organizationId: $organizationId, input: $input) {
      view {
        ${CLIENT_VIEW_FIELDS}
      }
      userErrors {
        message
      }
    }
  }
`;

/**
 * Removes a per-organization appearance override so the customer falls back to
 * the tenant-wide default. The payload carries the tenant default (or null when
 * none exists) so the caller can re-render in a single round-trip.
 *
 * NOTE: requires the backend `resetClientView(organizationId: ID!)` mutation
 * (the per-org counterpart to `updateClientView`).
 */
export const RESET_CLIENT_VIEW_MUTATION = `
  mutation ResetClientView($organizationId: ID!) {
    resetClientView(organizationId: $organizationId) {
      view {
        ${CLIENT_VIEW_FIELDS}
      }
      userErrors {
        message
      }
    }
  }
`;
