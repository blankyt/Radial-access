#!/usr/bin/env python3
"""
Radial Access - Native Windows Radial Menu & Quick Launcher
Built with PyQt6 & pynput for native Windows desktop environments.

Features:
- Cursor-Centric Spawning: Centers directly on cursor coordinates across monitors.
- Mouse-Flick Gestures: Trigger actions through swift velocity vectors without clicking.
- Robust Memory Management: Slept animation timers when hidden, Win32 working set trimming,
  reusable QPainterPath caching, and periodic garbage collection watchdog.
- Crash Guard & Safe Mode: Global exception logger (crash.log), lockfile detection (.crash_guard),
  corrupt config recovery (.bak), and fail-safe fallback options.
- Dedicated User Settings Window: Tabbed PyQt6 preferences window accessible via System Tray,
  double-click, center hub click, or global shortcut (Ctrl+, / Ctrl+Alt+S).
"""

import sys
import os
import json
import math
import time
import ctypes
import traceback
import webbrowser
import subprocess
import threading
import atexit
import gc
from typing import List, Dict, Any, Optional, Tuple

try:
    from PyQt6.QtCore import Qt, QPoint, QPointF, QRectF, QTimer, pyqtSignal, QObject, QSize
    from PyQt6.QtGui import (
        QPainter, QPainterPath, QColor, QPen, QBrush, QFont, QPolygonF,
        QCursor, QIcon, QPixmap, QLinearGradient, QRadialGradient, QFontMetrics
    )
    from PyQt6.QtWidgets import (
        QApplication, QWidget, QSystemTrayIcon, QMenu, QMessageBox, QDialog,
        QVBoxLayout, QHBoxLayout, QGridLayout, QTabWidget, QStackedWidget, QButtonGroup,
        QScrollArea, QLabel, QLineEdit, QSpinBox, QDoubleSpinBox, QSlider,
        QCheckBox, QComboBox, QPushButton, QTableWidget, QTableWidgetItem,
        QHeaderView, QGroupBox, QFrame, QSizePolicy
    )
except ImportError:
    print("PyQt6 is required. Run 'pip install PyQt6 pynput' or execute 'run.bat'.")
    sys.exit(1)

try:
    from pynput import keyboard, mouse
except ImportError:
    keyboard = None
    mouse = None
    print("Warning: pynput not found. Global hotkeys and mouse triggers disabled; running via system tray.")


# Base Paths
APP_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(APP_DIR, "config.json")
CRASH_GUARD_PATH = os.path.join(APP_DIR, ".crash_guard")
CRASH_LOG_PATH = os.path.join(APP_DIR, "crash.log")
BACKUP_CONFIG_PATH = os.path.join(APP_DIR, "config.json.bak")

# Safe Fallback Defaults
DEFAULT_CONFIG: Dict[str, Any] = {
    "settings": {
        "app_name": "Radial Access",
        "tagline": "Native Windows Quick Launcher",
        "hotkey": "<alt>+g",
        "mouse_trigger": "none",
        "slot_count": 8,
        "layout": "auto",
        "settings_hotkey": "<ctrl>+<alt>+s",
        "outer_radius": 142,
        "inner_radius": 48,
        "center_deadzone": 32,
        "fps_limit": 60,
        "theme": {
            "name": "Arcane Void",
            "background": "#050508",
            "background_alpha": 238,
            "slice_default": "#0c0a14",
            "slice_hover": "#1b132b",
            "accent_color": "#7b4fb0",
            "accent_secondary": "#c09cf2",
            "text_primary": "#f5f3ff",
            "text_secondary": "#cbd5e1",
            "border_color": "#7b4fb0"
        },
        "flick_gestures_enabled": True,
        "hold_to_flick_mode": True,
        "show_direction_hints": True,
        "context_switching_enabled": True,
        "flick_threshold_speed": 450.0,
        "flick_min_distance": 50,
        "hover_tooltip_delay": 0.35,
        "hover_to_open_subfolder": True,
        "hover_subfolder_delay": 0.32,
        "close_on_action": True,
        "sound_enabled": False,
        "auto_trim_memory": True,
        "safe_mode": False
    },

    "items": [
        {
            "id": "browser",
            "label": "Browser",
            "icon": "🌐",
            "color": "#0284c7",
            "type": "url",
            "payload": "https://google.com",
            "description": "Open default web browser"
        },
        {
            "id": "terminal",
            "label": "Terminal",
            "icon": "⚡",
            "color": "#10b981",
            "type": "command",
            "payload": "start wt.exe || start cmd.exe",
            "description": "Open Windows Terminal"
        },
        {
            "id": "vscode",
            "label": "VS Code",
            "icon": "📝",
            "color": "#0ea5e9",
            "type": "command",
            "payload": "code .",
            "description": "Launch Visual Studio Code"
        },
        {
            "id": "calculator",
            "label": "Calculator",
            "icon": "🔢",
            "color": "#f59e0b",
            "type": "system",
            "payload": "calc",
            "description": "Windows Calculator"
        },
        {
            "id": "explorer",
            "label": "Explorer",
            "icon": "📁",
            "color": "#eab308",
            "type": "folder",
            "payload": "explorer",
            "description": "Open File Explorer",
            "children": [
                {
                    "id": "docs",
                    "label": "Documents",
                    "icon": "📄",
                    "color": "#38bdf8",
                    "type": "folder_path",
                    "payload": "%USERPROFILE%\\Documents",
                    "description": "Documents Folder"
                },
                {
                    "id": "downloads",
                    "label": "Downloads",
                    "icon": "📥",
                    "color": "#34d399",
                    "type": "folder_path",
                    "payload": "%USERPROFILE%\\Downloads",
                    "description": "Downloads Folder"
                },
                {
                    "id": "desktop",
                    "label": "Desktop",
                    "icon": "🖥️",
                    "color": "#818cf8",
                    "type": "folder_path",
                    "payload": "%USERPROFILE%\\Desktop",
                    "description": "Desktop Folder"
                },
                {
                    "id": "drivec",
                    "label": "Drive C:",
                    "icon": "💾",
                    "color": "#fbbf24",
                    "type": "folder_path",
                    "payload": "C:\\",
                    "description": "Local Disk (C:)"
                }
            ]
        },
        {
            "id": "notes",
            "label": "Notepad",
            "icon": "📋",
            "color": "#ec4899",
            "type": "system",
            "payload": "notepad",
            "description": "Quick Notepad"
        },
        {
            "id": "snip",
            "label": "Snip Tool",
            "icon": "✂️",
            "color": "#a855f7",
            "type": "system",
            "payload": "screenshot",
            "description": "Windows Snipping Tool"
        },
        {
            "id": "tools",
            "label": "System",
            "icon": "⚙️",
            "color": "#6366f1",
            "type": "sub_menu",
            "description": "System control and tools",
            "children": [
                {
                    "id": "taskmgr",
                    "label": "Task Mgr",
                    "icon": "📊",
                    "color": "#ef4444",
                    "type": "system",
                    "payload": "taskmgr",
                    "description": "Task Manager"
                },
                {
                    "id": "settings",
                    "label": "Settings",
                    "icon": "🛠️",
                    "color": "#3b82f6",
                    "type": "command",
                    "payload": "start ms-settings:",
                    "description": "Windows Settings"
                },
                {
                    "id": "lock",
                    "label": "Lock PC",
                    "icon": "🔒",
                    "color": "#f97316",
                    "type": "system",
                    "payload": "lock",
                    "description": "Lock Workstation"
                },
                {
                    "id": "powershell",
                    "label": "PowerShell",
                    "icon": "💻",
                    "color": "#06b6d4",
                    "type": "command",
                    "payload": "start powershell.exe",
                    "description": "Open PowerShell"
                }
            ]
        }
    ],
    "context_profiles": {
        "code.exe": {
            "title": "VS Code Developer Wheel",
            "items": [
                {"id": "dev_build", "label": "Run Build", "icon": "⚡", "color": "#0ea5e9", "type": "command", "payload": "npm run build", "description": "Run project build"},
                {"id": "dev_terminal", "label": "Terminal", "icon": "💻", "color": "#10b981", "type": "command", "payload": "start wt.exe", "description": "Open Terminal"},
                {"id": "dev_git", "label": "Git Status", "icon": "🌿", "color": "#f97316", "type": "command", "payload": "git status", "description": "Git Status"},
                {"id": "dev_dev", "label": "Dev Server", "icon": "🚀", "color": "#eab308", "type": "command", "payload": "npm run dev", "description": "Start Dev Server"},
                {"id": "dev_format", "label": "Format", "icon": "✨", "color": "#8b5cf6", "type": "command", "payload": "npx prettier --write .", "description": "Format code"},
                {"id": "dev_docker", "label": "Docker", "icon": "🐳", "color": "#38bdf8", "type": "command", "payload": "docker ps", "description": "Docker Containers"},
                {"id": "dev_github", "label": "GitHub", "icon": "🔗", "color": "#a855f7", "type": "url", "payload": "https://github.com", "description": "Open GitHub"},
                {"id": "dev_notes", "label": "Scratchpad", "icon": "📝", "color": "#64748b", "type": "system", "payload": "notepad", "description": "Dev Scratchpad"}
            ]
        },
        "figma.exe": {
            "title": "Figma Designer Wheel",
            "items": [
                {"id": "des_frame", "label": "Frame", "icon": "📐", "color": "#f43f5e", "type": "command", "payload": "", "description": "Create Frame"},
                {"id": "des_color", "label": "Color Lab", "icon": "🎨", "color": "#fbbf24", "type": "system", "payload": "calc", "description": "Color Palette"},
                {"id": "des_autolayout", "label": "Auto Layout", "icon": "🗂️", "color": "#38bdf8", "type": "command", "payload": "", "description": "Auto Layout"},
                {"id": "des_export", "label": "Export", "icon": "📤", "color": "#10b981", "type": "command", "payload": "", "description": "Export assets"},
                {"id": "des_snip", "label": "Screen Snip", "icon": "✂️", "color": "#8b5cf6", "type": "system", "payload": "screenshot", "description": "Screen Snipping Tool"},
                {"id": "des_docs", "label": "Tokens", "icon": "📋", "color": "#ec4899", "type": "system", "payload": "notepad", "description": "Design Tokens"},
                {"id": "des_zoom", "label": "Zoom Fit", "icon": "🔍", "color": "#06b6d4", "type": "command", "payload": "", "description": "Zoom to Fit"},
                {"id": "des_palette", "label": "Color Lab", "icon": "🎨", "color": "#f43f5e", "type": "url", "payload": "https://coolors.co", "description": "Color Palette Generator"}
            ]
        }
    }
}


# Known Safe Mode Minimal Items
SAFE_MODE_ITEMS: List[Dict[str, Any]] = [
    {"id": "notepad", "label": "Notepad", "icon": "📋", "color": "#38bdf8", "type": "system", "payload": "notepad", "description": "Safe Mode Notepad"},
    {"id": "calc", "label": "Calculator", "icon": "🔢", "color": "#f59e0b", "type": "system", "payload": "calc", "description": "Safe Mode Calculator"},
    {"id": "cmd", "label": "Terminal", "icon": "⚡", "color": "#10b981", "type": "command", "payload": "cmd.exe", "description": "Safe Mode Command Prompt"},
    {"id": "explorer", "label": "Explorer", "icon": "📁", "color": "#eab308", "type": "system", "payload": "explorer", "description": "Safe Mode Explorer"},
    {"id": "settings_safe", "label": "Settings", "icon": "⚙️", "color": "#818cf8", "type": "custom", "payload": "open_settings", "description": "Open User Settings Window"}
]

# Preset Color Themes
THEME_PRESETS: Dict[str, Dict[str, Any]] = {
    "Arcane Void": {
        "background": "#050508",
        "background_alpha": 238,
        "slice_default": "#0c0a14",
        "slice_hover": "#1b132b",
        "accent_color": "#7b4fb0",
        "accent_secondary": "#c09cf2",
        "text_primary": "#f5f3ff",
        "text_secondary": "#cbd5e1",
        "border_color": "#7b4fb0"
    },
    "Obsidian Sky": {
        "background": "#0b0f19",
        "background_alpha": 235,
        "slice_default": "#131b2e",
        "slice_hover": "#1e293b",
        "accent_color": "#0284c7",
        "accent_secondary": "#6366f1",
        "text_primary": "#f8fafc",
        "text_secondary": "#94a3b8",
        "border_color": "#334155"
    },
    "Cyberpunk Neon": {
        "background": "#140c1d",
        "background_alpha": 240,
        "slice_default": "#241335",
        "slice_hover": "#3b1754",
        "accent_color": "#e11d48",
        "accent_secondary": "#facc15",
        "text_primary": "#ffffff",
        "text_secondary": "#e9d5ff",
        "border_color": "#701a75"
    },
    "Nordic Frost": {
        "background": "#0e1726",
        "background_alpha": 235,
        "slice_default": "#182438",
        "slice_hover": "#24344d",
        "accent_color": "#2dd4bf",
        "accent_secondary": "#38bdf8",
        "text_primary": "#f0fdfa",
        "text_secondary": "#99f6e4",
        "border_color": "#1e3a5f"
    },
    "Matrix Emerald": {
        "background": "#05150d",
        "background_alpha": 240,
        "slice_default": "#0b2918",
        "slice_hover": "#123f26",
        "accent_color": "#10b981",
        "accent_secondary": "#4ade80",
        "text_primary": "#ecfdf5",
        "text_secondary": "#a7f3d0",
        "border_color": "#065f46"
    },
    "Twilight Amber": {
        "background": "#1c1408",
        "background_alpha": 240,
        "slice_default": "#2c1f0c",
        "slice_hover": "#452f12",
        "accent_color": "#f59e0b",
        "accent_secondary": "#fb923c",
        "text_primary": "#fffbeb",
        "text_secondary": "#fde68a",
        "border_color": "#78350f"
    },
    "Obsidian Mono": {
        "background": "#070709",
        "background_alpha": 240,
        "slice_default": "#121216",
        "slice_hover": "#1e1e26",
        "accent_color": "#e4e4e7",
        "accent_secondary": "#a1a1aa",
        "text_primary": "#fafafa",
        "text_secondary": "#a1a1aa",
        "border_color": "#2b2b34"
    },
    "Pure Monolith": {
        "background": "#030304",
        "background_alpha": 246,
        "slice_default": "#0c0c0f",
        "slice_hover": "#1d1d24",
        "accent_color": "#ffffff",
        "accent_secondary": "#d4d4d8",
        "text_primary": "#ffffff",
        "text_secondary": "#a1a1aa",
        "border_color": "#3f3f46"
    },
    "Cobalt Steel": {
        "background": "#060b18",
        "background_alpha": 240,
        "slice_default": "#0e172c",
        "slice_hover": "#19294d",
        "accent_color": "#3b82f6",
        "accent_secondary": "#60a5fa",
        "text_primary": "#eff6ff",
        "text_secondary": "#93c5fd",
        "border_color": "#1e3a8a"
    },
    "Ultraviolet Dusk": {
        "background": "#0b0716",
        "background_alpha": 240,
        "slice_default": "#160e2b",
        "slice_hover": "#28194c",
        "accent_color": "#a855f7",
        "accent_secondary": "#c084fc",
        "text_primary": "#faf5ff",
        "text_secondary": "#d8b4fe",
        "border_color": "#581c87"
    },
    "Crimson Velvet": {
        "background": "#12070b",
        "background_alpha": 240,
        "slice_default": "#220c14",
        "slice_hover": "#381421",
        "accent_color": "#f43f5e",
        "accent_secondary": "#fb7185",
        "text_primary": "#fff1f2",
        "text_secondary": "#fda4af",
        "border_color": "#881337"
    },
    "Sakura Night": {
        "background": "#120911",
        "background_alpha": 240,
        "slice_default": "#22101f",
        "slice_hover": "#3a1b34",
        "accent_color": "#f472b6",
        "accent_secondary": "#f9a8d4",
        "text_primary": "#fdf2f8",
        "text_secondary": "#f9a8d4",
        "border_color": "#831843"
    },
    "Mint Slate": {
        "background": "#070f0d",
        "background_alpha": 240,
        "slice_default": "#0f201b",
        "slice_hover": "#18332b",
        "accent_color": "#34d399",
        "accent_secondary": "#6ee7b7",
        "text_primary": "#ecfdf5",
        "text_secondary": "#a7f3d0",
        "border_color": "#065f46"
    }
}


# ============================================================================
# MEMORY MANAGEMENT HELPERS
# ============================================================================

def get_process_memory_mb() -> float:
    """Returns current process working set memory in Megabytes."""
    try:
        if sys.platform == "win32":
            class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
                _fields_ = [
                    ('cb', ctypes.c_ulong),
                    ('PageFaultCount', ctypes.c_ulong),
                    ('PeakWorkingSetSize', ctypes.c_size_t),
                    ('WorkingSetSize', ctypes.c_size_t),
                    ('QuotaPeakPagedPoolUsage', ctypes.c_size_t),
                    ('QuotaPagedPoolUsage', ctypes.c_size_t),
                    ('QuotaPeakNonPagedPoolUsage', ctypes.c_size_t),
                    ('QuotaNonPagedPoolUsage', ctypes.c_size_t),
                    ('PagefileUsage', ctypes.c_size_t),
                    ('PeakPagefileUsage', ctypes.c_size_t),
                ]
            counters = PROCESS_MEMORY_COUNTERS()
            counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
            handle = ctypes.windll.kernel32.GetCurrentProcess()
            if ctypes.windll.psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
                return round(counters.WorkingSetSize / (1024 * 1024), 2)
    except Exception:
        pass
    return 0.0


def trim_process_memory():
    """Forces garbage collection and releases unreferenced physical memory to Windows OS."""
    gc.collect()
    try:
        if sys.platform == "win32":
            handle = ctypes.windll.kernel32.GetCurrentProcess()
            ctypes.windll.kernel32.SetProcessWorkingSetSize(handle, ctypes.c_size_t(-1), ctypes.c_size_t(-1))
    except Exception:
        pass


def get_foreground_process_name() -> str:
    """Detects active foreground executable on Windows for context-aware wheel profiles."""
    if sys.platform != "win32":
        return "global"
    try:
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return "global"
        pid = ctypes.c_ulong()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if not pid.value:
            return "global"

        # PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        h_process = kernel32.OpenProcess(0x1000, False, pid.value)
        if not h_process:
            return "global"

        buf = ctypes.create_unicode_buffer(512)
        size = ctypes.c_ulong(512)
        if kernel32.QueryFullProcessImageNameW(h_process, 0, buf, ctypes.byref(size)):
            exe_path = buf.value
            kernel32.CloseHandle(h_process)
            return os.path.basename(exe_path).lower()
        kernel32.CloseHandle(h_process)
    except Exception:
        pass
    return "global"



# ============================================================================
# SAFE MODE & CRASH GUARD SUBSYSTEM
# ============================================================================

class CrashGuard:
    """Tracks clean application lifecycle to detect abnormal termination and provide recovery."""
    @staticmethod
    def set_running_flag():
        try:
            with open(CRASH_GUARD_PATH, "w", encoding="utf-8") as f:
                f.write(f"PID={os.getpid()}\nSTART_TIME={time.time()}\nDATE={time.ctime()}\n")
        except Exception as e:
            print(f"[CrashGuard] Notice: unable to write lockfile: {e}")

    @staticmethod
    def remove_running_flag():
        try:
            if os.path.exists(CRASH_GUARD_PATH):
                os.remove(CRASH_GUARD_PATH)
        except Exception:
            pass

    @staticmethod
    def check_previous_crash() -> bool:
        """Returns True if the application did not exit cleanly last time."""
        return os.path.exists(CRASH_GUARD_PATH)

    @staticmethod
    def log_crash(exc_type, exc_val, exc_tb):
        """Logs detailed unhandled exception to crash.log."""
        try:
            with open(CRASH_LOG_PATH, "a", encoding="utf-8") as f:
                f.write("\n" + "=" * 60 + "\n")
                f.write(f"RADIAL ACCESS CRASH REPORT - {time.ctime()}\n")
                f.write(f"Python: {sys.version}\nPlatform: {sys.platform}\n")
                f.write("Traceback:\n")
                traceback.print_exception(exc_type, exc_val, exc_tb, file=f)
                f.write("=" * 60 + "\n")
        except Exception:
            pass


# Global Unhandled Exception Hook
def global_exception_hook(exc_type, exc_val, exc_tb):
    CrashGuard.log_crash(exc_type, exc_val, exc_tb)
    print(f"\n[FATAL CRASH DETECTED] {exc_type.__name__}: {exc_val}")
    traceback.print_exception(exc_type, exc_val, exc_tb)

    # Show recovery prompt to user if Qt application is active
    app_inst = QApplication.instance()
    if app_inst:
        try:
            msg = QMessageBox()
            msg.setIcon(QMessageBox.Icon.Critical)
            msg.setWindowTitle("Radial Access - Crash Detected")
            msg.setText("Radial Access encountered an unexpected error.")
            msg.setInformativeText(
                f"Error: {exc_val}\n\nA crash report has been saved to '{CRASH_LOG_PATH}'.\n"
                "Would you like to restart Radial Access in Safe Mode?"
            )
            restart_btn = msg.addButton("Restart in Safe Mode", QMessageBox.ButtonRole.AcceptRole)
            exit_btn = msg.addButton("Exit", QMessageBox.ButtonRole.RejectRole)
            msg.exec()

            if msg.clickedButton() == restart_btn:
                CrashGuard.remove_running_flag()
                subprocess.Popen([sys.executable, __file__, "--safe-mode"])
        except Exception:
            pass
    sys.exit(1)

sys.excepthook = global_exception_hook
atexit.register(CrashGuard.remove_running_flag)


# ============================================================================
# CONFIGURATION MANAGEMENT
# ============================================================================

def load_config(force_safe_mode: bool = False) -> Tuple[Dict[str, Any], bool]:
    """Loads configuration, recovering seamlessly if config is corrupted."""
    is_safe = force_safe_mode
    if force_safe_mode:
        cfg = json.loads(json.dumps(DEFAULT_CONFIG))
        cfg["settings"]["safe_mode"] = True
        return cfg, True

    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f)
                # Verify schema integrity
                if "settings" not in cfg or "items" not in cfg:
                    raise ValueError("Config missing essential root keys.")
                return cfg, bool(cfg.get("settings", {}).get("safe_mode", False))
        except Exception as e:
            print(f"[Radial Access] Error parsing config.json: {e}")
            try:
                # Backup corrupted config
                corrupt_backup = f"{CONFIG_PATH}.corrupt.{int(time.time())}"
                if os.path.exists(CONFIG_PATH):
                    os.rename(CONFIG_PATH, corrupt_backup)
                    print(f"[Radial Access] Corrupted config quarantined to: {corrupt_backup}")
            except Exception:
                pass
            is_safe = True
    else:
        try:
            with open(CONFIG_PATH, "w", encoding="utf-8") as f:
                json.dump(DEFAULT_CONFIG, f, indent=2)
        except Exception as e:
            print(f"[Radial Access] Failed to initialize default config.json: {e}")

    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if is_safe:
        cfg["settings"]["safe_mode"] = True
    return cfg, is_safe


def save_config(config_dict: Dict[str, Any]) -> bool:
    """Safely saves configuration dictionary to config.json with backup."""
    try:
        # Create quick backup first
        if os.path.exists(CONFIG_PATH):
            with open(CONFIG_PATH, "r", encoding="utf-8") as f_in:
                old_data = f_in.read()
            with open(BACKUP_CONFIG_PATH, "w", encoding="utf-8") as f_bak:
                f_bak.write(old_data)

        with open(CONFIG_PATH, "w", encoding="utf-8") as f_out:
            json.dump(config_dict, f_out, indent=2)
        return True
    except Exception as e:
        print(f"[Radial Access] Failed to save config: {e}")
        return False


# ============================================================================
# ACTION EXECUTOR
# ============================================================================

class SignalBridge(QObject):
    """Bridges background thread events to the Qt main thread."""
    trigger_radial = pyqtSignal()
    open_settings = pyqtSignal()
    reload_requested = pyqtSignal()


class ActionExecutor:
    """Executes native Windows actions safely with error containment."""
    @staticmethod
    def execute(item: Dict[str, Any], bridge: Optional[SignalBridge] = None) -> None:
        item_type = item.get("type", "command")
        payload = item.get("payload", "")

        try:
            if item_type == "url":
                if payload:
                    webbrowser.open(payload)
            elif item_type in ("folder_path", "folder"):
                if payload:
                    expanded = os.path.expandvars(payload)
                    if os.path.exists(expanded):
                        os.startfile(expanded)
                    else:
                        subprocess.Popen(f'explorer "{expanded}"', shell=True)
                else:
                    subprocess.Popen('explorer.exe')
            elif item_type == "command":
                if payload:
                    subprocess.Popen(payload, shell=True)
            elif item_type == "system":
                if payload == "lock":
                    try:
                        ctypes.windll.user32.LockWorkStation()
                    except Exception:
                        pass
                elif payload == "calc":
                    subprocess.Popen("calc.exe", shell=True)
                elif payload == "notepad":
                    subprocess.Popen("notepad.exe", shell=True)
                elif payload == "taskmgr":
                    subprocess.Popen("taskmgr.exe", shell=True)
                elif payload == "screenshot":
                    subprocess.Popen("explorer.exe ms-screenclip:", shell=True)
                elif payload == "explorer":
                    subprocess.Popen("explorer.exe", shell=True)
                else:
                    subprocess.Popen(payload, shell=True)
            elif item_type == "custom":
                if payload == "open_settings" and bridge:
                    bridge.open_settings.emit()
        except Exception as e:
            print(f"[Radial Access] Failed to execute {item.get('label')}: {e}")


# ============================================================================
# ARCANE MAGIC CIRCLE TUNABLES & VECTOR GLYPH PACK
# ============================================================================

ARCANE_CIRCLE_CONFIG: Dict[str, Any] = {
    "accent_color": "#7b4fb0",
    "accent_bright": "#c09cf2",
    "glow_intensity": 0.85,
    "outer_ring_deg_per_sec": 6.2,
    "middle_ring_deg_per_sec": -10.4,
    "inner_geom_deg_per_sec": 9.8,
    "inner_astrolabe_deg_per_sec": -14.5,
    "hub_outer_deg_per_sec": 13.8,
    "hub_hex_deg_per_sec": -20.0,
    "hub_tri_deg_per_sec": 32.7,
    "hub_core_deg_per_sec": -24.0,
    "open_duration_sec": 0.25,
    "close_duration_sec": 0.15,
    "frame_budget_ms": 28.0,
}

# (spin_multiplier, pulse_multiplier) by inner hub menu state
ARCANE_HUB_SPEEDS: Dict[str, Tuple[float, float]] = {
    "opening": (1.85, 1.50),
    "open": (1.00, 1.00),
    "hovering": (2.85, 2.25),
    "pending_folder": (4.10, 3.10),
    "closing": (0.00, 0.00),
}

ARCANE_ROMAN_MARKS = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"]

# Sharp vector geometry in [-10, 10] space: (polylines, circles(cx, cy, r), dots(cx, cy))
ELDER_FUTHARK_DEFS: List[Dict[str, Any]] = [
    {"id": "fehu", "lines": [[(-4, -8.5), (-4, 8.5)], [(-4, -3), (4.5, -8)], [(-4, 2), (4.5, -3)]], "dots": [(-4, -8.5), (4.5, -8)]},
    {"id": "uruz", "lines": [[(-4.5, 8.5), (-4.5, -8), (4.5, -1.5), (4.5, 8.5)]], "dots": [(-4.5, 8.5), (4.5, 8.5)]},
    {"id": "thurisaz", "lines": [[(-3.5, -8.5), (-3.5, 8.5)], [(-3.5, -3.8), (4.5, 0), (-3.5, 3.8)]], "dots": [(4.5, 0)]},
    {"id": "ansuz", "lines": [[(-4, -8.5), (-4, 8.5)], [(-4, -7), (4.5, -2)], [(-4, -1.5), (4.5, 3.5)]], "dots": [(4.5, -2), (4.5, 3.5)]},
    {"id": "raido", "lines": [[(-4, -8.5), (-4, 8.5)], [(-4, -8), (4.5, -3.5), (-4, 0.5), (4.5, 8.5)]], "dots": [(-4, -8.5), (4.5, 8.5)]},
    {"id": "kenaz", "lines": [[(4, -7.5), (-4.5, 0), (4, 7.5)]], "dots": [(-4.5, 0)]},
    {"id": "gebo", "lines": [[(-5.2, -7.8), (5.2, 7.8)], [(5.2, -7.8), (-5.2, 7.8)]], "dots": [(0, 0)]},
    {"id": "wunjo", "lines": [[(-3.5, -8.5), (-3.5, 8.5)], [(-3.5, -8), (4.5, -3.2), (-3.5, 1.2)]], "dots": [(4.5, -3.2)]},
    {"id": "hagalaz", "lines": [[(-4.5, -8.5), (-4.5, 8.5)], [(4.5, -8.5), (4.5, 8.5)], [(-4.5, -2), (4.5, 2.5)]]},
    {"id": "nauthiz", "lines": [[(0, -8.5), (0, 8.5)], [(-5.2, -2.5), (5.2, 2.5)]], "dots": [(0, -8.5), (0, 8.5)]},
    {"id": "isa", "lines": [[(0, -8.5), (0, 8.5)], [(-2.2, -8.5), (2.2, -8.5)], [(-2.2, 8.5), (2.2, 8.5)]], "dots": [(0, 0)]},
    {"id": "jera", "lines": [[(-1.5, -8), (4, -3.2), (-1.5, 1.6)], [(1.5, -1.6), (-4, 3.2), (1.5, 8)]]},
    {"id": "eihwaz", "lines": [[(0, -8.5), (0, 8.5)], [(0, -8), (4.5, -4.2)], [(0, 8), (-4.5, 4.2)]], "dots": [(4.5, -4.2), (-4.5, 4.2)]},
    {"id": "perthro", "lines": [[(-4, -8.5), (-4, 8.5)], [(-4, -8), (4.2, -4.2), (-0.5, -1.4)], [(-4, 8), (4.2, 4.2), (-0.5, 1.4)]]},
    {"id": "algiz", "lines": [[(0, -8.5), (0, 8.5)], [(0, -1.2), (-5.2, -7.2)], [(0, -1.2), (5.2, -7.2)]], "dots": [(-5.2, -7.2), (5.2, -7.2), (0, -8.5)]},
    {"id": "sowilo", "lines": [[(4, -8), (-3.8, -1), (3.8, 1), (-4, 8)]], "dots": [(4, -8), (-4, 8)]},
    {"id": "tiwaz", "lines": [[(0, -8), (0, 8.5)], [(-5.2, -2.8), (0, -8), (5.2, -2.8)]], "dots": [(0, -8)]},
    {"id": "berkano", "lines": [[(-3.8, -8.5), (-3.8, 8.5)], [(-3.8, -8), (4, -3.8), (-3.8, 0), (4, 4.2), (-3.8, 8)]]},
    {"id": "ehwaz", "lines": [[(-4.8, -8.5), (-4.8, 8.5)], [(4.8, -8.5), (4.8, 8.5)], [(-4.8, -8), (0, -2), (4.8, -8)]]},
    {"id": "mannaz", "lines": [[(-4.8, -8.5), (-4.8, 8.5)], [(4.8, -8.5), (4.8, 8.5)], [(-4.8, -7.8), (4.8, 1.2)], [(4.8, -7.8), (-4.8, 1.2)]]},
    {"id": "laguz", "lines": [[(-3.5, -8.5), (-3.5, 8.5)], [(-3.5, -8), (4.5, -2.2)]], "dots": [(-3.5, 8.5), (4.5, -2.2)]},
    {"id": "ingwaz", "lines": [[(0, -6.2), (5.2, 0), (0, 6.2), (-5.2, 0), (0, -6.2)]], "dots": [(0, 0)]},
    {"id": "othala", "lines": [[(0, -8), (4.8, -2.8), (-4.8, 8)], [(0, -8), (-4.8, -2.8), (4.8, 8)]], "dots": [(0, -8)]},
    {"id": "dagaz", "lines": [[(-4.8, -7.8), (-4.8, 7.8), (4.8, -7.8), (4.8, 7.8), (-4.8, -7.8)]]},
]

ALCHEMICAL_DEFS: List[Dict[str, Any]] = [
    {"id": "alch-fire", "lines": [[(0, -7.5), (6.8, 5.2), (-6.8, 5.2), (0, -7.5)]], "dots": [(0, 1.2)]},
    {"id": "alch-water", "lines": [[(-6.8, -5.2), (6.8, -5.2), (0, 7.5), (-6.8, -5.2)]], "dots": [(0, -1.2)]},
    {"id": "alch-air", "lines": [[(0, -7.5), (6.8, 5.2), (-6.8, 5.2), (0, -7.5)], [(-5.4, -0.8), (5.4, -0.8)]]},
    {"id": "alch-earth", "lines": [[(-6.8, -5.2), (6.8, -5.2), (0, 7.5), (-6.8, -5.2)], [(-5.4, 0.8), (5.4, 0.8)]]},
    {"id": "alch-salt", "circles": [(0.0, 0.0, 6.2)], "lines": [[(-6.2, 0), (6.2, 0)]]},
    {"id": "alch-sulphur", "lines": [[(0, -7.8), (5.2, 0.4), (-5.2, 0.4), (0, -7.8)], [(0, 0.4), (0, 8.2)], [(-3.8, 4.8), (3.8, 4.8)]]},
    {"id": "alch-mercury", "circles": [(0.0, 0.0, 4.2)], "lines": [[(-4.8, -7.4), (-2.2, -5.0), (0, -4.3), (2.2, -5.0), (4.8, -7.4)], [(0, 4.2), (0, 8.8)], [(-3.4, 6.6), (3.4, 6.6)]]},
    {"id": "alch-sol", "circles": [(0.0, 0.0, 6.2)], "dots": [(0, 0)]},
]

_GLYPH_PATH_CACHE: Dict[str, Tuple[QPainterPath, List[Tuple[float, float]]]] = {}


def get_cached_glyph_path(glyph_def: Dict[str, Any]) -> Tuple[QPainterPath, List[Tuple[float, float]]]:
    gid = glyph_def["id"]
    if gid in _GLYPH_PATH_CACHE:
        return _GLYPH_PATH_CACHE[gid]

    path = QPainterPath()
    for poly in glyph_def.get("lines", []):
        if not poly:
            continue
        path.moveTo(poly[0][0], poly[0][1])
        for px, py in poly[1:]:
            path.lineTo(px, py)
    for cx, cy, r in glyph_def.get("circles", []):
        path.addEllipse(QPointF(cx, cy), r, r)

    dots = list(glyph_def.get("dots", []))
    _GLYPH_PATH_CACHE[gid] = (path, dots)
    return path, dots


def _shortest_angle_diff(a: float, b: float) -> float:
    return abs((((a - b) % 360.0) + 540.0) % 360.0 - 180.0)


def _mix_qcolor(c1: QColor, c2: QColor, t: float) -> QColor:
    t = max(0.0, min(1.0, float(t)))
    return QColor(
        int(round(c1.red() + (c2.red() - c1.red()) * t)),
        int(round(c1.green() + (c2.green() - c1.green()) * t)),
        int(round(c1.blue() + (c2.blue() - c1.blue()) * t)),
        int(round(c1.alpha() + (c2.alpha() - c1.alpha()) * t)),
    )


# ============================================================================
# RADIAL MENU WIDGET (ARCANE MAGIC CIRCLE & ZERO-IDLE MEMORY OPTIMIZED)
# ============================================================================

class RadialMenuWidget(QWidget):
    """
    High-performance, anti-aliased native Arcane Magic Circle radial overlay.
    Features:
    - Layered concentric rings with Elder Futhark runes, Roman numerals, satellite sigils,
      and sacred octagram/astrolabe mandala cached in QPainterPaths.
    - Animated multi-layered alchemical inner-hub sigil that smoothly shifts speed & pulse
      across opening, open, hovering, and pending-folder states without angle snapping.
    - Offscreen QPixmap ambient bloom cache + auto-throttling 60fps -> 30fps on slow frames.
    - Zero-idle footprint: anim_timer halts immediately on hide and trims working set memory.
    """
    def __init__(self, config: Dict[str, Any], is_safe_mode: bool, bridge: SignalBridge):
        super().__init__()
        self.config = config
        self.is_safe_mode = is_safe_mode
        self.bridge = bridge

        self.settings = config.get("settings", {})
        if self.is_safe_mode:
            self.root_items = list(SAFE_MODE_ITEMS)
        else:
            self.root_items = config.get("items", [])

        # Submenu navigation stack: list of (parent_title, items_list)
        self.menu_stack: List[Tuple[str, List[Dict[str, Any]]]] = []

        # Dimensions (clamp slot_count 4..16)
        self.slot_count = max(4, min(16, int(self.settings.get("slot_count", len(self.root_items) or 8))))
        if not self.is_safe_mode:
            self.root_items = self.root_items[:self.slot_count]
        self.current_items: List[Dict[str, Any]] = list(self.root_items)
        self.current_title: str = "Safe Mode" if self.is_safe_mode else self.settings.get("app_name", "Radial Access")

        self.outer_radius = self.settings.get("outer_radius", 142)
        self.inner_radius = self.settings.get("inner_radius", 48)
        self.deadzone_radius = self.settings.get("center_deadzone", 32)
        is_dual_init = self.slot_count > 12 or len(self.current_items) > 12
        wheel_r = self._compute_wheel_radius(is_dual_init)
        self.dialog_size = int((wheel_r + 50.0) * 2)
        self.center_pt = QPointF(self.dialog_size / 2.0, self.dialog_size / 2.0)

        # Hover & Flick Gesture state (bounded to max 8 samples)
        self.hovered_index = -1
        self.hover_start_time = 0.0
        self.mouse_trail: List[Tuple[float, float, float]] = []
        self._suppress_next_release = False
        self._flick_cooldown_until = 0.0
        self._tooltip_shown_for_hover = False
        self._subfolder_dwell_triggered_for = -1
        self._pending_folder_index = -1

        # Arcane Ring & Inner Hub continuous rotation accumulators (zero snap on speed shifts)
        self._outer_angle = 0.0
        self._middle_angle = 0.0
        self._inner_angle = 0.0
        self._astrolabe_angle = 0.0
        self._hub_outer_angle = 0.0
        self._hub_hex_angle = 0.0
        self._hub_tri_angle = 0.0
        self._hub_core_angle = 0.0
        self._hub_pulse_phase = 0.0

        # Open/Close lifecycle transitions
        self._opening = False
        self._open_start_time = 0.0
        self._open_progress = 1.0
        self._closing = False
        self._close_start_time = 0.0
        self._close_progress = 1.0
        self._last_tick_time = 0.0
        self._last_perf_time = 0.0
        self._slow_frame_streak = 0
        self._fast_frame_streak = 0
        self._throttled_30fps = False

        # Smooth 60 FPS exponential damping state (node hover weights, reticle & hub veil)
        self._node_hover_weights: Dict[int, float] = {}
        self._reticle_angle: float = 0.0
        self._reticle_alpha: float = 0.0
        self._dim_core_alpha: float = 0.0

        # Pre-cached QFont & QFontMetrics instances (zero per-frame QFont allocations)
        self._font_icon_single = QFont("Segoe UI Emoji", 12)
        self._font_icon_compact = QFont("Segoe UI Emoji", 11)
        self._font_icon_hub = QFont("Segoe UI Emoji", 12)
        self._font_label_single = QFont("Segoe UI", 9, QFont.Weight.Medium)
        self._font_label_single_hover = QFont("Segoe UI", 9, QFont.Weight.DemiBold)
        self._font_label_dual = QFont("Segoe UI", 8, QFont.Weight.Medium)
        self._font_label_dual_hover = QFont("Segoe UI", 8, QFont.Weight.DemiBold)
        self._font_badge = QFont("Consolas", 7, QFont.Weight.Bold)
        self._font_hub_item = QFont("Segoe UI", 8, QFont.Weight.Bold)
        self._font_hub_hint = QFont("Consolas", 7)
        self._font_hub_back_arrow = QFont("Segoe UI", 12, QFont.Weight.Bold)
        self._font_hub_back_title = QFont("Segoe UI", 8, QFont.Weight.DemiBold)
        self._font_hub_brand = QFont("Segoe UI", 7, QFont.Weight.Bold)
        self._font_safe_banner = QFont("Segoe UI", 8, QFont.Weight.Bold)
        self._font_tooltip = QFont("Segoe UI", 9)
        self._fm_tooltip = QFontMetrics(self._font_tooltip)

        # Pre-computed Arcane Geometry & Offscreen Bloom Cache
        self._arcane_cache: Optional[Dict[str, Any]] = None
        self._arcane_cache_key: Optional[Tuple[int, int, int, bool]] = None
        self._aura_pixmap: Optional[QPixmap] = None
        self._aura_pixmap_key: Optional[Tuple[int, str, str]] = None

        # Configure Frameless Window
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint |
            Qt.WindowType.WindowStaysOnTopHint |
            Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setMouseTracking(False)
        self.resize(int(self.dialog_size), int(self.dialog_size))

        # Animation Timer (PreciseTimer at 60 FPS while visible; immediately stopped on hide)
        self.anim_timer = QTimer(self)
        self._sync_timer_config()
        self.anim_timer.timeout.connect(self.on_anim_tick)

        # Single-Shot Idle Memory Trim Timer (fires once after close; zero periodic background wakeups)
        self.idle_memory_timer = QTimer(self)
        self.idle_memory_timer.setSingleShot(True)
        self.idle_memory_timer.setInterval(1500)
        self.idle_memory_timer.timeout.connect(self.on_idle_memory_check)

    def _target_timer_interval_ms(self) -> int:
        if self.is_safe_mode:
            return 50
        fps = int(self.settings.get("fps_limit", 60))
        if fps <= 15:
            return 66
        if fps <= 30 or self._throttled_30fps:
            return 33
        return 16

    def _sync_timer_config(self):
        """Uses Windows PreciseTimer for smooth 60 FPS (~16ms) instead of ~15.6ms CoarseTimer jitter."""
        interval = self._target_timer_interval_ms()
        fps = int(self.settings.get("fps_limit", 60))
        use_precise = (not self.is_safe_mode) and fps > 30 and (not self._throttled_30fps)
        self.anim_timer.setTimerType(Qt.TimerType.PreciseTimer if use_precise else Qt.TimerType.CoarseTimer)
        self.anim_timer.setInterval(interval)

    def _compute_wheel_radius(self, is_dual: bool) -> float:
        base_out = float(self.outer_radius)
        if is_dual:
            return max(218.0, base_out * 1.48)
        return max(192.0, base_out * 1.38)

    def _compute_hub_radius(self, is_dual: bool) -> float:
        if is_dual:
            return 42.0
        return max(46.0, min(58.0, float(self.inner_radius) * 0.98))

    def _update_canvas_for_count(self, item_count: int):
        """Ensures window canvas fits single or dual-ring arcane magic circle without clipping."""
        is_dual = item_count > 12 or self.slot_count > 12
        wheel_r = self._compute_wheel_radius(is_dual)
        target_size = int((wheel_r + 50.0) * 2)
        if target_size != int(self.dialog_size):
            self.dialog_size = target_size
            self.center_pt = QPointF(self.dialog_size / 2.0, self.dialog_size / 2.0)
            self.resize(int(self.dialog_size), int(self.dialog_size))
            self._arcane_cache = None
            self._aura_pixmap = None

    def _get_arcane_geometry(self, wheel_r: float, hub_r: float, is_dual: bool) -> Dict[str, Any]:
        key = (int(round(wheel_r)), int(round(hub_r)), int(self.dialog_size), is_dual)
        if self._arcane_cache is not None and self._arcane_cache_key == key:
            return self._arcane_cache

        outer_r = wheel_r
        outer_inner_r = wheel_r * 0.948
        roman_r = wheel_r * 0.974
        outer_rune_r = wheel_r * 0.883

        middle_outer_r = wheel_r * 0.800
        middle_inner_r = wheel_r * 0.728
        middle_rune_r = wheel_r * 0.764
        satellite_r = wheel_r * 0.800

        node_orbit_single_r = wheel_r * 0.650
        node_orbit_dual_inner_r = wheel_r * 0.475
        node_orbit_dual_outer_r = wheel_r * 0.785

        inner_astrolabe_r = wheel_r * 0.484
        inner_geom_r = wheel_r * 0.432
        inner_core_r = wheel_r * 0.344
        hub_collar_r = hub_r + 6.5

        # 72 degree ticks cached into 2 QPainterPaths (origin 0,0)
        major_ticks_path = QPainterPath()
        minor_ticks_path = QPainterPath()
        for i in range(72):
            ang = math.radians(i * 5.0 - 90.0)
            major = (i % 6 == 0)
            medium = (not major) and (i % 3 == 0)
            r_start = outer_r
            r_end = (outer_inner_r - 5.0) if major else ((outer_inner_r - 1.5) if medium else (outer_r - 3.5))
            cos_a, sin_a = math.cos(ang), math.sin(ang)
            target_path = major_ticks_path if major else minor_ticks_path
            target_path.moveTo(r_start * cos_a, r_start * sin_a)
            target_path.lineTo(r_end * cos_a, r_end * sin_a)

        # 24 Elder Futhark outer rune placements + separator dots
        outer_rune_scale = max(0.56, wheel_r * 0.0031)
        outer_runes = []
        step_outer = 360.0 / len(ELDER_FUTHARK_DEFS)
        for idx, gdef in enumerate(ELDER_FUTHARK_DEFS):
            deg = idx * step_outer
            rad = math.radians(deg - 90.0)
            dot_rad = math.radians(deg + step_outer / 2.0 - 90.0)
            outer_runes.append({
                "def": gdef,
                "angle": deg,
                "x": outer_rune_r * math.cos(rad),
                "y": outer_rune_r * math.sin(rad),
                "scale": outer_rune_scale,
                "dot_x": outer_rune_r * math.cos(dot_rad),
                "dot_y": outer_rune_r * math.sin(dot_rad),
            })

        # 12 Roman numerals around outer double ring
        roman_marks = []
        for idx, lbl in enumerate(ARCANE_ROMAN_MARKS):
            deg = idx * 30.0
            rad = math.radians(deg - 90.0)
            roman_marks.append({
                "label": lbl,
                "angle": deg,
                "x": roman_r * math.cos(rad),
                "y": roman_r * math.sin(rad),
            })

        # 18 Middle ring alchemical/rune placements + 6 Satellite Sigil circles
        combined_glyphs = ALCHEMICAL_DEFS + ELDER_FUTHARK_DEFS
        middle_rune_scale = max(0.48, wheel_r * 0.00265)
        middle_runes = []
        for idx in range(18):
            deg = idx * 20.0 + 10.0
            rad = math.radians(deg - 90.0)
            gdef = combined_glyphs[(idx * 3) % len(combined_glyphs)]
            middle_runes.append({
                "def": gdef,
                "angle": deg,
                "x": middle_rune_r * math.cos(rad),
                "y": middle_rune_r * math.sin(rad),
                "scale": middle_rune_scale,
            })

        sat_r = max(7.5, wheel_r * 0.044)
        satellites = []
        for idx in range(6):
            deg = idx * 60.0 + 30.0
            rad = math.radians(deg - 90.0)
            gdef = ALCHEMICAL_DEFS[idx % len(ALCHEMICAL_DEFS)]
            satellites.append({
                "def": gdef,
                "angle": deg,
                "x": satellite_r * math.cos(rad),
                "y": satellite_r * math.sin(rad),
                "r": sat_r,
            })

        # Center Sacred Octagram Mandala (origin 0,0)
        sq_a_path = QPainterPath()
        sq_b_path = QPainterPath()
        pts_a = [(inner_geom_r * math.cos(math.radians(i * 90.0 - 90.0)), inner_geom_r * math.sin(math.radians(i * 90.0 - 90.0))) for i in range(4)]
        pts_b = [(inner_geom_r * math.cos(math.radians(i * 90.0 - 45.0)), inner_geom_r * math.sin(math.radians(i * 90.0 - 45.0))) for i in range(4)]
        sq_a_path.moveTo(*pts_a[0])
        for p in pts_a[1:]:
            sq_a_path.lineTo(*p)
        sq_a_path.closeSubpath()

        sq_b_path.moveTo(*pts_b[0])
        for p in pts_b[1:]:
            sq_b_path.lineTo(*p)
        sq_b_path.closeSubpath()

        petals_path = QPainterPath()
        connectors_path = QPainterPath()
        diamond_pts: List[QPointF] = []
        for i in range(8):
            ang_deg = i * 45.0
            rad = math.radians(ang_deg - 90.0)
            nx = inner_geom_r * math.cos(rad)
            ny = inner_geom_r * math.sin(rad)
            diamond_pts.append(QPointF(nx, ny))

            next_rad = math.radians(ang_deg + 45.0 - 90.0)
            p2x = inner_geom_r * math.cos(next_rad)
            p2y = inner_geom_r * math.sin(next_rad)

            mid_rad = math.radians(ang_deg + 22.5 - 90.0)
            cx_ctrl = (inner_core_r * 0.96) * math.cos(mid_rad)
            cy_ctrl = (inner_core_r * 0.96) * math.sin(mid_rad)
            petals_path.moveTo(nx, ny)
            petals_path.quadTo(cx_ctrl, cy_ctrl, p2x, p2y)

            in_x = hub_collar_r * math.cos(rad)
            in_y = hub_collar_r * math.sin(rad)
            connectors_path.moveTo(in_x, in_y)
            connectors_path.lineTo(nx, ny)

        # Astrolabe arcs & cardinal spear finials (origin 0,0)
        astrolabe_arcs_path = QPainterPath()
        astro_rect = QRectF(-inner_astrolabe_r, -inner_astrolabe_r, inner_astrolabe_r * 2, inner_astrolabe_r * 2)
        for q in range(4):
            start_deg = q * 90.0 + 18.0
            astrolabe_arcs_path.arcMoveTo(astro_rect, -start_deg + 90.0)
            astrolabe_arcs_path.arcTo(astro_rect, -start_deg + 90.0, -54.0)

        finial_unit = QPainterPath()
        finial_unit.moveTo(0.0, -5.8)
        finial_unit.lineTo(2.4, 0.0)
        finial_unit.lineTo(0.0, 3.6)
        finial_unit.lineTo(-2.4, 0.0)
        finial_unit.closeSubpath()

        astrolabe_finials = []
        for idx in range(4):
            deg = idx * 90.0
            rad = math.radians(deg - 90.0)
            astrolabe_finials.append({
                "x": inner_astrolabe_r * math.cos(rad),
                "y": inner_astrolabe_r * math.sin(rad),
                "angle": deg,
            })

        roman_font = QFont("Cinzel", 7)
        if not QFontMetrics(roman_font).inFont('X'):
            roman_font = QFont("Georgia", 7, QFont.Weight.DemiBold)
        roman_font.setBold(True)

        geom = {
            "outer_r": outer_r,
            "outer_inner_r": outer_inner_r,
            "roman_r": roman_r,
            "outer_rune_r": outer_rune_r,
            "middle_outer_r": middle_outer_r,
            "middle_inner_r": middle_inner_r,
            "middle_rune_r": middle_rune_r,
            "satellite_r": satellite_r,
            "node_orbit_single_r": node_orbit_single_r,
            "node_orbit_dual_inner_r": node_orbit_dual_inner_r,
            "node_orbit_dual_outer_r": node_orbit_dual_outer_r,
            "inner_astrolabe_r": inner_astrolabe_r,
            "inner_geom_r": inner_geom_r,
            "inner_core_r": inner_core_r,
            "hub_r": hub_r,
            "hub_collar_r": hub_collar_r,
            "major_ticks_path": major_ticks_path,
            "minor_ticks_path": minor_ticks_path,
            "outer_runes": outer_runes,
            "roman_marks": roman_marks,
            "roman_font": roman_font,
            "middle_runes": middle_runes,
            "satellites": satellites,
            "sq_a_path": sq_a_path,
            "sq_b_path": sq_b_path,
            "petals_path": petals_path,
            "connectors_path": connectors_path,
            "diamond_pts": diamond_pts,
            "astrolabe_arcs_path": astrolabe_arcs_path,
            "finial_unit": finial_unit,
            "astrolabe_finials": astrolabe_finials,
        }
        self._arcane_cache = geom
        self._arcane_cache_key = key
        return geom

    def _get_aura_pixmap(self, wheel_r: float, accent_hex: str, bg_hex: str) -> QPixmap:
        key = (int(self.dialog_size), accent_hex, bg_hex)
        if self._aura_pixmap is not None and self._aura_pixmap_key == key:
            return self._aura_pixmap

        size = int(self.dialog_size)
        pix = QPixmap(size, size)
        pix.fill(Qt.GlobalColor.transparent)
        p = QPainter(pix)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        center = QPointF(size / 2.0, size / 2.0)

        accent_c = QColor(accent_hex)
        bg_c = QColor(bg_hex)

        # Soft outer theme-colored ambient bloom
        bloom_r = wheel_r + 36.0
        bloom = QRadialGradient(center, bloom_r)
        bloom.setColorAt(0.0, QColor(accent_c.red(), accent_c.green(), accent_c.blue(), 82))
        bloom.setColorAt(0.55, QColor(accent_c.red(), accent_c.green(), accent_c.blue(), 26))
        bloom.setColorAt(1.0, QColor(0, 0, 0, 0))
        p.setPen(Qt.PenStyle.NoPen)
        p.setBrush(bloom)
        p.drawEllipse(center, bloom_r, bloom_r)

        # Near-black arcane disc backdrop tinted subtly by the active theme
        disc_center = _mix_qcolor(bg_c, accent_c, 0.14)
        disc_r = wheel_r + 10.0
        disc = QRadialGradient(center, disc_r)
        disc.setColorAt(0.0, QColor(disc_center.red(), disc_center.green(), disc_center.blue(), 242))
        disc.setColorAt(0.62, QColor(bg_c.red(), bg_c.green(), bg_c.blue(), 228))
        disc.setColorAt(0.92, QColor(max(4, bg_c.red() // 2), max(4, bg_c.green() // 2), max(6, bg_c.blue() // 2), 195))
        disc.setColorAt(1.0, QColor(5, 5, 9, 0))
        p.setBrush(disc)
        p.drawEllipse(center, disc_r, disc_r)
        p.end()

        self._aura_pixmap = pix
        self._aura_pixmap_key = key
        return pix

    def reload_config(self, new_config: Dict[str, Any], is_safe_mode: bool = False):
        """Applies refreshed configuration and clears cached geometries."""
        self.config = new_config
        self.is_safe_mode = is_safe_mode
        self.settings = new_config.get("settings", {})
        self.slot_count = max(4, min(16, int(self.settings.get("slot_count", len(new_config.get("items", [])) or 8))))
        if self.is_safe_mode:
            self.root_items = list(SAFE_MODE_ITEMS)
        else:
            self.root_items = list(new_config.get("items", []))[:self.slot_count]

        self.outer_radius = self.settings.get("outer_radius", 142)
        self.inner_radius = self.settings.get("inner_radius", 48)
        self.deadzone_radius = self.settings.get("center_deadzone", 32)
        self._update_canvas_for_count(len(self.root_items))

        self.menu_stack.clear()
        self.current_items = list(self.root_items)
        self.current_title = "Safe Mode" if self.is_safe_mode else self.settings.get("app_name", "Radial Access")

        self._arcane_cache = None
        self._aura_pixmap = None
        self._throttled_30fps = False
        self._slow_frame_streak = 0
        self._fast_frame_streak = 0
        self._sync_timer_config()
        self.update()

    def show_at_cursor(self):
        """Centers radial wheel directly on cursor coordinates (or closes if already open)."""
        if self.isVisible() and not self._closing:
            self.hide_menu()
            return

        # Context-Aware Profile Auto-Switching based on active foreground application
        if not self.is_safe_mode and self.settings.get("context_switching_enabled", True):
            proc_name = get_foreground_process_name()
            context_profiles = self.config.get("context_profiles", {})
            matched_key = None
            for key in context_profiles:
                if key in proc_name:
                    matched_key = key
                    break
            if matched_key and "items" in context_profiles[matched_key]:
                self.current_items = list(context_profiles[matched_key]["items"])[:16]
                self.current_title = context_profiles[matched_key].get("title", matched_key)
            else:
                self.current_items = list(self.root_items)
                self.current_title = self.settings.get("app_name", "Radial Access")

        self._update_canvas_for_count(len(self.current_items))

        cursor_pos = QCursor.pos()
        screen = QApplication.screenAt(cursor_pos) or QApplication.primaryScreen()
        screen_geo = screen.geometry()

        tx = int(cursor_pos.x() - self.dialog_size / 2)
        ty = int(cursor_pos.y() - self.dialog_size / 2)

        tx = max(screen_geo.left(), min(tx, screen_geo.right() - int(self.dialog_size)))
        ty = max(screen_geo.top(), min(ty, screen_geo.bottom() - int(self.dialog_size)))

        self.move(tx, ty)
        self.hovered_index = -1
        self._pending_folder_index = -1
        self.mouse_trail.clear()
        self._suppress_next_release = False
        self._flick_cooldown_until = 0.0
        self._tooltip_shown_for_hover = False
        self._closing = False
        self._close_progress = 1.0

        now = time.time()
        self._last_tick_time = now
        self._last_perf_time = time.perf_counter()
        self._slow_frame_streak = 0
        self._fast_frame_streak = 0
        self._throttled_30fps = False
        self._node_hover_weights.clear()
        self._reticle_alpha = 0.0
        self._dim_core_alpha = 0.0
        if self.is_safe_mode:
            self._opening = False
            self._open_progress = 1.0
        else:
            self._opening = True
            self._open_start_time = now
            self._open_progress = 0.0

        if self.idle_memory_timer.isActive():
            self.idle_memory_timer.stop()

        self.setMouseTracking(True)
        self.show()
        self.raise_()
        self.activateWindow()

        # Start animation timer ONLY while visible
        self._sync_timer_config()
        if not self.anim_timer.isActive():
            self.anim_timer.start()

    def _finalize_hide(self):
        """Completes close lifecycle: hides window, halts timer, disables mouse tracking, trims memory once."""
        self.setMouseTracking(False)
        self.hide()
        if self.anim_timer.isActive():
            self.anim_timer.stop()

        self._opening = False
        self._closing = False
        self._open_progress = 1.0
        self._close_progress = 1.0
        self.menu_stack.clear()
        self.current_items = list(self.root_items)
        self.current_title = "Safe Mode" if self.is_safe_mode else self.settings.get("app_name", "Radial Access")
        self.hovered_index = -1
        self._pending_folder_index = -1
        self._node_hover_weights.clear()
        self._reticle_alpha = 0.0
        self._dim_core_alpha = 0.0
        self.mouse_trail.clear()
        self._suppress_next_release = False
        self._flick_cooldown_until = 0.0
        self._tooltip_shown_for_hover = False

        if self.settings.get("auto_trim_memory", True):
            self.idle_memory_timer.start()

    def hide_menu(self, animate: bool = True):
        """Triggers quick 150ms reverse close animation (or instant hide) -> _finalize_hide."""
        if not self.isVisible():
            return
        if not animate or self.is_safe_mode or ARCANE_CIRCLE_CONFIG["close_duration_sec"] <= 0:
            self._finalize_hide()
            return
        if self._closing:
            return
        self._opening = False
        self._closing = True
        self._close_start_time = time.time()
        self._close_progress = 1.0
        if not self.anim_timer.isActive():
            self.anim_timer.start()

    def on_idle_memory_check(self):
        """Runs periodic garbage collection when application is idle in the background."""
        if not self.isVisible() and self.settings.get("auto_trim_memory", True):
            trim_process_memory()

    def _current_hub_state(self) -> str:
        if self._closing:
            return "closing"
        if self._pending_folder_index >= 0:
            return "pending_folder"
        if 0 <= self.hovered_index < len(self.current_items):
            return "hovering"
        if self._opening:
            return "opening"
        return "open"

    def on_anim_tick(self):
        if not self.isVisible():
            self.anim_timer.stop()
            return

        now = time.time()
        perf_now = time.perf_counter()
        raw_dt = (perf_now - self._last_perf_time) if self._last_perf_time > 0.0 else (1.0 / 60.0)
        self._last_perf_time = perf_now
        self._last_tick_time = now
        dt = min(0.05, max(0.0, raw_dt))

        # Auto-cap to 30fps only on sustained slow frames (skip opening warmup) and recover smoothly to 60fps
        frame_ms = raw_dt * 1000.0
        if self._opening or self._closing:
            self._slow_frame_streak = 0
        elif frame_ms > ARCANE_CIRCLE_CONFIG["frame_budget_ms"] and raw_dt < 0.2:
            self._slow_frame_streak += 1
            self._fast_frame_streak = 0
            if self._slow_frame_streak >= 10 and not self._throttled_30fps:
                self._throttled_30fps = True
                self._sync_timer_config()
        elif frame_ms <= 18.5:
            self._fast_frame_streak += 1
            self._slow_frame_streak = 0
            if self._throttled_30fps and self._fast_frame_streak >= 15:
                self._throttled_30fps = False
                self._sync_timer_config()

        # Open / Close transitions
        if self._opening:
            dur = ARCANE_CIRCLE_CONFIG["open_duration_sec"]
            self._open_progress = min(1.0, (now - self._open_start_time) / max(0.01, dur))
            if self._open_progress >= 1.0:
                self._opening = False

        if self._closing:
            dur = ARCANE_CIRCLE_CONFIG["close_duration_sec"]
            t = min(1.0, (now - self._close_start_time) / max(0.01, dur))
            self._close_progress = max(0.0, 1.0 - t)
            self.update()
            if t >= 1.0:
                self._finalize_hide()
            return

        # Continuous ring rotation & state-reactive inner hub speed/pulse + smooth 60fps hover damping
        if not self.is_safe_mode:
            self._outer_angle = (self._outer_angle + ARCANE_CIRCLE_CONFIG["outer_ring_deg_per_sec"] * dt) % 360.0
            self._middle_angle = (self._middle_angle + ARCANE_CIRCLE_CONFIG["middle_ring_deg_per_sec"] * dt) % 360.0
            self._inner_angle = (self._inner_angle + ARCANE_CIRCLE_CONFIG["inner_geom_deg_per_sec"] * dt) % 360.0
            self._astrolabe_angle = (self._astrolabe_angle + ARCANE_CIRCLE_CONFIG["inner_astrolabe_deg_per_sec"] * dt) % 360.0

            hub_state = self._current_hub_state()
            spin_mult, pulse_mult = ARCANE_HUB_SPEEDS.get(hub_state, (1.0, 1.0))
            self._hub_outer_angle = (self._hub_outer_angle + ARCANE_CIRCLE_CONFIG["hub_outer_deg_per_sec"] * spin_mult * dt) % 360.0
            self._hub_hex_angle = (self._hub_hex_angle + ARCANE_CIRCLE_CONFIG["hub_hex_deg_per_sec"] * spin_mult * dt) % 360.0
            self._hub_tri_angle = (self._hub_tri_angle + ARCANE_CIRCLE_CONFIG["hub_tri_deg_per_sec"] * spin_mult * 1.12 * dt) % 360.0
            self._hub_core_angle = (self._hub_core_angle + ARCANE_CIRCLE_CONFIG["hub_core_deg_per_sec"] * spin_mult * dt) % 360.0
            self._hub_pulse_phase = (self._hub_pulse_phase + (2.0 * math.pi / 2.8) * pulse_mult * dt) % (2.0 * math.pi)

            # Frame-rate-independent exponential damping for nodes, reticle, and center veil
            ease = 1.0 - math.exp(-22.0 * dt)
            count = len(self.current_items)
            active_indices = set(self._node_hover_weights.keys())
            if 0 <= self.hovered_index < count:
                active_indices.add(self.hovered_index)
            for idx in active_indices:
                target_w = 1.0 if (idx == self.hovered_index and idx < count) else 0.0
                cur_w = self._node_hover_weights.get(idx, 0.0)
                next_w = cur_w + (target_w - cur_w) * ease
                if target_w == 0.0 and next_w < 0.004:
                    self._node_hover_weights.pop(idx, None)
                else:
                    self._node_hover_weights[idx] = next_w

            dim_target = 1.0 if ((0 <= self.hovered_index < count) or bool(self.menu_stack)) else 0.0
            self._dim_core_alpha += (dim_target - self._dim_core_alpha) * ease

            if 0 <= self.hovered_index < count:
                if count > 12:
                    target_ang = (self.hovered_index % 8) * 45.0
                else:
                    target_ang = self.hovered_index * (360.0 / max(1, count))
                if self._reticle_alpha < 0.05:
                    self._reticle_angle = target_ang
                else:
                    ang_delta = ((target_ang - self._reticle_angle + 180.0) % 360.0) - 180.0
                    self._reticle_angle = (self._reticle_angle + ang_delta * ease) % 360.0
                self._reticle_alpha += (1.0 - self._reticle_alpha) * ease
            else:
                self._reticle_alpha += (0.0 - self._reticle_alpha) * ease
                if self._reticle_alpha < 0.004:
                    self._reticle_alpha = 0.0

        # Hover tooltip dwell flag
        if (0 <= self.hovered_index < len(self.current_items) or self.hovered_index == -3) and not self._tooltip_shown_for_hover:
            delay = self.settings.get("hover_tooltip_delay", 0.35)
            if (now - self.hover_start_time) >= delay:
                self._tooltip_shown_for_hover = True

        # Debounced hover-to-open subfolder: wait for dwell delay before entering subfolder
        self._pending_folder_index = -1
        if (
            self.settings.get("hover_to_open_subfolder", True)
            and 0 <= self.hovered_index < len(self.current_items)
            and self.hovered_index != self._subfolder_dwell_triggered_for
            and now >= self._flick_cooldown_until
        ):
            hovered_item = self.current_items[self.hovered_index]
            children = hovered_item.get("children")
            if hovered_item.get("type") in ("sub_menu", "folder") and children and len(children) > 0:
                sub_delay = max(0.15, float(self.settings.get("hover_subfolder_delay", 0.32)))
                if (now - self.hover_start_time) >= sub_delay:
                    self._subfolder_dwell_triggered_for = self.hovered_index
                    self.trigger_slot(self.hovered_index)
                    return
                else:
                    self._pending_folder_index = self.hovered_index

        self.update()

    def get_slot_at_pos(self, pt: QPointF, allow_overshoot: bool = False) -> int:
        """
        Calculates slot index from coordinates: -3 for inner hub core (Settings),
        -2 for outer center hub (Back/Close), -1 for outside.
        Preserves infinite outer capture on flicks and 45 deg dual-ring selection.
        """
        dx = pt.x() - self.center_pt.x()
        dy = pt.y() - self.center_pt.y()
        dist = math.hypot(dx, dy)

        count = len(self.current_items)
        if count == 0:
            return -1

        is_dual = count > 12
        wheel_r = self._compute_wheel_radius(is_dual)
        hub_r = self._compute_hub_radius(is_dual)
        hub_limit = 28.0 if is_dual else min(max(36.0, float(self.deadzone_radius)), hub_r)
        if dist < hub_limit:
            if not self.menu_stack and dist <= 18.0:
                return -3  # Alchemical inner core Settings trigger
            return -2      # Outer center hub (Back / Close)

        if not allow_overshoot:
            outer_limit = wheel_r + 28.0
            if dist > outer_limit:
                return -1

        a = math.atan2(dx, -dy) % (2.0 * math.pi)

        if not is_dual:
            step = (2.0 * math.pi) / count
            shifted = (a + step / 2.0) % (2.0 * math.pi)
            idx = int(shifted // step) % count
            if 0 <= self.hovered_index < count and idx != self.hovered_index and count > 1:
                boundary_dist = shifted % step
                hyst_margin = step * 0.08
                if boundary_dist < hyst_margin or boundary_dist > step - hyst_margin:
                    return self.hovered_index
            return idx if 0 <= idx < count else -1

        sectors = 8
        step = (2.0 * math.pi) / sectors
        shifted = (a + step / 2.0) % (2.0 * math.pi)
        s = int(shifted // step) % sectors

        ring_mid = wheel_r * 0.63
        if 0 <= self.hovered_index < count:
            prev_ring = 1 if self.hovered_index >= 8 else 0
            if prev_ring == 0:
                ring = 1 if dist >= (ring_mid + 5.0) else 0
            else:
                ring = 0 if dist < (ring_mid - 5.0) else 1
        else:
            ring = 0 if dist < ring_mid else 1

        candidate = s + ring * sectors
        if 0 <= self.hovered_index < count and candidate != self.hovered_index:
            prev_ring = 1 if self.hovered_index >= 8 else 0
            if prev_ring == ring:
                boundary_dist = shifted % step
                hyst_margin = step * 0.08
                if boundary_dist < hyst_margin or boundary_dist > step - hyst_margin:
                    return self.hovered_index

        return candidate if candidate < count else s

    def mouseMoveEvent(self, event):
        if self._closing:
            return
        pos = event.position()
        now = time.time()
        self.mouse_trail.append((pos.x(), pos.y(), now))
        if len(self.mouse_trail) > 8:
            self.mouse_trail.pop(0)

        if (
            self.settings.get("flick_gestures_enabled", True)
            and now >= self._flick_cooldown_until
            and len(self.mouse_trail) >= 3
        ):
            first_x, first_y, first_t = self.mouse_trail[0]
            dt = now - first_t
            if 0.03 <= dt <= 0.28:
                vx = (pos.x() - first_x) / dt
                vy = (pos.y() - first_y) / dt
                speed = math.sqrt(vx * vx + vy * vy)
                dist_from_center = math.hypot(pos.x() - self.center_pt.x(), pos.y() - self.center_pt.y())
                min_dist = self.settings.get("flick_min_distance", 50)
                threshold = self.settings.get("flick_threshold_speed", 450.0)

                if speed >= threshold and dist_from_center >= min_dist:
                    slot = self.get_slot_at_pos(pos, allow_overshoot=True)
                    if 0 <= slot < len(self.current_items):
                        self.mouse_trail.clear()
                        self.trigger_slot(slot)
                        return

        new_hover = self.get_slot_at_pos(pos, allow_overshoot=self.settings.get("hold_to_flick_mode", True))
        if new_hover != self.hovered_index:
            self.hovered_index = new_hover
            self.hover_start_time = now
            self._tooltip_shown_for_hover = False
            self._subfolder_dwell_triggered_for = -1
            self._pending_folder_index = -1
            self.update()

    def mousePressEvent(self, event):
        if self._closing:
            return
        if event.button() == Qt.MouseButton.LeftButton:
            slot = self.get_slot_at_pos(event.position())
            if slot == -3:
                self._suppress_next_release = True
                self.hide_menu(animate=False)
                self.bridge.open_settings.emit()
            elif slot == -2:
                self._suppress_next_release = True
                if self.menu_stack:
                    parent_title, parent_items = self.menu_stack.pop()
                    self.current_title = parent_title
                    self.current_items = parent_items
                    self.hovered_index = -1
                    self._pending_folder_index = -1
                    self._node_hover_weights.clear()
                    self._tooltip_shown_for_hover = False
                    self._flick_cooldown_until = time.time() + 0.25
                    self.update()
                else:
                    self.hide_menu()
            elif 0 <= slot < len(self.current_items):
                self._suppress_next_release = True
                self.trigger_slot(slot)
            else:
                self._suppress_next_release = True
                self.hide_menu()
        elif event.button() == Qt.MouseButton.RightButton:
            slot = self.get_slot_at_pos(event.position())
            self._suppress_next_release = True
            if slot in (-2, -3):
                self.hide_menu(animate=False)
                self.bridge.open_settings.emit()
            elif self.menu_stack:
                parent_title, parent_items = self.menu_stack.pop()
                self.current_title = parent_title
                self.current_items = parent_items
                self.hovered_index = -1
                self._pending_folder_index = -1
                self._node_hover_weights.clear()
                self._tooltip_shown_for_hover = False
                self._flick_cooldown_until = time.time() + 0.25
                self.update()
            else:
                self.hide_menu()

    def mouseReleaseEvent(self, event):
        """Fires hovered slot on button release in Hold-to-Flick / Marking Menu mode."""
        if self._closing:
            return
        if self._suppress_next_release:
            self._suppress_next_release = False
            return
        if time.time() < self._flick_cooldown_until:
            return
        if not self.settings.get("hold_to_flick_mode", True):
            return
        mt = str(self.settings.get("mouse_trigger", "none")).lower()
        allowed_buttons = [Qt.MouseButton.LeftButton]
        if mt in ("right_click", "right"):
            allowed_buttons.append(Qt.MouseButton.RightButton)
        elif mt in ("middle_click", "middle"):
            allowed_buttons.append(Qt.MouseButton.MiddleButton)
        elif mt in ("side_button", "xbutton1", "both_side_buttons", "x1+x2", "dual_side"):
            for attr in ("BackButton", "XButton1", "ForwardButton", "XButton2"):
                btn_val = getattr(Qt.MouseButton, attr, None)
                if btn_val is not None:
                    allowed_buttons.append(btn_val)

        if event.button() in allowed_buttons:
            slot = self.get_slot_at_pos(event.position(), allow_overshoot=True)
            if 0 <= slot < len(self.current_items):
                self.trigger_slot(slot)

    def keyPressEvent(self, event):
        key = event.key()
        mods = event.modifiers()

        if key == Qt.Key.Key_Escape:
            if self.menu_stack:
                parent_title, parent_items = self.menu_stack.pop()
                self.current_title = parent_title
                self.current_items = parent_items
                self.hovered_index = -1
                self._pending_folder_index = -1
                self._node_hover_weights.clear()
                self.update()
            else:
                self.hide_menu()
        elif key == Qt.Key.Key_Backspace and self.menu_stack:
            parent_title, parent_items = self.menu_stack.pop()
            self.current_title = parent_title
            self.current_items = parent_items
            self.hovered_index = -1
            self._pending_folder_index = -1
            self._node_hover_weights.clear()
            self.update()
        elif key == Qt.Key.Key_Comma and (mods & Qt.KeyboardModifier.ControlModifier):
            self.hide_menu(animate=False)
            self.bridge.open_settings.emit()
        elif key in (Qt.Key.Key_Return, Qt.Key.Key_Enter):
            if 0 <= self.hovered_index < len(self.current_items):
                self.trigger_slot(self.hovered_index)
        elif key == Qt.Key.Key_Tab and len(self.current_items) > 12 and 0 <= self.hovered_index < len(self.current_items):
            s = self.hovered_index % 8
            if self.hovered_index < 8 and (s + 8) < len(self.current_items):
                self.hovered_index = s + 8
            else:
                self.hovered_index = s
            self.update()
        else:
            text_key = event.text().strip().upper()
            if text_key and not (mods & (Qt.KeyboardModifier.ControlModifier | Qt.KeyboardModifier.AltModifier)):
                for idx, item in enumerate(self.current_items):
                    sk = str(item.get("shortcutKey", "")).strip().upper()
                    if sk and sk == text_key:
                        self.trigger_slot(idx)
                        return
                if text_key.isdigit():
                    num = int(text_key)
                    if 1 <= num <= len(self.current_items):
                        self.trigger_slot(num - 1)
                        return
            super().keyPressEvent(event)

    def trigger_slot(self, index: int):
        if not (0 <= index < len(self.current_items)):
            return

        item = self.current_items[index]
        children = item.get("children")

        if item.get("type") in ("sub_menu", "folder") and children and len(children) > 0:
            self.menu_stack.append((self.current_title, self.current_items))
            self.current_title = item.get("label", "Folder")
            self.current_items = list(children)
            self.hovered_index = -1
            self._pending_folder_index = -1
            self._node_hover_weights.clear()
            self._tooltip_shown_for_hover = False
            self._subfolder_dwell_triggered_for = -1
            self.mouse_trail.clear()
            self._suppress_next_release = True
            self._flick_cooldown_until = time.time() + 0.35
            self.update()
            return

        ActionExecutor.execute(item, self.bridge)

        if self.settings.get("close_on_action", True):
            self.hide_menu()

    def _draw_vector_glyph(
        self,
        painter: QPainter,
        glyph_def: Dict[str, Any],
        x: float,
        y: float,
        angle_deg: float,
        scale: float,
        color: QColor,
        stroke_width: float = 1.6,
    ):
        path, dots = get_cached_glyph_path(glyph_def)
        painter.save()
        painter.translate(x, y)
        painter.rotate(angle_deg)
        painter.scale(scale, scale)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(color, stroke_width, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin))
        painter.drawPath(path)
        if dots:
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(color))
            for dx, dy in dots:
                painter.drawEllipse(QPointF(dx, dy), 1.05, 1.05)
        painter.restore()

    def _draw_inner_hub_sigil(
        self,
        painter: QPainter,
        cx: float,
        cy: float,
        hub_r: float,
        accent: QColor,
        accent_bright: QColor,
        bg_color: QColor,
        hovered_slot_angle: Optional[float],
        dim_core_for_label: bool,
    ):
        """
        Multi-layered animated alchemical inner-hub sigil replacing the static center icon.
        Layers counter-rotate and pulse smoothly with state-reactive velocity multipliers.
        """
        hub_state = self._current_hub_state()
        is_hovering = hub_state in ("hovering", "pending_folder")
        is_pending = hub_state == "pending_folder"
        is_settings_hover = (self.hovered_index == -3)

        highlight_c = _mix_qcolor(accent_bright, QColor("#ffffff"), 0.58)
        silver_etched = _mix_qcolor(QColor(226, 232, 240), accent_bright, 0.24)
        core_bg = _mix_qcolor(bg_color, QColor("#040407"), 0.45)

        scale_unit = (hub_r - 1.5) / 50.0
        pulse_wave = 0.5 + 0.5 * math.sin(self._hub_pulse_phase)
        pulse_scale = 0.96 + 0.08 * pulse_wave

        painter.save()
        painter.translate(cx, cy)
        painter.scale(scale_unit, scale_unit)

        # Layer 0: Breathing Core Aura & Energy Halo
        painter.save()
        painter.scale(pulse_scale, pulse_scale)
        aura_grad = QRadialGradient(0.0, 0.0, 48.0)
        c_alpha = 145 if is_pending else (115 if is_hovering else (110 if is_settings_hover else 72))
        aura_grad.setColorAt(0.0, QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), c_alpha))
        aura_grad.setColorAt(0.55, QColor(accent.red(), accent.green(), accent.blue(), 62 if is_hovering else 32))
        aura_grad.setColorAt(1.0, QColor(accent.red(), accent.green(), accent.blue(), 0))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(aura_grad)
        painter.drawEllipse(QPointF(0.0, 0.0), 47.0, 47.0)

        halo_color = QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 180 if is_hovering else 86)
        halo_pen = QPen(halo_color, 1.15 if is_hovering else 0.75, Qt.PenStyle.DashLine)
        painter.setPen(halo_pen)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.drawEllipse(QPointF(0.0, 0.0), 48.2, 48.2)
        painter.restore()

        primary_c = QColor(accent_bright) if (is_hovering or is_settings_hover) else QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 192)
        secondary_c = QColor(highlight_c) if (is_pending or is_settings_hover) else (QColor(accent_bright) if is_hovering else QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 165))

        dim_alpha = 1.0 if (self.is_safe_mode and dim_core_for_label) else self._dim_core_alpha
        reticle_alpha = (1.0 if is_hovering else 0.0) if self.is_safe_mode else self._reticle_alpha
        reticle_ang = hovered_slot_angle if self.is_safe_mode else self._reticle_angle

        # Layer 1: Outer Alchemical Astrolabe Degree Ring (CW)
        painter.save()
        painter.rotate(self._hub_outer_angle)
        painter.setOpacity(1.0 - 0.14 * dim_alpha)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 200 if is_hovering else 128), 0.95))
        painter.drawEllipse(QPointF(0.0, 0.0), 46.8, 46.8)
        painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 145 if is_hovering else 92), 0.7))
        painter.drawEllipse(QPointF(0.0, 0.0), 41.4, 41.4)

        for i in range(24):
            rad = math.radians(i * 15.0 - 90.0)
            major = (i % 6 == 0)
            medium = (not major) and (i % 2 == 0)
            r_in = 41.6 if major else (43.4 if medium else 44.8)
            tc = accent_bright if major else primary_c
            painter.setPen(QPen(QColor(tc.red(), tc.green(), tc.blue(), 225 if major else 115), 1.1 if major else 0.65))
            painter.drawLine(QPointF(46.8 * math.cos(rad), 46.8 * math.sin(rad)), QPointF(r_in * math.cos(rad), r_in * math.sin(rad)))

        for deg in (45.0, 135.0, 225.0, 315.0):
            painter.save()
            painter.rotate(deg)
            painter.translate(0.0, -44.1)
            pip = QPolygonF([QPointF(0.0, -1.9), QPointF(1.5, 0.0), QPointF(0.0, 1.9), QPointF(-1.5, 0.0)])
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(accent_bright if is_hovering else QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 178)))
            painter.drawPolygon(pip)
            painter.restore()
        painter.restore()

        # Layer 2: Counter-Rotating Hexagram Seal (Ignis △ + Aqua ▽, CCW)
        painter.save()
        painter.rotate(self._hub_hex_angle)
        painter.setOpacity(0.94 - 0.52 * dim_alpha)
        tri_up = QPolygonF([QPointF(0.0, -35.2), QPointF(30.5, 17.6), QPointF(-30.5, 17.6)])
        tri_dn = QPolygonF([QPointF(0.0, 35.2), QPointF(30.5, -17.6), QPointF(-30.5, -17.6)])
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 218 if is_hovering else 135), 0.95, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin))
        painter.drawPolygon(tri_up)
        painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 228 if is_hovering else 150), 0.95, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin))
        painter.drawPolygon(tri_dn)
        painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 185 if is_hovering else 105), 0.7, Qt.PenStyle.DotLine))
        painter.drawEllipse(QPointF(0.0, 0.0), 28.2, 28.2)
        for deg in (0.0, 60.0, 120.0, 180.0, 240.0, 300.0):
            rad = math.radians(deg - 90.0)
            vx, vy = 35.2 * math.cos(rad), 35.2 * math.sin(rad)
            painter.setBrush(QBrush(QColor(core_bg.red(), core_bg.green(), core_bg.blue(), 245)))
            painter.setPen(QPen(primary_c if int(deg) % 120 == 0 else accent_bright, 0.9))
            painter.drawEllipse(QPointF(vx, vy), 1.55, 1.55)
        painter.restore()

        # Directional Target Reticle smoothly aligned to hovered slot angle
        if reticle_alpha > 0.02 and reticle_ang is not None:
            painter.save()
            painter.setOpacity(reticle_alpha)
            painter.rotate(reticle_ang)
            ret_pen = QPen(highlight_c, 1.65, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap)
            painter.setPen(ret_pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            ret_rect = QRectF(-47.6, -47.6, 95.2, 95.2)
            painter.drawArc(ret_rect, int((90.0 - 8.0) * 16), int(16.0 * 16))
            spear = QPolygonF([QPointF(0.0, -51.5), QPointF(2.5, -46.2), QPointF(-2.5, -46.2)])
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(highlight_c))
            painter.drawPolygon(spear)
            painter.restore()

        # Smooth readability scrim when hovered item label or submenu text is foregrounded
        if dim_alpha > 0.02:
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(QColor(core_bg.red(), core_bg.green(), core_bg.blue(), int(round(192 * dim_alpha)))))
            painter.drawEllipse(QPointF(0.0, 0.0), 27.5, 27.5)

        # Layers 3 & 4: Inner Tri-Prima Orbital Ring & Central Philosopher's Core
        core_opacity = max(0.16, 1.0 - 0.84 * dim_alpha)
        painter.save()
        painter.setOpacity(core_opacity)

        # Layer 3: Tri-Prima Escapement Ring (CW)
        painter.save()
        painter.rotate(self._hub_tri_angle)
        inner_orb_bg = _mix_qcolor(core_bg, accent, 0.08)
        painter.setBrush(QBrush(QColor(inner_orb_bg.red(), inner_orb_bg.green(), inner_orb_bg.blue(), 224)))
        painter.setPen(QPen(secondary_c, 1.05))
        painter.drawEllipse(QPointF(0.0, 0.0), 20.6, 20.6)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 120), 0.7))
        painter.drawEllipse(QPointF(0.0, 0.0), 16.2, 16.2)

        for deg in (0, 45, 90, 135, 180, 225, 270, 315):
            rad = math.radians(deg - 90.0)
            tc = accent_bright if (deg % 90 == 0) else primary_c
            painter.setPen(QPen(QColor(tc.red(), tc.green(), tc.blue(), 200), 1.15 if (deg % 90 == 0) else 0.8))
            painter.drawLine(QPointF(16.4 * math.cos(rad), 16.4 * math.sin(rad)), QPointF(19.4 * math.cos(rad), 19.4 * math.sin(rad)))

        for idx, deg in enumerate((0.0, 120.0, 240.0)):
            rad = math.radians(deg - 90.0)
            nx, ny = 20.6 * math.cos(rad), 20.6 * math.sin(rad)
            painter.setBrush(QBrush(QColor(core_bg.red(), core_bg.green(), core_bg.blue(), 245)))
            painter.setPen(QPen(highlight_c if idx == 0 else accent_bright, 0.95))
            painter.drawEllipse(QPointF(nx, ny), 2.1, 2.1)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(highlight_c))
            painter.drawEllipse(QPointF(nx, ny), 0.75, 0.75)
        painter.restore()

        # Layer 4: Central Philosopher's Stone Core (CCW)
        painter.save()
        painter.rotate(self._hub_core_angle)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 215), 0.95))
        diamond_sq = QPolygonF([QPointF(0.0, -10.4), QPointF(10.4, 0.0), QPointF(0.0, 10.4), QPointF(-10.4, 0.0)])
        painter.drawPolygon(diamond_sq)

        inner_tri = QPolygonF([QPointF(0.0, -9.8), QPointF(8.5, 5.0), QPointF(-8.5, 5.0)])
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 210), 0.85))
        painter.drawPolygon(inner_tri)

        painter.setBrush(QBrush(QColor(accent.red(), accent.green(), accent.blue(), 78)))
        painter.setPen(QPen(accent_bright, 1.05))
        painter.drawEllipse(QPointF(0.0, 0.0), 5.2, 5.2)

        cross_pen = QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 225), 0.95, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap)
        painter.setPen(cross_pen)
        painter.drawLine(QPointF(-11.5, 0.0), QPointF(-5.5, 0.0))
        painter.drawLine(QPointF(5.5, 0.0), QPointF(11.5, 0.0))
        painter.drawLine(QPointF(0.0, -11.5), QPointF(0.0, -5.5))
        painter.drawLine(QPointF(0.0, 5.5), QPointF(0.0, 11.5))

        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QBrush(highlight_c))
        painter.drawEllipse(QPointF(0.0, 0.0), 1.85, 1.85)
        painter.restore()

        painter.restore()
        painter.restore()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        painter.setRenderHint(QPainter.RenderHint.TextAntialiasing, True)

        theme = self.settings.get("theme", {})
        cx, cy = self.center_pt.x(), self.center_pt.y()
        items = self.current_items
        count = len(items)

        if count == 0:
            painter.end()
            return

        is_dual = count > 12
        wheel_r = self._compute_wheel_radius(is_dual)
        hub_r = self._compute_hub_radius(is_dual)
        geom = self._get_arcane_geometry(wheel_r, hub_r, is_dual)

        accent_hex = theme.get("accent_color", ARCANE_CIRCLE_CONFIG["accent_color"])
        bright_hex = theme.get("accent_secondary", ARCANE_CIRCLE_CONFIG["accent_bright"])
        bg_hex = theme.get("background", "#050508")
        accent = QColor(accent_hex)
        accent_bright = QColor(bright_hex)
        bg_color = QColor(bg_hex)
        slice_default_c = QColor(theme.get("slice_default", "#0c0a14"))
        slice_hover_c = QColor(theme.get("slice_hover", "#1b132b"))
        text_primary_c = QColor(theme.get("text_primary", "#f5f3ff"))
        text_secondary_c = QColor(theme.get("text_secondary", "#cbd5e1"))

        # Authentic engraved metallic silver harmonized subtly with the active theme + radiant highlight
        highlight_c = _mix_qcolor(accent_bright, QColor("#ffffff"), 0.58)
        silver_etched = _mix_qcolor(QColor(226, 232, 240), accent_bright, 0.24)
        ring_tint = _mix_qcolor(QColor(226, 232, 240), accent_bright, 0.62)

        # Open / Close GPU-style scale & opacity ease
        if self._closing:
            t = self._close_progress
            eased = t * t
            anim_scale = 0.6 + 0.4 * eased
            anim_alpha = eased
        elif self._opening:
            t = self._open_progress
            eased = 1.0 - (1.0 - t) ** 3
            anim_scale = 0.6 + 0.4 * eased
            anim_alpha = eased
        else:
            anim_scale = 1.0
            anim_alpha = 1.0

        painter.save()
        painter.setOpacity(anim_alpha)
        if abs(anim_scale - 1.0) > 0.001:
            painter.translate(cx, cy)
            painter.scale(anim_scale, anim_scale)
            painter.translate(-cx, -cy)

        # 1. Blit pre-rendered Near-Black & Theme-Colored Ambient Bloom Pixmap
        aura_pix = self._get_aura_pixmap(wheel_r, accent_hex, bg_hex)
        painter.drawPixmap(0, 0, aura_pix)

        hovered_slot_angle: Optional[float] = None
        if 0 <= self.hovered_index < count:
            if is_dual:
                hovered_slot_angle = (self.hovered_index % 8) * 45.0
            else:
                hovered_slot_angle = self.hovered_index * (360.0 / count)

        # =====================================================================
        # LAYER 1: CENTER SACRED MANDALA + ASTROLABE + FLOWING COLLAR
        # =====================================================================
        painter.save()
        painter.translate(cx, cy)

        # Hub collar dashed ring
        collar_pen = QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 155), 1.15)
        collar_pen.setDashPattern([6.0, 4.0, 2.0, 3.5])
        collar_pen.setDashOffset(-self._hub_pulse_phase * 4.0)
        painter.setPen(collar_pen)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.drawEllipse(QPointF(0.0, 0.0), geom["hub_collar_r"], geom["hub_collar_r"])

        # Inner Sacred Octagram & Lotus Petals (CW)
        painter.save()
        painter.rotate(self._inner_angle)
        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 78), 1.0))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["inner_geom_r"], geom["inner_geom_r"])
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 86), 0.9, Qt.PenStyle.DotLine))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["inner_core_r"], geom["inner_core_r"])

        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 82), 1.0))
        painter.drawPath(geom["sq_a_path"])
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 105), 0.95))
        painter.drawPath(geom["sq_b_path"])
        painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 70), 0.85))
        painter.drawPath(geom["petals_path"])
        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 46), 0.75))
        painter.drawPath(geom["connectors_path"])

        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QBrush(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 200)))
        for pt in geom["diamond_pts"]:
            painter.drawEllipse(pt, 1.7, 1.7)
        painter.restore()

        # Counter-Rotating Astrolabe Brackets & Cardinal Spear Finials (CCW)
        painter.save()
        painter.rotate(self._astrolabe_angle)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 138), 1.15, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        painter.drawPath(geom["astrolabe_arcs_path"])
        finial_fill = _mix_qcolor(bg_color, accent, 0.16)
        for fin in geom["astrolabe_finials"]:
            painter.save()
            painter.translate(fin["x"], fin["y"])
            painter.rotate(fin["angle"])
            painter.setBrush(QBrush(QColor(finial_fill.red(), finial_fill.green(), finial_fill.blue(), 242)))
            painter.setPen(QPen(accent_bright, 1.05))
            painter.drawPath(geom["finial_unit"])
            painter.restore()
        painter.restore()

        # =====================================================================
        # LAYER 2: MIDDLE RING (Alchemical/Runic Glyphs + 6 Satellite Circles, CCW)
        # =====================================================================
        painter.save()
        painter.rotate(self._middle_angle)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 96), 1.0))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["middle_outer_r"], geom["middle_outer_r"])
        painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 84), 0.9))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["middle_inner_r"], geom["middle_inner_r"])
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 58), 0.7, Qt.PenStyle.DotLine))
        painter.drawEllipse(QPointF(0.0, 0.0), (geom["middle_outer_r"] + geom["middle_inner_r"]) / 2.0, (geom["middle_outer_r"] + geom["middle_inner_r"]) / 2.0)

        for mr in geom["middle_runes"]:
            alpha = 148
            glyph_c = QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), alpha)
            if hovered_slot_angle is not None:
                world_ang = (mr["angle"] + self._middle_angle) % 360.0
                if _shortest_angle_diff(world_ang, hovered_slot_angle) <= 34.0:
                    flicker = 0.5 + 0.5 * math.sin(self._hub_pulse_phase * 2.8 + mr["angle"])
                    alpha = int(165 + 90 * flicker)
                    lit_c = _mix_qcolor(ring_tint, highlight_c, 0.65)
                    glyph_c = QColor(lit_c.red(), lit_c.green(), lit_c.blue(), alpha)
            self._draw_vector_glyph(
                painter,
                mr["def"],
                mr["x"],
                mr["y"],
                mr["angle"],
                mr["scale"],
                glyph_c,
                1.6,
            )

        sat_fill = _mix_qcolor(slice_default_c, bg_color, 0.5)
        for sat in geom["satellites"]:
            sr = sat["r"]
            painter.save()
            painter.translate(sat["x"], sat["y"])
            painter.setBrush(QBrush(QColor(sat_fill.red(), sat_fill.green(), sat_fill.blue(), 242)))
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 155), 1.05))
            painter.drawEllipse(QPointF(0.0, 0.0), sr, sr)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 115), 0.7))
            painter.drawEllipse(QPointF(0.0, 0.0), sr - 2.3, sr - 2.3)
            self._draw_vector_glyph(
                painter,
                sat["def"],
                0.0,
                0.0,
                sat["angle"],
                sr * 0.056,
                QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 208),
                1.5,
            )
            painter.restore()
        painter.restore()

        # =====================================================================
        # LAYER 3: OUTER RING (Double Hairline, Ticks, Roman Marks & Elder Futhark, CW)
        # =====================================================================
        painter.save()
        painter.rotate(self._outer_angle)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 148), 1.2))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_r"], geom["outer_r"])
        painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 108), 0.95))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_inner_r"], geom["outer_inner_r"])
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 72), 0.8))
        painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_rune_r"] - 11.0, geom["outer_rune_r"] - 11.0)

        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 168), 1.15))
        painter.drawPath(geom["major_ticks_path"])
        painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 78), 0.75))
        painter.drawPath(geom["minor_ticks_path"])

        painter.setFont(geom["roman_font"])
        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 190)))
        for rm in geom["roman_marks"]:
            painter.save()
            painter.translate(rm["x"], rm["y"])
            painter.rotate(rm["angle"])
            painter.drawText(QRectF(-16.0, -7.0, 32.0, 14.0), Qt.AlignmentFlag.AlignCenter, rm["label"])
            painter.restore()

        for rune in geom["outer_runes"]:
            alpha = 166
            rune_c = QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), alpha)
            if hovered_slot_angle is not None:
                world_ang = (rune["angle"] + self._outer_angle) % 360.0
                if _shortest_angle_diff(world_ang, hovered_slot_angle) <= 32.0:
                    flicker = 0.5 + 0.5 * math.sin(self._hub_pulse_phase * 2.6 + rune["angle"])
                    alpha = int(168 + 87 * flicker)
                    lit_c = _mix_qcolor(silver_etched, accent_bright, 0.72)
                    rune_c = QColor(lit_c.red(), lit_c.green(), lit_c.blue(), alpha)
            self._draw_vector_glyph(
                painter,
                rune["def"],
                rune["x"],
                rune["y"],
                rune["angle"],
                rune["scale"],
                rune_c,
                1.65,
            )
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 138)))
            painter.drawEllipse(QPointF(rune["dot_x"], rune["dot_y"]), 1.05, 1.05)
        painter.restore()

        painter.restore()  # End (cx, cy) transform for background rings

        # =====================================================================
        # LAYER 4: DATA-DRIVEN ARCANE SIGIL SLOT NODES & HOVER BEAM
        # =====================================================================
        node_r = 16.5 if is_dual else (17.5 if count > 10 else 20.5)
        idle_outer_sigil_c = QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 92)
        idle_node_fill_c = QColor(slice_default_c.red(), slice_default_c.green(), slice_default_c.blue(), 236)
        hover_node_fill_c = QColor(slice_hover_c.red(), slice_hover_c.green(), slice_hover_c.blue(), 242)
        idle_node_border_c = QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 156)

        for i in range(count):
            item = items[i]
            is_hovered = (i == self.hovered_index)
            is_pending = (i == self._pending_folder_index)
            hover_w = (1.0 if is_hovered else 0.0) if self.is_safe_mode else self._node_hover_weights.get(i, 1.0 if is_hovered else 0.0)

            if is_dual:
                ring = 0 if i < 8 else 1
                s = i % 8
                angle_deg = s * 45.0
                orbit_r = geom["node_orbit_dual_inner_r"] if ring == 0 else geom["node_orbit_dual_outer_r"]
            else:
                angle_deg = i * (360.0 / count)
                orbit_r = geom["node_orbit_single_r"]

            rad = math.radians(angle_deg - 90.0)
            nx = cx + orbit_r * math.cos(rad)
            ny = cy + orbit_r * math.sin(rad)

            item_color_hex = item.get("color", bright_hex)
            item_color = QColor(item_color_hex)

            # Smooth 60 FPS resonance arc beam & radial node aura
            if hover_w > 0.02:
                beam_start_r = hub_r + 2.0
                full_beam_end_r = max(beam_start_r + 4.0, orbit_r - (node_r * 1.15) - 2.0)
                beam_end_r = beam_start_r + (full_beam_end_r - beam_start_r) * hover_w
                bx1 = cx + beam_start_r * math.cos(rad)
                by1 = cy + beam_start_r * math.sin(rad)
                bx2 = cx + beam_end_r * math.cos(rad)
                by2 = cy + beam_end_r * math.sin(rad)

                painter.setPen(QPen(QColor(accent.red(), accent.green(), accent.blue(), int(round(145 * hover_w))), 4.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
                painter.drawLine(QPointF(bx1, by1), QPointF(bx2, by2))
                painter.setPen(QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), int(round(255 * hover_w))), 1.4, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
                painter.drawLine(QPointF(bx1, by1), QPointF(bx2, by2))

                mx, my = (bx1 + bx2) / 2.0, (by1 + by2) / 2.0
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QBrush(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), int(round(255 * hover_w)))))
                painter.drawEllipse(QPointF(mx, my), 2.1, 2.1)

                # Pre-styled soft radial node aura behind hovered sigil
                glow_r = node_r * 1.95
                node_glow = QRadialGradient(QPointF(nx, ny), glow_r)
                node_glow.setColorAt(0.0, QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(155 * hover_w))))
                node_glow.setColorAt(0.5, QColor(accent.red(), accent.green(), accent.blue(), int(round(75 * hover_w))))
                node_glow.setColorAt(1.0, QColor(accent.red(), accent.green(), accent.blue(), 0))
                painter.setBrush(node_glow)
                painter.drawEllipse(QPointF(nx, ny), glow_r, glow_r)

            cur_scale = 1.0 + 0.15 * hover_w
            painter.save()
            painter.translate(nx, ny)
            painter.scale(cur_scale, cur_scale)

            # Outer subtle glyph ring around sigil node
            outer_sigil_pen = QPen(
                _mix_qcolor(idle_outer_sigil_c, highlight_c, hover_w),
                0.75 + 0.45 * hover_w,
                Qt.PenStyle.DashLine,
            )
            painter.setPen(outer_sigil_pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), node_r + 3.2, node_r + 3.2)

            # Node body circle colored dynamically by theme slice tokens
            node_fill = _mix_qcolor(idle_node_fill_c, hover_node_fill_c, hover_w)
            node_border = highlight_c if is_pending else _mix_qcolor(idle_node_border_c, accent_bright, hover_w)
            painter.setBrush(QBrush(node_fill))
            painter.setPen(QPen(node_border, 1.05 + 0.50 * hover_w))
            painter.drawEllipse(QPointF(0.0, 0.0), node_r, node_r)

            # Inner accent hairline circle
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(92 + 98 * hover_w))), 0.75))
            painter.drawEllipse(QPointF(0.0, 0.0), node_r - 3.2, node_r - 3.2)

            # Slot icon centered inside sigil circle (cached QFont)
            painter.setFont(self._font_icon_single if (not is_dual and count <= 10) else self._font_icon_compact)
            painter.setPen(QPen(_mix_qcolor(item_color, QColor("#ffffff"), hover_w)))
            painter.drawText(QRectF(-14.0, -14.0, 28.0, 28.0), Qt.AlignmentFlag.AlignCenter, item.get("icon", "✦"))

            # Crisp label anchored neatly below the node (cached QFont)
            label_txt = item.get("label", "")
            max_chars = 9 if is_dual else 11
            if len(label_txt) > max_chars:
                label_txt = label_txt[:max_chars - 1] + "…"
            if is_dual:
                lbl_font = self._font_label_dual_hover if hover_w >= 0.5 else self._font_label_dual
            else:
                lbl_font = self._font_label_single_hover if hover_w >= 0.5 else self._font_label_single
            painter.setFont(lbl_font)
            lbl_y = node_r + 4.5
            painter.setPen(QPen(QColor(0, 0, 0, 220)))
            painter.drawText(QRectF(-39.0, lbl_y + 1.0, 78.0, 15.0), Qt.AlignmentFlag.AlignCenter, label_txt)
            painter.setPen(QPen(_mix_qcolor(text_primary_c, QColor("#ffffff"), hover_w)))
            painter.drawText(QRectF(-39.0, lbl_y, 78.0, 15.0), Qt.AlignmentFlag.AlignCenter, label_txt)

            # Direction hint or shortcut badge above node (cached QFont)
            if self.settings.get("show_direction_hints", True) and not is_dual:
                dir_names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
                sk = str(item.get("shortcutKey", "")).strip()
                badge_txt = dir_names[i] if count == 8 else sk
                if badge_txt:
                    painter.setFont(self._font_badge)
                    idle_hint_c = QColor(text_secondary_c.red(), text_secondary_c.green(), text_secondary_c.blue(), 145)
                    painter.setPen(QPen(_mix_qcolor(idle_hint_c, highlight_c, hover_w)))
                    painter.drawText(QRectF(-18.0, -(node_r + 16.0), 36.0, 12.0), Qt.AlignmentFlag.AlignCenter, badge_txt)

            painter.restore()

        # =====================================================================
        # LAYER 5: CENTER HUB WITH ANIMATED MULTI-LAYERED ALCHEMICAL SIGIL
        # =====================================================================
        hub_bg_c = _mix_qcolor(bg_color, QColor("#050508"), 0.35)
        hub_fill = QColor(hub_bg_c.red(), hub_bg_c.green(), hub_bg_c.blue(), 244)
        painter.setBrush(QBrush(hub_fill))
        is_hub_active = (0 <= self.hovered_index < count) or (self.hovered_index == -3)
        hub_border = accent_bright if is_hub_active else QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 142)
        painter.setPen(QPen(hub_border, 1.5 if is_hub_active else 1.2))
        painter.drawEllipse(self.center_pt, hub_r, hub_r)

        dim_core = (0 <= self.hovered_index < count) or bool(self.menu_stack)
        self._draw_inner_hub_sigil(
            painter,
            cx,
            cy,
            hub_r,
            accent,
            accent_bright,
            bg_color,
            hovered_slot_angle,
            dim_core,
        )

        # Center Hub Foreground Content (cached QFonts)
        if 0 <= self.hovered_index < count:
            hov_item = items[self.hovered_index]
            painter.setFont(self._font_icon_hub)
            painter.setPen(QPen(accent_bright))
            painter.drawText(QRectF(cx - 16.0, cy - 22.0, 32.0, 20.0), Qt.AlignmentFlag.AlignCenter, hov_item.get("icon", "✦"))

            hov_lbl = hov_item.get("label", "")
            if len(hov_lbl) > 12:
                hov_lbl = hov_lbl[:11] + "…"
            painter.setFont(self._font_hub_item)
            painter.setPen(QPen(QColor("#ffffff")))
            painter.drawText(QRectF(cx - 40.0, cy - 2.0, 80.0, 15.0), Qt.AlignmentFlag.AlignCenter, hov_lbl)

            sub_hint = "Hold to open…" if (self._pending_folder_index == self.hovered_index) else "Release / Click"
            painter.setFont(self._font_hub_hint)
            painter.setPen(QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 218)))
            painter.drawText(QRectF(cx - 42.0, cy + 13.0, 84.0, 12.0), Qt.AlignmentFlag.AlignCenter, sub_hint)
        elif self.menu_stack:
            painter.setFont(self._font_hub_back_arrow)
            painter.setPen(QPen(accent_bright))
            painter.drawText(QRectF(cx - 20.0, cy - 22.0, 40.0, 18.0), Qt.AlignmentFlag.AlignCenter, "←")
            sub_title = self.current_title[:11]
            painter.setFont(self._font_hub_back_title)
            painter.setPen(QPen(QColor("#ffffff")))
            painter.drawText(QRectF(cx - 38.0, cy - 3.0, 76.0, 14.0), Qt.AlignmentFlag.AlignCenter, sub_title)
            painter.setFont(self._font_hub_hint)
            painter.setPen(QPen(QColor(text_secondary_c.red(), text_secondary_c.green(), text_secondary_c.blue(), 210)))
            painter.drawText(QRectF(cx - 38.0, cy + 12.0, 76.0, 12.0), Qt.AlignmentFlag.AlignCenter, f"{count} · [BACK]")
        else:
            # Top Title (fits "RADIAL ACCESS" cleanly inside hub_r)
            painter.setFont(self._font_hub_brand)
            brand = "SAFE MODE" if self.is_safe_mode else self.current_title.upper()
            if len(brand) > 13:
                brand = brand[:12] + "…"
            painter.setPen(QPen(QColor(0, 0, 0, 220)))
            painter.drawText(QRectF(cx - 42.0, cy - hub_r + 6.0, 84.0, 12.0), Qt.AlignmentFlag.AlignCenter, brand)
            painter.setPen(QPen(QColor(text_primary_c.red(), text_primary_c.green(), text_primary_c.blue(), 238)))
            painter.drawText(QRectF(cx - 42.0, cy - hub_r + 5.0, 84.0, 12.0), Qt.AlignmentFlag.AlignCenter, brand)

            # Bottom Slot Count
            painter.setFont(self._font_hub_hint)
            painter.setPen(QPen(QColor(0, 0, 0, 220)))
            painter.drawText(QRectF(cx - 34.0, cy + hub_r - 16.0, 68.0, 12.0), Qt.AlignmentFlag.AlignCenter, f"{count} SLOTS")
            painter.setPen(QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 220)))
            painter.drawText(QRectF(cx - 34.0, cy + hub_r - 17.0, 68.0, 12.0), Qt.AlignmentFlag.AlignCenter, f"{count} SLOTS")

        painter.restore()  # End open/close scale+opacity

        # 6. Safe Mode Badge Banner
        if self.is_safe_mode:
            banner_rect = QRectF(cx - 65, max(4.0, cy - wheel_r - 24), 130, 20)
            painter.setBrush(QBrush(QColor(245, 158, 11, 240)))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawRoundedRect(banner_rect, 4.0, 4.0)
            painter.setFont(self._font_safe_banner)
            painter.setPen(QPen(QColor(15, 23, 42)))
            painter.drawText(banner_rect, Qt.AlignmentFlag.AlignCenter, "⚠️ SAFE MODE ACTIVE")

        # 7. Secondary Hover Tooltip (> 350ms dwell)
        if not self._closing and (self.hovered_index == -3 or (0 <= self.hovered_index < count)):
            now = time.time()
            delay = self.settings.get("hover_tooltip_delay", 0.35)
            if (now - self.hover_start_time) >= delay:
                desc = (
                    "Open User Settings & Customizer"
                    if self.hovered_index == -3
                    else items[self.hovered_index].get("description", items[self.hovered_index].get("label", ""))
                )
                if desc:
                    txt_w = min(self.dialog_size - 16.0, self._fm_tooltip.horizontalAdvance(desc) + 24)
                    txt_h = 28
                    tip_x = max(8.0, min(cx - (txt_w / 2.0), self.dialog_size - txt_w - 8.0))
                    tip_y = min(cy + wheel_r + 12, self.dialog_size - txt_h - 6.0)
                    tip_rect = QRectF(tip_x, tip_y, txt_w, txt_h)
                    painter.setBrush(QBrush(QColor(bg_color.red(), bg_color.green(), bg_color.blue(), 245)))
                    painter.setPen(QPen(QColor(accent.red(), accent.green(), accent.blue(), 165), 1.0))
                    painter.drawRoundedRect(tip_rect, 7.0, 7.0)
                    painter.setFont(self._font_tooltip)
                    painter.setPen(QPen(text_primary_c))
                    painter.drawText(tip_rect, Qt.AlignmentFlag.AlignCenter, desc)

        painter.end()


# ============================================================================
# USER SETTINGS WINDOW (EASILY ACCESSIBLE DIALOG)
# ============================================================================

class WheelPreviewWidget(QWidget):
    """Compact live wheel preview mirroring the web customizer SVG preview."""
    def __init__(self, slot_count: int = 8, items: Optional[List[Dict[str, Any]]] = None, parent=None):
        super().__init__(parent)
        self.slot_count = max(4, min(16, int(slot_count)))
        self.items = items or []
        self.setFixedSize(112, 112)

    def set_preview_state(self, slot_count: int, items: Optional[List[Dict[str, Any]]] = None):
        self.slot_count = max(4, min(16, int(slot_count)))
        if items is not None:
            self.items = items
        self.update()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        cx, cy = self.width() / 2.0, self.height() / 2.0
        # Outer rim background (obsidian monochrome)
        painter.setBrush(QBrush(QColor(10, 10, 14, 235)))
        painter.setPen(QPen(QColor(255, 255, 255, 36), 1.0))
        painter.drawEllipse(QPointF(cx, cy), 49.0, 49.0)

        is_dual = self.slot_count >= 13
        is_expanded = 9 <= self.slot_count <= 12

        if is_dual:
            pen_dash = QPen(QColor(255, 255, 255, 56), 1.0, Qt.PenStyle.DashLine)
            painter.setPen(pen_dash)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(cx, cy), 30.0, 30.0)

        for idx in range(self.slot_count):
            sectors = 8 if is_dual else self.slot_count
            ring = 1 if (is_dual and idx >= 8) else 0
            s = (idx % 8) if is_dual else idx
            step = (2.0 * math.pi) / sectors
            angle = s * step
            r = (19.5 if ring == 0 else 39.0) if is_dual else (37.0 if is_expanded else 34.0)
            px = cx + r * math.sin(angle)
            py = cy - r * math.cos(angle)

            item = self.items[idx] if idx < len(self.items) else None
            dot_color = QColor(item.get("color", "#f4f4f5")) if item else QColor(161, 161, 170, 72)
            dot_r = 4.2 if (is_dual or self.slot_count > 10) else 5.2

            painter.setBrush(QBrush(dot_color))
            painter.setPen(QPen(QColor(10, 10, 14, 230), 1.0))
            painter.drawEllipse(QPointF(px, py), dot_r, dot_r)

        # Center hub
        painter.setBrush(QBrush(QColor("#09090b")))
        painter.setPen(QPen(QColor(255, 255, 255, 115), 1.2))
        painter.drawEllipse(QPointF(cx, cy), 9.5, 9.5)
        painter.end()


SLOT_TYPE_LABELS = {
    "command": "Custom Command",
    "url": "Web URL",
    "system": "System App",
    "folder": "Folder",
    "folder_path": "Folder Path",
    "sub_menu": "Submenu",
    "custom": "Tool",
}

SLOT_ICON_PRESETS = ["🌐", "⚡", "📝", "🔢", "📁", "📋", "✂️", "⚙️", "🔗", "💻", "🚀", "🎨"]
SLOT_COLOR_PRESETS = ["#38bdf8", "#10b981", "#f97316", "#eab308", "#8b5cf6", "#06b6d4", "#a855f7", "#f4f4f5"]


class SlotCardWidget(QFrame):
    """Obsidian monochrome card widget matching the Web Preview radial selector grid."""
    def __init__(
        self,
        idx: int,
        item: Dict[str, Any],
        total_active: int,
        total_items: int,
        is_selected: bool,
        is_hidden: bool,
        is_dual: bool,
        on_select,
        on_open_suboptions,
        on_move_left,
        on_move_right,
        on_delete,
        parent=None,
    ):
        super().__init__(parent)
        self.idx = idx
        self.on_select = on_select
        self.on_open_suboptions = on_open_suboptions

        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Preferred)

        root = QVBoxLayout(self)
        root.setContentsMargins(14, 12, 14, 12)
        root.setSpacing(10)

        # ── Row 1: Slot Index + Shortcut Key on left, Move/Delete on right ──
        top_row = QHBoxLayout()
        top_row.setContentsMargins(0, 0, 0, 0)
        top_row.setSpacing(4)

        self.lbl_slot = QLabel()
        self.lbl_slot.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #a1a1aa; background: transparent;")
        top_row.addWidget(self.lbl_slot)
        top_row.addStretch()

        self.btn_left = QPushButton("←")
        self.btn_left.setObjectName("CardIconBtn")
        self.btn_left.setFixedSize(22, 22)
        self.btn_left.setToolTip("Move earlier")
        self.btn_left.clicked.connect(lambda checked=False: on_move_left(self.idx))
        top_row.addWidget(self.btn_left)

        self.btn_right = QPushButton("→")
        self.btn_right.setObjectName("CardIconBtn")
        self.btn_right.setFixedSize(22, 22)
        self.btn_right.setToolTip("Move later")
        self.btn_right.clicked.connect(lambda checked=False: on_move_right(self.idx))
        top_row.addWidget(self.btn_right)

        self.btn_del = QPushButton("🗑")
        self.btn_del.setObjectName("CardDeleteBtn")
        self.btn_del.setFixedSize(22, 22)
        self.btn_del.setToolTip("Remove slot")
        self.btn_del.clicked.connect(lambda checked=False: on_delete(self.idx))
        top_row.addWidget(self.btn_del)

        root.addLayout(top_row)

        # ── Row 2: Rounded Icon Container + Title & Description ─────────────
        mid_row = QHBoxLayout()
        mid_row.setContentsMargins(0, 0, 0, 0)
        mid_row.setSpacing(11)

        self.icon_box = QLabel()
        self.icon_box.setFixedSize(36, 36)
        self.icon_box.setAlignment(Qt.AlignmentFlag.AlignCenter)
        mid_row.addWidget(self.icon_box, 0, Qt.AlignmentFlag.AlignTop)

        text_col = QVBoxLayout()
        text_col.setContentsMargins(0, 0, 0, 0)
        text_col.setSpacing(2)

        self.lbl_title = QLabel()
        self.lbl_title.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        self.lbl_title.setWordWrap(False)
        text_col.addWidget(self.lbl_title)

        self.lbl_desc = QLabel()
        self.lbl_desc.setWordWrap(True)
        self.lbl_desc.setStyleSheet("font-size: 11px; color: #a1a1aa; background: transparent;")
        text_col.addWidget(self.lbl_desc)

        mid_row.addLayout(text_col, 1)
        root.addLayout(mid_row)
        root.addStretch()

        # ── Hairline Divider ────────────────────────────────────────────────
        divider = QFrame()
        divider.setFixedHeight(1)
        divider.setStyleSheet("background-color: rgba(255, 255, 255, 0.10); border: none;")
        root.addWidget(divider)

        # ── Row 3: Type / Suboptions & Angle Degree ─────────────────────────
        bot_row = QHBoxLayout()
        bot_row.setContentsMargins(0, 0, 0, 0)
        bot_row.setSpacing(6)

        self.lbl_type = QLabel()
        bot_row.addWidget(self.lbl_type)

        self.btn_suboptions = QPushButton()
        self.btn_suboptions.setCursor(Qt.CursorShape.PointingHandCursor)
        self.btn_suboptions.setStyleSheet(
            "QPushButton { background-color: rgba(255,255,255,0.06); color: #e4e4e7; "
            "border: 1px solid rgba(255,255,255,0.16); border-radius: 6px; "
            "padding: 2px 8px; font-size: 11px; font-weight: 600; } "
            "QPushButton:hover { background-color: rgba(255,255,255,0.14); color: #ffffff; border-color: rgba(255,255,255,0.40); }"
        )
        self.btn_suboptions.clicked.connect(lambda checked=False: self.on_open_suboptions(self.idx))
        bot_row.addWidget(self.btn_suboptions)

        bot_row.addStretch()

        self.lbl_deg = QLabel()
        self.lbl_deg.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #a1a1aa; background: transparent;")
        bot_row.addWidget(self.lbl_deg)
        root.addLayout(bot_row)

        self.update_card(idx, item, total_active, total_items, is_selected, is_hidden, is_dual)

    def update_card(
        self,
        idx: int,
        item: Dict[str, Any],
        total_active: int,
        total_items: int,
        is_selected: bool,
        is_hidden: bool,
        is_dual: bool,
    ):
        self.idx = idx
        new_obj = "SlotCardSelected" if is_selected else ("SlotCardHidden" if is_hidden else "SlotCard")
        if self.objectName() != new_obj:
            self.setObjectName(new_obj)
            self.style().unpolish(self)
            self.style().polish(self)

        shortcut = str(item.get("shortcutKey") or (idx + 1 if idx < 9 else chr(65 + idx - 9))).upper()
        self.lbl_slot.setText(f"Slot {idx + 1} · [{shortcut}]")
        self.btn_left.setEnabled(idx > 0)
        self.btn_right.setEnabled(idx < total_items - 1)

        accent = item.get("color", "#f4f4f5")
        self.icon_box.setText(str(item.get("icon", "✦")))
        self.icon_box.setStyleSheet(
            f"background-color: rgba(255, 255, 255, 0.06); "
            f"border: 1px solid rgba(255, 255, 255, 0.18); "
            f"border-radius: 10px; font-size: 15px; color: {accent};"
        )

        self.lbl_title.setText(str(item.get("label", f"Slot {idx + 1}")))
        desc_text = str(item.get("description") or item.get("payload") or item.get("type") or "").strip()
        if len(desc_text) > 54:
            desc_text = desc_text[:51] + "..."
        self.lbl_desc.setText(desc_text)

        itype = str(item.get("type", "command"))
        children = item.get("children") or []
        is_folder = itype in ("folder", "sub_menu")

        if is_folder and not is_hidden:
            arrow = "▲" if is_selected else "▼"
            self.lbl_type.setVisible(False)
            self.btn_suboptions.setVisible(True)
            self.btn_suboptions.setText(f"{len(children)} suboptions {arrow}")
        else:
            self.btn_suboptions.setVisible(False)
            self.lbl_type.setVisible(True)
            if is_hidden:
                left_text = f"Hidden · {SLOT_TYPE_LABELS.get(itype, itype.title())}"
                left_color = "#fbbf24"
            else:
                left_text = SLOT_TYPE_LABELS.get(itype, itype.replace("_", " ").title())
                if is_dual:
                    ring_tag = "Outer" if idx >= 8 else "Inner"
                    left_text = f"{ring_tag} · {left_text}"
                left_color = "#a1a1aa"
            self.lbl_type.setText(left_text)
            self.lbl_type.setStyleSheet(f"font-size: 11px; color: {left_color}; background: transparent;")

        if is_hidden:
            deg_str = "—"
        elif is_dual:
            deg_val = int(round((360.0 / 8.0) * (idx % 8)))
            deg_str = f"{deg_val}°"
        else:
            denom = max(1, total_active)
            deg_val = int(round((360.0 / denom) * idx))
            deg_str = f"{deg_val}°"
        self.lbl_deg.setText(deg_str)

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.on_select(self.idx)
        super().mousePressEvent(event)


class SettingsDialog(QDialog):
    """
    Dedicated, modern monochrome obsidian user settings window.
    Matches the Web Preview Customizer & Radial Selector card grid
    (obsidian frosted surfaces, hairline borders, live wheel preview, and card grid).
    """
    def __init__(self, config: Dict[str, Any], is_safe_mode: bool, on_save_callback):
        super().__init__()
        self.config = json.loads(json.dumps(config))  # Deep copy
        self.is_safe_mode = is_safe_mode
        self.on_save_callback = on_save_callback
        self.slot_items: List[Dict[str, Any]] = json.loads(json.dumps(self.config.get("items", [])))
        self.selected_slot_index: Optional[int] = None

        self.setWindowTitle("Radial Access - Wheel & System Customizer")
        self.resize(960, 720)
        self.setMinimumSize(780, 580)

        # Crystal Clear Glassmorphism Palette (White-to-Purple Gradients & High-Contrast Borders)
        self.setStyleSheet("""
            QDialog {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #11101a, stop:0.45 #0b0914, stop:1 #06060a);
                color: #fafafa;
                font-family: 'Segoe UI', sans-serif;
            }
            QFrame#HeaderBar, QFrame#FooterBar {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 rgba(255,255,255,0.08), stop:0.5 rgba(168,85,247,0.08), stop:1 rgba(10,10,16,0.92));
                border: none;
            }
            QFrame#HeaderBar {
                border-bottom: 1px solid rgba(255, 255, 255, 0.22);
            }
            QFrame#FooterBar {
                border-top: 1px solid rgba(255, 255, 255, 0.22);
            }
            QFrame#TabBarWrap {
                background-color: rgba(255, 255, 255, 0.03);
                border-bottom: 1px solid rgba(255, 255, 255, 0.20);
            }
            QPushButton#TabBtn {
                background-color: transparent;
                color: #a1a1aa;
                border: none;
                border-bottom: 2px solid transparent;
                border-radius: 0px;
                padding: 12px 15px;
                font-size: 12px;
                font-weight: 500;
            }
            QPushButton#TabBtn:hover {
                color: #ffffff;
                background-color: rgba(255, 255, 255, 0.06);
            }
            QPushButton#TabBtn:checked {
                color: #ffffff;
                border-bottom: 2px solid #e9d5ff;
                font-weight: 700;
                background: qlineargradient(x1:0, y1:1, x2:0, y2:0, stop:0 rgba(168, 85, 247, 0.18), stop:1 transparent);
            }
            QPushButton#SafeTabBtn {
                background-color: transparent;
                color: #a1a1aa;
                border: none;
                border-bottom: 2px solid transparent;
                border-radius: 0px;
                padding: 12px 15px;
                font-size: 12px;
                font-weight: 500;
            }
            QPushButton#SafeTabBtn:hover {
                color: #fde68a;
                background-color: rgba(255, 255, 255, 0.06);
            }
            QPushButton#SafeTabBtn:checked {
                color: #fbbf24;
                border-bottom: 2px solid #f59e0b;
                font-weight: 700;
                background: qlineargradient(x1:0, y1:1, x2:0, y2:0, stop:0 rgba(245, 158, 11, 0.16), stop:1 transparent);
            }
            QScrollArea {
                background-color: transparent;
                border: none;
            }
            QWidget#ScrollPage {
                background-color: transparent;
            }
            QFrame#Card {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(255,255,255,0.08), stop:0.55 rgba(168,85,247,0.06), stop:1 rgba(12,12,18,0.85));
                border: 1px solid rgba(255, 255, 255, 0.24);
                border-radius: 14px;
            }
            QFrame#PreviewCard {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(255,255,255,0.10), stop:0.55 rgba(168,85,247,0.09), stop:1 rgba(10,10,16,0.88));
                border: 1px solid rgba(255, 255, 255, 0.30);
                border-radius: 12px;
            }
            QFrame#SlotCard {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(255,255,255,0.07), stop:0.55 rgba(168,85,247,0.05), stop:1 rgba(12,12,18,0.82));
                border: 1px solid rgba(255, 255, 255, 0.22);
                border-radius: 14px;
            }
            QFrame#SlotCard:hover {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(255,255,255,0.12), stop:0.55 rgba(168,85,247,0.11), stop:1 rgba(16,14,24,0.88));
                border: 1px solid rgba(255, 255, 255, 0.44);
            }
            QFrame#SlotCardSelected {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(255,255,255,0.16), stop:0.55 rgba(168,85,247,0.18), stop:1 rgba(18,13,30,0.92));
                border: 1px solid rgba(255, 255, 255, 0.65);
                border-radius: 14px;
            }
            QFrame#SlotCardHidden {
                background-color: rgba(10, 10, 14, 0.65);
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 14px;
            }
            QFrame#EditorDrawer {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 rgba(255,255,255,0.14), stop:0.55 rgba(168,85,247,0.16), stop:1 rgba(16,12,26,0.92));
                border: 1px solid rgba(255, 255, 255, 0.50);
                border-radius: 14px;
            }
            QLabel {
                color: #e4e4e7;
                font-size: 12px;
            }
            QLabel#CardTitle {
                color: #ffffff;
                font-size: 13px;
                font-weight: 700;
            }
            QLabel#CardDesc {
                color: #c4b5fd;
                font-size: 11px;
            }
            QLabel#FieldLabel {
                color: #e4e4e7;
                font-size: 12px;
                font-weight: 600;
                min-width: 175px;
            }
            QLineEdit, QSpinBox, QDoubleSpinBox, QComboBox {
                background-color: rgba(10, 9, 18, 0.85);
                border: 1px solid rgba(255, 255, 255, 0.24);
                border-radius: 9px;
                padding: 7px 11px;
                color: #fafafa;
                font-size: 12px;
                min-height: 18px;
            }
            QLineEdit:focus, QSpinBox:focus, QDoubleSpinBox:focus, QComboBox:focus {
                border: 1px solid #e9d5ff;
                background-color: #07060d;
            }
            QComboBox::drop-down {
                border: none;
                width: 24px;
            }
            QComboBox QAbstractItemView {
                background-color: #100e18;
                color: #fafafa;
                border: 1px solid rgba(255, 255, 255, 0.28);
                selection-background-color: rgba(168, 85, 247, 0.35);
            }
            QSlider::groove:horizontal {
                height: 5px;
                background: rgba(255, 255, 255, 0.14);
                border-radius: 3px;
            }
            QSlider::sub-page:horizontal {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #ffffff, stop:1 #c084fc);
                border-radius: 3px;
            }
            QSlider::handle:horizontal {
                background: #ffffff;
                border: 2px solid #a855f7;
                width: 16px;
                height: 16px;
                margin: -6px 0;
                border-radius: 8px;
            }
            QCheckBox {
                color: #e4e4e7;
                font-size: 12px;
                spacing: 10px;
                padding: 3px 0px;
            }
            QCheckBox::indicator {
                width: 16px;
                height: 16px;
                border-radius: 4px;
                border: 1px solid rgba(255, 255, 255, 0.32);
                background-color: rgba(10, 9, 18, 0.85);
            }
            QCheckBox::indicator:checked {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #ffffff, stop:1 #d8b4fe);
                border: 1px solid #ffffff;
            }
            QPushButton {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #ffffff, stop:0.55 #f3e8ff, stop:1 #d8b4fe);
                color: #09090b;
                border: 1px solid rgba(255, 255, 255, 0.85);
                border-radius: 9px;
                padding: 8px 16px;
                font-weight: 700;
                font-size: 12px;
            }
            QPushButton:hover {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #ffffff, stop:0.5 #faf5ff, stop:1 #e9d5ff);
            }
            QPushButton.secondary {
                background-color: rgba(255, 255, 255, 0.07);
                border: 1px solid rgba(255, 255, 255, 0.28);
                color: #f4f4f5;
                font-weight: 600;
                padding: 7px 13px;
            }
            QPushButton.secondary:hover {
                background-color: rgba(255, 255, 255, 0.14);
                border-color: rgba(255, 255, 255, 0.55);
                color: #ffffff;
            }
            QPushButton.preset {
                background-color: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.20);
                color: #d4d4d8;
                padding: 5px 11px;
                font-size: 11px;
                font-weight: 600;
                border-radius: 8px;
            }
            QPushButton.preset:hover {
                border-color: rgba(255, 255, 255, 0.45);
                color: #ffffff;
            }
            QPushButton.preset_active {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #ffffff, stop:0.55 #f3e8ff, stop:1 #d8b4fe);
                border: 1px solid #ffffff;
                color: #09090b;
                padding: 5px 11px;
                font-size: 11px;
                font-weight: 700;
                border-radius: 8px;
            }
            QPushButton#CardIconBtn, QPushButton#CardDeleteBtn {
                background-color: transparent;
                border: 1px solid transparent;
                border-radius: 5px;
                color: #71717a;
                padding: 0px;
                font-size: 12px;
                font-weight: 600;
            }
            QPushButton#CardIconBtn:hover {
                color: #ffffff;
                background-color: rgba(255, 255, 255, 0.08);
            }
            QPushButton#CardIconBtn:disabled {
                color: #27272a;
            }
            QPushButton#CardDeleteBtn:hover {
                color: #fb7185;
                background-color: rgba(244, 63, 94, 0.12);
            }
            QPushButton.danger {
                background-color: #dc2626;
                border: 1px solid #ef4444;
                color: #ffffff;
            }
            QPushButton.danger:hover {
                background-color: #b91c1c;
            }
            QScrollBar:vertical {
                background: #09090c;
                width: 8px;
                border-radius: 4px;
            }
            QScrollBar::handle:vertical {
                background: #27272f;
                border-radius: 4px;
                min-height: 24px;
            }
            QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {
                height: 0px;
            }
        """)

        main_layout = QVBoxLayout(self)
        main_layout.setContentsMargins(0, 0, 0, 0)
        main_layout.setSpacing(0)

        # ── Top Header Bar (matches Web Customizer) ─────────────────────────
        header_bar = QFrame()
        header_bar.setObjectName("HeaderBar")
        header_layout = QHBoxLayout(header_bar)
        header_layout.setContentsMargins(22, 14, 22, 14)
        header_layout.setSpacing(12)

        badge_icon = QLabel("✦")
        badge_icon.setFixedSize(36, 36)
        badge_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        badge_icon.setStyleSheet(
            "background-color: rgba(255, 255, 255, 0.07); "
            "border: 1px solid rgba(255, 255, 255, 0.22); "
            "border-radius: 10px; color: #ffffff; font-size: 16px; font-weight: bold;"
        )
        header_layout.addWidget(badge_icon)

        title_col = QVBoxLayout()
        title_col.setSpacing(1)
        header_title = QLabel("Radial Wheel & System Customizer")
        header_title.setStyleSheet("font-size: 14px; font-weight: 700; color: #ffffff;")
        header_sub = QLabel("Configure wheel capacity, radial wedge cards, hotkeys, themes, and diagnostics")
        header_sub.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        title_col.addWidget(header_title)
        title_col.addWidget(header_sub)
        header_layout.addLayout(title_col)
        header_layout.addStretch()

        if self.is_safe_mode:
            status_pill = QLabel("SAFE MODE")
            status_pill.setStyleSheet(
                "background-color: rgba(217, 119, 6, 0.20); color: #fbbf24; "
                "border: 1px solid rgba(245, 158, 11, 0.45); font-weight: 700; "
                "padding: 4px 10px; border-radius: 7px; font-size: 10px;"
            )
        else:
            status_pill = QLabel("NATIVE ENGINE READY")
            status_pill.setStyleSheet(
                "background-color: rgba(255, 255, 255, 0.06); color: #e4e4e7; "
                "border: 1px solid rgba(255, 255, 255, 0.18); font-weight: 700; "
                "padding: 4px 10px; border-radius: 7px; font-size: 10px;"
            )
        header_layout.addWidget(status_pill)
        main_layout.addWidget(header_bar)

        # ── Centered Underline Tab Bar ──────────────────────────────────────
        tab_wrap = QFrame()
        tab_wrap.setObjectName("TabBarWrap")
        tab_row = QHBoxLayout(tab_wrap)
        tab_row.setContentsMargins(16, 0, 16, 0)
        tab_row.setSpacing(2)
        tab_row.addStretch()

        self.tab_group = QButtonGroup(self)
        self.tab_group.setExclusive(True)
        self.tab_stack = QStackedWidget()
        self.slots_scroll: Optional[QScrollArea] = None

        tab_specs = [
            ("Wheel Slots", self.create_slots_tab(), "TabBtn"),
            ("Triggers && Keys", self.create_general_tab(), "TabBtn"),
            ("Themes && Radius", self.create_appearance_tab(), "TabBtn"),
            ("Cursor && Flick", self.create_gestures_tab(), "TabBtn"),
            ("Memory && Health", self.create_performance_tab(), "TabBtn"),
            ("Safe Mode", self.create_safe_mode_tab(), "SafeTabBtn"),
        ]

        for idx, (label, page_widget, obj_name) in enumerate(tab_specs):
            btn = QPushButton(label)
            btn.setObjectName(obj_name)
            btn.setCheckable(True)
            btn.setCursor(Qt.CursorShape.PointingHandCursor)
            if idx == 0:
                btn.setChecked(True)
            self.tab_group.addButton(btn, idx)
            tab_row.addWidget(btn)

            scroll = QScrollArea()
            scroll.setWidgetResizable(True)
            scroll.setFrameShape(QFrame.Shape.NoFrame)
            page_widget.setObjectName("ScrollPage")
            scroll.setWidget(page_widget)
            self.tab_stack.addWidget(scroll)
            if idx == 0:
                self.slots_scroll = scroll

        tab_row.addStretch()
        self.tab_group.idClicked.connect(self.tab_stack.setCurrentIndex)

        main_layout.addWidget(tab_wrap)
        main_layout.addWidget(self.tab_stack, 1)

        # ── Footer Action Bar ───────────────────────────────────────────────
        footer_bar = QFrame()
        footer_bar.setObjectName("FooterBar")
        btn_bar = QHBoxLayout(footer_bar)
        btn_bar.setContentsMargins(22, 12, 22, 12)
        btn_bar.setSpacing(10)

        footer_note = QLabel(f"100% Offline  ·  Working Set: {get_process_memory_mb()} MB")
        footer_note.setStyleSheet("font-size: 11px; color: #71717a;")
        btn_bar.addWidget(footer_note)
        btn_bar.addStretch()

        btn_cancel = QPushButton("Cancel")
        btn_cancel.setProperty("class", "secondary")
        btn_cancel.clicked.connect(self.reject)
        btn_bar.addWidget(btn_cancel)

        btn_save = QPushButton("Save && Apply")
        btn_save.clicked.connect(self.save_and_apply)
        btn_bar.addWidget(btn_save)

        main_layout.addWidget(footer_bar)

    def _make_card(self, title: str, subtitle: str = "") -> Tuple[QFrame, QVBoxLayout]:
        card = QFrame()
        card.setObjectName("Card")
        v = QVBoxLayout(card)
        v.setContentsMargins(18, 16, 18, 16)
        v.setSpacing(10)

        lbl_title = QLabel(title)
        lbl_title.setObjectName("CardTitle")
        v.addWidget(lbl_title)
        if subtitle:
            lbl_sub = QLabel(subtitle)
            lbl_sub.setObjectName("CardDesc")
            lbl_sub.setWordWrap(True)
            v.addWidget(lbl_sub)
        return card, v

    @staticmethod
    def _clear_layout(layout):
        while layout.count():
            child = layout.takeAt(0)
            if child.widget() is not None:
                child.widget().deleteLater()
            elif child.layout() is not None:
                SettingsDialog._clear_layout(child.layout())

    def create_general_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(14)

        card, form = self._make_card(
            "Core Behavior & Summon Shortcuts",
            "Customize how Radial Access launches, which global key combo summons the wheel, and startup behavior."
        )

        # App Name
        h_name = QHBoxLayout()
        lbl_name = QLabel("Application Name:")
        lbl_name.setObjectName("FieldLabel")
        h_name.addWidget(lbl_name)
        self.edit_app_name = QLineEdit(self.config.get("settings", {}).get("app_name", "Radial Access"))
        h_name.addWidget(self.edit_app_name, 1)
        form.addLayout(h_name)

        # Global Hotkey with interactive key-capture recorder
        h_hotkey = QHBoxLayout()
        lbl_hk = QLabel("Summon Hotkey:")
        lbl_hk.setObjectName("FieldLabel")
        h_hotkey.addWidget(lbl_hk)
        self.edit_hotkey = QLineEdit(self.config.get("settings", {}).get("hotkey", "<alt>+g"))
        self.edit_hotkey.setPlaceholderText("<alt>+g or <ctrl>+<shift>+<space>")
        h_hotkey.addWidget(self.edit_hotkey, 1)

        self._capturing_hotkey = False
        self.btn_capture_hotkey = QPushButton("Record Key...")
        self.btn_capture_hotkey.setProperty("class", "secondary")

        def toggle_capture():
            self._capturing_hotkey = not self._capturing_hotkey
            if self._capturing_hotkey:
                self.btn_capture_hotkey.setText("Listening... (Esc)")
                self.btn_capture_hotkey.setFocus()
            else:
                self.btn_capture_hotkey.setText("Record Key...")

        def capture_key_event(ev):
            if not self._capturing_hotkey:
                QPushButton.keyPressEvent(self.btn_capture_hotkey, ev)
                return
            k = ev.key()
            if k == Qt.Key.Key_Escape:
                self._capturing_hotkey = False
                self.btn_capture_hotkey.setText("Record Key...")
                return
            if k in (Qt.Key.Key_Control, Qt.Key.Key_Shift, Qt.Key.Key_Alt, Qt.Key.Key_Meta):
                return
            mods = ev.modifiers()
            parts = []
            if mods & Qt.KeyboardModifier.ControlModifier:
                parts.append("<ctrl>")
            if mods & Qt.KeyboardModifier.AltModifier:
                parts.append("<alt>")
            if mods & Qt.KeyboardModifier.ShiftModifier:
                parts.append("<shift>")
            if k == Qt.Key.Key_Space:
                parts.append("<space>")
            elif Qt.Key.Key_F1 <= k <= Qt.Key.Key_F12:
                parts.append(f"<f{k - Qt.Key.Key_F1 + 1}>")
            else:
                ch = ev.text().strip().lower()
                if ch:
                    parts.append(ch)
            if parts:
                self.edit_hotkey.setText("+".join(parts))
            self._capturing_hotkey = False
            self.btn_capture_hotkey.setText("Record Key...")

        self.btn_capture_hotkey.clicked.connect(toggle_capture)
        self.btn_capture_hotkey.keyPressEvent = capture_key_event
        h_hotkey.addWidget(self.btn_capture_hotkey)
        form.addLayout(h_hotkey)

        # Quick Hotkey Presets
        h_presets = QHBoxLayout()
        lbl_pre = QLabel("Quick Presets:")
        lbl_pre.setObjectName("FieldLabel")
        h_presets.addWidget(lbl_pre)
        for preset_label, preset_val in [("Alt+G", "<alt>+g"), ("Ctrl+Shift+Space", "<ctrl>+<shift>+<space>"), ("Ctrl+Space", "<ctrl>+<space>"), ("Alt+Space", "<alt>+<space>")]:
            btn_pre = QPushButton(preset_label)
            btn_pre.setProperty("class", "preset")
            btn_pre.clicked.connect(lambda checked=False, val=preset_val: self.edit_hotkey.setText(val))
            h_presets.addWidget(btn_pre)
        h_presets.addStretch()
        form.addLayout(h_presets)

        # Mouse Trigger selector (Middle click removed by default)
        h_mouse = QHBoxLayout()
        lbl_mt = QLabel("Mouse Summon Trigger:")
        lbl_mt.setObjectName("FieldLabel")
        h_mouse.addWidget(lbl_mt)
        self.combo_mouse_trigger = QComboBox()
        self.combo_mouse_trigger.addItem("Disabled (Keyboard Only - Recommended)", "none")
        self.combo_mouse_trigger.addItem("Right Click Hold / Flick", "right_click")
        self.combo_mouse_trigger.addItem("Mouse Side Button (XButton1 / XButton2)", "side_button")
        self.combo_mouse_trigger.addItem("Both Side Buttons Together (XButton1 + XButton2)", "both_side_buttons")
        self.combo_mouse_trigger.addItem("Middle Click (Legacy)", "middle_click")

        current_mt = str(self.config.get("settings", {}).get("mouse_trigger", "none")).lower()
        if current_mt in ("false", "none", "off"):
            self.combo_mouse_trigger.setCurrentIndex(0)
        elif current_mt in ("right_click", "right"):
            self.combo_mouse_trigger.setCurrentIndex(1)
        elif current_mt in ("side_button", "xbutton1"):
            self.combo_mouse_trigger.setCurrentIndex(2)
        elif current_mt in ("both_side_buttons", "x1+x2", "dual_side"):
            self.combo_mouse_trigger.setCurrentIndex(3)
        elif current_mt in ("middle_click", "middle", "true"):
            self.combo_mouse_trigger.setCurrentIndex(4)
        h_mouse.addWidget(self.combo_mouse_trigger, 1)
        form.addLayout(h_mouse)

        layout.addWidget(card)

        card_opts, v_opts = self._make_card(
            "Session & Audio Preferences",
            "Control wheel dismissal, optional WebAudio-style ticks, and Windows boot launch."
        )
        self.chk_close_on_action = QCheckBox("Automatically close radial wheel when an action or slot is executed")
        self.chk_close_on_action.setChecked(self.config.get("settings", {}).get("close_on_action", True))
        v_opts.addWidget(self.chk_close_on_action)

        self.chk_sound = QCheckBox("Enable acoustic chimes and hover tick feedback (Zero Latency when Off)")
        self.chk_sound.setChecked(self.config.get("settings", {}).get("sound_enabled", False))
        v_opts.addWidget(self.chk_sound)

        self.chk_startup = QCheckBox("Launch Radial Access automatically on Windows startup")
        self.chk_startup.setChecked(self.check_windows_startup())
        v_opts.addWidget(self.chk_startup)

        layout.addWidget(card_opts)
        layout.addStretch()
        return widget

    def create_gestures_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(14)

        card, v = self._make_card(
            "Directional Mouse-Flick Physics",
            "Tune flick velocity detection, inner-vs-outer trigger travel, and secondary tooltip hover dwell."
        )

        self.chk_flick = QCheckBox("Enable mouse-flick gestures (trigger items by swiping without clicking)")
        self.chk_flick.setChecked(self.config.get("settings", {}).get("flick_gestures_enabled", True))
        v.addWidget(self.chk_flick)

        # Speed threshold
        h_speed = QHBoxLayout()
        lbl_spd = QLabel("Flick Velocity Threshold (px/sec):")
        lbl_spd.setObjectName("FieldLabel")
        h_speed.addWidget(lbl_spd)
        self.spin_flick_speed = QSpinBox()
        self.spin_flick_speed.setRange(200, 1500)
        self.spin_flick_speed.setSingleStep(50)
        self.spin_flick_speed.setValue(int(self.config.get("settings", {}).get("flick_threshold_speed", 450.0)))
        h_speed.addWidget(self.spin_flick_speed, 1)
        v.addLayout(h_speed)

        # Min Distance
        h_dist = QHBoxLayout()
        lbl_dst = QLabel("Minimum Flick Distance (px):")
        lbl_dst.setObjectName("FieldLabel")
        h_dist.addWidget(lbl_dst)
        self.spin_flick_dist = QSpinBox()
        self.spin_flick_dist.setRange(20, 120)
        self.spin_flick_dist.setValue(int(self.config.get("settings", {}).get("flick_min_distance", 50)))
        h_dist.addWidget(self.spin_flick_dist, 1)
        v.addLayout(h_dist)

        # Tooltip delay
        h_dwell = QHBoxLayout()
        lbl_dwl = QLabel("Tooltip Dwell Delay (seconds):")
        lbl_dwl.setObjectName("FieldLabel")
        h_dwell.addWidget(lbl_dwl)
        self.spin_tooltip_delay = QDoubleSpinBox()
        self.spin_tooltip_delay.setRange(0.15, 1.50)
        self.spin_tooltip_delay.setSingleStep(0.05)
        self.spin_tooltip_delay.setValue(float(self.config.get("settings", {}).get("hover_tooltip_delay", 0.35)))
        h_dwell.addWidget(self.spin_tooltip_delay, 1)
        v.addLayout(h_dwell)

        # Hover-to-open subfolder debounce
        self.chk_hover_subfolder = QCheckBox("Hover-to-open subfolders after dwell delay (debounce)")
        self.chk_hover_subfolder.setChecked(self.config.get("settings", {}).get("hover_to_open_subfolder", True))
        v.addWidget(self.chk_hover_subfolder)

        h_sub_delay = QHBoxLayout()
        lbl_sub_dl = QLabel("Subfolder Hover Debounce (seconds):")
        lbl_sub_dl.setObjectName("FieldLabel")
        h_sub_delay.addWidget(lbl_sub_dl)
        self.spin_subfolder_delay = QDoubleSpinBox()
        self.spin_subfolder_delay.setRange(0.15, 0.80)
        self.spin_subfolder_delay.setSingleStep(0.05)
        self.spin_subfolder_delay.setValue(float(self.config.get("settings", {}).get("hover_subfolder_delay", 0.32)))
        h_sub_delay.addWidget(self.spin_subfolder_delay, 1)
        v.addLayout(h_sub_delay)

        layout.addWidget(card)
        layout.addStretch()
        return widget

    def create_appearance_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(14)

        card, v = self._make_card(
            "Radial Geometry & Visual Theme",
            "Choose a dark-mode color palette and adjust the base wheel outer, inner hub, and deadzone radii."
        )

        # Theme selector
        h_theme = QHBoxLayout()
        lbl_thm = QLabel("Preset Theme:")
        lbl_thm.setObjectName("FieldLabel")
        h_theme.addWidget(lbl_thm)
        self.combo_theme = QComboBox()
        self.combo_theme.addItems(list(THEME_PRESETS.keys()))
        current_theme_name = self.config.get("settings", {}).get("theme", {}).get("name", "Arcane Void")
        if current_theme_name in THEME_PRESETS:
            self.combo_theme.setCurrentText(current_theme_name)
        h_theme.addWidget(self.combo_theme, 1)
        v.addLayout(h_theme)

        # Outer Radius
        h_outer = QHBoxLayout()
        lbl_out = QLabel("Outer Wheel Radius (px):")
        lbl_out.setObjectName("FieldLabel")
        h_outer.addWidget(lbl_out)
        self.spin_outer_r = QSpinBox()
        self.spin_outer_r.setRange(120, 240)
        self.spin_outer_r.setValue(int(self.config.get("settings", {}).get("outer_radius", 142)))
        h_outer.addWidget(self.spin_outer_r, 1)
        v.addLayout(h_outer)

        # Inner Radius
        h_inner = QHBoxLayout()
        lbl_in = QLabel("Inner Hub Radius (px):")
        lbl_in.setObjectName("FieldLabel")
        h_inner.addWidget(lbl_in)
        self.spin_inner_r = QSpinBox()
        self.spin_inner_r.setRange(45, 95)
        self.spin_inner_r.setValue(int(self.config.get("settings", {}).get("inner_radius", 48)))
        h_inner.addWidget(self.spin_inner_r, 1)
        v.addLayout(h_inner)

        # Deadzone
        h_dead = QHBoxLayout()
        lbl_dd = QLabel("Center Deadzone Radius (px):")
        lbl_dd.setObjectName("FieldLabel")
        h_dead.addWidget(lbl_dd)
        self.spin_deadzone = QSpinBox()
        self.spin_deadzone.setRange(20, 60)
        self.spin_deadzone.setValue(int(self.config.get("settings", {}).get("center_deadzone", 32)))
        h_dead.addWidget(self.spin_deadzone, 1)
        v.addLayout(h_dead)

        layout.addWidget(card)
        layout.addStretch()
        return widget

    def create_slots_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(16)

        curr_slots = max(4, min(16, int(self.config.get("settings", {}).get("slot_count", len(self.slot_items) or 8))))

        # ── Card 1: Dynamic Wheel Capacity + Live Preview ───────────────────
        cap_card, cap_v = self._make_card(
            "Dynamic Wheel Capacity",
            "Automatically scales from single ring (4–12) to dual concentric rings (13–16) to preserve 45° flick sectors."
        )

        # Top status row
        badge_row = QHBoxLayout()
        self.lbl_layout_badge = QLabel()
        badge_row.addWidget(self.lbl_layout_badge)
        badge_row.addStretch()
        self.lbl_slot_pill = QLabel(f"{curr_slots} Slots")
        self.lbl_slot_pill.setStyleSheet(
            "font-family: Consolas, monospace; font-size: 12px; font-weight: 700; "
            "color: #fafafa; background-color: rgba(255,255,255,0.07); "
            "border: 1px solid rgba(255,255,255,0.20); padding: 4px 10px; border-radius: 7px;"
        )
        badge_row.addWidget(self.lbl_slot_pill)
        cap_v.addLayout(badge_row)

        # Preview + Slider Split
        split_row = QHBoxLayout()
        split_row.setSpacing(16)

        preview_frame = QFrame()
        preview_frame.setObjectName("PreviewCard")
        pv_v = QVBoxLayout(preview_frame)
        pv_v.setContentsMargins(10, 8, 10, 8)
        pv_v.setSpacing(3)
        self.wheel_preview = WheelPreviewWidget(curr_slots, self.slot_items)
        pv_v.addWidget(self.wheel_preview, 0, Qt.AlignmentFlag.AlignCenter)
        self.lbl_preview_cap = QLabel()
        self.lbl_preview_cap.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.lbl_preview_cap.setStyleSheet("font-family: Consolas, monospace; font-size: 10px; color: #a1a1aa;")
        pv_v.addWidget(self.lbl_preview_cap)
        split_row.addWidget(preview_frame)

        ctrl_col = QVBoxLayout()
        ctrl_col.setSpacing(8)

        ticks_row = QHBoxLayout()
        for tick_lbl in ["4 (Single)", "8 (Classic)", "12 (Large)", "16 (Dual 8+8)"]:
            tl = QLabel(tick_lbl)
            tl.setStyleSheet("font-family: Consolas, monospace; font-size: 10px; color: #71717a;")
            ticks_row.addWidget(tl)
            if tick_lbl != "16 (Dual 8+8)":
                ticks_row.addStretch()
        ctrl_col.addLayout(ticks_row)

        slider_row = QHBoxLayout()
        slider_row.setSpacing(10)
        self.slider_slot_count = QSlider(Qt.Orientation.Horizontal)
        self.slider_slot_count.setRange(4, 16)
        self.slider_slot_count.setValue(curr_slots)
        slider_row.addWidget(self.slider_slot_count, 1)

        self.spin_slot_count = QSpinBox()
        self.spin_slot_count.setRange(4, 16)
        self.spin_slot_count.setValue(curr_slots)
        self.spin_slot_count.setFixedWidth(64)
        slider_row.addWidget(self.spin_slot_count)
        ctrl_col.addLayout(slider_row)

        preset_row = QHBoxLayout()
        preset_row.setSpacing(6)
        self._slot_preset_btns: Dict[int, QPushButton] = {}
        for p_val in [4, 6, 8, 10, 12, 14, 16]:
            pb = QPushButton(str(p_val))
            pb.setCursor(Qt.CursorShape.PointingHandCursor)
            pb.clicked.connect(lambda checked=False, v=p_val: self.spin_slot_count.setValue(v))
            self._slot_preset_btns[p_val] = pb
            preset_row.addWidget(pb)
        preset_row.addStretch()
        ctrl_col.addLayout(preset_row)

        self.lbl_hidden_notice = QLabel()
        self.lbl_hidden_notice.setStyleSheet("font-size: 11px; color: #fbbf24;")
        ctrl_col.addWidget(self.lbl_hidden_notice)
        ctrl_col.addStretch()

        split_row.addLayout(ctrl_col, 1)
        cap_v.addLayout(split_row)
        layout.addWidget(cap_card)

        # ── Section 2: Current Radial Wheel Layout (Card Grid Selector) ─────
        grid_header = QHBoxLayout()
        grid_header.setContentsMargins(2, 4, 2, 0)
        self.lbl_grid_heading = QLabel(f"Current Radial Wheel Layout ({min(curr_slots, len(self.slot_items))} Wedges)")
        self.lbl_grid_heading.setStyleSheet("font-size: 13px; font-weight: 700; color: #ffffff;")
        grid_header.addWidget(self.lbl_grid_heading)
        grid_header.addStretch()

        lbl_grid_hint = QLabel("Click any wedge to edit  ·  Reorder or inspect folder suboptions")
        lbl_grid_hint.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        grid_header.addWidget(lbl_grid_hint)
        layout.addLayout(grid_header)

        # Quick Action / Add Wedge Bar
        add_bar = QFrame()
        add_bar.setObjectName("Card")
        add_h = QHBoxLayout(add_bar)
        add_h.setContentsMargins(14, 10, 14, 10)
        add_h.setSpacing(8)

        self.edit_new_label = QLineEdit()
        self.edit_new_label.setPlaceholderText("New wedge label (e.g. GitHub, Dev Folder)...")
        add_h.addWidget(self.edit_new_label, 2)

        self.combo_new_type = QComboBox()
        self.combo_new_type.addItem("Command", "command")
        self.combo_new_type.addItem("Folder (Suboptions)", "folder")
        self.combo_new_type.addItem("Web URL", "url")
        self.combo_new_type.addItem("System App", "system")
        add_h.addWidget(self.combo_new_type, 1)

        self.edit_new_payload = QLineEdit()
        self.edit_new_payload.setPlaceholderText("Command / URL / Path...")
        add_h.addWidget(self.edit_new_payload, 2)

        btn_add_slot = QPushButton("+ Add Wedge")
        btn_add_slot.setCursor(Qt.CursorShape.PointingHandCursor)
        add_h.addWidget(btn_add_slot)

        btn_open_json = QPushButton("config.json")
        btn_open_json.setProperty("class", "secondary")
        btn_open_json.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_open_json.clicked.connect(lambda: subprocess.Popen(f'notepad.exe "{CONFIG_PATH}"', shell=True))
        add_h.addWidget(btn_open_json)
        layout.addWidget(add_bar)

        # Cards Grid Container
        self.cards_container = QWidget()
        self.cards_grid = QGridLayout(self.cards_container)
        self.cards_grid.setContentsMargins(0, 0, 0, 0)
        self.cards_grid.setSpacing(12)
        layout.addWidget(self.cards_container)

        # Inline Selected Slot Editor & Suboptions Drawer (shown on card click)
        self.editor_drawer = QFrame()
        self.editor_drawer.setObjectName("EditorDrawer")
        self.editor_drawer_layout = QVBoxLayout(self.editor_drawer)
        self.editor_drawer_layout.setContentsMargins(18, 16, 18, 16)
        self.editor_drawer_layout.setSpacing(12)
        self.editor_drawer.setVisible(False)
        layout.addWidget(self.editor_drawer)

        layout.addStretch()

        self._card_widgets: List[SlotCardWidget] = []

        def scroll_to_editor():
            if self.slots_scroll is not None and self.editor_drawer.isVisible():
                self.slots_scroll.ensureWidgetVisible(self.editor_drawer, 0, 28)

        def refresh_cards_in_place():
            cap = self.spin_slot_count.value()
            active_count = min(cap, len(self.slot_items))
            is_dual = cap >= 13
            self.lbl_grid_heading.setText(f"Current Radial Wheel Layout ({active_count} Wedges)")
            if len(self._card_widgets) != len(self.slot_items):
                rebuild_cards()
                return
            for idx, (card, item) in enumerate(zip(self._card_widgets, self.slot_items)):
                card.update_card(
                    idx=idx,
                    item=item,
                    total_active=active_count,
                    total_items=len(self.slot_items),
                    is_selected=(self.selected_slot_index == idx),
                    is_hidden=(idx >= cap),
                    is_dual=is_dual,
                )

        def select_slot(idx: int):
            opening = (self.selected_slot_index != idx)
            self.selected_slot_index = idx if opening else None
            refresh_cards_in_place()
            QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor) if opening else None))

        def open_suboptions(idx: int):
            self.selected_slot_index = idx
            refresh_cards_in_place()
            QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor)))

        def move_slot(idx: int, delta: int):
            target = idx + delta
            if target < 0 or target >= len(self.slot_items):
                return
            self.slot_items[idx], self.slot_items[target] = self.slot_items[target], self.slot_items[idx]
            if self.selected_slot_index == idx:
                self.selected_slot_index = target
            elif self.selected_slot_index == target:
                self.selected_slot_index = idx
            QTimer.singleShot(0, lambda: sync_slot_capacity(self.spin_slot_count.value()))

        def delete_slot(idx: int):
            if idx < 0 or idx >= len(self.slot_items):
                return
            self.slot_items.pop(idx)
            if self.selected_slot_index is not None:
                if self.selected_slot_index == idx:
                    self.selected_slot_index = None
                elif self.selected_slot_index > idx:
                    self.selected_slot_index -= 1
            def apply_del():
                if self.spin_slot_count.value() > len(self.slot_items) and len(self.slot_items) >= 4:
                    self.spin_slot_count.setValue(len(self.slot_items))
                else:
                    sync_slot_capacity(self.spin_slot_count.value())
            QTimer.singleShot(0, apply_del)

        def rebuild_cards():
            self._clear_layout(self.cards_grid)
            self._card_widgets.clear()
            cap = self.spin_slot_count.value()
            active_count = min(cap, len(self.slot_items))
            is_dual = cap >= 13
            self.lbl_grid_heading.setText(f"Current Radial Wheel Layout ({active_count} Wedges)")

            cols = 4
            for idx, item in enumerate(self.slot_items):
                card = SlotCardWidget(
                    idx=idx,
                    item=item,
                    total_active=active_count,
                    total_items=len(self.slot_items),
                    is_selected=(self.selected_slot_index == idx),
                    is_hidden=(idx >= cap),
                    is_dual=is_dual,
                    on_select=select_slot,
                    on_open_suboptions=open_suboptions,
                    on_move_left=lambda i: move_slot(i, -1),
                    on_move_right=lambda i: move_slot(i, 1),
                    on_delete=delete_slot,
                )
                self._card_widgets.append(card)
                self.cards_grid.addWidget(card, idx // cols, idx % cols)

            for c in range(cols):
                self.cards_grid.setColumnStretch(c, 1)

        def rebuild_editor():
            self._clear_layout(self.editor_drawer_layout)
            idx = self.selected_slot_index
            if idx is None or idx < 0 or idx >= len(self.slot_items):
                self.editor_drawer.setVisible(False)
                return

            item = self.slot_items[idx]
            self.editor_drawer.setVisible(True)

            # Drawer Header
            hdr = QHBoxLayout()
            lbl_ed = QLabel(f"Editing Slot {idx + 1} · {item.get('label', 'Wedge')}")
            lbl_ed.setStyleSheet("font-size: 13px; font-weight: 700; color: #ffffff;")
            hdr.addWidget(lbl_ed)
            hdr.addStretch()

            btn_done = QPushButton("Done")
            btn_done.setProperty("class", "secondary")
            btn_done.setCursor(Qt.CursorShape.PointingHandCursor)
            def close_drawer():
                self.selected_slot_index = None
                refresh_cards_in_place()
                QTimer.singleShot(0, rebuild_editor)
            btn_done.clicked.connect(close_drawer)
            hdr.addWidget(btn_done)
            self.editor_drawer_layout.addLayout(hdr)

            # Row 1: Icon, Label, Shortcut, Type
            row1 = QHBoxLayout()
            row1.setSpacing(10)

            col_icon = QVBoxLayout()
            col_icon.setSpacing(4)
            col_icon.addWidget(QLabel("Icon"))
            ed_icon = QLineEdit(str(item.get("icon", "✦")))
            ed_icon.setFixedWidth(64)
            ed_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
            col_icon.addWidget(ed_icon)
            row1.addLayout(col_icon)

            col_lbl = QVBoxLayout()
            col_lbl.setSpacing(4)
            col_lbl.addWidget(QLabel("Label"))
            ed_label = QLineEdit(str(item.get("label", "")))
            col_lbl.addWidget(ed_label)
            row1.addLayout(col_lbl, 2)

            col_key = QVBoxLayout()
            col_key.setSpacing(4)
            col_key.addWidget(QLabel("Key"))
            default_key = str(idx + 1) if idx < 9 else chr(65 + idx - 9)
            ed_key = QLineEdit(str(item.get("shortcutKey", default_key)))
            ed_key.setFixedWidth(64)
            ed_key.setMaxLength(3)
            ed_key.setAlignment(Qt.AlignmentFlag.AlignCenter)
            col_key.addWidget(ed_key)
            row1.addLayout(col_key)

            col_type = QVBoxLayout()
            col_type.setSpacing(4)
            col_type.addWidget(QLabel("Type"))
            cb_type = QComboBox()
            type_options = ["command", "url", "system", "folder", "folder_path", "sub_menu", "custom"]
            for t in type_options:
                cb_type.addItem(SLOT_TYPE_LABELS.get(t, t), t)
            curr_type = str(item.get("type", "command"))
            t_idx = cb_type.findData(curr_type)
            if t_idx >= 0:
                cb_type.setCurrentIndex(t_idx)
            col_type.addWidget(cb_type)
            row1.addLayout(col_type, 1)
            self.editor_drawer_layout.addLayout(row1)

            # Row 2: Payload & Description
            row2 = QHBoxLayout()
            row2.setSpacing(10)

            col_pay = QVBoxLayout()
            col_pay.setSpacing(4)
            col_pay.addWidget(QLabel("Payload / Command / URL"))
            ed_payload = QLineEdit(str(item.get("payload", "")))
            ed_payload.setPlaceholderText("e.g. code . or https://github.com or %USERPROFILE%\\Downloads")
            col_pay.addWidget(ed_payload)
            row2.addLayout(col_pay, 2)

            col_desc = QVBoxLayout()
            col_desc.setSpacing(4)
            col_desc.addWidget(QLabel("Description"))
            ed_desc = QLineEdit(str(item.get("description", "")))
            ed_desc.setPlaceholderText("Short subtitle shown on card and tooltip")
            col_desc.addWidget(ed_desc)
            row2.addLayout(col_desc, 2)
            self.editor_drawer_layout.addLayout(row2)

            # Live field bindings (in-place card update: never destroys widgets on keystroke)
            def on_text_changed():
                item["icon"] = ed_icon.text().strip() or "✦"
                item["label"] = ed_label.text().strip() or f"Slot {idx + 1}"
                item["shortcutKey"] = ed_key.text().strip().upper()
                item["payload"] = ed_payload.text().strip()
                item["description"] = ed_desc.text().strip()
                lbl_ed.setText(f"Editing Slot {idx + 1} · {item['label']}")
                refresh_cards_in_place()

            # Row 3: Quick Icon Presets + Accent Color Swatches
            row3 = QHBoxLayout()
            row3.setSpacing(6)
            lbl_ip = QLabel("Quick Icons:")
            lbl_ip.setStyleSheet("font-size: 11px; color: #a1a1aa;")
            row3.addWidget(lbl_ip)
            for sym in SLOT_ICON_PRESETS[:8]:
                b_sym = QPushButton(sym)
                b_sym.setProperty("class", "preset")
                b_sym.setFixedSize(28, 26)
                b_sym.setStyleSheet("padding: 0px; font-size: 12px;")
                b_sym.setCursor(Qt.CursorShape.PointingHandCursor)
                def apply_icon_preset(checked=False, s=sym):
                    ed_icon.setText(s)
                    on_text_changed()
                b_sym.clicked.connect(apply_icon_preset)
                row3.addWidget(b_sym)

            row3.addSpacing(12)
            lbl_cl = QLabel("Tint:")
            lbl_cl.setStyleSheet("font-size: 11px; color: #a1a1aa;")
            row3.addWidget(lbl_cl)
            swatch_btns: List[Tuple[str, QPushButton]] = []
            for col_hex in SLOT_COLOR_PRESETS:
                b_col = QPushButton()
                b_col.setFixedSize(18, 18)
                b_col.setCursor(Qt.CursorShape.PointingHandCursor)
                is_curr_col = item.get("color", "").lower() == col_hex.lower()
                border_col = "#ffffff" if is_curr_col else "rgba(255,255,255,0.22)"
                b_col.setStyleSheet(
                    f"background-color: {col_hex}; border: 2px solid {border_col}; border-radius: 9px; padding: 0px;"
                )
                swatch_btns.append((col_hex, b_col))
                def set_slot_color(checked=False, c=col_hex):
                    item["color"] = c
                    for hx, sb in swatch_btns:
                        bc = "#ffffff" if hx.lower() == c.lower() else "rgba(255,255,255,0.22)"
                        sb.setStyleSheet(f"background-color: {hx}; border: 2px solid {bc}; border-radius: 9px; padding: 0px;")
                    self.wheel_preview.set_preview_state(self.spin_slot_count.value(), self.slot_items)
                    refresh_cards_in_place()
                b_col.clicked.connect(set_slot_color)
                row3.addWidget(b_col)
            row3.addStretch()
            self.editor_drawer_layout.addLayout(row3)

            ed_icon.textEdited.connect(lambda _: on_text_changed())
            ed_label.textEdited.connect(lambda _: on_text_changed())
            ed_key.textEdited.connect(lambda _: on_text_changed())
            ed_payload.textEdited.connect(lambda _: on_text_changed())
            ed_desc.textEdited.connect(lambda _: on_text_changed())

            def on_type_changed():
                item["type"] = cb_type.currentData() or "command"
                refresh_cards_in_place()
                QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor)))

            cb_type.currentIndexChanged.connect(lambda _: on_type_changed())

            # Folder Suboptions Manager (if folder or sub_menu)
            if str(item.get("type", "")) in ("folder", "sub_menu"):
                sub_sep = QFrame()
                sub_sep.setFixedHeight(1)
                sub_sep.setStyleSheet("background-color: rgba(255,255,255,0.12); border: none;")
                self.editor_drawer_layout.addWidget(sub_sep)

                children = item.setdefault("children", [])
                sub_hdr = QHBoxLayout()
                lbl_sub_h = QLabel(f"Suboptions inside \"{item.get('label', 'Folder')}\" ({len(children)} items)")
                lbl_sub_h.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
                sub_hdr.addWidget(lbl_sub_h)
                sub_hdr.addStretch()
                self.editor_drawer_layout.addLayout(sub_hdr)

                sub_add_row = QHBoxLayout()
                sub_add_row.setSpacing(8)
                ed_sub_lbl = QLineEdit()
                ed_sub_lbl.setPlaceholderText("Suboption label...")
                sub_add_row.addWidget(ed_sub_lbl, 2)

                cb_sub_type = QComboBox()
                cb_sub_type.addItem("Folder Path", "folder_path")
                cb_sub_type.addItem("Command", "command")
                cb_sub_type.addItem("System App", "system")
                cb_sub_type.addItem("Web URL", "url")
                sub_add_row.addWidget(cb_sub_type, 1)

                ed_sub_pay = QLineEdit()
                ed_sub_pay.setPlaceholderText("Path, command, or URL...")
                sub_add_row.addWidget(ed_sub_pay, 2)

                btn_add_sub = QPushButton("+ Add Suboption")
                btn_add_sub.setCursor(Qt.CursorShape.PointingHandCursor)

                def add_suboption():
                    s_lbl = ed_sub_lbl.text().strip()
                    if not s_lbl:
                        return
                    children.append({
                        "id": f"sub_{int(time.time() * 1000)}",
                        "label": s_lbl,
                        "icon": "📄" if cb_sub_type.currentData() == "folder_path" else "⚡",
                        "color": item.get("color", "#f4f4f5"),
                        "type": cb_sub_type.currentData() or "command",
                        "payload": ed_sub_pay.text().strip(),
                        "description": f"Inside {item.get('label', 'Folder')}",
                    })
                    refresh_cards_in_place()
                    QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor)))

                btn_add_sub.clicked.connect(add_suboption)
                sub_add_row.addWidget(btn_add_sub)
                self.editor_drawer_layout.addLayout(sub_add_row)

                for c_idx, ch in enumerate(children):
                    ch_row = QFrame()
                    ch_row.setStyleSheet(
                        "background-color: #09090c; border: 1px solid #23232a; border-radius: 9px;"
                    )
                    ch_h = QHBoxLayout(ch_row)
                    ch_h.setContentsMargins(10, 6, 10, 6)
                    ch_h.setSpacing(8)
                    lbl_ci = QLabel(f"{c_idx + 1}")
                    lbl_ci.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #71717a;")
                    ch_h.addWidget(lbl_ci)
                    ch_h.addWidget(QLabel(str(ch.get("icon", "•"))))
                    lbl_cn = QLabel(str(ch.get("label", "Suboption")))
                    lbl_cn.setStyleSheet("font-size: 12px; font-weight: 600; color: #ffffff;")
                    ch_h.addWidget(lbl_cn)
                    lbl_cp = QLabel(f"·  {ch.get('type', 'command')}  ·  {ch.get('payload', '')}")
                    lbl_cp.setStyleSheet("font-size: 11px; color: #a1a1aa;")
                    ch_h.addWidget(lbl_cp, 1)

                    btn_rm_sub = QPushButton("🗑")
                    btn_rm_sub.setObjectName("CardDeleteBtn")
                    btn_rm_sub.setFixedSize(22, 22)
                    def remove_sub(checked=False, ci=c_idx):
                        if 0 <= ci < len(children):
                            children.pop(ci)
                            refresh_cards_in_place()
                            QTimer.singleShot(0, rebuild_editor)
                    btn_rm_sub.clicked.connect(remove_sub)
                    ch_h.addWidget(btn_rm_sub)
                    self.editor_drawer_layout.addWidget(ch_row)

        def sync_slot_capacity(val: int):
            val = max(4, min(16, int(val)))
            if self.slider_slot_count.value() != val:
                self.slider_slot_count.blockSignals(True)
                self.slider_slot_count.setValue(val)
                self.slider_slot_count.blockSignals(False)
            if self.spin_slot_count.value() != val:
                self.spin_slot_count.blockSignals(True)
                self.spin_slot_count.setValue(val)
                self.spin_slot_count.blockSignals(False)

            self.lbl_slot_pill.setText(f"{val} Slots")
            if val <= 8:
                self.lbl_layout_badge.setText("Single Ring Layout (Standard 45°+ Wedges)")
                self.lbl_layout_badge.setStyleSheet(
                    "background-color: rgba(255, 255, 255, 0.06); color: #e4e4e7; "
                    "border: 1px solid rgba(255, 255, 255, 0.16); padding: 3px 9px; "
                    "border-radius: 6px; font-size: 11px; font-weight: 600;"
                )
                self.lbl_preview_cap.setText(f"{val} Wedges")
            elif val <= 12:
                self.lbl_layout_badge.setText("Large Single Ring (48px+ Arc Targets)")
                self.lbl_layout_badge.setStyleSheet(
                    "background-color: rgba(255, 255, 255, 0.08); color: #ffffff; "
                    "border: 1px solid rgba(255, 255, 255, 0.22); padding: 3px 9px; "
                    "border-radius: 6px; font-size: 11px; font-weight: 600;"
                )
                self.lbl_preview_cap.setText(f"{val} Wedges")
            else:
                self.lbl_layout_badge.setText(f"Dual Concentric Rings (8 Inner + {val - 8} Outer)")
                self.lbl_layout_badge.setStyleSheet(
                    "background-color: rgba(255, 255, 255, 0.10); color: #ffffff; "
                    "border: 1px solid rgba(255, 255, 255, 0.28); padding: 3px 9px; "
                    "border-radius: 6px; font-size: 11px; font-weight: 600;"
                )
                self.lbl_preview_cap.setText(f"8 Inner + {val - 8} Outer")

            for p_val, pb in self._slot_preset_btns.items():
                pb.setProperty("class", "preset_active" if p_val == val else "preset")
                pb.style().unpolish(pb)
                pb.style().polish(pb)

            self.wheel_preview.set_preview_state(val, self.slot_items)

            hidden = max(0, len(self.slot_items) - val)
            if hidden > 0:
                self.lbl_hidden_notice.setText(f"{hidden} extra configured item(s) preserved and hidden beyond {val} slots.")
                self.lbl_hidden_notice.setVisible(True)
            else:
                self.lbl_hidden_notice.setVisible(False)

            rebuild_cards()
            rebuild_editor()

        def add_new_wedge():
            if len(self.slot_items) >= 16:
                QMessageBox.information(self, "Maximum Slots", "Radial Access supports up to 16 slots.")
                return
            r = len(self.slot_items)
            lbl = self.edit_new_label.text().strip() or f"New Action {r + 1}"
            itype = self.combo_new_type.currentData() or "command"
            pay = self.edit_new_payload.text().strip()
            icon_map = {"folder": "📁", "url": "🌐", "system": "⚙️", "command": "⚡"}
            new_entry: Dict[str, Any] = {
                "id": f"slot_{int(time.time() * 1000)}_{r}",
                "label": lbl,
                "icon": icon_map.get(itype, "⚡"),
                "color": SLOT_COLOR_PRESETS[r % len(SLOT_COLOR_PRESETS)],
                "shortcutKey": str(r + 1) if r < 9 else chr(65 + r - 9),
                "type": itype,
                "payload": pay or ("explorer" if itype == "folder" else "calc.exe"),
                "description": pay or f"{SLOT_TYPE_LABELS.get(itype, itype)} slot",
            }
            if itype == "folder":
                new_entry["children"] = []
            self.slot_items.append(new_entry)
            self.edit_new_label.clear()
            self.edit_new_payload.clear()
            self.selected_slot_index = len(self.slot_items) - 1
            if self.spin_slot_count.value() < len(self.slot_items):
                self.spin_slot_count.setValue(len(self.slot_items))
            else:
                sync_slot_capacity(self.spin_slot_count.value())

        btn_add_slot.clicked.connect(add_new_wedge)
        self.slider_slot_count.valueChanged.connect(sync_slot_capacity)
        self.spin_slot_count.valueChanged.connect(sync_slot_capacity)
        sync_slot_capacity(curr_slots)

        return widget

    def create_performance_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(14)

        card_mem, v_mem = self._make_card(
            "Active Memory Diagnostics",
            "Monitor process working set footprint and trigger manual garbage collection or Win32 working-set trimming."
        )

        self.lbl_mem_usage = QLabel(f"Current Process Working Set: {get_process_memory_mb()} MB")
        self.lbl_mem_usage.setStyleSheet("font-size: 13px; font-weight: 700; color: #34d399;")
        v_mem.addWidget(self.lbl_mem_usage)

        self.chk_auto_trim = QCheckBox("Automatically trim process working set when radial menu is hidden")
        self.chk_auto_trim.setChecked(self.config.get("settings", {}).get("auto_trim_memory", True))
        v_mem.addWidget(self.chk_auto_trim)

        h_actions = QHBoxLayout()
        btn_collect = QPushButton("Run Garbage Collection (gc.collect)")
        btn_collect.setProperty("class", "secondary")
        btn_collect.clicked.connect(self.on_manual_gc)
        h_actions.addWidget(btn_collect)

        btn_trim = QPushButton("Trim Working Set Now")
        btn_trim.setProperty("class", "secondary")
        btn_trim.clicked.connect(self.on_manual_trim)
        h_actions.addWidget(btn_trim)
        h_actions.addStretch()
        v_mem.addLayout(h_actions)
        layout.addWidget(card_mem)

        card_fps, v_fps = self._make_card(
            "Rendering Performance",
            "Select target animation frame rate cap for the translucent overlay."
        )
        h_fps = QHBoxLayout()
        lbl_fps = QLabel("Target Frame Rate Limit:")
        lbl_fps.setObjectName("FieldLabel")
        h_fps.addWidget(lbl_fps)
        self.combo_fps = QComboBox()
        self.combo_fps.addItems(["60 FPS (Ultra Smooth)", "30 FPS (Power Saver)", "15 FPS (Minimal)"])
        current_fps = self.config.get("settings", {}).get("fps_limit", 60)
        if current_fps == 30:
            self.combo_fps.setCurrentIndex(1)
        elif current_fps == 15:
            self.combo_fps.setCurrentIndex(2)
        else:
            self.combo_fps.setCurrentIndex(0)
        h_fps.addWidget(self.combo_fps, 1)
        v_fps.addLayout(h_fps)

        layout.addWidget(card_fps)
        layout.addStretch()
        return widget

    def create_safe_mode_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(14)

        card_safe, v_safe = self._make_card(
            "Crash Guard & Safe Mode",
            "Inspect crash diagnostics or save a backup snapshot of your current configuration."
        )

        status_text = "Status: ACTIVE (Running with Fail-Safe settings)" if self.is_safe_mode else "Status: Inactive (Normal Mode)"
        status_color = "#f59e0b" if self.is_safe_mode else "#34d399"
        self.lbl_safe_status = QLabel(status_text)
        self.lbl_safe_status.setStyleSheet(f"font-size: 13px; font-weight: 700; color: {status_color};")
        v_safe.addWidget(self.lbl_safe_status)

        desc_lbl = QLabel(
            "Safe Mode starts Radial Access with minimal fail-safe shortcuts, disables heavy animations, "
            "and preserves availability even if config.json was corrupted or external commands fail."
        )
        desc_lbl.setWordWrap(True)
        v_safe.addWidget(desc_lbl)

        h_safe_btns = QHBoxLayout()
        btn_view_crash_log = QPushButton("View Crash Log (crash.log)")
        btn_view_crash_log.setProperty("class", "secondary")
        btn_view_crash_log.clicked.connect(self.open_crash_log)
        h_safe_btns.addWidget(btn_view_crash_log)

        btn_backup = QPushButton("Create Config Backup (.bak)")
        btn_backup.setProperty("class", "secondary")
        btn_backup.clicked.connect(self.create_config_backup)
        h_safe_btns.addWidget(btn_backup)
        h_safe_btns.addStretch()
        v_safe.addLayout(h_safe_btns)
        layout.addWidget(card_safe)

        card_rec, v_rec = self._make_card(
            "Disaster Recovery Actions",
            "Restore all Radial Access slots, hotkeys, and appearance preferences to factory defaults."
        )
        btn_restore_defaults = QPushButton("Reset Configuration to Factory Defaults")
        btn_restore_defaults.setProperty("class", "danger")
        btn_restore_defaults.clicked.connect(self.restore_factory_defaults)
        v_rec.addWidget(btn_restore_defaults, 0, Qt.AlignmentFlag.AlignLeft)

        layout.addWidget(card_rec)
        layout.addStretch()
        return widget

    def on_manual_gc(self):
        collected = gc.collect()
        self.lbl_mem_usage.setText(f"Current Process Working Set: {get_process_memory_mb()} MB (GC collected {collected} objects)")

    def on_manual_trim(self):
        trim_process_memory()
        self.lbl_mem_usage.setText(f"Current Process Working Set: {get_process_memory_mb()} MB (Memory Trimmed)")

    def open_crash_log(self):
        if os.path.exists(CRASH_LOG_PATH):
            subprocess.Popen(f'notepad.exe "{CRASH_LOG_PATH}"', shell=True)
        else:
            QMessageBox.information(self, "Crash Log", "No crashes detected! 'crash.log' does not exist.")

    def create_config_backup(self):
        try:
            with open(BACKUP_CONFIG_PATH, "w", encoding="utf-8") as f:
                json.dump(self.config, f, indent=2)
            QMessageBox.information(self, "Backup Created", f"Backup successfully saved to:\n{BACKUP_CONFIG_PATH}")
        except Exception as e:
            QMessageBox.warning(self, "Backup Failed", f"Failed to save backup: {e}")

    def restore_factory_defaults(self):
        reply = QMessageBox.question(
            self,
            "Reset Defaults",
            "Are you sure you want to restore factory default configuration? Any custom slots will be reset.",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No
        )
        if reply == QMessageBox.StandardButton.Yes:
            self.config = json.loads(json.dumps(DEFAULT_CONFIG))
            save_config(self.config)
            QMessageBox.information(self, "Defaults Restored", "Configuration restored. Please restart or click Save & Apply.")

    def check_windows_startup(self) -> bool:
        """Checks if startup registry entry exists on Windows."""
        try:
            import winreg
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_READ)
            val, _ = winreg.QueryValueEx(key, "RadialAccess")
            winreg.CloseKey(key)
            return bool(val)
        except Exception:
            return False

    def set_windows_startup(self, enable: bool):
        """Adds or removes executable from Windows Run registry."""
        try:
            import winreg
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)
            if enable:
                cmd = f'"{sys.executable}" "{os.path.abspath(__file__)}"'
                winreg.SetValueEx(key, "RadialAccess", 0, winreg.REG_SZ, cmd)
            else:
                try:
                    winreg.DeleteValue(key, "RadialAccess")
                except FileNotFoundError:
                    pass
            winreg.CloseKey(key)
        except Exception as e:
            print(f"[Radial Access Startup Config] Note: {e}")

    def save_and_apply(self):
        """Saves values into self.config and notifies main controller."""
        s = self.config.setdefault("settings", {})
        s["app_name"] = self.edit_app_name.text().strip() or "Radial Access"
        s["hotkey"] = normalize_pynput_hotkey(self.edit_hotkey.text().strip() or "<alt>+g")
        s["mouse_trigger"] = self.combo_mouse_trigger.currentData() or "none"
        s["slot_count"] = max(4, min(16, int(self.spin_slot_count.value())))
        s["close_on_action"] = self.chk_close_on_action.isChecked()
        s["sound_enabled"] = self.chk_sound.isChecked()

        s["flick_gestures_enabled"] = self.chk_flick.isChecked()
        s["flick_threshold_speed"] = float(self.spin_flick_speed.value())
        s["flick_min_distance"] = self.spin_flick_dist.value()
        s["hover_tooltip_delay"] = float(self.spin_tooltip_delay.value())
        s["hover_to_open_subfolder"] = self.chk_hover_subfolder.isChecked()
        s["hover_subfolder_delay"] = float(self.spin_subfolder_delay.value())

        s["outer_radius"] = self.spin_outer_r.value()
        s["inner_radius"] = self.spin_inner_r.value()
        s["center_deadzone"] = self.spin_deadzone.value()

        selected_theme = self.combo_theme.currentText()
        if selected_theme in THEME_PRESETS:
            theme_dict = dict(THEME_PRESETS[selected_theme])
            theme_dict["name"] = selected_theme
            s["theme"] = theme_dict

        s["auto_trim_memory"] = self.chk_auto_trim.isChecked()

        fps_choice = self.combo_fps.currentIndex()
        s["fps_limit"] = 60 if fps_choice == 0 else (30 if fps_choice == 1 else 15)

        # Persist structured slot cards while preserving children, colors, ids, and descriptions
        new_items = []
        for r, item in enumerate(self.slot_items):
            entry = json.loads(json.dumps(item))
            entry.setdefault("id", f"slot_{r}")
            entry.setdefault("color", "#f4f4f5")
            entry["slot"] = r
            entry["icon"] = str(entry.get("icon", "✦")).strip() or "✦"
            entry["label"] = str(entry.get("label", f"Slot {r + 1}")).strip() or f"Slot {r + 1}"
            entry["shortcutKey"] = str(entry.get("shortcutKey", str(r + 1) if r < 9 else chr(65 + r - 9))).strip()
            entry["type"] = str(entry.get("type", "command")).strip() or "command"
            entry["payload"] = str(entry.get("payload", "")).strip()
            new_items.append(entry)
        if new_items:
            self.config["items"] = new_items

        # Save registry startup preference
        self.set_windows_startup(self.chk_startup.isChecked())

        save_config(self.config)
        self.on_save_callback(self.config)
        self.accept()


# ============================================================================
# HOTKEY LISTENER THREAD (PYNPUT WITH CLEAN SHUTDOWN)
# ============================================================================

def normalize_pynput_hotkey(hotkey_str: str, fallback: str = "<alt>+g") -> str:
    """Normalizes 'Alt+G' or 'Ctrl+Shift+Space' into valid pynput '<alt>+g' format."""
    raw = (hotkey_str or "").strip().lower()
    if not raw:
        return fallback
    special_keys = {
        "alt", "ctrl", "control", "shift", "cmd", "win", "super",
        "space", "tab", "enter", "return", "esc", "escape", "backspace",
        "up", "down", "left", "right",
        "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"
    }
    alias_map = {"control": "ctrl", "return": "enter", "escape": "esc", "win": "cmd", "super": "cmd"}
    tokens = []
    for part in raw.split("+"):
        t = part.strip()
        if not t:
            continue
        bare = t.strip("<>")
        bare = alias_map.get(bare, bare)
        if bare in special_keys:
            tokens.append(f"<{bare}>")
        else:
            tokens.append(bare)
    return "+".join(tokens) if tokens else fallback


class HotkeyListenerThread:
    """Listens for global summon hotkey, optional mouse trigger, and settings hotkey."""
    def __init__(self, hotkey_str: str, settings_hotkey_str: str, mouse_trigger: str, bridge: SignalBridge):
        self.hotkey_str = hotkey_str
        self.settings_hotkey_str = settings_hotkey_str
        self.mouse_trigger = mouse_trigger
        self.bridge = bridge
        self.hotkey_listener = None
        self.mouse_listener = None
        self.thread = None

    def start(self):
        def on_radial_trigger():
            self.bridge.trigger_radial.emit()

        def on_settings_trigger():
            self.bridge.open_settings.emit()

        # Keyboard listener
        if keyboard:
            try:
                combo_radial = normalize_pynput_hotkey(self.hotkey_str, "<alt>+g")
                combo_settings = normalize_pynput_hotkey(self.settings_hotkey_str, "<ctrl>+<alt>+s")

                mapping = {
                    combo_radial: on_radial_trigger,
                    combo_settings: on_settings_trigger
                }

                self.hotkey_listener = keyboard.GlobalHotKeys(mapping)
                self.thread = threading.Thread(target=self.hotkey_listener.run, daemon=True)
                self.thread.start()
                print(f"[Radial Access] Global hotkeys active: Summon={combo_radial}, Settings={combo_settings}")
            except Exception as e:
                print(f"[Radial Access] Keyboard listener notice: {e}")

        # Mouse listener (optional gesture trigger, disabled by default to prevent accidental summons)
        if mouse and self.mouse_trigger not in ("none", "disabled", "false", False, None):
            try:
                held_side_buttons: set[str] = set()
                chord_fired = False

                def on_mouse_click(x, y, button, pressed):
                    nonlocal chord_fired
                    btn_name = str(button).lower()
                    mt = str(self.mouse_trigger).lower()

                    if mt in ("both_side_buttons", "x1+x2", "dual_side"):
                        if btn_name in ("button.x1", "button.x2"):
                            if pressed:
                                held_side_buttons.add(btn_name)
                                if "button.x1" in held_side_buttons and "button.x2" in held_side_buttons and not chord_fired:
                                    chord_fired = True
                                    on_radial_trigger()
                            else:
                                held_side_buttons.discard(btn_name)
                                if not held_side_buttons:
                                    chord_fired = False
                        return

                    if not pressed:
                        return
                    if mt in ("right_click", "right") and button == mouse.Button.right:
                        on_radial_trigger()
                    elif mt in ("side_button", "xbutton1") and btn_name in ("button.x1", "button.x2"):
                        on_radial_trigger()
                    elif mt in ("middle_click", "middle") and button == mouse.Button.middle:
                        on_radial_trigger()

                self.mouse_listener = mouse.Listener(on_click=on_mouse_click)
                self.mouse_listener.daemon = True
                self.mouse_listener.start()
                print(f"[Radial Access] Global Mouse Trigger active: {self.mouse_trigger}")
            except Exception as e:
                print(f"[Radial Access] Mouse listener notice: {e}")

    def stop(self):
        if self.hotkey_listener:
            try:
                self.hotkey_listener.stop()
            except Exception:
                pass
        if self.mouse_listener:
            try:
                self.mouse_listener.stop()
            except Exception:
                pass



# ============================================================================
# APPLICATION MAIN ENTRY POINT
# ============================================================================

def main():
    # Parse CLI flags
    force_safe_mode = "--safe-mode" in sys.argv or "-s" in sys.argv
    reset_config_flag = "--reset-config" in sys.argv

    if reset_config_flag:
        print("[Radial Access] Resetting config.json to factory defaults...")
        save_config(DEFAULT_CONFIG)

    # Detect previous crash
    has_crashed_previously = CrashGuard.check_previous_crash()
    is_safe = force_safe_mode or has_crashed_previously

    app = QApplication(sys.argv)
    app.setApplicationName("Radial Access")
    app.setQuitOnLastWindowClosed(False)

    # Write startup lockfile
    CrashGuard.set_running_flag()

    # Load configuration
    config, is_safe = load_config(force_safe_mode=is_safe)
    bridge = SignalBridge()

    # Create Radial Menu Window
    radial_window = RadialMenuWidget(config, is_safe_mode=is_safe, bridge=bridge)
    bridge.trigger_radial.connect(radial_window.show_at_cursor)

    # Settings Dialog Controller (always reads & updates current radial_window.config)
    settings_dialog_ref: List[Optional[SettingsDialog]] = [None]

    # Hotkey Thread Worker (mutable container for hot-reloading on Settings save)
    settings_sec = config.get("settings", {})
    hotkey_str = settings_sec.get("hotkey", "<alt>+g")
    settings_hotkey_str = settings_sec.get("settings_hotkey", "<ctrl>+<alt>+s")
    mouse_trigger_str = settings_sec.get("mouse_trigger", "none")

    hotkey_worker_ref: List[HotkeyListenerThread] = [
        HotkeyListenerThread(hotkey_str, settings_hotkey_str, mouse_trigger_str, bridge)
    ]
    hotkey_worker_ref[0].start()

    # Tray Icon Initialization
    tray_icon = QSystemTrayIcon()

    # Draw sharp Tray Compass Icon matched to active theme accent
    def render_tray_icon(cfg_dict: Dict[str, Any], safe_flag: bool) -> QIcon:
        accent_hex = cfg_dict.get("settings", {}).get("theme", {}).get("accent_color", "#7b4fb0")
        pix = QPixmap(32, 32)
        pix.fill(Qt.GlobalColor.transparent)
        p = QPainter(pix)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        p.setBrush(QBrush(QColor("#f59e0b") if safe_flag else QColor(accent_hex)))
        p.setPen(QPen(QColor("#ffffff"), 1.5))
        p.drawEllipse(2, 2, 28, 28)
        p.setFont(QFont("Segoe UI", 12, QFont.Weight.Bold))
        p.setPen(QPen(QColor("#ffffff")))
        p.drawText(QRectF(0, 0, 32, 32), Qt.AlignmentFlag.AlignCenter, "✦")
        p.end()
        return QIcon(pix)

    tray_icon.setIcon(render_tray_icon(config, is_safe))
    tray_tooltip = f"Radial Access ({hotkey_str})" if not is_safe else f"Radial Access [SAFE MODE] ({hotkey_str})"
    tray_icon.setToolTip(tray_tooltip)

    # System Tray Context Menu
    tray_menu = QMenu()

    action_summon = tray_menu.addAction(f"Summon Radial Wheel ({hotkey_str})")
    action_summon.triggered.connect(radial_window.show_at_cursor)

    def restart_listeners_from_config(updated_cfg: Dict[str, Any]):
        """Stops existing pynput hooks and restarts with updated hotkeys/triggers immediately."""
        nonlocal hotkey_str, settings_hotkey_str, mouse_trigger_str
        s = updated_cfg.get("settings", {})
        hotkey_str = s.get("hotkey", "<alt>+g")
        settings_hotkey_str = s.get("settings_hotkey", "<ctrl>+<alt>+s")
        mouse_trigger_str = s.get("mouse_trigger", "none")

        try:
            hotkey_worker_ref[0].stop()
        except Exception:
            pass
        new_worker = HotkeyListenerThread(hotkey_str, settings_hotkey_str, mouse_trigger_str, bridge)
        new_worker.start()
        hotkey_worker_ref[0] = new_worker

        action_summon.setText(f"Summon Radial Wheel ({hotkey_str})")
        tray_icon.setToolTip(f"Radial Access ({hotkey_str})")
        tray_icon.setIcon(render_tray_icon(updated_cfg, is_safe))

    def open_settings_window_live():
        if settings_dialog_ref[0] is not None and settings_dialog_ref[0].isVisible():
            settings_dialog_ref[0].raise_()
            settings_dialog_ref[0].activateWindow()
            return

        def on_settings_saved(new_cfg: Dict[str, Any]):
            nonlocal config, is_safe
            config = new_cfg
            is_safe = False
            radial_window.reload_config(new_cfg, is_safe_mode=False)
            restart_listeners_from_config(new_cfg)
            print("[Radial Access] Configuration & global listeners hot-reloaded.")

        dlg = SettingsDialog(radial_window.config, is_safe_mode=is_safe, on_save_callback=on_settings_saved)
        settings_dialog_ref[0] = dlg
        dlg.exec()
        settings_dialog_ref[0] = None

    bridge.open_settings.connect(open_settings_window_live)

    action_settings = tray_menu.addAction("⚙️ Settings & Preferences (Ctrl+,)")
    action_settings.triggered.connect(open_settings_window_live)

    tray_menu.addSeparator()

    if is_safe:
        def on_exit_safe_mode():
            nonlocal config, is_safe
            CrashGuard.remove_running_flag()
            cfg_clean, _ = load_config(force_safe_mode=False)
            cfg_clean["settings"]["safe_mode"] = False
            save_config(cfg_clean)
            config = cfg_clean
            is_safe = False
            radial_window.reload_config(cfg_clean, is_safe_mode=False)
            restart_listeners_from_config(cfg_clean)
            QMessageBox.information(None, "Safe Mode", "Restored normal configuration mode.")

        action_exit_safe = tray_menu.addAction("🛡️ Exit Safe Mode (Restore Normal)")
        action_exit_safe.triggered.connect(on_exit_safe_mode)

    action_reload = tray_menu.addAction("Reload config.json")
    def on_reload_config():
        nonlocal config, is_safe
        fresh_cfg, safe_flag = load_config(force_safe_mode=False)
        config = fresh_cfg
        is_safe = safe_flag
        radial_window.reload_config(fresh_cfg, is_safe_mode=safe_flag)
        restart_listeners_from_config(fresh_cfg)
        print("[Radial Access] Reloaded configuration & hotkeys from disk.")
    action_reload.triggered.connect(on_reload_config)

    action_edit = tray_menu.addAction("Edit config.json in Notepad")
    action_edit.triggered.connect(lambda: subprocess.Popen(f'notepad.exe "{CONFIG_PATH}"', shell=True))

    action_dir = tray_menu.addAction("Open App Folder")
    action_dir.triggered.connect(lambda: os.startfile(APP_DIR))

    tray_menu.addSeparator()

    action_quit = tray_menu.addAction("Exit Radial Access")
    def on_graceful_exit():
        CrashGuard.remove_running_flag()
        hotkey_worker_ref[0].stop()
        app.quit()
    action_quit.triggered.connect(on_graceful_exit)

    tray_icon.setContextMenu(tray_menu)

    # Double click on tray icon opens Settings! Single click summons wheel!
    def on_tray_activated(reason):
        if reason == QSystemTrayIcon.ActivationReason.DoubleClick:
            open_settings_window_live()
        elif reason == QSystemTrayIcon.ActivationReason.Trigger:
            radial_window.show_at_cursor()

    tray_icon.activated.connect(on_tray_activated)
    tray_icon.show()

    # Clean exit cleanup
    app.aboutToQuit.connect(CrashGuard.remove_running_flag)
    app.aboutToQuit.connect(lambda: hotkey_worker_ref[0].stop())

    print("==========================================================")
    print("  Radial Access - Native Windows Desktop Overlay Running! ")
    if is_safe:
        print("  ⚠️ RUNNING IN SAFE MODE (Fail-Safe Recovery Active)   ")
    print(f"  Summon Shortcut   : {hotkey_str}                       ")
    print(f"  Settings Shortcut : {settings_hotkey_str} or Tray Double-Click")
    print("==========================================================")

    sys.exit(app.exec())


if __name__ == "__main__":
    main()
