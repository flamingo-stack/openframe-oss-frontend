//! The "open a playbook" link: `openframe-console://ai/playbook?name=<command>`.
//!
//! `name` is a chat command as it is typed (`/disk-cleanup`, `/opensec sharepoint-toolshell`).
//! The page writes it in the message box of a new Mingo chat and sends nothing: any website can
//! launch a link, so the person always reads the command and sends it themselves. That is also
//! why only a command is taken: one short line that starts with a slash and a playbook's name.
//! What follows the name (its record, or words) is shown in the box as it came and is never sent
//! by the link.
//!
//! The shell holds the latest command until the page takes it, as `download_link` does with its
//! id: the link may have started the app, or come before anyone signed in. The page takes it once
//! Mingo can be written to, and on the received event for a link that arrives while it runs. The
//! event carries nothing.

#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri::{AppHandle, Manager};
use tauri::{State, WebviewWindow};

use crate::pending_link::PendingValue;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use crate::pending_link::{self, Link};

/// Host and path that mark a URL on [`crate::URI_SCHEME`] as a playbook link.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const HOST: &str = "ai";
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const PLAYBOOK_PATH: &str = "/playbook";

/// A playbook's name is at most this long (the chat protocol's `PLAYBOOK_NAME_MAX`).
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const MAX_NAME_CHARS: usize = 64;

/// A command's name and the record after it fit well within this.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const MAX_COMMAND_CHARS: usize = 200;

/// The latest command, until the page takes it.
#[derive(Default)]
pub(crate) struct PlaybookLinkState {
    pending: PendingValue,
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
const LINK: Link = Link {
    host: HOST,
    name: "playbook-link",
    event: "playbook-link:received",
    value_of: command_of,
};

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
        && word.chars().count() <= MAX_NAME_CHARS
        && word
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    let fits = command.chars().count() <= MAX_COMMAND_CHARS && !command.contains(char::is_control);
    (names_a_command && fits).then(|| command.to_string())
}

/// See [`pending_link::receive`].
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) fn handle_url(app: &AppHandle, url: &str) -> bool {
    pending_link::receive(app, url, &LINK, |command| {
        app.state::<PlaybookLinkState>().pending.hold(command)
    })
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
    state.pending.take()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pending_link::is_link_to;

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
            // A command, then words: kept as they came, for the person to read before sending.
            (
                "openframe-console://ai/playbook?name=%2Fdisk-cleanup%20free%20up%20space%20on%20drive%20C",
                "/disk-cleanup free up space on drive C",
            ),
        ] {
            let url = parse(url);
            assert!(is_link_to(&url, HOST), "{url}");
            assert_eq!(command_of(&url).as_deref(), Some(command), "{url}");
        }
    }

    // A website writes these links, so free text never reaches the message box.
    #[test]
    fn anything_but_one_command_is_ignored() {
        let long = format!(
            "openframe-console://ai/playbook?name=%2Fa%20{}",
            "b".repeat(300)
        );
        let long_name = format!(
            "openframe-console://ai/playbook?name=%2F{}",
            "a".repeat(MAX_NAME_CHARS + 1)
        );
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
            &long_name,
        ] {
            let url = parse(url);
            assert!(is_link_to(&url, HOST), "{url}");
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
            assert!(!is_link_to(&parse(url), HOST), "{url}");
        }
    }
}
