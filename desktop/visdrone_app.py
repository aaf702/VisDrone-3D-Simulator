from __future__ import annotations

import json
import os
import queue
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
import tkinter as tk
from tkinter import messagebox, ttk


APP_TITLE = "VisDrone 3D Simulator"
BACKEND_HEALTH = "http://127.0.0.1:8000/health"
SIMULATOR_URL = "http://127.0.0.1:8080/"


def project_root() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


ROOT = project_root()
STATE_DIR = ROOT / ".visdrone-runtime"
RUN_SCRIPT = ROOT / "scripts" / "run_visdrone.ps1"
STOP_SCRIPT = ROOT / "scripts" / "stop_visdrone.ps1"


def powershell_executable() -> str | None:
    found = shutil.which("powershell.exe") or shutil.which("powershell")
    if found:
        return found
    candidate = Path(os.environ.get("WINDIR", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    return str(candidate) if candidate.is_file() else None


def read_health(timeout: float = 0.7) -> dict | None:
    try:
        request = urllib.request.Request(BACKEND_HEALTH, headers={"User-Agent": "VisDrone3D-Desktop"})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read().decode("utf-8"))
            return payload if isinstance(payload, dict) else None
    except (OSError, urllib.error.URLError, ValueError, json.JSONDecodeError):
        return None


def port_is_open(port: int, timeout: float = 0.15) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout):
            return True
    except OSError:
        return False


class VisDroneApp(tk.Tk):
    def __init__(self) -> None:
        super().__init__()
        self.title(APP_TITLE)
        self.geometry("1000x720")
        self.minsize(820, 600)
        self.configure(bg="#101827")
        self.protocol("WM_DELETE_WINDOW", self.on_close)

        self.events: queue.Queue[tuple[str, str]] = queue.Queue()
        self.health: dict | None = None
        self.launcher: subprocess.Popen | None = None
        self.starting = False
        self.stopping = False
        self.closing = False
        self.last_log = ""
        self.log_path = STATE_DIR / "desktop.log"

        self._configure_style()
        self._build_layout()
        self.after(500, self._tick)
        threading.Thread(target=self._health_monitor, daemon=True).start()
        self._write_log("Desktop controller started.")
        self._write_log(f"Project directory: {ROOT}")

    def _configure_style(self) -> None:
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except tk.TclError:
            pass
        style.configure("TFrame", background="#101827")
        style.configure("Card.TFrame", background="#192538", relief="flat")
        style.configure("TLabel", background="#101827", foreground="#e7eef8", font=("Segoe UI", 10))
        style.configure("Title.TLabel", background="#101827", foreground="#f7fbff", font=("Segoe UI Semibold", 23))
        style.configure("Sub.TLabel", background="#101827", foreground="#9fb0c5", font=("Segoe UI", 10))
        style.configure("CardTitle.TLabel", background="#192538", foreground="#9fb0c5", font=("Segoe UI", 9))
        style.configure("CardValue.TLabel", background="#192538", foreground="#f7fbff", font=("Segoe UI Semibold", 14))
        style.configure("Accent.TButton", font=("Segoe UI Semibold", 10), padding=(16, 11), background="#2563eb", foreground="#ffffff")
        style.map("Accent.TButton", background=[("disabled", "#34445d"), ("active", "#3478f6")])
        style.configure("Stop.TButton", font=("Segoe UI Semibold", 10), padding=(16, 11), background="#9f343d", foreground="#ffffff")
        style.map("Stop.TButton", background=[("disabled", "#34445d"), ("active", "#be424d")])
        style.configure("Secondary.TButton", font=("Segoe UI", 10), padding=(14, 10), background="#27364b", foreground="#e7eef8")
        style.map("Secondary.TButton", background=[("disabled", "#202b3b"), ("active", "#354963")])
        style.configure("Horizontal.TProgressbar", troughcolor="#26364c", background="#3b82f6", bordercolor="#26364c", lightcolor="#3b82f6", darkcolor="#3b82f6")

    def _build_layout(self) -> None:
        outer = ttk.Frame(self, padding=24)
        outer.pack(fill="both", expand=True)

        header = ttk.Frame(outer)
        header.pack(fill="x")
        title_area = ttk.Frame(header)
        title_area.pack(side="left", fill="x", expand=True)
        ttk.Label(title_area, text="VISDRONE 3D", style="Title.TLabel").pack(anchor="w")
        ttk.Label(title_area, text="Local AI drone simulation · YOLO11s + ByteTrack + IBVS", style="Sub.TLabel").pack(anchor="w", pady=(4, 0))
        self.overall = tk.Label(header, text="● STOPPED", bg="#101827", fg="#9aa9bc", font=("Segoe UI Semibold", 10))
        self.overall.pack(side="right", anchor="center", padx=(10, 0))

        ttk.Separator(outer).pack(fill="x", pady=18)

        buttons = ttk.Frame(outer)
        buttons.pack(fill="x")
        self.start_button = ttk.Button(buttons, text="▶  Start Simulation", style="Accent.TButton", command=self.start_simulation)
        self.start_button.pack(side="left")
        self.stop_button = ttk.Button(buttons, text="■  Stop Simulation", style="Stop.TButton", command=self.stop_simulation, state="disabled")
        self.stop_button.pack(side="left", padx=10)
        self.open_button = ttk.Button(buttons, text="Open Simulator  ↗", style="Secondary.TButton", command=self.open_simulator, state="disabled")
        self.open_button.pack(side="left")

        self.progress = ttk.Progressbar(outer, mode="indeterminate")
        self.progress.pack(fill="x", pady=(16, 12))
        self.progress_label = tk.Label(outer, text="Ready to start", bg="#101827", fg="#9fb0c5", anchor="w", font=("Segoe UI", 9))
        self.progress_label.pack(fill="x", pady=(0, 12))

        cards = ttk.Frame(outer)
        cards.pack(fill="x")
        self.status_values: dict[str, tk.Label] = {}
        card_specs = [
            ("backend", "BACKEND SERVER"),
            ("model", "YOLO MODEL"),
            ("tracker", "BYTETRACK"),
            ("ibvs", "IBVS CONTROL"),
            ("frontend", "3D INTERFACE"),
            ("device", "COMPUTE DEVICE"),
        ]
        for index, (key, caption) in enumerate(card_specs):
            card = ttk.Frame(cards, style="Card.TFrame", padding=14)
            card.grid(row=index // 3, column=index % 3, sticky="nsew", padx=5, pady=5)
            ttk.Label(card, text=caption, style="CardTitle.TLabel").pack(anchor="w")
            value = tk.Label(card, text="Stopped", bg="#192538", fg="#f7fbff", font=("Segoe UI Semibold", 13), anchor="w")
            value.pack(anchor="w", pady=(8, 0))
            self.status_values[key] = value
            cards.columnconfigure(index % 3, weight=1)
        for col in range(3):
            cards.columnconfigure(col, weight=1)

        device_note = tk.Label(outer, text="The local Python backend uses the original project weights and tracker configuration.", bg="#101827", fg="#8193aa", anchor="w", font=("Segoe UI", 9))
        device_note.pack(fill="x", pady=(12, 10))

        log_header = ttk.Frame(outer)
        log_header.pack(fill="x", pady=(6, 7))
        ttk.Label(log_header, text="ACTIVITY LOG", style="CardTitle.TLabel").pack(side="left")
        ttk.Label(log_header, text="Saved in .visdrone-runtime", style="Sub.TLabel").pack(side="right")

        log_frame = tk.Frame(outer, bg="#0b1220", highlightbackground="#26364c", highlightthickness=1)
        log_frame.pack(fill="both", expand=True)
        self.log_view = tk.Text(
            log_frame,
            bg="#0b1220",
            fg="#cbd5e1",
            insertbackground="#ffffff",
            selectbackground="#29466a",
            relief="flat",
            wrap="word",
            font=("Consolas", 9),
            padx=12,
            pady=10,
            state="disabled",
        )
        scrollbar = ttk.Scrollbar(log_frame, orient="vertical", command=self.log_view.yview)
        self.log_view.configure(yscrollcommand=scrollbar.set)
        self.log_view.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")

        footer = tk.Label(outer, text="Runs locally on this PC  ·  Camera frames are processed by the local backend", bg="#101827", fg="#647890", anchor="w", font=("Segoe UI", 8))
        footer.pack(fill="x", pady=(12, 0))

    def _write_log(self, message: str) -> None:
        try:
            STATE_DIR.mkdir(parents=True, exist_ok=True)
            with self.log_path.open("a", encoding="utf-8") as stream:
                stream.write(f"[{time.strftime('%H:%M:%S')}] {message}\n")
        except OSError:
            pass

    def _health_monitor(self) -> None:
        while not self.closing:
            snapshot = read_health()
            self.health = snapshot
            time.sleep(1.0)

    def _tick(self) -> None:
        self._drain_events()
        self._refresh_log()
        self._refresh_status()
        if not self.closing:
            self.after(700, self._tick)

    def _drain_events(self) -> None:
        while True:
            try:
                kind, message = self.events.get_nowait()
            except queue.Empty:
                break
            if kind == "started":
                self.starting = False
                self.stopping = False
                self.progress.stop()
                self.progress_label.configure(text="Simulation is running")
                self.overall.configure(text="● RUNNING", fg="#52d39a")
                self.start_button.configure(state="disabled")
                self.stop_button.configure(state="normal")
                self.open_button.configure(state="normal")
                self._write_log(message)
            elif kind == "failed":
                self.starting = False
                self.stopping = False
                self.progress.stop()
                self.progress_label.configure(text="Startup failed — see activity log")
                self.overall.configure(text="● ERROR", fg="#ff7777")
                self.start_button.configure(state="normal")
                self.stop_button.configure(state="disabled")
                self.open_button.configure(state="disabled")
                self._write_log("ERROR: " + message)
                messagebox.showerror("VisDrone startup failed", message)
            elif kind == "stopped":
                self.starting = False
                self.stopping = False
                self.progress.stop()
                self.progress_label.configure(text="Simulation stopped")
                self.overall.configure(text="● STOPPED", fg="#9aa9bc")
                self.start_button.configure(state="normal")
                self.stop_button.configure(state="disabled")
                self.open_button.configure(state="disabled")
                self._write_log(message)
                if self.closing:
                    self.after(100, self.destroy)
            elif kind == "stop_error":
                self.stopping = False
                self._write_log("STOP ERROR: " + message)
                if self.closing:
                    self.after(100, self.destroy)
                else:
                    messagebox.showerror("Could not stop simulation", message)

    def _refresh_status(self) -> None:
        health = self.health
        backend_up = bool(health and health.get("status") == "ok")
        model_ready = bool(health and health.get("model_ready"))
        frontend_up = port_is_open(8080)

        if backend_up:
            self.status_values["backend"].configure(text="Running", fg="#52d39a")
        elif self.starting:
            self.status_values["backend"].configure(text="Starting…", fg="#f4c66a")
        else:
            self.status_values["backend"].configure(text="Stopped", fg="#9aa9bc")

        if model_ready:
            self.status_values["model"].configure(text="Loaded", fg="#52d39a")
        elif backend_up and health and health.get("message"):
            self.status_values["model"].configure(text="Load error", fg="#ff7777")
        elif backend_up or self.starting:
            self.status_values["model"].configure(text="Loading…", fg="#f4c66a")
        else:
            self.status_values["model"].configure(text="Not loaded", fg="#9aa9bc")

        if health and health.get("tracker_ready") and model_ready:
            self.status_values["tracker"].configure(text="Ready", fg="#52d39a")
        elif backend_up:
            self.status_values["tracker"].configure(text="Checking…", fg="#f4c66a")
        else:
            self.status_values["tracker"].configure(text="Stopped", fg="#9aa9bc")

        if model_ready:
            ibvs = "Active" if health and health.get("ibvs_enabled") else "Ready · standby"
            self.status_values["ibvs"].configure(text=ibvs, fg="#52d39a")
        else:
            self.status_values["ibvs"].configure(text="Unavailable", fg="#9aa9bc")

        if frontend_up:
            self.status_values["frontend"].configure(text="Available", fg="#52d39a")
        elif self.starting:
            self.status_values["frontend"].configure(text="Starting…", fg="#f4c66a")
        else:
            self.status_values["frontend"].configure(text="Stopped", fg="#9aa9bc")

        device = str(health.get("device", "Unknown")) if health else ("Preparing…" if self.starting else "—")
        self.status_values["device"].configure(text=device[:30], fg="#e7eef8" if health else "#9aa9bc")

        if model_ready and frontend_up and not self.starting and not self.stopping:
            self.overall.configure(text="● RUNNING", fg="#52d39a")
            self.start_button.configure(state="disabled")
            self.stop_button.configure(state="normal")
            self.open_button.configure(state="normal")
            if self.progress_label.cget("text") not in ("Simulation is running", "Simulation is running — browser can be opened"):
                self.progress_label.configure(text="Simulation is running — browser can be opened")
        elif self.starting:
            self.overall.configure(text="● PREPARING", fg="#f4c66a")
            self.start_button.configure(state="disabled")
            self.stop_button.configure(state="disabled")
            self.open_button.configure(state="disabled")
        elif self.stopping:
            self.overall.configure(text="● STOPPING", fg="#f4c66a")
            self.start_button.configure(state="disabled")
            self.stop_button.configure(state="disabled")
            self.open_button.configure(state="disabled")
        elif not backend_up and not frontend_up:
            self.start_button.configure(state="normal")
            self.stop_button.configure(state="disabled")
            self.open_button.configure(state="disabled")

    def _refresh_log(self) -> None:
        paths = [self.log_path, STATE_DIR / "launcher.log", STATE_DIR / "backend.out.log", STATE_DIR / "backend.err.log", STATE_DIR / "frontend.out.log", STATE_DIR / "frontend.err.log"]
        chunks: list[str] = []
        for path in paths:
            if path.is_file():
                try:
                    raw = path.read_text(encoding="utf-8", errors="replace")
                    if raw.strip():
                        chunks.append(f"--- {path.name} ---\n{raw[-9000:]}")
                except OSError:
                    continue
        combined = "\n\n".join(chunks)[-26000:]
        if combined != self.last_log:
            self.last_log = combined
            self.log_view.configure(state="normal")
            self.log_view.delete("1.0", "end")
            self.log_view.insert("end", combined or "Waiting for activity…")
            self.log_view.see("end")
            self.log_view.configure(state="disabled")

    def start_simulation(self) -> None:
        if self.starting or self.stopping:
            return
        if self.health and self.health.get("model_ready") and port_is_open(8080):
            self.open_simulator()
            return
        if not RUN_SCRIPT.is_file():
            messagebox.showerror("Missing project files", f"Could not find the startup script:\n{RUN_SCRIPT}")
            return
        ps = powershell_executable()
        if not ps:
            messagebox.showerror("PowerShell unavailable", "Windows PowerShell 5.1 is required. It is included with supported Windows versions.")
            return

        self.starting = True
        self.progress.start(10)
        self.progress_label.configure(text="Preparing Python, model weights, 3D assets and AI services…")
        self.overall.configure(text="● PREPARING", fg="#f4c66a")
        self.start_button.configure(state="disabled")
        self.stop_button.configure(state="disabled")
        self.open_button.configure(state="disabled")
        self._write_log("Starting the local simulator.")
        threading.Thread(target=self._start_worker, args=(ps,), daemon=True).start()

    def _start_worker(self, ps: str) -> None:
        try:
            STATE_DIR.mkdir(parents=True, exist_ok=True)
            log_file = STATE_DIR / "launcher.log"
            command = [ps, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(RUN_SCRIPT)]
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            with log_file.open("a", encoding="utf-8", errors="replace") as output:
                process = subprocess.Popen(
                    command,
                    cwd=ROOT,
                    stdin=subprocess.DEVNULL,
                    stdout=output,
                    stderr=subprocess.STDOUT,
                    creationflags=creationflags,
                )
            self.launcher = process
            deadline = time.monotonic() + 1800
            while time.monotonic() < deadline and not self.closing:
                health = read_health(timeout=1.0)
                if health and health.get("model_ready") and port_is_open(8080):
                    self.events.put(("started", f"Services ready. Compute device: {health.get('device', 'Unknown')}"))
                    return
                code = process.poll()
                if code is not None and code != 0:
                    message = "The startup script exited with an error. Open the activity log for details."
                    try:
                        tail = log_file.read_text(encoding="utf-8", errors="replace")[-2500:]
                        if tail.strip():
                            message += "\n\n" + tail[-1800:]
                    except OSError:
                        pass
                    self.events.put(("failed", message))
                    return
                if code == 0:
                    # Give the HTTP server a few seconds to become reachable after launcher exit.
                    time.sleep(1.0)
                    health = read_health(timeout=1.0)
                    if health and health.get("model_ready") and port_is_open(8080):
                        self.events.put(("started", f"Services ready. Compute device: {health.get('device', 'Unknown')}"))
                        return
                time.sleep(1.0)
            if not self.closing:
                self.events.put(("failed", "Startup timed out after 30 minutes. Check the activity log and available disk space."))
        except Exception as exc:
            self.events.put(("failed", str(exc)))

    def stop_simulation(self) -> None:
        if self.starting or self.stopping:
            return
        ps = powershell_executable()
        if not ps or not STOP_SCRIPT.is_file():
            messagebox.showerror("Stop unavailable", "Could not find Windows PowerShell or the stop script.")
            return
        self.stopping = True
        self.progress.stop()
        self.progress_label.configure(text="Stopping only the processes started by VisDrone…")
        self.overall.configure(text="● STOPPING", fg="#f4c66a")
        self._write_log("Stopping VisDrone services.")
        threading.Thread(target=self._stop_worker, args=(ps,), daemon=True).start()

    def _stop_worker(self, ps: str) -> None:
        try:
            command = [ps, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(STOP_SCRIPT)]
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            result = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", timeout=45, creationflags=creationflags)
            if result.returncode != 0:
                self.events.put(("stop_error", result.stdout[-2500:] or "The stop script returned an error."))
                return
            self.health = None
            self.events.put(("stopped", result.stdout.strip() or "VisDrone services stopped."))
        except Exception as exc:
            self.events.put(("stop_error", str(exc)))

    def open_simulator(self) -> None:
        if not (self.health and self.health.get("model_ready") and port_is_open(8080)):
            messagebox.showinfo("Simulator is not ready", "Wait until the backend, YOLO model and 3D interface are ready.")
            return
        webbrowser.open(SIMULATOR_URL, new=2)

    def on_close(self) -> None:
        if self.starting:
            messagebox.showinfo("Startup in progress", "Please wait for startup to finish. You can stop the simulation from this window once it is ready.")
            return
        active = bool((self.health and self.health.get("status") == "ok") or port_is_open(8080))
        if active and not self.closing:
            if not messagebox.askyesno("Close VisDrone", "The simulation is running. Stop its local services before closing?"):
                return
            self.closing = True
            self.stopping = True
            self.progress.stop()
            threading.Thread(target=self._close_worker, daemon=True).start()
            return
        self.closing = True
        self.destroy()

    def _close_worker(self) -> None:
        ps = powershell_executable()
        if ps and STOP_SCRIPT.is_file():
            try:
                command = [ps, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(STOP_SCRIPT)]
                creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
                subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45, creationflags=creationflags)
            except Exception:
                pass
        self.events.put(("stopped", "VisDrone services stopped while closing the desktop app."))


if __name__ == "__main__":
    app = VisDroneApp()
    app.mainloop()
