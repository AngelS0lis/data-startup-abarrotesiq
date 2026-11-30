using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AbarrotesIQNative
{
    public sealed class MainForm : Form
    {
        private readonly WebView2 webView;
        private readonly string bundledDist;
        private readonly string localDataRoot;
        private readonly string dbFilePath;
        private CoreWebView2Environment webEnv;
        private static readonly object DbLock = new object();

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private void ApplyTitleBarTheme(bool isDark)
        {
            try
            {
                if (!IsHandleCreated) return;
                int useDark = isDark ? 1 : 0;
                // DWMWA_USE_IMMERSIVE_DARK_MODE: 20 (Win11 / Win10 20H1+), 19 (older Win10)
                if (DwmSetWindowAttribute(Handle, 20, ref useDark, sizeof(int)) != 0)
                {
                    DwmSetWindowAttribute(Handle, 19, ref useDark, sizeof(int));
                }
                BackColor = isDark ? Color.FromArgb(15, 23, 42) : Color.FromArgb(241, 245, 249);
            }
            catch { }
        }

        public MainForm()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            bundledDist = Path.Combine(exeDir, "dist");
            localDataRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "AbarrotesIQ"
            );
            Directory.CreateDirectory(localDataRoot);
            dbFilePath = Path.Combine(localDataRoot, "base_local_pos.json");

            Text = "Abarrotes IQ";
            Width = 1366;
            Height = 840;
            MinimumSize = new Size(1024, 680);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;
            BackColor = Color.FromArgb(15, 23, 42);

            string iconPath = Path.Combine(exeDir, "icon.ico");
            if (File.Exists(iconPath))
            {
                try { Icon = new Icon(iconPath); } catch { }
            }

            webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(15, 23, 42)
            };
            Controls.Add(webView);

            Load += async (s, e) => await InitializeNativeSurfaceAsync();
            HandleCreated += (s, e) => ApplyTitleBarTheme(true);
        }

        private async System.Threading.Tasks.Task InitializeNativeSurfaceAsync()
        {
            try
            {
                string userDataDir = Path.Combine(localDataRoot, "NativeAppRuntime");
                Directory.CreateDirectory(userDataDir);

                webEnv = await CoreWebView2Environment.CreateAsync(null, userDataDir);
                await webView.EnsureCoreWebView2Async(webEnv);

                CoreWebView2 core = webView.CoreWebView2;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;

                core.WebMessageReceived += (sender, args) =>
                {
                    try
                    {
                        string msg = args.WebMessageAsJson ?? "";
                        if (msg.Contains("THEME_DARK"))
                        {
                            BeginInvoke((Action)(() => ApplyTitleBarTheme(true)));
                        }
                        else if (msg.Contains("THEME_LIGHT"))
                        {
                            BeginInvoke((Action)(() => ApplyTitleBarTheme(false)));
                        }
                    }
                    catch { }
                };

                // Mapear archivos locales instalados como dominio interno seguro (sin puertos, sin navegador, 100% offline)
                core.SetVirtualHostNameToFolderMapping(
                    "abarrotesiq.app",
                    bundledDist,
                    CoreWebView2HostResourceAccessKind.Allow
                );

                // Interceptar lectura/escritura de la Base de Datos Local en disco duro (%LOCALAPPDATA%\AbarrotesIQ\base_local_pos.json)
                core.AddWebResourceRequestedFilter(
                    "https://abarrotesiq.app/__native_db__*",
                    CoreWebView2WebResourceContext.All
                );
                core.WebResourceRequested += OnNativeDbRequested;

                // Abrir enlaces externos (ej. tickets por WhatsApp) fuera de la ventana de la app
                core.NewWindowRequested += (sender, args) =>
                {
                    if (args.Uri != null && (
                        args.Uri.StartsWith("https://wa.me") ||
                        args.Uri.StartsWith("mailto:") ||
                        args.Uri.StartsWith("tel:")))
                    {
                        args.Handled = true;
                        try
                        {
                            Process.Start(new ProcessStartInfo(args.Uri) { UseShellExecute = true });
                        }
                        catch { }
                    }
                };

                webView.Source = new Uri("https://abarrotesiq.app/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Error al inicializar el motor nativo de Abarrotes IQ:\n" + ex.Message,
                    "Abarrotes IQ",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
        }

        private void OnNativeDbRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            try
            {
                string method = (e.Request.Method ?? "GET").ToUpperInvariant();
                if (method == "GET")
                {
                    byte[] bytes = null;
                    lock (DbLock)
                    {
                        if (File.Exists(dbFilePath))
                        {
                            bytes = File.ReadAllBytes(dbFilePath);
                        }
                    }

                    if (bytes == null || bytes.Length == 0)
                    {
                        MemoryStream emptyStream = new MemoryStream(Encoding.UTF8.GetBytes("{}"));
                        e.Response = webEnv.CreateWebResourceResponse(
                            emptyStream,
                            404,
                            "Not Found",
                            "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store"
                        );
                    }
                    else
                    {
                        MemoryStream dataStream = new MemoryStream(bytes);
                        e.Response = webEnv.CreateWebResourceResponse(
                            dataStream,
                            200,
                            "OK",
                            "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store"
                        );
                    }
                    return;
                }

                if (method == "POST" && e.Request.Content != null)
                {
                    using (MemoryStream ms = new MemoryStream())
                    {
                        e.Request.Content.CopyTo(ms);
                        byte[] body = ms.ToArray();
                        if (body.Length > 0)
                        {
                            lock (DbLock)
                            {
                                string tmp = dbFilePath + ".tmp";
                                File.WriteAllBytes(tmp, body);
                                if (File.Exists(dbFilePath))
                                {
                                    File.Delete(dbFilePath);
                                }
                                File.Move(tmp, dbFilePath);
                            }
                        }
                    }

                    MemoryStream okStream = new MemoryStream(Encoding.UTF8.GetBytes("{\"ok\":true}"));
                    e.Response = webEnv.CreateWebResourceResponse(
                        okStream,
                        200,
                        "OK",
                        "Content-Type: application/json; charset=utf-8"
                    );
                    return;
                }
            }
            catch { }
        }
    }

    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [STAThread]
        private static void Main()
        {
            try { SetProcessDPIAware(); } catch { }

            bool createdNew;
            using (Mutex mutex = new Mutex(true, "Local\\AbarrotesIQ_NativeWin32App_Mutex", out createdNew))
            {
                if (!createdNew)
                {
                    // Si ya está abierta la app, enfocar su ventana existente como WhatsApp / Steam
                    Process current = Process.GetCurrentProcess();
                    foreach (Process proc in Process.GetProcessesByName(current.ProcessName))
                    {
                        if (proc.Id != current.Id && proc.MainWindowHandle != IntPtr.Zero)
                        {
                            ShowWindow(proc.MainWindowHandle, 9); // SW_RESTORE
                            SetForegroundWindow(proc.MainWindowHandle);
                            break;
                        }
                    }
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm());
            }
        }
    }
}
