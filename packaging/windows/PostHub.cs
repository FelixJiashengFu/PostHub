using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace PostHubWindows
{
    internal sealed class AppException : Exception
    {
        public AppException(string message) : base(message) { }
    }

    internal sealed class Options
    {
        public bool Background;
        public bool NoWebView;
        public bool NoBrowser;
        public bool Quit;
        public bool ShowVersion;
        public bool Help;
        public string Instance = "";

        public static Options Parse(string[] args)
        {
            Options options = new Options();
            for (int i = 0; i < args.Length; i++)
            {
                switch (args[i])
                {
                    case "--background": options.Background = true; break;
                    case "--no-webview": options.NoWebView = true; break;
                    case "--no-browser": options.NoBrowser = true; break;
                    case "--quit": options.Quit = true; break;
                    case "--version": options.ShowVersion = true; break;
                    case "--help":
                    case "-h":
                    case "/?": options.Help = true; break;
                    case "--instance":
                        if (i + 1 < args.Length) { i++; options.Instance = args[i]; }
                        break;
                }
            }
            return options;
        }
    }

    internal static class Texts
    {
        private static readonly bool Chinese = CultureInfo.CurrentUICulture.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase);

        public static string T(string chinese, string english)
        {
            return Chinese ? chinese : english;
        }
    }

    internal sealed class InstanceScope : IDisposable
    {
        public bool Primary;
        public string ShowEventName;
        public string QuitEventName;
        public string MutexName;
        public EventWaitHandle ShowEvent;
        public EventWaitHandle QuitEvent;
        private Mutex _mutex;

        public static InstanceScope TryAcquire(Options options)
        {
            InstanceScope scope = new InstanceScope();
            string suffix = string.IsNullOrEmpty(options.Instance) ? "" : "." + Sanitize(options.Instance);
            string baseName = "PostHub" + suffix;
            scope.ShowEventName = "Local\\" + baseName + ".Show";
            scope.QuitEventName = "Local\\" + baseName + ".Quit";
            scope.MutexName = "Local\\" + baseName + ".SingleInstance";
            bool createdNew;
            scope._mutex = new Mutex(true, scope.MutexName, out createdNew);
            scope.Primary = createdNew;
            if (createdNew)
            {
                scope.ShowEvent = new EventWaitHandle(false, EventResetMode.AutoReset, scope.ShowEventName);
                scope.QuitEvent = new EventWaitHandle(false, EventResetMode.AutoReset, scope.QuitEventName);
            }
            else
            {
                scope._mutex.Dispose();
                scope._mutex = null;
            }
            return scope;
        }

        private static string Sanitize(string value)
        {
            StringBuilder builder = new StringBuilder();
            foreach (char c in value)
            {
                if (char.IsLetterOrDigit(c) || c == '-' || c == '_' || c == '.') builder.Append(c);
                else builder.Append('_');
            }
            return builder.ToString();
        }

        public static bool SignalEvent(string name, int timeoutMs)
        {
            Stopwatch watch = Stopwatch.StartNew();
            while (watch.ElapsedMilliseconds < timeoutMs)
            {
                try
                {
                    using (EventWaitHandle handle = EventWaitHandle.OpenExisting(name))
                    {
                        handle.Set();
                        return true;
                    }
                }
                catch (WaitHandleCannotBeOpenedException) { Thread.Sleep(50); }
                catch (UnauthorizedAccessException) { Thread.Sleep(50); }
                catch (IOException) { Thread.Sleep(50); }
            }
            return false;
        }

        public bool WaitForPrimaryExit(int timeoutMs)
        {
            Stopwatch watch = Stopwatch.StartNew();
            while (watch.ElapsedMilliseconds < timeoutMs)
            {
                try
                {
                    bool createdNew;
                    using (Mutex probe = new Mutex(true, MutexName, out createdNew))
                    {
                        if (createdNew)
                        {
                            try { probe.ReleaseMutex(); } catch { }
                            return true;
                        }
                    }
                }
                catch (AbandonedMutexException) { return true; }
                catch (UnauthorizedAccessException) { }
                Thread.Sleep(100);
            }
            return false;
        }

        public void Dispose()
        {
            if (ShowEvent != null) { ShowEvent.Dispose(); ShowEvent = null; }
            if (QuitEvent != null) { QuitEvent.Dispose(); QuitEvent = null; }
            if (_mutex != null)
            {
                try { _mutex.ReleaseMutex(); } catch { }
                try { _mutex.Dispose(); } catch { }
                _mutex = null;
            }
        }
    }

    internal sealed class HealthResult
    {
        public string State = "Error";
        public string Version = "";
        public string Detail = "";
    }

    internal sealed class SessionLog : IDisposable
    {
        private readonly object _gate = new object();
        private StreamWriter _writer;
        private readonly string _path;

        public SessionLog(string path)
        {
            _path = path;
            string directory = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            FileStream stream = new FileStream(path, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
            _writer = new StreamWriter(stream, new UTF8Encoding(false));
            _writer.AutoFlush = true;
        }

        public void Write(string message)
        {
            lock (_gate)
            {
                if (_writer == null) return;
                try
                {
                    _writer.WriteLine(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) + " " + message);
                }
                catch { }
            }
        }

        public void Dispose()
        {
            lock (_gate)
            {
                if (_writer != null)
                {
                    try { _writer.Dispose(); } catch { }
                    _writer = null;
                }
            }
        }
    }

    internal static class Program
    {
        [DllImport("kernel32.dll")]
        private static extern bool AttachConsole(int processId);

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Options options = Options.Parse(args);
            if (options.ShowVersion)
            {
                AttachConsole(-1);
                Console.WriteLine("PostHub " + BuildInfo.Version);
                return 0;
            }
            if (options.Help)
            {
                AttachConsole(-1);
                Console.WriteLine("PostHub " + BuildInfo.Version);
                Console.WriteLine("  --background     Start in the notification area without opening the window");
                Console.WriteLine("  --no-webview     Use the default browser instead of the embedded window");
                Console.WriteLine("  --no-browser     Do not open any window (used by scripts and tests)");
                Console.WriteLine("  --quit           Ask the running PostHub app to exit and wait for it");
                Console.WriteLine("  --instance NAME  Use a separate single-instance and notification slot");
                Console.WriteLine("  --version        Print the version");
                return 0;
            }
            try
            {
                using (InstanceScope scope = InstanceScope.TryAcquire(options))
                {
                    if (!scope.Primary)
                    {
                        if (options.Quit)
                        {
                            bool signaled = InstanceScope.SignalEvent(scope.QuitEventName, 4000);
                            bool exited = scope.WaitForPrimaryExit(20000);
                            return signaled && exited ? 0 : 1;
                        }
                        if (!options.Background) InstanceScope.SignalEvent(scope.ShowEventName, 4000);
                        return 0;
                    }
                    if (options.Quit) return 0;
                    using (PostHubContext context = new PostHubContext(options, scope))
                    {
                        Application.Run(context);
                        return 0;
                    }
                }
            }
            catch (AppException ex)
            {
                if (!options.Background)
                {
                    MessageBox.Show(ex.Message + "\n\n" + Texts.T("配置与日志目录：", "Configuration and logs: ") + ResolveConfigDirectory(),
                        "PostHub", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                else
                {
                    try
                    {
                        string dir = ResolveConfigDirectory();
                        Directory.CreateDirectory(dir);
                        using (SessionLog log = new SessionLog(Path.Combine(dir, "app.log")))
                            log.Write("Startup failed: " + ex.Message);
                    }
                    catch { }
                }
                return 1;
            }
            catch (Exception ex)
            {
                try
                {
                    string dir = ResolveConfigDirectory();
                    Directory.CreateDirectory(dir);
                    using (SessionLog log = new SessionLog(Path.Combine(dir, "app.log")))
                        log.Write("Fatal error: " + ex);
                }
                catch { }
                if (!options.Background)
                {
                    MessageBox.Show(Texts.T("PostHub 启动失败：", "PostHub could not start: ") + ex.Message + "\n\n" +
                        Texts.T("配置与日志目录：", "Configuration and logs: ") + ResolveConfigDirectory(),
                        "PostHub", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
            }
        }

        public static string ResolveConfigDirectory()
        {
            string configured = Environment.GetEnvironmentVariable("POSTHUB_CONFIG_DIR");
            if (!string.IsNullOrWhiteSpace(configured)) return Path.GetFullPath(configured);
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            if (string.IsNullOrEmpty(appData)) appData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "AppData", "Roaming");
            return Path.Combine(appData, "PostHub");
        }
    }

    internal sealed class PostHubContext : ApplicationContext
    {
        private readonly Options _options;
        private readonly InstanceScope _scope;
        private readonly Control _dispatcher;
        private readonly string _appRoot;
        private readonly string _exePath;
        private readonly string _configDir;
        private readonly string _webViewDataDir;
        private readonly string _nodeExe;
        private readonly string _serverScript;
        private readonly int _port;
        private readonly string _dataDir;
        private readonly string _url;
        private readonly SessionLog _log;
        private SessionLog _serverLog;
        private readonly string _serverLogPath;
        private readonly string _appLogPath;
        private Process _serverProcess;
        private StreamWriter _serverInput;
        private bool _ownsServer;
        private bool _stoppingServer;
        private bool _exiting;
        private bool _disposed;
        private bool _browserMode;
        private bool _studioBusy;
        private bool _closingToFallback;
        private bool _balloonShown;
        private NotifyIcon _tray;
        private ContextMenuStrip _menu;
        private ToolStripMenuItem _autostartItem;
        private Icon _appIcon;
        private bool _ownsIcon;
        private Form _form;
        private WebView2 _webView;
        private readonly ManualResetEvent _exitWait = new ManualResetEvent(false);
        private readonly List<Thread> _threads = new List<Thread>();

        public PostHubContext(Options options, InstanceScope scope)
        {
            _options = options;
            _scope = scope;
            _appRoot = AppDomain.CurrentDomain.BaseDirectory;
            _exePath = Assembly.GetExecutingAssembly().Location;
            _configDir = Program.ResolveConfigDirectory();
            Directory.CreateDirectory(_configDir);
            _appLogPath = Path.Combine(_configDir, "app.log");
            _serverLogPath = Path.Combine(_configDir, "server.log");
            RotateIfNeeded(_appLogPath, 2 * 1024 * 1024);
            _log = new SessionLog(_appLogPath);
            _dispatcher = new Control();
            _dispatcher.CreateControl();
            try
            {
                Dictionary<string, string> envFile = ReadEnvFile(Path.Combine(_configDir, ".env"));
                WriteEnvExample();
                _port = ResolvePort(envFile);
                _dataDir = ResolveDataDir(envFile);
                _url = "http://127.0.0.1:" + _port.ToString(CultureInfo.InvariantCulture);
                _nodeExe = Path.Combine(_appRoot, "runtime", "node.exe");
                _serverScript = Path.Combine(_appRoot, "runtime", "server", "index.mjs");
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                _webViewDataDir = Path.Combine(string.IsNullOrEmpty(localAppData) ? _configDir : localAppData, "PostHub", "WebView2");
                _log.Write("PostHub " + BuildInfo.Version + " starting. config=" + _configDir + " port=" + _port);
                EnsureServer();
                CreateTray();
                StartEventThreads();
                if (!_options.Background)
                {
                    PostUi(new Action(StartStudio));
                }
                else if (_options.NoWebView)
                {
                    _browserMode = true;
                }
                _log.Write("Startup complete.");
            }
            catch
            {
                StopOwnedServer();
                DisposeTray();
                if (_log != null) _log.Dispose();
                if (_dispatcher != null && !_dispatcher.IsDisposed) _dispatcher.Dispose();
                throw;
            }
        }

        private static void RotateIfNeeded(string path, long limit)
        {
            try
            {
                FileInfo info = new FileInfo(path);
                if (!info.Exists || info.Length <= limit) return;
                string old = path + ".old";
                if (File.Exists(old)) File.Delete(old);
                File.Move(path, old);
            }
            catch { }
        }

        private void WriteEnvExample()
        {
            try
            {
                string path = Path.Combine(_configDir, ".env.example");
                if (File.Exists(path)) return;
                string[] lines = new string[]
                {
                    "# Optional settings for the PostHub Windows app. Rename to .env and restart PostHub.",
                    "# Values already set in the Windows environment take precedence.",
                    "# POSTHUB_PORT=4783",
                    "# POSTHUB_DATA_DIR=C:\\Users\\you\\.posthub",
                    "# POSTHUB_CHROME_MCP=C:\\path\\to\\huashu-chrome\\src\\cli.js",
                    "# POSTHUB_INBOX=C:\\Users\\you\\.posthub\\inbox",
                    ""
                };
                File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(false));
            }
            catch { }
        }

        private static Dictionary<string, string> ReadEnvFile(string path)
        {
            Dictionary<string, string> values = new Dictionary<string, string>(StringComparer.Ordinal);
            try
            {
                if (!File.Exists(path)) return values;
                foreach (string raw in File.ReadAllLines(path))
                {
                    string line = raw.Trim();
                    if (line.Length == 0 || line.StartsWith("#")) continue;
                    if (line.StartsWith("export ")) line = line.Substring(7).TrimStart();
                    int equals = line.IndexOf('=');
                    if (equals <= 0) continue;
                    string key = line.Substring(0, equals).Trim();
                    string value = line.Substring(equals + 1).Trim();
                    if (value.Length >= 2)
                    {
                        char first = value[0];
                        char last = value[value.Length - 1];
                        if ((first == '"' && last == '"') || (first == '\'' && last == '\''))
                            value = value.Substring(1, value.Length - 2);
                    }
                    if (key.Length > 0) values[key] = value;
                }
            }
            catch { }
            return values;
        }

        private int ResolvePort(Dictionary<string, string> envFile)
        {
            string raw = Environment.GetEnvironmentVariable("POSTHUB_PORT");
            if (string.IsNullOrWhiteSpace(raw))
            {
                string fromFile;
                if (envFile.TryGetValue("POSTHUB_PORT", out fromFile)) raw = fromFile;
            }
            if (string.IsNullOrWhiteSpace(raw)) raw = "4783";
            int port;
            if (!int.TryParse(raw.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out port) || port < 1 || port > 65535)
                throw new AppException(Texts.T("配置文件中的 POSTHUB_PORT 无效：", "Invalid POSTHUB_PORT in configuration: ") + raw);
            return port;
        }

        private string ResolveDataDir(Dictionary<string, string> envFile)
        {
            string value = Environment.GetEnvironmentVariable("POSTHUB_DATA_DIR");
            if (string.IsNullOrWhiteSpace(value))
            {
                string fromFile;
                if (envFile.TryGetValue("POSTHUB_DATA_DIR", out fromFile)) value = fromFile;
            }
            return string.IsNullOrWhiteSpace(value) ? null : value;
        }

        private static HealthResult Probe(int port)
        {
            HealthResult result = new HealthResult();
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port.ToString(CultureInfo.InvariantCulture) + "/api/health");
                request.Method = "GET";
                request.Timeout = 1500;
                request.ReadWriteTimeout = 1500;
                request.Proxy = null;
                request.KeepAlive = false;
                request.AllowAutoRedirect = false;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                {
                    if (response.StatusCode != HttpStatusCode.OK)
                    {
                        result.State = "Other";
                        result.Detail = "HTTP " + (int)response.StatusCode;
                        return result;
                    }
                    string body;
                    using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                        body = reader.ReadToEnd();
                    try
                    {
                        JavaScriptSerializer serializer = new JavaScriptSerializer();
                        Dictionary<string, object> json = serializer.Deserialize<Dictionary<string, object>>(body);
                        object appValue;
                        if (json != null && json.TryGetValue("app", out appValue) && Convert.ToString(appValue, CultureInfo.InvariantCulture) == "PostHub")
                        {
                            result.State = "PostHub";
                            object versionValue;
                            if (json.TryGetValue("version", out versionValue) && versionValue != null)
                                result.Version = Convert.ToString(versionValue, CultureInfo.InvariantCulture);
                            return result;
                        }
                    }
                    catch { }
                    result.State = "Other";
                    result.Detail = "Unexpected health response";
                    return result;
                }
            }
            catch (WebException ex)
            {
                if (ex.Response != null)
                {
                    result.State = "Other";
                    result.Detail = "HTTP error";
                    return result;
                }
                // Some Windows network filters silently drop packets to closed loopback
                // ports instead of returning RST. Treat a timed-out probe as "no service";
                // if another program really owns the port, the bundled server reports
                // that bind failure immediately with its own log output.
                if (ex.Status == WebExceptionStatus.ConnectFailure || ex.Status == WebExceptionStatus.Timeout)
                {
                    result.State = "Down";
                    return result;
                }
                result.State = "Error";
                result.Detail = ex.Message;
                return result;
            }
            catch (Exception ex)
            {
                result.State = "Error";
                result.Detail = ex.Message;
                return result;
            }
        }

        private void EnsureServer()
        {
            HealthResult health = Probe(_port);
            if (health.State == "PostHub")
            {
                if (health.Version == BuildInfo.Version)
                {
                    _log.Write("Reusing an existing PostHub " + health.Version + " service on port " + _port + ".");
                    return;
                }
                throw new AppException(Texts.T(
                    "端口 " + _port + " 上已有一个 PostHub " + (string.IsNullOrEmpty(health.Version) ? "（未知版本）" : health.Version) +
                    " 服务在运行，但本应用是 " + BuildInfo.Version + "。请先退出旧服务，再打开 PostHub。",
                    "PostHub " + (string.IsNullOrEmpty(health.Version) ? "(unknown version)" : health.Version) + " is running on port " + _port +
                    ", but this app is version " + BuildInfo.Version + ". Quit the older service before opening PostHub."));
            }
            if (health.State != "Down")
            {
                throw new AppException(Texts.T(
                    "无法使用端口 " + _port + "（" + health.Detail + "）。请关闭占用该端口的程序，或在配置目录的 .env 中更换 POSTHUB_PORT。",
                    "Port " + _port + " is unavailable (" + health.Detail + "). Close the program using it, or change POSTHUB_PORT in .env in the configuration folder."));
            }
            StartOwnedServer();
        }

        private void StartOwnedServer()
        {
            if (!File.Exists(_nodeExe) || !File.Exists(_serverScript) || !File.Exists(Path.Combine(_appRoot, "runtime", "dist", "index.html")))
                throw new AppException(Texts.T("安装不完整：找不到内置的 Node.js 运行时或服务文件。请重新安装 PostHub。",
                    "The installation is incomplete: the bundled Node.js runtime or server files are missing. Reinstall PostHub."));
            RotateIfNeeded(_serverLogPath, 2 * 1024 * 1024);
            _serverLog = new SessionLog(_serverLogPath);
            ProcessStartInfo info = new ProcessStartInfo();
            info.FileName = _nodeExe;
            info.Arguments = QuoteArgument(_serverScript);
            info.WorkingDirectory = _configDir;
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardInput = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.StandardOutputEncoding = Encoding.UTF8;
            info.StandardErrorEncoding = Encoding.UTF8;
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            info.EnvironmentVariables.Remove("NODE_PATH");
            info.EnvironmentVariables["POSTHUB_PORT"] = _port.ToString(CultureInfo.InvariantCulture);
            info.EnvironmentVariables["POSTHUB_STDIN_CONTROL"] = "1";
            if (!string.IsNullOrEmpty(_dataDir)) info.EnvironmentVariables["POSTHUB_DATA_DIR"] = _dataDir;
            Process process = new Process();
            process.StartInfo = info;
            process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                if (e.Data != null && _serverLog != null) _serverLog.Write(e.Data);
            };
            process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                if (e.Data != null && _serverLog != null) _serverLog.Write(e.Data);
            };
            process.EnableRaisingEvents = true;
            process.Exited += OnServerExited;
            try
            {
                process.Start();
            }
            catch (Exception ex)
            {
                process.Dispose();
                throw new AppException(Texts.T("无法启动内置服务：", "Could not start the bundled service: ") + ex.Message);
            }
            _serverProcess = process;
            _ownsServer = true;
            _serverInput = process.StandardInput;
            _serverInput.AutoFlush = true;
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            _log.Write("Started bundled server process " + process.Id + ".");
            Stopwatch watch = Stopwatch.StartNew();
            while (watch.ElapsedMilliseconds < 25000)
            {
                if (process.HasExited)
                    throw new AppException(Texts.T("PostHub 服务启动失败", "The PostHub service failed to start") + " (exit " + process.ExitCode + ").\n\n" + ServerLogTail());
                HealthResult health = Probe(_port);
                if (health.State == "PostHub")
                {
                    if (health.Version == BuildInfo.Version)
                    {
                        _log.Write("Bundled service is ready.");
                        return;
                    }
                    throw new AppException(Texts.T("内置服务版本与当前应用不一致（", "The bundled service reports a different version (") + health.Version + ").");
                }
                Thread.Sleep(150);
            }
            throw new AppException(Texts.T("PostHub 服务未在 25 秒内就绪。\n\n", "The PostHub service did not become ready within 25 seconds.\n\n") + ServerLogTail());
        }

        private static string QuoteArgument(string value)
        {
            return "\"" + value.Replace("\"", "\\\"") + "\"";
        }

        private string ServerLogTail()
        {
            try
            {
                if (!File.Exists(_serverLogPath)) return "(server.log not found)";
                using (FileStream stream = new FileStream(_serverLogPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string text = reader.ReadToEnd();
                    if (text.Length > 3000) text = text.Substring(text.Length - 3000);
                    return text.Trim();
                }
            }
            catch (Exception ex) { return "(could not read server.log: " + ex.Message + ")"; }
        }

        private void OnServerExited(object sender, EventArgs e)
        {
            if (_stoppingServer || _exiting) return;
            int code = -1;
            try { if (sender is Process) code = ((Process)sender).ExitCode; } catch { }
            if (_log != null) _log.Write("Server process exited unexpectedly with code " + code + ".");
            PostUi(delegate
            {
                if (_exiting || _tray == null) return;
                _tray.ShowBalloonTip(5000, "PostHub",
                    Texts.T("后台服务已退出。请从托盘菜单退出 PostHub 后重新打开。", "The background service stopped. Quit PostHub from the tray menu and open it again."),
                    ToolTipIcon.Error);
            });
        }

        private void StopOwnedServer()
        {
            if (!_ownsServer || _serverProcess == null) return;
            _stoppingServer = true;
            try
            {
                if (_serverInput != null)
                {
                    try { _serverInput.WriteLine("shutdown"); _serverInput.Flush(); } catch { }
                    try { _serverInput.Close(); } catch { }
                    _serverInput = null;
                }
                try
                {
                    if (!_serverProcess.WaitForExit(12000))
                    {
                        _log.Write("Server did not stop within 12 seconds; terminating it.");
                        _serverProcess.Kill();
                        _serverProcess.WaitForExit(3000);
                    }
                }
                catch { }
            }
            finally
            {
                try { _serverProcess.Dispose(); } catch { }
                _serverProcess = null;
                _ownsServer = false;
                if (_serverLog != null) { _serverLog.Dispose(); _serverLog = null; }
                _stoppingServer = false;
            }
        }

        private Icon LoadAppIcon()
        {
            try
            {
                using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("PostHub.ico"))
                {
                    if (stream != null)
                    {
                        _ownsIcon = true;
                        return new Icon(stream);
                    }
                }
            }
            catch { }
            return SystemIcons.Application;
        }

        private void CreateTray()
        {
            _appIcon = LoadAppIcon();
            _tray = new NotifyIcon();
            _tray.Icon = _appIcon;
            _tray.Text = "PostHub";
            _menu = new ContextMenuStrip();
            ToolStripMenuItem openItem = new ToolStripMenuItem(Texts.T("打开创作台", "Open Studio"));
            openItem.Font = new Font(openItem.Font, FontStyle.Bold);
            openItem.Click += delegate { StartStudio(); };
            ToolStripMenuItem browserItem = new ToolStripMenuItem(Texts.T("在浏览器中打开", "Open in Browser"));
            browserItem.Click += delegate { OpenInBrowser(); };
            ToolStripMenuItem folderItem = new ToolStripMenuItem(Texts.T("打开配置文件夹", "Open Configuration Folder"));
            folderItem.Click += delegate { OpenConfigurationFolder(); };
            _autostartItem = new ToolStripMenuItem(Texts.T("登录 Windows 时自动启动", "Start at Sign-in"));
            _autostartItem.CheckOnClick = false;
            _autostartItem.Click += delegate { ToggleAutoStart(); };
            ToolStripMenuItem updatesItem = new ToolStripMenuItem(Texts.T("检查更新", "Check for Updates"));
            updatesItem.Click += delegate { OpenExternal("https://github.com/FelixJiashengFu/PostHub/releases/latest"); };
            ToolStripMenuItem quitItem = new ToolStripMenuItem(Texts.T("退出 PostHub", "Quit PostHub"));
            quitItem.Click += delegate { Shutdown(); };
            _menu.Items.Add(openItem);
            _menu.Items.Add(browserItem);
            _menu.Items.Add(folderItem);
            _menu.Items.Add(new ToolStripSeparator());
            _menu.Items.Add(_autostartItem);
            _menu.Items.Add(updatesItem);
            _menu.Items.Add(new ToolStripSeparator());
            _menu.Items.Add(quitItem);
            _menu.Opening += delegate { _autostartItem.Checked = IsAutoStartEnabled(); };
            _tray.ContextMenuStrip = _menu;
            _tray.DoubleClick += delegate { StartStudio(); };
            _tray.BalloonTipClicked += delegate { StartStudio(); };
            _tray.Visible = true;
        }

        private void DisposeTray()
        {
            if (_tray != null)
            {
                try { _tray.Visible = false; } catch { }
                try { _tray.Dispose(); } catch { }
                _tray = null;
            }
            if (_menu != null)
            {
                try { _menu.Dispose(); } catch { }
                _menu = null;
            }
            if (_appIcon != null)
            {
                if (_ownsIcon) { try { _appIcon.Dispose(); } catch { } }
                _appIcon = null;
            }
        }

        private string AutoStartCommand()
        {
            return "\"" + _exePath + "\" --background";
        }

        private bool IsAutoStartEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", false))
                {
                    if (key == null) return false;
                    string value = key.GetValue("PostHub") as string;
                    if (string.IsNullOrEmpty(value)) return false;
                    return value.IndexOf(_exePath, StringComparison.OrdinalIgnoreCase) >= 0;
                }
            }
            catch { return false; }
        }

        private void ToggleAutoStart()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                {
                    if (key == null) return;
                    if (IsAutoStartEnabled())
                    {
                        key.DeleteValue("PostHub", false);
                        _log.Write("Start at sign-in disabled.");
                    }
                    else
                    {
                        key.SetValue("PostHub", AutoStartCommand(), RegistryValueKind.String);
                        _log.Write("Start at sign-in enabled.");
                    }
                }
            }
            catch (Exception ex)
            {
                _log.Write("Could not change start at sign-in: " + ex.Message);
                MessageBox.Show(Texts.T("无法更改开机自启设置：", "Could not change the start at sign-in setting: ") + ex.Message,
                    "PostHub", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void StartEventThreads()
        {
            Thread showThread = new Thread(delegate()
            {
                WaitHandle[] handles = new WaitHandle[] { _scope.ShowEvent, _exitWait };
                while (true)
                {
                    int index;
                    try { index = WaitHandle.WaitAny(handles); } catch { return; }
                    if (index == 1) return;
                    if (index == 0) PostUi(new Action(StartStudio));
                }
            });
            showThread.IsBackground = true;
            showThread.Name = "PostHub show listener";
            showThread.Start();
            Thread quitThread = new Thread(delegate()
            {
                WaitHandle[] handles = new WaitHandle[] { _scope.QuitEvent, _exitWait };
                while (true)
                {
                    int index;
                    try { index = WaitHandle.WaitAny(handles); } catch { return; }
                    if (index == 1) return;
                    if (index == 0) PostUi(new Action(Shutdown));
                }
            });
            quitThread.IsBackground = true;
            quitThread.Name = "PostHub quit listener";
            quitThread.Start();
            _threads.Add(showThread);
            _threads.Add(quitThread);
        }

        private void PostUi(Action action)
        {
            try
            {
                if (_dispatcher != null && !_dispatcher.IsDisposed && _dispatcher.IsHandleCreated)
                    _dispatcher.BeginInvoke(action);
            }
            catch (Exception ex)
            {
                if (_log != null) _log.Write("UI dispatch failed: " + ex.Message);
            }
        }

        private void OpenExternal(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
            }
            catch (Exception ex)
            {
                if (_log != null) _log.Write("Could not open browser: " + ex.Message);
            }
        }

        private void OpenInBrowser()
        {
            if (_options.NoBrowser) return;
            OpenExternal(_url);
        }

        private void OpenConfigurationFolder()
        {
            try { Process.Start(new ProcessStartInfo { FileName = _configDir, UseShellExecute = true }); }
            catch (Exception ex) { if (_log != null) _log.Write("Could not open configuration folder: " + ex.Message); }
        }

        private bool IsLocalUri(string value)
        {
            try
            {
                Uri uri = new Uri(value);
                return uri.Scheme == Uri.UriSchemeHttp && (uri.Host == "127.0.0.1" || uri.Host == "localhost") && uri.Port == _port;
            }
            catch { return false; }
        }

        private bool IsOAuthUri(string value)
        {
            try
            {
                Uri uri = new Uri(value);
                string host = uri.Host.ToLowerInvariant();
                return uri.Scheme == Uri.UriSchemeHttps && (host == "bsky.social" || host.EndsWith(".bsky.social")) && uri.AbsolutePath.StartsWith("/oauth/");
            }
            catch { return false; }
        }

        private void StartStudio()
        {
            if (_exiting) return;
            if (_options.NoWebView)
            {
                _browserMode = true;
                OpenInBrowser();
                return;
            }
            if (_browserMode)
            {
                OpenInBrowser();
                return;
            }
            if (_form != null && !_form.IsDisposed)
            {
                BringStudioToFront();
                return;
            }
            if (_studioBusy) return;
            _studioBusy = true;
            InitializeStudio();
        }

        private async void InitializeStudio()
        {
            try
            {
                string browserVersion;
                try
                {
                    browserVersion = CoreWebView2Environment.GetAvailableBrowserVersionString(null);
                }
                catch (Exception ex)
                {
                    if (_log != null) _log.Write("WebView2 runtime is unavailable: " + ex.Message);
                    EnterBrowserFallback();
                    return;
                }
                if (string.IsNullOrEmpty(browserVersion))
                {
                    if (_log != null) _log.Write("WebView2 runtime was not found.");
                    EnterBrowserFallback();
                    return;
                }
                if (!File.Exists(Path.Combine(_appRoot, "Microsoft.Web.WebView2.WinForms.dll")) ||
                    !File.Exists(Path.Combine(_appRoot, "WebView2Loader.dll")))
                {
                    if (_log != null) _log.Write("WebView2 support files are missing from the installation.");
                    EnterBrowserFallback();
                    return;
                }
                CreateStudioForm();
                _form.Show();
                CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, _webViewDataDir, null);
                if (_exiting) return;
                await _webView.EnsureCoreWebView2Async(environment);
                if (_exiting) return;
                SetupWebView();
                _webView.CoreWebView2.Navigate(_url);
                if (_log != null) _log.Write("Embedded WebView2 studio opened (runtime " + browserVersion + ").");
            }
            catch (Exception ex)
            {
                if (_log != null) _log.Write("WebView2 initialization failed: " + ex.Message);
                CloseStudioForm();
                if (!_exiting) EnterBrowserFallback();
            }
            finally
            {
                _studioBusy = false;
            }
        }

        private void CreateStudioForm()
        {
            Form form = new Form();
            form.Text = "PostHub";
            form.Icon = _appIcon != null ? _appIcon : SystemIcons.Application;
            form.Size = new Size(1280, 860);
            form.MinimumSize = new Size(900, 600);
            form.StartPosition = FormStartPosition.CenterScreen;
            form.BackColor = Color.FromArgb(20, 20, 24);
            form.ShowInTaskbar = true;
            form.FormClosing += OnFormClosing;
            WebView2 view = new WebView2();
            view.Dock = DockStyle.Fill;
            form.Controls.Add(view);
            _form = form;
            _webView = view;
        }

        private void SetupWebView()
        {
            CoreWebView2 core = _webView.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.IsZoomControlEnabled = true;
            core.NavigationStarting += OnNavigationStarting;
            core.NewWindowRequested += OnNewWindowRequested;
            core.DocumentTitleChanged += delegate
            {
                try
                {
                    string title = core.DocumentTitle;
                    if (_form != null && !_form.IsDisposed) _form.Text = string.IsNullOrWhiteSpace(title) ? "PostHub" : title;
                }
                catch { }
            };
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e)
            {
                if (!e.IsSuccess && _log != null) _log.Write("WebView2 navigation failed: " + e.WebErrorStatus);
            };
        }

        private void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            string uri = e.Uri;
            if (string.IsNullOrEmpty(uri)) return;
            if (uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return;
            if (IsLocalUri(uri) || IsOAuthUri(uri)) return;
            e.Cancel = true;
            OpenExternal(uri);
        }

        private void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            string uri = e.Uri;
            if (string.IsNullOrEmpty(uri)) return;
            if ((IsLocalUri(uri) || IsOAuthUri(uri)) && _webView != null && _webView.CoreWebView2 != null)
            {
                _webView.CoreWebView2.Navigate(uri);
                return;
            }
            if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                OpenExternal(uri);
        }

        private void BringStudioToFront()
        {
            if (_form == null || _form.IsDisposed) return;
            _form.ShowInTaskbar = true;
            if (!_form.Visible) _form.Show();
            if (_form.WindowState == FormWindowState.Minimized) _form.WindowState = FormWindowState.Normal;
            _form.Activate();
            _form.BringToFront();
            if (_webView != null) _webView.Focus();
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (_exiting || _closingToFallback) return;
            e.Cancel = true;
            if (_form != null)
            {
                _form.Hide();
                _form.ShowInTaskbar = false;
            }
            if (!_balloonShown && _tray != null)
            {
                _balloonShown = true;
                _tray.ShowBalloonTip(3000, "PostHub",
                    Texts.T("PostHub 仍在后台运行，定时发布不受影响。右键托盘图标可以退出。",
                        "PostHub is still running in the background; scheduled posts continue. Right-click the tray icon to quit."),
                    ToolTipIcon.Info);
            }
        }

        private void CloseStudioForm()
        {
            if (_form == null) return;
            _closingToFallback = true;
            try
            {
                if (!_form.IsDisposed) _form.Close();
                _form.Dispose();
            }
            catch { }
            _closingToFallback = false;
            _form = null;
            _webView = null;
        }

        private void EnterBrowserFallback()
        {
            _browserMode = true;
            if (!_options.NoBrowser) OpenInBrowser();
            if (_tray != null)
            {
                _tray.ShowBalloonTip(5000, "PostHub",
                    Texts.T("无法打开内嵌窗口，已在默认浏览器中打开创作台。", "The embedded window is unavailable, so the studio opened in your default browser."),
                    ToolTipIcon.Warning);
            }
        }

        public void Shutdown()
        {
            if (_exiting) return;
            _exiting = true;
            if (_log != null) _log.Write("Quit requested.");
            try { if (_tray != null) _tray.Visible = false; } catch { }
            try
            {
                if (_form != null && !_form.IsDisposed) _form.Close();
            }
            catch { }
            _exitWait.Set();
            ExitThread();
        }

        protected override void Dispose(bool disposing)
        {
            if (!_disposed)
            {
                _disposed = true;
                _exiting = true;
                try { _exitWait.Set(); } catch { }
                if (_threads.Count > 0)
                {
                    foreach (Thread thread in _threads) { try { thread.Join(300); } catch { } }
                    _threads.Clear();
                }
                StopOwnedServer();
                DisposeTray();
                if (_form != null)
                {
                    _closingToFallback = true;
                    try { if (!_form.IsDisposed) _form.Close(); } catch { }
                    try { _form.Dispose(); } catch { }
                    _form = null;
                    _webView = null;
                }
                if (_log != null)
                {
                    _log.Write("PostHub stopped.");
                    _log.Dispose();
                }
                if (_dispatcher != null && !_dispatcher.IsDisposed) _dispatcher.Dispose();
                try { _exitWait.Dispose(); } catch { }
            }
            base.Dispose(disposing);
        }
    }
}
