import React, { useState, useRef } from 'react';
import { WheelPack, RadialItem, RadialSettings, ContextProfile } from '../../types/radial';
import { WHEEL_PACKS } from '../../data/wheelPacks';
import { X, Package, Download, Upload, Check, Sparkles, Terminal, Palette, Zap, Compass, Globe } from 'lucide-react';
import { soundManager } from '../../utils/audio';

interface WheelPacksModalProps {
  isOpen: boolean;
  currentSettings: RadialSettings;
  currentMenuItems: RadialItem[];
  onClose: () => void;
  onApplyPack: (pack: WheelPack) => void;
  onUpdateSettings: (settings: RadialSettings) => void;
  onImportMenuItems: (items: RadialItem[]) => void;
}

export const WheelPacksModal: React.FC<WheelPacksModalProps> = ({
  isOpen,
  currentSettings,
  currentMenuItems,
  onClose,
  onApplyPack,
  onUpdateSettings,
  onImportMenuItems,
}) => {
  const [selectedPackId, setSelectedPackId] = useState<string>(WHEEL_PACKS[0].id);
  const [copiedStatus, setCopiedStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const activePack = WHEEL_PACKS.find((p) => p.id === selectedPackId) || WHEEL_PACKS[0];

  const handleExportJson = () => {
    const exportData = {
      format: 'radial-access-pack-v2',
      name: currentSettings.customRadialName || 'Custom Radial Pack',
      author: 'User',
      timestamp: new Date().toISOString(),
      settings: currentSettings,
      items: currentMenuItems,
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(currentSettings.customRadialName || 'wheel').toLowerCase().replace(/\s+/g, '_')}.radialpack.json`;
    a.click();
    URL.revokeObjectURL(url);
    soundManager.playActionChime(true);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (Array.isArray(parsed.items)) {
          onImportMenuItems(parsed.items);
          if (parsed.settings) {
            onUpdateSettings({ ...currentSettings, ...parsed.settings });
          }
          soundManager.playActionChime(true);
          setCopiedStatus('Imported successfully!');
          setTimeout(() => setCopiedStatus(null), 2500);
        } else if (Array.isArray(parsed)) {
          onImportMenuItems(parsed);
          soundManager.playActionChime(true);
          setCopiedStatus('Imported menu items!');
          setTimeout(() => setCopiedStatus(null), 2500);
        }
      } catch {
        setCopiedStatus('Could not parse JSON file. Ensure valid Radial Access pack structure.');
        setTimeout(() => setCopiedStatus(null), 3000);
      }
    };
    reader.readAsText(file);
  };

  const contextIcons: Record<ContextProfile, React.ReactNode> = {
    global: <Compass className="w-3.5 h-3.5" />,
    vscode: <Terminal className="w-3.5 h-3.5" />,
    figma: <Palette className="w-3.5 h-3.5" />,
    premiere: <Zap className="w-3.5 h-3.5" />,
    chrome: <Globe className="w-3.5 h-3.5" />,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md modal-backdrop-enter">
      <div className="relative w-full max-w-3xl bg-neutral-950/85 backdrop-blur-2xl border border-white/25 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col max-h-[90vh] overflow-hidden text-left modal-panel-enter">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-white/15 bg-black/45">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/25 flex items-center justify-center text-white">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white tracking-tight flex items-center gap-2">
                <span>Community Wheel Packs & Context Presets</span>
              </h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Shareable configurations tailored for Developers, Designers, Video Creators & Productivity
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="grid grid-cols-1 md:grid-cols-3 flex-1 overflow-hidden">
          {/* Left Pack Selector */}
          <div className="p-5 border-r border-white/15 bg-black/35 overflow-y-auto space-y-2.5">
            <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider block mb-2 px-1">
              Curated Packs
            </span>
            {WHEEL_PACKS.map((pack) => {
              const isSelected = pack.id === selectedPackId;
              return (
                <button
                  key={pack.id}
                  onClick={() => setSelectedPackId(pack.id)}
                  className={`w-full p-3 rounded-xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
                    isSelected
                      ? 'bg-white/[0.1] border-white/40'
                      : 'bg-white/[0.03] border-white/15 hover:bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5 border border-white/20"
                    style={{ backgroundColor: pack.accentColor }}
                  >
                    {contextIcons[pack.context]}
                  </div>
                  <div>
                    <span className="font-semibold text-xs text-white block leading-tight">{pack.name}</span>
                    <span className="text-[10px] text-zinc-400 line-clamp-1 mt-0.5">{pack.author}</span>
                  </div>
                </button>
              );
            })}

            <div className="pt-4 border-t border-white/15 space-y-2">
              <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider block mb-1 px-1">
                Custom Pack Actions
              </span>
              <button
                onClick={handleExportJson}
                className="w-full py-2 px-3 bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium rounded-xl border border-white/20 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Current (.json)</span>
              </button>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 px-3 bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium rounded-xl border border-white/20 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON Pack</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.radialpack.json"
                className="hidden"
                onChange={handleImportFile}
              />
            </div>
          </div>

          {/* Right Pack Preview */}
          <div className="md:col-span-2 p-7 overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] uppercase font-mono text-zinc-400 font-semibold tracking-wider">
                  Preset Profile · {activePack.context}
                </span>
                <h3 className="text-base font-semibold text-white mt-0.5">{activePack.name}</h3>
                <p className="text-xs text-zinc-400 mt-1 max-w-md">{activePack.description}</p>
              </div>

              <button
                onClick={() => {
                  onApplyPack(activePack);
                  soundManager.playActionChime(true);
                  onClose();
                }}
                className="px-4 py-2 bg-white hover:bg-neutral-200 text-neutral-950 font-semibold text-xs rounded-xl transition-colors flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Apply Pack</span>
              </button>
            </div>

            {copiedStatus && (
              <div className="p-2.5 bg-white/[0.06] border border-white/25 rounded-xl text-white text-xs flex items-center gap-2">
                <Check className="w-3.5 h-3.5" />
                <span>{copiedStatus}</span>
              </div>
            )}

            {/* Slots Matrix */}
            <div>
              <span className="text-xs font-semibold text-zinc-300 mb-2.5 block">
                Fixed Sectors Layout (Preserves Muscle Memory):
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {activePack.items.map((slot, index) => (
                  <div
                    key={slot.id}
                    className="p-3 bg-white/[0.04] border border-white/15 rounded-xl flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-mono text-white font-bold">{slot.directionHint}</span>
                      <span className="text-[9px] text-zinc-500 font-mono">Slot {index + 1}</span>
                    </div>
                    <span className="font-semibold text-xs text-white line-clamp-1">{slot.label}</span>
                    <span className="text-[10px] text-zinc-400 line-clamp-1 mt-0.5">{slot.description}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Context sensor note */}
            <div className="p-3.5 bg-white/[0.03] border border-white/15 rounded-xl text-[11px] text-zinc-400 space-y-1">
              <strong className="text-zinc-200">Native Windows Companion Sync:</strong>
              <p>
                In the native desktop background app (<code className="text-zinc-200 font-mono">python-native/main.py</code>), active window detection matches foreground apps (<code className="text-zinc-200 font-mono">code.exe</code> activates Developer Pack, <code className="text-zinc-200 font-mono">figma.exe</code> activates Designer Pack).
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
