export const GET_ORGANIZATIONS_MIN_QUERY = `#graphql
  query GetOrganizationsMin($search: String, $first: Int) {
    organizations(search: $search, first: $first) {
      edges {
        node {
          id
          organizationId
          name
          isDefault
          image {
            imageUrl
            hash
          }
        }
      }
    }
  }
`;

export const GET_ORGANIZATION_BY_ORGANIZATION_ID_QUERY = `#graphql
  query GetOrganizationByOrganizationId($organizationId: String!) {
    organizationByOrganizationId(organizationId: $organizationId) {
      id
      organizationId
      name
      category
      numberOfEmployees
      websiteUrl
      notes
      contactInformation {
        mailingAddressSameAsPhysical
        contacts {
          contactName
          title
          phone
          email
        }
        physicalAddress {
          street1
          street2
          city
          state
          postalCode
          country
        }
        mailingAddress {
          street1
          street2
          city
          state
          postalCode
          country
        }
      }
      image {
        imageUrl
        hash
      }
      monthlyRevenue
      contractStartDate
      contractEndDate
      isDefault
      createdAt
      updatedAt
      status
      statusChangedAt
    }
  }
`;

export const GET_ORGANIZATION_BY_ID_QUERY = `#graphql
  query GetOrganizationById($id: ID!) {
    organization(id: $id) {
      id
      organizationId
      name
      category
      numberOfEmployees
      websiteUrl
      notes
      contactInformation {
        mailingAddressSameAsPhysical
        contacts {
          contactName
          title
          phone
          email
        }
        physicalAddress {
          street1
          street2
          city
          state
          postalCode
          country
        }
        mailingAddress {
          street1
          street2
          city
          state
          postalCode
          country
        }
      }
      image {
        imageUrl
        hash
      }
      monthlyRevenue
      contractStartDate
      contractEndDate
      isDefault
      createdAt
      updatedAt
      status
      statusChangedAt
    }
  }
`;
