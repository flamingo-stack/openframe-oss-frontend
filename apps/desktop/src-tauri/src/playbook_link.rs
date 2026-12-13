//! The "open a playbook" link: `openframe-console://ai/playbook?name=<command>`.
//!
//! `name` is a chat command as it is typed (`/disk-cleanup`, `/opensec sharepoint-toolshell`).
//! The page writes it in the message box of a new Mingo chat and sends nothing: any website can
//! launch a link, so the person always reads the command and sends it themselves. That is also
//! why only a command is taken (a slash, a name, one short line): a link can never put free text
//! in front of them.
//!
//! The shell holds the latest command until the page takes it, as `download_link` does with its
//! id: the link may have started the app, or come before anyone signed in. The page takes it once
//! Mingo can be written to, and on [`EVENT_RECEIVED`] for a link that arrives while it runs. The
//! event carries nothing.

use std::sync::Mutex;

#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri::{AppHandle, Emitter, Manager};
use tauri::{State, WebviewWindow};

use crate::notifications::lock;

/// Host and path that mark a URL on [`crate::URI_SCHEME`] as a playbook link.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const HOST: &str = "ai";
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const PLAYBOOK_PATH: &str = "/playbook";

/// A command's name and the record after it fit well within this.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const MAX_COMMAND_CHARS: usize = 200;

/// Consumed by `onDesktopPlaybookLink` in the frontend's native-shell.ts; a rename
/// here silently stops the page from taking commands that arrive while it runs.
#[cfg(any(target_os = "macos", target_os = "windows"))]
const EVENT_RECEIVED: &str = "playbook-link:received";

/// The latest command, until the page takes it.
#[derive(Default)]
pub(crate) struct PlaybookLinkState {
    pending: Mutex<Option<String>>,
}

/// Whether a URL is a playbook link: our scheme and the `ai` host (compared
/// case-insensitively, as the other hosts are).
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn is_playbook_link(url: &url::Url) -> bool {
    url.scheme() == crate::URI_SCHEME
        && url
            .host_str()
            .is_some_and(|host| host.eq_ignore_ascii_case(HOST))
}

/// The command a playbook link carries; `None` when it is not one line that starts with a
/// command's name.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn command_of(url: &url::Url) -> Option<String> {
    if url.path().trim_end_matches('/') != PLAYBOOK_PATH {
        return None;
    }
    let (_, name) = url.query_pairs().find(|(key, _)| key == "name")?;
    let command = name.trim();
    let word = command.strip_prefix('/')?.split(' ').next()?;
    let names_a_command = word.starts_with(|c: char| c.is_ascii_lowercase())
        && word
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    let fits = command.chars().count() <= MAX_COMMAND_CHARS && !command.contains(char::is_control);
    (names_a_command && fits).then(|| command.to_string())
}

/// Take in a URL the OS delivered on our scheme. Returns `true` when it was a playbook link, usable
/// command or not: either way the person asked for the app, and the caller brings its window up.
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) fn handle_url(app: &AppHandle, url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url) else {
        return false;
    };
    if !is_playbook_link(&parsed) {
        return false;
    }
    match command_of(&parsed) {
        Some(command) => {
            log::info!("[playbook-link] command received");
            *lock(&app.state::<PlaybookLinkState>().pending) = Some(command);
            let _ = app.emit_to(crate::MAIN_LABEL, EVENT_RECEIVED, ());
        }
        None => log::info!("[playbook-link] link without a usable command, ignored"),
    }
    true
}

/// The command a playbook link brought, once. Child windows run the same page: only the main one,
/// the window the link raises, may take it.
#[tauri::command]
pub(crate) fn take_pending_playbook_command(
    window: WebviewWindow,
    state: State<'_, PlaybookLinkState>,
) -> Option<String> {
    if window.label() != crate::MAIN_LABEL {
        return None;
    }
    lock(&state.pending).take()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(url: &str) -> url::Url {
        url::Url::parse(url).unwrap()
    }

    #[test]
    fn a_playbook_link_carries_its_command() {
        for (url, command) in [
            (
                "openframe-console://ai/playbook?name=%2Fdisk-cleanup",
                "/disk-cleanup",
            ),
            (
                "openframe-console://ai/playbook?name=%2Fopensec%20a-b&source=opensec",
                "/opensec a-b",
            ),
            (
                "openframe-console://AI/playbook/?name=%2Fopensec+a-b",
                "/opensec a-b",
            ),
        ] {
            let url = parse(url);
            assert!(is_playbook_link(&url), "{url}");
            assert_eq!(command_of(&url).as_deref(), Some(command), "{url}");
        }
    }

    // A website writes these links, so free text never reaches the message box.
    #[test]
    fn anything_but_one_command_is_ignored() {
        let long = format!("openframe-console://ai/playbook?name=%2Fa%20{}", "b".repeat(300));
        for url in [
            "openframe-console://ai",
            "openframe-console://ai/playbook",
            "openframe-console://ai/playbook?name=",
            "openframe-console://ai/playbook?name=delete%20every%20device",
            "openframe-console://ai/playbook?name=%2F",
            "openframe-console://ai/playbook?name=%2F%20delete%20every%20device",
            "openframe-console://ai/playbook?name=%2Fa%0Adelete%20every%20device",
            "openframe-console://ai/chat?name=%2Fdisk-cleanup",
            &long,
        ] {
            let url = parse(url);
            assert!(is_playbook_link(&url), "{url}");
            assert_eq!(command_of(&url), None, "{url}");
        }
    }

    #[test]
    fn other_urls_are_not_playbook_links() {
        for url in [
            "openframe-console://auth?name=%2Fa",
            "openframe-console://download?id=x",
            "openframe://ai/playbook?name=%2Fa",
            "https://ai/playbook?name=%2Fa",
        ] {
            assert!(!is_playbook_link(&parse(url)), "{url}");
        }
    }
}
