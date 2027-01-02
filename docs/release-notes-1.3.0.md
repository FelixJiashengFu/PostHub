## PostHub v1.3.0

这一版为 PostHub 增加了完整的 Windows 10/11 x64 支持：带托盘图标的原生桌面应用、安装包和免安装 ZIP。Windows 版内置 Node.js 24.24.0 与生产依赖，不需要另装 Node.js；创作台默认在 WebView2 窗口中打开，缺少 WebView2 Runtime 时会改用默认浏览器。

### 下载与安装

本版发布 Windows 产物。macOS 安装包没有随本版重新构建或签名，仍可下载 [v1.2.0 的 DMG / PKG](https://github.com/FelixJiashengFu/PostHub/releases/tag/v1.2.0)；需要在 macOS 或 Linux 上使用 1.3.0 的改动时，可按[源码运行指南](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/README.md#快速开始)运行。

| 下载 | 安装方式 |
| --- | --- |
| [Setup.exe · 推荐](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/PostHub-v1.3.0-Windows-x64-Setup.exe) | 运行安装向导。默认安装到当前用户的 `%LOCALAPPDATA%\Programs\PostHub`，不需要管理员权限；也可以为所有用户安装到 `C:\Program Files\PostHub` |
| [ZIP · 免安装](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/PostHub-v1.3.0-Windows-x64.zip) | 解压后运行 `PostHub.exe`，不创建快捷方式 |
| [SHA256SUMS.txt](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/SHA256SUMS.txt) | 核对以上两个 Windows 文件的 SHA-256；不包含 macOS 安装包 |

**签名说明**　安装包和 `PostHub.exe` 未做代码签名，Windows SmartScreen 可能提示未知发布者。请先核对 SHA-256，并参阅[Windows 使用说明](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/packaging/windows/README.md)。安装向导默认勾选「登录 Windows 时在后台启动 PostHub」，可以取消；安装程序创建开始菜单快捷方式，桌面快捷方式可选。

本版产物由 `packaging/windows/build.ps1` 从已提交源码构建：内置的 Node.js v24.24.0 与 WebView2 SDK 1.0.4443.33 均核对 SHA-256，随后由 `verify.ps1` 校验版本、文件清单、第三方许可证和内置运行时。发布前已运行单元测试、构建、校验，并在本机完成安装、启动、退出、自动启动项和卸载验证。

### 这一版的变化

- **Windows 桌面应用**：`PostHub.exe` 是原生 C# 托盘程序（.NET Framework 4.8 + WebView2），随包启动内置 Node.js 服务。关闭窗口只隐藏到通知区域，服务和待发排期继续运行；从托盘菜单可以打开创作台、在浏览器中打开、打开配置文件夹、切换「登录 Windows 时自动启动」、检查更新和退出。
- **退出行为**：托盘「退出」或 `PostHub.exe --quit` 会停止应用自己启动的服务；若端口上已有同版本的 PostHub 服务（例如从源码启动），应用会复用它，退出时不会停止它。服务端新增 `POSTHUB_STDIN_CONTROL=1` 模式，让桌面应用通过标准输入请求服务端干净退出。
- **启动可靠性**：探测已有服务时，会把回环端口超时视为“没有服务”，兼容不返回连接拒绝、而是静默丢包的 Windows 网络过滤环境；若端口被其他程序真正占用，内置服务会立即报告绑定失败。
- **安装与卸载**：安装包使用 Inno Setup 构建，默认按当前用户安装，不需要管理员权限；升级前会先请求正在运行的旧应用退出。卸载会停止应用，并移除仍指向该安装位置的自动启动项（包括之后从托盘菜单启用的），但不会删除数据、凭据和排期。ZIP 免安装，数据与安装版使用相同位置。
- **Windows 配置与数据**：安装版从 `%APPDATA%\PostHub\.env` 读取配置并写入日志；WebView2 数据位于 `%LOCALAPPDATA%\PostHub\WebView2`；帖子、素材、账号和授权文件仍在 `%USERPROFILE%\.posthub`，与从源码运行共用。安装包不包含个人账号、媒体库、数据库或平台凭据。
- **Windows 测试**：修正升级测试在 Windows 上的清理顺序——临时目录原先会在 SQLite 连接关闭前被删除，触发 `EPERM`，失败后的清理钩子又没有恢复 `process.env`，导致后续测试级联失败并挂起。新增 `tests/runtime.test.mjs`，覆盖标准输入退出模式。
- **MCP**：安装版自带 `runtime\node.exe` 与 `runtime\mcp\index.mjs`，无需另装 Node.js。建议先启动桌面应用，让 MCP 复用托盘应用启动的服务和配置；单独让 MCP 按需启动时不会读取桌面应用的 `.env`，需在客户端环境变量中配置端口和选项。
- **文档与自动化**：重写 README 的 Windows 安装、数据位置、构建和验证说明，新增 [Windows 指南](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/packaging/windows/README.md)，补充 [MCP 配置](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/docs/mcp.md) 的 PowerShell 与安装版路径，并新增 GitHub Actions 的 [Windows 打包工作流](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/.github/workflows/windows.yml)，在 Windows 上运行单元测试、构建并校验安装包。
- 版本号统一为 1.3.0（`package.json`、`package-lock.json`、服务健康检查、MCP 客户端与安装包）；中英文界面、发布日历、全部帖子、素材库、本地试发、网页账号核对、Bluesky OAuth、队列并发与补发、HTTP 304 等 1.2 已有功能保持不变。

已有工作区继续使用 `%USERPROFILE%\.posthub`，升级无需迁移数据；启动时可能补发已到期任务，升级前建议先检查排期。界面保存的凭据是本机明文文件，Windows 上依靠当前用户配置目录的访问控制保护，不是 Unix 权限位。

[Windows 使用说明](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/packaging/windows/README.md) · [MCP 配置](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/docs/mcp.md) · [English guide](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/docs/README.en.md)

## English

PostHub 1.3.0 adds a complete Windows 10/11 x64 experience: a native tray application, an Inno Setup installer and a portable ZIP. The Windows build bundles Node.js 24.24.0 and production dependencies, so Node.js is not required separately. The Studio opens in a WebView2 window by default and falls back to the default browser when the WebView2 Runtime is unavailable.

Windows assets are new in this release. The macOS DMG/PKG were not rebuilt or signed for 1.3.0 and remain available from [v1.2.0](https://github.com/FelixJiashengFu/PostHub/releases/tag/v1.2.0); to run the 1.3.0 changes on macOS or Linux, follow the [source setup guide](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/docs/README.en.md).

| Download | Install |
| --- | --- |
| [Setup.exe · recommended](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/PostHub-v1.3.0-Windows-x64-Setup.exe) | Runs the installer. Installs per-user in `%LOCALAPPDATA%\Programs\PostHub` without administrator rights by default; an all-users install to `C:\Program Files\PostHub` is also offered |
| [ZIP · portable](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/PostHub-v1.3.0-Windows-x64.zip) | Extract and run `PostHub.exe`; creates no shortcuts |
| [SHA256SUMS.txt](https://github.com/FelixJiashengFu/PostHub/releases/download/v1.3.0/SHA256SUMS.txt) | Checksums for the two Windows files above; macOS packages are not included |

The installer and `PostHub.exe` are not code-signed, so Windows SmartScreen may warn about an unknown publisher; verify the checksum first. See the [Windows guide](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/packaging/windows/README.md). The installer enables background start at sign-in by default unless cleared, creates a Start menu shortcut and offers an optional desktop shortcut.

**What changed:** the tray app starts the bundled server, hides to the notification area when its window closes, and offers Open Studio, Open in browser, Open configuration folder, Start at sign-in, Check for updates and Quit from its menu. Quit or `PostHub.exe --quit` stops the server this app started; a matching service already running on the port is reused. The server adds a `POSTHUB_STDIN_CONTROL=1` mode for a clean shutdown request. Startup also treats a timed-out loopback health check as "no service running," so it works on Windows network filters that drop refused connections; a real port conflict is still reported by the bundled server. Setup replaces a running app during upgrades and removes the startup entry it created on uninstall, but keeps data unless the user deletes it. Installed builds read `%APPDATA%\PostHub\.env`, write logs there, keep WebView2 data in `%LOCALAPPDATA%\PostHub\WebView2`, and share posts, media and credentials in `%USERPROFILE%\.posthub`. Packages contain no personal data.

**Tests:** upgrade-test cleanup now closes SQLite before deleting its temporary directory and restores `process.env` even on failure — previously Windows hit `EPERM` and the leaked state made the remaining tests hang. A new runtime test covers the stdin shutdown mode. MCP can use the installed `runtime\node.exe` and `runtime\mcp\index.mjs`; start the desktop app first to reuse its service and configuration. The version is 1.3.0 throughout, and a Windows GitHub Actions workflow runs tests, builds and verifies the packages. Release checks covered unit tests, build, package verification, installation, launch, quit, the startup registry value and uninstall on Windows.

Existing workspaces stay in `%USERPROFILE%\.posthub`; review scheduled posts before upgrading because due jobs may catch up on launch. Credentials are stored in plain local files and protected on Windows by the user profile ACL rather than Unix mode bits. Build and usage details are in the [Windows guide](https://github.com/FelixJiashengFu/PostHub/blob/v1.3.0/packaging/windows/README.md).
