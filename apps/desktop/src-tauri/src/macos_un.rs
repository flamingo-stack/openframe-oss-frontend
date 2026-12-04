// `UNUserNotificationCenter` backend for bundled (production) macOS builds.
//
// Chosen over the deprecated `NSUserNotificationCenter` path (notify-rust)
// because UN delivers `didReceiveNotificationResponse` for every click — live
// banner, Notification Center hours later, or a click that launches the app
// cold — while the legacy path only reported clicks on a live banner.
//
// The click payload rides in the notification's `userInfo` (as the ready-made
// `notification:click` JSON), so it survives process restarts and no
// in-process id→target registry is needed.
//
// Notifications that carry an actionable context get buttons that complete the
// work without opening a window: Approve/Reject on an AI tool-approval request,
// inline Reply on a Mingo message. What this file owns of that is the macOS
// half — categories, the delegate, and decoding a response; the decision itself
// and its session gate live in `notification_actions`, shared with Windows.
//
// UN APIs abort in processes without a bundle identifier, so `init` refuses to
// activate for dev builds (`tauri dev` runs a bare binary) — those have no OS
// notifications.

use std::sync::atomic::{AtomicBool, Ordering};

use openframe_common::notify::macos::{
    self, Action as UnAction, ActionStyle, Category, Notification, Presentation, Response,
    TextInput,
};
use openframe_common::notify::Error;
use tauri::AppHandle;

use crate::{
    notification_actions::{Action, ActionContext, ActionKind},
    notifications::deliver_click,
};

/// Renamed with the app, which is safe only because the bundle identifier was
/// renamed in the same change: notifications already in the Notification Center
/// belong to `com.openframe.desktop` and are another app's as far as the OS is
/// concerned, so there is nothing left whose category id these could fail to
/// match. Renaming these alone would strip the buttons off every delivered
/// notification.
const CATEGORY_DEFAULT: &str = "openframe-console-notification";
const CATEGORY_APPROVAL: &str = "openframe-console-approval";
const CATEGORY_MESSAGE: &str = "openframe-console-message";

const OPEN_ACTION_ID: &str = "open";
const APPROVE_ACTION_ID: &str = "approve";
const REJECT_ACTION_ID: &str = "reject";
const REPLY_ACTION_ID: &str = "reply";

const PAYLOAD_KEY: &str = "of-click-payload";
/// The user the notification was delivered to, stamped at fire time. An action
/// taken later is refused unless the session still belongs to them.
const USER_KEY: &str = "of-user-id";

static ACTIVE: AtomicBool = AtomicBool::new(false);

fn active() -> bool {
    ACTIVE.load(Ordering::Acquire)
}

/// Install the delegate and register the action categories. Called from
/// `notifications::init` during Tauri setup — early enough that a cold-start
/// click's response (delivered right after launch) finds the delegate.
///
/// Banner and List even while frontmost: a failed reply's banner keeps the typed
/// text in Notification Center. No sound, like the pre-UN path.
pub(crate) fn init(app: &AppHandle) {
    if tauri::is_dev() {
        return;
    }
    let router = app.clone();
    let installed = macos::install(
        &categories(),
        |_| Presentation::BannerAndList,
        move |response| {
            log::info!("[notifications] response (action={})", response.action());
            handle_response(&router, response);
        },
    );
    match installed {
        Ok(()) => {
            ACTIVE.store(true, Ordering::Release);
            log::info!("[notifications] UNUserNotificationCenter backend active");
        }
        Err(Error::AlreadyInstalled) => {}
        Err(err) => log::warn!("[notifications] OS notifications disabled: {err}"),
    }
}

/// Ask macOS for notification permission once. Denial is not an error —
/// notifications just won't display, which the user controls in System
/// Settings.
pub(crate) fn ensure_authorized() {
    if !active() {
        return;
    }
    static REQUESTED: AtomicBool = AtomicBool::new(false);
    if REQUESTED.swap(true, Ordering::AcqRel) {
        return;
    }
    let asked = macos::request_authorization(|answer| match answer {
        Ok(granted) => log::info!("[notifications] authorization granted: {granted}"),
        Err(err) => log::warn!("[notifications] authorization failed: {err}"),
    });
    if let Err(err) = asked {
        log::warn!("[notifications] authorization not asked: {err}");
    }
}

/// Post a notification. `user_id` is the user it is delivered to, stamped into
/// `userInfo` so a button pressed hours later can check it still matches the
/// signed-in session; a follow-up that reports an action's outcome carries none.
pub(crate) fn post(
    title: String,
    body: String,
    click: Option<serde_json::Value>,
    user_id: Option<String>,
    kind: ActionKind,
) {
    let category = category_for(kind);
    if !active() {
        log::debug!("[notifications] UN backend inactive (dev/unbundled build) — dropping");
        return;
    }
    // UNUserNotificationCenter is thread-safe; keep the ObjC work off the NATS
    // router task all the same.
    std::thread::spawn(move || {
        let payload = click.as_ref().map(|click| click.to_string());
        let user_info: Vec<(&str, &str)> = [
            (PAYLOAD_KEY, payload.as_deref()),
            (USER_KEY, user_id.as_deref()),
        ]
        .into_iter()
        .filter_map(|(key, value)| Some((key, value?)))
        .collect();
        let request_id = uuid::Uuid::new_v4().to_string();
        let notification = Notification {
            id: &request_id,
            title: &title,
            body: &body,
            category,
            thread: None,
            user_info: &user_info,
        };
        let fired = title.clone();
        let posted = macos::post(&notification, move |result| match result {
            Ok(()) => log::info!("[notifications] fired: {fired}"),
            Err(err) => log::warn!("[notifications] request rejected: {err}"),
        });
        if let Err(err) = posted {
            log::warn!("[notifications] not posted: {err}");
        }
    });
}

fn category_for(kind: ActionKind) -> &'static str {
    match kind {
        ActionKind::Approval => CATEGORY_APPROVAL,
        ActionKind::Message => CATEGORY_MESSAGE,
        ActionKind::Default => CATEGORY_DEFAULT,
    }
}

/// `setNotificationCategories` replaces the whole set, so all three are
/// registered in one call at init.
///
/// **How many buttons the user sees is macOS's call, not ours.** A banner folds
/// every action behind the "Options" chevron regardless of count — two actions
/// collapse just like three (verified on 15.x), and no `UNNotificationAction`
/// or category option overrides it. Only the Alerts notification style, which
/// the user chooses in System Settings, renders actions as buttons.
///
/// What the app does control is what is in that menu, so the approval category
/// carries the decision and nothing else: "Open" is left off there, since a
/// click on the notification body already activates the app. The other two
/// categories keep it — with nothing to decide, it is the only action they
/// offer.
fn categories() -> [Category<'static>; 3] {
    // Foreground: clicking "Open" activates the app (a body click does so
    // inherently). No CustomDismissAction on any category — it would make macOS
    // relaunch the app just to report a dismissal after the user quit it.
    const OPEN: UnAction = UnAction {
        id: OPEN_ACTION_ID,
        title: "Open",
        style: ActionStyle::Foreground,
        text_input: None,
    };
    // AuthenticationRequired is the device-lock gate only; the gate that
    // matters — that a signed-in session still owns this notification — is
    // enforced in `notification_actions::run_action`, because macOS has no
    // notion of our session.
    const APPROVE: UnAction = UnAction {
        id: APPROVE_ACTION_ID,
        title: "Approve",
        style: ActionStyle::AuthenticationRequired,
        text_input: None,
    };
    // Destructive (red) and one click: denying a tool execution is the fail-safe
    // direction, so it must not be harder than approving.
    const REJECT: UnAction = UnAction {
        id: REJECT_ACTION_ID,
        title: "Reject",
        style: ActionStyle::Destructive,
        text_input: None,
    };
    const REPLY: UnAction = UnAction {
        id: REPLY_ACTION_ID,
        title: "Reply",
        style: ActionStyle::Background,
        text_input: Some(TextInput {
            button: "Send",
            placeholder: "Reply to Mingo",
        }),
    };
    [
        Category {
            id: CATEGORY_DEFAULT,
            actions: &[OPEN],
        },
        Category {
            id: CATEGORY_APPROVAL,
            actions: &[APPROVE, REJECT],
        },
        Category {
            id: CATEGORY_MESSAGE,
            actions: &[REPLY, OPEN],
        },
    ]
}

// ---------------------------------------------------------------------------
// Response routing
// ---------------------------------------------------------------------------

/// Everything a background action needs, lifted out of the ObjC response before
/// the async work starts — none of it can cross a thread boundary otherwise.
/// The category identifier is deliberately not read back: the button set a
/// re-post needs is derived from the payload, which is where the category came
/// from at fire time.
fn action_context(response: &Response) -> ActionContext {
    let notification = response.notification();
    ActionContext {
        title: notification.title(),
        payload: notification
            .user_info(PAYLOAD_KEY)
            .and_then(|json| serde_json::from_str(&json).ok()),
        user_id: notification.user_info(USER_KEY),
    }
}

/// A body click, a button or an inline reply; no category reports dismissals.
fn handle_response(app: &AppHandle, response: &Response) {
    let context = action_context(response);
    let action = match response.action().as_str() {
        APPROVE_ACTION_ID => Action::Approve,
        REJECT_ACTION_ID => Action::Reject,
        REPLY_ACTION_ID => {
            // A reply must arrive as the text-input subclass; anything else is
            // macOS behaving unexpectedly, and silently dropping the user's
            // words — the field is already cleared — would leave no trace.
            let Some(text) = response.text() else {
                log::warn!("[notifications] reply response carried no text input — dropping");
                return;
            };
            let text = text.trim().to_string();
            if text.is_empty() {
                // Nothing was typed — not a failure worth a banner.
                return;
            }
            Action::Reply(text)
        }
        // The notification body, "Open", and anything unrecognized (a category
        // from an older build): raise the window, today's behaviour.
        _ => {
            deliver_click(app, context.payload);
            return;
        }
    };

    crate::notification_actions::spawn(app, context, action);
}
