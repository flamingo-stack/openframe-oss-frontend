# How to Add and Manage a Customer

Add a new customer (organization) to OpenFrame, or update, archive, and restore an existing one — a task for an administrator or technician who manages the customer directory.

## Prerequisites

- You can sign in to the OpenFrame web console and reach the **Customers** area of the application.
- You know the customer's basic details before you start: company name, website, and at least one contact (name, title, email, phone).
- If you plan to archive a customer, confirm first whether it still has active devices — the console will tell you if archiving is blocked.
- If your tenant has AI Assistant, AI Guardrails, or Device Guardrails features enabled, decide in advance whether the customer should use your tenant's default configuration or a customer-specific override. These extra tabs appear only when your tenant has them enabled, so you may not see them.

## Steps

1. Open **Customers** and confirm you are on the **Active Customers** tab (the other tab is **Archived Customers**).
2. Select **Add Customer** (or the equivalent new-customer action) to open the new customer form.
3. Enter the **Customer Name**.
4. Fill in the **Website**, **Physical Address**, and **Mailing Address** fields; check **Same as physical address** if the mailing address matches.
5. Under **Contact Information**, fill in **Contact Name**, **Title**, **Email**, and **Phone** for the first contact — this becomes the contact shown in customer lists — then select **Add Contact** for any additional contacts, or the trash/remove action to drop a row you don't need.
6. Add any **Notes** relevant to the customer.
7. If your tenant shows the **Customer AI Configuration**, **Customer AI Guardrails**, or **Customer Device Guardrails** sections, either leave **Use the default AI-Assistant configuration** / **Use the default device guardrails** checked to inherit your tenant's settings, or uncheck it and fill in the customer-specific **Assistant Name**, **Accent Color**, **Assistant Avatar**, AI provider/model, answer style, quick actions, guardrail template, or remote-access permission mode.
8. Select **Save Customer** to submit the form.
9. To edit an existing customer later, open it from the directory and select **Edit Customer**, make your changes on the same form, then select **Save Customer** again.
10. To add or replace a customer's logo on an existing customer, use the logo/image uploader on the edit form; to remove it, use the remove action on the uploaded image.
11. To archive a customer, open it and select **Archive Customer**. If the customer still has active devices, the console shows an **Archive Unavailable** message instead of the confirmation and will not let you proceed until those devices are deleted or archived.
12. To restore an archived customer, switch to the **Archived Customers** tab, open the customer, and select **Restore Customer**.

## Expected Result

- After **Save Customer** succeeds while creating a new customer, you see a success notification and are returned to the customer list.
- After **Save Customer** succeeds while editing an existing customer, you see a success notification and are returned to the customer's details page.
- The new or updated customer appears in the **Active Customers** list, searchable by name or contact email, showing its device count, user count, and last activity.
- After confirming **Archive Customer**, you see a notification that the customer was archived, and it moves from **Active Customers** to **Archived Customers**.
- After confirming **Restore Customer**, you see a notification that the customer was restored, and it moves back to **Active Customers**.
- If you saved AI configuration or guardrail changes and only one of those secondary settings failed to save, you see a warning that the customer itself was saved but that particular configuration was not updated — the customer record is not lost in this case.

## Troubleshooting

- **"Archive Unavailable" / "This customer still has active devices. To archive it, you'll need to delete or archive all devices first."** — Go to the customer's **Devices** tab, delete or archive its devices, then retry **Archive Customer**.
- **A destructive save-failed notification after selecting "Save Customer"** — The customer record was not created or updated. Check the required fields (name is required) and retry.
- **A warning that the customer was saved but a particular configuration (AI configuration, AI guardrails, or device guardrails) was not updated** — The customer record itself is fine; reopen **Edit Customer**, go to the affected section, and save again.
- **"Couldn't load the customer AI configuration. The service may be temporarily unavailable."** or similar load-error messages on a guardrails or configuration section — Use the **Retry** action shown with the message; if it persists, the backing service may be temporarily unavailable.
- **A logo upload or removal fails on an existing customer** — You'll see a destructive notification for the image operation specifically; the rest of the customer form is unaffected and does not need to be re-saved.
- **No customers found after searching or filtering** — The console distinguishes this from an empty directory: "No customers found. Try adjusting your search or filters." means your search or date filter matched nothing; clear or adjust it to see results again.

This document does not cover the customer's **Devices**, **Tickets**, **Logs**, **Worktime**, **Users**, **Groups**, or **Assigned Articles** tabs in detail — those are separate workflows within the customer's workspace. Related material on device actions is available under [Run a Script on a Device](./run-a-script-on-a-device.md), [Start a Remote Desktop or Remote Shell Session on a Device](./start-a-remote-desktop-or-remote-shell-session-on-a-device.md), and [Review and Manage Device Logs](./review-and-manage-device-logs.md).
