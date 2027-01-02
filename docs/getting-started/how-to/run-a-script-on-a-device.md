# How to Run a Script on a Device

This task lets a technician dispatch a saved script to a single managed device from that device's details page, then confirm it was sent and check the result in the device logs.

## Prerequisites

- You are signed in to OpenFrame and can open the **Devices** list.
- The device you want to target is already enrolled and visible in **Devices**, and its status shows it is online (a script can only be dispatched to a reachable device).
- A script you want to run already exists and is in an **ACTIVE** state — the script picker in this flow only lists active scripts.
- Your account's permissions allow device actions on this device; if the **Run Script** action is blocked, ask an administrator to confirm your role includes it.
- If you only want to confirm the feature is available to you at all, note that the OpenFrame web app gates this and other script scheduling behavior behind a feature flag that your environment's administrator controls; if the action appears disabled, the reason may be environmental rather than a mistake on your part.

## Steps

1. Go to the **Devices** section and open the device you want to run a script on, landing on its device details page.
2. Open the device's actions menu (the dropdown of device actions shown on the details page) and choose **Run Script**.
3. In the **Select Script** screen, use the search field and the tag filter to narrow the list of active scripts, then scroll the list if needed — it loads more scripts automatically as you scroll near the bottom.
4. Click the script you want to run from the list to select it; the view advances to the **Run Script** screen.
5. Review the script summary shown at the top (its name, description, supported operating systems, and author).
6. In the **Timeout** field, confirm or change the number of seconds the script is allowed to run before OpenFrame stops waiting for it (the field is pre-filled from the script's saved default).
7. Check or uncheck **Run as User** to control whether the script runs with standard user privileges instead of administrator privileges (pre-filled from the script's saved default).
8. Review or edit the **Script Arguments** list (key and value pairs); add more rows with the add-argument control if the script needs additional arguments, leaving a row blank if you do not need it.
9. Review or edit the **Environment Vars** list the same way, using the add-variable or add-secret controls if the script needs more environment variables.
10. Click **Run Script** to dispatch it to the device, or click **Back** first if you need to return to the script list and pick a different script.
11. On the confirmation screen, click **Device Logs** to go straight to the device's logs and check the run, or click **Close** to dismiss the confirmation and return to the device details page.

## Expected Result

- After you click **Run Script**, the button shows **Running...** while the request is sent.
- Once it completes, a confirmation screen titled **Scripts Running** appears with the message: "You can check the results in the device logs section."
- Clicking **Device Logs** from that confirmation takes you to the device's Overview tab / logs area so you can see the script's execution entry.
- Clicking **Close** dismisses the confirmation without navigating away.

## Troubleshooting

- **"Script not found."** — shown on the Run Script screen if the selected script could not be loaded; go back to **Select Script** and choose it again.
- **"No scripts found"** — shown in the script picker list when your search text or tag filters match no active scripts; clear or adjust the search field and tag filter.
- **A "Run failed" notification with a description** — appears if dispatching the script to the device fails; the description names the underlying problem reported by the server. Try again, and if it repeats, check that the device is still online and that your account still has permission for this action.
- **A "Validation error" notification** — appears if the Timeout or another field fails validation (for example, a timeout outside the allowed 1 second to 24 hour range); fix the named field and click **Run Script** again.
- If the **Run Script** option does not appear in the device's actions menu at all, the material does not show a separate in-app setting to enable it from your account — check with your administrator, since this can depend on both your permissions and the environment's script-scheduling feature flag.
