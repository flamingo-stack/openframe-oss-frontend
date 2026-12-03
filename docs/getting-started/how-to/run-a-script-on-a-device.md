# How to Run a Script on a Device

Run a saved script against one managed device directly from the device's details page, so a technician can execute routine maintenance or diagnostic actions without opening a remote session.

## Prerequisites

Before you start, confirm the following:

- You are signed in to the OpenFrame web console and can open the **Devices** section.
- The device you want to run a script on is visible in the devices list and already enrolled (it appears as a managed device with its own details page).
- At least one script exists in the **Scripts** section with status **Active**. Only active scripts are offered in the script picker.
- You know, or can look up, any arguments or environment variables the script needs. These are optional — a script may run with no extra arguments or variables.
- The "Run Script on device" action is available in the device's actions menu. It is offered according to the device's platform and action availability rules, so the option will not appear for a device where running a script is not supported.

## Steps

1. Open the device's details page by selecting the device from the **Devices** list.
2. Open the device's actions menu (the menu offered on the device details page) and choose **Run Script on device**. This opens the "Select Script" modal.
3. In the **Select Script** step, use the search field to find a script by name, and optionally narrow the list further with the tag filter.
4. Select a script from the list to advance to the **Run Script** step.
5. Review the script summary shown at the top of the **Run Script** step (name, description, supported platforms).
6. Adjust the **Timeout** field if the default value (in seconds) does not fit the task. The value must be between 1 second and 86,400 seconds (24 hours).
7. Check or clear **Run as User** to control whether the script runs with user-level privileges instead of the script's default (administrator) privilege.
8. Add, edit, or remove rows under **Script Arguments** to pass arguments to the script. Leave a row's key empty if you do not need to override the script's saved default arguments.
9. Add, edit, or remove rows under **Environment Vars** to set environment variables for the run, using **Add Variable** for a plain value or **Add Secret** for a sensitive value.
10. Select **Run Script** to dispatch the script to the device. The button shows "Running..." while the request is in flight.
11. When the confirmation screen titled **Scripts Running** appears, select **Device Logs** to go to the device's logs, or select **Close** to dismiss the modal and stay on the device details page.

## Expected Result

After you select **Run Script**, the modal shows the **Scripts Running** confirmation with the message "You can check the results in the device logs section." Selecting **Device Logs** takes you to the device's logs (Overview tab) so you can confirm the script executed. Selecting **Close** returns you to the device details page without navigating away.

## Troubleshooting

- **"Script not found."** — Shown in the **Run Script** step if the selected script can no longer be loaded. Go back to the **Select Script** step and choose the script again.
- **"No scripts found"** — Shown in the **Select Script** step when your search text or tag filter does not match any active script. Clear or adjust the search field and the tag filter.
- **Validation error toast** — If a field such as **Timeout** is out of range, a toast titled "Validation error" appears with the specific message; correct the flagged field and select **Run Script** again.
- **"Run failed" toast** — If dispatching the script to the device fails, a toast titled "Run failed" appears with the server's error description. Confirm the device is still reachable and try again.
- **"Run Script on device" option missing from the actions menu** — The material shows this action is offered based on the device's platform and current action availability, so it will not appear for every device; the exact conditions are not documented here.
