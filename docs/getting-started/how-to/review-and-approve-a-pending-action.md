# How to Review and Approve a Pending Action

This task walks a technician or administrator through reviewing a pending action Mingo (or a technician) has prepared, and deciding to approve or reject it, on the **Needs approval** page of OpenFrame. Anyone with access to the OpenFrame web app who needs to let an automated or technician-prepared action run on a device should follow these steps.

## Prerequisites

- You can sign in to the OpenFrame web application and reach the app shell (the pages under the signed-in area of the product).
- You have a pending approval waiting for you — an action Mingo prepared in a chat, or a ticket handed to a technician that needs a decision. If nothing is pending, the **Needs approval** page will show an empty state instead of a list (see Expected Result below).
- Your account has permission to see the **Needs approval** page and its approval requests. If you cannot reach the page, check with whoever manages your OpenFrame account access.
- You know, in general terms, what the action is supposed to do (which device, which script, or which ticket it relates to), since the review step asks you to look at that before deciding.

## Steps

1. Open the **Needs approval** page in OpenFrame. This page lists everything currently waiting on a decision, split into two groups: **Approval requests** (actions Mingo raised in a chat) and **Tickets waiting for a technician** (tickets marked Tech Required that are waiting on one).
2. Scroll the list if there are more items than fit on screen — more requests load automatically as you reach the bottom of the list.
3. Find the request you want to review in either the **Approval requests** section or the **Tickets waiting for a technician** section. Each entry is shown as a tile with a title describing the request.
4. If the title links to a chat or a ticket, click the title to open that chat or ticket and read the full context before deciding — this opens the related Mingo conversation or the ticket's own page.
5. For an administrator tile, expand the tile to see the command or tool call summary, its arguments, and any policy-review details or escalation notice attached to the request, before deciding. (A client-facing tile intentionally shows only a plain-language description and does not expose the underlying command, script, or arguments.)
6. Decide on the request:
   - Click **Approve** to let the action run once.
   - If the tile offers more than one approval option (for example **Approve for this chat** or **Always approve**), open that option from the approval control's dropdown instead of the plain **Approve** button to grant a standing approval instead of a one-time one.
   - Click **Reject** to refuse the action.
7. If the tile asks you to type a confirmation name before you can approve (shown for actions the request marks as needing extra confirmation), type the exact name into the confirmation field first — the **Approve** control stays disabled until the typed name matches.
8. Wait for the tile to show the request is being processed before taking any further action on it — do not click **Approve** or **Reject** again while the decision is being submitted.
9. If the tile is tied to an unread notification (it shows a "mark complete" control), click it once you are done with the request, to clear it from your notifications.

## Expected Result

- Once you approve a request, its tile updates to show an **Approved** status (optionally naming who approved it, and whether it was approved just for this chat, or always).
- Once you reject a request, its tile updates to show a **Rejected** status.
- While your decision is being sent, the tile shows an **Approving** state and its controls become inactive so you cannot submit a second decision for the same request.
- A resolved request may still show a status line such as **Canceled**, **Failed**, or **Outcome unknown** if the action could not complete after being approved — this reflects what happened when the action actually ran, not your decision itself.
- After you decide (or after a card is otherwise resolved), it is removed from the **Needs approval** list the next time the page's counts refresh.
- When there is nothing left to review, the **Needs approval** page shows the empty state: the message **Nothing needs approval**, with the explanation that items will appear here when Mingo prepares an action on a device, in a chat, or in a ticket.
- Each section heading on the page (**Approval requests** and **Tickets waiting for a technician**) shows a count next to it reflecting how many requests of that kind are still waiting.

## Troubleshooting

- **The page shows an error instead of a list, with a retry option:** the material shows the **Needs approval** page can fail to load its requests and displays a retry control in that case; use it to reload the list.
- **Approve or Reject stays disabled:** this happens when a required confirmation name has not been typed exactly as required, or when an editor input the request needs has not been filled in yet — check the tile for a confirmation field or an input control before deciding.
- **Clicking Approve or Reject appears to do nothing:** if the tile is already in an **Approving** (processing) state, or is waiting on a previous answer to be confirmed by the server, its controls are intentionally inert until that settles — wait for the status to update rather than clicking again.
- **A request you expect to see is missing from the list:** the material does not describe a way to search for a specific historical request beyond what loads on the **Needs approval** page's two sections and its automatic paging, so check that you have scrolled to load further pages before assuming the request is gone.

