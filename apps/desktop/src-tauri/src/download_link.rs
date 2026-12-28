//! The download page's "Open the app" link: `openframe-console://download?id=<uuid>`.
//!
//! The id is the one the website put on the installer download, which the
//! gateway recorded together with where the visitor came from. Sent with the
//! signup as `attribution.downloadId`, it lets the backend credit that source to
//! an account made in the app, which no browser cookie reaches. The link carries
//! an id and nothing else: it brings the app up and drives nothing in it.
//!
//! The same link comes back from the download hand-off page
//! (`/auth/desktop-handoff` on the shared host), which the app opens in the
//! default browser once, on an install nobody has signed in on
//! (`desktop-download-handoff.ts` in the frontend). The page asks the gateway for
//! the id in that browser's cookie and launches this link with it, or bare when
//! there is none. A bare link only brings the window up, which is why
//! [`handle_url`] reports it as handled. Nothing on this side tells the two
//! sources apart.
//!
//! The webview keeps the id until signup (in its localStorage), so the shell only
//! holds the latest one until the page takes it: on load, for a link that
//! started the app, and on the received event for one that arrives while it
//! runs. The event carries nothing; the page takes the id through the same
//! command either way, so a signal sent while the page was still loading costs
//! nothing.

use tauri::State;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri::{AppHandle, Manager};

use crate::pending_link::PendingValue;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use crate::pending_link::{self, Link};

/// Host that marks a URL on [`crate::URI_SCHEME`] as an "Open the app" link.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
const HOST: &str = "download";

/// The latest download id, until the page takes it.
#[derive(Default)]
pub(crate) struct DownloadLinkState {
    pending: PendingValue,
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
const LINK: Link = Link {
    host: HOST,
    name: "download-link",
    event: "download-link:received",
    value_of: download_id_of,
};

/// The id an "Open the app" link carries, in the lowercase hyphenated form the
/// gateway records; `None` when it has none or it is not a UUID.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn download_id_of(url: &url::Url) -> Option<String> {
    let (_, id) = url.query_pairs().find(|(key, _)| key == "id")?;
    uuid::Uuid::try_parse(&id)
        .ok()
        .map(|id| id.hyphenated().to_string())
}

/// See [`pending_link::receive`].
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub(crate) fn handle_url(app: &AppHandle, url: &str) -> bool {
    pending_link::receive(app, url, &LINK, |id| {
        app.state::<DownloadLinkState>().pending.hold(id)
    })
}

/// The download id an "Open the app" link brought, once: the page stores it
/// until signup.
#[tauri::command]
pub(crate) fn take_pending_download_id(state: State<'_, DownloadLinkState>) -> Option<String> {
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
    fn a_download_link_carries_its_id() {
        let url = parse("openframe-console://download?id=0f8fad5b-d9cb-469f-a165-70867728950e");
        assert!(is_link_to(&url, HOST));
        assert_eq!(
            download_id_of(&url).as_deref(),
            Some("0f8fad5b-d9cb-469f-a165-70867728950e")
        );
    }

    // The gateway records the id lowercased; the page sends what the shell hands it.
    #[test]
    fn the_id_comes_out_lowercase_and_hyphenated() {
        for id in [
            "0F8FAD5B-D9CB-469F-A165-70867728950E",
            "0f8fad5bd9cb469fa16570867728950e",
        ] {
            let url = parse(&format!("openframe-console://download?id={id}"));
            assert_eq!(
                download_id_of(&url).as_deref(),
                Some("0f8fad5b-d9cb-469f-a165-70867728950e"),
                "{id}"
            );
        }
    }

    #[test]
    fn a_link_without_a_uuid_has_no_id() {
        for url in [
            "openframe-console://download",
            "openframe-console://download?id=",
            "openframe-console://download?id=not-a-uuid",
            "openframe-console://download?download=0f8fad5b-d9cb-469f-a165-70867728950e",
        ] {
            let url = parse(url);
            assert!(is_link_to(&url, HOST), "{url}");
            assert_eq!(download_id_of(&url), None, "{url}");
        }
    }

    // `Url::parse` keeps a non-special scheme's host verbatim, like the `auth` host.
    #[test]
    fn the_host_is_matched_case_insensitively() {
        assert!(is_link_to(
            &parse("openframe-console://DOWNLOAD?id=x"),
            HOST
        ));
    }

    // The two other hosts on the scheme, and the same host on another scheme, are not download links.
    #[test]
    fn other_urls_are_not_download_links() {
        for url in [
            "openframe-console://auth?devTicket=abc&id=0f8fad5b-d9cb-469f-a165-70867728950e",
            "openframe-console://notify?payload=x",
            "openframe://download?id=0f8fad5b-d9cb-469f-a165-70867728950e",
            "https://download/?id=0f8fad5b-d9cb-469f-a165-70867728950e",
        ] {
            assert!(!is_link_to(&parse(url), HOST), "{url}");
        }
    }
}
