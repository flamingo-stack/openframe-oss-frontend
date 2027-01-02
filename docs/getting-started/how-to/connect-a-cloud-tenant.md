# How to Connect a Cloud Tenant

This tutorial walks an MSP operator through connecting a customer's Microsoft 365 or Google Workspace directory to OpenFrame as a new cloud tenant, from starting the request to confirming admin consent has been granted.

## Prerequisites

- You can sign in to OpenFrame and reach the **Cloud Tenant Management** section (the navigation item is labeled **Integrations**). If you cannot see it, the feature may not be enabled for your tenant — check with your administrator.
- You have permission to manage cloud tenants. The **Connect Tenant** button and the **Save Integration** action are both disabled, with an explanation on hover, if your account lacks the required permission.
- You know the customer the tenant belongs to: OpenFrame attributes every connected tenant to one or more customers already set up in OpenFrame's **Customers** section.
- You know the customer's domain (for example, `customer.example`) and which provider the customer uses: **Microsoft 365** or **Google Workspace**.
- You (or the person who will grant consent) know who the customer's directory administrator is:
  - Microsoft 365 requires a **Global Administrator** at the customer.
  - Google Workspace requires a **Super Admin** at the customer.
- You understand that the tenant itself is never typed in manually beyond the domain — OpenFrame discovers the rest through the provider's consent flow.

## Steps

1. Open **Cloud Tenant Management** (**Integrations**) from the OpenFrame navigation.
2. Click **Connect Tenant**. If the button is greyed out, hover over it to see which permission is missing before continuing.
3. On the **Connect a tenant** screen, select the provider: **Microsoft 365** or **Google Workspace**.
4. Enter the customer's domain in the domain field.
5. Assign the tenant to a customer: use the customer picker to select an existing OpenFrame customer (or select multiple customers if this directory will be shared, when that option is offered).
6. Click **Save Integration** to create the connection record and move to the consent step.
7. On the **Grant admin consent** card, read the instruction shown for the selected provider (the card tells you who must act — the customer's Global Administrator for Microsoft 365, or Super Admin for Google Workspace).
8. Click the copy icon next to the consent link field to copy the link, or click the external-link icon to open it directly.
9. Send the copied link to the customer's administrator, or open it yourself if you are acting in that role, and have the administrator complete the provider's consent screens.
10. Return to the **Grant admin consent** card and click **Check Connection** to verify the grant.
11. If the check reports a problem, use **Edit Domain** (available before consent is granted) to correct the domain, then generate and send a new consent link, or click **Check Connection** again once the administrator has finished.

## Expected Result

- After clicking **Check Connection**, a status tag appears next to the button:
  - **Connected and readable**, shown with a success tag and check icon, means the directory can now be read and the tenant is fully connected.
  - Any other result shows the access-state tag together with an explanatory line beneath the card describing what is required next (for example, that the customer's administrator still needs to open the consent link, or that a revoked grant needs a new link).
- While the probe is running, a typing-indicator style animation appears beside the **Check Connection** button; the button and other controls stay visible but are temporarily inert.
- Once connected, the tenant appears in the Cloud Tenant Management list with its access state and the customer (or customers) it is attributed to.

## Troubleshooting

- **"No consent link is available yet."** — shown in the link field when no link has been minted yet for this step; this resolves once the page finishes creating the connection, or you can generate a new one via the **Edit Domain** path.
- **"No consent link is outstanding — use Reconnect to issue a new one."** — shown on the tenant's details page when a prior consent was consumed or revoked; use the **Reconnect** action on that tenant to mint a fresh link rather than expecting the original one to still work.
- **"Connection check failed"** toast, with a description explaining the access state — appears when **Check Connection** returns a state that is not readable and not still pending. Read the description under the status card for the specific next action (for example, asking the administrator to open the consent link again, or generating a new link if the grant was revoked).
- **Partial access warning** — if the administrator approved some permission screens but not others, or left a consent screen unfinished, the card shows a warning listing the declined or unfinished permissions and recommends using **Reconnect** so the administrator can approve every screen.
- **Could not create a consent link** — if minting a new consent link fails, OpenFrame shows this message as a toast; try again in a moment.
- If an error mentions a Microsoft error code in the form `AADSTS#####`, that is a Microsoft sign-in or consent failure reported by Microsoft's own identity service; the material available here does not document a local lookup for these codes beyond what the consent-issue detail on the tenant shows.
- The material does not show how to resolve a rejected administrator role (for example, an administrator who is not a Global Administrator or Super Admin) beyond having the customer's correct administrator complete the consent link instead.

For background on how tenants, customers, and attribution fit into the wider application, see [Introduction](../introduction.md) and [First Steps](../first-steps.md). For adding the customer a tenant is attributed to, see [How to Add a New Customer](./add-a-new-customer.md).
