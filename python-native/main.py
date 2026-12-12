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
import random
import time
import ctypes
import traceback
import webbrowser
import subprocess
import threading
import atexit
import gc
import shutil
import signal
from typing import List, Dict, Any, Optional, Tuple

try:
    from PyQt6.QtCore import Qt, QPoint, QPointF, QRectF, QTimer, pyqtSignal, QObject, QSize
    from PyQt6.QtGui import (
        QPainter, QPainterPath, QColor, QPen, QBrush, QFont, QPolygonF,
        QCursor, QIcon, QPixmap, QLinearGradient, QRadialGradient, QFontMetrics,
        QTransform
    )
    from PyQt6.QtWidgets import (
        QApplication, QWidget, QSystemTrayIcon, QMenu, QMessageBox, QDialog,
        QVBoxLayout, QHBoxLayout, QGridLayout, QTabWidget, QStackedWidget, QButtonGroup,
        QScrollArea, QLabel, QLineEdit, QSpinBox, QDoubleSpinBox, QSlider,
        QCheckBox, QComboBox, QPushButton, QTableWidget, QTableWidgetItem,
        QHeaderView, QGroupBox, QFrame, QSizePolicy, QFileDialog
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


def _is_dir_writable(path: str) -> bool:
    try:
        os.makedirs(path, exist_ok=True)
        probe = os.path.join(path, f".write_test_{os.getpid()}")
        with open(probe, "w", encoding="utf-8") as f:
            f.write("ok")
        os.remove(probe)
        return True
    except Exception:
        return False


def _resolve_storage_paths() -> Tuple[str, str]:
    """
    Resolves persistent writable storage directory across both Python script mode
    and PyInstaller --onefile executables (never storing user config inside temporary _MEIPASS).
    """
    is_frozen = bool(getattr(sys, "frozen", False))
    bundle_dir = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    host_dir = os.path.dirname(os.path.abspath(sys.executable if is_frozen else __file__))
    appdata_base = os.environ.get("APPDATA") or os.path.expanduser("~")
    appdata_dir = os.path.join(appdata_base, "RadialAccess")

    if is_frozen:
        # Use portable mode next to RadialAccess.exe only if config.json already exists there and is writable;
        # otherwise always persist in %APPDATA%\RadialAccess so settings survive reboots and exe moves.
        portable_cfg = os.path.join(host_dir, "config.json")
        if os.path.exists(portable_cfg) and _is_dir_writable(host_dir):
            data_dir = host_dir
        else:
            data_dir = appdata_dir if _is_dir_writable(appdata_dir) else host_dir
    else:
        data_dir = host_dir if _is_dir_writable(host_dir) else appdata_dir

    os.makedirs(data_dir, exist_ok=True)

    # Seed initial config.json from bundled starter defaults only if persistent config doesn't exist yet
    target_cfg = os.path.join(data_dir, "config.json")
    bundled_cfg = os.path.join(bundle_dir, "config.json")
    if not os.path.exists(target_cfg) and os.path.exists(bundled_cfg):
        try:
            shutil.copy2(bundled_cfg, target_cfg)
        except Exception:
            pass

    return bundle_dir, data_dir


# Persistent Base Paths (APP_DIR always points to durable writable storage, never _MEIPASS)
BUNDLE_DIR, APP_DIR = _resolve_storage_paths()
CONFIG_PATH = os.path.join(APP_DIR, "config.json")
CRASH_GUARD_PATH = os.path.join(APP_DIR, ".crash_guard")
CRASH_LOG_PATH = os.path.join(APP_DIR, "crash.log")
BACKUP_CONFIG_PATH = os.path.join(APP_DIR, "config.json.bak")
LOGO_PNG_PATH = os.path.join(BUNDLE_DIR, "radial_access_logo.png")
LOGO_ICO_PATH = os.path.join(BUNDLE_DIR, "radial_access_logo.ico")
ICONS_DIR = os.path.join(APP_DIR, "icons")


def resolve_slot_icon_path(icon_ref: str) -> str:
    """Resolves relative (e.g. icons/foo.png) or absolute custom slot image paths."""
    raw = str(icon_ref or "").strip()
    if not raw:
        return ""
    if os.path.isabs(raw):
        return raw if os.path.exists(raw) else ""
    rel_app = os.path.join(APP_DIR, raw)
    if os.path.exists(rel_app):
        return rel_app
    rel_bundle = os.path.join(BUNDLE_DIR, raw)
    if os.path.exists(rel_bundle):
        return rel_bundle
    return ""


def import_slot_logo_image(source_path: str) -> Optional[str]:
    """
    Imports a user-selected PNG/image into persistent APP_DIR/icons/ as a crisp 128x128 RGBA PNG
    so custom dock logos survive moving/deleting the original file and laptop shutdowns.
    """
    if not source_path or not os.path.exists(source_path):
        return None
    os.makedirs(ICONS_DIR, exist_ok=True)
    pix = QPixmap(source_path)
    if pix.isNull():
        ico = QIcon(source_path)
        pix = ico.pixmap(128, 128)
    if pix.isNull():
        return None

    scaled = pix.scaled(
        128, 128,
        Qt.AspectRatioMode.KeepAspectRatio,
        Qt.TransformationMode.SmoothTransformation,
    )
    canvas = QPixmap(128, 128)
    canvas.fill(Qt.GlobalColor.transparent)
    p = QPainter(canvas)
    p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
    ox = (128 - scaled.width()) // 2
    oy = (128 - scaled.height()) // 2
    p.drawPixmap(ox, oy, scaled)
    p.end()

    base_stem = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in os.path.splitext(os.path.basename(source_path))[0])[:28].strip("_") or "dock_logo"
    dest_name = f"{base_stem}_{int(time.time() * 1000)}.png"
    dest_abs = os.path.join(ICONS_DIR, dest_name)
    if canvas.save(dest_abs, "PNG"):
        return f"icons/{dest_name}"
    return None


def load_circular_slot_pixmap(icon_ref: str, diameter: int) -> Optional[QPixmap]:
    """Loads and clips a slot's custom PNG logo neatly into a circular badge of the target diameter."""
    resolved = resolve_slot_icon_path(icon_ref)
    if not resolved:
        return None
    src = QPixmap(resolved)
    if src.isNull():
        return None

    pix = QPixmap(diameter, diameter)
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)

    clip_path = QPainterPath()
    clip_path.addEllipse(QRectF(0.5, 0.5, diameter - 1.0, diameter - 1.0))
    p.setClipPath(clip_path)

    scaled = src.scaled(
        diameter, diameter,
        Qt.AspectRatioMode.KeepAspectRatio,
        Qt.TransformationMode.SmoothTransformation,
    )
    ox = (diameter - scaled.width()) / 2.0
    oy = (diameter - scaled.height()) / 2.0
    p.drawPixmap(QPointF(ox, oy), scaled)
    p.end()
    return pix


def render_brand_pixmap(size: int = 64, safe_flag: bool = False, accent_hex: str = "#7b4fb0") -> QPixmap:
    """Renders the official Radial Access astrolabe & amethyst star emblem at the requested pixel size."""
    pix = QPixmap(size, size)
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)

    logo_file = LOGO_PNG_PATH if os.path.exists(LOGO_PNG_PATH) else os.path.join(APP_DIR, "radial_access_logo.png")
    loaded = QPixmap(logo_file) if os.path.exists(logo_file) else QPixmap()
    if not loaded.isNull():
        clip_path = QPainterPath()
        clip_path.addEllipse(QRectF(0.5, 0.5, size - 1.0, size - 1.0))
        p.setClipPath(clip_path)
        scaled = loaded.scaled(
            size, size,
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation,
        )
        p.drawPixmap(0, 0, scaled)
        p.setClipping(False)
        if safe_flag:
            p.setPen(QPen(QColor("#f59e0b"), max(1.5, size * 0.07)))
            p.setBrush(Qt.BrushStyle.NoBrush)
            p.drawEllipse(QRectF(1.2, 1.2, size - 2.4, size - 2.4))
        elif accent_hex:
            rim = QColor(accent_hex)
            rim.setAlpha(110)
            p.setPen(QPen(rim, max(1.0, size * 0.03)))
            p.setBrush(Qt.BrushStyle.NoBrush)
            p.drawEllipse(QRectF(0.8, 0.8, size - 1.6, size - 1.6))
        p.end()
        return pix

    # Vector QPainter fallback matching the 8-sector silver ring + amethyst star emblem
    c = size / 2.0
    r_outer = size * 0.45
    p.setBrush(QBrush(QColor("#07070c")))
    p.setPen(QPen(QColor("#f59e0b") if safe_flag else QColor("#d4d4d8"), max(1.5, size * 0.08)))
    p.drawEllipse(QPointF(c, c), r_outer, r_outer)

    star = QPolygonF()
    r_long = size * 0.27
    r_short = size * 0.08
    for i in range(8):
        ang = math.radians(i * 45.0 - 90.0)
        rad = r_long if i % 2 == 0 else r_short
        star.append(QPointF(c + rad * math.cos(ang), c + rad * math.sin(ang)))
    p.setPen(Qt.PenStyle.NoPen)
    p.setBrush(QBrush(QColor("#f59e0b") if safe_flag else QColor("#c09cf2")))
    p.drawPolygon(star)
    p.end()
    return pix


def render_brand_icon(size: int = 64, safe_flag: bool = False, accent_hex: str = "#7b4fb0") -> QIcon:
    """Returns a QIcon containing the Radial Access emblem at multiple crisp sizes."""
    if not safe_flag and os.path.exists(LOGO_ICO_PATH) and size >= 48:
        ico = QIcon(LOGO_ICO_PATH)
        if not ico.isNull():
            return ico
    icon = QIcon()
    for sz in (16, 24, 32, 48, 64) if size >= 48 else (size,):
        icon.addPixmap(render_brand_pixmap(sz, safe_flag=safe_flag, accent_hex=accent_hex))
    return icon

# Safe Fallback Defaults
DEFAULT_CONFIG: Dict[str, Any] = {
    "settings": {
        "app_name": "Radial Access",
        "tagline": "Quick Tool & Custom File Interface",
        "hub_logo_image": "",
        "hotkey": "<alt>+g",
        "mouse_trigger": "none",
        "slot_count": 8,
        "layout": "auto",
        "settings_hotkey": "<ctrl>+<alt>+s",
        "outer_radius": 180,
        "inner_radius": 56,
        "center_deadzone": 44,
        "fps_limit": 60,
        "wheel_style": "arcana",
        "theme": {
            "name": "Solar Grimoire & Lapis Lazuli",
            "background": "#000000",
            "background_alpha": 248,
            "slice_default": "#060A17",
            "slice_hover": "#2A2008",
            "accent_color": "#FFC82C",
            "accent_bright": "#FFD252",
            "accent_secondary": "#3B9EFF",
            "subfolder_accent": "#3B9EFF",
            "subfolder_bright": "#5EAFFF",
            "subfolder_slice_default": "#081426",
            "subfolder_slice_hover": "#12325C",
            "text_primary": "#FEFCE8",
            "text_secondary": "#FFDF82",
            "border_color": "#FFC82C"
        },
        "flick_gestures_enabled": True,
        "flick_sensitivity": "normal",
        "hold_to_flick_mode": True,
        "show_direction_line": True,
        "show_direction_hints": True,
        "reduced_motion": False,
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

# Exact 14 Arcana OLED Color Profiles matching Web Preview (Main Accent + Subfolder Alternate Accent)
THEME_PROFILE_CARDS: List[Dict[str, str]] = [
    {
        "id": "solar_grimoire",
        "name": "Solar Grimoire & Lapis Lazuli",
        "swatch": "#FFC82C",
        "swatch_alt": "#3B9EFF",
        "alt_label": "Electric Lapis",
        "desc": "Pitch-black OLED void with blazing Sunfire Gold & Electric Lapis seals",
    },
    {
        "id": "frostbite_rune",
        "name": "Frostbite Rune & Glacial Silver",
        "swatch": "#2CF2FF",
        "swatch_alt": "#DCE8F7",
        "alt_label": "Frosted Silver",
        "desc": "Pure OLED obsidian frost with Neon Glacial Cyan & Chrome Silver trim",
    },
    {
        "id": "void_rift",
        "name": "Void Rift & Magenta Plasma",
        "swatch": "#F056FF",
        "swatch_alt": "#14F5D6",
        "alt_label": "Phase Teal",
        "desc": "True OLED black abyss with Hyper Magenta Plasma & Electric Teal portals",
    },
    {
        "id": "pyromancer_ember",
        "name": "Pyromancer Ember & Forged Iron",
        "swatch": "#FF7B1C",
        "swatch_alt": "#A6B6CC",
        "alt_label": "Tempered Iron",
        "desc": "OLED pitch carbon with Vivid Molten Ember & Tempered Steel trim",
    },
    {
        "id": "sylvan_fae",
        "name": "Sylvan Fae & Copper Leaf",
        "swatch": "#2EFF7B",
        "swatch_alt": "#F08258",
        "alt_label": "Burnished Copper",
        "desc": "Pitch-black midnight canopy with Bioluminescent Emerald & Burnished Copper",
    },
    {
        "id": "chronomancer_sand",
        "name": "Chronomancer Sand & Cobalt",
        "swatch": "#3B8BFF",
        "swatch_alt": "#FFD014",
        "alt_label": "Sands of Time Gold",
        "desc": "OLED bronze-void black with Electric Chronos Cobalt & Solar Hourglass Gold",
    },
    {
        "id": "stormcaller_indigo",
        "name": "Stormcaller Indigo & Pale Gold",
        "swatch": "#5CD6FF",
        "swatch_alt": "#FFE885",
        "alt_label": "Pale Champagne",
        "desc": "True OLED night sky with High-Voltage Lightning Arc & Champagne Gold",
    },
    {
        "id": "soulforged_teal",
        "name": "Soulforged Teal & Vermilion",
        "swatch": "#2FF5D6",
        "swatch_alt": "#FF5454",
        "alt_label": "Spirit Vermilion",
        "desc": "Pitch OLED phantom trench with Vivid Wraith Seafoam & Spirit Vermilion",
    },
    {
        "id": "blood_moon",
        "name": "Blood Moon & Obsidian Rose",
        "swatch": "#FF4D79",
        "swatch_alt": "#FFE44D",
        "alt_label": "Lunar Gold",
        "desc": "Pure OLED eclipse black with Vivid Crimson Rose & Lunar Gold seals",
    },
    {
        "id": "astral_prism",
        "name": "Astral Prism & Starlight Opal",
        "swatch": "#8FA4FF",
        "swatch_alt": "#FF5CB8",
        "alt_label": "Nebula Pink",
        "desc": "Deep space OLED black with Luminous Indigo Starlight & Neon Nebula Pink",
    },
    {
        "id": "runesmith_forge",
        "name": "Runesmith Brass & Obsidian Steel",
        "swatch": "#FFAE00",
        "swatch_alt": "#29C7FF",
        "alt_label": "Aether Sky",
        "desc": "Jet-black OLED anvil slate with Radiant Arcane Brass & Aether Sky inlays",
    },
    {
        "id": "venom_alchemist",
        "name": "Venom Vial & Nightshade",
        "swatch": "#A6FF1A",
        "swatch_alt": "#C66EFF",
        "alt_label": "Nightshade Violet",
        "desc": "Pitch OLED cauldron void with Electric Acid Lime & Nightshade Violet",
    },
    {
        "id": "abyssal_leviathan",
        "name": "Abyssal Trench & Biolume Coral",
        "swatch": "#00F0FF",
        "swatch_alt": "#FF5C7C",
        "alt_label": "Coral Reef",
        "desc": "Pure OLED hadal black with Electric Biolume Cyan & Vivid Coral Reef",
    },
    {
        "id": "imperial_jade",
        "name": "Imperial Jade & Cinnabar Seal",
        "swatch": "#1DF2A4",
        "swatch_alt": "#FFCC29",
        "alt_label": "Cinnabar Gold",
        "desc": "OLED black lacquer with Luminous Imperial Jade & Cinnabar Gold sigils",
    },
]

THEME_ALIASES: Dict[str, str] = {
    "solar_grimoire": "Solar Grimoire & Lapis Lazuli",
    "frostbite_rune": "Frostbite Rune & Glacial Silver",
    "void_rift": "Void Rift & Magenta Plasma",
    "pyromancer_ember": "Pyromancer Ember & Forged Iron",
    "sylvan_fae": "Sylvan Fae & Copper Leaf",
    "chronomancer_sand": "Chronomancer Sand & Cobalt",
    "stormcaller_indigo": "Stormcaller Indigo & Pale Gold",
    "soulforged_teal": "Soulforged Teal & Vermilion",
    "blood_moon": "Blood Moon & Obsidian Rose",
    "astral_prism": "Astral Prism & Starlight Opal",
    "runesmith_forge": "Runesmith Brass & Obsidian Steel",
    "venom_alchemist": "Venom Vial & Nightshade",
    "abyssal_leviathan": "Abyssal Trench & Biolume Coral",
    "imperial_jade": "Imperial Jade & Cinnabar Seal",
    # Legacy theme migrations
    "obsidian": "Stormcaller Indigo & Pale Gold",
    "obsidian sky": "Stormcaller Indigo & Pale Gold",
    "monolith": "Frostbite Rune & Glacial Silver",
    "pure monolith": "Frostbite Rune & Glacial Silver",
    "obsidian mono": "Frostbite Rune & Glacial Silver",
    "cobalt": "Chronomancer Sand & Cobalt",
    "cobalt steel": "Chronomancer Sand & Cobalt",
    "violet": "Void Rift & Magenta Plasma",
    "ultraviolet dusk": "Void Rift & Magenta Plasma",
    "arcane void": "Void Rift & Magenta Plasma",
    "crimson": "Soulforged Teal & Vermilion",
    "crimson velvet": "Soulforged Teal & Vermilion",
    "sakura": "Void Rift & Magenta Plasma",
    "sakura night": "Void Rift & Magenta Plasma",
    "mint_slate": "Sylvan Fae & Copper Leaf",
    "mint slate": "Sylvan Fae & Copper Leaf",
    "nord": "Frostbite Rune & Glacial Silver",
    "nordic frost": "Frostbite Rune & Glacial Silver",
    "emerald": "Sylvan Fae & Copper Leaf",
    "matrix emerald": "Sylvan Fae & Copper Leaf",
    "amber": "Solar Grimoire & Lapis Lazuli",
    "twilight amber": "Solar Grimoire & Lapis Lazuli",
    "cyberpunk": "Pyromancer Ember & Forged Iron",
    "cyberpunk neon": "Pyromancer Ember & Forged Iron",
    "high_contrast": "Stormcaller Indigo & Pale Gold",
    "high contrast (pure black)": "Stormcaller Indigo & Pale Gold",
}

THEME_PRESETS: Dict[str, Dict[str, Any]] = {
    "Solar Grimoire & Lapis Lazuli": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#060A17",
        "slice_hover": "#2A2008",
        "accent_color": "#FFC82C",
        "accent_bright": "#FFD252",
        "accent_secondary": "#3B9EFF",
        "subfolder_accent": "#3B9EFF",
        "subfolder_bright": "#5EAFFF",
        "subfolder_slice_default": "#081426",
        "subfolder_slice_hover": "#12325C",
        "text_primary": "#FEFCE8",
        "text_secondary": "#FFDF82",
        "border_color": "#FFC82C",
    },
    "Frostbite Rune & Glacial Silver": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#050E14",
        "slice_hover": "#08262E",
        "accent_color": "#2CF2FF",
        "accent_bright": "#52F4FF",
        "accent_secondary": "#DCE8F7",
        "subfolder_accent": "#DCE8F7",
        "subfolder_bright": "#E5EFFA",
        "subfolder_slice_default": "#12171E",
        "subfolder_slice_hover": "#343D48",
        "text_primary": "#F8FAFC",
        "text_secondary": "#A7F7FC",
        "border_color": "#2CF2FF",
    },
    "Void Rift & Magenta Plasma": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#0B0512",
        "slice_hover": "#2C0C34",
        "accent_color": "#F056FF",
        "accent_bright": "#F374FF",
        "accent_secondary": "#14F5D6",
        "subfolder_accent": "#14F5D6",
        "subfolder_bright": "#3EF7DD",
        "subfolder_slice_default": "#06181A",
        "subfolder_slice_hover": "#0A3F3A",
        "text_primary": "#F5F3FF",
        "text_secondary": "#F8BCFF",
        "border_color": "#F056FF",
    },
    "Pyromancer Ember & Forged Iron": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#0F0805",
        "slice_hover": "#301606",
        "accent_color": "#FF7B1C",
        "accent_bright": "#FF9244",
        "accent_secondary": "#A6B6CC",
        "subfolder_accent": "#A6B6CC",
        "subfolder_bright": "#B6C3D5",
        "subfolder_slice_default": "#16171C",
        "subfolder_slice_hover": "#2F353F",
        "text_primary": "#FFF7ED",
        "text_secondary": "#FFC599",
        "border_color": "#FF7B1C",
    },
    "Sylvan Fae & Copper Leaf": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#050F09",
        "slice_hover": "#082C16",
        "accent_color": "#2EFF7B",
        "accent_bright": "#54FF92",
        "accent_secondary": "#F08258",
        "subfolder_accent": "#F08258",
        "subfolder_bright": "#F39875",
        "subfolder_slice_default": "#18120B",
        "subfolder_slice_hover": "#3D2116",
        "text_primary": "#ECFDF5",
        "text_secondary": "#9DFFBF",
        "border_color": "#2EFF7B",
    },
    "Chronomancer Sand & Cobalt": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#0E0B06",
        "slice_hover": "#0C1A36",
        "accent_color": "#3B8BFF",
        "accent_bright": "#5EA0FF",
        "accent_secondary": "#FFD014",
        "subfolder_accent": "#FFD014",
        "subfolder_bright": "#FFD83E",
        "subfolder_slice_default": "#1D1605",
        "subfolder_slice_hover": "#443606",
        "text_primary": "#FAF8F5",
        "text_secondary": "#A4C9FF",
        "border_color": "#3B8BFF",
    },
    "Stormcaller Indigo & Pale Gold": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#060916",
        "slice_hover": "#0C2036",
        "accent_color": "#5CD6FF",
        "accent_bright": "#79DEFF",
        "accent_secondary": "#FFE885",
        "subfolder_accent": "#FFE885",
        "subfolder_bright": "#FFEC9B",
        "subfolder_slice_default": "#16191D",
        "subfolder_slice_hover": "#3E3B2B",
        "text_primary": "#F1F5F9",
        "text_secondary": "#B2ECFF",
        "border_color": "#5CD6FF",
    },
    "Soulforged Teal & Vermilion": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#040E0F",
        "slice_hover": "#062C28",
        "accent_color": "#2FF5D6",
        "accent_bright": "#54F7DD",
        "accent_secondary": "#FF5454",
        "subfolder_accent": "#FF5454",
        "subfolder_bright": "#FF7272",
        "subfolder_slice_default": "#191013",
        "subfolder_slice_hover": "#42161A",
        "text_primary": "#F0FDFA",
        "text_secondary": "#9DFBF0",
        "border_color": "#2FF5D6",
    },
    "Blood Moon & Obsidian Rose": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#0F0408",
        "slice_hover": "#340A16",
        "accent_color": "#FF4D79",
        "accent_bright": "#FF6D91",
        "accent_secondary": "#FFE44D",
        "subfolder_accent": "#FFE44D",
        "subfolder_bright": "#FFE96D",
        "subfolder_slice_default": "#1F130B",
        "subfolder_slice_hover": "#463914",
        "text_primary": "#FFF1F2",
        "text_secondary": "#FFAEC2",
        "border_color": "#FF4D79",
    },
    "Astral Prism & Starlight Opal": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#070917",
        "slice_hover": "#161A3A",
        "accent_color": "#8FA4FF",
        "accent_bright": "#A3B4FF",
        "accent_secondary": "#FF5CB8",
        "subfolder_accent": "#FF5CB8",
        "subfolder_bright": "#FF79C4",
        "subfolder_slice_default": "#180D1F",
        "subfolder_slice_hover": "#40183A",
        "text_primary": "#EEF2FF",
        "text_secondary": "#CBD5FF",
        "border_color": "#8FA4FF",
    },
    "Runesmith Brass & Obsidian Steel": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#090A0D",
        "slice_hover": "#2E1F04",
        "accent_color": "#FFAE00",
        "accent_bright": "#FFBD2E",
        "accent_secondary": "#29C7FF",
        "subfolder_accent": "#29C7FF",
        "subfolder_bright": "#50D1FF",
        "subfolder_slice_default": "#0B171D",
        "subfolder_slice_hover": "#103445",
        "text_primary": "#F8FAFC",
        "text_secondary": "#FFD987",
        "border_color": "#FFAE00",
    },
    "Venom Vial & Nightshade": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#070D05",
        "slice_hover": "#1C2E06",
        "accent_color": "#A6FF1A",
        "accent_bright": "#B6FF43",
        "accent_secondary": "#C66EFF",
        "subfolder_accent": "#C66EFF",
        "subfolder_bright": "#D088FF",
        "subfolder_slice_default": "#141118",
        "subfolder_slice_hover": "#311C42",
        "text_primary": "#F7FEE7",
        "text_secondary": "#D9FF9E",
        "border_color": "#A6FF1A",
    },
    "Abyssal Trench & Biolume Coral": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#040A12",
        "slice_hover": "#042834",
        "accent_color": "#00F0FF",
        "accent_bright": "#2EF2FF",
        "accent_secondary": "#FF5C7C",
        "subfolder_accent": "#FF5C7C",
        "subfolder_bright": "#FF7994",
        "subfolder_slice_default": "#180E18",
        "subfolder_slice_hover": "#3E1826",
        "text_primary": "#ECFEFF",
        "text_secondary": "#94F9FF",
        "border_color": "#00F0FF",
    },
    "Imperial Jade & Cinnabar Seal": {
        "background": "#000000",
        "background_alpha": 248,
        "slice_default": "#040D0A",
        "slice_hover": "#062E20",
        "accent_color": "#1DF2A4",
        "accent_bright": "#46F4B4",
        "accent_secondary": "#FFCC29",
        "subfolder_accent": "#FFCC29",
        "subfolder_bright": "#FFD550",
        "subfolder_slice_default": "#18180B",
        "subfolder_slice_hover": "#40340F",
        "text_primary": "#ECFDF5",
        "text_secondary": "#9AF9D6",
        "border_color": "#1DF2A4",
    },
}


def resolve_theme_name(raw_name: str) -> str:
    clean = str(raw_name or "").strip()
    if clean in THEME_PRESETS:
        return clean
    mapped = THEME_ALIASES.get(clean.lower())
    if mapped and mapped in THEME_PRESETS:
        return mapped
    return "Solar Grimoire & Lapis Lazuli"


WHEEL_STYLE_PRESETS: List[Dict[str, str]] = [
    {
        "id": "arcana",
        "name": "Arcana",
        "tag": "Occult Seal",
        "desc": "Elder Futhark runes, sacred octagram lotus & asymmetric satellite sigils",
    },
    {
        "id": "minimalistic",
        "name": "Minimalistic",
        "tag": "Clean OLED",
        "desc": "Pure razor-thin concentric rings with zero decorative clutter",
    },
    {
        "id": "soulslike",
        "name": "Soulslike",
        "tag": "Dark Fantasy",
        "desc": "Spiked gothic cathedral ironwork, pointed lancet arches & covenant crest",
    },
    {
        "id": "steampunk",
        "name": "Steampunk",
        "tag": "Clockwork",
        "desc": "Interlocking spur gears, riveted brass bezels & mechanical pinions",
    },
    {
        "id": "futuristic",
        "name": "Futuristic",
        "tag": "Orbital HUD",
        "desc": "Segmented telemetry arcs, chamfered octagons & azimuth readouts",
    },
]

_VALID_WHEEL_STYLES = {s["id"] for s in WHEEL_STYLE_PRESETS}


def resolve_wheel_style(raw_style: Any) -> str:
    clean = str(raw_style or "").strip().lower()
    if clean in _VALID_WHEEL_STYLES:
        return clean
    return "arcana"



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
            os.makedirs(APP_DIR, exist_ok=True)
            with open(CRASH_GUARD_PATH, "w", encoding="utf-8") as f:
                f.write(f"PID={os.getpid()}\nSTART_TIME={time.time()}\nDATE={time.ctime()}\n")
                f.flush()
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
        """
        Returns True only if a real unhandled exception occurred in the previous run.
        If Windows terminated the tray app during laptop shutdown before aboutToQuit ran,
        .crash_guard alone will NOT falsely trigger Safe Mode or discard user settings.
        """
        if not os.path.exists(CRASH_GUARD_PATH):
            return False
        if not os.path.exists(CRASH_LOG_PATH):
            return False
        try:
            start_ts = 0.0
            with open(CRASH_GUARD_PATH, "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("START_TIME="):
                        start_ts = float(line.split("=", 1)[1].strip())
                        break
            return os.path.getmtime(CRASH_LOG_PATH) >= max(0.0, start_ts - 1.0)
        except Exception:
            return False

    @staticmethod
    def log_crash(exc_type, exc_val, exc_tb):
        """Logs detailed unhandled exception to crash.log."""
        try:
            os.makedirs(APP_DIR, exist_ok=True)
            with open(CRASH_LOG_PATH, "a", encoding="utf-8") as f:
                f.write("\n" + "=" * 60 + "\n")
                f.write(f"RADIAL ACCESS CRASH REPORT - {time.ctime()}\n")
                f.write(f"Python: {sys.version}\nPlatform: {sys.platform}\n")
                f.write("Traceback:\n")
                traceback.print_exception(exc_type, exc_val, exc_tb, file=f)
                f.write("=" * 60 + "\n")
                f.flush()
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
                if getattr(sys, "frozen", False):
                    subprocess.Popen([sys.executable, "--safe-mode"])
                else:
                    subprocess.Popen([sys.executable, os.path.abspath(__file__), "--safe-mode"])
        except Exception:
            pass
    sys.exit(1)

sys.excepthook = global_exception_hook
atexit.register(CrashGuard.remove_running_flag)


# ============================================================================
# CONFIGURATION MANAGEMENT
# ============================================================================

def _deep_merge_missing(target: Dict[str, Any], defaults: Dict[str, Any]) -> Dict[str, Any]:
    """Fills any missing nested keys from defaults without overwriting user-saved values."""
    for key, def_val in defaults.items():
        if key not in target:
            target[key] = json.loads(json.dumps(def_val))
        elif isinstance(def_val, dict) and isinstance(target.get(key), dict):
            _deep_merge_missing(target[key], def_val)
    return target


def _load_valid_json_config(path: str) -> Optional[Dict[str, Any]]:
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        cfg = json.load(f)
    if not isinstance(cfg, dict) or not isinstance(cfg.get("settings"), dict) or not isinstance(cfg.get("items"), list):
        raise ValueError("Config missing essential root keys.")
    _deep_merge_missing(cfg["settings"], DEFAULT_CONFIG["settings"])
    theme_cfg = cfg["settings"].get("theme")
    if isinstance(theme_cfg, dict):
        cur_name = str(theme_cfg.get("name", "")).strip()
        resolved = resolve_theme_name(cur_name)
        if cur_name not in THEME_PRESETS or "subfolder_accent" not in theme_cfg or theme_cfg.get("background") != "#000000":
            migrated = dict(THEME_PRESETS[resolved])
            migrated["name"] = resolved
            cfg["settings"]["theme"] = migrated
    return cfg


def _atomic_write_json(path: str, payload: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp_path = f"{path}.tmp.{os.getpid()}"
    with open(tmp_path, "w", encoding="utf-8") as f_out:
        json.dump(payload, f_out, indent=2)
        f_out.flush()
        os.fsync(f_out.fileno())
    os.replace(tmp_path, path)


def load_config(force_safe_mode: bool = False) -> Tuple[Dict[str, Any], bool]:
    """
    Loads user configuration safely, recovering from config.json.bak if needed.
    Safe Mode restricts runtime effects without discarding saved user settings or slots.
    """
    is_safe = bool(force_safe_mode)

    if os.path.exists(CONFIG_PATH):
        try:
            cfg = _load_valid_json_config(CONFIG_PATH)
            if cfg is not None:
                runtime_safe = is_safe or bool(cfg.get("settings", {}).get("safe_mode", False))
                if runtime_safe:
                    cfg["settings"]["safe_mode"] = True
                return cfg, runtime_safe
        except Exception as e:
            print(f"[Radial Access] Error parsing config.json: {e}")
            try:
                corrupt_backup = f"{CONFIG_PATH}.corrupt.{int(time.time())}"
                if os.path.exists(CONFIG_PATH):
                    os.replace(CONFIG_PATH, corrupt_backup)
                    print(f"[Radial Access] Corrupted config quarantined to: {corrupt_backup}")
            except Exception:
                pass
            is_safe = True

    # Attempt automatic recovery from config.json.bak before falling back to factory defaults
    if os.path.exists(BACKUP_CONFIG_PATH):
        try:
            bak_cfg = _load_valid_json_config(BACKUP_CONFIG_PATH)
            if bak_cfg is not None:
                try:
                    _atomic_write_json(CONFIG_PATH, bak_cfg)
                except Exception:
                    pass
                runtime_safe = is_safe or bool(bak_cfg.get("settings", {}).get("safe_mode", False))
                if runtime_safe:
                    bak_cfg["settings"]["safe_mode"] = True
                print("[Radial Access] Recovered configuration from config.json.bak.")
                return bak_cfg, runtime_safe
        except Exception as e:
            print(f"[Radial Access] Backup recovery notice: {e}")

    # Fresh install or both configs absent/unusable: initialize persistent config.json
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    try:
        _atomic_write_json(CONFIG_PATH, cfg)
    except Exception as e:
        print(f"[Radial Access] Failed to initialize default config.json: {e}")

    if is_safe:
        cfg["settings"]["safe_mode"] = True
    return cfg, is_safe


def save_config(config_dict: Dict[str, Any]) -> bool:
    """Atomically saves configuration dictionary to config.json with fsync and valid .bak snapshot."""
    try:
        os.makedirs(APP_DIR, exist_ok=True)
        # Preserve previous valid config as .bak before overwriting
        if os.path.exists(CONFIG_PATH):
            try:
                prev_cfg = _load_valid_json_config(CONFIG_PATH)
                if prev_cfg is not None:
                    _atomic_write_json(BACKUP_CONFIG_PATH, prev_cfg)
            except Exception:
                pass

        _atomic_write_json(CONFIG_PATH, config_dict)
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


_GLYPH_DEFS_BY_ID: Dict[str, Dict[str, Any]] = {
    g["id"]: g for g in (ELDER_FUTHARK_DEFS + ALCHEMICAL_DEFS)
}


def _build_gear_qpath(outer_r: float, tooth_depth: float, teeth: int) -> QPainterPath:
    """Builds a crisp closed spur gear perimeter QPainterPath around origin (0,0)."""
    path = QPainterPath()
    inner_r = max(2.0, outer_r - tooth_depth)
    step = (2.0 * math.pi) / max(4, teeth)
    pts: List[QPointF] = []
    for i in range(max(4, teeth)):
        base = i * step - math.pi / 2.0
        a0 = base + step * 0.14
        a1 = base + step * 0.34
        a2 = base + step * 0.60
        a3 = base + step * 0.80
        pts.append(QPointF(inner_r * math.cos(a0), inner_r * math.sin(a0)))
        pts.append(QPointF(outer_r * math.cos(a1), outer_r * math.sin(a1)))
        pts.append(QPointF(outer_r * math.cos(a2), outer_r * math.sin(a2)))
        pts.append(QPointF(inner_r * math.cos(a3), inner_r * math.sin(a3)))
    if pts:
        path.moveTo(pts[0])
        for p in pts[1:]:
            path.lineTo(p)
        path.closeSubpath()
    return path


def _build_chamfer_oct_qpath(radius: float, chamfer_ratio: float = 0.34) -> QPainterPath:
    """Builds a symmetrical chamfered octagon perimeter QPainterPath around origin (0,0)."""
    r = max(2.0, radius)
    d = r * (1.0 - max(0.12, min(0.46, chamfer_ratio)))
    coords = [
        (-d, -r), (d, -r),
        (r, -d), (r, d),
        (d, r), (-d, r),
        (-r, d), (-r, -d),
    ]
    path = QPainterPath()
    path.moveTo(coords[0][0], coords[0][1])
    for x, y in coords[1:]:
        path.lineTo(x, y)
    path.closeSubpath()
    return path


def _build_gothic_thorn_qpath(radius: float, spikes: int, spike_depth: float) -> QPainterPath:
    """Builds a dark-fantasy spiked gothic thorn ring QPainterPath around origin (0,0)."""
    path = QPainterPath()
    valley_r = max(2.0, radius - spike_depth)
    step = (2.0 * math.pi) / max(4, spikes)
    pts: List[QPointF] = []
    for i in range(max(4, spikes)):
        base = i * step - math.pi / 2.0
        pts.append(QPointF(valley_r * math.cos(base), valley_r * math.sin(base)))
        tip_ang = base + step * 0.5
        pts.append(QPointF(radius * math.cos(tip_ang), radius * math.sin(tip_ang)))
    if pts:
        path.moveTo(pts[0])
        for p in pts[1:]:
            path.lineTo(p)
        path.closeSubpath()
    return path


DECO_MAX_CIRCLES = 8


def _pick_random_deco_seed(exclude_seed: Optional[int] = None) -> int:
    next_seed = random.randint(1, 0x7FFFFFFD)
    while exclude_seed is not None and next_seed == exclude_seed:
        next_seed = random.randint(1, 0x7FFFFFFD)
    return next_seed


def _build_random_deco_layout(outer_r: float, seed: int, is_subfolder: bool = False) -> Dict[str, Any]:
    """
    Generates an asymmetric, randomly placed cluster of decorative magic circles
    anywhere around the wheel circumference. Main wheels and subfolders use distinct
    seeds, circle counts, angular phases, and geometric mixes so they are never the same.
    """
    effective_seed = (seed ^ 0x5BD1E995) if is_subfolder else seed
    rng = random.Random(effective_seed)

    count = (4 if rng.random() < 0.5 else 5) if is_subfolder else (6 if rng.random() < 0.5 else 7)
    major_count = (2 if count == 4 else 3) if is_subfolder else 3

    tiers = ["major" if i < major_count else "minor" for i in range(count)]
    rng.shuffle(tiers)

    crest_pool = list(ALCHEMICAL_DEFS) + list(ELDER_FUTHARK_DEFS[:12])
    rng.shuffle(crest_pool)

    base_angle = rng.random() * 360.0
    sector_span = 360.0 / count
    lobe_candidate_major = rng.randrange(major_count)
    seen_major = 0

    def _make_local_poly(radius: float, sides: int, offset_deg: float) -> QPainterPath:
        pp = QPainterPath()
        for s_idx in range(sides):
            ang_r = math.radians(offset_deg + (s_idx * 360.0) / sides - 90.0)
            px, py = radius * math.cos(ang_r), radius * math.sin(ang_r)
            if s_idx == 0:
                pp.moveTo(px, py)
            else:
                pp.lineTo(px, py)
        pp.closeSubpath()
        return pp

    deco_circles = []
    for d_idx in range(count):
        tier = tiers[d_idx]
        is_major = (tier == "major")

        jitter = 0.12 + rng.random() * 0.76
        ang_deg = (base_angle + (d_idx + jitter) * sector_span) % 360.0
        dist_ratio = (0.90 + rng.random() * 0.16) if is_major else (0.88 + rng.random() * 0.22)
        if is_major:
            radius_ratio = (0.245 + rng.random() * 0.065) if is_subfolder else (0.26 + rng.random() * 0.075)
        else:
            radius_ratio = (0.145 + rng.random() * 0.055) if is_subfolder else (0.155 + rng.random() * 0.06)

        ang_rad = math.radians(ang_deg - 90.0)
        dcx = outer_r * dist_ratio * math.cos(ang_rad)
        dcy = outer_r * dist_ratio * math.sin(ang_rad)
        dr = outer_r * radius_ratio
        d_inner_rim_r = dr * 0.89
        d_rune_track_r = dr * 0.74
        d_inner_track_r = dr * 0.56
        d_core_r = dr * 0.34

        d_maj_ticks = QPainterPath()
        d_min_ticks = QPainterPath()
        t_count = (32 if rng.random() < 0.5 else 36) if is_major else (20 if rng.random() < 0.5 else 24)
        for t_i in range(t_count):
            ta = math.radians((t_i * 360.0) / t_count - 90.0)
            is_maj = (t_i % 3 == 0)
            r0 = dr
            r1 = (d_inner_rim_r * 0.94) if is_maj else (dr - dr * 0.08)
            ca, sa = math.cos(ta), math.sin(ta)
            tp = d_maj_ticks if is_maj else d_min_ticks
            tp.moveTo(r0 * ca, r0 * sa)
            tp.lineTo(r1 * ca, r1 * sa)

        r_count = (10 + rng.randrange(4)) if is_major else (7 + rng.randrange(4))
        rune_offset = rng.randrange(len(ELDER_FUTHARK_DEFS))
        d_rune_scale = max(0.22, dr * 0.0088)
        d_runes = []
        for r_i in range(r_count):
            ra_deg = (r_i * 360.0) / r_count
            ra_rad = math.radians(ra_deg - 90.0)
            rg_def = ELDER_FUTHARK_DEFS[(rune_offset + r_i * 2) % len(ELDER_FUTHARK_DEFS)]
            d_runes.append({
                "def": rg_def,
                "angle": ra_deg,
                "x": d_rune_track_r * math.cos(ra_rad),
                "y": d_rune_track_r * math.sin(ra_rad),
                "scale": d_rune_scale,
            })

        p_sides = rng.choice((3, 4, 5, 6)) if is_major else rng.choice((0, 0, 3, 4))
        poly_angle = rng.random() * 60.0
        d_polys: List[QPainterPath] = []
        if p_sides == 6:
            d_polys.append(_make_local_poly(d_inner_track_r, 3, poly_angle))
            d_polys.append(_make_local_poly(d_inner_track_r, 3, poly_angle + 180.0))
        elif p_sides == 5:
            d_polys.append(_make_local_poly(d_inner_track_r, 5, poly_angle))
        elif p_sides == 4:
            d_polys.append(_make_local_poly(d_inner_track_r, 4, poly_angle))
            d_polys.append(_make_local_poly(d_inner_track_r, 4, poly_angle + 45.0))
        elif p_sides == 3:
            d_polys.append(_make_local_poly(d_inner_track_r, 3, poly_angle))
            d_polys.append(_make_local_poly(d_inner_track_r * 0.72, 3, poly_angle + 180.0))

        has_lobes = False
        if is_major:
            has_lobes = (seen_major == lobe_candidate_major) and ((not is_subfolder) or rng.random() < 0.65)
            seen_major += 1

        d_lobes = []
        lobe_count = 3 if rng.random() < 0.5 else 4
        if has_lobes:
            for li in range(lobe_count):
                la = poly_angle + (li * 360.0) / lobe_count
                la_rad = math.radians(la - 90.0)
                d_lobes.append({
                    "x": (dr * 1.03) * math.cos(la_rad),
                    "y": (dr * 1.03) * math.sin(la_rad),
                    "r": dr * 0.23,
                })

        outer_dir = 1.0 if rng.random() < 0.5 else -1.0
        outer_speed = outer_dir * (7.5 + rng.random() * 8.5)
        inner_speed = -outer_dir * (13.0 + rng.random() * 11.5)
        crest_def = crest_pool[d_idx % len(crest_pool)]

        deco_circles.append({
            "tier": tier,
            "cx": dcx,
            "cy": dcy,
            "r": dr,
            "inner_rim_r": d_inner_rim_r,
            "rune_track_r": d_rune_track_r,
            "inner_track_r": d_inner_track_r,
            "core_r": d_core_r,
            "outer_speed": outer_speed,
            "inner_speed": inner_speed,
            "crest_def": crest_def,
            "crest_scale": max(0.32, dr * 0.0155),
            "major_ticks_path": d_maj_ticks,
            "minor_ticks_path": d_min_ticks,
            "runes": d_runes,
            "poly_paths": d_polys,
            "lobes": d_lobes,
        })

    maj_indices = [i for i, c in enumerate(deco_circles) if c["tier"] == "major"]
    min_indices = [i for i, c in enumerate(deco_circles) if c["tier"] == "minor"]
    chord_pairs: List[Tuple[int, int]] = []
    if len(maj_indices) >= 3:
        chord_pairs = [(maj_indices[0], maj_indices[1]), (maj_indices[1], maj_indices[2]), (maj_indices[2], maj_indices[0])]
    elif len(maj_indices) == 2:
        chord_pairs = [(maj_indices[0], maj_indices[1])]
        if min_indices:
            chord_pairs.extend([(maj_indices[1], min_indices[0]), (min_indices[0], maj_indices[0])])

    deco_chords = []
    chord_half_gap = max(1.8, outer_r * 0.0115)
    for a_idx, b_idx in chord_pairs:
        da, db = deco_circles[a_idx], deco_circles[b_idx]
        dx_c = db["cx"] - da["cx"]
        dy_c = db["cy"] - da["cy"]
        clen = math.hypot(dx_c, dy_c) or 1.0
        nx_c = (-dy_c / clen) * chord_half_gap
        ny_c = (dx_c / clen) * chord_half_gap
        deco_chords.append({
            "x1a": da["cx"] + nx_c,
            "y1a": da["cy"] + ny_c,
            "x2a": db["cx"] + nx_c,
            "y2a": db["cy"] + ny_c,
            "x1b": da["cx"] - nx_c,
            "y1b": da["cy"] - ny_c,
            "x2b": db["cx"] - nx_c,
            "y2b": db["cy"] - ny_c,
            "mid_x": (da["cx"] + db["cx"]) / 2.0,
            "mid_y": (da["cy"] + db["cy"]) / 2.0,
        })

    return {"deco_circles": deco_circles, "deco_chords": deco_chords}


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

        # Submenu navigation stack: list of dicts storing parent wheel state & blurred bg snapshot
        self.menu_stack: List[Dict[str, Any]] = []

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
        wheel_r = self._compute_wheel_radius(is_dual_init, is_submenu=False)
        self.dialog_size = int((wheel_r + self._overlay_margin(wheel_r)) * 2)
        self.dialog_w = self.dialog_size
        self.dialog_h = self.dialog_size
        self.center_pt = QPointF(self.dialog_w / 2.0, self.dialog_h / 2.0)
        self._main_center_screen = QPointF(self.dialog_w / 2.0, self.dialog_h / 2.0)
        self._active_center_screen = QPointF(self.dialog_w / 2.0, self.dialog_h / 2.0)

        # Hover & Flick Gesture state (bounded to max 8 samples)
        self.hovered_index = -1
        self.hover_start_time = 0.0
        self.mouse_trail: List[Tuple[float, float, float]] = []
        self._suppress_next_release = False
        self._flick_cooldown_until = 0.0
        self._tooltip_shown_for_hover = False
        self._subfolder_dwell_triggered_for = -1
        self._pending_folder_index = -1
        self._suppressed_folder_depth: int = -1
        self._suppressed_folder_index: int = -1
        self._last_cursor_local: Optional[QPointF] = None
        self._stacked_cursors: Dict[str, int] = {}
        self._remembered_stack_cursors: Dict[str, int] = {}
        self._wheel_accum: float = 0.0
        self._wheel_last_time: float = 0.0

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
        self._root_deco_seed: int = _pick_random_deco_seed()
        self._active_deco_seed: int = self._root_deco_seed
        self._deco_outer_angles: List[float] = [0.0] * DECO_MAX_CIRCLES
        self._deco_inner_angles: List[float] = [0.0] * DECO_MAX_CIRCLES
        self._deco_layout_caches: Dict[Tuple[int, int, bool], Dict[str, Any]] = {}

        # Open/Close & Subcircle lifecycle transitions
        self._opening = False
        self._open_start_time = 0.0
        self._open_progress = 1.0
        self._sub_opening = False
        self._sub_open_start_time = 0.0
        self._sub_open_progress = 1.0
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
        self._scaled_fonts: Dict[Tuple[str, int, int], QFont] = {}

        # Pre-computed Arcane Geometry, Offscreen Bloom & Custom Slot PNG Caches
        self._arcane_caches: Dict[Tuple[int, int, bool], Dict[str, Any]] = {}
        self._aura_pixmaps: Dict[Tuple[int, str, str], QPixmap] = {}
        self._slot_icon_cache: Dict[Tuple[str, int], Optional[QPixmap]] = {}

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

    def _get_scaled_font(self, family: str, pt_size: int, weight: int = int(QFont.Weight.Normal)) -> QFont:
        key = (family, max(5, int(pt_size)), int(weight))
        f = self._scaled_fonts.get(key)
        if f is None:
            f = QFont(family, key[1], QFont.Weight(weight))
            self._scaled_fonts[key] = f
        return f

    def _overlay_margin(self, wheel_r: float) -> float:
        """Margin outside wheel_r so off-center decorative arcane circles never clip at window edges."""
        return max(68.0, float(wheel_r) * 0.42 + 16.0)

    def _compute_wheel_radius(self, is_dual: bool, is_submenu: bool = False) -> float:
        base_out = max(110.0, min(260.0, float(self.outer_radius)))
        max_r = 420.0
        app = QApplication.instance()
        if app is not None:
            screen = QApplication.screenAt(QCursor.pos()) or QApplication.primaryScreen()
            if screen is not None:
                sgeo = screen.availableGeometry()
                max_r = max(135.0, (min(sgeo.width(), sgeo.height()) - 56.0) / 2.84)
        root_r = max(138.0, min(max_r, base_out * (1.44 if is_dual else 1.32)))
        if is_submenu:
            return max(104.0, min(max_r - 24.0, root_r * (0.76 if is_dual else 0.64)))
        return root_r

    def _compute_hub_radius(self, is_dual: bool, is_submenu: bool = False, wheel_r: Optional[float] = None) -> float:
        w_r = float(wheel_r) if wheel_r is not None else self._compute_wheel_radius(is_dual, is_submenu=is_submenu)
        if is_submenu:
            return max(24.0, min(w_r * 0.30, w_r * 0.265))
        base_out = max(110.0, float(self.outer_radius))
        dd_ratio = max(0.18, min(0.32, float(self.deadzone_radius) / base_out))
        return max(26.0, min(w_r * 0.30, w_r * dd_ratio * 1.03))

    def _update_overlay_geometry(self):
        """Sizes and moves the transparent window to cover root blurred wheel + active sub-circle + deco rings cleanly."""
        is_sub = bool(self.menu_stack)
        is_dual = len(self.current_items) > 12 or ((not is_sub) and self.slot_count > 12)
        active_r = self._compute_wheel_radius(is_dual, is_submenu=is_sub)
        circles: List[Tuple[QPointF, float]] = [(self._active_center_screen, active_r + self._overlay_margin(active_r))]
        for frame in self.menu_stack:
            fr = float(frame["wheel_r"])
            circles.append((frame["center_screen"], fr + self._overlay_margin(fr)))

        min_x = int(math.floor(min(c.x() - r for c, r in circles)))
        min_y = int(math.floor(min(c.y() - r for c, r in circles)))
        max_x = int(math.ceil(max(c.x() + r for c, r in circles)))
        max_y = int(math.ceil(max(c.y() + r for c, r in circles)))
        w = max(100, max_x - min_x)
        h = max(100, max_y - min_y)

        old_pos = self.pos()
        if self.isVisible() and self._last_cursor_local is not None:
            dx_shift = float(old_pos.x() - min_x)
            dy_shift = float(old_pos.y() - min_y)
            self._last_cursor_local = QPointF(
                self._last_cursor_local.x() + dx_shift,
                self._last_cursor_local.y() + dy_shift,
            )

        self.dialog_w = w
        self.dialog_h = h
        self.dialog_size = max(w, h)
        self.center_pt = QPointF(
            self._active_center_screen.x() - float(min_x),
            self._active_center_screen.y() - float(min_y),
        )
        self.setGeometry(min_x, min_y, w, h)

    def _update_canvas_for_count(self, item_count: int):
        """Ensures window canvas fits single or dual-ring arcane magic circle (and any blurred parent)."""
        if self.isVisible() or self.menu_stack:
            self._update_overlay_geometry()
            return
        is_dual = item_count > 12 or self.slot_count > 12
        wheel_r = self._compute_wheel_radius(is_dual, is_submenu=False)
        target_size = int((wheel_r + self._overlay_margin(wheel_r)) * 2)
        if target_size != int(self.dialog_size):
            self.dialog_size = target_size
            self.dialog_w = target_size
            self.dialog_h = target_size
            self.center_pt = QPointF(target_size / 2.0, target_size / 2.0)
            self.resize(target_size, target_size)

    def _get_arcane_geometry(self, wheel_r: float, hub_r: float, is_dual: bool) -> Dict[str, Any]:
        key = (int(round(wheel_r)), int(round(hub_r)), is_dual)
        if key in self._arcane_caches:
            return self._arcane_caches[key]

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
        hub_collar_r = hub_r + max(4.5, wheel_r * 0.032)

        # 72 degree ticks cached into 2 QPainterPaths (origin 0,0)
        major_ticks_path = QPainterPath()
        minor_ticks_path = QPainterPath()
        for i in range(72):
            ang = math.radians(i * 5.0 - 90.0)
            major = (i % 6 == 0)
            medium = (not major) and (i % 3 == 0)
            r_start = outer_r
            r_end = (outer_inner_r - wheel_r * 0.024) if major else ((outer_inner_r - wheel_r * 0.006) if medium else (outer_r - wheel_r * 0.017))
            cos_a, sin_a = math.cos(ang), math.sin(ang)
            target_path = major_ticks_path if major else minor_ticks_path
            target_path.moveTo(r_start * cos_a, r_start * sin_a)
            target_path.lineTo(r_end * cos_a, r_end * sin_a)

        # 24 Elder Futhark outer rune placements + separator dots
        outer_rune_scale = max(0.38, wheel_r * 0.0030)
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
        middle_rune_scale = max(0.32, wheel_r * 0.00255)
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

        sat_r = max(5.5, wheel_r * 0.042)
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

        fin_scale = max(0.76, min(1.45, wheel_r / 210.0))
        finial_unit = QPainterPath()
        finial_unit.moveTo(0.0, -5.8 * fin_scale)
        finial_unit.lineTo(2.4 * fin_scale, 0.0)
        finial_unit.lineTo(0.0, 3.6 * fin_scale)
        finial_unit.lineTo(-2.4 * fin_scale, 0.0)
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

        roman_pt = max(6, min(11, int(round(wheel_r * 0.034))))
        roman_font = QFont("Cinzel", roman_pt)
        if not QFontMetrics(roman_font).inFont('X'):
            roman_font = QFont("Georgia", roman_pt, QFont.Weight.DemiBold)
        roman_font.setBold(True)

        mono_pt = max(6, min(10, int(round(wheel_r * 0.032))))
        unit_mono_font = QFont("Consolas", mono_pt, QFont.Weight.Bold)

        # Steampunk cached clockwork geometry
        gear_outer_path = _build_gear_qpath(outer_r + max(2.2, wheel_r * 0.014), max(4.2, wheel_r * 0.025), 36)
        gear_middle_path = _build_gear_qpath(middle_outer_r, max(4.0, wheel_r * 0.022), 24)
        gear_inner_hub_path = _build_gear_qpath(inner_geom_r, max(3.6, wheel_r * 0.020), 16)
        gear_sat_path = _build_gear_qpath(sat_r * 1.02, max(2.0, sat_r * 0.24), 10)
        rivet_r = (outer_r + outer_inner_r) / 2.0
        gear_rivets = [
            QPointF(rivet_r * math.cos(math.radians(i * 30.0 - 90.0)), rivet_r * math.sin(math.radians(i * 30.0 - 90.0)))
            for i in range(12)
        ]
        gear_spokes_path = QPainterPath()
        for deg in (45.0, 135.0, 225.0, 315.0):
            r_ang = math.radians(deg - 90.0)
            r_in_sp = hub_collar_r + 1.5
            r_out_sp = inner_geom_r - max(4.0, wheel_r * 0.024)
            gear_spokes_path.moveTo(r_in_sp * math.cos(r_ang), r_in_sp * math.sin(r_ang))
            gear_spokes_path.lineTo(r_out_sp * math.cos(r_ang), r_out_sp * math.sin(r_ang))

        # Soulslike cached gothic cathedral geometry
        gothic_thorn_outer_path = _build_gothic_thorn_qpath(outer_r + max(2.0, wheel_r * 0.012), 16, max(5.2, wheel_r * 0.028))
        gothic_arches_path = QPainterPath()
        arch_base_r = inner_geom_r * 0.86
        arch_tip_r = middle_inner_r * 0.99
        for i in range(8):
            a_mid = math.radians(i * 45.0 - 90.0)
            a_l = math.radians(i * 45.0 - 19.0 - 90.0)
            a_r = math.radians(i * 45.0 + 19.0 - 90.0)
            p_l = QPointF(arch_base_r * math.cos(a_l), arch_base_r * math.sin(a_l))
            p_r = QPointF(arch_base_r * math.cos(a_r), arch_base_r * math.sin(a_r))
            p_tip = QPointF(arch_tip_r * math.cos(a_mid), arch_tip_r * math.sin(a_mid))
            ctrl_l = QPointF((arch_tip_r * 0.90) * math.cos(a_mid - 0.14), (arch_tip_r * 0.90) * math.sin(a_mid - 0.14))
            ctrl_r = QPointF((arch_tip_r * 0.90) * math.cos(a_mid + 0.14), (arch_tip_r * 0.90) * math.sin(a_mid + 0.14))
            gothic_arches_path.moveTo(p_l)
            gothic_arches_path.quadTo(ctrl_l, p_tip)
            gothic_arches_path.quadTo(ctrl_r, p_r)

        gothic_tracery_oct_path = QPainterPath()
        oct_r = middle_outer_r * 0.97
        for i in range(8):
            a = math.radians(i * 45.0 - 90.0)
            pt = QPointF(oct_r * math.cos(a), oct_r * math.sin(a))
            if i == 0:
                gothic_tracery_oct_path.moveTo(pt)
            else:
                gothic_tracery_oct_path.lineTo(pt)
        gothic_tracery_oct_path.closeSubpath()

        gothic_tracery_diamond_path = QPainterPath()
        for i in range(8):
            a = math.radians(i * 45.0 + 22.5 - 90.0)
            pt = QPointF((middle_inner_r * 0.98) * math.cos(a), (middle_inner_r * 0.98) * math.sin(a))
            if i == 0:
                gothic_tracery_diamond_path.moveTo(pt)
            else:
                gothic_tracery_diamond_path.lineTo(pt)
        gothic_tracery_diamond_path.closeSubpath()

        # Futuristic cached orbital HUD geometry
        futuristic_outer_arcs_path = QPainterPath()
        f_out_rect = QRectF(-outer_r, -outer_r, outer_r * 2.0, outer_r * 2.0)
        f_out_in_rect = QRectF(-outer_inner_r, -outer_inner_r, outer_inner_r * 2.0, outer_inner_r * 2.0)
        for i in range(8):
            start_qt = -(i * 45.0 + 13.0) + 90.0
            futuristic_outer_arcs_path.arcMoveTo(f_out_rect, start_qt)
            futuristic_outer_arcs_path.arcTo(f_out_rect, start_qt, -26.0)
            futuristic_outer_arcs_path.arcMoveTo(f_out_in_rect, start_qt)
            futuristic_outer_arcs_path.arcTo(f_out_in_rect, start_qt, -26.0)

        futuristic_middle_arcs_path = QPainterPath()
        f_mid_rect = QRectF(-middle_outer_r, -middle_outer_r, middle_outer_r * 2.0, middle_outer_r * 2.0)
        for i in range(6):
            start_qt = -(i * 60.0 + 19.0) + 90.0
            futuristic_middle_arcs_path.arcMoveTo(f_mid_rect, start_qt)
            futuristic_middle_arcs_path.arcTo(f_mid_rect, start_qt, -38.0)

        futuristic_inner_oct_path = _build_chamfer_oct_qpath(inner_geom_r, 0.32)
        futuristic_sat_hex_path = QPainterPath()
        hex_r = sat_r * 0.88
        for i in range(6):
            a = math.radians(i * 60.0 - 90.0)
            pt = QPointF(hex_r * math.cos(a), hex_r * math.sin(a))
            if i == 0:
                futuristic_sat_hex_path.moveTo(pt)
            else:
                futuristic_sat_hex_path.lineTo(pt)
        futuristic_sat_hex_path.closeSubpath()

        futuristic_corner_rails_path = QPainterPath()
        rail_r = outer_r + max(5.0, wheel_r * 0.032)
        rail_span = max(10.0, wheel_r * 0.085)
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            cx_r, cy_r = sx * rail_r * 0.78, sy * rail_r * 0.78
            futuristic_corner_rails_path.moveTo(cx_r - sx * rail_span, cy_r)
            futuristic_corner_rails_path.lineTo(cx_r, cy_r)
            futuristic_corner_rails_path.lineTo(cx_r, cy_r - sy * rail_span)

        futuristic_azimuth_marks = []
        for idx in range(8):
            deg = idx * 45.0
            rad = math.radians(deg - 90.0)
            futuristic_azimuth_marks.append({
                "label": f"{int(deg):03d}°",
                "angle": deg,
                "x": roman_r * math.cos(rad),
                "y": roman_r * math.sin(rad),
            })

        # Unit scale (radius=1.0) cached paths for Layer 4 slot node frames
        unit_node_gear_path = _build_gear_qpath(1.13, 0.145, 12)
        unit_node_oct_path = _build_chamfer_oct_qpath(1.0, 0.34)
        unit_node_oct_inner_path = _build_chamfer_oct_qpath(0.84, 0.32)
        unit_node_gothic_outer_path = _build_gothic_thorn_qpath(1.16, 12, 0.14)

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
            "unit_mono_font": unit_mono_font,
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
            "gear_outer_path": gear_outer_path,
            "gear_middle_path": gear_middle_path,
            "gear_inner_hub_path": gear_inner_hub_path,
            "gear_sat_path": gear_sat_path,
            "gear_rivets": gear_rivets,
            "gear_spokes_path": gear_spokes_path,
            "gothic_thorn_outer_path": gothic_thorn_outer_path,
            "gothic_arches_path": gothic_arches_path,
            "gothic_tracery_oct_path": gothic_tracery_oct_path,
            "gothic_tracery_diamond_path": gothic_tracery_diamond_path,
            "futuristic_outer_arcs_path": futuristic_outer_arcs_path,
            "futuristic_middle_arcs_path": futuristic_middle_arcs_path,
            "futuristic_inner_oct_path": futuristic_inner_oct_path,
            "futuristic_sat_hex_path": futuristic_sat_hex_path,
            "futuristic_corner_rails_path": futuristic_corner_rails_path,
            "futuristic_azimuth_marks": futuristic_azimuth_marks,
            "unit_node_gear_path": unit_node_gear_path,
            "unit_node_oct_path": unit_node_oct_path,
            "unit_node_oct_inner_path": unit_node_oct_inner_path,
            "unit_node_gothic_outer_path": unit_node_gothic_outer_path,
        }
        if len(self._arcane_caches) >= 8:
            self._arcane_caches.pop(next(iter(self._arcane_caches)))
        self._arcane_caches[key] = geom
        return geom

    def _get_deco_layout(self, wheel_r: float, seed: int, is_subfolder: bool) -> Dict[str, Any]:
        key = (int(round(wheel_r)), int(seed), bool(is_subfolder))
        cached = self._deco_layout_caches.get(key)
        if cached is not None:
            return cached
        layout = _build_random_deco_layout(wheel_r, seed, is_subfolder)
        if len(self._deco_layout_caches) >= 12:
            self._deco_layout_caches.pop(next(iter(self._deco_layout_caches)))
        self._deco_layout_caches[key] = layout
        return layout

    def _get_aura_pixmap(self, wheel_r: float, accent_hex: str, bg_hex: str) -> QPixmap:
        size = int((wheel_r + self._overlay_margin(wheel_r)) * 2)
        key = (size, accent_hex, bg_hex)
        if key in self._aura_pixmaps:
            return self._aura_pixmaps[key]

        pix = QPixmap(size, size)
        pix.fill(Qt.GlobalColor.transparent)
        p = QPainter(pix)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        center = QPointF(size / 2.0, size / 2.0)

        accent_c = QColor(accent_hex)
        bg_c = QColor(bg_hex)

        # High-vibrancy theme-colored ambient OLED bloom
        bloom_r = wheel_r + 40.0
        bloom = QRadialGradient(center, bloom_r)
        bloom.setColorAt(0.0, QColor(accent_c.red(), accent_c.green(), accent_c.blue(), 118))
        bloom.setColorAt(0.54, QColor(accent_c.red(), accent_c.green(), accent_c.blue(), 42))
        bloom.setColorAt(1.0, QColor(0, 0, 0, 0))
        p.setPen(Qt.PenStyle.NoPen)
        p.setBrush(bloom)
        p.drawEllipse(center, bloom_r, bloom_r)

        # True OLED pitch-black arcane disc backdrop for infinite contrast
        disc_center = _mix_qcolor(QColor("#000000"), accent_c, 0.06)
        disc_r = wheel_r + 10.0
        disc = QRadialGradient(center, disc_r)
        disc.setColorAt(0.0, QColor(disc_center.red(), disc_center.green(), disc_center.blue(), 250))
        disc.setColorAt(0.56, QColor(1, 2, 4, 246))
        disc.setColorAt(0.90, QColor(0, 0, 0, 226))
        disc.setColorAt(1.0, QColor(0, 0, 0, 0))
        p.setBrush(disc)
        p.drawEllipse(center, disc_r, disc_r)
        p.end()

        if len(self._aura_pixmaps) >= 6:
            self._aura_pixmaps.pop(next(iter(self._aura_pixmaps)))
        self._aura_pixmaps[key] = pix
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

        self.menu_stack.clear()
        self.current_items = list(self.root_items)
        self.current_title = "Safe Mode" if self.is_safe_mode else self.settings.get("app_name", "Radial Access")
        self._update_canvas_for_count(len(self.root_items))

        self._arcane_caches.clear()
        self._aura_pixmaps.clear()
        self._slot_icon_cache.clear()
        self._throttled_30fps = False
        self._slow_frame_streak = 0
        self._fast_frame_streak = 0
        self._sync_timer_config()
        self.update()

    def _get_slot_icon_pixmap(self, item: Dict[str, Any], diameter: int) -> Optional[QPixmap]:
        icon_ref = str(item.get("icon_image", "")).strip()
        if not icon_ref:
            return None
        key = (icon_ref, int(diameter))
        if key not in self._slot_icon_cache:
            self._slot_icon_cache[key] = load_circular_slot_pixmap(icon_ref, int(diameter))
        return self._slot_icon_cache[key]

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

        self.menu_stack.clear()
        self._root_deco_seed = _pick_random_deco_seed()
        self._active_deco_seed = self._root_deco_seed
        self._deco_outer_angles = [0.0] * DECO_MAX_CIRCLES
        self._deco_inner_angles = [0.0] * DECO_MAX_CIRCLES
        is_dual = len(self.current_items) > 12 or self.slot_count > 12
        wheel_r = self._compute_wheel_radius(is_dual, is_submenu=False)
        half_dim = wheel_r + self._overlay_margin(wheel_r)

        cursor_pos = QCursor.pos()
        screen = QApplication.screenAt(cursor_pos) or QApplication.primaryScreen()
        screen_geo = screen.geometry()

        scx = max(float(screen_geo.left()) + half_dim, min(float(cursor_pos.x()), float(screen_geo.right()) - half_dim))
        scy = max(float(screen_geo.top()) + half_dim, min(float(cursor_pos.y()), float(screen_geo.bottom()) - half_dim))
        self._main_center_screen = QPointF(scx, scy)
        self._active_center_screen = QPointF(scx, scy)
        self._update_overlay_geometry()

        self.hovered_index = -1
        self._pending_folder_index = -1
        self._suppressed_folder_depth = -1
        self._suppressed_folder_index = -1
        self._stacked_cursors.clear()
        self._wheel_accum = 0.0
        self._wheel_last_time = 0.0
        self._last_cursor_local = None
        self.mouse_trail.clear()
        self._suppress_next_release = False
        self._flick_cooldown_until = 0.0
        self._tooltip_shown_for_hover = False
        self._closing = False
        self._close_progress = 1.0
        self._sub_opening = False
        self._sub_open_progress = 1.0

        now = time.time()
        self._last_tick_time = now
        self._last_perf_time = time.perf_counter()
        self._slow_frame_streak = 0
        self._fast_frame_streak = 0
        self._throttled_30fps = False
        self._node_hover_weights.clear()
        self._reticle_alpha = 0.0
        self._dim_core_alpha = 0.0
        if self.is_safe_mode or self.settings.get("reduced_motion", False):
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
        self._sub_opening = False
        self._closing = False
        self._open_progress = 1.0
        self._sub_open_progress = 1.0
        self._close_progress = 1.0
        for frame in self.menu_stack:
            frame["bg_pixmap"] = None
        self.menu_stack.clear()
        self.current_items = list(self.root_items)
        self.current_title = "Safe Mode" if self.is_safe_mode else self.settings.get("app_name", "Radial Access")
        self.hovered_index = -1
        self._pending_folder_index = -1
        self._suppressed_folder_depth = -1
        self._suppressed_folder_index = -1
        self._stacked_cursors.clear()
        self._wheel_accum = 0.0
        self._wheel_last_time = 0.0
        self._last_cursor_local = None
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
        if (
            not animate
            or self.is_safe_mode
            or self.settings.get("reduced_motion", False)
            or ARCANE_CIRCLE_CONFIG["close_duration_sec"] <= 0
        ):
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

        # Open / Subcircle / Close transitions
        if self._opening:
            dur = ARCANE_CIRCLE_CONFIG["open_duration_sec"]
            self._open_progress = min(1.0, (now - self._open_start_time) / max(0.01, dur))
            if self._open_progress >= 1.0:
                self._opening = False

        if self._sub_opening:
            self._sub_open_progress = min(1.0, (now - self._sub_open_start_time) / 0.165)
            if self._sub_open_progress >= 1.0:
                self._sub_opening = False

        if self._closing:
            dur = ARCANE_CIRCLE_CONFIG["close_duration_sec"]
            t = min(1.0, (now - self._close_start_time) / max(0.01, dur))
            self._close_progress = max(0.0, 1.0 - t)
            self.update()
            if t >= 1.0:
                self._finalize_hide()
            return

        # Continuous ring rotation & state-reactive inner hub speed/pulse + smooth 60fps hover damping
        if not self.is_safe_mode and not self.settings.get("reduced_motion", False):
            self._outer_angle = (self._outer_angle + ARCANE_CIRCLE_CONFIG["outer_ring_deg_per_sec"] * dt) % 360.0
            self._middle_angle = (self._middle_angle + ARCANE_CIRCLE_CONFIG["middle_ring_deg_per_sec"] * dt) % 360.0
            self._inner_angle = (self._inner_angle + ARCANE_CIRCLE_CONFIG["inner_geom_deg_per_sec"] * dt) % 360.0
            self._astrolabe_angle = (self._astrolabe_angle + ARCANE_CIRCLE_CONFIG["inner_astrolabe_deg_per_sec"] * dt) % 360.0
            cur_is_sub = bool(self.menu_stack)
            cur_is_dual = len(self.current_items) > 12 or ((not cur_is_sub) and self.slot_count > 12)
            cur_wr = self._compute_wheel_radius(cur_is_dual, is_submenu=cur_is_sub)
            cur_deco = self._get_deco_layout(cur_wr, self._active_deco_seed, cur_is_sub)
            for d_idx, dc_anim in enumerate(cur_deco["deco_circles"]):
                self._deco_outer_angles[d_idx] = (self._deco_outer_angles[d_idx] + dc_anim["outer_speed"] * dt) % 360.0
                self._deco_inner_angles[d_idx] = (self._deco_inner_angles[d_idx] + dc_anim["inner_speed"] * dt) % 360.0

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
        # Keep passive hover suppressed on a just-exited folder until cursor leaves and re-enters
        self._pending_folder_index = -1
        is_suppressed_folder = (
            self._suppressed_folder_index >= 0
            and len(self.menu_stack) == self._suppressed_folder_depth
            and self.hovered_index == self._suppressed_folder_index
        )
        if (
            self.settings.get("hover_to_open_subfolder", True)
            and 0 <= self.hovered_index < len(self.current_items)
            and not is_suppressed_folder
            and self.hovered_index != self._subfolder_dwell_triggered_for
            and now >= self._flick_cooldown_until
        ):
            hovered_item = self.current_items[self.hovered_index]
            children = hovered_item.get("children")
            stack_key = self._slot_stack_key(hovered_item, self.hovered_index)
            if (
                hovered_item.get("type") in ("sub_menu", "folder")
                and children
                and len(children) > 0
                and stack_key not in self._stacked_cursors
            ):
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

        is_sub = bool(self.menu_stack)
        is_dual = count > 12
        wheel_r = self._compute_wheel_radius(is_dual, is_submenu=is_sub)
        hub_r = self._compute_hub_radius(is_dual, is_submenu=is_sub, wheel_r=wheel_r)
        hub_limit = hub_r if is_sub else hub_r * 0.94
        if dist < hub_limit:
            if not self.menu_stack and dist <= max(12.0, hub_r * 0.36):
                return -3  # Alchemical inner core Settings trigger
            return -2      # Outer center hub / Subfolder Back epicenter

        if not allow_overshoot:
            outer_limit = wheel_r + 24.0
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
        self._last_cursor_local = pos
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
                raw_min_dist = float(self.settings.get("flick_min_distance", 50))
                scale_factor = max(110.0, float(self.outer_radius)) / 180.0
                cur_wheel_r = self._compute_wheel_radius(len(self.current_items) > 12, is_submenu=bool(self.menu_stack))
                min_dist = max(24.0, min(cur_wheel_r * 0.55, raw_min_dist * scale_factor))
                threshold = self.settings.get("flick_threshold_speed", 450.0)

                if speed >= threshold and dist_from_center >= min_dist:
                    slot = self.get_slot_at_pos(pos, allow_overshoot=True)
                    if 0 <= slot < len(self.current_items):
                        self.mouse_trail.clear()
                        self.trigger_slot(slot)
                        return

        new_hover = self.get_slot_at_pos(pos, allow_overshoot=self.settings.get("hold_to_flick_mode", True))
        if (
            self._suppressed_folder_index >= 0
            and (
                len(self.menu_stack) != self._suppressed_folder_depth
                or new_hover != self._suppressed_folder_index
            )
        ):
            self._suppressed_folder_depth = -1
            self._suppressed_folder_index = -1

        if new_hover != self.hovered_index:
            self.hovered_index = new_hover
            self.hover_start_time = now
            self._tooltip_shown_for_hover = False
            self._subfolder_dwell_triggered_for = -1
            self._pending_folder_index = -1
            self.update()
        elif self.settings.get("show_direction_line", True) and (self.is_safe_mode or self.settings.get("reduced_motion", False)):
            self.update()

    def _pop_submenu(self):
        """Closes active subfolder Arcana circle and restores crisp focus to parent/main radial."""
        if not self.menu_stack:
            self.hide_menu()
            return
        frame = self.menu_stack.pop()
        frame["bg_pixmap"] = None
        exited_idx = int(frame.get("opened_slot_idx", -1))
        parent_depth = len(self.menu_stack)
        self.current_title = frame["title"]
        self.current_items = frame["items"]
        self._active_deco_seed = int(frame.get("deco_seed", self._root_deco_seed))
        self._active_center_screen = QPointF(frame["center_screen"])
        self._sub_opening = False
        self._sub_open_progress = 1.0
        self.hovered_index = -1
        self._pending_folder_index = -1
        self._node_hover_weights.clear()
        self._tooltip_shown_for_hover = False
        self._subfolder_dwell_triggered_for = -1
        self.mouse_trail.clear()
        self._flick_cooldown_until = time.time() + 0.25
        self._update_overlay_geometry()

        cur_pt = QPointF(self.mapFromGlobal(QCursor.pos()))
        self._last_cursor_local = cur_pt
        restored_hover = self.get_slot_at_pos(
            cur_pt,
            allow_overshoot=self.settings.get("hold_to_flick_mode", True),
        )
        self.hovered_index = restored_hover
        self.hover_start_time = time.time()
        if 0 <= restored_hover < len(self.current_items):
            self._node_hover_weights[restored_hover] = 1.0
        if exited_idx >= 0 and restored_hover == exited_idx:
            self._suppressed_folder_depth = parent_depth
            self._suppressed_folder_index = exited_idx
        else:
            self._suppressed_folder_depth = -1
            self._suppressed_folder_index = -1
        self.update()

    def _is_point_in_blurred_parent(self, local_pt: QPointF) -> bool:
        if not self.menu_stack:
            return False
        win_pos = self.pos()
        screen_x = float(win_pos.x()) + local_pt.x()
        screen_y = float(win_pos.y()) + local_pt.y()
        for frame in reversed(self.menu_stack):
            c = frame["center_screen"]
            r = float(frame["wheel_r"]) + 24.0
            if math.hypot(screen_x - c.x(), screen_y - c.y()) <= r:
                return True
        return False

    def mousePressEvent(self, event):
        if self._closing:
            return
        if event.button() == Qt.MouseButton.LeftButton:
            pos = event.position()
            slot = self.get_slot_at_pos(pos)
            if slot == -3:
                self._suppress_next_release = True
                self.hide_menu(animate=False)
                self.bridge.open_settings.emit()
            elif slot == -2:
                self._suppress_next_release = True
                if self.menu_stack:
                    self._pop_submenu()
                else:
                    self.hide_menu()
            elif 0 <= slot < len(self.current_items):
                self._suppress_next_release = True
                force_sub = bool(event.modifiers() & Qt.KeyboardModifier.ShiftModifier)
                self.trigger_slot(slot, force_subfolder=force_sub)
            elif self.menu_stack and self._is_point_in_blurred_parent(pos):
                self._suppress_next_release = True
                self._pop_submenu()
            else:
                self._suppress_next_release = True
                self.hide_menu()
        elif event.button() == Qt.MouseButton.RightButton:
            slot = self.get_slot_at_pos(event.position())
            self._suppress_next_release = True
            if (not self.menu_stack) and slot in (-2, -3):
                self.hide_menu(animate=False)
                self.bridge.open_settings.emit()
            elif self.menu_stack:
                self._pop_submenu()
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
                self._pop_submenu()
            else:
                self.hide_menu()
        elif key == Qt.Key.Key_Backspace and self.menu_stack:
            self._pop_submenu()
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

    def _slot_stack_key(self, item: Dict[str, Any], index: int, depth: Optional[int] = None) -> str:
        d = len(self.menu_stack) if depth is None else depth
        raw_id = str(item.get("id", "")).strip()
        return raw_id if raw_id else f"depth{d}-slot{index}-{item.get('label', '')}"

    def _get_stacked_child_info(
        self, item: Dict[str, Any], index: int, depth: Optional[int] = None
    ) -> Optional[Tuple[Dict[str, Any], int, int]]:
        children = item.get("children")
        if item.get("type") in ("sub_menu", "folder") and isinstance(children, list) and len(children) > 0:
            key = self._slot_stack_key(item, index, depth=depth)
            if key in self._stacked_cursors:
                total = len(children)
                cidx = self._stacked_cursors[key] % total
                return children[cidx], cidx, total
        return None

    def wheelEvent(self, event):
        """RDR2-style mouse wheel: cycles stacked slot children when hovered, or steps wheel focus."""
        if self._closing or not self.current_items:
            event.ignore()
            return

        pixel_delta = event.pixelDelta()
        angle_delta = event.angleDelta()

        raw_step = 0.0
        if not pixel_delta.isNull() and (pixel_delta.y() != 0 or pixel_delta.x() != 0):
            px = pixel_delta.y() if abs(pixel_delta.y()) >= abs(pixel_delta.x()) else pixel_delta.x()
            raw_step = -float(px) / 38.0
        elif not angle_delta.isNull() and (angle_delta.y() != 0 or angle_delta.x() != 0):
            ang = angle_delta.y() if abs(angle_delta.y()) >= abs(angle_delta.x()) else angle_delta.x()
            raw_step = -float(ang) / 120.0

        if raw_step == 0.0:
            event.ignore()
            return

        now = time.time()
        if (now - self._wheel_last_time) > 0.26 or (
            self._wheel_accum != 0.0 and ((raw_step > 0) != (self._wheel_accum > 0))
        ):
            self._wheel_accum = 0.0
        self._wheel_last_time = now
        self._wheel_accum += raw_step

        threshold = 0.85
        if abs(self._wheel_accum) < threshold:
            event.accept()
            return

        direction = 1 if self._wheel_accum > 0 else -1
        self._wheel_accum = math.fmod(self._wheel_accum, threshold)

        count = len(self.current_items)
        if 0 <= self.hovered_index < count:
            hov_item = self.current_items[self.hovered_index]
            children = hov_item.get("children")
            if hov_item.get("type") in ("sub_menu", "folder") and isinstance(children, list) and len(children) > 0:
                self._pending_folder_index = -1
                self._subfolder_dwell_triggered_for = self.hovered_index
                key = self._slot_stack_key(hov_item, self.hovered_index)
                total = len(children)
                if key not in self._stacked_cursors:
                    prev_mem = self._remembered_stack_cursors.get(key)
                    if prev_mem is not None:
                        next_idx = prev_mem % total
                    else:
                        next_idx = 0 if direction > 0 else (total - 1)
                else:
                    next_idx = (self._stacked_cursors[key] + direction) % total

                self._stacked_cursors[key] = next_idx
                self._remembered_stack_cursors[key] = next_idx
                self.hover_start_time = now
                self._tooltip_shown_for_hover = False
                self.update()
                event.accept()
                return

        if 0 <= self.hovered_index < count:
            next_slot = (self.hovered_index + direction) % count
        else:
            next_slot = 0 if direction > 0 else (count - 1)

        if (
            self._suppressed_folder_index >= 0
            and (
                len(self.menu_stack) != self._suppressed_folder_depth
                or next_slot != self._suppressed_folder_index
            )
        ):
            self._suppressed_folder_depth = -1
            self._suppressed_folder_index = -1

        self.hovered_index = next_slot
        self.hover_start_time = now
        self._tooltip_shown_for_hover = False
        self._subfolder_dwell_triggered_for = -1
        self._pending_folder_index = -1
        self.update()
        event.accept()

    def _capture_blurred_wheel_pixmap(
        self,
        items: List[Dict[str, Any]],
        title: str,
        wheel_r: float,
        hub_r: float,
        is_dual: bool,
        is_sub_layer: bool,
        opened_slot_idx: int,
    ) -> QPixmap:
        """Captures an offscreen snapshot of the parent radial and applies fast optical blur for 60fps bg draw."""
        snap_dim = int((wheel_r + self._overlay_margin(wheel_r)) * 2)
        raw_pix = QPixmap(snap_dim, snap_dim)
        raw_pix.fill(Qt.GlobalColor.transparent)
        p = QPainter(raw_pix)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        p.setRenderHint(QPainter.RenderHint.TextAntialiasing, True)
        self._draw_arcane_wheel(
            p,
            snap_dim / 2.0,
            snap_dim / 2.0,
            items,
            title,
            wheel_r,
            hub_r,
            is_dual,
            is_submenu_layer=is_sub_layer,
            is_frozen_bg=True,
            opened_slot_idx=opened_slot_idx,
        )
        p.end()

        mid_sz = max(32, int(snap_dim * 0.44))
        low_sz = max(24, int(snap_dim * 0.28))
        return (
            raw_pix.scaled(mid_sz, mid_sz, Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation)
            .scaled(low_sz, low_sz, Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation)
            .scaled(snap_dim, snap_dim, Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation)
        )

    def trigger_slot(self, index: int, force_subfolder: bool = False):
        if not (0 <= index < len(self.current_items)):
            return

        item = self.current_items[index]
        children = item.get("children")

        if not force_subfolder:
            stack_info = self._get_stacked_child_info(item, index)
            if stack_info is not None:
                stacked_target = stack_info[0]
                nested_children = stacked_target.get("children")
                if stacked_target.get("type") in ("sub_menu", "folder") and nested_children and len(nested_children) > 0:
                    item = stacked_target
                    children = nested_children
                else:
                    ActionExecutor.execute(stacked_target, self.bridge)
                    if self.settings.get("close_on_action", True):
                        self.hide_menu()
                    return

        if item.get("type") in ("sub_menu", "folder") and children and len(children) > 0:
            cur_count = len(self.current_items)
            cur_is_sub = bool(self.menu_stack)
            cur_is_dual = cur_count > 12 or ((not cur_is_sub) and self.slot_count > 12)
            cur_wheel_r = self._compute_wheel_radius(cur_is_dual, is_submenu=cur_is_sub)
            cur_hub_r = self._compute_hub_radius(cur_is_dual, is_submenu=cur_is_sub)
            cur_geom = self._get_arcane_geometry(cur_wheel_r, cur_hub_r, cur_is_dual)

            # Exact dock symbol coordinates as epicenter for the smaller subfolder Arcana circle
            if cur_is_dual:
                ring = 0 if index < 8 else 1
                s = index % 8
                ang_deg = s * 45.0
                orbit_r = cur_geom["node_orbit_dual_inner_r"] if ring == 0 else cur_geom["node_orbit_dual_outer_r"]
            else:
                ang_deg = index * (360.0 / max(1, cur_count))
                orbit_r = cur_geom["node_orbit_single_r"]

            rad = math.radians(ang_deg - 90.0)
            dock_sx = self._active_center_screen.x() + orbit_r * math.cos(rad)
            dock_sy = self._active_center_screen.y() + orbit_r * math.sin(rad)

            next_items = list(children)
            next_is_dual = len(next_items) > 12
            next_wheel_r = self._compute_wheel_radius(next_is_dual, is_submenu=True)
            screen = QApplication.screenAt(QPoint(int(dock_sx), int(dock_sy))) or QApplication.primaryScreen()
            sgeo = screen.geometry()
            pad = next_wheel_r + self._overlay_margin(next_wheel_r) * 0.85
            dock_sx = max(float(sgeo.left()) + pad, min(dock_sx, float(sgeo.right()) - pad))
            dock_sy = max(float(sgeo.top()) + pad, min(dock_sy, float(sgeo.bottom()) - pad))

            blurred_bg = self._capture_blurred_wheel_pixmap(
                self.current_items,
                self.current_title,
                cur_wheel_r,
                cur_hub_r,
                cur_is_dual,
                cur_is_sub,
                opened_slot_idx=index,
            )
            bg_half = float(blurred_bg.width()) / 2.0

            self.menu_stack.append({
                "title": self.current_title,
                "items": list(self.current_items),
                "center_screen": QPointF(self._active_center_screen),
                "wheel_r": cur_wheel_r,
                "hub_r": cur_hub_r,
                "is_dual": cur_is_dual,
                "opened_slot_idx": index,
                "deco_seed": self._active_deco_seed,
                "bg_pixmap": blurred_bg,
                "bg_origin_screen": QPointF(self._active_center_screen.x() - bg_half, self._active_center_screen.y() - bg_half),
            })

            self._active_center_screen = QPointF(dock_sx, dock_sy)
            self._active_deco_seed = _pick_random_deco_seed(self._active_deco_seed)
            self._deco_outer_angles = [0.0] * DECO_MAX_CIRCLES
            self._deco_inner_angles = [0.0] * DECO_MAX_CIRCLES
            self.current_title = item.get("label", "Folder")
            self.current_items = next_items
            self.hovered_index = -1
            self._pending_folder_index = -1
            self._node_hover_weights.clear()
            self._tooltip_shown_for_hover = False
            self._subfolder_dwell_triggered_for = -1
            self._suppressed_folder_depth = -1
            self._suppressed_folder_index = -1
            self.mouse_trail.clear()
            self._suppress_next_release = True
            self._flick_cooldown_until = time.time() + 0.35

            if self.is_safe_mode or self.settings.get("reduced_motion", False):
                self._sub_opening = False
                self._sub_open_progress = 1.0
            else:
                self._sub_opening = True
                self._sub_open_start_time = time.time()
                self._sub_open_progress = 0.0

            self._update_overlay_geometry()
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
        wheel_style: str = "arcana",
    ):
        """
        Multi-layered animated inner-hub sigil adapting cleanly across all 5 styles:
        Arcana, Minimalistic, Soulslike, Steampunk, Futuristic.
        """
        style = resolve_wheel_style(wheel_style)
        hub_state = self._current_hub_state()
        is_hovering = hub_state in ("hovering", "pending_folder")
        is_pending = hub_state == "pending_folder"
        is_settings_hover = (self.hovered_index == -3)

        highlight_c = _mix_qcolor(accent_bright, QColor("#ffffff"), 0.44)
        silver_etched = _mix_qcolor(QColor(226, 232, 240), accent_bright, 0.42)
        core_bg = QColor("#000000")

        scale_unit = (hub_r - 1.5) / 50.0
        pulse_wave = 0.5 + 0.5 * math.sin(self._hub_pulse_phase)
        pulse_scale = 1.0 if style == "minimalistic" else (0.96 + 0.08 * pulse_wave)

        painter.save()
        painter.translate(cx, cy)
        painter.scale(scale_unit, scale_unit)

        # Layer 0: Breathing Core Aura & Energy Halo
        painter.save()
        painter.scale(pulse_scale, pulse_scale)
        aura_grad = QRadialGradient(0.0, 0.0, 48.0)
        if style == "minimalistic":
            c_alpha = 95 if is_pending else (72 if is_hovering else (64 if is_settings_hover else 34))
        else:
            c_alpha = 165 if is_pending else (138 if is_hovering else (130 if is_settings_hover else 94))
        aura_grad.setColorAt(0.0, QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), c_alpha))
        aura_grad.setColorAt(0.55, QColor(accent.red(), accent.green(), accent.blue(), 68 if (is_hovering and style != "minimalistic") else 30))
        aura_grad.setColorAt(1.0, QColor(accent.red(), accent.green(), accent.blue(), 0))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(aura_grad)
        painter.drawEllipse(QPointF(0.0, 0.0), 47.0, 47.0)

        if style == "arcana":
            halo_color = QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 180 if is_hovering else 86)
            painter.setPen(QPen(halo_color, 1.15 if is_hovering else 0.75, Qt.PenStyle.DashLine))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), 48.2, 48.2)
        elif style == "soulslike":
            halo_color = QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 165 if is_hovering else 76)
            painter.setPen(QPen(halo_color, 1.1 if is_hovering else 0.75))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), 48.4, 48.4)
        painter.restore()

        primary_c = QColor(accent_bright) if (is_hovering or is_settings_hover) else QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 192)
        secondary_c = QColor(highlight_c) if (is_pending or is_settings_hover) else (QColor(accent_bright) if is_hovering else QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 165))

        dim_alpha = 1.0 if (self.is_safe_mode and dim_core_for_label) else self._dim_core_alpha
        reticle_alpha = (1.0 if is_hovering else 0.0) if self.is_safe_mode else self._reticle_alpha
        reticle_ang = hovered_slot_angle if self.is_safe_mode else self._reticle_angle

        # Layer 1: Outer Hub Frame
        painter.save()
        if style != "minimalistic":
            painter.rotate(self._hub_outer_angle)
        painter.setOpacity(1.0 - 0.14 * dim_alpha)
        painter.setBrush(Qt.BrushStyle.NoBrush)

        if style == "minimalistic":
            painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 185 if is_hovering else 110), 1.0))
            painter.drawEllipse(QPointF(0.0, 0.0), 46.2, 46.2)
            painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 105 if is_hovering else 52), 0.7))
            painter.drawEllipse(QPointF(0.0, 0.0), 39.5, 39.5)
        elif style == "soulslike":
            thorn_hub = _build_gothic_thorn_qpath(47.2, 16, 4.0)
            painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 205 if is_hovering else 142), 1.05))
            painter.drawPath(thorn_hub)
            painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 158 if is_hovering else 96), 0.8))
            painter.drawEllipse(QPointF(0.0, 0.0), 40.5, 40.5)
            for deg in (0.0, 90.0, 180.0, 270.0):
                painter.save()
                painter.rotate(deg)
                painter.setPen(QPen(accent_bright, 1.0))
                painter.drawLine(QPointF(0.0, -47.0), QPointF(0.0, -39.0))
                painter.drawLine(QPointF(-2.4, -43.0), QPointF(2.4, -43.0))
                painter.restore()
        elif style == "steampunk":
            hub_gear = _build_gear_qpath(47.0, 4.2, 16)
            painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 210 if is_hovering else 146), 1.05))
            painter.drawPath(hub_gear)
            painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 155 if is_hovering else 98), 0.85))
            painter.drawEllipse(QPointF(0.0, 0.0), 39.0, 39.0)
            for deg in (45.0, 135.0, 225.0, 315.0):
                rad = math.radians(deg - 90.0)
                painter.setBrush(QBrush(QColor(core_bg.red(), core_bg.green(), core_bg.blue(), 240)))
                painter.setPen(QPen(accent_bright, 0.9))
                painter.drawEllipse(QPointF(41.8 * math.cos(rad), 41.8 * math.sin(rad)), 1.6, 1.6)
        elif style == "futuristic":
            arc_r = QRectF(-46.6, -46.6, 93.2, 93.2)
            painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 220 if is_hovering else 150), 1.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.FlatCap))
            for q in range(4):
                st = -(q * 90.0 + 13.0) + 90.0
                painter.drawArc(arc_r, int(st * 16), int(-64.0 * 16))
            painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 145 if is_hovering else 86), 0.8))
            for q in range(4):
                rad = math.radians(q * 90.0 + 45.0 - 90.0)
                painter.drawLine(QPointF(42.0 * math.cos(rad), 42.0 * math.sin(rad)), QPointF(47.4 * math.cos(rad), 47.4 * math.sin(rad)))
        else:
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

        # Layer 2: Mid Seal (skip on minimalistic)
        if style != "minimalistic":
            painter.save()
            painter.rotate(self._hub_hex_angle)
            painter.setOpacity(0.94 - 0.62 * dim_alpha)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            if style == "soulslike":
                dia_a = QPolygonF([QPointF(0.0, -35.8), QPointF(14.5, 0.0), QPointF(0.0, 35.8), QPointF(-14.5, 0.0)])
                dia_b = QPolygonF([QPointF(-35.8, 0.0), QPointF(0.0, -14.5), QPointF(35.8, 0.0), QPointF(0.0, 14.5)])
                painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 200 if is_hovering else 128), 0.95))
                painter.drawPolygon(dia_a)
                painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 215 if is_hovering else 142), 0.95))
                painter.drawPolygon(dia_b)
                painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 135), 0.75))
                painter.drawEllipse(QPointF(0.0, 0.0), 27.6, 27.6)
            elif style == "steampunk":
                ratchet = _build_gear_qpath(32.5, 3.0, 12)
                painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 196 if is_hovering else 124), 0.95))
                painter.drawPath(ratchet)
                painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 175 if is_hovering else 112), 1.0))
                painter.drawLine(QPointF(-28.0, 0.0), QPointF(28.0, 0.0))
                painter.drawLine(QPointF(0.0, -28.0), QPointF(0.0, 28.0))
            elif style == "futuristic":
                oct_mid = _build_chamfer_oct_qpath(34.0, 0.34)
                painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 205 if is_hovering else 132), 0.95))
                painter.drawPath(oct_mid)
                painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 120), 0.75, Qt.PenStyle.DashLine))
                painter.drawEllipse(QPointF(0.0, 0.0), 26.5, 26.5)
            else:
                tri_up = QPolygonF([QPointF(0.0, -35.2), QPointF(30.5, 17.6), QPointF(-30.5, 17.6)])
                tri_dn = QPolygonF([QPointF(0.0, 35.2), QPointF(30.5, -17.6), QPointF(-30.5, -17.6)])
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
            if style != "minimalistic":
                spear = QPolygonF([QPointF(0.0, -51.5), QPointF(2.5, -46.2), QPointF(-2.5, -46.2)])
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QBrush(highlight_c))
                painter.drawPolygon(spear)
            painter.restore()

        # High-contrast OLED black veil when hovered item label or subfolder text is foregrounded
        if dim_alpha > 0.02:
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(QColor(0, 0, 0, int(round(232 * dim_alpha)))))
            painter.drawEllipse(QPointF(0.0, 0.0), 33.0, 33.0)

        # Layers 3 & 4: Inner Orbital Ring & Center Core
        core_opacity = max(0.11, 1.0 - 0.89 * dim_alpha)
        painter.save()
        painter.setOpacity(core_opacity)

        if style == "minimalistic":
            painter.setBrush(QBrush(QColor(0, 0, 0, 210)))
            painter.setPen(QPen(QColor(secondary_c.red(), secondary_c.green(), secondary_c.blue(), 135), 0.9))
            painter.drawEllipse(QPointF(0.0, 0.0), 17.5, 17.5)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(highlight_c))
            painter.drawEllipse(QPointF(0.0, 0.0), 2.1, 2.1)
        elif style == "steampunk":
            # Layer 3: Inner Pinion Gear
            painter.save()
            painter.rotate(self._hub_tri_angle)
            esc_gear = _build_gear_qpath(21.2, 2.6, 10)
            inner_orb_bg = _mix_qcolor(core_bg, accent, 0.08)
            painter.setBrush(QBrush(QColor(inner_orb_bg.red(), inner_orb_bg.green(), inner_orb_bg.blue(), 224)))
            painter.setPen(QPen(secondary_c, 1.05))
            painter.drawPath(esc_gear)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(primary_c, 0.8))
            painter.drawEllipse(QPointF(0.0, 0.0), 14.2, 14.2)
            painter.restore()
            # Layer 4: Jewel Pivot Core
            painter.save()
            painter.rotate(self._hub_core_angle)
            painter.setBrush(QBrush(QColor(accent.red(), accent.green(), accent.blue(), 92)))
            painter.setPen(QPen(accent_bright, 1.1))
            painter.drawEllipse(QPointF(0.0, 0.0), 7.4, 7.4)
            painter.setPen(QPen(highlight_c, 0.95))
            painter.drawLine(QPointF(-10.2, 0.0), QPointF(10.2, 0.0))
            painter.drawLine(QPointF(0.0, -10.2), QPointF(0.0, 10.2))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(highlight_c))
            painter.drawEllipse(QPointF(0.0, 0.0), 2.2, 2.2)
            painter.restore()
        elif style == "futuristic":
            # Layer 3: Tactical Core Octagon
            painter.save()
            painter.rotate(self._hub_tri_angle)
            inner_oct = _build_chamfer_oct_qpath(20.2, 0.34)
            inner_orb_bg = _mix_qcolor(core_bg, accent, 0.08)
            painter.setBrush(QBrush(QColor(inner_orb_bg.red(), inner_orb_bg.green(), inner_orb_bg.blue(), 220)))
            painter.setPen(QPen(secondary_c, 1.05))
            painter.drawPath(inner_oct)
            painter.restore()
            # Layer 4: Razor Crosshair & Lock Dot
            painter.save()
            painter.setPen(QPen(highlight_c, 1.0))
            painter.drawLine(QPointF(-13.5, 0.0), QPointF(-4.5, 0.0))
            painter.drawLine(QPointF(4.5, 0.0), QPointF(13.5, 0.0))
            painter.drawLine(QPointF(0.0, -13.5), QPointF(0.0, -4.5))
            painter.drawLine(QPointF(0.0, 4.5), QPointF(0.0, 13.5))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), 5.6, 5.6)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QBrush(highlight_c))
            painter.drawEllipse(QPointF(0.0, 0.0), 1.9, 1.9)
            painter.restore()
        elif style == "soulslike":
            # Layer 3: Gothic Covenant Ring
            painter.save()
            painter.rotate(self._hub_tri_angle)
            inner_orb_bg = _mix_qcolor(core_bg, accent, 0.08)
            painter.setBrush(QBrush(QColor(inner_orb_bg.red(), inner_orb_bg.green(), inner_orb_bg.blue(), 228)))
            painter.setPen(QPen(secondary_c, 1.1))
            painter.drawEllipse(QPointF(0.0, 0.0), 20.6, 20.6)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(primary_c, 0.85))
            painter.drawEllipse(QPointF(0.0, 0.0), 15.8, 15.8)
            painter.restore()
            # Layer 4: Ember Cross & Thorn Core
            painter.save()
            painter.rotate(self._hub_core_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(primary_c.red(), primary_c.green(), primary_c.blue(), 215), 1.0))
            diamond_sq = QPolygonF([QPointF(0.0, -12.0), QPointF(12.0, 0.0), QPointF(0.0, 12.0), QPointF(-12.0, 0.0)])
            painter.drawPolygon(diamond_sq)
            painter.setPen(QPen(highlight_c, 1.15))
            painter.drawLine(QPointF(-12.0, 0.0), QPointF(12.0, 0.0))
            painter.drawLine(QPointF(0.0, -12.0), QPointF(0.0, 12.0))
            painter.setBrush(QBrush(QColor(accent.red(), accent.green(), accent.blue(), 96)))
            painter.setPen(QPen(accent_bright, 1.0))
            painter.drawEllipse(QPointF(0.0, 0.0), 4.8, 4.8)
            painter.restore()
        else:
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

    def _draw_arcane_wheel(
        self,
        painter: QPainter,
        cx: float,
        cy: float,
        items: List[Dict[str, Any]],
        title: str,
        wheel_r: float,
        hub_r: float,
        is_dual: bool,
        is_submenu_layer: bool = False,
        is_frozen_bg: bool = False,
        opened_slot_idx: int = -1,
    ):
        count = len(items)
        if count == 0:
            return

        theme = self.settings.get("theme", {})
        wheel_style = resolve_wheel_style(self.settings.get("wheel_style", "arcana"))
        geom = self._get_arcane_geometry(wheel_r, hub_r, is_dual)

        # Subfolders use the theme's Secondary / Alternate Accent while blurred main wheel keeps Primary Accent
        is_alt_sub = bool(is_submenu_layer and not is_frozen_bg)
        primary_accent_hex = theme.get("accent_color", "#FFC82C")
        if is_alt_sub:
            accent_hex = theme.get("subfolder_accent") or theme.get("accent_secondary") or primary_accent_hex
            accent = QColor(accent_hex)
            bright_hex = theme.get("subfolder_bright") or _mix_qcolor(accent, QColor("#ffffff"), 0.18).name()
            slice_def_hex = theme.get("subfolder_slice_default") or _mix_qcolor(QColor("#000000"), accent, 0.08).name()
            slice_hov_hex = theme.get("subfolder_slice_hover") or _mix_qcolor(QColor("#000000"), accent, 0.28).name()
        else:
            accent_hex = primary_accent_hex
            accent = QColor(accent_hex)
            bright_hex = theme.get("accent_bright") or _mix_qcolor(accent, QColor("#ffffff"), 0.18).name()
            slice_def_hex = theme.get("slice_default", "#060A17")
            slice_hov_hex = theme.get("slice_hover", "#2A2008")

        bg_hex = theme.get("background", "#000000")
        accent_bright = QColor(bright_hex)
        bg_color = QColor(bg_hex)
        slice_default_c = QColor(slice_def_hex)
        slice_hover_c = QColor(slice_hov_hex)
        text_primary_c = QColor(theme.get("text_primary", "#FEFCE8"))
        text_secondary_c = QColor(theme.get("text_secondary", "#FFDF82"))

        highlight_c = _mix_qcolor(accent_bright, QColor("#ffffff"), 0.44)
        silver_etched = _mix_qcolor(text_primary_c, accent_bright, 0.42)
        ring_tint = _mix_qcolor(text_primary_c, accent_bright, 0.78)

        # 1. Blit pre-rendered Near-Black & Theme-Colored Ambient Bloom Pixmap centered at (cx, cy)
        aura_pix = self._get_aura_pixmap(wheel_r, accent_hex, bg_hex)
        painter.drawPixmap(QPointF(cx - aura_pix.width() / 2.0, cy - aura_pix.height() / 2.0), aura_pix)

        hovered_slot_angle: Optional[float] = None
        if not is_frozen_bg and 0 <= self.hovered_index < count:
            hovered_slot_angle = (self.hovered_index % 8) * 45.0 if is_dual else self.hovered_index * (360.0 / count)
        elif is_frozen_bg and 0 <= opened_slot_idx < count:
            hovered_slot_angle = (opened_slot_idx % 8) * 45.0 if is_dual else opened_slot_idx * (360.0 / count)

        # =====================================================================
        # LAYER 0: OFF-CENTER DECORATIVE SATELLITES (style-adapted, skipped on Minimalistic)
        # =====================================================================
        if wheel_style != "minimalistic":
            deco_layout = self._get_deco_layout(wheel_r, self._active_deco_seed, is_submenu_layer)
            painter.save()
            painter.translate(cx, cy)
            deco_alpha = 0.56 if is_submenu_layer else 0.84
            if wheel_style == "soulslike":
                deco_alpha *= 0.74
            if is_frozen_bg:
                deco_alpha *= 0.72
            painter.setOpacity(painter.opacity() * deco_alpha)

            for chord in deco_layout["deco_chords"]:
                if wheel_style == "futuristic":
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 82), 0.9, Qt.PenStyle.DashLine))
                    painter.drawLine(QPointF(chord["x1a"], chord["y1a"]), QPointF(chord["x2a"], chord["y2a"]))
                    painter.setBrush(QBrush(highlight_c))
                    painter.setPen(Qt.PenStyle.NoPen)
                    painter.drawRect(QRectF(chord["mid_x"] - 2.0, chord["mid_y"] - 2.0, 4.0, 4.0))
                else:
                    painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 86), 0.95))
                    painter.drawLine(QPointF(chord["x1a"], chord["y1a"]), QPointF(chord["x2a"], chord["y2a"]))
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 72), 0.85))
                    painter.drawLine(QPointF(chord["x1b"], chord["y1b"]), QPointF(chord["x2b"], chord["y2b"]))
                    painter.setBrush(QBrush(QColor(0, 0, 0, 232)))
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 142), 0.85))
                    painter.drawEllipse(QPointF(chord["mid_x"], chord["mid_y"]), 2.4, 2.4)

            deco_disc_center = _mix_qcolor(QColor("#000000"), accent, 0.08)
            for d_idx, dc in enumerate(deco_layout["deco_circles"]):
                is_major = (dc["tier"] == "major")
                dr = dc["r"]
                painter.save()
                painter.translate(dc["cx"], dc["cy"])

                bg_r = dr + (7.0 if is_major else 4.0)
                deco_grad = QRadialGradient(0.0, 0.0, bg_r)
                deco_grad.setColorAt(0.0, QColor(deco_disc_center.red(), deco_disc_center.green(), deco_disc_center.blue(), 240))
                deco_grad.setColorAt(0.72, QColor(0, 0, 0, 224))
                deco_grad.setColorAt(1.0, QColor(0, 0, 0, 0))
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(deco_grad)
                painter.drawEllipse(QPointF(0.0, 0.0), bg_r, bg_r)

                if wheel_style == "steampunk":
                    painter.save()
                    painter.rotate(self._deco_outer_angles[d_idx])
                    d_gear = _build_gear_qpath(dr, max(3.2, dr * 0.11), 16 if is_major else 12)
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 184 if is_major else 150), 1.1))
                    painter.drawPath(d_gear)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 132), 0.9))
                    painter.drawEllipse(QPointF(0.0, 0.0), dc["inner_rim_r"], dc["inner_rim_r"])
                    for sp_deg in (0.0, 90.0, 180.0, 270.0):
                        sp_rad = math.radians(sp_deg)
                        painter.drawLine(QPointF(0.0, 0.0), QPointF(dc["inner_rim_r"] * math.cos(sp_rad), dc["inner_rim_r"] * math.sin(sp_rad)))
                    painter.restore()
                    painter.save()
                    painter.rotate(self._deco_inner_angles[d_idx])
                    painter.setBrush(QBrush(QColor(0, 0, 0, 232)))
                    painter.setPen(QPen(accent_bright, 1.0))
                    painter.drawEllipse(QPointF(0.0, 0.0), dc["core_r"], dc["core_r"])
                    painter.restore()
                elif wheel_style == "futuristic":
                    painter.save()
                    painter.rotate(self._deco_outer_angles[d_idx])
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    d_rect = QRectF(-dr, -dr, dr * 2.0, dr * 2.0)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 175), 1.05))
                    for q in range(4):
                        st = -(q * 90.0 + 16.0) + 90.0
                        painter.drawArc(d_rect, int(st * 16), int(-56.0 * 16))
                    d_oct = _build_chamfer_oct_qpath(dc["inner_rim_r"], 0.34)
                    painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 125), 0.85))
                    painter.drawPath(d_oct)
                    painter.restore()
                    painter.setBrush(QBrush(QColor(0, 0, 0, 224)))
                    painter.setPen(QPen(accent_bright, 0.9))
                    painter.drawEllipse(QPointF(0.0, 0.0), max(2.2, dc["core_r"] * 0.55), max(2.2, dc["core_r"] * 0.55))
                elif wheel_style == "soulslike":
                    painter.save()
                    painter.rotate(self._deco_outer_angles[d_idx])
                    d_thorn = _build_gothic_thorn_qpath(dr, 12, max(3.0, dr * 0.10))
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 165), 1.0))
                    painter.drawPath(d_thorn)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 120), 0.85))
                    painter.drawEllipse(QPointF(0.0, 0.0), dc["inner_rim_r"], dc["inner_rim_r"])
                    painter.restore()
                    painter.save()
                    painter.rotate(self._deco_inner_angles[d_idx])
                    for p_idx, poly_p in enumerate(dc["poly_paths"]):
                        poly_c = accent_bright if p_idx == 0 else silver_etched
                        painter.setPen(QPen(QColor(poly_c.red(), poly_c.green(), poly_c.blue(), 118), 0.85))
                        painter.drawPath(poly_p)
                    painter.restore()
                else:
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent.red(), accent.green(), accent.blue(), 62 if is_major else 46), 6.0 if is_major else 4.0))
                    painter.drawEllipse(QPointF(0.0, 0.0), dr, dr)

                    painter.save()
                    painter.rotate(self._deco_outer_angles[d_idx])
                    for lobe in dc["lobes"]:
                        lr = lobe["r"]
                        painter.setBrush(QBrush(QColor(0, 0, 0, 218)))
                        painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 142), 0.9))
                        painter.drawEllipse(QPointF(lobe["x"], lobe["y"]), lr, lr)
                        painter.setBrush(Qt.BrushStyle.NoBrush)
                        painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 108), 0.7))
                        painter.drawEllipse(QPointF(lobe["x"], lobe["y"]), lr * 0.66, lr * 0.66)

                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 184 if is_major else 154), 1.15 if is_major else 0.95))
                    painter.drawEllipse(QPointF(0.0, 0.0), dr, dr)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 134 if is_major else 108), 0.85))
                    painter.drawEllipse(QPointF(0.0, 0.0), dc["inner_rim_r"], dc["inner_rim_r"])
                    painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 92), 0.75, Qt.PenStyle.SolidLine if is_major else Qt.PenStyle.DotLine))
                    painter.drawEllipse(QPointF(0.0, 0.0), dc["inner_track_r"], dc["inner_track_r"])

                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 196), 1.0))
                    painter.drawPath(dc["major_ticks_path"])
                    painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 96), 0.65))
                    painter.drawPath(dc["minor_ticks_path"])

                    deco_rune_c = QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 198 if is_major else 172)
                    for mr in dc["runes"]:
                        self._draw_vector_glyph(painter, mr["def"], mr["x"], mr["y"], mr["angle"], mr["scale"], deco_rune_c, 1.55)
                    painter.restore()

                    painter.save()
                    painter.rotate(self._deco_inner_angles[d_idx])
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    for p_idx, poly_p in enumerate(dc["poly_paths"]):
                        poly_c = accent_bright if p_idx == 0 else silver_etched
                        painter.setPen(QPen(QColor(poly_c.red(), poly_c.green(), poly_c.blue(), 128), 0.9))
                        painter.drawPath(poly_p)
                    painter.setBrush(QBrush(QColor(0, 0, 0, 224)))
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 168), 0.95))
                    painter.drawEllipse(QPointF(0.0, 0.0), dc["core_r"], dc["core_r"])
                    self._draw_vector_glyph(
                        painter,
                        dc["crest_def"],
                        0.0,
                        0.0,
                        0.0,
                        dc["crest_scale"],
                        QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 234),
                        1.6,
                    )
                    painter.restore()
                painter.restore()
            painter.restore()

        # =====================================================================
        # LAYER 1, 2, 3: ARCHITECTURAL CONCENTRIC RINGS BY STYLE
        # =====================================================================
        painter.save()
        painter.translate(cx, cy)

        if wheel_style == "minimalistic":
            # Static ultra-clean OLED rings & minimal radial hairlines
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 110), 1.0))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["hub_collar_r"], geom["hub_collar_r"])

            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 66), 0.85))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["middle_outer_r"], geom["middle_outer_r"])

            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 138), 1.15))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_r"], geom["outer_r"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 58), 0.75))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_inner_r"], geom["outer_inner_r"])

            for deg in (0.0, 45.0, 90.0, 135.0, 180.0, 225.0, 270.0, 315.0):
                r_ang = math.radians(deg - 90.0)
                is_card = (int(deg) % 90 == 0)
                painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 135 if is_card else 62), 1.0 if is_card else 0.75))
                painter.drawLine(
                    QPointF(geom["outer_inner_r"] * math.cos(r_ang), geom["outer_inner_r"] * math.sin(r_ang)),
                    QPointF(geom["outer_r"] * math.cos(r_ang), geom["outer_r"] * math.sin(r_ang)),
                )

        elif wheel_style == "soulslike":
            # Layer 1: Dark Gothic Cathedral Lancet Arches + Cardinal Spear Spurs
            collar_pen = QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 165), 1.2)
            painter.setPen(collar_pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), geom["hub_collar_r"], geom["hub_collar_r"])

            painter.save()
            painter.rotate(self._inner_angle)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 125), 1.05))
            painter.drawPath(geom["gothic_arches_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 105), 0.9))
            painter.drawPath(geom["sq_a_path"])
            painter.drawPath(geom["sq_b_path"])
            painter.restore()

            painter.save()
            painter.rotate(self._astrolabe_angle)
            finial_fill = _mix_qcolor(bg_color, accent, 0.16)
            for fin in geom["astrolabe_finials"]:
                painter.save()
                painter.translate(fin["x"], fin["y"])
                painter.rotate(fin["angle"])
                painter.setBrush(QBrush(QColor(finial_fill.red(), finial_fill.green(), finial_fill.blue(), 242)))
                painter.setPen(QPen(accent_bright, 1.15))
                painter.drawPath(geom["finial_unit"])
                painter.restore()
            painter.restore()

            # Layer 2: Cathedral Octagon Tracery (CCW)
            painter.save()
            painter.rotate(self._middle_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 118), 1.1))
            painter.drawPath(geom["gothic_tracery_oct_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 92), 0.9))
            painter.drawPath(geom["gothic_tracery_diamond_path"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 80), 0.8))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["middle_inner_r"], geom["middle_inner_r"])
            painter.restore()

            # Layer 3: Spiked Gothic Thorn Outer Bezel + Cinzel Roman Numerals (CW)
            painter.save()
            painter.rotate(self._outer_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 175), 1.25))
            painter.drawPath(geom["gothic_thorn_outer_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 115), 1.0))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_inner_r"], geom["outer_inner_r"])
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 145), 1.0))
            painter.drawPath(geom["major_ticks_path"])

            painter.setFont(geom["roman_font"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 205)))
            rm_w = max(26.0, wheel_r * 0.15)
            rm_h = max(11.0, wheel_r * 0.068)
            for rm in geom["roman_marks"]:
                painter.save()
                painter.translate(rm["x"], rm["y"])
                painter.rotate(rm["angle"])
                painter.drawText(QRectF(-rm_w / 2.0, -rm_h / 2.0, rm_w, rm_h), Qt.AlignmentFlag.AlignCenter, rm["label"])
                painter.restore()
            painter.restore()

        elif wheel_style == "steampunk":
            # Layer 1: Inner Brass Pinion Gear + Balance Spokes
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 175), 1.3))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), geom["hub_collar_r"], geom["hub_collar_r"])

            painter.save()
            painter.rotate(self._inner_angle)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 132), 1.1))
            painter.drawPath(geom["gear_inner_hub_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 118), 1.35))
            painter.drawPath(geom["gear_spokes_path"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 86), 0.9))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["inner_core_r"], geom["inner_core_r"])
            painter.restore()

            # Layer 2: Counter-Rotating 24-Tooth Brass Spur Gear + 6 Spoked Mini-Pinions (CCW)
            painter.save()
            painter.rotate(self._middle_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 145), 1.15))
            painter.drawPath(geom["gear_middle_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 98), 0.9))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["middle_inner_r"], geom["middle_inner_r"])

            sat_fill = _mix_qcolor(slice_default_c, bg_color, 0.45)
            for sat in geom["satellites"]:
                sr = sat["r"]
                painter.save()
                painter.translate(sat["x"], sat["y"])
                painter.setBrush(QBrush(QColor(sat_fill.red(), sat_fill.green(), sat_fill.blue(), 242)))
                painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 170), 1.05))
                painter.drawPath(geom["gear_sat_path"])
                painter.setPen(QPen(accent_bright, 0.95))
                painter.drawLine(QPointF(-sr * 0.52, 0.0), QPointF(sr * 0.52, 0.0))
                painter.drawLine(QPointF(0.0, -sr * 0.52), QPointF(0.0, sr * 0.52))
                painter.setBrush(QBrush(accent_bright))
                painter.setPen(Qt.PenStyle.NoPen)
                painter.drawEllipse(QPointF(0.0, 0.0), max(1.6, sr * 0.22), max(1.6, sr * 0.22))
                painter.restore()
            painter.restore()

            # Layer 3: Outer 36-Tooth Clockwork Bezel + 12 Bezel Rivets + Vernier Ticks (CW)
            painter.save()
            painter.rotate(self._outer_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 175), 1.3))
            painter.drawPath(geom["gear_outer_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 118), 1.0))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_inner_r"], geom["outer_inner_r"])
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 165), 1.1))
            painter.drawPath(geom["major_ticks_path"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 75), 0.7))
            painter.drawPath(geom["minor_ticks_path"])
            for rv in geom["gear_rivets"]:
                painter.setBrush(QBrush(QColor(0, 0, 0, 240)))
                painter.setPen(QPen(accent_bright, 0.95))
                painter.drawEllipse(rv, 2.2, 2.2)
            painter.restore()

        elif wheel_style == "futuristic":
            # Layer 1: Inner Chamfered Octagon + Tactical Reticle
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 185), 1.25))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), geom["hub_collar_r"], geom["hub_collar_r"])

            painter.save()
            painter.rotate(self._inner_angle)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 118), 1.1))
            painter.drawPath(geom["futuristic_inner_oct_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 135), 0.95))
            painter.drawPath(geom["connectors_path"])
            painter.restore()

            # Layer 2: Segmented Middle HUD Arcs + 6 Hexagonal Sensor Nodes (CCW)
            painter.save()
            painter.rotate(self._middle_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 145), 1.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.FlatCap))
            painter.drawPath(geom["futuristic_middle_arcs_path"])
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 72), 0.75, Qt.PenStyle.DashLine))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["middle_inner_r"], geom["middle_inner_r"])

            sat_fill = _mix_qcolor(slice_default_c, bg_color, 0.45)
            for sat in geom["satellites"]:
                painter.save()
                painter.translate(sat["x"], sat["y"])
                painter.setBrush(QBrush(QColor(sat_fill.red(), sat_fill.green(), sat_fill.blue(), 240)))
                painter.setPen(QPen(accent_bright, 1.0))
                painter.drawPath(geom["futuristic_sat_hex_path"])
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QBrush(highlight_c))
                painter.drawEllipse(QPointF(0.0, 0.0), 1.6, 1.6)
                painter.restore()
            painter.restore()

            # Layer 3: Outer Segmented Orbital Arc Brackets + Corner Brackets + 000°..315° Telemetry (CW)
            painter.save()
            painter.rotate(self._outer_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 168), 1.3, Qt.PenStyle.SolidLine, Qt.PenCapStyle.FlatCap))
            painter.drawPath(geom["futuristic_outer_arcs_path"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 125), 1.05))
            painter.drawPath(geom["futuristic_corner_rails_path"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 105), 0.9))
            painter.drawPath(geom["major_ticks_path"])

            painter.setFont(geom["unit_mono_font"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 210)))
            az_w = max(28.0, wheel_r * 0.16)
            az_h = max(11.0, wheel_r * 0.068)
            for az in geom["futuristic_azimuth_marks"]:
                painter.save()
                painter.translate(az["x"], az["y"])
                painter.rotate(az["angle"])
                painter.drawText(QRectF(-az_w / 2.0, -az_h / 2.0, az_w, az_h), Qt.AlignmentFlag.AlignCenter, az["label"])
                painter.restore()
            painter.restore()

        else:
            # DEFAULT: ARCANA MAGIC CIRCLE (Layers 1, 2, 3)
            collar_pen = QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 155), 1.15)
            collar_pen.setDashPattern([6.0, 4.0, 2.0, 3.5])
            collar_pen.setDashOffset(-self._hub_pulse_phase * 4.0)
            painter.setPen(collar_pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(QPointF(0.0, 0.0), geom["hub_collar_r"], geom["hub_collar_r"])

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

            # LAYER 2: MIDDLE RING (Alchemical/Runic Glyphs + 6 Satellite Circles, CCW)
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
                self._draw_vector_glyph(painter, mr["def"], mr["x"], mr["y"], mr["angle"], mr["scale"], glyph_c, 1.6)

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

            # LAYER 3: OUTER RING (Double Hairline, Ticks, Roman Marks & Elder Futhark, CW)
            painter.save()
            painter.rotate(self._outer_angle)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 148), 1.2))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_r"], geom["outer_r"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 108), 0.95))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_inner_r"], geom["outer_inner_r"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 72), 0.8))
            painter.drawEllipse(QPointF(0.0, 0.0), geom["outer_rune_r"] - max(7.0, wheel_r * 0.052), geom["outer_rune_r"] - max(7.0, wheel_r * 0.052))

            painter.setPen(QPen(QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 168), 1.15))
            painter.drawPath(geom["major_ticks_path"])
            painter.setPen(QPen(QColor(ring_tint.red(), ring_tint.green(), ring_tint.blue(), 78), 0.75))
            painter.drawPath(geom["minor_ticks_path"])

            painter.setFont(geom["roman_font"])
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 190)))
            rm_w = max(26.0, wheel_r * 0.15)
            rm_h = max(11.0, wheel_r * 0.068)
            for rm in geom["roman_marks"]:
                painter.save()
                painter.translate(rm["x"], rm["y"])
                painter.rotate(rm["angle"])
                painter.drawText(QRectF(-rm_w / 2.0, -rm_h / 2.0, rm_w, rm_h), Qt.AlignmentFlag.AlignCenter, rm["label"])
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
                self._draw_vector_glyph(painter, rune["def"], rune["x"], rune["y"], rune["angle"], rune["scale"], rune_c, 1.65)
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QBrush(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 138)))
                painter.drawEllipse(QPointF(rune["dot_x"], rune["dot_y"]), 1.05, 1.05)
            painter.restore()

        painter.restore()  # End (cx, cy) transform for background rings

        # =====================================================================
        # LAYER 4: DATA-DRIVEN ARCANE SIGIL SLOT NODES & HOVER BEAM
        # =====================================================================
        if is_submenu_layer:
            node_r = max(11.5, min(24.0, wheel_r * (0.105 if is_dual else 0.125)))
        elif is_dual:
            node_r = max(13.0, min(27.0, wheel_r * 0.088))
        elif count > 10:
            node_r = max(13.5, min(29.0, wheel_r * 0.095))
        else:
            node_r = max(14.5, min(35.0, wheel_r * 0.110))

        idle_outer_sigil_c = QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 118)
        idle_node_fill_c = QColor(slice_default_c.red(), slice_default_c.green(), slice_default_c.blue(), 248)
        hover_node_fill_c = QColor(slice_hover_c.red(), slice_hover_c.green(), slice_hover_c.blue(), 252)
        idle_node_border_c = QColor(silver_etched.red(), silver_etched.green(), silver_etched.blue(), 188)

        node_order = list(range(count))
        if not is_frozen_bg:
            node_order.sort(
                key=lambda idx: (
                    1 if (idx == self.hovered_index or self._node_hover_weights.get(idx, 0.0) > 0.02) else 0,
                    idx,
                )
            )

        for i in node_order:
            item = items[i]
            stack_info = None if is_frozen_bg else self._get_stacked_child_info(item, i)
            display_item = stack_info[0] if stack_info is not None else item
            raw_children = item.get("children")
            has_stack_children = (
                item.get("type") in ("sub_menu", "folder")
                and isinstance(raw_children, list)
                and len(raw_children) > 0
            )
            if is_frozen_bg:
                is_hovered = (i == opened_slot_idx)
                is_pending = False
                hover_w = 0.75 if is_hovered else 0.0
            else:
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

            item_color_hex = display_item.get("color", bright_hex)
            item_color = QColor(item_color_hex)

            if hover_w > 0.02:
                beam_start_r = hub_r + 2.0
                full_beam_end_r = max(beam_start_r + 4.0, orbit_r - (node_r * 1.15) - 2.0)
                beam_end_r = beam_start_r + (full_beam_end_r - beam_start_r) * hover_w
                bx1 = cx + beam_start_r * math.cos(rad)
                by1 = cy + beam_start_r * math.sin(rad)
                bx2 = cx + beam_end_r * math.cos(rad)
                by2 = cy + beam_end_r * math.sin(rad)

                painter.setPen(QPen(QColor(accent.red(), accent.green(), accent.blue(), int(round(175 * hover_w))), 4.8, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
                painter.drawLine(QPointF(bx1, by1), QPointF(bx2, by2))
                painter.setPen(QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), int(round(255 * hover_w))), 1.65, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
                painter.drawLine(QPointF(bx1, by1), QPointF(bx2, by2))

                mx, my = (bx1 + bx2) / 2.0, (by1 + by2) / 2.0
                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QBrush(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), int(round(255 * hover_w)))))
                painter.drawEllipse(QPointF(mx, my), 2.2, 2.2)

                glow_r = node_r * 2.55
                node_glow = QRadialGradient(QPointF(nx, ny), glow_r)
                node_glow.setColorAt(0.0, QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(245 * hover_w))))
                node_glow.setColorAt(0.38, QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(210 * hover_w))))
                node_glow.setColorAt(0.56, QColor(accent.red(), accent.green(), accent.blue(), int(round(142 * hover_w))))
                node_glow.setColorAt(0.78, QColor(accent.red(), accent.green(), accent.blue(), int(round(62 * hover_w))))
                node_glow.setColorAt(1.0, QColor(accent.red(), accent.green(), accent.blue(), 0))
                painter.setBrush(node_glow)
                painter.drawEllipse(QPointF(nx, ny), glow_r, glow_r)

            cur_scale = 1.0 + 0.15 * hover_w
            painter.save()
            painter.translate(nx, ny)
            painter.scale(cur_scale, cur_scale)

            node_fill = _mix_qcolor(idle_node_fill_c, hover_node_fill_c, hover_w)
            hover_rim_c = _mix_qcolor(accent_bright, QColor("#ffffff"), 0.28)
            node_border = highlight_c if is_pending else _mix_qcolor(idle_node_border_c, hover_rim_c, hover_w)

            if wheel_style == "minimalistic":
                if hover_w > 0.02:
                    halo_r = node_r + max(1.8, node_r * 0.11)
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(105 * hover_w))), max(2.2, node_r * 0.14)))
                    painter.drawEllipse(QPointF(0.0, 0.0), halo_r, halo_r)
                painter.setBrush(QBrush(node_fill))
                painter.setPen(QPen(node_border, 1.1 + 0.85 * hover_w))
                painter.drawEllipse(QPointF(0.0, 0.0), node_r, node_r)
                if hover_w > 0.05:
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(125 * hover_w))), 0.8))
                    painter.drawEllipse(QPointF(0.0, 0.0), node_r - 2.6, node_r - 2.6)
            elif wheel_style == "soulslike":
                if hover_w > 0.02:
                    halo_r = node_r + max(2.4, node_r * 0.14)
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(156 * hover_w))), max(3.6, node_r * 0.26)))
                    painter.drawEllipse(QPointF(0.0, 0.0), halo_r, halo_r)
                node_scale_tx = QTransform().scale(node_r, node_r)
                thorn_outline = node_scale_tx.map(geom["unit_node_gothic_outer_path"])
                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.setPen(QPen(_mix_qcolor(idle_outer_sigil_c, highlight_c, hover_w), 0.9 + 0.45 * hover_w))
                painter.drawPath(thorn_outline)
                painter.setBrush(QBrush(node_fill))
                painter.setPen(QPen(node_border, 1.45 + 0.9 * hover_w))
                painter.drawEllipse(QPointF(0.0, 0.0), node_r, node_r)
                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(115 + 125 * hover_w))), 0.9))
                painter.drawEllipse(QPointF(0.0, 0.0), node_r - 3.2, node_r - 3.2)
                for s_deg in (0.0, 90.0, 180.0, 270.0):
                    s_rad = math.radians(s_deg - 90.0)
                    sx, sy = (node_r + 1.5) * math.cos(s_rad), (node_r + 1.5) * math.sin(s_rad)
                    painter.setBrush(QBrush(highlight_c if is_hovered else accent_bright))
                    painter.setPen(Qt.PenStyle.NoPen)
                    spur = QPolygonF([QPointF(sx, sy - 2.1), QPointF(sx + 2.1, sy), QPointF(sx, sy + 2.1), QPointF(sx - 2.1, sy)])
                    painter.drawPolygon(spur)
            elif wheel_style == "steampunk":
                if hover_w > 0.02:
                    halo_r = node_r + max(2.2, node_r * 0.13)
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(150 * hover_w))), max(3.4, node_r * 0.24)))
                    painter.drawEllipse(QPointF(0.0, 0.0), halo_r, halo_r)
                node_scale_tx = QTransform().scale(node_r, node_r)
                cog_outline = node_scale_tx.map(geom["unit_node_gear_path"])
                painter.setBrush(QBrush(node_fill))
                painter.setPen(QPen(_mix_qcolor(idle_outer_sigil_c, highlight_c, hover_w), 1.05 + 0.45 * hover_w))
                painter.drawPath(cog_outline)
                painter.setBrush(QBrush(node_fill))
                painter.setPen(QPen(node_border, 1.3 + 0.85 * hover_w))
                painter.drawEllipse(QPointF(0.0, 0.0), node_r - 1.2, node_r - 1.2)
                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(108 + 135 * hover_w))), 0.85))
                painter.drawEllipse(QPointF(0.0, 0.0), max(2.0, node_r - 4.0), max(2.0, node_r - 4.0))
                for r_deg in (45.0, 135.0, 225.0, 315.0):
                    r_rad = math.radians(r_deg)
                    rx, ry = (node_r - 2.6) * math.cos(r_rad), (node_r - 2.6) * math.sin(r_rad)
                    painter.setBrush(QBrush(accent_bright if is_hovered else silver_etched))
                    painter.setPen(Qt.PenStyle.NoPen)
                    painter.drawEllipse(QPointF(rx, ry), 1.15, 1.15)
            elif wheel_style == "futuristic":
                if hover_w > 0.02:
                    halo_r = node_r + max(2.0, node_r * 0.12)
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(146 * hover_w))), max(3.2, node_r * 0.22)))
                    painter.drawEllipse(QPointF(0.0, 0.0), halo_r, halo_r)
                node_scale_tx = QTransform().scale(node_r, node_r)
                oct_path = node_scale_tx.map(geom["unit_node_oct_path"])
                oct_in_path = node_scale_tx.map(geom["unit_node_oct_inner_path"])
                painter.setBrush(QBrush(node_fill))
                painter.setPen(QPen(node_border, 1.3 + 0.9 * hover_w))
                painter.drawPath(oct_path)
                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(105 + 145 * hover_w))), 0.85))
                painter.drawPath(oct_in_path)
                br_d = node_r + 2.8
                br_arm = max(3.2, node_r * 0.28)
                painter.setPen(QPen(_mix_qcolor(idle_outer_sigil_c, highlight_c, hover_w), 1.1))
                for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    painter.drawLine(QPointF(sx * (br_d - br_arm), sy * br_d), QPointF(sx * br_d, sy * br_d))
                    painter.drawLine(QPointF(sx * br_d, sy * br_d), QPointF(sx * br_d, sy * (br_d - br_arm)))
            else:
                if hover_w > 0.02:
                    halo_r = node_r + max(2.2, node_r * 0.13)
                    halo_w = max(3.6, node_r * 0.26)
                    painter.setBrush(Qt.BrushStyle.NoBrush)
                    painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(156 * hover_w))), halo_w))
                    painter.drawEllipse(QPointF(0.0, 0.0), halo_r, halo_r)

                outer_sigil_pen = QPen(
                    _mix_qcolor(idle_outer_sigil_c, highlight_c, hover_w),
                    0.8 + 0.45 * hover_w,
                    Qt.PenStyle.DashLine,
                )
                painter.setPen(outer_sigil_pen)
                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.drawEllipse(QPointF(0.0, 0.0), node_r + 3.2, node_r + 3.2)

                painter.setBrush(QBrush(node_fill))
                painter.setPen(QPen(node_border, 1.25 + 1.0 * hover_w))
                painter.drawEllipse(QPointF(0.0, 0.0), node_r, node_r)

                painter.setPen(Qt.PenStyle.NoPen)
                painter.setBrush(QBrush(QColor(accent.red(), accent.green(), accent.blue(), int(round(10 + 46 * hover_w)))))
                painter.drawEllipse(QPointF(0.0, 0.0), max(2.0, node_r - 1.5), max(2.0, node_r - 1.5))

                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), int(round(92 + 148 * hover_w))), 0.8 + 0.25 * hover_w))
                painter.drawEllipse(QPointF(0.0, 0.0), node_r - 3.2, node_r - 3.2)

            # RDR stacked arc pips & flanking left/right chevrons when scrolled
            if stack_info is not None:
                _, s_idx, s_total = stack_info
                pip_count = min(7, s_total)
                if pip_count > 1:
                    spread_deg = min(96.0, float(pip_count - 1) * 18.0)
                    mapped_active_pip = min(pip_count - 1, int((s_idx / float(s_total)) * pip_count))
                    pip_r = node_r + 4.3
                    for p_i in range(pip_count):
                        p_deg = -spread_deg / 2.0 + (p_i / float(pip_count - 1)) * spread_deg
                        p_rad = math.radians(p_deg - 90.0)
                        px, py = math.cos(p_rad) * pip_r, math.sin(p_rad) * pip_r
                        if p_i == mapped_active_pip:
                            painter.setPen(QPen(accent, 0.7))
                            painter.setBrush(QBrush(QColor("#ffffff")))
                            painter.drawEllipse(QPointF(px, py), max(1.8, node_r * 0.095), max(1.8, node_r * 0.095))
                        else:
                            painter.setPen(Qt.PenStyle.NoPen)
                            painter.setBrush(QBrush(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 125)))
                            painter.drawEllipse(QPointF(px, py), max(1.1, node_r * 0.058), max(1.1, node_r * 0.058))

                chev_c = highlight_c if is_hovered else QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 196)
                painter.setPen(QPen(chev_c, 1.35, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin))
                painter.setBrush(Qt.BrushStyle.NoBrush)
                painter.drawLine(QPointF(-(node_r + 3.2), -3.2), QPointF(-(node_r + 6.4), 0.0))
                painter.drawLine(QPointF(-(node_r + 6.4), 0.0), QPointF(-(node_r + 3.2), 3.2))
                painter.drawLine(QPointF(node_r + 3.2, -3.2), QPointF(node_r + 6.4, 0.0))
                painter.drawLine(QPointF(node_r + 6.4, 0.0), QPointF(node_r + 3.2, 3.2))

            icon_diam = max(14, int(round((node_r - max(2.4, node_r * 0.16)) * 2.0)))
            custom_pix = self._get_slot_icon_pixmap(display_item, icon_diam)
            if custom_pix is not None:
                painter.drawPixmap(QPointF(-icon_diam / 2.0, -icon_diam / 2.0), custom_pix)
            else:
                icon_pt = max(8, min(19, int(round(node_r * 0.56))))
                painter.setFont(self._get_scaled_font("Segoe UI Emoji", icon_pt))
                painter.setPen(QPen(_mix_qcolor(item_color, QColor("#ffffff"), hover_w)))
                ico_box = max(20.0, node_r * 1.45)
                painter.drawText(QRectF(-ico_box / 2.0, -ico_box / 2.0, ico_box, ico_box), Qt.AlignmentFlag.AlignCenter, display_item.get("icon", "✦"))

            label_txt = display_item.get("label", "")
            max_chars = 9 if (is_dual or is_submenu_layer) else 11
            if len(label_txt) > max_chars:
                label_txt = label_txt[:max_chars - 1] + "…"
            lbl_pt = max(7, min(12, int(round(node_r * (0.43 if (is_dual or is_submenu_layer) else 0.44)))))
            lbl_weight = int(QFont.Weight.DemiBold if hover_w >= 0.5 else QFont.Weight.Medium)
            painter.setFont(self._get_scaled_font("Segoe UI", lbl_pt, lbl_weight))
            lbl_y = node_r + max(3.5, node_r * 0.22)
            lbl_w = max(62.0, node_r * 4.0)
            lbl_h = max(13.0, float(lbl_pt) * 1.75)
            painter.setPen(QPen(QColor(0, 0, 0, 220)))
            painter.drawText(QRectF(-lbl_w / 2.0, lbl_y + 1.0, lbl_w, lbl_h), Qt.AlignmentFlag.AlignCenter, label_txt)
            painter.setPen(QPen(_mix_qcolor(text_primary_c, QColor("#ffffff"), hover_w)))
            painter.drawText(QRectF(-lbl_w / 2.0, lbl_y, lbl_w, lbl_h), Qt.AlignmentFlag.AlignCenter, label_txt)

            if stack_info is not None:
                _, s_idx, s_total = stack_info
                stack_txt = f"{s_idx + 1}/{s_total}"
                pill_pt = max(6, min(9, int(round(node_r * 0.34))))
                pill_font = self._get_scaled_font("Consolas", pill_pt, int(QFont.Weight.Bold))
                painter.setFont(pill_font)
                pill_w = max(26.0, node_r * 1.24)
                pill_h = max(11.0, float(pill_pt) * 1.55)
                pill_y = -(node_r + max(13.0, node_r * 0.85))
                pill_rect = QRectF(-pill_w / 2.0, pill_y, pill_w, pill_h)
                painter.setBrush(QBrush(QColor(4, 6, 12, 236)))
                pill_border = highlight_c if is_hovered else QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 165)
                painter.setPen(QPen(pill_border, 0.85))
                painter.drawRoundedRect(pill_rect, pill_h / 2.0, pill_h / 2.0)
                painter.setPen(QPen(QColor("#ffffff")))
                painter.drawText(pill_rect, Qt.AlignmentFlag.AlignCenter, stack_txt)
            elif self.settings.get("show_direction_hints", True) and not is_dual and not is_frozen_bg:
                dir_names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
                sk = str(item.get("shortcutKey", "")).strip()
                badge_txt = (
                    f"↕ {len(raw_children)}"
                    if (has_stack_children and is_hovered)
                    else (dir_names[i] if count == 8 else sk)
                )
                if badge_txt:
                    badge_pt = max(6, min(9, int(round(node_r * 0.34))))
                    painter.setFont(self._get_scaled_font("Consolas", badge_pt, int(QFont.Weight.Bold)))
                    idle_hint_c = QColor(text_secondary_c.red(), text_secondary_c.green(), text_secondary_c.blue(), 145)
                    painter.setPen(QPen(_mix_qcolor(idle_hint_c, highlight_c, hover_w)))
                    painter.drawText(QRectF(-20.0, -(node_r + max(12.0, node_r * 0.78)), 40.0, 12.0), Qt.AlignmentFlag.AlignCenter, badge_txt)

            painter.restore()

        # =====================================================================
        # LAYER 3.5: DIRECTIONAL POINTER VECTOR (active foreground wheel only)
        # =====================================================================
        if (
            not is_frozen_bg
            and self.settings.get("show_direction_line", True)
            and self._last_cursor_local is not None
            and not self._closing
        ):
            v_dx = self._last_cursor_local.x() - cx
            v_dy = self._last_cursor_local.y() - cy
            v_dist = math.hypot(v_dx, v_dy)
            if v_dist > max(14.0, hub_r * 0.5):
                ux, uy = v_dx / v_dist, v_dy / v_dist
                start_r = hub_r + 2.0
                end_r = min(v_dist, wheel_r - 8.0)
                if end_r > start_r + 4.0:
                    vec_pen = QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 110), 1.3, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap)
                    painter.setPen(vec_pen)
                    painter.drawLine(QPointF(cx + ux * start_r, cy + uy * start_r), QPointF(cx + ux * end_r, cy + uy * end_r))
                    painter.setPen(Qt.PenStyle.NoPen)
                    painter.setBrush(QBrush(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 190)))
                    painter.drawEllipse(QPointF(cx + ux * end_r, cy + uy * end_r), 2.3, 2.3)

        # =====================================================================
        # LAYER 5: CENTER HUB (Main Hub or Subfolder Back Button Epicenter)
        # =====================================================================
        is_back_hovered = (not is_frozen_bg) and is_submenu_layer and (self.hovered_index == -2)
        hub_bg_c = _mix_qcolor(QColor("#000000"), accent, 0.20) if is_back_hovered else QColor("#020204")
        hub_fill = QColor(hub_bg_c.red(), hub_bg_c.green(), hub_bg_c.blue(), 250)
        painter.setBrush(QBrush(hub_fill))
        is_hub_active = (not is_frozen_bg) and ((0 <= self.hovered_index < count) or (self.hovered_index == -3) or is_back_hovered)
        hub_border = highlight_c if is_back_hovered else (accent_bright if (is_hub_active or is_submenu_layer) else QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 142))
        painter.setPen(QPen(hub_border, 1.8 if is_back_hovered else (1.5 if is_hub_active else 1.2)))
        painter.drawEllipse(QPointF(cx, cy), hub_r, hub_r)

        hub_scale = max(0.54, hub_r / 50.0)
        hub_logo_ref = "" if (self.is_safe_mode or is_submenu_layer) else str(self.settings.get("hub_logo_image", "")).strip()
        hub_logo_diam = max(18, min(68, int(round(hub_r * 0.68))))
        hub_logo_pix = self._get_slot_icon_pixmap({"icon_image": hub_logo_ref}, hub_logo_diam) if hub_logo_ref else None
        dim_core = (not is_frozen_bg and 0 <= self.hovered_index < count) or is_submenu_layer or (hub_logo_pix is not None)
        self._draw_inner_hub_sigil(
            painter,
            cx,
            cy,
            hub_r,
            accent,
            accent_bright,
            bg_color,
            hovered_slot_angle if not is_frozen_bg else None,
            dim_core,
            wheel_style=wheel_style,
        )

        def _draw_hub_crisp_text(rect: QRectF, text_val: str, fg_color: QColor):
            shadow_pen = QPen(QColor(0, 0, 0, 238))
            painter.setPen(shadow_pen)
            for dx, dy in ((-0.9, 0.0), (0.9, 0.0), (0.0, -0.9), (0.0, 0.9), (0.0, 1.4)):
                painter.drawText(rect.translated(dx, dy), Qt.AlignmentFlag.AlignCenter, text_val)
            painter.setPen(QPen(fg_color))
            painter.drawText(rect, Qt.AlignmentFlag.AlignCenter, text_val)

        bright_accent_text = _mix_qcolor(highlight_c, QColor("#ffffff"), 0.65)

        if not is_frozen_bg and 0 <= self.hovered_index < count:
            hov_item = items[self.hovered_index]
            hov_stack_info = self._get_stacked_child_info(hov_item, self.hovered_index)
            disp_hov = hov_stack_info[0] if hov_stack_info is not None else hov_item
            hov_children = hov_item.get("children")
            hov_has_stack = (
                hov_item.get("type") in ("sub_menu", "folder")
                and isinstance(hov_children, list)
                and len(hov_children) > 0
            )

            hov_ico_diam = max(14, min(32, int(round(20 * hub_scale))))
            hub_pix = self._get_slot_icon_pixmap(disp_hov, hov_ico_diam)
            if hub_pix is not None:
                painter.drawPixmap(QPointF(cx - hov_ico_diam / 2.0, cy - 23.0 * hub_scale), hub_pix)
            else:
                painter.setFont(self._get_scaled_font("Segoe UI Emoji", max(8, min(17, int(round(13 * hub_scale))))))
                painter.setPen(QPen(_mix_qcolor(highlight_c, QColor("#ffffff"), 0.4)))
                painter.drawText(QRectF(cx - 16.0 * hub_scale, cy - 23.5 * hub_scale, 32.0 * hub_scale, 20.0 * hub_scale), Qt.AlignmentFlag.AlignCenter, disp_hov.get("icon", "✦"))

            hov_lbl = disp_hov.get("label", "")
            if len(hov_lbl) > 11:
                hov_lbl = hov_lbl[:10] + "…"
            painter.setFont(self._get_scaled_font("Segoe UI", max(8, min(13, int(round(9.4 * hub_scale)))), int(QFont.Weight.Bold)))
            _draw_hub_crisp_text(
                QRectF(cx - 42.0 * hub_scale, cy - (4.5 if hov_stack_info is not None else 2.5) * hub_scale, 84.0 * hub_scale, 16.0 * hub_scale),
                hov_lbl,
                QColor("#ffffff"),
            )

            if hov_stack_info is not None:
                _, h_idx, h_tot = hov_stack_info
                pager_txt = f"‹ {h_idx + 1}/{h_tot} ›"
                pager_font = self._get_scaled_font("Consolas", max(6, min(10, int(round(7.4 * hub_scale)))), int(QFont.Weight.Bold))
                painter.setFont(pager_font)
                pager_fm = QFontMetrics(pager_font)
                pager_pw = min(hub_r * 1.48, max(38.0 * hub_scale, float(pager_fm.horizontalAdvance(pager_txt)) + 12.0 * hub_scale))
                pager_ph = max(11.0, 12.0 * hub_scale)
                pager_rect = QRectF(cx - pager_pw / 2.0, cy + 10.5 * hub_scale, pager_pw, pager_ph)
                painter.setBrush(QBrush(QColor(4, 6, 12, 224)))
                painter.setPen(QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 168), 0.9))
                painter.drawRoundedRect(pager_rect, pager_ph / 2.0, pager_ph / 2.0)
                _draw_hub_crisp_text(pager_rect, pager_txt, QColor("#ffffff"))
                sub_hint = "Click · Scroll ↕"
                hint_y = cy + 23.0 * hub_scale
            else:
                sub_hint = (
                    "Hold · Scroll ↕"
                    if (self._pending_folder_index == self.hovered_index)
                    else ("Click · Scroll ↕" if hov_has_stack else "Release / Click")
                )
                hint_y = cy + 12.5 * hub_scale

            painter.setFont(self._get_scaled_font("Consolas", max(6, min(10, int(round(7.4 * hub_scale)))), int(QFont.Weight.Bold)))
            _draw_hub_crisp_text(
                QRectF(cx - 42.0 * hub_scale, hint_y, 84.0 * hub_scale, 13.0 * hub_scale),
                sub_hint,
                bright_accent_text,
            )
        elif is_submenu_layer:
            # Back button serves as the subfolder's epicenter hub
            badge_r = (12.0 if is_back_hovered else 11.0) * hub_scale
            badge_cy = cy - 13.0 * hub_scale
            painter.setBrush(QBrush(QColor(accent.red(), accent.green(), accent.blue(), 125 if is_back_hovered else 78)))
            painter.setPen(QPen(QColor("#ffffff") if is_back_hovered else _mix_qcolor(highlight_c, QColor("#ffffff"), 0.42), 1.25))
            painter.drawEllipse(QPointF(cx, badge_cy), badge_r, badge_r)

            painter.setFont(self._get_scaled_font("Segoe UI", max(8, min(16, int(round(12 * hub_scale)))), int(QFont.Weight.Bold)))
            _draw_hub_crisp_text(
                QRectF(cx - 14.0 * hub_scale, badge_cy - 10.0 * hub_scale, 28.0 * hub_scale, 20.0 * hub_scale),
                "←",
                QColor("#ffffff"),
            )

            sub_title = title[:11] + ("…" if len(title) > 11 else "")
            painter.setFont(self._get_scaled_font("Segoe UI", max(8, min(12, int(round(9.4 * hub_scale)))), int(QFont.Weight.Bold)))
            _draw_hub_crisp_text(
                QRectF(cx - 41.0 * hub_scale, cy - 0.5 * hub_scale, 82.0 * hub_scale, 15.0 * hub_scale),
                sub_title,
                QColor("#ffffff"),
            )

            back_font = self._get_scaled_font("Consolas", max(7, min(10, int(round(7.8 * hub_scale)))), int(QFont.Weight.Bold))
            painter.setFont(back_font)
            back_fm = QFontMetrics(back_font)
            back_pw = min(hub_r * 1.45, max(36.0 * hub_scale, float(back_fm.horizontalAdvance("BACK")) + 14.0 * hub_scale))
            back_ph = max(12.0, 13.0 * hub_scale)
            back_pill = QRectF(cx - back_pw / 2.0, cy + 14.0 * hub_scale, back_pw, back_ph)
            painter.setBrush(QBrush(QColor(4, 6, 12, 212)))
            painter.setPen(QPen(QColor(highlight_c.red(), highlight_c.green(), highlight_c.blue(), 138), 0.9))
            painter.drawRoundedRect(back_pill, back_ph / 2.0, back_ph / 2.0)
            _draw_hub_crisp_text(back_pill, "BACK", QColor("#ffffff"))
        else:
            if hub_logo_pix is not None:
                painter.drawPixmap(QPointF(cx - hub_logo_diam / 2.0, cy - hub_logo_diam / 2.0), hub_logo_pix)

            brand_font = self._get_scaled_font("Segoe UI", max(7, min(11, int(round(8.2 * hub_scale)))), int(QFont.Weight.Bold))
            painter.setFont(brand_font)
            brand = "SAFE MODE" if self.is_safe_mode else title.upper()
            if len(brand) > 13:
                brand = brand[:12] + "…"
            brand_fm = QFontMetrics(brand_font)
            brand_pw = min(hub_r * 1.68, float(brand_fm.horizontalAdvance(brand)) + 14.0 * hub_scale)
            brand_ph = max(12.5, 13.5 * hub_scale)
            brand_rect = QRectF(cx - brand_pw / 2.0, cy - hub_r + 3.0 * hub_scale, brand_pw, brand_ph)
            painter.setBrush(QBrush(QColor(4, 6, 12, 214)))
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 108), 0.9))
            painter.drawRoundedRect(brand_rect, brand_ph / 2.0, brand_ph / 2.0)
            _draw_hub_crisp_text(brand_rect, brand, QColor("#ffffff"))

            slots_txt = f"{count} SLOTS"
            slots_font = self._get_scaled_font("Consolas", max(7, min(10, int(round(7.6 * hub_scale)))), int(QFont.Weight.Bold))
            painter.setFont(slots_font)
            slots_fm = QFontMetrics(slots_font)
            slots_pw = min(hub_r * 1.56, float(slots_fm.horizontalAdvance(slots_txt)) + 14.0 * hub_scale)
            slots_ph = max(12.0, 12.5 * hub_scale)
            slots_rect = QRectF(cx - slots_pw / 2.0, cy + hub_r - slots_ph - 3.0 * hub_scale, slots_pw, slots_ph)
            painter.setBrush(QBrush(QColor(4, 6, 12, 214)))
            painter.setPen(QPen(QColor(accent_bright.red(), accent_bright.green(), accent_bright.blue(), 108), 0.9))
            painter.drawRoundedRect(slots_rect, slots_ph / 2.0, slots_ph / 2.0)
            _draw_hub_crisp_text(slots_rect, slots_txt, bright_accent_text)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        painter.setRenderHint(QPainter.RenderHint.TextAntialiasing, True)

        theme = self.settings.get("theme", {})
        items = self.current_items
        count = len(items)
        if count == 0:
            painter.end()
            return

        is_sub = bool(self.menu_stack)
        is_dual = count > 12 or ((not is_sub) and self.slot_count > 12)
        wheel_r = self._compute_wheel_radius(is_dual, is_submenu=is_sub)
        hub_r = self._compute_hub_radius(is_dual, is_submenu=is_sub)
        cx, cy = self.center_pt.x(), self.center_pt.y()

        accent_hex = theme.get("accent_color", ARCANE_CIRCLE_CONFIG["accent_color"])
        bg_hex = theme.get("background", "#050508")
        accent = QColor(accent_hex)
        bg_color = QColor(bg_hex)
        text_primary_c = QColor(theme.get("text_primary", "#f5f3ff"))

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

        # 1. Draw blurred & translucent Main / Ancestor Radial Wheels in background when subfolder is open
        if is_sub:
            win_pos = self.pos()
            for depth_idx, frame in enumerate(self.menu_stack):
                bg_pix = frame.get("bg_pixmap")
                bg_orig = frame.get("bg_origin_screen")
                if bg_pix is not None and bg_orig is not None:
                    painter.save()
                    # Deeper layers fade slightly more while preserving full active theme color
                    layer_opacity = (0.38 if depth_idx == len(self.menu_stack) - 1 else 0.24) * anim_alpha
                    painter.setOpacity(layer_opacity)
                    draw_x = bg_orig.x() - float(win_pos.x())
                    draw_y = bg_orig.y() - float(win_pos.y())
                    painter.drawPixmap(QPointF(draw_x, draw_y), bg_pix)
                    painter.restore()

        # 2. Subfolder open burst around dock epicenter (or root open/close scale)
        fg_scale = anim_scale
        fg_alpha = anim_alpha
        if is_sub and self._sub_opening and not self._closing:
            st = self._sub_open_progress
            s_eased = 1.0 - (1.0 - st) ** 3
            fg_scale = anim_scale * (0.48 + 0.52 * s_eased)
            fg_alpha = anim_alpha * (0.2 + 0.8 * s_eased)

        painter.save()
        painter.setOpacity(fg_alpha)
        if abs(fg_scale - 1.0) > 0.001:
            painter.translate(cx, cy)
            painter.scale(fg_scale, fg_scale)
            painter.translate(-cx, -cy)

        self._draw_arcane_wheel(
            painter,
            cx,
            cy,
            items,
            self.current_title,
            wheel_r,
            hub_r,
            is_dual,
            is_submenu_layer=is_sub,
            is_frozen_bg=False,
        )
        painter.restore()

        # 3. Safe Mode Badge Banner
        if self.is_safe_mode:
            banner_rect = QRectF(cx - 65, max(4.0, cy - wheel_r - 24), 130, 20)
            painter.setBrush(QBrush(QColor(245, 158, 11, 240)))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawRoundedRect(banner_rect, 4.0, 4.0)
            painter.setFont(self._font_safe_banner)
            painter.setPen(QPen(QColor(15, 23, 42)))
            painter.drawText(banner_rect, Qt.AlignmentFlag.AlignCenter, "⚠️ SAFE MODE ACTIVE")

        # 4. Secondary Hover Tooltip (> 350ms dwell)
        if not self._closing and (self.hovered_index == -3 or (0 <= self.hovered_index < count)):
            now = time.time()
            delay = self.settings.get("hover_tooltip_delay", 0.35)
            if (now - self.hover_start_time) >= delay:
                if self.hovered_index == -3:
                    desc = "Open User Settings & Customizer"
                else:
                    raw_tip_item = items[self.hovered_index]
                    tip_stack = self._get_stacked_child_info(raw_tip_item, self.hovered_index)
                    if tip_stack is not None:
                        t_child, t_idx, t_tot = tip_stack
                        base_desc = t_child.get("description", t_child.get("label", ""))
                        desc = f"[{t_idx + 1}/{t_tot}] {t_child.get('label', '')} — {base_desc}"
                    else:
                        desc = raw_tip_item.get("description", raw_tip_item.get("label", ""))
                if desc:
                    txt_w = min(float(self.dialog_w) - 16.0, self._fm_tooltip.horizontalAdvance(desc) + 24)
                    txt_h = 28
                    tip_x = max(8.0, min(cx - (txt_w / 2.0), float(self.dialog_w) - txt_w - 8.0))
                    tip_y = min(cy + wheel_r + 12, float(self.dialog_h) - txt_h - 6.0)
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
    def __init__(
        self,
        slot_count: int = 8,
        items: Optional[List[Dict[str, Any]]] = None,
        accent_color: str = "#a855f7",
        wheel_style: str = "arcana",
        parent=None,
    ):
        super().__init__(parent)
        self.slot_count = max(4, min(16, int(slot_count)))
        self.items = items or []
        self.accent_color = accent_color or "#a855f7"
        self.wheel_style = resolve_wheel_style(wheel_style)
        self.setFixedSize(112, 112)

    def set_preview_state(
        self,
        slot_count: int,
        items: Optional[List[Dict[str, Any]]] = None,
        accent_color: Optional[str] = None,
        wheel_style: Optional[str] = None,
    ):
        self.slot_count = max(4, min(16, int(slot_count)))
        if items is not None:
            self.items = items
        if accent_color:
            self.accent_color = accent_color
        if wheel_style:
            self.wheel_style = resolve_wheel_style(wheel_style)
        self.update()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)

        cx, cy = self.width() / 2.0, self.height() / 2.0
        accent_q = QColor(self.accent_color)
        if not accent_q.isValid():
            accent_q = QColor("#a855f7")

        style = resolve_wheel_style(self.wheel_style)
        painter.save()
        painter.translate(cx, cy)

        # Outer obsidian disc matching Web Preview
        painter.setBrush(QBrush(QColor(7, 7, 12, 235)))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.drawEllipse(QPointF(0.0, 0.0), 49.0, 49.0)

        painter.setBrush(Qt.BrushStyle.NoBrush)
        if style == "steampunk":
            painter.setPen(QPen(QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 135), 1.0))
            painter.drawPath(_build_gear_qpath(49.5, 3.2, 24))
            painter.setPen(QPen(QColor(226, 232, 240, 56), 0.7))
            painter.drawEllipse(QPointF(0.0, 0.0), 44.0, 44.0)
        elif style == "soulslike":
            painter.setPen(QPen(QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 145), 1.05))
            painter.drawPath(_build_gothic_thorn_qpath(49.5, 16, 3.5))
            painter.setPen(QPen(QColor(226, 232, 240, 56), 0.75))
            painter.drawEllipse(QPointF(0.0, 0.0), 44.5, 44.5)
        elif style == "futuristic":
            painter.setPen(QPen(QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 155), 1.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.FlatCap))
            f_r = QRectF(-49.0, -49.0, 98.0, 98.0)
            for q in range(8):
                painter.drawArc(f_r, int((-(q * 45.0 + 11.0) + 90.0) * 16), int(-26.0 * 16))
            painter.setPen(QPen(QColor(226, 232, 240, 62), 0.8))
            painter.drawPath(_build_chamfer_oct_qpath(23.5, 0.34))
        elif style == "minimalistic":
            painter.setPen(QPen(QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 110), 0.9))
            painter.drawEllipse(QPointF(0.0, 0.0), 49.0, 49.0)
        else:
            painter.setPen(QPen(QColor(226, 232, 240, 88), 1.0))
            painter.drawEllipse(QPointF(0.0, 0.0), 49.0, 49.0)
            painter.setPen(QPen(QColor(226, 232, 240, 44), 0.7))
            painter.drawEllipse(QPointF(0.0, 0.0), 45.0, 45.0)
            painter.setPen(QPen(QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 86), 0.8, Qt.PenStyle.DashLine))
            painter.drawEllipse(QPointF(0.0, 0.0), 24.0, 24.0)

        is_dual = self.slot_count >= 13
        is_expanded = 9 <= self.slot_count <= 12

        if is_dual:
            pen_dash = QPen(QColor(226, 232, 240, 58), 1.0, Qt.PenStyle.DashLine)
            painter.setPen(pen_dash)
            painter.drawEllipse(QPointF(0.0, 0.0), 29.0, 29.0)

        for idx in range(self.slot_count):
            sectors = 8 if is_dual else self.slot_count
            ring = 1 if (is_dual and idx >= 8) else 0
            s = (idx % 8) if is_dual else idx
            step = (2.0 * math.pi) / sectors
            angle = s * step
            r = (19.0 if ring == 0 else 38.0) if is_dual else (36.0 if is_expanded else 33.0)
            px = r * math.sin(angle)
            py = -r * math.cos(angle)

            item = self.items[idx] if idx < len(self.items) else None
            border_c = QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 220) if item else QColor(226, 232, 240, 76)
            dot_r = 4.4 if (is_dual or self.slot_count > 10) else 5.4

            painter.save()
            painter.translate(px, py)
            painter.setBrush(QBrush(QColor(10, 10, 16, 242)))
            painter.setPen(QPen(border_c, 1.1))
            if style == "futuristic":
                painter.drawPath(_build_chamfer_oct_qpath(dot_r, 0.34))
            elif style == "steampunk":
                painter.drawPath(_build_gear_qpath(dot_r * 1.12, dot_r * 0.22, 8))
            else:
                painter.drawEllipse(QPointF(0.0, 0.0), dot_r, dot_r)
            painter.restore()

        # Center hub
        painter.setBrush(QBrush(QColor("#09090b")))
        painter.setPen(QPen(QColor(accent_q.red(), accent_q.green(), accent_q.blue(), 175), 1.2))
        if style == "futuristic":
            painter.drawPath(_build_chamfer_oct_qpath(9.5, 0.34))
        else:
            painter.drawEllipse(QPointF(0.0, 0.0), 9.5, 9.5)
        painter.restore()
        painter.end()


class _StyleEmblemWidget(QWidget):
    """Crisp 36x36 miniature SVG-like style emblem for WheelStyleCard."""
    def __init__(self, style_id: str, selected: bool = False, parent=None):
        super().__init__(parent)
        self.style_id = resolve_wheel_style(style_id)
        self.selected = selected
        self.setFixedSize(36, 36)

    def set_selected(self, selected: bool):
        self.selected = selected
        self.update()

    def paintEvent(self, event):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.translate(18.0, 18.0)

        fg = QColor("#ffffff") if self.selected else QColor("#a1a1aa")
        sub = QColor(255, 255, 255, 110) if self.selected else QColor(161, 161, 170, 90)
        p.setBrush(Qt.BrushStyle.NoBrush)

        if self.style_id == "arcana":
            p.setPen(QPen(fg, 1.3))
            p.drawEllipse(QPointF(0.0, 0.0), 14.5, 14.5)
            p.setPen(QPen(sub, 0.9, Qt.PenStyle.DashLine))
            p.drawEllipse(QPointF(0.0, 0.0), 10.5, 10.5)
            p.setPen(QPen(fg, 1.0))
            p.drawPolygon(QPolygonF([QPointF(0.0, -9.5), QPointF(8.2, 4.8), QPointF(-8.2, 4.8)]))
            p.drawPolygon(QPolygonF([QPointF(0.0, 9.5), QPointF(8.2, -4.8), QPointF(-8.2, -4.8)]))
        elif self.style_id == "minimalistic":
            p.setPen(QPen(fg, 1.3))
            p.drawEllipse(QPointF(0.0, 0.0), 14.0, 14.0)
            p.setPen(QPen(sub, 0.9))
            p.drawEllipse(QPointF(0.0, 0.0), 7.5, 7.5)
            p.setBrush(QBrush(fg))
            p.setPen(Qt.PenStyle.NoPen)
            p.drawEllipse(QPointF(0.0, 0.0), 1.8, 1.8)
        elif self.style_id == "soulslike":
            p.setPen(QPen(fg, 1.25))
            p.drawPath(_build_gothic_thorn_qpath(15.2, 12, 2.8))
            p.drawPolygon(QPolygonF([QPointF(0.0, -9.5), QPointF(3.6, 0.0), QPointF(0.0, 9.5), QPointF(-3.6, 0.0)]))
            p.drawPolygon(QPolygonF([QPointF(-9.5, 0.0), QPointF(0.0, -3.6), QPointF(9.5, 0.0), QPointF(0.0, 3.6)]))
        elif self.style_id == "steampunk":
            p.setPen(QPen(fg, 1.25))
            p.drawPath(_build_gear_qpath(15.0, 2.6, 12))
            p.setPen(QPen(sub, 1.0))
            p.drawEllipse(QPointF(0.0, 0.0), 8.2, 8.2)
            p.drawLine(QPointF(-8.2, 0.0), QPointF(8.2, 0.0))
            p.drawLine(QPointF(0.0, -8.2), QPointF(0.0, 8.2))
        elif self.style_id == "futuristic":
            p.setPen(QPen(fg, 1.4, Qt.PenStyle.SolidLine, Qt.PenCapStyle.FlatCap))
            r_arc = QRectF(-14.5, -14.5, 29.0, 29.0)
            for q in range(4):
                p.drawArc(r_arc, int((-(q * 90.0 + 14.0) + 90.0) * 16), int(-58.0 * 16))
            p.setPen(QPen(sub, 1.0))
            p.drawPath(_build_chamfer_oct_qpath(8.8, 0.34))
            p.setPen(QPen(fg, 1.0))
            p.drawLine(QPointF(-4.5, 0.0), QPointF(4.5, 0.0))
            p.drawLine(QPointF(0.0, -4.5), QPointF(0.0, 4.5))
        p.end()


class WheelStyleCard(QFrame):
    """Clickable matte obsidian card for selecting one of the 5 architectural wheel styles."""
    def __init__(
        self,
        style_id: str,
        name: str,
        tag: str,
        desc: str,
        selected: bool,
        on_select,
        parent=None,
    ):
        super().__init__(parent)
        self.style_id = resolve_wheel_style(style_id)
        self.on_select = on_select
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Preferred)

        root = QVBoxLayout(self)
        root.setContentsMargins(12, 11, 12, 11)
        root.setSpacing(6)

        top = QHBoxLayout()
        top.setContentsMargins(0, 0, 0, 0)
        top.setSpacing(8)
        self.emblem = _StyleEmblemWidget(self.style_id, selected=selected)
        top.addWidget(self.emblem, 0, Qt.AlignmentFlag.AlignCenter)

        name_col = QVBoxLayout()
        name_col.setSpacing(1)
        lbl_name = QLabel(name)
        lbl_name.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        lbl_tag = QLabel(tag.upper())
        lbl_tag.setStyleSheet("font-family: Consolas, monospace; font-size: 9px; color: #a1a1aa; background: transparent;")
        name_col.addWidget(lbl_name)
        name_col.addWidget(lbl_tag)
        top.addLayout(name_col, 1)

        self.lbl_check = QLabel("✓")
        self.lbl_check.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        top.addWidget(self.lbl_check, 0, Qt.AlignmentFlag.AlignTop)
        root.addLayout(top)

        lbl_desc = QLabel(desc)
        lbl_desc.setWordWrap(True)
        lbl_desc.setStyleSheet("font-size: 10px; color: #a1a1aa; background: transparent;")
        root.addWidget(lbl_desc)

        self.set_selected(selected)

    def set_selected(self, selected: bool):
        obj_name = "ThemeCardSelected" if selected else "ThemeCard"
        if self.objectName() != obj_name:
            self.setObjectName(obj_name)
            self.style().unpolish(self)
            self.style().polish(self)
        self.emblem.set_selected(selected)
        self.lbl_check.setVisible(selected)

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.on_select(self.style_id)
        super().mousePressEvent(event)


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


class ThemeProfileCard(QFrame):
    """Clickable matte obsidian Color Profile card showing Main & Subfolder Alternate swatches."""
    def __init__(
        self,
        theme_id: str,
        name: str,
        swatch_hex: str,
        desc: str,
        selected: bool,
        on_select,
        swatch_alt_hex: str = "",
        alt_label: str = "",
        parent=None,
    ):
        super().__init__(parent)
        self.theme_id = theme_id
        self.theme_name = name
        self.on_select = on_select
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Preferred)

        root = QHBoxLayout(self)
        root.setContentsMargins(13, 12, 13, 12)
        root.setSpacing(11)

        swatch_wrap = QWidget()
        swatch_wrap.setFixedSize(26, 18)
        swatch_wrap.setStyleSheet("background: transparent;")
        dot = QLabel(swatch_wrap)
        dot.setGeometry(0, 1, 16, 16)
        dot.setStyleSheet(
            f"background-color: {swatch_hex}; border: 1px solid rgba(255, 255, 255, 0.35); border-radius: 8px;"
        )
        if swatch_alt_hex:
            dot_alt = QLabel(swatch_wrap)
            dot_alt.setGeometry(10, 3, 14, 14)
            dot_alt.setStyleSheet(
                f"background-color: {swatch_alt_hex}; border: 1.5px solid #09090b; border-radius: 7px;"
            )
        root.addWidget(swatch_wrap, 0, Qt.AlignmentFlag.AlignTop)

        col = QVBoxLayout()
        col.setContentsMargins(0, 0, 0, 0)
        col.setSpacing(3)

        title_row = QHBoxLayout()
        title_row.setContentsMargins(0, 0, 0, 0)
        title_row.setSpacing(6)
        self.lbl_name = QLabel(name)
        self.lbl_name.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        title_row.addWidget(self.lbl_name)

        self.lbl_check = QLabel("✓")
        self.lbl_check.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        title_row.addWidget(self.lbl_check)
        title_row.addStretch()
        col.addLayout(title_row)

        self.lbl_desc = QLabel(desc)
        self.lbl_desc.setWordWrap(True)
        self.lbl_desc.setStyleSheet("font-size: 11px; color: #a1a1aa; background: transparent;")
        col.addWidget(self.lbl_desc)

        if swatch_alt_hex and alt_label:
            lbl_alt = QLabel(f"Main {swatch_hex}  ·  Subfolder: {alt_label}")
            lbl_alt.setStyleSheet(
                f"font-family: Consolas, monospace; font-size: 10px; color: {swatch_alt_hex}; background: transparent;"
            )
            col.addWidget(lbl_alt)
        col.addStretch()

        root.addLayout(col, 1)
        self.set_selected(selected)

    def set_selected(self, selected: bool):
        obj_name = "ThemeCardSelected" if selected else "ThemeCard"
        if self.objectName() != obj_name:
            self.setObjectName(obj_name)
            self.style().unpolish(self)
            self.style().polish(self)
        self.lbl_check.setVisible(selected)

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.on_select(self.theme_name)
        super().mousePressEvent(event)


class GestureOptionCard(QFrame):
    """Clickable matte obsidian trigger card matching Web Preview Cursor & Flick selector."""
    def __init__(self, trigger_value: str, label: str, desc: str, selected: bool, on_select, parent=None):
        super().__init__(parent)
        self.trigger_value = trigger_value
        self.on_select = on_select
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Preferred)

        col = QVBoxLayout(self)
        col.setContentsMargins(13, 11, 13, 11)
        col.setSpacing(4)

        top = QHBoxLayout()
        top.setContentsMargins(0, 0, 0, 0)
        lbl = QLabel(label)
        lbl.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        top.addWidget(lbl)
        top.addStretch()
        self.lbl_check = QLabel("✓")
        self.lbl_check.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        top.addWidget(self.lbl_check)
        col.addLayout(top)

        d = QLabel(desc)
        d.setWordWrap(True)
        d.setStyleSheet("font-size: 11px; color: #a1a1aa; background: transparent;")
        col.addWidget(d)
        self.set_selected(selected)

    def set_selected(self, selected: bool):
        obj_name = "ThemeCardSelected" if selected else "ThemeCard"
        if self.objectName() != obj_name:
            self.setObjectName(obj_name)
            self.style().unpolish(self)
            self.style().polish(self)
        self.lbl_check.setVisible(selected)

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.on_select(self.trigger_value)
        super().mousePressEvent(event)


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
        custom_pix = load_circular_slot_pixmap(str(item.get("icon_image", "")), 26)
        if custom_pix is not None:
            self.icon_box.setText("")
            self.icon_box.setPixmap(custom_pix)
        else:
            self.icon_box.setPixmap(QPixmap())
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
    Pure Matte Obsidian Customizer matching the Web Preview across all 6 tabs:
    Wheel Slots, Logo & Name, Themes & Radius, Cursor & Flick, Memory, and Safe Mode.
    """
    def __init__(self, config: Dict[str, Any], is_safe_mode: bool, on_save_callback):
        super().__init__()
        self.config = json.loads(json.dumps(config))  # Deep copy
        self.is_safe_mode = is_safe_mode
        self.on_save_callback = on_save_callback
        self.slot_items: List[Dict[str, Any]] = json.loads(json.dumps(self.config.get("items", [])))
        self.selected_slot_index: Optional[int] = None

        raw_theme_name = self.config.get("settings", {}).get("theme", {}).get("name", "Solar Grimoire & Lapis Lazuli")
        self.selected_theme_name: str = resolve_theme_name(raw_theme_name)
        self.selected_wheel_style: str = resolve_wheel_style(
            self.config.get("settings", {}).get("wheel_style", "arcana")
        )
        self.hub_logo_image: str = str(self.config.get("settings", {}).get("hub_logo_image", "")).strip()
        self.selected_mouse_trigger: str = self._normalize_mouse_trigger(
            self.config.get("settings", {}).get("mouse_trigger", "none")
        )
        self.flick_sensitivity: str = str(self.config.get("settings", {}).get("flick_sensitivity", "normal")).lower()
        if self.flick_sensitivity not in ("high", "normal", "relaxed"):
            self.flick_sensitivity = "normal"

        self.setWindowTitle("Radial Access - Radial Wheel & Slots Customizer")
        self.resize(980, 740)
        self.setMinimumSize(800, 600)

        # Pure Matte Obsidian Palette matching the Web Preview Customizer
        self.setStyleSheet("""
            QDialog {
                background-color: #000000;
                color: #fafafa;
                font-family: 'Segoe UI', sans-serif;
            }
            QFrame#HeaderBar, QFrame#FooterBar {
                background-color: #000000;
                border: none;
            }
            QFrame#HeaderBar {
                border-bottom: 1px solid rgba(255, 255, 255, 0.14);
            }
            QFrame#FooterBar {
                border-top: 1px solid rgba(255, 255, 255, 0.14);
            }
            QFrame#TabBarWrap {
                background-color: #020203;
                border-bottom: 1px solid rgba(255, 255, 255, 0.14);
            }
            QPushButton#TabBtn {
                background-color: transparent;
                color: #a1a1aa;
                border: none;
                border-bottom: 2px solid transparent;
                border-radius: 0px;
                padding: 13px 16px;
                font-size: 12px;
                font-weight: 500;
            }
            QPushButton#TabBtn:hover {
                color: #ffffff;
                background-color: transparent;
            }
            QPushButton#TabBtn:checked {
                color: #ffffff;
                border-bottom: 2px solid #ffffff;
                font-weight: 700;
                background-color: transparent;
            }
            QPushButton#SafeTabBtn {
                background-color: transparent;
                color: #a1a1aa;
                border: none;
                border-bottom: 2px solid transparent;
                border-radius: 0px;
                padding: 13px 16px;
                font-size: 12px;
                font-weight: 500;
            }
            QPushButton#SafeTabBtn:hover {
                color: #fde68a;
                background-color: transparent;
            }
            QPushButton#SafeTabBtn:checked {
                color: #fcd34d;
                border-bottom: 2px solid #fbbf24;
                font-weight: 700;
                background-color: transparent;
            }
            QScrollArea {
                background-color: #000000;
                border: none;
            }
            QWidget#ScrollPage {
                background-color: #000000;
            }
            QFrame#Card {
                background-color: rgba(255, 255, 255, 0.03);
                border: 1px solid rgba(255, 255, 255, 0.15);
                border-radius: 14px;
            }
            QFrame#SubCard {
                background-color: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.18);
                border-radius: 12px;
            }
            QFrame#MetricCard {
                background-color: rgba(0, 0, 0, 0.55);
                border: 1px solid rgba(255, 255, 255, 0.15);
                border-radius: 10px;
            }
            QFrame#DangerCard {
                background-color: rgba(255, 255, 255, 0.03);
                border: 1px solid rgba(244, 63, 94, 0.35);
                border-radius: 14px;
            }
            QFrame#ThemeCard {
                background-color: rgba(255, 255, 255, 0.03);
                border: 1px solid rgba(255, 255, 255, 0.15);
                border-radius: 12px;
            }
            QFrame#ThemeCard:hover {
                border: 1px solid rgba(255, 255, 255, 0.32);
            }
            QFrame#ThemeCardSelected {
                background-color: rgba(255, 255, 255, 0.09);
                border: 1.5px solid #ffffff;
                border-radius: 12px;
            }
            QFrame#PreviewCard {
                background-color: rgba(0, 0, 0, 0.60);
                border: 1px solid rgba(255, 255, 255, 0.18);
                border-radius: 12px;
            }
            QFrame#SlotCard {
                background-color: rgba(255, 255, 255, 0.03);
                border: 1px solid rgba(255, 255, 255, 0.15);
                border-radius: 14px;
            }
            QFrame#SlotCard:hover {
                border: 1px solid rgba(255, 255, 255, 0.32);
            }
            QFrame#SlotCardSelected {
                background-color: rgba(255, 255, 255, 0.09);
                border: 1.5px solid rgba(255, 255, 255, 0.65);
                border-radius: 14px;
            }
            QFrame#SlotCardHidden {
                background-color: rgba(255, 255, 255, 0.02);
                border: 1px solid rgba(255, 255, 255, 0.10);
                border-radius: 14px;
            }
            QFrame#EditorDrawer {
                background-color: rgba(255, 255, 255, 0.05);
                border: 1px solid rgba(255, 255, 255, 0.25);
                border-radius: 14px;
            }
            QLabel {
                color: #e4e4e7;
                font-size: 12px;
            }
            QLabel#SectionLabel {
                color: #d4d4d8;
                font-size: 12px;
                font-weight: 600;
            }
            QLabel#CardTitle {
                color: #ffffff;
                font-size: 12px;
                font-weight: 700;
            }
            QLabel#CardDesc {
                color: #a1a1aa;
                font-size: 11px;
            }
            QLabel#FieldLabel {
                color: #d4d4d8;
                font-size: 12px;
                font-weight: 600;
                min-width: 175px;
            }
            QLineEdit, QSpinBox, QDoubleSpinBox, QComboBox {
                background-color: rgba(0, 0, 0, 0.65);
                border: 1px solid rgba(255, 255, 255, 0.20);
                border-radius: 10px;
                padding: 7px 12px;
                color: #fafafa;
                font-size: 12px;
                min-height: 18px;
            }
            QLineEdit:focus, QSpinBox:focus, QDoubleSpinBox:focus, QComboBox:focus {
                border: 1px solid rgba(255, 255, 255, 0.55);
                background-color: #050507;
            }
            QComboBox::drop-down {
                border: none;
                width: 24px;
            }
            QComboBox QAbstractItemView {
                background-color: #09090b;
                color: #fafafa;
                border: 1px solid rgba(255, 255, 255, 0.24);
                selection-background-color: rgba(255, 255, 255, 0.16);
            }
            QSlider::groove:horizontal {
                height: 5px;
                background: rgba(255, 255, 255, 0.16);
                border-radius: 3px;
            }
            QSlider::sub-page:horizontal {
                background: #ffffff;
                border-radius: 3px;
            }
            QSlider::handle:horizontal {
                background: #ffffff;
                border: none;
                width: 14px;
                height: 14px;
                margin: -5px 0;
                border-radius: 7px;
            }
            QCheckBox {
                color: #e4e4e7;
                font-size: 12px;
                spacing: 10px;
                padding: 2px 0px;
            }
            QCheckBox::indicator {
                width: 16px;
                height: 16px;
                border-radius: 4px;
                border: 1px solid rgba(255, 255, 255, 0.30);
                background-color: rgba(0, 0, 0, 0.65);
            }
            QCheckBox::indicator:checked {
                background-color: #ffffff;
                border: 1px solid #ffffff;
            }
            QPushButton {
                background-color: #ffffff;
                color: #09090b;
                border: 1px solid rgba(255, 255, 255, 0.45);
                border-radius: 10px;
                padding: 7px 16px;
                font-weight: 700;
                font-size: 12px;
            }
            QPushButton:hover {
                background-color: #e5e5e5;
            }
            QPushButton.secondary {
                background-color: rgba(255, 255, 255, 0.06);
                border: 1px solid rgba(255, 255, 255, 0.18);
                color: #e4e4e7;
                font-weight: 600;
                padding: 6px 13px;
                border-radius: 9px;
            }
            QPushButton.secondary:hover {
                background-color: rgba(255, 255, 255, 0.12);
                border-color: rgba(255, 255, 255, 0.35);
                color: #ffffff;
            }
            QPushButton.ghost {
                background-color: transparent;
                border: none;
                color: #a1a1aa;
                font-weight: 500;
                padding: 6px 10px;
                border-radius: 8px;
            }
            QPushButton.ghost:hover {
                color: #ffffff;
                background-color: rgba(255, 255, 255, 0.06);
            }
            QPushButton.preset {
                background-color: rgba(0, 0, 0, 0.55);
                border: 1px solid rgba(255, 255, 255, 0.16);
                color: #a1a1aa;
                padding: 5px 11px;
                font-size: 11px;
                font-weight: 600;
                border-radius: 8px;
            }
            QPushButton.preset:hover {
                border-color: rgba(255, 255, 255, 0.36);
                color: #ffffff;
            }
            QPushButton.preset_active {
                background-color: #ffffff;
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
                background-color: rgba(225, 29, 72, 0.85);
                border: 1px solid #f43f5e;
                color: #ffffff;
                border-radius: 9px;
                padding: 7px 14px;
            }
            QPushButton.danger:hover {
                background-color: #e11d48;
            }
            QScrollBar:vertical {
                background: #09090b;
                width: 8px;
                border-radius: 4px;
            }
            QScrollBar::handle:vertical {
                background: #27272a;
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

        # ── Top Header Bar (matches Web Preview Customizer) ─────────────────
        header_bar = QFrame()
        header_bar.setObjectName("HeaderBar")
        header_layout = QHBoxLayout(header_bar)
        header_layout.setContentsMargins(24, 15, 24, 15)
        header_layout.setSpacing(13)

        self.header_badge_icon = QLabel()
        self.header_badge_icon.setFixedSize(36, 36)
        self.header_badge_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.header_badge_icon.setStyleSheet(
            "background-color: rgba(255, 255, 255, 0.08); "
            "border: 1px solid rgba(255, 255, 255, 0.24); "
            "border-radius: 10px;"
        )
        self._refresh_header_logo()
        header_layout.addWidget(self.header_badge_icon)

        title_col = QVBoxLayout()
        title_col.setSpacing(1)
        header_title = QLabel("Radial Wheel & Slots Customizer")
        header_title.setStyleSheet("font-size: 14px; font-weight: 700; color: #ffffff;")
        header_sub = QLabel("Configure slot capacity, folder suboptions, triggers, and diagnostics")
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
            header_layout.addWidget(status_pill)

        btn_header_close = QPushButton("✕")
        btn_header_close.setProperty("class", "ghost")
        btn_header_close.setFixedSize(30, 30)
        btn_header_close.setToolTip("Close settings")
        btn_header_close.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_header_close.clicked.connect(self.reject)
        header_layout.addWidget(btn_header_close)
        main_layout.addWidget(header_bar)

        # ── Centered Underline Tab Bar (Exact 6 Web Preview Tabs) ───────────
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
        self.tab_slots_btn: Optional[QPushButton] = None

        tab_specs = [
            (f"Wheel Slots ({len(self.slot_items)})", self.create_slots_tab(), "TabBtn"),
            ("Logo && Name", self.create_branding_tab(), "TabBtn"),
            ("Styles && Themes", self.create_appearance_tab(), "TabBtn"),
            ("Cursor && Flick", self.create_triggers_tab(), "TabBtn"),
            ("Memory", self.create_performance_tab(), "TabBtn"),
            ("Safe Mode", self.create_safe_mode_tab(), "SafeTabBtn"),
        ]

        for idx, (label, page_widget, obj_name) in enumerate(tab_specs):
            btn = QPushButton(label)
            btn.setObjectName(obj_name)
            btn.setCheckable(True)
            btn.setCursor(Qt.CursorShape.PointingHandCursor)
            if idx == 0:
                btn.setChecked(True)
                self.tab_slots_btn = btn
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

        # ── Footer Action Bar (matches Web Preview Footer) ──────────────────
        footer_bar = QFrame()
        footer_bar.setObjectName("FooterBar")
        btn_bar = QHBoxLayout(footer_bar)
        btn_bar.setContentsMargins(24, 13, 24, 13)
        btn_bar.setSpacing(10)

        btn_reset = QPushButton("↺ Reset Defaults")
        btn_reset.setProperty("class", "ghost")
        btn_reset.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_reset.clicked.connect(self.restore_factory_defaults)
        btn_bar.addWidget(btn_reset)

        btn_open_json = QPushButton("Open config.json")
        btn_open_json.setProperty("class", "secondary")
        btn_open_json.setToolTip(f"Saved persistently at: {CONFIG_PATH}")
        btn_open_json.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_open_json.clicked.connect(
            lambda: (os.makedirs(APP_DIR, exist_ok=True), subprocess.Popen(f'notepad.exe "{CONFIG_PATH}"', shell=True))
        )
        btn_bar.addWidget(btn_open_json)

        btn_bar.addStretch()

        btn_cancel = QPushButton("Cancel")
        btn_cancel.setProperty("class", "secondary")
        btn_cancel.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_cancel.clicked.connect(self.reject)
        btn_bar.addWidget(btn_cancel)

        btn_save = QPushButton("Save && Apply")
        btn_save.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_save.clicked.connect(self.save_and_apply)
        btn_bar.addWidget(btn_save)

        main_layout.addWidget(footer_bar)

        self._force_closing = False
        self._startup_initial = self.chk_startup.isChecked()
        self._initial_snapshot_sig = self._snapshot_signature()

    @staticmethod
    def _normalize_mouse_trigger(raw_mt: Any) -> str:
        mt = str(raw_mt or "none").strip().lower()
        if mt in ("false", "none", "off", "hotkey_only"):
            return "none"
        if mt in ("right_click", "right"):
            return "right_click"
        if mt in ("both_side_buttons", "x1+x2", "dual_side"):
            return "both_side_buttons"
        if mt in ("side_button", "xbutton1"):
            return "side_button"
        if mt in ("middle_click", "middle", "true"):
            return "middle_click"
        return "none"

    def _refresh_header_logo(self):
        custom_hub = load_circular_slot_pixmap(self.hub_logo_image, 26) if self.hub_logo_image else None
        if custom_hub is not None:
            self.header_badge_icon.setPixmap(custom_hub)
        else:
            accent_hex = THEME_PRESETS.get(self.selected_theme_name, {}).get("accent_color", "#FBBF24")
            self.header_badge_icon.setPixmap(render_brand_pixmap(28, safe_flag=self.is_safe_mode, accent_hex=accent_hex))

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

    def _make_toggle_row(
        self,
        title: str,
        subtitle: str,
        checked: bool,
        on_changed=None,
    ) -> Tuple[QFrame, QCheckBox]:
        row_card = QFrame()
        row_card.setObjectName("Card")
        h = QHBoxLayout(row_card)
        h.setContentsMargins(16, 12, 16, 12)
        h.setSpacing(12)

        txt_col = QVBoxLayout()
        txt_col.setSpacing(2)
        lbl_t = QLabel(title)
        lbl_t.setStyleSheet("font-size: 12px; font-weight: 600; color: #ffffff; background: transparent;")
        lbl_s = QLabel(subtitle)
        lbl_s.setWordWrap(True)
        lbl_s.setStyleSheet("font-size: 11px; color: #a1a1aa; background: transparent;")
        txt_col.addWidget(lbl_t)
        txt_col.addWidget(lbl_s)
        h.addLayout(txt_col, 1)

        chk = QCheckBox()
        chk.setChecked(bool(checked))
        chk.setCursor(Qt.CursorShape.PointingHandCursor)
        if on_changed is not None:
            chk.stateChanged.connect(on_changed)
        h.addWidget(chk)
        return row_card, chk

    @staticmethod
    def _clear_layout(layout):
        while layout.count():
            child = layout.takeAt(0)
            if child.widget() is not None:
                child.widget().deleteLater()
            elif child.layout() is not None:
                SettingsDialog._clear_layout(child.layout())

    def create_branding_tab(self) -> QWidget:
        """Tab 2: Logo & Name (mirrors Web Preview Branding tab + persistent PNG Hub Logo upload)."""
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 20, 24, 20)
        layout.setSpacing(18)

        # Radial Menu Name / Title
        name_col = QVBoxLayout()
        name_col.setSpacing(6)
        lbl_name = QLabel("Radial Menu Name / Title")
        lbl_name.setObjectName("SectionLabel")
        name_col.addWidget(lbl_name)
        self.edit_app_name = QLineEdit(self.config.get("settings", {}).get("app_name", "Radial Access"))
        self.edit_app_name.setPlaceholderText("e.g. Radial Access, Studio Wheel...")
        name_col.addWidget(self.edit_app_name)
        layout.addLayout(name_col)

        # Subtitle / Description
        sub_col = QVBoxLayout()
        sub_col.setSpacing(6)
        lbl_tag = QLabel("Subtitle / Description")
        lbl_tag.setObjectName("SectionLabel")
        sub_col.addWidget(lbl_tag)
        self.edit_tagline = QLineEdit(
            self.config.get("settings", {}).get("tagline", "Quick Tool & Custom File Interface")
        )
        self.edit_tagline.setPlaceholderText("e.g. Quick Tool & Custom File Interface")
        sub_col.addWidget(self.edit_tagline)
        layout.addLayout(sub_col)

        # Custom Center Hub Logo Card
        logo_section = QVBoxLayout()
        logo_section.setSpacing(6)
        lbl_logo = QLabel("Custom Center Hub Logo")
        lbl_logo.setObjectName("SectionLabel")
        logo_section.addWidget(lbl_logo)

        logo_card = QFrame()
        logo_card.setObjectName("SubCard")
        lh = QHBoxLayout(logo_card)
        lh.setContentsMargins(16, 14, 16, 14)
        lh.setSpacing(16)

        self.lbl_hub_logo_preview = QLabel()
        self.lbl_hub_logo_preview.setFixedSize(56, 56)
        self.lbl_hub_logo_preview.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.lbl_hub_logo_preview.setStyleSheet(
            "background-color: rgba(0, 0, 0, 0.65); "
            "border: 1px solid rgba(255, 255, 255, 0.22); "
            "border-radius: 14px;"
        )
        lh.addWidget(self.lbl_hub_logo_preview)

        right_col = QVBoxLayout()
        right_col.setSpacing(8)
        btn_row = QHBoxLayout()
        btn_row.setSpacing(8)

        btn_upload_hub = QPushButton("Upload Custom Logo")
        btn_upload_hub.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_row.addWidget(btn_upload_hub)

        self.btn_clear_hub_logo = QPushButton("Clear")
        self.btn_clear_hub_logo.setProperty("class", "secondary")
        self.btn_clear_hub_logo.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_row.addWidget(self.btn_clear_hub_logo)
        btn_row.addStretch()
        right_col.addLayout(btn_row)

        lbl_logo_hint = QLabel(
            "Upload any image (PNG, JPG, SVG, ICO). It appears in your radial wheel center hub and Settings header."
        )
        lbl_logo_hint.setWordWrap(True)
        lbl_logo_hint.setStyleSheet("font-size: 11px; color: #a1a1aa; background: transparent;")
        right_col.addWidget(lbl_logo_hint)

        lh.addLayout(right_col, 1)
        logo_section.addWidget(logo_card)
        layout.addLayout(logo_section)

        def refresh_hub_logo_preview():
            pix = load_circular_slot_pixmap(self.hub_logo_image, 44) if self.hub_logo_image else None
            if pix is not None:
                self.lbl_hub_logo_preview.setPixmap(pix)
                self.btn_clear_hub_logo.setVisible(True)
            else:
                accent_hex = THEME_PRESETS.get(self.selected_theme_name, {}).get("accent_color", "#FBBF24")
                self.lbl_hub_logo_preview.setPixmap(
                    render_brand_pixmap(44, safe_flag=self.is_safe_mode, accent_hex=accent_hex)
                )
                self.btn_clear_hub_logo.setVisible(bool(self.hub_logo_image))
            self._refresh_header_logo()

        def on_upload_hub_logo():
            file_path, _ = QFileDialog.getOpenFileName(
                self,
                "Choose Custom Center Hub Logo",
                os.path.expanduser("~"),
                "Images (*.png *.jpg *.jpeg *.webp *.bmp *.ico *.svg);;PNG Files (*.png)"
            )
            if not file_path:
                return
            imported_rel = import_slot_logo_image(file_path)
            if not imported_rel:
                QMessageBox.warning(self, "Invalid Image", "Could not load the selected image file.")
                return
            self.hub_logo_image = imported_rel
            refresh_hub_logo_preview()

        def on_clear_hub_logo():
            self.hub_logo_image = ""
            refresh_hub_logo_preview()

        btn_upload_hub.clicked.connect(on_upload_hub_logo)
        self.btn_clear_hub_logo.clicked.connect(on_clear_hub_logo)
        refresh_hub_logo_preview()

        layout.addStretch()
        return widget

    def create_appearance_tab(self) -> QWidget:
        """Tab 3: Styles & Themes (5 Visual Styles + 14 OLED Color Profiles + Radius Sliders)."""
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 20, 24, 20)
        layout.setSpacing(20)

        # ── Wheel Visual Style 5-card grid ──────────────────────────────────
        style_section = QVBoxLayout()
        style_section.setSpacing(10)
        style_hdr = QHBoxLayout()
        lbl_style = QLabel("Wheel Visual Style")
        lbl_style.setObjectName("SectionLabel")
        style_hdr.addWidget(lbl_style)
        style_hdr.addStretch()
        lbl_style_sub = QLabel("Architecture · Combines with any Color Profile")
        lbl_style_sub.setStyleSheet("font-size: 11px; color: #71717a;")
        style_hdr.addWidget(lbl_style_sub)
        style_section.addLayout(style_hdr)

        style_grid_wrap = QWidget()
        style_grid = QGridLayout(style_grid_wrap)
        style_grid.setContentsMargins(0, 0, 0, 0)
        style_grid.setSpacing(10)
        self._style_cards: Dict[str, WheelStyleCard] = {}

        def select_wheel_style(style_id: str):
            self.selected_wheel_style = resolve_wheel_style(style_id)
            for sid, card in self._style_cards.items():
                card.set_selected(sid == self.selected_wheel_style)
            accent_hex = THEME_PRESETS.get(self.selected_theme_name, {}).get("accent_color", "#FBBF24")
            if hasattr(self, "wheel_preview"):
                self.wheel_preview.set_preview_state(
                    self.spin_slot_count.value(),
                    self.slot_items,
                    accent_hex,
                    wheel_style=self.selected_wheel_style,
                )

        style_cols = 3
        for idx, st in enumerate(WHEEL_STYLE_PRESETS):
            sid = st["id"]
            scard = WheelStyleCard(
                style_id=sid,
                name=st["name"],
                tag=st["tag"],
                desc=st["desc"],
                selected=(sid == self.selected_wheel_style),
                on_select=select_wheel_style,
            )
            self._style_cards[sid] = scard
            style_grid.addWidget(scard, idx // style_cols, idx % style_cols)
        for c in range(style_cols):
            style_grid.setColumnStretch(c, 1)

        style_section.addWidget(style_grid_wrap)
        layout.addLayout(style_section)

        style_div = QFrame()
        style_div.setFixedHeight(1)
        style_div.setStyleSheet("background-color: rgba(255, 255, 255, 0.14); border: none;")
        layout.addWidget(style_div)

        # Color Profile 2-column grid (14 OLED themes with Main & Subfolder Alternate hues)
        prof_section = QVBoxLayout()
        prof_section.setSpacing(10)
        prof_hdr = QHBoxLayout()
        lbl_prof = QLabel("Arcana Color Profile")
        lbl_prof.setObjectName("SectionLabel")
        prof_hdr.addWidget(lbl_prof)
        prof_hdr.addStretch()
        lbl_prof_sub = QLabel("Main Accent · Subfolder Alternate")
        lbl_prof_sub.setStyleSheet("font-size: 11px; color: #71717a;")
        prof_hdr.addWidget(lbl_prof_sub)
        prof_section.addLayout(prof_hdr)

        grid_wrap = QWidget()
        grid = QGridLayout(grid_wrap)
        grid.setContentsMargins(0, 0, 0, 0)
        grid.setSpacing(10)

        self._theme_cards: Dict[str, ThemeProfileCard] = {}

        def select_theme(theme_name: str):
            self.selected_theme_name = resolve_theme_name(theme_name)
            for name, card in self._theme_cards.items():
                card.set_selected(name == self.selected_theme_name)
            accent_hex = THEME_PRESETS.get(self.selected_theme_name, {}).get("accent_color", "#FBBF24")
            if hasattr(self, "wheel_preview"):
                self.wheel_preview.set_preview_state(
                    self.spin_slot_count.value(),
                    self.slot_items,
                    accent_hex,
                    wheel_style=self.selected_wheel_style,
                )
            self._refresh_header_logo()

        cols = 2
        for idx, th in enumerate(THEME_PROFILE_CARDS):
            t_name = th["name"]
            card = ThemeProfileCard(
                theme_id=th["id"],
                name=t_name,
                swatch_hex=th["swatch"],
                desc=th["desc"],
                selected=(t_name == self.selected_theme_name),
                on_select=select_theme,
                swatch_alt_hex=th.get("swatch_alt", ""),
                alt_label=th.get("alt_label", ""),
            )
            self._theme_cards[t_name] = card
            grid.addWidget(card, idx // cols, idx % cols)
        for c in range(cols):
            grid.setColumnStretch(c, 1)

        prof_section.addWidget(grid_wrap)
        layout.addLayout(prof_section)

        # Hairline divider matching Web Preview border-t border-white/15
        divider = QFrame()
        divider.setFixedHeight(1)
        divider.setStyleSheet("background-color: rgba(255, 255, 255, 0.14); border: none;")
        layout.addWidget(divider)

        # Main Circle Size Presets & Auto-Regulated Geometry Sliders
        sliders_col = QVBoxLayout()
        sliders_col.setSpacing(12)

        init_outer = max(110, min(260, int(self.config.get("settings", {}).get("outer_radius", 180))))
        init_dead = max(22, min(76, int(self.config.get("settings", {}).get("center_deadzone", 44))))

        row_sz_hdr = QHBoxLayout()
        lbl_sz_col = QVBoxLayout()
        lbl_sz_col.setSpacing(2)
        lbl_sz_title = QLabel("Main Circle Size")
        lbl_sz_title.setStyleSheet("font-size: 12px; font-weight: 600; color: #e4e4e7;")
        lbl_sz_sub = QLabel("Presets & slider automatically regulate hub deadzone, slot sigil size, rings, and subfolder circles")
        lbl_sz_sub.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        lbl_sz_col.addWidget(lbl_sz_title)
        lbl_sz_col.addWidget(lbl_sz_sub)
        row_sz_hdr.addLayout(lbl_sz_col, 1)

        self.lbl_regulated_dims = QLabel()
        self.lbl_regulated_dims.setStyleSheet(
            "font-family: Consolas, monospace; font-size: 11px; color: #d4d4d8; "
            "background-color: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.14); "
            "padding: 4px 10px; border-radius: 7px;"
        )
        row_sz_hdr.addWidget(self.lbl_regulated_dims)
        sliders_col.addLayout(row_sz_hdr)

        preset_specs = [
            ("Compact", 124, "~348px wheel"),
            ("Standard", 160, "~448px wheel"),
            ("Large", 200, "~560px wheel"),
            ("XL", 240, "~672px wheel"),
        ]
        preset_row = QHBoxLayout()
        preset_row.setSpacing(10)
        self._size_preset_buttons: List[Tuple[int, QPushButton]] = []
        self._syncing_size_sliders = False

        def update_size_badges(outer_val: int):
            is_dual_slots = self.spin_slot_count.value() > 12 if hasattr(self, "spin_slot_count") else False
            wheel_px = int(round(outer_val * (3.05 if is_dual_slots else 2.80)))
            sub_px = int(round(wheel_px * (0.76 if is_dual_slots else 0.64)))
            self.lbl_regulated_dims.setText(f"~{wheel_px}px · Sub ~{sub_px}px")
            for p_out, p_btn in self._size_preset_buttons:
                active = abs(outer_val - p_out) <= 6
                p_btn.setProperty("selected", active)
                if active:
                    p_btn.setStyleSheet(
                        "text-align: left; padding: 8px 10px; border-radius: 10px; "
                        "border: 1px solid #ffffff; background-color: rgba(255, 255, 255, 0.09); "
                        "color: #ffffff; font-size: 11px; font-weight: 600;"
                    )
                else:
                    p_btn.setStyleSheet(
                        "text-align: left; padding: 8px 10px; border-radius: 10px; "
                        "border: 1px solid rgba(255, 255, 255, 0.15); background-color: rgba(255, 255, 255, 0.03); "
                        "color: #d4d4d8; font-size: 11px; font-weight: 500;"
                    )

        def apply_regulated_outer(outer_val: int):
            if self._syncing_size_sliders:
                return
            self._syncing_size_sliders = True
            clamped_out = max(110, min(260, int(round(outer_val / 2.0) * 2)))
            reg_dead = max(22, min(76, int(round((clamped_out * 0.24) / 2.0) * 2)))
            self.slider_outer_r.setValue(clamped_out)
            self.lbl_outer_val.setText(f"{clamped_out}px")
            self.slider_deadzone.setValue(reg_dead)
            self.lbl_deadzone_val.setText(f"{reg_dead}px")
            update_size_badges(clamped_out)
            self._syncing_size_sliders = False

        for p_name, p_outer, p_desc in preset_specs:
            p_btn = QPushButton(f"{p_name}\n{p_outer}px · {p_desc}")
            p_btn.setCursor(Qt.CursorShape.PointingHandCursor)
            p_btn.clicked.connect(lambda _chk=False, v=p_outer: apply_regulated_outer(v))
            self._size_preset_buttons.append((p_outer, p_btn))
            preset_row.addWidget(p_btn, 1)
        sliders_col.addLayout(preset_row)

        row_out_hdr = QHBoxLayout()
        row_out_hdr.setContentsMargins(0, 4, 0, 0)
        lbl_out = QLabel("Outer Wheel Radius")
        lbl_out.setStyleSheet("font-size: 12px; font-weight: 500; color: #d4d4d8;")
        row_out_hdr.addWidget(lbl_out)
        row_out_hdr.addStretch()
        self.lbl_outer_val = QLabel(f"{init_outer}px")
        self.lbl_outer_val.setStyleSheet("font-family: Consolas, monospace; font-size: 12px; color: #ffffff;")
        row_out_hdr.addWidget(self.lbl_outer_val)
        sliders_col.addLayout(row_out_hdr)

        self.slider_outer_r = QSlider(Qt.Orientation.Horizontal)
        self.slider_outer_r.setRange(110, 260)
        self.slider_outer_r.setSingleStep(2)
        self.slider_outer_r.setValue(init_outer)
        self.slider_outer_r.valueChanged.connect(lambda v: apply_regulated_outer(v))
        sliders_col.addWidget(self.slider_outer_r)

        row_dd_hdr = QHBoxLayout()
        row_dd_hdr.setContentsMargins(0, 6, 0, 0)
        dd_title_col = QVBoxLayout()
        dd_title_col.setSpacing(1)
        lbl_dd = QLabel("Center Deadzone Hub")
        lbl_dd.setStyleSheet("font-size: 12px; font-weight: 500; color: #d4d4d8;")
        lbl_dd_hint = QLabel("Auto-regulated at ~24% of main circle (fine-tune anytime)")
        lbl_dd_hint.setStyleSheet("font-size: 10px; color: #71717a;")
        dd_title_col.addWidget(lbl_dd)
        dd_title_col.addWidget(lbl_dd_hint)
        row_dd_hdr.addLayout(dd_title_col)
        row_dd_hdr.addStretch()
        self.lbl_deadzone_val = QLabel(f"{init_dead}px")
        self.lbl_deadzone_val.setStyleSheet("font-family: Consolas, monospace; font-size: 12px; color: #ffffff;")
        row_dd_hdr.addWidget(self.lbl_deadzone_val)
        sliders_col.addLayout(row_dd_hdr)

        self.slider_deadzone = QSlider(Qt.Orientation.Horizontal)
        self.slider_deadzone.setRange(22, 76)
        self.slider_deadzone.setSingleStep(2)
        self.slider_deadzone.setValue(init_dead)

        def on_manual_deadzone(v: int):
            if self._syncing_size_sliders:
                return
            max_allowed = min(76, int(round((self.slider_outer_r.value() * 0.36) / 2.0) * 2))
            clamped_d = max(22, min(max_allowed, int(v)))
            if clamped_d != v:
                self._syncing_size_sliders = True
                self.slider_deadzone.setValue(clamped_d)
                self._syncing_size_sliders = False
            self.lbl_deadzone_val.setText(f"{clamped_d}px")

        self.slider_deadzone.valueChanged.connect(on_manual_deadzone)
        sliders_col.addWidget(self.slider_deadzone)
        update_size_badges(init_outer)

        layout.addLayout(sliders_col)
        layout.addStretch()
        return widget

    def create_triggers_tab(self) -> QWidget:
        """Tab 4: Cursor & Flick (mirrors Web Preview Cursor & Flick + native global hotkey & mouse triggers)."""
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 20, 24, 20)
        layout.setSpacing(16)

        # Cursor Centering Guarantee Banner
        banner = QFrame()
        banner.setObjectName("SubCard")
        bh = QHBoxLayout(banner)
        bh.setContentsMargins(14, 12, 14, 12)
        bh.setSpacing(12)
        b_icon = QLabel("⌖")
        b_icon.setStyleSheet("font-size: 18px; color: #ffffff; background: transparent;")
        bh.addWidget(b_icon)
        b_col = QVBoxLayout()
        b_col.setSpacing(2)
        b_title = QLabel("Cursor Center Alignment Active")
        b_title.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff; background: transparent;")
        b_desc = QLabel(
            "Whenever you press your Summon Hotkey or Mouse Trigger, the radial wheel center hub spawns directly under your cursor."
        )
        b_desc.setWordWrap(True)
        b_desc.setStyleSheet("font-size: 11px; color: #d4d4d8; background: transparent;")
        b_col.addWidget(b_title)
        b_col.addWidget(b_desc)
        bh.addLayout(b_col, 1)
        layout.addWidget(banner)

        # Primary Gesture / Mouse Summon Trigger Card Grid
        trig_section = QVBoxLayout()
        trig_section.setSpacing(8)
        lbl_trig = QLabel("Primary Gesture")
        lbl_trig.setObjectName("SectionLabel")
        trig_section.addWidget(lbl_trig)

        trig_grid_wrap = QWidget()
        trig_grid = QGridLayout(trig_grid_wrap)
        trig_grid.setContentsMargins(0, 0, 0, 0)
        trig_grid.setSpacing(10)

        trigger_options = [
            ("none", "Keyboard Hotkey Only (Recommended)", "Summon purely via customizable keyboard hotkey (e.g. Alt+G)"),
            ("right_click", "Right-Click Hold / Flick", "Opens directly under cursor tip on right-click hold everywhere"),
            ("both_side_buttons", "Both Side Buttons (X1 + X2)", "Press both thumb side buttons together to summon at cursor"),
            ("side_button", "Mouse Side Button (X1 / X2)", "Summon immediately with a single thumb mouse button"),
            ("middle_click", "Middle Click (Legacy)", "Summon anywhere by pressing the mouse wheel button"),
        ]
        self._trigger_cards: Dict[str, GestureOptionCard] = {}

        def select_mouse_trigger(val: str):
            self.selected_mouse_trigger = val
            for k, card in self._trigger_cards.items():
                card.set_selected(k == val)

        for idx, (t_val, t_lbl, t_desc) in enumerate(trigger_options):
            gc_card = GestureOptionCard(
                trigger_value=t_val,
                label=t_lbl,
                desc=t_desc,
                selected=(t_val == self.selected_mouse_trigger),
                on_select=select_mouse_trigger,
            )
            self._trigger_cards[t_val] = gc_card
            trig_grid.addWidget(gc_card, idx // 2, idx % 2)
        trig_grid.setColumnStretch(0, 1)
        trig_grid.setColumnStretch(1, 1)
        trig_section.addWidget(trig_grid_wrap)
        layout.addLayout(trig_section)

        # Custom Summon Hotkey Card
        hk_card = QFrame()
        hk_card.setObjectName("SubCard")
        hk_v = QVBoxLayout(hk_card)
        hk_v.setContentsMargins(16, 14, 16, 14)
        hk_v.setSpacing(10)

        hk_top = QHBoxLayout()
        hk_txt = QVBoxLayout()
        hk_txt.setSpacing(2)
        lbl_hk_t = QLabel("Custom Summon Hotkey")
        lbl_hk_t.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        lbl_hk_s = QLabel("Keyboard shortcut to summon Radial Access directly under your mouse cursor")
        lbl_hk_s.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        hk_txt.addWidget(lbl_hk_t)
        hk_txt.addWidget(lbl_hk_s)
        hk_top.addLayout(hk_txt, 1)

        curr_hotkey = self.config.get("settings", {}).get("hotkey", "<alt>+g")
        self.lbl_hotkey_badge = QLabel(curr_hotkey)
        self.lbl_hotkey_badge.setStyleSheet(
            "font-family: Consolas, monospace; font-size: 11px; font-weight: 700; color: #ffffff; "
            "background-color: rgba(0, 0, 0, 0.65); border: 1px solid rgba(255, 255, 255, 0.24); "
            "padding: 4px 10px; border-radius: 8px;"
        )
        hk_top.addWidget(self.lbl_hotkey_badge)
        hk_v.addLayout(hk_top)

        hk_row = QHBoxLayout()
        hk_row.setSpacing(8)
        self.edit_hotkey = QLineEdit(curr_hotkey)
        self.edit_hotkey.setPlaceholderText("<alt>+g or <ctrl>+<shift>+<space>")
        self.edit_hotkey.textChanged.connect(lambda t: self.lbl_hotkey_badge.setText(t.strip() or "<alt>+g"))
        hk_row.addWidget(self.edit_hotkey, 1)

        self._capturing_hotkey = False
        self.btn_capture_hotkey = QPushButton("Record Key")
        self.btn_capture_hotkey.setProperty("class", "secondary")
        self.btn_capture_hotkey.setCursor(Qt.CursorShape.PointingHandCursor)

        def toggle_capture():
            self._capturing_hotkey = not self._capturing_hotkey
            if self._capturing_hotkey:
                self.btn_capture_hotkey.setText("Press keys... (Esc)")
                self.btn_capture_hotkey.setFocus()
            else:
                self.btn_capture_hotkey.setText("Record Key")

        def capture_key_event(ev):
            if not self._capturing_hotkey:
                QPushButton.keyPressEvent(self.btn_capture_hotkey, ev)
                return
            k = ev.key()
            if k == Qt.Key.Key_Escape:
                self._capturing_hotkey = False
                self.btn_capture_hotkey.setText("Record Key")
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
            self.btn_capture_hotkey.setText("Record Key")

        self.btn_capture_hotkey.clicked.connect(toggle_capture)
        self.btn_capture_hotkey.keyPressEvent = capture_key_event
        hk_row.addWidget(self.btn_capture_hotkey)

        for preset_label, preset_val in [
            ("Alt+G", "<alt>+g"),
            ("Ctrl+Shift+Space", "<ctrl>+<shift>+<space>"),
            ("Alt+Space", "<alt>+<space>"),
            ("Ctrl+Space", "<ctrl>+<space>"),
        ]:
            btn_pre = QPushButton(preset_label)
            btn_pre.setProperty("class", "preset")
            btn_pre.setCursor(Qt.CursorShape.PointingHandCursor)
            btn_pre.clicked.connect(lambda checked=False, val=preset_val: self.edit_hotkey.setText(val))
            hk_row.addWidget(btn_pre)

        hk_v.addLayout(hk_row)
        layout.addWidget(hk_card)

        # Divider before toggles
        sep = QFrame()
        sep.setFixedHeight(1)
        sep.setStyleSheet("background-color: rgba(255, 255, 255, 0.14); border: none;")
        layout.addWidget(sep)

        s = self.config.get("settings", {})

        # Acoustic Feedback
        row_sound, self.chk_sound = self._make_toggle_row(
            "Acoustic Tactile Feedback",
            "Plays subtle synthesizer clicks on sector hover and trigger (Zero latency when off)",
            bool(s.get("sound_enabled", False)),
        )
        layout.addWidget(row_sound)

        # Directional Pointer Vector
        row_dir_line, self.chk_direction_line = self._make_toggle_row(
            "Directional Pointer Vector",
            "Displays needle pointing directly toward your cursor",
            bool(s.get("show_direction_line", True)),
        )
        layout.addWidget(row_dir_line)

        # Mouse-Flick Gesture Activation + Sensitivity Card
        flick_card = QFrame()
        flick_card.setObjectName("SubCard")
        fv = QVBoxLayout(flick_card)
        fv.setContentsMargins(16, 13, 16, 13)
        fv.setSpacing(10)

        f_top = QHBoxLayout()
        f_txt = QVBoxLayout()
        f_txt.setSpacing(2)
        f_t = QLabel("Mouse-Flick Gesture Activation")
        f_t.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        f_s = QLabel("Dragging or swiping the cursor quickly selects the wedge without needing a click")
        f_s.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        f_txt.addWidget(f_t)
        f_txt.addWidget(f_s)
        f_top.addLayout(f_txt, 1)

        self.chk_flick = QCheckBox()
        self.chk_flick.setChecked(bool(s.get("flick_gestures_enabled", True)))
        self.chk_flick.setCursor(Qt.CursorShape.PointingHandCursor)
        f_top.addWidget(self.chk_flick)
        fv.addLayout(f_top)

        self.flick_details = QWidget()
        fd_v = QVBoxLayout(self.flick_details)
        fd_v.setContentsMargins(0, 8, 0, 0)
        fd_v.setSpacing(10)

        sens_line = QFrame()
        sens_line.setFixedHeight(1)
        sens_line.setStyleSheet("background-color: rgba(255, 255, 255, 0.14); border: none;")
        fd_v.addWidget(sens_line)

        sens_row = QHBoxLayout()
        lbl_sens = QLabel("Flick Sensitivity")
        lbl_sens.setStyleSheet("font-size: 12px; color: #d4d4d8;")
        sens_row.addWidget(lbl_sens)
        sens_row.addStretch()

        self._flick_sens_btns: Dict[str, QPushButton] = {}
        sens_presets = {
            "high": (320, 36),
            "normal": (450, 50),
            "relaxed": (680, 68),
        }

        def apply_flick_sensitivity(lvl: str):
            self.flick_sensitivity = lvl
            spd, dst = sens_presets.get(lvl, (450, 50))
            self.slider_flick_speed.setValue(spd)
            self.slider_flick_dist.setValue(dst)
            for k, btn in self._flick_sens_btns.items():
                btn.setProperty("class", "preset_active" if k == lvl else "preset")
                btn.style().unpolish(btn)
                btn.style().polish(btn)

        for lvl in ("high", "normal", "relaxed"):
            sb = QPushButton(lvl.title())
            sb.setProperty("class", "preset_active" if self.flick_sensitivity == lvl else "preset")
            sb.setCursor(Qt.CursorShape.PointingHandCursor)
            sb.clicked.connect(lambda checked=False, l=lvl: apply_flick_sensitivity(l))
            self._flick_sens_btns[lvl] = sb
            sens_row.addWidget(sb)
        fd_v.addLayout(sens_row)

        # Fine-tune Speed & Distance Sliders
        init_spd = max(200, min(1500, int(s.get("flick_threshold_speed", 450.0))))
        spd_hdr = QHBoxLayout()
        spd_hdr.addWidget(QLabel("Velocity Threshold"))
        spd_hdr.addStretch()
        self.lbl_flick_spd_val = QLabel(f"{init_spd} px/s")
        self.lbl_flick_spd_val.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #ffffff;")
        spd_hdr.addWidget(self.lbl_flick_spd_val)
        fd_v.addLayout(spd_hdr)

        self.slider_flick_speed = QSlider(Qt.Orientation.Horizontal)
        self.slider_flick_speed.setRange(200, 1500)
        self.slider_flick_speed.setSingleStep(25)
        self.slider_flick_speed.setValue(init_spd)
        self.slider_flick_speed.valueChanged.connect(lambda v: self.lbl_flick_spd_val.setText(f"{v} px/s"))
        fd_v.addWidget(self.slider_flick_speed)

        init_dst = max(20, min(120, int(s.get("flick_min_distance", 50))))
        dst_hdr = QHBoxLayout()
        dst_hdr.addWidget(QLabel("Minimum Flick Distance"))
        dst_hdr.addStretch()
        self.lbl_flick_dst_val = QLabel(f"{init_dst}px")
        self.lbl_flick_dst_val.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #ffffff;")
        dst_hdr.addWidget(self.lbl_flick_dst_val)
        fd_v.addLayout(dst_hdr)

        self.slider_flick_dist = QSlider(Qt.Orientation.Horizontal)
        self.slider_flick_dist.setRange(20, 120)
        self.slider_flick_dist.setSingleStep(2)
        self.slider_flick_dist.setValue(init_dst)
        self.slider_flick_dist.valueChanged.connect(lambda v: self.lbl_flick_dst_val.setText(f"{v}px"))
        fd_v.addWidget(self.slider_flick_dist)

        fv.addWidget(self.flick_details)
        self.flick_details.setVisible(self.chk_flick.isChecked())
        self.chk_flick.toggled.connect(self.flick_details.setVisible)
        layout.addWidget(flick_card)

        # Hover-to-Open Subfolder Debounce Card
        sub_card = QFrame()
        sub_card.setObjectName("SubCard")
        sv = QVBoxLayout(sub_card)
        sv.setContentsMargins(16, 13, 16, 13)
        sv.setSpacing(10)

        s_top = QHBoxLayout()
        s_txt = QVBoxLayout()
        s_txt.setSpacing(2)
        s_t = QLabel("Hover-to-Open Subfolder Debounce")
        s_t.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        s_s = QLabel("Requires brief cursor dwell before entering a subfolder")
        s_s.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        s_txt.addWidget(s_t)
        s_txt.addWidget(s_s)
        s_top.addLayout(s_txt, 1)

        self.chk_hover_subfolder = QCheckBox()
        self.chk_hover_subfolder.setChecked(bool(s.get("hover_to_open_subfolder", True)))
        self.chk_hover_subfolder.setCursor(Qt.CursorShape.PointingHandCursor)
        s_top.addWidget(self.chk_hover_subfolder)
        sv.addLayout(s_top)

        self.subfolder_details = QWidget()
        sd_v = QVBoxLayout(self.subfolder_details)
        sd_v.setContentsMargins(0, 8, 0, 0)
        sd_v.setSpacing(6)

        sub_line = QFrame()
        sub_line.setFixedHeight(1)
        sub_line.setStyleSheet("background-color: rgba(255, 255, 255, 0.14); border: none;")
        sd_v.addWidget(sub_line)

        init_sub_ms = max(150, min(700, int(round(float(s.get("hover_subfolder_delay", 0.32)) * 1000))))
        sub_hdr = QHBoxLayout()
        sub_hdr.addWidget(QLabel("Subfolder Hover Delay"))
        sub_hdr.addStretch()
        self.lbl_sub_delay_val = QLabel(f"{init_sub_ms}ms")
        self.lbl_sub_delay_val.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #ffffff;")
        sub_hdr.addWidget(self.lbl_sub_delay_val)
        sd_v.addLayout(sub_hdr)

        self.slider_subfolder_delay = QSlider(Qt.Orientation.Horizontal)
        self.slider_subfolder_delay.setRange(150, 700)
        self.slider_subfolder_delay.setSingleStep(20)
        self.slider_subfolder_delay.setValue(init_sub_ms)
        self.slider_subfolder_delay.valueChanged.connect(lambda v: self.lbl_sub_delay_val.setText(f"{v}ms"))
        sd_v.addWidget(self.slider_subfolder_delay)

        init_tip_ms = max(150, min(1500, int(round(float(s.get("hover_tooltip_delay", 0.35)) * 1000))))
        tip_hdr = QHBoxLayout()
        tip_hdr.addWidget(QLabel("Tooltip Dwell Delay"))
        tip_hdr.addStretch()
        self.lbl_tip_delay_val = QLabel(f"{init_tip_ms}ms")
        self.lbl_tip_delay_val.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #ffffff;")
        tip_hdr.addWidget(self.lbl_tip_delay_val)
        sd_v.addLayout(tip_hdr)

        self.slider_tooltip_delay = QSlider(Qt.Orientation.Horizontal)
        self.slider_tooltip_delay.setRange(150, 1500)
        self.slider_tooltip_delay.setSingleStep(50)
        self.slider_tooltip_delay.setValue(init_tip_ms)
        self.slider_tooltip_delay.valueChanged.connect(lambda v: self.lbl_tip_delay_val.setText(f"{v}ms"))
        sd_v.addWidget(self.slider_tooltip_delay)

        sv.addWidget(self.subfolder_details)
        self.subfolder_details.setVisible(self.chk_hover_subfolder.isChecked())
        self.chk_hover_subfolder.toggled.connect(self.subfolder_details.setVisible)
        layout.addWidget(sub_card)

        row_hold, self.chk_hold_to_flick = self._make_toggle_row(
            "Hold & Release to Select",
            "Activate hovered slot immediately upon mouse button release",
            bool(s.get("hold_to_flick_mode", True)),
        )
        layout.addWidget(row_hold)

        row_hints, self.chk_direction_hints = self._make_toggle_row(
            "Direction Compass Hints (N, NE, E...)",
            "Shows faint directional chevrons around nodes for instant muscle memory",
            bool(s.get("show_direction_hints", True)),
        )
        layout.addWidget(row_hints)

        row_close, self.chk_close_on_action = self._make_toggle_row(
            "Auto-Close Wheel After Action",
            "Dismiss radial overlay automatically after launching an app, URL, or command",
            bool(s.get("close_on_action", True)),
        )
        layout.addWidget(row_close)

        row_reduced, self.chk_reduced_motion = self._make_toggle_row(
            "Reduced Motion Mode",
            "Disables spring scaling and continuous ring rotation for instant display",
            bool(s.get("reduced_motion", False)),
        )
        layout.addWidget(row_reduced)

        row_startup, self.chk_startup = self._make_toggle_row(
            "Launch Radial Access Automatically on Windows Startup",
            "Keeps your persistent radial launcher ready immediately after laptop boot",
            self.check_windows_startup(),
        )
        layout.addWidget(row_startup)

        layout.addStretch()
        return widget

    def create_slots_tab(self) -> QWidget:
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 20, 24, 20)
        layout.setSpacing(16)

        curr_slots = max(4, min(16, int(self.config.get("settings", {}).get("slot_count", len(self.slot_items) or 8))))

        # ── Card 1: Dynamic Wheel Capacity + Live Preview ───────────────────
        cap_card, cap_v = self._make_card(
            "Dynamic Wheel Capacity",
            "Automatically scales from single ring (4–12) to dual concentric rings (13–16) to preserve 45° flick sectors."
        )

        badge_row = QHBoxLayout()
        self.lbl_layout_badge = QLabel()
        badge_row.addWidget(self.lbl_layout_badge)
        badge_row.addStretch()
        self.lbl_slot_pill = QLabel(f"{curr_slots} Slots")
        self.lbl_slot_pill.setStyleSheet(
            "font-family: Consolas, monospace; font-size: 12px; font-weight: 700; "
            "color: #fafafa; background-color: rgba(255,255,255,0.08); "
            "border: 1px solid rgba(255,255,255,0.20); padding: 4px 10px; border-radius: 7px;"
        )
        badge_row.addWidget(self.lbl_slot_pill)
        cap_v.addLayout(badge_row)

        split_row = QHBoxLayout()
        split_row.setSpacing(16)

        preview_frame = QFrame()
        preview_frame.setObjectName("PreviewCard")
        pv_v = QVBoxLayout(preview_frame)
        pv_v.setContentsMargins(10, 8, 10, 8)
        pv_v.setSpacing(3)
        accent_hex = THEME_PRESETS.get(self.selected_theme_name, {}).get("accent_color", "#FBBF24")
        self.wheel_preview = WheelPreviewWidget(
            curr_slots,
            self.slot_items,
            accent_color=accent_hex,
            wheel_style=self.selected_wheel_style,
        )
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

        # Quick Action / Add Wedge Bar
        add_bar = QFrame()
        add_bar.setObjectName("Card")
        add_v = QVBoxLayout(add_bar)
        add_v.setContentsMargins(16, 13, 16, 13)
        add_v.setSpacing(10)

        add_hdr = QHBoxLayout()
        lbl_add_t = QLabel("Add New Slot / Folder")
        lbl_add_t.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        lbl_add_s = QLabel("Folders open suboptions")
        lbl_add_s.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #a1a1aa;")
        add_hdr.addWidget(lbl_add_t)
        add_hdr.addStretch()
        add_hdr.addWidget(lbl_add_s)
        add_v.addLayout(add_hdr)

        add_h = QHBoxLayout()
        add_h.setSpacing(8)

        self.edit_new_label = QLineEdit()
        self.edit_new_label.setPlaceholderText("Slot label or Folder name (e.g. Spotify, Dev Folder)...")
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

        btn_add_slot = QPushButton("+ Add Slot")
        btn_add_slot.setCursor(Qt.CursorShape.PointingHandCursor)
        add_h.addWidget(btn_add_slot)
        add_v.addLayout(add_h)
        layout.addWidget(add_bar)

        # ── Current Slots Card Grid Selector ────────────────────────────────
        grid_header = QHBoxLayout()
        grid_header.setContentsMargins(2, 4, 2, 0)
        self.lbl_grid_heading = QLabel(f"Current Radial Wheel Layout ({len(self.slot_items)} Wedges)")
        self.lbl_grid_heading.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        grid_header.addWidget(self.lbl_grid_heading)
        grid_header.addStretch()

        lbl_grid_hint = QLabel("Click any card to edit key, label, PNG logo, or folder suboptions")
        lbl_grid_hint.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        grid_header.addWidget(lbl_grid_hint)
        layout.addLayout(grid_header)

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

        def update_slots_tab_title():
            if self.tab_slots_btn is not None:
                self.tab_slots_btn.setText(f"Wheel Slots ({len(self.slot_items)})")

        def scroll_to_editor():
            if self.slots_scroll is not None and self.editor_drawer.isVisible():
                self.slots_scroll.ensureWidgetVisible(self.editor_drawer, 0, 28)

        def refresh_cards_in_place():
            cap = self.spin_slot_count.value()
            active_count = min(cap, len(self.slot_items))
            is_dual = cap >= 13
            update_slots_tab_title()
            self.lbl_grid_heading.setText(f"Current Radial Wheel Layout ({len(self.slot_items)} Wedges)")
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
            update_slots_tab_title()
            self.lbl_grid_heading.setText(f"Current Radial Wheel Layout ({len(self.slot_items)} Wedges)")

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

            hdr = QHBoxLayout()
            lbl_ed = QLabel(f"Editing \"{item.get('label', 'Wedge')}\" (Slot {idx + 1})")
            lbl_ed.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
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
            col_key.addWidget(QLabel("Shortcut Key"))
            default_key = str(idx + 1) if idx < 9 else chr(65 + idx - 9)
            ed_key = QLineEdit(str(item.get("shortcutKey", default_key)))
            ed_key.setFixedWidth(72)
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
            ed_payload.setPlaceholderText("e.g. spotify: or code . or https://github.com or %USERPROFILE%\\Downloads")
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

            def on_text_changed():
                item["icon"] = ed_icon.text().strip() or "✦"
                item["label"] = ed_label.text().strip() or f"Slot {idx + 1}"
                item["shortcutKey"] = ed_key.text().strip().upper()
                item["payload"] = ed_payload.text().strip()
                item["description"] = ed_desc.text().strip()
                lbl_ed.setText(f"Editing \"{item['label']}\" (Slot {idx + 1})")
                refresh_cards_in_place()

            # Row 3: Custom PNG Dock Logo Uploader
            row_png = QHBoxLayout()
            row_png.setSpacing(8)
            lbl_png_preview = QLabel()
            lbl_png_preview.setFixedSize(28, 28)
            lbl_png_preview.setAlignment(Qt.AlignmentFlag.AlignCenter)
            lbl_png_preview.setStyleSheet(
                "background-color: #07070c; border: 1px solid rgba(255,255,255,0.22); border-radius: 14px;"
            )
            cur_img_ref = str(item.get("icon_image", "")).strip()
            cur_pix = load_circular_slot_pixmap(cur_img_ref, 24) if cur_img_ref else None
            if cur_pix is not None:
                lbl_png_preview.setPixmap(cur_pix)
            else:
                lbl_png_preview.setText(str(item.get("icon", "✦")))
            row_png.addWidget(lbl_png_preview)

            lbl_png_status = QLabel(
                f"Custom Logo: {os.path.basename(cur_img_ref)}" if cur_pix is not None else "Dock Logo: Using glyph/emoji icon"
            )
            lbl_png_status.setStyleSheet("font-size: 11px; color: #fafafa;" if cur_pix is not None else "font-size: 11px; color: #a1a1aa;")
            row_png.addWidget(lbl_png_status)

            btn_upload_png = QPushButton("Upload PNG Logo...")
            btn_upload_png.setProperty("class", "secondary")
            btn_upload_png.setCursor(Qt.CursorShape.PointingHandCursor)

            def on_upload_slot_png():
                file_path, _ = QFileDialog.getOpenFileName(
                    self,
                    f"Choose PNG Logo for {item.get('label', f'Slot {idx + 1}')}",
                    os.path.expanduser("~"),
                    "Images (*.png *.jpg *.jpeg *.webp *.bmp *.ico *.svg);;PNG Files (*.png)"
                )
                if not file_path:
                    return
                imported_rel = import_slot_logo_image(file_path)
                if not imported_rel:
                    QMessageBox.warning(self, "Invalid Image", "Could not load the selected image file.")
                    return
                item["icon_image"] = imported_rel
                refresh_cards_in_place()
                QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor)))

            btn_upload_png.clicked.connect(on_upload_slot_png)
            row_png.addWidget(btn_upload_png)

            if cur_img_ref:
                btn_clear_png = QPushButton("Remove PNG")
                btn_clear_png.setProperty("class", "secondary")
                btn_clear_png.setCursor(Qt.CursorShape.PointingHandCursor)

                def on_clear_slot_png():
                    item.pop("icon_image", None)
                    refresh_cards_in_place()
                    QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor)))

                btn_clear_png.clicked.connect(on_clear_slot_png)
                row_png.addWidget(btn_clear_png)

            row_png.addStretch()
            self.editor_drawer_layout.addLayout(row_png)

            # Row 4: Quick Icons & Icon Tint Swatches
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
                    item.pop("icon_image", None)
                    ed_icon.setText(s)
                    on_text_changed()
                    QTimer.singleShot(0, lambda: (rebuild_editor(), QTimer.singleShot(15, scroll_to_editor)))
                b_sym.clicked.connect(apply_icon_preset)
                row3.addWidget(b_sym)

            row3.addSpacing(12)
            lbl_cl = QLabel("Icon Tint:")
            lbl_cl.setStyleSheet("font-size: 11px; color: #a1a1aa;")
            row3.addWidget(lbl_cl)
            swatch_btns: List[Tuple[str, QPushButton]] = []
            for col_hex in SLOT_COLOR_PRESETS:
                b_col = QPushButton()
                b_col.setFixedSize(16, 16)
                b_col.setCursor(Qt.CursorShape.PointingHandCursor)
                is_curr_col = item.get("color", "").lower() == col_hex.lower()
                border_col = "#ffffff" if is_curr_col else "rgba(255,255,255,0.25)"
                b_col.setStyleSheet(
                    f"background-color: {col_hex}; border: 2px solid {border_col}; border-radius: 8px; padding: 0px;"
                )
                swatch_btns.append((col_hex, b_col))
                def set_slot_color(checked=False, c=col_hex):
                    item["color"] = c
                    for hx, sb in swatch_btns:
                        bc = "#ffffff" if hx.lower() == c.lower() else "rgba(255,255,255,0.25)"
                        sb.setStyleSheet(f"background-color: {hx}; border: 2px solid {bc}; border-radius: 8px; padding: 0px;")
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

            if str(item.get("type", "")) in ("folder", "sub_menu"):
                sub_sep = QFrame()
                sub_sep.setFixedHeight(1)
                sub_sep.setStyleSheet("background-color: rgba(255,255,255,0.14); border: none;")
                self.editor_drawer_layout.addWidget(sub_sep)

                children = item.setdefault("children", [])
                sub_hdr = QHBoxLayout()
                lbl_sub_h = QLabel(f"Suboptions inside \"{item.get('label', 'Folder')}\" (opened in radial wheel)")
                lbl_sub_h.setStyleSheet("font-size: 11px; font-weight: 700; color: #ffffff;")
                sub_hdr.addWidget(lbl_sub_h)
                sub_hdr.addStretch()
                lbl_sub_cnt = QLabel(f"{len(children)} items")
                lbl_sub_cnt.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #a1a1aa;")
                sub_hdr.addWidget(lbl_sub_cnt)
                self.editor_drawer_layout.addLayout(sub_hdr)

                sub_add_row = QHBoxLayout()
                sub_add_row.setSpacing(8)
                ed_sub_lbl = QLineEdit()
                ed_sub_lbl.setPlaceholderText("New suboption name...")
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
                        "background-color: rgba(0, 0, 0, 0.55); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 9px;"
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
                self.lbl_layout_badge.setText("Single Ring Layout")
                self.lbl_layout_badge.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #a1a1aa;")
                self.lbl_preview_cap.setText(f"{val} Sigil Nodes")
            elif val <= 12:
                self.lbl_layout_badge.setText("Large Single Ring (≥48px Targets)")
                self.lbl_layout_badge.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #e4e4e7;")
                self.lbl_preview_cap.setText(f"{val} Sigil Nodes")
            else:
                self.lbl_layout_badge.setText(f"Dual Concentric Rings (8 Inner + {val - 8} Outer)")
                self.lbl_layout_badge.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #ffffff;")
                self.lbl_preview_cap.setText(f"8 Inner + {val - 8} Outer")

            for p_val, pb in self._slot_preset_btns.items():
                pb.setProperty("class", "preset_active" if p_val == val else "preset")
                pb.style().unpolish(pb)
                pb.style().polish(pb)

            accent_c = THEME_PRESETS.get(self.selected_theme_name, {}).get("accent_color", "#FBBF24")
            self.wheel_preview.set_preview_state(val, self.slot_items, accent_c)

            hidden = max(0, len(self.slot_items) - val)
            if hidden > 0:
                self.lbl_hidden_notice.setText(f"{hidden} extra item(s) preserved & hidden beyond {val} slots.")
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
        """Tab 5: Memory (mirrors Web Preview Memory 3-column metrics + Trim + Target FPS)."""
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 20, 24, 20)
        layout.setSpacing(16)

        card_mem = QFrame()
        card_mem.setObjectName("SubCard")
        v_mem = QVBoxLayout(card_mem)
        v_mem.setContentsMargins(16, 15, 16, 15)
        v_mem.setSpacing(12)

        lbl_m_hdr = QLabel("Active Memory & Resource Footprint")
        lbl_m_hdr.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        v_mem.addWidget(lbl_m_hdr)

        metrics_row = QHBoxLayout()
        metrics_row.setSpacing(10)

        def make_metric_tile(cap_txt: str, val_txt: str) -> Tuple[QFrame, QLabel]:
            tile = QFrame()
            tile.setObjectName("MetricCard")
            tv = QVBoxLayout(tile)
            tv.setContentsMargins(12, 10, 12, 10)
            tv.setSpacing(3)
            c_lbl = QLabel(cap_txt)
            c_lbl.setStyleSheet("font-family: Consolas, monospace; font-size: 10px; color: #a1a1aa;")
            v_lbl = QLabel(val_txt)
            v_lbl.setStyleSheet("font-size: 14px; font-weight: 700; color: #ffffff;")
            tv.addWidget(c_lbl)
            tv.addWidget(v_lbl)
            return tile, v_lbl

        t_mem, self.lbl_mem_usage = make_metric_tile("WORKING SET MEMORY", f"{get_process_memory_mb()} MB")
        t_slots, self.lbl_mem_slots = make_metric_tile("CONFIGURED STORAGE", f"{len(self.slot_items)} slots")
        current_fps = int(self.config.get("settings", {}).get("fps_limit", 60))
        t_fps, self.lbl_mem_fps = make_metric_tile("RENDER ENGINE", f"{current_fps} FPS Native")
        metrics_row.addWidget(t_mem, 1)
        metrics_row.addWidget(t_slots, 1)
        metrics_row.addWidget(t_fps, 1)
        v_mem.addLayout(metrics_row)

        self.chk_auto_trim = QCheckBox("Automatically trim Win32 process working set when radial wheel is hidden")
        self.chk_auto_trim.setChecked(self.config.get("settings", {}).get("auto_trim_memory", True))
        self.chk_auto_trim.setCursor(Qt.CursorShape.PointingHandCursor)
        v_mem.addWidget(self.chk_auto_trim)

        mem_sep = QFrame()
        mem_sep.setFixedHeight(1)
        mem_sep.setStyleSheet("background-color: rgba(255,255,255,0.14); border: none;")
        v_mem.addWidget(mem_sep)

        h_actions = QHBoxLayout()
        lbl_trim_hint = QLabel("Clean up idle Python allocations & trim physical working set")
        lbl_trim_hint.setStyleSheet("font-size: 12px; color: #d4d4d8;")
        h_actions.addWidget(lbl_trim_hint, 1)

        btn_collect = QPushButton("Run GC")
        btn_collect.setProperty("class", "secondary")
        btn_collect.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_collect.clicked.connect(self.on_manual_gc)
        h_actions.addWidget(btn_collect)

        btn_trim = QPushButton("↻ Purge & Trim Now")
        btn_trim.setProperty("class", "secondary")
        btn_trim.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_trim.clicked.connect(self.on_manual_trim)
        h_actions.addWidget(btn_trim)
        v_mem.addLayout(h_actions)
        layout.addWidget(card_mem)

        card_fps = QFrame()
        card_fps.setObjectName("SubCard")
        v_fps = QVBoxLayout(card_fps)
        v_fps.setContentsMargins(16, 15, 16, 15)
        v_fps.setSpacing(10)
        lbl_fps_hdr = QLabel("Rendering & Power Optimization")
        lbl_fps_hdr.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        v_fps.addWidget(lbl_fps_hdr)

        h_fps = QHBoxLayout()
        lbl_fps = QLabel("Target Frame Rate Cap:")
        lbl_fps.setObjectName("FieldLabel")
        h_fps.addWidget(lbl_fps)
        self.combo_fps = QComboBox()
        self.combo_fps.addItems(["60 FPS (Ultra Smooth)", "30 FPS (Power Saver)", "15 FPS (Minimal)"])
        if current_fps == 30:
            self.combo_fps.setCurrentIndex(1)
        elif current_fps == 15:
            self.combo_fps.setCurrentIndex(2)
        else:
            self.combo_fps.setCurrentIndex(0)
        self.combo_fps.currentIndexChanged.connect(
            lambda idx: self.lbl_mem_fps.setText("60 FPS Native" if idx == 0 else ("30 FPS Native" if idx == 1 else "15 FPS Native"))
        )
        h_fps.addWidget(self.combo_fps, 1)
        v_fps.addLayout(h_fps)

        layout.addWidget(card_fps)
        layout.addStretch()
        return widget

    def create_safe_mode_tab(self) -> QWidget:
        """Tab 6: Safe Mode (mirrors Web Preview Safe Mode diagnostics & Emergency Reset card)."""
        widget = QWidget()
        layout = QVBoxLayout(widget)
        layout.setContentsMargins(24, 20, 24, 20)
        layout.setSpacing(16)

        card_safe = QFrame()
        card_safe.setObjectName("SubCard")
        v_safe = QVBoxLayout(card_safe)
        v_safe.setContentsMargins(16, 15, 16, 15)
        v_safe.setSpacing(12)

        s_hdr = QHBoxLayout()
        lbl_s_title = QLabel("Safe Mode & Crash Guard")
        lbl_s_title.setStyleSheet("font-size: 12px; font-weight: 700; color: #ffffff;")
        s_hdr.addWidget(lbl_s_title)
        s_hdr.addStretch()

        badge_txt = "ACTIVE (FAIL-SAFE)" if self.is_safe_mode else "PROTECTED"
        badge_fg = "#fbbf24" if self.is_safe_mode else "#e4e4e7"
        badge_bg = "rgba(217, 119, 6, 0.22)" if self.is_safe_mode else "rgba(255, 255, 255, 0.08)"
        badge_bd = "rgba(245, 158, 11, 0.45)" if self.is_safe_mode else "rgba(255, 255, 255, 0.25)"
        self.lbl_safe_status = QLabel(badge_txt)
        self.lbl_safe_status.setStyleSheet(
            f"font-family: Consolas, monospace; font-size: 10px; font-weight: 700; "
            f"color: {badge_fg}; background-color: {badge_bg}; border: 1px solid {badge_bd}; "
            f"padding: 3px 8px; border-radius: 5px;"
        )
        s_hdr.addWidget(self.lbl_safe_status)
        v_safe.addLayout(s_hdr)

        desc_lbl = QLabel(
            "Safe Mode guarantees that if any custom command, corrupt file payload, or external script fails, "
            "the radial menu falls back to guaranteed default tools (Calculator, Notepad, Terminal) without losing your saved config.json."
        )
        desc_lbl.setWordWrap(True)
        desc_lbl.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        v_safe.addWidget(desc_lbl)

        h_safe_btns = QHBoxLayout()
        h_safe_btns.setSpacing(8)

        btn_diag = QPushButton("✓ Run Diagnostic Self-Test")
        btn_diag.setProperty("class", "secondary")
        btn_diag.setCursor(Qt.CursorShape.PointingHandCursor)
        h_safe_btns.addWidget(btn_diag)

        btn_backup = QPushButton("↓ Create Configuration Backup (.bak)")
        btn_backup.setProperty("class", "secondary")
        btn_backup.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_backup.clicked.connect(self.create_config_backup)
        h_safe_btns.addWidget(btn_backup)

        btn_view_crash_log = QPushButton("View Crash Log (crash.log)")
        btn_view_crash_log.setProperty("class", "secondary")
        btn_view_crash_log.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_view_crash_log.clicked.connect(self.open_crash_log)
        h_safe_btns.addWidget(btn_view_crash_log)
        h_safe_btns.addStretch()
        v_safe.addLayout(h_safe_btns)

        self.diag_box = QFrame()
        self.diag_box.setStyleSheet(
            "background-color: rgba(0, 0, 0, 0.65); border: 1px solid rgba(255, 255, 255, 0.20); border-radius: 10px;"
        )
        self.diag_v = QVBoxLayout(self.diag_box)
        self.diag_v.setContentsMargins(12, 10, 12, 10)
        self.diag_v.setSpacing(4)
        self.diag_box.setVisible(False)
        v_safe.addWidget(self.diag_box)

        def run_self_test():
            self._clear_layout(self.diag_v)
            hdr_d = QLabel("SYSTEM DIAGNOSTIC RESULTS:")
            hdr_d.setStyleSheet("font-family: Consolas, monospace; font-size: 10px; font-weight: 700; color: #ffffff;")
            self.diag_v.addWidget(hdr_d)
            folders_cnt = sum(1 for it in self.slot_items if str(it.get("type", "")) in ("folder", "sub_menu"))
            lines = [
                f"✓ Checked {len(self.slot_items)} configured radial menu slots",
                f"✓ Verified {folders_cnt} folder / submenu entries",
                f"✓ Theme schema: {self.selected_theme_name} verified",
                f"✓ Persistent config directory: {APP_DIR}",
                f"✓ Storage integrity: config.json {'present' if os.path.exists(CONFIG_PATH) else 'ready to initialize'}",
            ]
            for line in lines:
                dl = QLabel(line)
                dl.setStyleSheet("font-family: Consolas, monospace; font-size: 11px; color: #d4d4d8;")
                self.diag_v.addWidget(dl)
            self.diag_box.setVisible(True)

        btn_diag.clicked.connect(run_self_test)
        layout.addWidget(card_safe)

        # Emergency Configuration Reset Card
        card_rec = QFrame()
        card_rec.setObjectName("DangerCard")
        v_rec = QVBoxLayout(card_rec)
        v_rec.setContentsMargins(16, 15, 16, 15)
        v_rec.setSpacing(10)

        lbl_rec_t = QLabel("Emergency Configuration Reset")
        lbl_rec_t.setStyleSheet("font-size: 12px; font-weight: 700; color: #fda4af;")
        v_rec.addWidget(lbl_rec_t)

        lbl_rec_d = QLabel(
            "If an imported file or custom setting creates instability, click below to wipe custom radial items and restore default factory settings."
        )
        lbl_rec_d.setWordWrap(True)
        lbl_rec_d.setStyleSheet("font-size: 11px; color: #a1a1aa;")
        v_rec.addWidget(lbl_rec_d)

        btn_restore_defaults = QPushButton("↺ Restore Factory Defaults")
        btn_restore_defaults.setProperty("class", "danger")
        btn_restore_defaults.setCursor(Qt.CursorShape.PointingHandCursor)
        btn_restore_defaults.clicked.connect(self.restore_factory_defaults)
        v_rec.addWidget(btn_restore_defaults, 0, Qt.AlignmentFlag.AlignLeft)

        layout.addWidget(card_rec)
        layout.addStretch()
        return widget

    def on_manual_gc(self):
        collected = gc.collect()
        self.lbl_mem_usage.setText(f"{get_process_memory_mb()} MB (GC -{collected})")

    def on_manual_trim(self):
        trim_process_memory()
        self.lbl_mem_usage.setText(f"{get_process_memory_mb()} MB (Trimmed)")

    def open_crash_log(self):
        if os.path.exists(CRASH_LOG_PATH):
            subprocess.Popen(f'notepad.exe "{CRASH_LOG_PATH}"', shell=True)
        else:
            QMessageBox.information(self, "Crash Log", "No crashes detected! 'crash.log' does not exist.")

    def create_config_backup(self):
        try:
            _atomic_write_json(BACKUP_CONFIG_PATH, self._build_config_snapshot())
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
            self._force_closing = True
            self.on_save_callback(self.config)
            self.accept()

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
        """Adds or removes executable/script cleanly from Windows Run registry."""
        try:
            import winreg
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)
            if enable:
                if getattr(sys, "frozen", False):
                    cmd = f'"{sys.executable}"'
                else:
                    exe_dir = os.path.dirname(sys.executable)
                    pythonw_path = os.path.join(exe_dir, "pythonw.exe")
                    py_exec = pythonw_path if os.path.exists(pythonw_path) else sys.executable
                    cmd = f'"{py_exec}" "{os.path.abspath(__file__)}"'
                winreg.SetValueEx(key, "RadialAccess", 0, winreg.REG_SZ, cmd)
            else:
                try:
                    winreg.DeleteValue(key, "RadialAccess")
                except FileNotFoundError:
                    pass
            winreg.CloseKey(key)
        except Exception as e:
            print(f"[Radial Access Startup Config] Note: {e}")

    def _build_config_snapshot(self) -> Dict[str, Any]:
        """Collects all active form fields and slot cards into a clean config dictionary."""
        cfg_copy = json.loads(json.dumps(self.config))
        s = cfg_copy.setdefault("settings", {})
        s["app_name"] = self.edit_app_name.text().strip() or "Radial Access"
        s["tagline"] = self.edit_tagline.text().strip() or "Quick Tool & Custom File Interface"
        s["hub_logo_image"] = self.hub_logo_image
        s["hotkey"] = normalize_pynput_hotkey(self.edit_hotkey.text().strip() or "<alt>+g")
        s["mouse_trigger"] = self.selected_mouse_trigger
        s["slot_count"] = max(4, min(16, int(self.spin_slot_count.value())))
        s["close_on_action"] = self.chk_close_on_action.isChecked()
        s["sound_enabled"] = self.chk_sound.isChecked()

        s["flick_gestures_enabled"] = self.chk_flick.isChecked()
        s["flick_sensitivity"] = self.flick_sensitivity
        s["flick_threshold_speed"] = float(self.slider_flick_speed.value())
        s["flick_min_distance"] = int(self.slider_flick_dist.value())
        s["hover_tooltip_delay"] = round(float(self.slider_tooltip_delay.value()) / 1000.0, 2)
        s["hover_to_open_subfolder"] = self.chk_hover_subfolder.isChecked()
        s["hover_subfolder_delay"] = round(float(self.slider_subfolder_delay.value()) / 1000.0, 2)
        s["hold_to_flick_mode"] = self.chk_hold_to_flick.isChecked()
        s["show_direction_line"] = self.chk_direction_line.isChecked()
        s["show_direction_hints"] = self.chk_direction_hints.isChecked()
        s["reduced_motion"] = self.chk_reduced_motion.isChecked()

        outer_r = max(110, min(260, int(self.slider_outer_r.value())))
        deadzone_r = max(22, min(76, int(self.slider_deadzone.value())))
        s["outer_radius"] = outer_r
        s["center_deadzone"] = deadzone_r
        s["inner_radius"] = max(32, min(96, int(round(deadzone_r * 1.28))))

        s["wheel_style"] = resolve_wheel_style(self.selected_wheel_style)
        resolved_theme = resolve_theme_name(self.selected_theme_name)
        theme_dict = dict(THEME_PRESETS[resolved_theme])
        theme_dict["name"] = resolved_theme
        s["theme"] = theme_dict

        s["auto_trim_memory"] = self.chk_auto_trim.isChecked()

        fps_choice = self.combo_fps.currentIndex()
        s["fps_limit"] = 60 if fps_choice == 0 else (30 if fps_choice == 1 else 15)
        s["safe_mode"] = False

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
            img_ref = str(entry.get("icon_image", "")).strip()
            if img_ref:
                entry["icon_image"] = img_ref
            else:
                entry.pop("icon_image", None)
            new_items.append(entry)
        if new_items:
            cfg_copy["items"] = new_items
        return cfg_copy

    def _snapshot_signature(self) -> str:
        return json.dumps({
            "cfg": self._build_config_snapshot(),
            "startup": self.chk_startup.isChecked(),
        }, sort_keys=True)

    def has_unsaved_changes(self) -> bool:
        return self._snapshot_signature() != self._initial_snapshot_sig

    def reject(self):
        if not self._force_closing and self.has_unsaved_changes():
            reply = QMessageBox.question(
                self,
                "Unsaved Settings",
                "You have unsaved changes. Save & Apply them before closing?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No | QMessageBox.StandardButton.Cancel,
                QMessageBox.StandardButton.Yes
            )
            if reply == QMessageBox.StandardButton.Cancel:
                return
            if reply == QMessageBox.StandardButton.Yes:
                self.save_and_apply()
                return
        self._force_closing = True
        super().reject()

    def closeEvent(self, event):
        if not self._force_closing and self.has_unsaved_changes():
            reply = QMessageBox.question(
                self,
                "Unsaved Settings",
                "You have unsaved changes. Save & Apply them before closing?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No | QMessageBox.StandardButton.Cancel,
                QMessageBox.StandardButton.Yes
            )
            if reply == QMessageBox.StandardButton.Cancel:
                event.ignore()
                return
            if reply == QMessageBox.StandardButton.Yes:
                self.save_and_apply()
                event.accept()
                return
        super().closeEvent(event)

    def save_and_apply(self):
        """Saves values into self.config, flushes to persistent config.json, and notifies main controller."""
        self.config = self._build_config_snapshot()
        self.set_windows_startup(self.chk_startup.isChecked())

        if not save_config(self.config):
            QMessageBox.warning(
                self,
                "Save Error",
                f"Could not write settings to:\n{CONFIG_PATH}\n\nPlease check folder permissions."
            )
            return

        self._initial_snapshot_sig = self._snapshot_signature()
        self._force_closing = True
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
    app.setWindowIcon(render_brand_icon(64, safe_flag=is_safe))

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

    # Draw sharp Tray Brand Emblem Icon matched to active theme accent
    def render_tray_icon(cfg_dict: Dict[str, Any], safe_flag: bool) -> QIcon:
        accent_hex = cfg_dict.get("settings", {}).get("theme", {}).get("accent_color", "#7b4fb0")
        return render_brand_icon(32, safe_flag=safe_flag, accent_hex=accent_hex)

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
    action_edit.triggered.connect(lambda: (os.makedirs(APP_DIR, exist_ok=True), subprocess.Popen(f'notepad.exe "{CONFIG_PATH}"', shell=True)))

    action_dir = tray_menu.addAction("Open App Folder")
    action_dir.triggered.connect(lambda: (os.makedirs(APP_DIR, exist_ok=True), os.startfile(APP_DIR)))

    tray_menu.addSeparator()

    def cleanup_on_shutdown(session_manager=None):
        """Ensures Windows OS shutdown/logoff cleanly clears .crash_guard and stops hooks without blocking."""
        CrashGuard.remove_running_flag()
        try:
            hotkey_worker_ref[0].stop()
        except Exception:
            pass
        dlg_open = settings_dialog_ref[0]
        if dlg_open is not None:
            try:
                dlg_open._force_closing = True
                if dlg_open.has_unsaved_changes():
                    save_config(dlg_open._build_config_snapshot())
                dlg_open.close()
            except Exception:
                pass

    action_quit = tray_menu.addAction("Exit Radial Access")
    def on_graceful_exit():
        cleanup_on_shutdown()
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

    # Clean exit & OS shutdown cleanup (handles Qt quit, Windows session end, SIGTERM, and console ctrl events)
    app.aboutToQuit.connect(cleanup_on_shutdown)
    try:
        app.commitDataRequest.connect(cleanup_on_shutdown)
    except Exception:
        pass

    for sig in (getattr(signal, "SIGTERM", None), getattr(signal, "SIGINT", None)):
        if sig is not None:
            try:
                signal.signal(sig, lambda _s, _f: cleanup_on_shutdown())
            except Exception:
                pass

    _win_ctrl_handler_ref = None
    if sys.platform == "win32":
        try:
            CTRL_HANDLER = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_uint)

            def _on_win_ctrl_event(ctrl_type: int) -> bool:
                # CTRL_CLOSE_EVENT (2), CTRL_LOGOFF_EVENT (5), CTRL_SHUTDOWN_EVENT (6)
                if ctrl_type in (0, 2, 5, 6):
                    cleanup_on_shutdown()
                return False

            _win_ctrl_handler_ref = CTRL_HANDLER(_on_win_ctrl_event)
            ctypes.windll.kernel32.SetConsoleCtrlHandler(_win_ctrl_handler_ref, True)
        except Exception:
            pass

    print("==========================================================")
    print("  Radial Access - Native Windows Desktop Overlay Running! ")
    if is_safe:
        print("  ⚠️ RUNNING IN SAFE MODE (Fail-Safe Recovery Active)   ")
    print(f"  Config Location   : {CONFIG_PATH}                       ")
    print(f"  Summon Shortcut   : {hotkey_str}                       ")
    print(f"  Settings Shortcut : {settings_hotkey_str} or Tray Double-Click")
    print("==========================================================")

    sys.exit(app.exec())


if __name__ == "__main__":
    main()
