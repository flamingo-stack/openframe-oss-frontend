/**
 * The ai-agent's `branding` on `/chat/graphql` (raw POST: that schema is not in `schema.graphql`, see
 * docs/agents/data-fetching.md).
 */

const BRANDING_FIELDS = `
  id
  productName
  appIcon { imageUrl hash }
  trayIconWindows { imageUrl hash }
  menuBarIconMacos { imageUrl hash }
  revision
`;

export const GET_BRANDING_QUERY = `
  query Branding {
    branding {
      ${BRANDING_FIELDS}
    }
  }
`;

export const UPDATE_BRANDING_MUTATION = `
  mutation UpdateBranding($input: BrandingInput!) {
    updateBranding(input: $input) {
      branding {
        ${BRANDING_FIELDS}
      }
      userErrors {
        message
      }
    }
  }
`;
