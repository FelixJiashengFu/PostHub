# PostHub for Windows

[下载 v1.3.0](https://github.com/FelixJiashengFu/PostHub/releases/tag/v1.3.0) · [中文说明](../../README.md) · [English guide](../../docs/README.en.md)

## 安装

需要 Windows 10/11 x64。安装包和 ZIP 包含同一份应用，均已内置 Node.js 24.24.0 和生产依赖，不需要另外安装 Node.js 或 npm。

- **Setup.exe（推荐）**：运行安装向导。默认安装到当前用户的 `%LOCALAPPDATA%\Programs\PostHub`，不需要管理员权限；也可以在向导中选择为所有用户安装（默认位置变为 `C:\Program Files\PostHub`）。安装程序创建开始菜单快捷方式，桌面快捷方式可选。默认勾选「登录 Windows 时在后台启动 PostHub」，可以取消。
- **ZIP（免安装）**：解压后运行其中的 `PostHub.exe`。ZIP 不创建快捷方式，也不修改登录启动项；需要时可从托盘菜单启用自动启动。数据与安装版使用相同位置。
- 安装程序和 `PostHub.exe` 目前未做代码签名，Windows SmartScreen 可能提示未知发布者。请先核对 SHA-256。
- 内置窗口使用 Microsoft Edge WebView2 Runtime。Windows 11 通常已自带；缺少运行时时，应用会自动用默认浏览器打开创作台，服务仍在通知区域运行。
- 升级安装时，安装程序会先请求正在运行的同位置应用退出，再替换程序文件；数据、凭据和排期会保留。卸载不会删除数据目录。
- 安装包不包含个人账号、媒体库、数据库或平台凭据。

在 PowerShell 中核对下载文件，将结果与 `SHA256SUMS.txt` 比较：

```powershell
Get-FileHash .\PostHub-v1.3.0-Windows-x64-Setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

## 使用

安装后从开始菜单运行 PostHub。程序启动后位于通知区域（PostHub 图标）；右键菜单可以打开创作台、在浏览器中打开、打开配置文件夹、切换「登录 Windows 时自动启动」、检查更新或退出。

- 创作台默认显示在内置的 Microsoft Edge WebView2 窗口；WebView2 Runtime 不可用或初始化失败时改用默认浏览器。
- 关闭窗口只会隐藏到通知区域，后台服务和待发排期继续运行。双击托盘图标或在菜单中选择「打开创作台」可重新打开。
- 托盘的「退出」或 `PostHub.exe --quit` 会停止应用自己启动的服务，并等待它结束。若端口上已经运行同版本的 PostHub 服务（例如从源码启动），应用会复用它，退出时不会停止该服务。版本不一致或端口被其他程序占用时，应用会提示退出或修改配置。
- 登录时自动启动通过当前用户的 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 中的 `PostHub` 值实现。安装程序可选任务和托盘菜单都会读写这一项；卸载安装版时会移除仍指向该安装位置的 `PostHub` 值（包括之后从托盘菜单启用的）。
- 主要命令行选项：

```powershell
PostHub.exe --background   # 启动到通知区域，不打开窗口
PostHub.exe --no-webview   # 使用默认浏览器代替内置窗口
PostHub.exe --no-browser   # 不打开任何窗口（供脚本使用）
PostHub.exe --quit         # 请求正在运行的应用退出并等待
PostHub.exe --version
PostHub.exe --help
```

`--instance NAME` 可以隔离单实例和通知事件，但不会改变配置目录或端口；需要并行运行多个实例时，请同时设置不同的 `POSTHUB_CONFIG_DIR`，并在各自的 `.env` 中设置不同的 `POSTHUB_PORT`。

## 配置与数据

| 内容 | 位置 |
| --- | --- |
| 帖子、排期、发布结果 | `%USERPROFILE%\.posthub\posthub.sqlite` |
| 上传的素材 | `%USERPROFILE%\.posthub\media\` |
| 渠道凭据、网页账号、授权文件 | `%USERPROFILE%\.posthub\` 下的对应 JSON 文件 |
| 安装版的 `.env`、`.env.example` | `%APPDATA%\PostHub` |
| 应用日志 | `%APPDATA%\PostHub\app.log`、`server.log` |
| 内置窗口数据 | `%LOCALAPPDATA%\PostHub\WebView2` |

从托盘菜单选择「打开配置文件夹」可直接打开 `%APPDATA%\PostHub`。在其中的 `.env` 可以设置 `POSTHUB_PORT`、`POSTHUB_DATA_DIR`、`POSTHUB_CHROME_MCP` 和平台凭据；进程环境变量优先于 `.env`。`POSTHUB_CONFIG_DIR` 可以指定其他配置目录。安装版由托盘应用加载 `.env`，再启动随包的 Node.js 服务；从源码运行的服务仍读取仓库目录中的 `.env`。

安装版的数据目录与源码运行相同，升级或改用源码运行时已有草稿、素材和排期会保留。界面保存的凭据是本机明文文件；Windows 上依靠当前用户配置目录的访问控制保护，不是 Unix 权限位。按 [数据与运行边界](../../README.md#数据与运行边界) 备份数据目录，并把 `.env` 等配置和凭据一并妥善保管。

## MCP

安装版自带 Node.js 和 MCP 脚本，无需另外安装 Node.js：

- `%LOCALAPPDATA%\Programs\PostHub\runtime\node.exe`
- `%LOCALAPPDATA%\Programs\PostHub\runtime\mcp\index.mjs`

建议先启动 PostHub 桌面应用，再让 Codex、Claude Desktop 或其他本机 MCP 客户端连接，这样 MCP 会复用托盘应用启动的服务并继承 `%APPDATA%\PostHub\.env` 中的设置。只通过 MCP 的 `POSTHUB_AUTOSTART=1` 按需启动时，MCP 进程不会读取桌面应用的 `.env`，请在客户端环境变量中配置所需选项。详细配置（包括为所有用户安装时的路径与 Windows 示例）见 [MCP 配置指南](../../docs/mcp.md)。

## 构建与验证

需要 Windows 10/11 x64、Node.js 24+（含 npm）、.NET Framework 4.8 和 Inno Setup 6.3+ 或 7。脚本会通过 `ISCC.exe` 调用安装程序编译器；可把它加入 `PATH`、使用默认安装位置，或传入 `-IsccPath`。构建脚本只打包已提交的 `HEAD`，请先提交改动。

在仓库根目录运行：

```powershell
.\packaging\windows\build.ps1 packaging\windows\out
.\packaging\windows\verify.ps1 packaging\windows\out
```

如果系统禁止运行本地 PowerShell 脚本，可在命令前加 `powershell -NoProfile -ExecutionPolicy Bypass -File`（只对本次进程生效）。

输出目录必须是新的。脚本会：

1. 用 `git archive` 取出已提交的源码，运行 `npm ci --ignore-scripts --no-fund`、`npm run build` 和 `npm run stage`，再把运行文件和生产依赖放入应用目录。
2. 下载固定版本的 Node.js `v24.24.0`（win-x64 ZIP）与 WebView2 SDK NuGet 包 `1.0.4443.33`，分别核对 SHA-256 `97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc` 和 `a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b`。可通过 `POSTHUB_NODE_CACHE` 复用 Node ZIP；WebView2 包会缓存在 `packaging\windows\.cache`。
3. 用 .NET Framework 的 `csc.exe` 编译托盘应用 `PostHub.cs`，嵌入图标和版本信息；用 Inno Setup 生成安装包，再生成 ZIP 和 `SHA256SUMS.txt`。
4. 自动运行 `verify.ps1`。它会核对 SHA-256、版本信息和安装包内容，检查 9 份第三方许可证、内置 Node.js 版本，以及包内不含 `.env`、数据库、账号文件、开发依赖和 TypeScript 源码映射。

产物位于输出目录：

- `PostHub-v1.3.0-Windows-x64-Setup.exe`
- `PostHub-v1.3.0-Windows-x64.zip`
- `SHA256SUMS.txt`（按上述顺序列出两个文件的 SHA-256）

安装包和程序不会自动进行代码签名。向公众分发时，请使用受信任的代码签名证书分别签名 `PostHub.exe` 与 `Setup.exe`，再生成并上传校验值。GitHub Actions 的 [Windows 打包工作流](../../.github/workflows/windows.yml) 会在 `windows-latest` 上安装 Inno Setup 7.1.1、运行上述构建与验证并上传产物。

图标由 `artwork.py` 生成（需要 Python 3 和 Pillow）；仓库已包含生成好的 `PostHub.ico`，正常构建不需要重新生成。

## English

PostHub 1.3.0 for Windows 10/11 x64 is distributed as an Inno Setup installer and a portable ZIP, both with Node.js 24.24.0 and production dependencies bundled. Setup installs per-user in `%LOCALAPPDATA%\Programs\PostHub` by default, offers an all-users install, and enables background start at sign-in unless cleared. The installer and app are unsigned. The studio opens in a WebView2 window, or in the default browser when the runtime is unavailable. Closing the window hides it to the notification area; **Quit** in the tray or `PostHub.exe --quit` stops the server this app started. An existing matching service is reused.

Data remains in `%USERPROFILE%\.posthub`; the installed app reads `.env` and writes logs in `%APPDATA%\PostHub`, and WebView2 data is in `%LOCALAPPDATA%\PostHub\WebView2`. The tray menu opens the configuration folder and toggles startup at sign-in. The bundled MCP runtime is at `runtime\node.exe` and `runtime\mcp\index.mjs` under the install folder. Start the desktop app before using MCP so the client reuses its service and configuration; see the [MCP guide](../../docs/mcp.md) for details.

To build, use Windows 10/11 x64 with Node.js 24+, npm, .NET Framework 4.8 and Inno Setup 6.3+ or 7. Run `packaging\windows\build.ps1 packaging\windows\out` from a clean, committed checkout, then `packaging\windows\verify.ps1 packaging\windows\out`. If your PowerShell policy blocks local scripts, prefix the command with `powershell -NoProfile -ExecutionPolicy Bypass -File` for that process only. The scripts verify pinned Node.js and WebView2 downloads, build the app and installer, and check versions, contents, licenses and the bundled runtime. See [the English guide](../../docs/README.en.md) for installation and MCP configuration.
