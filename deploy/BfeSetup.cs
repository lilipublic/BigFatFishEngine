// BigFatFish2060-Setup.exe launcher source.
// Compile (C# 5, .NET Framework 4.x):
//   C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:exe /r:System.dll /out:BigFatFish2060-Setup.exe deploy\BfeSetup.cs
//
// What it does on double-click:
//   1. Makes sure the small deploy files (oneclick/start ps1, catalog, configs, expert profiles)
//      are present under <InstallDir>\repo  (downloaded from the GitHub repo; jsdelivr CDN fallback).
//   2. First run (no config yet)  -> runs deploy\oneclick-2060.ps1 (downloads engine + ~32GB model,
//      or uses an existing local Qwen4 GGUF, writes config, starts 8083, waits for /health loaded).
//      Later runs (config present) -> runs deploy\start-2060.ps1 (just starts the already-deployed engine).
//      Extra command-line args are forwarded to the ps1, e.g. -ModelPath D:\models\qwen4.gguf -NoStart.
//      Every run refreshes the small deploy files (they used to be cached forever).
// The heavy downloads (engine zip, model) are done by the ps1 via curl.exe (resume + sha256), not here.
// This file is intentionally ASCII-only so the legacy csc.exe reads it on any codepage.

using System;
using System.Diagnostics;
using System.IO;
using System.Net;

internal static class BfeSetup
{
    private const string RawBase = "https://raw.githubusercontent.com/lilipublic/BigFatFishEngine/main/";
    private const string CdnBase = "https://cdn.jsdelivr.net/gh/lilipublic/BigFatFishEngine@main/";

    // Small files the deploy needs, mirrored under <InstallDir>\repo. Keep in sync with catalog/engines.json.
    private static readonly string[] RepoFiles = new string[] {
        "deploy/oneclick-2060.ps1",
        "deploy/start-2060.ps1",
        "deploy/open-panel-2060.ps1",
        "deploy/create-shortcut-2060.ps1",
        "dashboard/dashboard-v3-2060.mjs",
        "dashboard/chat.html",
        "dashboard/splash.html",
        "dashboard/bfe.ico",
        "dashboard/bfe-icon-512.png",
        "catalog/engines.json",
        "configs/rtx2060-6gb/native-8083.json",
        "configs/rtx2060-6gb/preset-basinkv-int8-128k.json",
        "configs/rtx2060-6gb/preset-basinkv-int8.json",
        "configs/rtx2060-6gb/preset-basinkv-1m.json",
        "configs/rtx2060-6gb/expert-profile-trained.bin",
        "configs/rtx2060-6gb/expert-profile-work.bin"
    };

    private static readonly string InstallDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "BigFatFish2060");

    private static string RepoDir { get { return Path.Combine(InstallDir, "repo"); } }

    private static void Download(string url, string dest)
    {
        using (WebClient wc = new WebClient())
        {
            wc.DownloadFile(url, dest);
        }
    }

    private static void EnsureFile(string relative)
    {
        string dest = Path.Combine(RepoDir, relative.Replace('/', Path.DirectorySeparatorChar));
        string dir = Path.GetDirectoryName(dest);
        if (!Directory.Exists(dir)) { Directory.CreateDirectory(dir); }
        string tmp = dest + ".dl";
        Console.WriteLine("[get] " + relative);
        bool ok = false;
        Exception last = null;
        try { Download(RawBase + relative, tmp); ok = true; }
        catch (Exception ex) { last = ex; }
        if (!ok)
        {
            try { Download(CdnBase + relative, tmp); ok = true; }
            catch (Exception ex) { last = ex; }
        }
        if (ok)
        {
            try { File.Copy(tmp, dest, true); File.Delete(tmp); return; }
            catch (Exception ex) { last = ex; }
        }
        if (File.Exists(dest))
        {
            Console.WriteLine("[warn] could not refresh " + relative + " (" + last.Message + "); using cached copy.");
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
            return;
        }
        throw new Exception("could not download " + relative + " (tried GitHub raw + jsdelivr CDN). " +
            "Check network / GitHub access, or clone the repo and run deploy\\oneclick-2060.ps1 directly. (" +
            (last == null ? "unknown" : last.Message) + ")");
    }

    private static void Run(string[] args)
    {
        Console.WriteLine("BigFatFish Engine - RTX 2060 6GB one-click setup");
        Console.WriteLine("Install dir: " + InstallDir);
        Console.WriteLine();

        foreach (string f in RepoFiles) { EnsureFile(f); }

        string deployDir = Path.Combine(RepoDir, "deploy");
        string cfg = Path.Combine(Path.Combine(InstallDir, "config"), "native-8083.json");
        string ps1;
        if (File.Exists(cfg))
        {
            Console.WriteLine("Already deployed - starting the engine on port 8083.");
            ps1 = Path.Combine(deployDir, "open-panel-2060.ps1");
        }
        else
        {
            Console.WriteLine("First run - will download the engine + model (~32GB), or use a local GGUF, then start 8083.");
            ps1 = Path.Combine(deployDir, "oneclick-2060.ps1");
        }
        Console.WriteLine();

        ProcessStartInfo psi = new ProcessStartInfo();
        psi.FileName = "powershell.exe";
        string extra = "";
        if (args != null)
        {
            foreach (string a in args) { extra += " \"" + a.Replace("\"", "\\\"") + "\""; }
        }
        psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + ps1 + "\" -InstallDir \"" + InstallDir + "\"" + extra;
        psi.UseShellExecute = false;
        psi.WorkingDirectory = RepoDir;
        int code;
        using (Process p = Process.Start(psi))
        {
            p.WaitForExit();
            code = p.ExitCode;
        }

        Console.WriteLine();
        if (code == 0)
        {
            Console.WriteLine("Done. OpenAI-compatible API: http://127.0.0.1:8083/v1");
        }
        else
        {
            Console.WriteLine("Finished with exit code " + code +
                ". See the messages above and the logs in " + Path.Combine(InstallDir, "logs"));
        }
        Console.WriteLine();
        Console.WriteLine("Press any key to close...");
        try { Console.ReadKey(true); } catch { }
    }

    private static void Main(string[] args)
    {
        try { Console.OutputEncoding = System.Text.Encoding.UTF8; } catch { }
        try
        {
            Run(args);
        }
        catch (Exception ex)
        {
            Console.WriteLine();
            Console.WriteLine("ERROR: " + ex.Message);
            Console.WriteLine();
            Console.WriteLine("Press any key to close...");
            try { Console.ReadKey(true); } catch { }
            Environment.Exit(1);
        }
    }
}
