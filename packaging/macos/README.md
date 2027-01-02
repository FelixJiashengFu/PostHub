# PostHub for macOS

[Download v1.2.0](https://github.com/FelixJiashengFu/PostHub/releases/tag/v1.2.0) · [中文说明](../../README.md) · [English guide](../../docs/README.en.md)

## Install

Both packages contain the same universal application for Apple Silicon and Intel. The minimum deployment target is macOS 13.5. Node.js 24.24.0 and the production dependencies are bundled. No separate Homebrew, Node.js or npm installation is required.

- **DMG**. Open the disk image and drag PostHub to Applications. Eject the image and launch your installed copy.
- **PKG**. Use the standard Installer to place PostHub in `/Applications`. It has no preinstall or postinstall scripts.
- Choose one format. The application is ad hoc signed. The installer package has no Developer ID Installer signature. Neither file is notarized. macOS may block opening or installation. Verify your download and consult [Apple’s guidance](https://support.apple.com/en-us/102445). No changes to system security settings are required to build from source.

Run the following in the folder containing your chosen installer and `SHA256SUMS.txt`. Change the extension to `.pkg` if appropriate.

```sh
grep -F '  PostHub-v1.2.0-macOS-Universal.dmg' SHA256SUMS.txt | shasum -a 256 -c -
```

## Use

The native window opens the local studio. The File menu can open it in the default browser. Closing the window leaves the application running. Click the Dock icon to reopen it. Quit with ⌘Q to stop the server this copy started. An existing, matching PostHub server on port 4783 is reused and left running. Close a conflicting service or update mismatched versions before launching.

The workspace lives in `~/.posthub`. Existing drafts, media, profiles and settings remain there across upgrades. Review pending posts before starting a previously used workspace, since overdue scheduled posts may run on launch. In-app preferences and browser storage such as the interface language are independent. Sign in and confirm permissions on official platform pages. No accounts are preconfigured.

Use **Help → Open Configuration Folder** to locate `~/Library/Application Support/PostHub`. An optional `.env` in this folder applies to the server started by the Mac application. To set up the optional Chrome connector, use the absolute path described in the [browser guide](../../docs/browser.md). The installed application directory should stay unchanged.

An existing Codex installation can use the copy of the MCP service inside the app. After installing in Applications, add this entry to `~/.codex/config.toml` only if PostHub has not already been registered. Open the app before using this configuration.

```toml
[mcp_servers.posthub]
command = "/Applications/PostHub.app/Contents/Helpers/node"
args = ["/Applications/PostHub.app/Contents/Resources/runtime/mcp/index.mjs"]
default_tools_approval_mode = "writes"
```

See [MCP settings](../../docs/mcp.md) to opt into additional tools. Removing the app does not delete data or revoke platform authorizations.

## Build and verify

Use macOS with the Xcode Command Line Tools, Node.js 24+, npm, Python 3 and dmgbuild 2.0.0. Run from a clean checkout on a volume supporting macOS permissions and symbolic links. The build script packages the current Git commit. It never copies your development `.env`, media, OAuth grant or database.

```sh
python3 -m venv /tmp/posthub-dmg-tools
/tmp/posthub-dmg-tools/bin/python -m pip install dmgbuild==2.0.0
DMGBUILD=/tmp/posthub-dmg-tools/bin/dmgbuild packaging/macos/build.sh /tmp/posthub-release
packaging/macos/verify.sh /tmp/posthub-release
```

The output folder must be new. To reuse verified Node.js archives, point `POSTHUB_NODE_CACHE` to a folder containing both Darwin `.tar.xz` files. The build checks each archive against pinned [upstream SHA-256 hashes](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt), merges the executable slices and verifies their code signatures. Verification mounts the DMG read-only, expands the PKG without installing it, compares both app trees, checks bundle versions and verifies both architectures and nested signatures.
