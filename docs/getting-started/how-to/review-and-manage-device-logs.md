# How to Review and Manage Device Logs

Technicians review a device's recent log activity, filter it by level or time range, and inspect individual log lines from the **Device Logs** tab on a device's details page.

## Prerequisites

- You can sign in to the OpenFrame web console and reach the **Devices** area.
- The device you want to review logs for is already enrolled and visible in the devices list (see `../add-and-manage-a-customer.md` if the device belongs to a customer you still need to set up).
- You have opened that device's details page, since **Device Logs** is one of its tabs alongside tabs such as **Overview**, **Hardware**, and **Software**.
- Your network connection to the console is stable; the log list auto-updates over a live connection, and a dropped connection changes what you see (see Troubleshooting).

## Steps

1. Open the device's details page and select the **Device Logs** tab.
2. Use the **Search for Log** box to filter lines by text; a message under the box explains if what you typed cannot be applied.
3. Toggle the **Auto-Update** checkbox to turn automatic refreshing of the log list on or off.
4. Click the severity chips (**DEBUG**, **INFO**, **WARN**, **ERROR**) to show only the levels you want; with none selected, every level is shown.
5. Open the time-range selector and choose a preset range, or choose the custom option and pick a start and end date from the date picker that appears beside it.
6. Click the refresh button (the circular arrow icon) to manually reload the log list at any time.
7. Scroll down through the list to load older log lines automatically as you reach the bottom; a day heading separates each calendar day's lines.
8. Click any log line to open the **Log Details** drawer for that entry.
9. In the **Log Details** drawer, review the log message, its status tag (showing the log level), its timestamp, and the **Received** field along with any **Agent Timestamp**, **Hostname**, and **Occurrences** fields shown for that line.
10. Click **Copy** in the drawer to copy the full log message to your clipboard; the button's icon and label change briefly to confirm the copy succeeded.
11. Close the drawer to return to the log list.
12. If no lines match your current range and filters, click **Reset filters** in the empty state to clear them and see the device's full recent log activity.

## Expected Result

- The **Device Logs** tab shows the device's log lines grouped under day headings, newest first, each line showing its time, severity tag, and message.
- A line that matches your search text, selected levels, and selected time range is the only kind shown; everything else is filtered out.
- With **Auto-Update** on, the top of the list refreshes automatically while you stay scrolled to the top.
- Clicking a line opens the **Log Details** drawer showing that line's full message, level, timestamp, and any additional fields (**Agent Timestamp**, **Hostname**, **Occurrences**) that apply to it.
- Clicking **Copy** in the drawer copies the log message text and the button shows a checkmark to confirm the copy.
- Reaching the bottom of the list with more history available loads an older page of lines automatically; once there is no more history, the list shows **No older logs in this range**.
- When no lines exist for the current range and filters, the list shows **No logs in this range** with a description of the range and filters applied, and a **Reset filters** button when filters are active.

## Troubleshooting

- **"Auto-update failed. Retrying in 30 seconds."** — appears above the log list when a background refresh attempt fails; the list keeps retrying on its own, so you can wait or click the manual refresh button.
- **"Couldn't load older logs."** — appears if loading an additional page of older log lines fails while scrolling; use the retry option shown with this message to try loading that page again.
- **No logs appear at all** — check whether filters (search text, selected levels, or a custom time range) are narrowing the results, and click **Reset filters** in the empty state to confirm whether the device has any log activity in a broader range.
- **Search text has no effect** — look for a message below the **Search for Log** box explaining why the typed text could not be applied as a filter.
- The material does not describe how to export, delete, or configure retention for device logs; those actions are not shown as part of this tab.
