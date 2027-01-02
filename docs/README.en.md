# PostHub

A bilingual social publishing studio for one person on one computer. Compose posts, reuse media, plan a calendar and track delivery. Use optional MCP tools with Codex or another trusted client.

[中文](../README.md) · [Browser accounts](#browser-profiles) · [Configuration](#configuration) · [MCP](#mcp)

![English composer with an original lighthouse illustration and demo profiles](images/studio-en.png)

The screenshot uses an isolated demo workspace. Fresh installations have no linked accounts or scheduled posts.

## What’s new in 1.3

- **Windows installer and tray app.** PostHub now ships a Windows 10/11 x64 desktop app with a native notification-area shell, an Inno Setup installer and a portable ZIP. The app bundles Node.js 24.24.0 and production dependencies, so no separate Node.js or npm installation is needed. On first launch it sits in the notification area; the tray menu opens the studio, opens the configuration folder, toggles **Start PostHub at sign-in**, checks for updates and quits. Setup selects background startup at sign-in by default and lets you clear it.
- **Embedded window with browser fallback.** The studio opens in a Microsoft Edge WebView2 window. If the WebView2 Runtime is missing or initialization fails, PostHub opens it in your default browser while the service keeps running in the tray. Closing the window hides it; choose **Quit** in the tray or run `PostHub.exe --quit` to stop the server this app started. An already-running matching PostHub service is reused.
- **Clean shutdown and Windows tests.** With `POSTHUB_STDIN_CONTROL=1`, the service now stops cleanly when its parent closes control input, so the desktop app and MCP-launched servers can shut down. The upgrade test cleanup order was fixed for Windows. `npm test` now runs fully on Windows, and a Windows packaging workflow was added.
- **Data and upgrades.** Windows data stays in `%USERPROFILE%\.posthub`; app configuration and logs are in `%APPDATA%\PostHub`, and WebView2 data in `%LOCALAPPDATA%\PostHub\WebView2`. The installer asks a running copy to quit before upgrading and keeps drafts, media, credentials and schedules. Installers contain no personal data or platform credentials.
- The Calendar, All posts, Media library, Channels and Studio improvements from 1.2 remain. The universal macOS DMG/PKG installers remain at [v1.2.0](https://github.com/FelixJiashengFu/PostHub/releases/tag/v1.2.0); this release did not rebuild or sign macOS installers and can be run from source on macOS. See the [1.3.0 release notes](release-notes-1.3.0.md).

## Start

**Windows** · [Installer](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/PostHub-v1.3.0-Windows-x64-Setup.exe) · [ZIP](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/PostHub-v1.3.0-Windows-x64.zip) · [SHA-256](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/SHA256SUMS.txt) · [Windows guide](../packaging/windows/README.md)

For Windows 10/11 x64. Run `Setup.exe` and follow the wizard. Setup installs for the current user in `%LOCALAPPDATA%\Programs\PostHub` by default without administrator rights; installing for all users is also offered. The app bundles Node.js 24.24.0 and production dependencies. The installer and app are currently unsigned, so SmartScreen may warn about an unknown publisher; verify the SHA-256 before running. The embedded window needs Microsoft Edge WebView2 Runtime (normally included with Windows 11; PostHub falls back to your default browser when it is missing). Setup enables background startup at sign-in by default; clear the task during setup or change it later from the tray menu.

**macOS** · [Universal DMG](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.dmg) · [Universal PKG](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.pkg) · [Installation and verification](../packaging/macos/README.md)

Use either installer on macOS 13.5 or later. The Mac app bundles Node.js. It is ad hoc signed, the PKG is unsigned, and neither download is notarized. macOS may block these files. The macOS installers remain v1.2.0; this release’s Windows support and service shutdown changes are in the source, but no macOS installers were rebuilt or signed for 1.3.0.

**From source**. Install Node.js 24 or later with npm. In the repository directory run the following commands. On Windows, use PowerShell; the source server reads `.env` from the repository, while the installed app reads `%APPDATA%\PostHub\.env`.

```sh
npm ci
npm run build
npm start
```

Visit [PostHub on this computer](http://127.0.0.1:4783). On macOS you can also open `PostHub.command`. Select **English** in the header. The language and sidebar style are stored in the current browser. Open the workspace menu to select Liquid glass, Reduce transparency, or Follow system. Switching languages preserves your work. The editor can restore unsaved text after a reload in the same tab. Save a draft to keep it across sessions.

Start with **Local test**. Type a caption, select **Use image**, and confirm the local test. Review the result in **All posts**. Nothing leaves your machine. The sample image is never sent unless you attach it.

## Configuration

Open **Channels** and enter the credentials issued by each provider, or copy [the example environment file](../.env.example) to `.env` and set only the entries you need. A nonempty environment variable makes the entire channel environment-managed. Restart after changing the file. A configured indicator means the required local values are present. Account permissions are checked when you publish. The installed Windows app reads `.env` from `%APPDATA%\PostHub`; the source server reads `.env` in the repository.

| Destination | Supported content |
| --- | --- |
| X, Bluesky, Mastodon | Text, up to four images, or one MP4 |
| Telegram | Text, images, video, or an album via a channel bot |
| YouTube | One video. The first line is the title. Default visibility is private. |
| Instagram | One Reel via a professional account using Facebook Login for Business |
| Facebook, Threads, LinkedIn | Text on a Page, a Threads profile, or a personal LinkedIn profile |
| Pinterest | One JPEG or PNG on a specific board |

For Bluesky-hosted accounts you can also select **Authorize with Bluesky** to request permission to create posts and upload media. Sign in on the official site and check the requested permissions. The browser returns to PostHub after approval. Renew expired grants or revoke them in Channels.

**Scheduled delivery requires a running service and an awake computer.** You may close the browser tab. Missed jobs run on restart. PostHub runs up to three deliveries on separate channels concurrently and keeps each channel in order. Check for an existing post after a timeout or interrupted upload before retrying. Only failed channels are retried. Deleting a local record does not delete online content.

## Browser profiles

Optional browser support uses your own trusted huashu-chrome installation. Set `POSTHUB_CHROME_MCP` to its absolute `src/cli.js` path. This connector can operate your signed-in Chrome profile. Review its permissions before enabling it. Open the official site, sign in yourself, then click **Link profile** in Channels. PostHub keeps your account identifier and check time locally. Browser cookies and passwords stay in Chrome.

Choose a linked channel and click **Prepare post**. Check the current identity, then finish posting on the official site. Verify the destination, media, caption and privacy before submitting. A browser link does not grant API access or enable unattended scheduling. Browser-assisted destinations include RedNote, Douyin, Bilibili, WeChat Channels and TikTok. You can also export a ZIP containing the caption and original media.

Record a receipt only after the platform returns a published URL. If you cannot verify the result, keep the post pending. The app validates the platform and URL format, not the continued availability of the remote post.

## MCP

Keep the main server running or enable opt-in startup. Register the absolute path to `mcp/index.mjs` with your local client. With Codex, run the following from the repository root on macOS or Linux.

```sh
codex mcp add posthub --env POSTHUB_AUTOSTART=1 -- "$(command -v node)" "$PWD/mcp/index.mjs"
codex mcp get posthub
```

On Windows, the installed app bundles Node.js and the MCP script. Run this in PowerShell (use `C:\Program Files\PostHub` instead if installed for all users):

```powershell
codex mcp add posthub --env POSTHUB_AUTOSTART=1 -- "$env:LOCALAPPDATA\Programs\PostHub\runtime\node.exe" "$env:LOCALAPPDATA\Programs\PostHub\runtime\mcp\index.mjs"
codex mcp get posthub
```

Start PostHub from the Start menu before using MCP so the tray app loads `%APPDATA%\PostHub\.env` and starts a matching service. If you rely only on MCP autostart, set options such as `POSTHUB_PORT` and `POSTHUB_CHROME_MCP` in the MCP process environment because that server does not read the desktop app’s `.env`.

Draft and lookup tools are available by default. In the MCP process environment, set `POSTHUB_BROWSER_HANDOFF=1` to enable profile checks, browser preparation, receipt recording and video plans. Set `POSTHUB_INBOX` to a dedicated absolute staging directory for media imports. Set `POSTHUB_ALLOW_PUBLISH=1` only if you want the client to schedule or publish confirmed drafts. Keep approval prompts for writes. The client can read workspace content. Never share secrets in chat.

## Storage and limits

The default data directory is `~/.posthub`. The app stores a SQLite database, uploaded files and optional profile settings there. Credentials and OAuth grants are stored in plain-text files (mode `0600` when newly created on macOS and Linux). The loopback API has no user authentication. Use it only on a trusted device and never expose it to a network. On Windows, app configuration and logs live in `%APPDATA%\PostHub`, and WebView2 data in `%LOCALAPPDATA%\PostHub\WebView2`. Stop PostHub before copying the entire data directory for backup. Check for overdue jobs before restoring.

Run `npm run check` with Chrome installed to build and test. Run `npm run bench` for the isolated, simulated benchmark. No social accounts are needed for tests. For the Windows installer, tray behavior and package build, see the [Windows guide](../packaging/windows/README.md).
