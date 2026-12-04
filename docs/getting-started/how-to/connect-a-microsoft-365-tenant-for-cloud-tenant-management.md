# How to Connect a Microsoft 365 Tenant for Cloud Tenant Management

This guide shows an MSP administrator or technician how to connect a customer's Microsoft 365 directory to OpenFrame from the **Cloud Tenant Management** area, so the customer's directory users, groups, and licenses can be attributed to the right customer record.

## Prerequisites

Before you start, confirm:

- You are signed in to OpenFrame with a role that can open **Cloud Tenant Management** (the feature is gated behind a tenant-management flag; if the section does not appear in navigation, it is not enabled for your tenant yet).
- The customer you want to attribute this directory to already exists in **Customers** — the connect form lets you choose from existing customers or bind the whole tenant to one customer, so having the customer record ready avoids a mid-flow detour.
- You know the Microsoft 365 domain (for example `contoso.com`) that the customer's administrator manages in Microsoft Entra.
- Your customer's Microsoft 365 administrator is available to complete an admin-consent step. OpenFrame only prepares the consent link and reports the resulting access; approving it happens in Microsoft's own sign-in and consent flow, which is outside OpenFrame.

## Steps

1. Open **Cloud Tenant Management** from the application navigation to reach the tenant list.
2. Select **Add Tenant** (or the equivalent new-connection action on the tenant list) to start a new connection.
3. Choose **Microsoft 365** in the **Provider** selection field. Only providers enabled for your deployment are listed; Microsoft 365 and Google Workspace are the two currently supported.
4. Enter the customer's Microsoft 365 **Domain** (for example `contoso.com`) in the domain field.
5. Enter a **Name** for this connection so you can recognize it later on the tenant list.
6. Under **Attribution**, choose how this directory's users map to customers: select **One customer owns this directory** and pick the customer from the **Customer** field, or choose the rule-based mode and add attribution rules with the values you need.
7. Select **Generate Connection Link** to mint the Microsoft admin-consent link for this connection.
8. Select the copy icon next to the link field to copy the consent link, or select the open/external-link icon to open it directly (the open action replaces the current window instead of opening a new tab).
9. Send the copied link to the customer's Microsoft 365 administrator, or walk them through it if you opened it yourself, and have them approve the requested permissions in Microsoft's consent screen.
10. Select **Check Connection** to probe whether Microsoft 365 access has been granted.
11. Select **Save Integration** once the connection shows as granted, to finish creating the tenant record.

## Expected Result

- While **Check Connection** is running, a typing-style loading indicator appears next to the button.
- When access has been granted, a result tag appears next to **Check Connection** showing the connection as successful (with a check-circle icon), and the page's consent block shows the Microsoft 365 connection as readable.
- When access has not been granted or is not yet usable, a status line appears below the card explaining the current access state (for example, that the connection is read-only, unauthorized, or the consent has not completed).
- After **Save Integration**, the new tenant appears in the **Cloud Tenant Management** tenant list with its configured name, provider, and domain.

## Troubleshooting

- **"No consent link is available yet."** — This appears in the link field when no consent link has been minted yet. Select **Generate Connection Link** (on a new connection) or **Reconnect** (on an existing one) to produce one.
- **"No consent link is outstanding — use Reconnect to issue a new one."** — Shown on an existing tenant's details page when its link was already consumed or has expired. Use the tenant's **Reconnect** action to mint a new link.
- **"Could not create a consent link" / "Try again in a moment."** — The consent-link mutation failed. Wait a moment and select **Generate Connection Link** again.
- **"Connection check failed"** — Appears as a toast when **Check Connection** fails outright, or when the probe succeeds but reports the connection is not yet readable; the status line under the card explains why (for example, the admin has not completed consent, or access was revoked).
- **"Could not check the connection."** — The generic failure message shown when the check mutation itself errors rather than returning an access state; retry **Check Connection**.
- If **Microsoft 365** does not appear as a provider option, or the provider field shows a warning that no provider is available, the material shown here does not say how provider availability is configured for a deployment — check with whoever administers your OpenFrame deployment.
- If **Cloud Tenant Management** does not appear in navigation at all, the feature flag that gates it is not enabled for your tenant; the material does not show how to enable it yourself.
