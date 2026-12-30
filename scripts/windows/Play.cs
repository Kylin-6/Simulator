using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;

static class Play {
    const string Name = "ARTINX-Soul";
    static volatile string home;
    static void Open() {
        if (home == null) return;
        try { Process.Start(new ProcessStartInfo(home) { UseShellExecute = true }); }
        catch (Exception e) { MessageBox.Show(e.Message + "\n" + home, Name); }
    }

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        try {
            bool first;
            using (var running = new Mutex(false, @"Local\ARTINX-Soul-Full-Running"))
            using (var reopen = new EventWaitHandle(false, EventResetMode.AutoReset,
                       @"Local\ARTINX-Soul-Full-Open", out first)) {
                if (!first) { reopen.Set(); return 0; }
                Run(args, reopen);
            }
            return 0;
        } catch (Exception e) {
            MessageBox.Show(e.Message, Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static void Run(string[] args, EventWaitHandle reopen) {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        var info = new ProcessStartInfo(Path.Combine(root, "artinx-player.exe"), "--desktop --open --exit-with-browser") {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true
        };
        for (int i = 0; i < args.Length; i++) {
            ushort port;
            if (args[i] == "--no-open") info.Arguments += " --no-open";
            else if (args[i] == "--port" && ++i < args.Length && ushort.TryParse(args[i], out port))
                info.Arguments += " --port " + port;
            else throw new ArgumentException("启动参数无效。其他引擎参数请通过 Play-ARTINX-Soul.cmd 传入。");
        }
        if (String.IsNullOrEmpty(info.EnvironmentVariables["RMUC_USER_DATA"]))
            info.EnvironmentVariables["RMUC_USER_DATA"] = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), Name, "Game");
        using (var engine = new Process { StartInfo = info })
        using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
        using (var menu = new ContextMenuStrip())
        using (var tray = new NotifyIcon { Icon = icon, Text = Name, ContextMenuStrip = menu })
        using (var timer = new System.Windows.Forms.Timer { Interval = 250 }) {
            engine.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
                if (e.Data == null || !e.Data.StartsWith("ARTINX ", StringComparison.Ordinal)) return;
                var evt = new JavaScriptSerializer().Deserialize<object[]>(e.Data.Substring(7));
                if (evt.Length == 2 && Equals(evt[0], "menu") && evt[1] is int)
                    home = "http://127.0.0.1:" + evt[1] + "/";
            };
            menu.Items.Add("打开模拟器", null, delegate { Open(); });
            tray.DoubleClick += delegate { Open(); };
            menu.Items.Add("退出模拟器", null, delegate {
                if (MessageBox.Show("退出将结束本机正在运行的对局和房间。确定退出？", Name,
                    MessageBoxButtons.OKCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2)
                    == DialogResult.OK) Application.ExitThread();
            });
            bool failed = false;
            timer.Tick += delegate {
                if (engine.HasExited) { failed = engine.ExitCode != 0; Application.ExitThread(); }
                else if (home != null && reopen.WaitOne(0)) Open();
            };
            engine.Start();
            try {
                engine.BeginOutputReadLine();
                tray.Visible = true;
                timer.Start();
                Application.Run();
            } finally {
                timer.Stop();
                tray.Visible = false;
                engine.StandardInput.Close();
                engine.WaitForExit(5000);
            }
            if (failed) throw new Exception("本机服务意外退出。请运行安装目录中的 Play-ARTINX-Soul.cmd 查看错误。");
        }
    }
}
