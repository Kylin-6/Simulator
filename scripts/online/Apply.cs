using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Windows.Forms;
using System.Security.Cryptography;

// Runs from a private staging folder, after Electron and the local engine exit.
static class Apply {
    [STAThread]
    static void Main(string[] args) {
        string stage = AppDomain.CurrentDomain.BaseDirectory;
        string root = Path.GetDirectoryName(args[1]);
        string backup = Path.Combine(stage, "previous");
        var changed = new List<string>();
        try {
            try {
                using (var parent = Process.GetProcessById(int.Parse(args[0]))) {
                    if (!parent.WaitForExit(60000)) throw new IOException("游戏仍在运行");
                }
            } catch (ArgumentException) {}
            var plan = File.ReadAllLines(Path.Combine(stage, "files.txt"));
            foreach (string row in plan) {
                string file = row.Substring(65);
                if (Path.IsPathRooted(file) || file.Contains("..") || file.Contains(":")) throw new IOException();
                string source = Path.Combine(stage, "next", file);
                string dest = Path.Combine(root, file);
                string old = Path.Combine(backup, file);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                Directory.CreateDirectory(Path.GetDirectoryName(old));
                using (var input = File.OpenRead(source))
                using (var sha = SHA256.Create()) {
                    if (BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant() != row.Substring(0,64))
                        throw new IOException("更新文件校验失败");
                }
                if (File.Exists(dest)) File.Move(dest, old);
                changed.Add(file);
                File.Copy(source, dest, false);
            }
            Process.Start(new ProcessStartInfo(args[1]) {WorkingDirectory=root, UseShellExecute=false});
        } catch (Exception error) {
            changed.Reverse();
            foreach (string file in changed) {
                string dest = Path.Combine(root, file);
                string old = Path.Combine(backup, file);
                try {
                    if (File.Exists(dest)) File.Delete(dest);
                    if (File.Exists(old)) File.Move(old, dest);
                } catch (IOException) { }
            }
            MessageBox.Show("更新失败，请重新打开游戏。\n" + error.Message, "ARTINX-Soul");
        }
    }
}
