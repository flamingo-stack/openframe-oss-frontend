# How to Add a New Customer

This task registers a new customer organization in OpenFrame, complete with its contact details and address information, and is carried out by a technician or admin with customer-management access.

## Prerequisites

- You are signed in to OpenFrame and can reach the **Customers** section of the app.
- Your account has permission to manage customers (an account without it cannot open the New Customer form or save it).
- You know the customer's name; website URL, notes, physical address, mailing address, and contact details are optional but recommended.
- If your OpenFrame deployment is SaaS-hosted, you may also want a logo image file ready to upload — the logo uploader only appears on SaaS tenants.

## Steps

1. Open the **Customers** page from the main navigation.
2. Click the **New Customer** button (or navigate to the "New Customer" screen) to open the customer form. The page title reads "New Customer".
3. Enter the **Customer Name** field — this is required to save the record.
4. Enter the **Website URL** field, formatted like `https://www.website.com`.
5. Enter any internal remarks in the **Notes** field.
6. Enter the **Physical Address** field, formatted like `123 Main St, City, State, ZIP`.
7. If the mailing address is the same as the physical address, check **Mailing Address Same as Physical** — this copies the physical address into the mailing address field automatically. Leave it unchecked to enter a different **Mailing Address**.
8. Add one or more contacts in the customer contacts section of the form (contact name, title, phone, and email).
9. On a SaaS-hosted deployment, use the **Customer Logo** uploader (click it or drag and drop an image) to attach a logo; this control is not shown on a self-hosted OSS tenant.
10. Review the form for the red inline error messages that appear under any field once you attempt to save — fix any that appear before continuing.
11. Click the **Save Customer** button. While the save is in progress, the button label changes to "Saving..." and is disabled.

## Expected Result

After a successful save, the new customer organization is created and you are returned to the customer's context (the **Back** action on this screen returns to the customer list, or to the customer's details screen when editing an existing one). The customer now appears among your organizations and can be selected from organization pickers such as the one on the Cloud Tenant Management "Connect Tenant" form.

If you are a limited user, the record of which customers you administer is refreshed automatically after creating an organization so the new customer becomes visible to you right away.

## Troubleshooting

- **Save Customer stays disabled or greyed out while a customer record is loading** — this happens only when editing an existing customer whose data has not finished loading yet; wait for the record to load before the fields and the Save button become active.
- **Inline red error text appears under a field (for example, under Customer Name) after clicking Save Customer** — the form failed validation; correct the highlighted field(s) and click **Save Customer** again. The page also scrolls to and reveals the first invalid field, switching to the **Details** tab automatically if another tab was active.
- **The customer record cannot be found when editing** — the screen shows a "not found" message with a link back to the customer list; the customer you tried to edit no longer exists or is not accessible to your account.
- **The Save request fails** — the material does not show a specific on-screen failure message for this case beyond the request being rejected; verify your customer-management permission and required fields, then retry.

The material does not describe how to delete, archive, or restore a customer, nor the exact wording of a network/server error banner on save failure; those are not covered here.
