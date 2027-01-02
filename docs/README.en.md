# PostHub

A bilingual social publishing studio for one person on one computer. Compose posts, reuse media, plan a calendar and track delivery. Use optional MCP tools with Codex or another trusted client.

[中文](../README.md) · [Browser accounts](#browser-profiles) · [Configuration](#configuration) · [MCP](#mcp)

![English composer with an original lighthouse illustration and demo profiles](images/studio-en.png)

The screenshot uses an isolated demo workspace. Fresh installations have no linked accounts or scheduled posts.

## What’s new in 1.2

- **Calendar.** When a day has many posts, the agenda on the right shows the first six and can expand to all or collapse again, so long lists no longer stretch the page.
- **All posts and Media library.** Tabs show counts for each status or media type. A single action clears an active search or filter, and empty-state copy distinguishes “no matches” from “nothing here yet”.
- **Channels.** Every automatic-publishing field now has a label in both interface languages and guidance, and text inputs add placeholder examples. Secret fields can be revealed or hidden. Credentials are still stored as plain text in `~/.posthub/channels.json`, with permissions `0600` when the file is created.
- **Studio.** When selected channels exceed their character limits, Publishing tips identifies each affected channel and the overage without blocking a draft save. Copy actions show a copied state on the icon or button. Press ⌘/Ctrl+Enter in the caption box to trigger the primary action (Publish, Schedule or Prepare post). It opens the same confirmation first and falls back to the same validation when no publishable channel or content is selected.
- **Analytics.** The Local tests metric now uses the selected seven-day window, matching the Sent to platforms metric and the explanatory text.
- **Version.** The version is 1.2.0 in `package.json`, the health check and the MCP client. The Personal workspace dialog shows the current version at the bottom, and the macOS Help menu includes Check for Updates, which opens [GitHub Releases](https://github.com/FelixJiashengFu/PostHub/releases/latest).

The bilingual interface, glass sidebar, Local test, browser profile checks, Bluesky OAuth, optional MCP tools, queue concurrency and catch-up, HTTP 304 responses for unchanged workspaces, and the universal DMG/PKG installers remain as in 1.1.

## Start

**macOS** · [Universal DMG](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.dmg) · [Universal PKG](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.2.0/PostHub-v1.2.0-macOS-Universal.pkg) · [Installation and verification](../packaging/macos/README.md)

Use either installer on macOS 13.5 or later. The Mac app bundles Node.js. It is ad hoc signed, the PKG is unsigned, and neither download is notarized. macOS may block these files.

**From source**. Install Node.js 24 or later with npm. In the repository directory run the following commands.

```sh
npm ci
npm run build
npm start
```

Visit [PostHub on this computer](http://127.0.0.1:4783). On macOS you can also open `PostHub.command`. Select **English** in the header. The language and sidebar style are stored in the current browser. Open the workspace menu to select Liquid glass, Reduce transparency, or Follow system. Switching languages preserves your work. The editor can restore unsaved text after a reload in the same tab. Save a draft to keep it across sessions.

Start with **Local test**. Type a caption, select **Use image**, and confirm the local test. Review the result in **All posts**. Nothing leaves your machine. The sample image is never sent unless you attach it.

## Configuration

Open **Channels** and enter the credentials issued by each provider, or copy [the example environment file](../.env.example) to `.env` and set only the entries you need. A nonempty environment variable makes the entire channel environment-managed. Restart after changing the file. A configured indicator means the required local values are present. Account permissions are checked when you publish.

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

Draft and lookup tools are available by default. In the MCP process environment, set `POSTHUB_BROWSER_HANDOFF=1` to enable profile checks, browser preparation, receipt recording and video plans. Set `POSTHUB_INBOX` to a dedicated absolute staging directory for media imports. Set `POSTHUB_ALLOW_PUBLISH=1` only if you want the client to schedule or publish confirmed drafts. Keep approval prompts for writes. The client can read workspace content. Never share secrets in chat.

## Storage and limits

The default data directory is `~/.posthub`. The app stores a SQLite database, uploaded files and optional profile settings there. Credentials and OAuth grants are stored in plain-text files with restrictive permissions. The loopback API has no user authentication. Use it only on a trusted device and never expose it to a network. Stop PostHub before copying the entire data directory for backup. Check for overdue jobs before restoring.

Run `npm run check` with Chrome installed to build and test. Run `npm run bench` for the isolated, simulated benchmark. No social accounts are needed for tests.
