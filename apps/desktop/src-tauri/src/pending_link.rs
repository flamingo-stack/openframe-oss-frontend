//! What the app's own links have in common (`download_link`, `playbook_link`): a URL on our
//! scheme with a host of its own, and one value it brings.
//!
//! The shell holds the latest value until the page takes it: the link may have started the app,
//! or come before anyone signed in. An event tells a page that is already open; it carries
//! nothing, and the page takes the value through the link's own command either way.

use std::sync::Mutex;

#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri::{AppHandle, Emitter};

use crate::notifications::lock;

/// The latest value a link brought, until the page takes it.
#[derive(Default)]
pub(crate) struct PendingValue(Mutex<Option<String>>);

impl PendingValue {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    pub(crate) fn hold(&self, value: String) {
        *lock(&self.0) = Some(value);
    }

    pub(crate) fn take(&self) -> Option<String> {
        lock(&self.0).take()
    }
}

/// One kind of link.
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) struct Link {
    /// Marks a URL on [`crate::URI_SCHEME`] as this link.
    pub(crate) host: &'static str,
    /// Its name in the log.
    pub(crate) name: &'static str,
    /// Consumed by the frontend's native-shell.ts; a rename silently stops the page from taking
    /// a value that arrives while it runs.
    pub(crate) event: &'static str,
    /// The value a URL of this link carries; `None` when it is not usable.
    pub(crate) value_of: fn(&url::Url) -> Option<String>,
}

/// Whether a URL is on our scheme with this host (compared case-insensitively: `Url::parse` keeps
/// a non-special scheme's host verbatim).
#[cfg(any(target_os = "macos", target_os = "windows", test))]
pub(crate) fn is_link_to(url: &url::Url, host: &str) -> bool {
    url.scheme() == crate::URI_SCHEME
        && url
            .host_str()
            .is_some_and(|actual| actual.eq_ignore_ascii_case(host))
}

/// Take in a URL the OS delivered on our scheme. Returns `true` when it was this link, its value
/// usable or not: either way the person asked for the app, and the caller brings its window up.
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) fn receive(app: &AppHandle, url: &str, link: &Link, hold: impl FnOnce(String)) -> bool {
    let Ok(parsed) = url::Url::parse(url) else {
        return false;
    };
    if !is_link_to(&parsed, link.host) {
        return false;
    }
    match (link.value_of)(&parsed) {
        Some(value) => {
            log::info!("[{}] received", link.name);
            hold(value);
            let _ = app.emit_to(crate::MAIN_LABEL, link.event, ());
        }
        None => log::info!("[{}] nothing usable in it, ignored", link.name),
    }
    true
}
