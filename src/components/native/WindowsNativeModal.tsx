import React, { useState } from 'react';
import { RadialItem, RadialSettings, RadialTheme, UserFolder } from '../../types/radial';
import { THEME_CONFIG, mixHex, normalizeThemeId } from '../../utils/themeConfig';
import {
  X,
  Download,
  Copy,
  Check,
  Terminal,
  FileCode,
  Package,
  Sparkles,
  ExternalLink,
  ChevronRight,
  Monitor,
  Flame,
} from 'lucide-react';

interface WindowsNativeModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: RadialSettings;
  menuItems: RadialItem[];
  folders: UserFolder[];
}

export const WindowsNativeModal: React.FC<WindowsNativeModalProps> = ({
  isOpen,
  onClose,
  settings,
  menuItems,
  folders,
}) => {
  const [activeTab, setActiveTab] = useState<'guide' | 'config' | 'run_bat' | 'build_bat' | 'main_py'>('guide');
  const [copied, setCopied] = useState<string | null>(null);

  if (!isOpen) return null;

  // Convert web radial configuration into Python native config.json format
  const generateNativeConfig = () => {
    // Map web items into python config items
    const mapItems = (items: RadialItem[]): any[] => {
      return items.map((item) => {
        let type = 'command';
        let payload = '';

        if (item.type === 'sub_menu') {
          type = 'sub_menu';
        } else if (item.type === 'folder') {
          type = 'folder';
          payload = 'explorer';
        } else if (item.toolId === 'calculator') {
          type = 'system';
          payload = 'calc';
        } else if (item.toolId === 'notes') {
          type = 'system';
          payload = 'notepad';
        } else if (item.toolId === 'timer') {
          type = 'command';
          payload = 'start ms-clock:';
        } else if (item.toolId === 'formatter') {
          type = 'command';
          payload = 'notepad.exe';
        } else if (item.customPayload?.startsWith('http')) {
          type = 'url';
          payload = item.customPayload;
        } else if (item.customPayload) {
          type = 'command';
          payload = item.customPayload;
        } else {
          type = 'system';
          payload = 'calc';
        }

        const mapped: any = {
          id: item.id,
          label: item.label,
          icon: item.icon ? '✦' : '•',
          color: item.color || '#0284c7',
          type,
          payload,
          description: item.description || item.label,
        };

        if (item.children && item.children.length > 0) {
          mapped.children = mapItems(item.children);
        }

        return mapped;
      });
    };

    const themeKey: RadialTheme = normalizeThemeId(settings.theme);
    const webTheme = THEME_CONFIG[themeKey];
    const accentColor = webTheme.accent;
    const accentBright = mixHex(accentColor, '#ffffff', 0.18);
    const subfolderAccent = webTheme.subfolderAccent;
    const subfolderBright = mixHex(subfolderAccent, '#ffffff', 0.18);

    const formatHotkeyForPynput = (hk?: string): string => {
      if (!hk) return '<alt>+g';
      const parts = hk
        .split('+')
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean);
      return parts
        .map((p) => (p === 'alt' || p === 'ctrl' || p === 'shift' || p === 'space' ? `<${p}>` : p))
        .join('+');
    };

    const rawTrigger = settings.mouseTrigger || settings.activationTrigger || 'none';
    const nativeMouseTrigger =
      rawTrigger === 'hotkey_only' || rawTrigger === 'floating_button' || rawTrigger === 'space_drag'
        ? 'none'
        : rawTrigger;

    const nativeJson = {
      settings: {
        app_name: settings.customRadialName || 'Radial Access',
        tagline: settings.customRadialTagline || 'Quick Tool & Custom File Interface',
        hub_logo_image: settings.customRadialLogoUrl || '',
        hotkey: formatHotkeyForPynput(settings.globalHotkey),
        mouse_trigger: nativeMouseTrigger,
        slot_count: settings.slotCount || 8,
        layout: settings.layoutMode || 'auto',
        settings_hotkey: '<ctrl>+<alt>+s',
        outer_radius: settings.outerRadius || 180,
        inner_radius: settings.innerRadius || 56,
        center_deadzone: settings.centerDeadzone || 44,
        fps_limit: 60,
        theme: {
          name: webTheme.name,
          background: webTheme.bgHex,
          background_alpha: 248,
          slice_default: webTheme.surfaceHex,
          slice_hover: mixHex(webTheme.surfaceHex, accentColor, 0.28),
          accent_color: accentColor,
          accent_bright: accentBright,
          accent_secondary: subfolderAccent,
          subfolder_accent: subfolderAccent,
          subfolder_bright: subfolderBright,
          subfolder_slice_default: mixHex(webTheme.surfaceHex, subfolderAccent, 0.10),
          subfolder_slice_hover: mixHex(webTheme.surfaceHex, subfolderAccent, 0.30),
          text_primary: webTheme.textHex,
          text_secondary: mixHex(webTheme.textHex, accentColor, 0.42),
          border_color: accentColor,
        },
        flick_gestures_enabled: settings.flickGestureEnabled ?? true,
        flick_sensitivity: settings.flickSensitivity || 'normal',
        hold_to_flick_mode: settings.holdToFlickMode ?? true,
        show_direction_line: settings.showDirectionLine ?? true,
        show_direction_hints: settings.showDirectionHints ?? true,
        reduced_motion: settings.reducedMotion ?? false,
        context_switching_enabled: true,
        flick_threshold_speed:
          settings.flickSensitivity === 'high'
            ? 350.0
            : settings.flickSensitivity === 'relaxed'
            ? 600.0
            : 450.0,
        flick_min_distance: 50,
        hover_tooltip_delay: 0.35,
        hover_to_open_subfolder: settings.hoverToOpenSubfolder ?? true,
        hover_subfolder_delay: Number(((settings.subfolderHoverDelayMs ?? 320) / 1000).toFixed(2)),
        close_on_action: true,
        sound_enabled: settings.soundEnabled ?? false,
        auto_trim_memory: true,
        safe_mode: false,
      },
      items: mapItems(menuItems),
    };

    return JSON.stringify(nativeJson, null, 2);
  };

  const configContent = generateNativeConfig();

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleDownloadConfig = () => {
    const blob = new Blob([configContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const runBatCode = `@echo off
title Radial Access - Native Windows Launcher
cd /d "%~dp0"

echo [*] Checking Python...
where python >nul 2>nul || (echo [ERROR] Python 3 not found in PATH! & pause & exit /b 1)

echo [*] Installing dependencies (PyQt6, pynput)...
pip install -r requirements.txt --quiet

echo [*] Starting Radial Access Native Overlay...
echo [*] Global Hotkey: ${settings.globalHotkey || 'Alt+G'}
python main.py
`;

  const buildBatCode = `@echo off
title Radial Access - Build Windows Executable (.exe)
cd /d "%~dp0"

pip install pyinstaller PyQt6 pynput --quiet
echo [*] Compiling single-file native executable...

pyinstaller --noconsole ^
            --onefile ^
            --name "RadialAccess" ^
            --add-data "config.json;." ^
            --clean ^
            main.py

echo.
echo SUCCESS! Your standalone executable is located at:
echo dist\\RadialAccess.exe
pause
`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md modal-backdrop-enter">
      <div className="bg-neutral-950/85 backdrop-blur-2xl border border-white/25 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden modal-panel-enter">
        {/* Header */}
        <div className="px-7 py-5 border-b border-white/15 flex items-center justify-between bg-black/45">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/25 flex items-center justify-center text-white">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-semibold text-white tracking-tight">
                  Radial Access for Windows
                </h2>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300 border border-white/20">
                  PyQt6 Desktop
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Run natively on your Windows PC outside the browser with global hotkey and gestures
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-7 border-b border-white/15 bg-black/35 flex items-center justify-center gap-4 overflow-x-auto">
          <button
            onClick={() => setActiveTab('guide')}
            className={`px-3 py-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'guide'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Setup & Run Guide</span>
          </button>
          <button
            onClick={() => setActiveTab('config')}
            className={`px-3 py-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'config'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>Export config.json</span>
          </button>
          <button
            onClick={() => setActiveTab('run_bat')}
            className={`px-3 py-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'run_bat'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>run.bat</span>
          </button>
          <button
            onClick={() => setActiveTab('build_bat')}
            className={`px-3 py-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'build_bat'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>build_exe.bat</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-7 space-y-6">
          {activeTab === 'guide' && (
            <div className="space-y-6">
              {/* Highlight Banner */}
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/20 flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-white shrink-0 mt-0.5" />
                <div className="text-xs text-zinc-300 leading-relaxed">
                  <span className="font-semibold text-white">All Python files are ready in your project:</span> Check the <code className="text-white font-mono bg-black/60 px-1.5 py-0.5 rounded border border-white/20">python-native/</code> directory for <code className="text-zinc-200">main.py</code>, <code className="text-zinc-200">config.json</code>, <code className="text-zinc-200">run.bat</code>, and <code className="text-zinc-200">build_exe.bat</code>.
                </div>
              </div>

              {/* 3 Simple Steps */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-2">
                  <div className="w-7 h-7 rounded-lg bg-white text-neutral-950 font-bold flex items-center justify-center text-xs">
                    1
                  </div>
                  <h3 className="text-xs font-semibold text-white">1-Click Launch</h3>
                  <p className="text-[11px] text-zinc-400 leading-normal">
                    Double-click <code className="text-zinc-200 font-mono">python-native\run.bat</code> on your Windows PC. It checks Python and launches immediately.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-2">
                  <div className="w-7 h-7 rounded-lg bg-white text-neutral-950 font-bold flex items-center justify-center text-xs">
                    2
                  </div>
                  <h3 className="text-xs font-semibold text-white">Global Hotkey & Flick</h3>
                  <p className="text-[11px] text-zinc-400 leading-normal">
                    Press <kbd className="px-1.5 py-0.5 bg-black/60 border border-white/20 rounded text-white font-mono text-[10px]">Alt + G</kbd> anywhere in Windows! The wheel spawns directly at your cursor tip. Flick or click to trigger.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-2">
                  <div className="w-7 h-7 rounded-lg bg-white text-neutral-950 font-bold flex items-center justify-center text-xs">
                    3
                  </div>
                  <h3 className="text-xs font-semibold text-white">Build Standalone .EXE</h3>
                  <p className="text-[11px] text-zinc-400 leading-normal">
                    Double-click <code className="text-zinc-200 font-mono">python-native\build_exe.bat</code> to compile into <code className="text-zinc-200">dist\RadialAccess.exe</code>.
                  </p>
                </div>
              </div>

              {/* Native Windows Capabilities */}
              <div className="border border-white/15 rounded-xl p-4 bg-white/[0.03] space-y-3">
                <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-white" />
                  <span>Native Windows Capabilities Included</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-zinc-300">
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>Launches any Windows .EXE program or shortcut</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>Opens folders directly in Windows File Explorer</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>Fires commands in PowerShell / Windows Terminal</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>Full sub-menu folder drilldown with Back button</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>System tray icon with quick settings & config reload</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>Runs silently with minimal idle CPU footprint</span>
                  </div>
                </div>
              </div>

              {/* Run on Startup Guide */}
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/15 space-y-2">
                <h4 className="text-xs font-semibold text-white">Run Automatically on Windows Boot</h4>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  1. Press <kbd className="px-1.5 py-0.5 bg-black/60 border border-white/20 rounded font-mono text-[10px] text-white">Win + R</kbd>, type <code className="text-zinc-200 font-mono">shell:startup</code> and hit Enter.
                  <br />
                  2. Create a shortcut to <code className="text-zinc-200 font-mono">RadialAccess.exe</code> (or <code className="text-zinc-200 font-mono">run.bat</code>) and paste it into the Startup folder.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'config' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-white">Live config.json Exporter</h3>
                  <p className="text-[11px] text-zinc-400">
                    Matches your current web radial items and customized settings.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleCopy(configContent, 'config')}
                    className="px-3 py-1.5 rounded-xl border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copied === 'config' ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied === 'config' ? 'Copied!' : 'Copy JSON'}</span>
                  </button>
                  <button
                    onClick={handleDownloadConfig}
                    className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-neutral-200 text-xs font-semibold text-neutral-950 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download config.json</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <pre className="p-4 rounded-xl bg-black/60 border border-white/20 text-zinc-200 font-mono text-xs overflow-x-auto max-h-[420px] leading-relaxed">
                  {configContent}
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'run_bat' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-white">run.bat (Windows Launcher Script)</h3>
                  <p className="text-[11px] text-zinc-400">
                    Double-click in your <code className="text-zinc-200">python-native/</code> folder on Windows to start.
                  </p>
                </div>
                <button
                  onClick={() => handleCopy(runBatCode, 'run_bat')}
                  className="px-3 py-1.5 rounded-xl border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copied === 'run_bat' ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'run_bat' ? 'Copied!' : 'Copy Script'}</span>
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-black/60 border border-white/20 text-zinc-200 font-mono text-xs overflow-x-auto max-h-[380px] leading-relaxed">
                {runBatCode}
              </pre>
            </div>
          )}

          {activeTab === 'build_bat' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-white">build_exe.bat (PyInstaller Compiler)</h3>
                  <p className="text-[11px] text-zinc-400">
                    Compiles a standalone, single-file <code className="text-zinc-200">RadialAccess.exe</code>.
                  </p>
                </div>
                <button
                  onClick={() => handleCopy(buildBatCode, 'build_bat')}
                  className="px-3 py-1.5 rounded-xl border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copied === 'build_bat' ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'build_bat' ? 'Copied!' : 'Copy Script'}</span>
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-black/60 border border-white/20 text-zinc-200 font-mono text-xs overflow-x-auto max-h-[380px] leading-relaxed">
                {buildBatCode}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-7 py-4 border-t border-white/15 bg-black/55 flex items-center justify-between text-xs text-zinc-400">
          <span>Python directory: <code className="text-zinc-200 font-mono bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/15">/python-native</code></span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
