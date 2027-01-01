// Notes: a small desktop notes app. This file is the Windows side: windows, always-on-top,
// tray icon, hotkey and saving to disk. Everything you see is drawn by ui\ in WebView2.
// Written for the C# 5 compiler that ships with Windows (see build.ps1).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Notes")]
[assembly: System.Reflection.AssemblyProduct("Notes")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

namespace NotesApp
{
    static class Native
    {
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
        [StructLayout(LayoutKind.Sequential)] public struct MARGINS { public int L, R, T, B; }
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
        [DllImport("dwmapi.dll")] public static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref MARGINS m);
        [DllImport("user32.dll")] public static extern bool ReleaseCapture();
        [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
        [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int i, uint dpi);
        [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
        [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);

        public static void Dwm(IntPtr h, int attr, int v) { try { DwmSetWindowAttribute(h, attr, ref v, 4); } catch { } }
    }

    static class Program
    {
        public static string Root, Data, Ui, DevPort;
        public static bool Startup;

        [STAThread]
        static void Main(string[] args)
        {
            Root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            Ui = Path.Combine(Root, "ui");
            Data = Path.Combine(Root, "data");
            string signal = "show";
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--data" && i + 1 < args.Length) Data = Path.GetFullPath(args[++i]);
                else if (args[i] == "--dev" && i + 1 < args.Length) DevPort = args[++i];
                else if (args[i] == "--startup") { Startup = true; signal = "none"; }
                else if (args[i] == "--new") signal = "new";
                else if (args[i] == "--sticky") signal = "sticky";
                else if (args[i] == "--quit") signal = "quit";
                else if (args[i] == "--autostart-on") signal = "autostart";
            }
            string key = "NotesApp-" + Regex.Replace(Data.ToLowerInvariant(), "[^a-z0-9]", "_");
            string[] names = { "show", "new", "sticky", "quit", "autostart" };
            bool first;
            using (var mutex = new Mutex(true, "Local\\" + key, out first))
            {
                var events = names.Select(n => new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\" + key + "-" + n)).ToArray();
                if (!first)
                {
                    Native.AllowSetForegroundWindow(-1);
                    int k = Array.IndexOf(names, signal);
                    if (k >= 0) events[k].Set();
                    return;
                }
                if (signal == "quit") return;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new App(names, events, signal));
                GC.KeepAlive(mutex);
            }
        }
    }

    // ---------- disk ----------
    class Store
    {
        static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
        static readonly Regex IdOk = new Regex("^[a-z0-9-]{8,40}$");
        public readonly string NotesDir, MediaDir, BackupDir;
        readonly string settingsFile, windowsFile;
        public readonly Dictionary<string, string> Notes = new Dictionary<string, string>();
        public string Settings = "null";
        public readonly JavaScriptSerializer Js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 200 };

        public Store(string dir)
        {
            NotesDir = Path.Combine(dir, "notes"); MediaDir = Path.Combine(dir, "media"); BackupDir = Path.Combine(dir, "backups");
            settingsFile = Path.Combine(dir, "settings.json"); windowsFile = Path.Combine(dir, "windows.json");
            Directory.CreateDirectory(NotesDir); Directory.CreateDirectory(MediaDir); Directory.CreateDirectory(BackupDir);
            foreach (var f in Directory.GetFiles(NotesDir, "*.json"))
            {
                try
                {
                    string raw = File.ReadAllText(f, Utf8);
                    Js.DeserializeObject(raw); // a damaged file is skipped, never overwritten
                    Notes[Path.GetFileNameWithoutExtension(f)] = raw;
                }
                catch (Exception e) { App.Log("Skipped " + f + ": " + e.Message); }
            }
            try { if (File.Exists(settingsFile)) { string s = File.ReadAllText(settingsFile, Utf8); Js.DeserializeObject(s); Settings = s; } }
            catch (Exception e) { App.Log("Settings unreadable: " + e.Message); }
        }

        public static bool ValidId(string id) { return id != null && IdOk.IsMatch(id); }

        static void Write(string file, string text)
        {
            string tmp = file + ".tmp";
            using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write))
            {
                byte[] b = Utf8.GetBytes(text);
                fs.Write(b, 0, b.Length);
                fs.Flush(true);
            }
            if (File.Exists(file)) File.Replace(tmp, file, null); else File.Move(tmp, file);
        }

        public void SaveNote(string id, string raw) { Notes[id] = raw; Write(Path.Combine(NotesDir, id + ".json"), raw); }

        public void Purge(string id)
        {
            string raw;
            if (!Notes.TryGetValue(id, out raw)) return;
            Notes.Remove(id);
            string f = Path.Combine(NotesDir, id + ".json");
            if (File.Exists(f)) File.Delete(f);
            // remove pictures that only this note used
            foreach (Match m in Regex.Matches(raw, @"media\.example/([a-z0-9-]+\.[a-z]+)"))
            {
                string name = m.Groups[1].Value;
                if (Notes.Values.Any(n => n.Contains(name))) continue;
                string p = Path.Combine(MediaDir, name);
                if (File.Exists(p)) File.Delete(p);
            }
        }

        public void SaveSettings(string raw) { Settings = raw; Write(settingsFile, raw); }

        public string SaveMedia(string ext, string base64)
        {
            ext = (ext ?? "").ToLowerInvariant();
            if (!new[] { "png", "jpg", "jpeg", "gif", "webp" }.Contains(ext)) throw new Exception("Picture type not supported");
            string name = Guid.NewGuid().ToString("n") + "." + ext;
            File.WriteAllBytes(Path.Combine(MediaDir, name), Convert.FromBase64String(base64));
            return name;
        }

        public Dictionary<string, object> LoadWindows()
        {
            try { if (File.Exists(windowsFile)) return Js.Deserialize<Dictionary<string, object>>(File.ReadAllText(windowsFile, Utf8)); }
            catch (Exception e) { App.Log("Window positions unreadable: " + e.Message); }
            return new Dictionary<string, object>();
        }
        public void SaveWindows(object o) { Write(windowsFile, Js.Serialize(o)); }

        // one zip a day, last 14 kept
        public void Backup()
        {
            try
            {
                string zip = Path.Combine(BackupDir, "notes-" + DateTime.Now.ToString("yyyy-MM-dd") + ".zip");
                if (!File.Exists(zip) && Directory.GetFiles(NotesDir, "*.json").Length > 0)
                    ZipFile.CreateFromDirectory(NotesDir, zip);
                foreach (var old in Directory.GetFiles(BackupDir, "notes-*.zip").OrderByDescending(x => x).Skip(14)) File.Delete(old);
            }
            catch (Exception e) { App.Log("Backup: " + e.Message); }
        }
    }

    // ---------- the app ----------
    class App : ApplicationContext
    {
        public readonly Store Store;
        public CoreWebView2Environment Env;
        public NoteWindow Main;
        public readonly Dictionary<string, NoteWindow> Stickies = new Dictionary<string, NoteWindow>();
        public string Theme = "auto", Hotkey = "";
        readonly HotkeyWindow hot;
        readonly NotifyIcon tray;
        readonly System.Windows.Forms.Timer saveTimer = new System.Windows.Forms.Timer { Interval = 400 };
        readonly Control ui = new Control();
        Dictionary<string, object> saved;
        ToolStripMenuItem miTop, miAuto;
        public bool Quitting;
        string pending;

        // display scaling times the "Text size" setting in Windows, which the page also follows
        public static double Scale
        {
            get
            {
                double text = 100;
                try { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Accessibility")) if (k != null) text = Convert.ToDouble(k.GetValue("TextScaleFactor", 100)); } catch { }
                return Native.GetDpiForSystem() / 96.0 * Math.Max(100, Math.Min(225, text)) / 100;
            }
        }

        public static void Log(string s)
        {
            try
            {
                Directory.CreateDirectory(Program.Data);
                string f = Path.Combine(Program.Data, "log.txt");
                if (File.Exists(f) && new FileInfo(f).Length > 500000) File.Delete(f);
                File.AppendAllText(f, DateTime.Now.ToString("s") + "  " + s + "\r\n");
            }
            catch { }
        }

        public App(string[] names, EventWaitHandle[] events, string signal)
        {
            Application.ThreadException += (s, e) => Log("UI error: " + e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Log("Crash: " + e.ExceptionObject);
            ui.CreateControl(); var force = ui.Handle;
            Store = new Store(Program.Data);
            Task.Run(() => Store.Backup());
            saved = Store.LoadWindows();
            Theme = Str(saved, "theme", "auto");
            saveTimer.Tick += (s, e) => { saveTimer.Stop(); SaveWindowsNow(); };

            hot = new HotkeyWindow(() => Toggle());
            Hotkey = hot.Register();

            tray = new NotifyIcon { Icon = new Icon(Path.Combine(Program.Root, "notes.ico"), SystemInformation.SmallIconSize), Text = "Notes", Visible = true };
            tray.ContextMenuStrip = BuildTrayMenu();
            tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowMain(); };

            var t = new Thread(() =>
            {
                while (true)
                {
                    int i = WaitHandle.WaitAny(events);
                    try { ui.BeginInvoke((Action)(() => OnSignal(names[i]))); } catch { return; }
                }
            });
            t.IsBackground = true; t.Start();
            SystemEvents.UserPreferenceChanged += OnPref;
            pending = signal;
            Start();
        }

        async void Start()
        {
            try
            {
                var opt = new CoreWebView2EnvironmentOptions();
                if (Program.DevPort != null) opt.AdditionalBrowserArguments = "--remote-debugging-port=" + Program.DevPort + " --remote-allow-origins=*";
                Env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "webview"), opt);
            }
            catch (Exception e)
            {
                Log("WebView2: " + e);
                MessageBox.Show("Notes could not start because the Microsoft Edge WebView2 runtime did not load.\n\n" + e.Message, "Notes");
                ExitThread(); return;
            }
            var m = Obj(saved, "main");
            Main = new NoteWindow(this, null, m);
            Main.ShowWhenReady = !(Program.Startup && m != null && !Bool(m, "visible", true));
            Main.FocusWhenReady = !Program.Startup; // at sign-in, appear without taking over the keyboard
            Main.Begin();
            object list;
            if (saved.TryGetValue("stickies", out list) && list is System.Collections.IEnumerable)
                foreach (var o in (System.Collections.IEnumerable)list)
                {
                    var d = o as Dictionary<string, object>;
                    string id = Str(d, "id", null);
                    if (id != null && Store.Notes.ContainsKey(id) && !IsDeleted(id)) OpenSticky(id, d, false);
                }
            if (pending != "show" && pending != "none") OnSignal(pending);
        }

        bool IsDeleted(string id)
        {
            var d = Store.Js.Deserialize<Dictionary<string, object>>(Store.Notes[id]);
            object v; return d.TryGetValue("deleted", out v) && v != null && Convert.ToDouble(v) != 0; // 0, or the time it was deleted
        }

        void OnSignal(string s)
        {
            if (s == "show") ShowMain();
            else if (s == "new") { ShowMain(); Main.Post("{\"evt\":\"new\"}"); }
            else if (s == "sticky") Main.Post("{\"evt\":\"newSticky\"}");
            else if (s == "autostart") { Autostart = true; Main.Post("{\"evt\":\"win\",\"autostart\":true}"); }
            else if (s == "quit") Quit();
        }

        public void ShowMain()
        {
            if (Main == null) return;
            foreach (var w in Stickies.Values)
                Native.SetWindowPos(w.Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); // raise, no focus
            Main.Reveal();
        }

        void Toggle()
        {
            if (Main == null) return;
            if (Main.Visible && Main.WindowState != FormWindowState.Minimized && Native.GetForegroundWindow() == Main.Handle) Main.HideSoft();
            else ShowMain();
        }

        public void OpenSticky(string id, Dictionary<string, object> bounds, bool focus)
        {
            NoteWindow w;
            if (Stickies.TryGetValue(id, out w)) { w.Reveal(); return; }
            w = new NoteWindow(this, id, bounds);
            w.FocusWhenReady = focus;
            Stickies[id] = w;
            w.Begin();
            PopChanged(); SaveWindowsSoon();
        }

        public void StickyClosed(string id) { Stickies.Remove(id); if (!Quitting) { PopChanged(); SaveWindowsSoon(); } }

        void PopChanged() { if (Main != null) Main.Post("{\"evt\":\"win\",\"popped\":" + Store.Js.Serialize(Stickies.Keys.ToArray()) + "}"); }

        public void Broadcast(NoteWindow from, string json)
        {
            if (Main != null && Main != from) Main.Post(json);
            foreach (var w in Stickies.Values.ToArray()) if (w != from) w.Post(json);
        }

        // ----- theme -----
        public bool IsDark
        {
            get
            {
                if (Theme == "dark") return true;
                if (Theme == "light") return false;
                try { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) return k != null && Convert.ToInt32(k.GetValue("AppsUseLightTheme", 1)) == 0; }
                catch { return false; }
            }
        }
        public void SetTheme(string t) { Theme = t; ApplyTheme(); SaveWindowsSoon(); }
        void ApplyTheme()
        {
            if (Main != null) Main.ApplyTheme();
            foreach (var w in Stickies.Values) w.ApplyTheme();
        }
        void OnPref(object s, UserPreferenceChangedEventArgs e) { if (e.Category == UserPreferenceCategory.General) try { ui.BeginInvoke((Action)ApplyTheme); } catch { } }

        // ----- window positions -----
        public void SaveWindowsSoon() { if (Quitting) return; saveTimer.Stop(); saveTimer.Start(); }
        void SaveWindowsNow()
        {
            if (Main == null) return;
            try
            {
                Store.SaveWindows(new Dictionary<string, object> {
                    { "theme", Theme }, { "main", Main.State() }, { "stickies", Stickies.Values.Select(w => w.State()).ToArray() } });
            }
            catch (Exception e) { Log("Saving window positions: " + e.Message); }
        }

        // ----- start with Windows -----
        static string StartupLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "Notes.lnk"); } }
        public bool Autostart
        {
            get { return File.Exists(StartupLink); }
            set
            {
                try
                {
                    if (!value) { if (File.Exists(StartupLink)) File.Delete(StartupLink); return; }
                    dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                    dynamic l = shell.CreateShortcut(StartupLink);
                    l.TargetPath = Application.ExecutablePath; l.Arguments = "--startup";
                    l.WorkingDirectory = Program.Root; l.Description = "Notes"; l.Save();
                }
                catch (Exception e) { Log("Start with Windows: " + e.Message); }
            }
        }

        // ----- tray -----
        ContextMenuStrip BuildTrayMenu()
        {
            var m = new ContextMenuStrip { ShowImageMargin = false, ShowCheckMargin = true, Font = new Font("Segoe UI", 9.5f), Padding = new Padding(4, 6, 4, 6) };
            m.Items.Add("Open Notes", null, (s, e) => ShowMain());
            m.Items.Add("New note", null, (s, e) => OnSignal("new"));
            m.Items.Add("New sticky note", null, (s, e) => OnSignal("sticky"));
            m.Items.Add(new ToolStripSeparator());
            miTop = new ToolStripMenuItem("Keep on top", null, (s, e) => Main.SetTop(!Main.Top0));
            miAuto = new ToolStripMenuItem("Start with Windows", null, (s, e) => { Autostart = !Autostart; Main.Post("{\"evt\":\"win\",\"autostart\":" + (Autostart ? "true" : "false") + "}"); });
            m.Items.Add(miTop); m.Items.Add(miAuto);
            m.Items.Add(new ToolStripSeparator());
            m.Items.Add("Quit Notes", null, (s, e) => Quit());
            m.Opening += (s, e) =>
            {
                miTop.Checked = Main != null && Main.Top0; miAuto.Checked = Autostart;
                bool dark = IsDark;
                m.Renderer = new MenuRenderer(dark);
                foreach (ToolStripItem i in m.Items) { i.ForeColor = dark ? Color.FromArgb(240, 240, 240) : Color.FromArgb(28, 28, 30); i.Padding = new Padding(2, 4, 2, 4); }
            };
            m.Opened += (s, e) => Native.Dwm(m.Handle, 33, 2);
            return m;
        }

        public void Quit()
        {
            if (Quitting) return;
            SaveWindowsNow();
            Quitting = true;
            Broadcast(null, "{\"evt\":\"flush\"}");
            var t = new System.Windows.Forms.Timer { Interval = 450 };
            t.Tick += (s, e) =>
            {
                t.Stop(); tray.Visible = false; tray.Dispose(); hot.Dispose();
                SystemEvents.UserPreferenceChanged -= OnPref;
                foreach (var w in Stickies.Values.ToArray()) w.Close();
                if (Main != null) Main.Close();
                ExitThread();
            };
            t.Start();
        }

        // ----- small helpers -----
        public static Dictionary<string, object> Obj(Dictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) ? v as Dictionary<string, object> : null; }
        public static string Str(Dictionary<string, object> d, string k, string def) { object v; return d != null && d.TryGetValue(k, out v) && v is string ? (string)v : def; }
        public static bool Bool(Dictionary<string, object> d, string k, bool def) { object v; return d != null && d.TryGetValue(k, out v) && v is bool ? (bool)v : def; }
        public static int Int(Dictionary<string, object> d, string k, int def) { object v; if (d == null || !d.TryGetValue(k, out v) || v == null) return def; try { return Convert.ToInt32(v); } catch { return def; } }
    }

    class HotkeyWindow : NativeWindow, IDisposable
    {
        readonly Action hit;
        public HotkeyWindow(Action a) { hit = a; CreateHandle(new CreateParams()); }
        public string Register()
        {
            // Win+Shift+N first, then quieter fallbacks if another app already owns it
            if (Native.RegisterHotKey(Handle, 1, 0x4000 | 8 | 4, 'N')) return "Win+Shift+N";
            if (Native.RegisterHotKey(Handle, 1, 0x4000 | 8 | 1, 'N')) return "Win+Alt+N";
            if (Native.RegisterHotKey(Handle, 1, 0x4000 | 2 | 1, 'J')) return "Ctrl+Alt+J";
            return "";
        }
        protected override void WndProc(ref Message m) { if (m.Msg == 0x0312) hit(); base.WndProc(ref m); }
        public void Dispose() { Native.UnregisterHotKey(Handle, 1); DestroyHandle(); }
    }

    class MenuRenderer : ToolStripProfessionalRenderer
    {
        readonly Color bg, hover, line, fg;
        public MenuRenderer(bool dark) : base(new ProfessionalColorTable())
        {
            bg = dark ? Color.FromArgb(44, 44, 46) : Color.FromArgb(250, 250, 250);
            hover = dark ? Color.FromArgb(68, 68, 71) : Color.FromArgb(232, 232, 235);
            line = dark ? Color.FromArgb(68, 68, 71) : Color.FromArgb(222, 222, 225);
            fg = dark ? Color.FromArgb(255, 214, 10) : Color.FromArgb(184, 134, 0);
            RoundedEdges = false;
        }
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { e.Graphics.Clear(bg); }
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) { }
        protected override void OnRenderImageMargin(ToolStripRenderEventArgs e) { }
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (e.Item.Selected) using (var b = new SolidBrush(hover)) e.Graphics.FillRectangle(b, 4, 0, e.Item.Width - 8, e.Item.Height);
        }
        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            using (var p = new Pen(line)) e.Graphics.DrawLine(p, 8, e.Item.Height / 2, e.Item.Width - 8, e.Item.Height / 2);
        }
        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
        {
            var r = e.ImageRectangle; e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            int cx = r.X + r.Width / 2, cy = r.Y + r.Height / 2;
            using (var p = new Pen(fg, 1.8f)) e.Graphics.DrawLines(p, new[] { new Point(cx - 5, cy), new Point(cx - 1, cy + 4), new Point(cx + 5, cy - 4) });
        }
    }

    // ---------- one window: the main one (NoteId null) or a sticky ----------
    class NoteWindow : Form
    {
        readonly App app;
        public readonly string NoteId;
        readonly WebView2 web = new WebView2();
        readonly Queue<string> queue = new Queue<string>();
        bool ready, shown, wantMax;
        public bool ShowWhenReady = true, FocusWhenReady = true, Top0;

        public NoteWindow(App a, string noteId, Dictionary<string, object> st)
        {
            app = a; NoteId = noteId;
            Text = "Notes";
            Icon = new Icon(Path.Combine(Program.Root, "notes.ico"));
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Color.Black; // black = clear glass, so the Windows blur shows through the sidebar
            StartPosition = FormStartPosition.Manual;
            MinimumSize = noteId == null ? Scaled(330, 320) : Scaled(246, 190);
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.Transparent;
            Controls.Add(web);
            Bounds = Place(st);
            wantMax = App.Bool(st, "max", false);
            Top0 = App.Bool(st, "top", noteId != null);
        }

        static Size Scaled(int w, int h) { double k = App.Scale; return new Size((int)(w * k), (int)(h * k)); }

        Rectangle Place(Dictionary<string, object> st)
        {
            var wa = Screen.PrimaryScreen.WorkingArea;
            if (st != null && st.ContainsKey("w"))
            {
                var r = new Rectangle(App.Int(st, "x", 100), App.Int(st, "y", 100), App.Int(st, "w", 900), App.Int(st, "h", 640));
                var s = Screen.FromRectangle(r).WorkingArea;
                r.Width = Math.Min(r.Width, s.Width); r.Height = Math.Min(r.Height, s.Height);
                r.X = Math.Max(s.Left - 8, Math.Min(r.X, s.Right - r.Width + 8));
                r.Y = Math.Max(s.Top, Math.Min(r.Y, s.Bottom - r.Height + 8));
                return r;
            }
            if (NoteId == null)
            {
                var z = Scaled(980, 680); int w = Math.Min(z.Width, wa.Width - 80), h = Math.Min(z.Height, wa.Height - 80);
                return new Rectangle(wa.Right - w - 48, wa.Top + 48, w, h);
            }
            // new stickies step across from the main window, or cascade from the top right
            int n = app.Stickies.Count % 8;
            var m = app.Main != null ? app.Main.Bounds : new Rectangle(wa.Right - 480, wa.Top + 60, 10, 10);
            var q = Scaled(310, 310);
            int sx = m.Left - q.Width - 12, sy = m.Top + n * 44;
            if (sx - n * 28 < wa.Left) sx = Math.Min(m.Right + 12, wa.Right - q.Width - 12); else sx -= n * 28;
            return new Rectangle(sx, Math.Min(sy, wa.Bottom - q.Height - 12), q.Width, q.Height);
        }

        public Dictionary<string, object> State()
        {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            return new Dictionary<string, object> { { "id", NoteId }, { "x", r.X }, { "y", r.Y }, { "w", r.Width }, { "h", r.Height },
                { "max", WindowState == FormWindowState.Maximized }, { "top", Top0 }, { "visible", Visible } };
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Native.Dwm(Handle, 33, 2);  // rounded corners
            Native.Dwm(Handle, 38, 3);  // acrylic blur behind
            var m = new Native.MARGINS { L = -1, R = -1, T = -1, B = -1 };
            Native.DwmExtendFrameIntoClientArea(Handle, ref m);
            Native.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0020 | 0x0001 | 0x0002 | 0x0004 | 0x0010);
            ApplyTheme();
        }

        public void ApplyTheme()
        {
            if (IsHandleCreated) Native.Dwm(Handle, 20, app.IsDark ? 1 : 0);
            if (web.CoreWebView2 != null)
                web.CoreWebView2.Profile.PreferredColorScheme = app.Theme == "dark" ? CoreWebView2PreferredColorScheme.Dark
                    : app.Theme == "light" ? CoreWebView2PreferredColorScheme.Light : CoreWebView2PreferredColorScheme.Auto;
        }

        public async void Begin()
        {
            try
            {
                var h = Handle;
                await web.EnsureCoreWebView2Async(app.Env);
                var core = web.CoreWebView2; var s = core.Settings;
                s.AreDevToolsEnabled = Program.DevPort != null;
                s.AreBrowserAcceleratorKeysEnabled = false;
                s.IsStatusBarEnabled = false; s.IsZoomControlEnabled = false; s.IsSwipeNavigationEnabled = false;
                s.IsGeneralAutofillEnabled = false; s.IsPasswordAutosaveEnabled = false;
                s.IsNonClientRegionSupportEnabled = true;
                core.SetVirtualHostNameToFolderMapping("notes.example", Program.Ui, CoreWebView2HostResourceAccessKind.DenyCors);
                core.SetVirtualHostNameToFolderMapping("media.example", app.Store.MediaDir, CoreWebView2HostResourceAccessKind.DenyCors);
                core.WebMessageReceived += OnMessage;
                core.NavigationStarting += (o, e) => { if (!e.Uri.StartsWith("https://notes.example/")) e.Cancel = true; };
                core.NewWindowRequested += (o, e) => { e.Handled = true; OpenLink(e.Uri); };
                core.ContextMenuRequested += OnContextMenu;
                core.DocumentTitleChanged += (o, e) => { Text = string.IsNullOrEmpty(core.DocumentTitle) ? "Notes" : core.DocumentTitle; };
                core.ProcessFailed += (o, e) =>
                {
                    App.Log("WebView2 process: " + e.ProcessFailedKind);
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; core.Reload(); }
                };
                ApplyTheme();
                await core.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}");
                core.Navigate("https://notes.example/index.html" + (NoteId == null ? "" : "?note=" + NoteId));
            }
            catch (Exception e) { App.Log("Window: " + e); FirstShow(); }
            var t = new System.Windows.Forms.Timer { Interval = 4000 };
            t.Tick += (o, e) => { t.Dispose(); if (!IsDisposed) FirstShow(); };
            t.Start();
        }

        void FirstShow()
        {
            if (shown) return;
            shown = true;
            if (!ShowWhenReady) return;
            TopMost = Top0;
            Show();
            if (wantMax) WindowState = FormWindowState.Maximized;
            if (FocusWhenReady) { Activate(); Native.SetForegroundWindow(Handle); web.Focus(); }
        }

        public void Reveal()
        {
            shown = true; Lean(false);
            if (!Visible) { TopMost = Top0; Show(); if (wantMax && WindowState == FormWindowState.Normal) WindowState = FormWindowState.Maximized; }
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate(); Native.SetForegroundWindow(Handle); web.Focus();
            app.SaveWindowsSoon();
        }

        public void HideSoft() { wantMax = WindowState == FormWindowState.Maximized; Post("{\"evt\":\"flush\"}"); Hide(); Lean(true); app.SaveWindowsSoon(); }

        void Lean(bool on) // give memory back while hidden
        {
            try { if (web.CoreWebView2 != null) web.CoreWebView2.MemoryUsageTargetLevel = on ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal; }
            catch (Exception e) { App.Log("Memory: " + e.Message); }
        }

        public void SetTop(bool on)
        {
            Top0 = on; TopMost = on;
            Post("{\"evt\":\"win\",\"top\":" + (on ? "true" : "false") + "}");
            app.SaveWindowsSoon();
        }

        public void Post(string json)
        {
            if (!ready) { queue.Enqueue(json); return; }
            try { web.CoreWebView2.PostWebMessageAsJson(json); } catch (Exception e) { App.Log("Post: " + e.Message); }
        }

        static void OpenLink(string url)
        {
            Uri u;
            if (Uri.TryCreate(url, UriKind.Absolute, out u) && (u.Scheme == "http" || u.Scheme == "https" || u.Scheme == "mailto"))
                try { Process.Start(u.AbsoluteUri); } catch (Exception e) { App.Log("Link: " + e.Message); }
        }

        void OnContextMenu(object sender, CoreWebView2ContextMenuRequestedEventArgs e)
        {
            if (!e.ContextMenuTarget.IsEditable) { e.Handled = true; return; }
            var keep = new HashSet<string> { "undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll", "emoji" };
            for (int i = e.MenuItems.Count - 1; i >= 0; i--)
            {
                var it = e.MenuItems[i];
                bool sep = it.Kind == CoreWebView2ContextMenuItemKind.Separator;
                bool spell = it.Name.IndexOf("spell", StringComparison.OrdinalIgnoreCase) >= 0 || it.Name.IndexOf("dictionary", StringComparison.OrdinalIgnoreCase) >= 0;
                if (!sep && !spell && !keep.Contains(it.Name)) e.MenuItems.RemoveAt(i);
            }
            for (int i = e.MenuItems.Count - 1; i >= 0; i--)
                if (e.MenuItems[i].Kind == CoreWebView2ContextMenuItemKind.Separator && (i == 0 || i == e.MenuItems.Count - 1 || e.MenuItems[i - 1].Kind == CoreWebView2ContextMenuItemKind.Separator))
                    e.MenuItems.RemoveAt(i);
        }

        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!e.Source.StartsWith("https://notes.example/")) return;
            string raw = e.WebMessageAsJson;
            BeginInvoke((Action)(() =>
            {
                try { Handle0(app.Store.Js.Deserialize<Dictionary<string, object>>(raw)); }
                catch (Exception x)
                {
                    App.Log("Message: " + x);
                    Post("{\"evt\":\"error\",\"text\":" + app.Store.Js.Serialize(x.Message) + "}");
                }
            }));
        }

        void Handle0(Dictionary<string, object> m)
        {
            string id = App.Str(m, "id", null);
            switch (App.Str(m, "cmd", ""))
            {
                case "hello": SendInit(); break;
                case "ready": FirstShow(); break;
                case "save":
                    string data = App.Str(m, "data", null);
                    if (!Store.ValidId(id) || data == null) throw new Exception("Bad note");
                    app.Store.SaveNote(id, data);
                    app.Broadcast(this, "{\"evt\":\"note\",\"note\":" + data + "}");
                    break;
                case "purge":
                    if (!Store.ValidId(id)) return;
                    app.Store.Purge(id);
                    app.Broadcast(this, "{\"evt\":\"gone\",\"id\":\"" + id + "\"}");
                    break;
                case "settings":
                    app.Store.SaveSettings(App.Str(m, "data", "null"));
                    app.Broadcast(this, "{\"evt\":\"settings\",\"settings\":" + app.Store.Settings + "}");
                    break;
                case "media":
                    string req = app.Store.Js.Serialize(App.Str(m, "req", ""));
                    try { Post("{\"evt\":\"media\",\"req\":" + req + ",\"url\":\"https://media.example/" + app.Store.SaveMedia(App.Str(m, "ext", ""), App.Str(m, "b64", "")) + "\"}"); }
                    catch (Exception x) { Post("{\"evt\":\"media\",\"req\":" + req + ",\"error\":" + app.Store.Js.Serialize(x.Message) + "}"); }
                    break;
                case "openMedia":
                    string name = App.Str(m, "name", "");
                    string file = Path.Combine(app.Store.MediaDir, name);
                    if (Regex.IsMatch(name, @"^[a-z0-9]+\.(png|jpe?g|gif|webp)$") && File.Exists(file)) Process.Start(file);
                    break;
                case "open": OpenLink(App.Str(m, "url", "")); break;
                case "popout":
                    if (Store.ValidId(id) && app.Store.Notes.ContainsKey(id)) app.OpenSticky(id, null, true);
                    break;
                case "showMain": app.ShowMain(); if (id != null) app.Main.Post("{\"evt\":\"select\",\"id\":" + app.Store.Js.Serialize(id) + "}"); break;
                case "top": SetTop(App.Bool(m, "on", false)); break;
                case "theme": app.SetTheme(App.Str(m, "theme", "auto")); break;
                case "autostart": app.Autostart = App.Bool(m, "on", false); Post("{\"evt\":\"win\",\"autostart\":" + (app.Autostart ? "true" : "false") + "}"); break;
                case "folder": Process.Start("explorer.exe", "\"" + app.Store.NotesDir + "\""); break;
                case "min": WindowState = FormWindowState.Minimized; break;
                case "max": WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break;
                case "close": if (NoteId == null) HideSoft(); else Close(); break;
                case "resize":
                    if (WindowState != FormWindowState.Normal) return;
                    Native.ReleaseCapture();
                    Native.SendMessage(Handle, 0x00A1, (IntPtr)App.Int(m, "edge", 12), IntPtr.Zero);
                    break;
            }
        }

        void SendInit()
        {
            var sb = new StringBuilder("{\"evt\":\"init\",\"notes\":[");
            IEnumerable<string> notes = NoteId == null ? app.Store.Notes.Values : app.Store.Notes.Where(k => k.Key == NoteId).Select(k => k.Value);
            sb.Append(string.Join(",", notes));
            sb.Append("],\"settings\":").Append(app.Store.Settings);
            sb.Append(",\"win\":").Append(app.Store.Js.Serialize(new Dictionary<string, object> {
                { "top", Top0 }, { "max", WindowState == FormWindowState.Maximized }, { "autostart", app.Autostart },
                { "hotkey", app.Hotkey }, { "theme", app.Theme }, { "popped", app.Stickies.Keys.ToArray() } }));
            sb.Append("}");
            ready = true;
            web.CoreWebView2.PostWebMessageAsJson(sb.ToString());
            while (queue.Count > 0) Post(queue.Dequeue());
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (NoteId == null && e.CloseReason == CloseReason.UserClosing && !app.Quitting) { e.Cancel = true; HideSoft(); }
            base.OnFormClosing(e);
        }
        protected override void OnFormClosed(FormClosedEventArgs e) { if (NoteId != null) app.StickyClosed(NoteId); base.OnFormClosed(e); if (!IsDisposed) Dispose(); }
        protected override void OnResizeEnd(EventArgs e) { base.OnResizeEnd(e); app.SaveWindowsSoon(); }
        protected override void OnSizeChanged(EventArgs e)
        {
            base.OnSizeChanged(e);
            if (app == null || !shown) return;
            Post("{\"evt\":\"win\",\"max\":" + (WindowState == FormWindowState.Maximized ? "true" : "false") + "}");
            app.SaveWindowsSoon();
        }
        protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (web.CoreWebView2 != null) web.Focus(); }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0083 && m.WParam != IntPtr.Zero) // WM_NCCALCSIZE: drop the title bar, keep the resize edges, shadow and snapping
            {
                var r = (Native.RECT)Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
                int top = r.T;
                base.DefWndProc(ref m);
                r = (Native.RECT)Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
                r.T = top;
                if (Native.IsZoomed(Handle))
                {
                    uint dpi = Native.GetDpiForWindow(Handle);
                    r.T += Native.GetSystemMetricsForDpi(33, dpi) + Native.GetSystemMetricsForDpi(92, dpi);
                }
                Marshal.StructureToPtr(r, m.LParam, false);
                m.Result = IntPtr.Zero;
                return;
            }
            if (m.Msg == 0x02E0) // WM_DPICHANGED
            {
                var r = (Native.RECT)Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
                Native.SetWindowPos(Handle, IntPtr.Zero, r.L, r.T, r.R - r.L, r.B - r.T, 0x0004 | 0x0010);
                return;
            }
            // After a minimise or maximise, WinForms re-applies a size that still allows for a title bar, so the
            // window would grow a little each time. Windows has already restored the right size: ignore that one.
            bool was = ignoreBounds;
            if (m.Msg == 0x0047) ignoreBounds = true; // WM_WINDOWPOSCHANGED
            try { base.WndProc(ref m); } finally { ignoreBounds = was; }
        }
        bool ignoreBounds;
        protected override bool ShowWithoutActivation { get { return !FocusWhenReady; } }
        protected override void SetBoundsCore(int x, int y, int w, int h, BoundsSpecified what) { if (!ignoreBounds) base.SetBoundsCore(x, y, w, h, what); }
    }
}
