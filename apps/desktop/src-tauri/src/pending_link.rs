//! Links that open the app: any address on our scheme that is not the sign-in's return or a
//! notification's click (`openframe-console://ai/playbook?name=…`, `openframe-console://download?id=…`).
//!
//! The shell never reads what a link asks for. It keeps the latest address as it came and brings the
//! window up; the page decides whether to believe it, with the same rules the website uses
//! (`app-links` in the design system). So a link's new use needs no new shell.
//!
//! The address stays here until the page says it handled it: the link may have started the app, or
//! come before anyone signed in, and a page that reloads on the way must still find it. An event
//! tells a page that is already open; it carries nothing.

#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri::{AppHandle, Emitter, Manager};
use tauri::{State, WebviewWindow};

use std::sync::Mutex;

use crate::notifications::lock;

/// The latest link, until the page has handled it.
#[derive(Default)]
pub(crate) struct PendingLink(Mutex<Option<String>>);

impl PendingLink {
    #[cfg(any(target_os = "macos", target_os = "windows", test))]
    fn hold(&self, link: String) {
        *lock(&self.0) = Some(link);
    }

    fn latest(&self) -> Option<String> {
        lock(&self.0).clone()
    }

    /// Forgets `link` alone: one that arrived while the page was busy with it stays.
    fn forget(&self, link: &str) {
        let mut held = lock(&self.0);
        if held.as_deref() == Some(link) {
            *held = None;
        }
    }
}

/// Consumed by the frontend's native-shell.ts; a rename silently stops the page from taking a link
/// that arrives while it runs.
#[cfg(any(target_os = "macos", target_os = "windows"))]
const RECEIVED_EVENT: &str = "app-link:received";

/// The hosts on our scheme with a reader of their own.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const OTHER_HOSTS: [&str; 2] = [crate::AUTH_CALLBACK_HOST, "notify"];

/// Longer than any link we write. A website can launch one, so it is not kept at any length.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const MAX_LINK_BYTES: usize = 8 * 1024;

/// Whether an address the OS delivered is one of these links. A host is compared
/// case-insensitively: `Url::parse` keeps a non-special scheme's host verbatim.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn is_app_link(url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url) else {
        return false;
    };
    let host = parsed.host_str().unwrap_or_default();
    parsed.scheme() == crate::URI_SCHEME
        && !OTHER_HOSTS
            .iter()
            .any(|other| other.eq_ignore_ascii_case(host))
}

/// Take in an address the OS delivered. Returns `true` when it was one of these links, kept or not:
/// either way the person asked for the app, and the caller brings its window up.
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) fn handle_url(app: &AppHandle, url: &str) -> bool {
    if !is_app_link(url) {
        return false;
    }
    if url.len() > MAX_LINK_BYTES {
        log::info!("[app-link] too long, ignored");
        return true;
    }
    log::info!("[app-link] received");
    app.state::<PendingLink>().hold(url.to_string());
    let _ = app.emit_to(crate::MAIN_LABEL, RECEIVED_EVENT, ());
    true
}

/// The link waiting for the page. Child windows run the same page: only the main one, the window a
/// link raises, is told.
#[tauri::command]
pub(crate) fn pending_app_link(
    window: WebviewWindow,
    state: State<'_, PendingLink>,
) -> Option<String> {
    if window.label() != crate::MAIN_LABEL {
        return None;
    }
    state.latest()
}

/// The page handled `link`.
#[tauri::command]
pub(crate) fn clear_pending_app_link(
    window: WebviewWindow,
    state: State<'_, PendingLink>,
    link: String,
) {
    if window.label() == crate::MAIN_LABEL {
        state.forget(&link);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn any_other_address_on_the_scheme_is_a_link() {
        for url in [
            "openframe-console://ai/playbook?name=%2Fdisk-cleanup",
            "openframe-console://AI/playbook",
            "openframe-console://download?id=0f8fad5b-d9cb-469f-a165-70867728950e",
            "openframe-console://download",
            "openframe-console://something/new?later=1",
        ] {
            assert!(is_app_link(url), "{url}");
        }
    }

    // A sign-in's ticket must never be kept for the page as a link.
    #[test]
    fn the_sign_in_and_notifications_keep_their_own_readers() {
        for url in [
            "openframe-console://auth?devTicket=abc",
            "openframe-console://AUTH?devTicket=abc",
            "openframe-console://notify?payload=x",
            "openframe://ai/playbook?name=%2Fa",
            "https://hub.openframe.ai/open/ai/playbook?name=%2Fa",
            "--headless",
        ] {
            assert!(!is_app_link(url), "{url}");
        }
    }

    #[test]
    fn a_link_stays_until_the_page_handled_that_one() {
        let pending = PendingLink::default();
        assert_eq!(pending.latest(), None);
        pending.hold("first".into());
        assert_eq!(pending.latest().as_deref(), Some("first"));
        assert_eq!(pending.latest().as_deref(), Some("first"));
        pending.hold("second".into());
        pending.forget("first");
        assert_eq!(pending.latest().as_deref(), Some("second"));
        pending.forget("second");
        assert_eq!(pending.latest(), None);
    }
}
