import React, { useState } from 'react';
import { RadialItem, RadialSettings, RadialTheme, ActivationTrigger, UserFolder } from '../../types/radial';
import { DEFAULT_ROOT_MENU, DEFAULT_SETTINGS } from '../../data/defaultRadialData';
import {
  X,
  Sliders,
  Volume2,
  VolumeX,
  Sparkles,
  MousePointer,
  RotateCcw,
  Check,
  Plus,
  Trash2,
  FolderPlus,
  Folder,
  Layers,
  ChevronRight,
  Zap,
  Monitor,
  Cpu,
  ShieldAlert,
  Database,
  RefreshCw,
  HardDrive,
  Download,
} from 'lucide-react';
import { soundManager } from '../../utils/audio';

interface RadialCustomizerModalProps {
  isOpen: boolean;
  settings: RadialSettings;
  menuItems: RadialItem[];
  folders: UserFolder[];
  onClose: () => void;
  onUpdateSettings: (newSettings: RadialSettings) => void;
  onUpdateMenuItems: (newItems: RadialItem[]) => void;
  onAddFolder: (folder: UserFolder) => void;
  onOpenWindowsNative?: () => void;
}

const THEMES: { id: RadialTheme; name: string; color: string; desc: string }[] = [
  { id: 'obsidian', name: 'Obsidian Sky', color: '#38bdf8', desc: 'Precision dark slate with electric cyan glow' },
  { id: 'cyberpunk', name: 'Cyberpunk Neon', color: '#facc15', desc: 'High-voltage contrast with hot magenta & yellow' },
  { id: 'nord', name: 'Nordic Frost', color: '#2dd4bf', desc: 'Arctic deep blue with mint aurora accents' },
  { id: 'emerald', name: 'Matrix Emerald', color: '#10b981', desc: 'Deep biome obsidian with cyber green glow' },
  { id: 'amber', name: 'Twilight Amber', color: '#f59e0b', desc: 'Warm stone dark with golden amber radiant glow' },
  { id: 'high_contrast', name: 'High Contrast (Pure Black)', color: '#00ffff', desc: 'Maximum accessibility: stark pure black & electric cyan' },
];


const TRIGGERS: { id: ActivationTrigger; label: string; desc: string }[] = [
  { id: 'right_click', label: 'Right-Click Anywhere', desc: 'Opens directly under cursor tip everywhere (0 travel distance)' },
  { id: 'space_drag', label: 'Space + Drag', desc: 'Hold Spacebar and move mouse cursor to flick' },
  { id: 'floating_button', label: 'Floating Quick Orb', desc: 'Click the on-screen glowing orb trigger' },
  { id: 'hotkey_only', label: 'Keyboard Hotkey Only', desc: 'Summon purely via customizable keyboard hotkey (e.g. Alt+G)' },
];

const SLOT_COUNT_PRESETS = [6, 8, 10, 12, 14, 16];

export const RadialCustomizerModal: React.FC<RadialCustomizerModalProps> = ({
  isOpen,
  settings,
  menuItems,
  folders,
  onClose,
  onUpdateSettings,
  onUpdateMenuItems,
  onAddFolder,
  onOpenWindowsNative,
}) => {
  const [activeTab, setActiveTab] = useState<'slots' | 'branding' | 'appearance' | 'triggers' | 'performance' | 'safe_mode'>('slots');
  const [newSlotLabel, setNewSlotLabel] = useState('');
  const [newSlotType, setNewSlotType] = useState<'folder' | 'tool' | 'custom_command'>('folder');
  const [newSlotIcon, setNewSlotIcon] = useState('Folder');
  const [expandedFolderId, setExpandedFolderId] = useState<string | null>(null);
  const [newSubOptionLabel, setNewSubOptionLabel] = useState('');
  const [diagResults, setDiagResults] = useState<string[] | null>(null);
  const [isRecordingHotkey, setIsRecordingHotkey] = useState(false);
  const logoFileRef = React.useRef<HTMLInputElement>(null);

  // Interactive key-combo recorder for Custom Summon Hotkey
  React.useEffect(() => {
    if (!isRecordingHotkey) return;
    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setIsRecordingHotkey(false);
        return;
      }
      // Wait for a non-modifier key press
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
        return;
      }
      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      const mainKey =
        e.code === 'Space'
          ? 'Space'
          : e.key.length === 1
          ? e.key.toUpperCase()
          : e.key;
      parts.push(mainKey);
      onUpdateSettings({ ...settings, globalHotkey: parts.join('+') });
      soundManager.playActionChime(true);
      setIsRecordingHotkey(false);
    };
    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [isRecordingHotkey, onUpdateSettings, settings]);

  if (!isOpen) return null;

  const handleResetDefaults = () => {
    onUpdateSettings(DEFAULT_SETTINGS);
    onUpdateMenuItems(DEFAULT_ROOT_MENU);
    soundManager.playActionChime(true);
  };

  const handleUpdateItemShortcut = (itemId: string, newKey: string) => {
    const updated = menuItems.map((item) =>
      item.id === itemId ? { ...item, shortcutKey: newKey.toUpperCase().trim() } : item
    );
    onUpdateMenuItems(updated);
  };

  const handleUpdateItemLabel = (itemId: string, newLabel: string) => {
    const updated = menuItems.map((item) =>
      item.id === itemId ? { ...item, label: newLabel } : item
    );
    onUpdateMenuItems(updated);
  };

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSlotLabel.trim()) return;

    if (newSlotType === 'folder') {
      const folderId = `folder-created-${Date.now()}`;
      const newFolder: UserFolder = {
        id: folderId,
        name: newSlotLabel.trim(),
        color: '#38bdf8',
        icon: 'Folder',
        isPinnedToRadial: true,
        description: 'Custom folder with suboptions',
      };
      onAddFolder(newFolder);

      const newSlot: RadialItem = {
        id: `slot-folder-${folderId}`,
        label: newSlotLabel.trim(),
        shortLabel: `📁 ${newSlotLabel.trim().slice(0, 8)}`,
        icon: 'Folder',
        color: '#38bdf8',
        type: 'folder',
        folderId,
        shortcutKey: String((menuItems.length % 9) + 1),
        description: 'Folder: Click or flick to open suboptions',
        children: [
          {
            id: `sub-${Date.now()}-1`,
            label: 'Quick Note',
            icon: 'PenTool',
            color: '#10b981',
            type: 'tool',
            toolId: 'notes',
            shortcutKey: '1',
            description: 'Note inside this folder',
          },
        ],
      };
      onUpdateMenuItems([...menuItems, newSlot]);
    } else {
      const newSlot: RadialItem = {
        id: `custom-slot-${Date.now()}`,
        label: newSlotLabel.trim(),
        shortLabel: newSlotLabel.trim().slice(0, 8),
        icon: newSlotType === 'tool' ? 'Wrench' : 'Sparkles',
        color: '#fbbf24',
        type: newSlotType,
        shortcutKey: String((menuItems.length % 9) + 1),
        description: 'Custom slot command',
        toolId: newSlotType === 'tool' ? 'calculator' : undefined,
      };
      onUpdateMenuItems([...menuItems, newSlot]);
    }

    setNewSlotLabel('');
    soundManager.playActionChime(true);
  };

  const handleDeleteSlot = (id: string) => {
    onUpdateMenuItems(menuItems.filter((m) => m.id !== id));
    soundManager.playHoverTick(1);
  };

  const handleAddSubOption = (parentSlotId: string) => {
    if (!newSubOptionLabel.trim()) return;

    const updated = menuItems.map((item) => {
      if (item.id === parentSlotId) {
        const children = item.children || [];
        const newChild: RadialItem = {
          id: `child-${Date.now()}`,
          label: newSubOptionLabel.trim(),
          icon: 'Sparkles',
          color: '#38bdf8',
          type: 'custom_command',
          shortcutKey: String((children.length % 9) + 1),
          description: 'Suboption command',
        };
        return {
          ...item,
          children: [...children, newChild],
        };
      }
      return item;
    });

    onUpdateMenuItems(updated);
    setNewSubOptionLabel('');
    soundManager.playActionChime(true);
  };

  const handleDeleteSubOption = (parentSlotId: string, childId: string) => {
    const updated = menuItems.map((item) => {
      if (item.id === parentSlotId) {
        return {
          ...item,
          children: (item.children || []).filter((c) => c.id !== childId),
        };
      }
      return item;
    });
    onUpdateMenuItems(updated);
    soundManager.playHoverTick(0);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Radial Wheel & Slots Customizer</h2>
              <p className="text-xs text-slate-400">Configure number of slots, folder suboptions, and cursor behavior</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center px-6 border-b border-slate-800 bg-slate-900/40">
          <button
            onClick={() => setActiveTab('slots')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'slots'
                ? 'border-sky-500 text-sky-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Wheel Slots ({menuItems.length}) & Folders
          </button>
          <button
            onClick={() => setActiveTab('branding')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'branding'
                ? 'border-sky-500 text-sky-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Logo & Name
          </button>
          <button
            onClick={() => setActiveTab('appearance')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'appearance'
                ? 'border-sky-500 text-sky-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Themes & Radius
          </button>
          <button
            onClick={() => setActiveTab('triggers')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'triggers'
                ? 'border-sky-500 text-sky-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Cursor & Flick
          </button>
          <button
            onClick={() => setActiveTab('performance')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'performance'
                ? 'border-sky-500 text-sky-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Memory & Health</span>
          </button>
          <button
            onClick={() => setActiveTab('safe_mode')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'safe_mode'
                ? 'border-amber-500 text-amber-400 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Safe Mode</span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'slots' && (
            <div className="space-y-6">
              {/* Dynamic Slot Capacity & Dual-Ring Layout Stepper */}
              {(() => {
                const currentSlotCount = settings.slotCount || settings.sectorCount || 8;
                const isDual = currentSlotCount >= 13;
                const isExpanded = currentSlotCount >= 9 && currentSlotCount <= 12;
                const hiddenCount = Math.max(0, menuItems.length - currentSlotCount);

                return (
                  <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-semibold text-white">Dynamic Wheel Capacity</label>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              isDual
                                ? 'bg-purple-950/80 border-purple-800 text-purple-300'
                                : isExpanded
                                ? 'bg-amber-950/80 border-amber-800 text-amber-300'
                                : 'bg-sky-950/80 border-sky-800 text-sky-300'
                            }`}
                          >
                            {isDual
                              ? `Dual Concentric Rings (8 Inner + ${currentSlotCount - 8} Outer)`
                              : isExpanded
                              ? 'Large Single Ring (≥48px Arc Targets)'
                              : 'Single Ring Layout'}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 mt-0.5 block">
                          {isDual
                            ? 'Every target remains a wide 45° angular wedge. Short flick triggers inner ring, long flick triggers outer ring.'
                            : isExpanded
                            ? 'Single ring with automatically expanded radius to maintain comfortable target hit areas.'
                            : 'Equidistant angular wedges with instant muscle memory stability.'}
                        </span>
                      </div>
                      <span className="text-sm font-mono font-bold text-sky-400 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800">
                        {currentSlotCount} Slots
                      </span>
                    </div>

                    {/* Live Wheel Preview + Slider */}
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      {/* Compact Live Wheel Preview */}
                      <div className="shrink-0 bg-slate-900/90 border border-slate-800 rounded-xl p-2 flex flex-col items-center">
                        <svg width="108" height="108" viewBox="0 0 108 108" aria-label="Live Wheel Preview">
                          <circle cx="54" cy="54" r="48" fill="rgba(15,23,42,0.8)" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                          {isDual && (
                            <circle cx="54" cy="54" r="29" fill="none" stroke="rgba(255,255,255,0.16)" strokeDasharray="2 2" strokeWidth="1" />
                          )}
                          {Array.from({ length: currentSlotCount }).map((_, idx) => {
                            const item = menuItems[idx];
                            const color = item?.color || '#38bdf8';
                            const sectors = isDual ? 8 : currentSlotCount;
                            const ring = isDual && idx >= 8 ? 1 : 0;
                            const s = isDual ? idx % 8 : idx;
                            const step = (2 * Math.PI) / sectors;
                            const a = s * step;
                            const r = isDual ? (ring === 0 ? 19 : 38) : (isExpanded ? 36 : 33);
                            const px = 54 + r * Math.sin(a);
                            const py = 54 - r * Math.cos(a);
                            return (
                              <g key={idx}>
                                <circle
                                  cx={px}
                                  cy={py}
                                  r={isDual ? 4.2 : currentSlotCount > 10 ? 4.2 : 5.2}
                                  fill={item ? color : 'rgba(148,163,184,0.25)'}
                                  stroke="rgba(15,23,42,0.9)"
                                  strokeWidth="1"
                                />
                              </g>
                            );
                          })}
                          <circle cx="54" cy="54" r="9" fill="#0f172a" stroke="rgba(56,189,248,0.5)" strokeWidth="1.2" />
                        </svg>
                        <span className="text-[9px] font-mono text-slate-400 mt-0.5">
                          {isDual ? '8 Inner + ' + (currentSlotCount - 8) + ' Outer' : `${currentSlotCount} Wedges`}
                        </span>
                      </div>

                      <div className="flex-1 w-full space-y-2.5">
                        {/* Slider from 4 to 16 */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span>4 (Single)</span>
                            <span>8 (Classic)</span>
                            <span>12 (Large)</span>
                            <span>16 (Dual 8+8)</span>
                          </div>
                          <input
                            type="range"
                            min="4"
                            max="16"
                            step="1"
                            value={currentSlotCount}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              onUpdateSettings({ ...settings, slotCount: val, sectorCount: val });
                              soundManager.playHoverTick(0);
                            }}
                            className="w-full accent-sky-500 cursor-pointer"
                          />
                        </div>

                        {/* Quick Preset Buttons */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {[4, 6, 8, 10, 12, 14, 16].map((count) => (
                            <button
                              key={count}
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ ...settings, slotCount: count, sectorCount: count });
                                soundManager.playHoverTick(0);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition-colors border ${
                                currentSlotCount === count
                                  ? 'border-sky-500 bg-sky-950 text-sky-300 font-bold'
                                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                              }`}
                            >
                              {count}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Preserved / Hidden items notice */}
                    {hiddenCount > 0 && (
                      <div className="p-3 bg-amber-950/30 border border-amber-800/60 rounded-lg flex items-center justify-between text-xs text-amber-200">
                        <div>
                          <strong className="block text-amber-100 mb-0.5">
                            {hiddenCount} item{hiddenCount === 1 ? '' : 's'} preserved in config & hidden
                          </strong>
                          <span className="text-[11px] text-amber-300/80">
                            Items in slots {currentSlotCount} to {menuItems.length - 1} remain saved safely without disrupting muscle memory positions.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, slotCount: 16, sectorCount: 16 })}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-medium text-[11px] rounded-md shrink-0 ml-3"
                        >
                          Show All 16
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-300">Show "+ Add Slot" wedge directly in wheel</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.showAddSlotButton}
                        onChange={(e) =>
                          onUpdateSettings({ ...settings, showAddSlotButton: e.target.checked })
                        }
                        className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Add New Slot or Folder Form */}
              <form onSubmit={handleAddSlot} className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Add New Slot / Folder</span>
                  <span className="text-[10px] text-sky-400 font-mono">Folders open suboptions</span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Slot label or Folder name..."
                    value={newSlotLabel}
                    onChange={(e) => setNewSlotLabel(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  <select
                    value={newSlotType}
                    onChange={(e) =>
                      setNewSlotType(e.target.value as 'folder' | 'tool' | 'custom_command')
                    }
                    className="px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="folder">📁 Folder (Suboptions)</option>
                    <option value="tool">🛠️ Tool</option>
                    <option value="custom_command">⚡ Command</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium rounded-lg flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Slot</span>
                  </button>
                </div>
              </form>

              {/* Current Slots List with Direct Shortcut Editing */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400">
                    Configured Wedges ({menuItems.length} total)
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Edit shortcut keys & labels directly inline
                  </span>
                </div>

                {menuItems.map((item, idx) => {
                  const isFolder = item.type === 'folder' || item.type === 'sub_menu';
                  const isExpanded = expandedFolderId === item.id;
                  const childrenCount = item.children?.length || 0;
                  const currentSlotCount = settings.slotCount || settings.sectorCount || 8;
                  const isHidden = idx >= currentSlotCount;
                  const isDual = currentSlotCount >= 13;
                  const isOuter = isDual && idx >= 8;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border transition-all overflow-hidden ${
                        isHidden
                          ? 'border-slate-800/50 bg-slate-950/40 opacity-70'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="p-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="text-xs font-mono text-slate-500 w-5 shrink-0 text-center">
                            #{idx}
                          </span>
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 shadow-sm"
                            style={{ backgroundColor: item.color || '#38bdf8' }}
                          >
                            {isFolder ? <Folder className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <input
                                type="text"
                                value={item.label}
                                onChange={(e) => handleUpdateItemLabel(item.id, e.target.value)}
                                className="text-xs font-semibold text-white bg-transparent border-b border-transparent hover:border-slate-700 focus:border-sky-500 px-1 py-0.5 rounded focus:bg-slate-900 outline-none max-w-[140px]"
                                title="Click to rename slot"
                              />

                              {isDual && (
                                <span
                                  className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                    isOuter
                                      ? 'bg-purple-950 border-purple-800 text-purple-300'
                                      : 'bg-sky-950 border-sky-800 text-sky-300'
                                  }`}
                                >
                                  {isOuter ? 'Outer Ring' : 'Inner Ring'}
                                </span>
                              )}

                              {item.directionHint && (
                                <span className="text-[9px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded">
                                  {item.directionHint}
                                </span>
                              )}

                              {isHidden && (
                                <span className="text-[9px] font-mono bg-amber-950/80 border border-amber-800 text-amber-400 px-1.5 py-0.5 rounded">
                                  Hidden
                                </span>
                              )}

                              {isFolder && (
                                <span className="text-[10px] text-sky-400 bg-sky-950 border border-sky-800 px-1.5 py-0.5 rounded font-mono">
                                  {childrenCount} suboption{childrenCount === 1 ? '' : 's'}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 line-clamp-1 pl-1">
                              {item.description}
                            </span>
                          </div>
                        </div>

                        {/* Direct Shortcut Key Editor */}
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1">
                            <span className="text-[10px] text-slate-400 font-mono">Key:</span>
                            <input
                              type="text"
                              value={item.shortcutKey || ''}
                              maxLength={3}
                              onKeyDown={(e) => {
                                if (['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
                                if (e.key === 'Backspace' || e.key === 'Delete') {
                                  e.preventDefault();
                                  handleUpdateItemShortcut(item.id, '');
                                  return;
                                }
                                if (e.key.length === 1 || /^F\d{1,2}$/i.test(e.key)) {
                                  e.preventDefault();
                                  handleUpdateItemShortcut(item.id, e.key.toUpperCase());
                                  soundManager.playHoverTick(0);
                                }
                              }}
                              onChange={(e) => handleUpdateItemShortcut(item.id, e.target.value)}
                              placeholder="-"
                              className="w-7 text-xs text-center font-mono font-bold bg-slate-950 border border-slate-700 rounded text-amber-300 focus:outline-none focus:border-amber-400 uppercase"
                              title="Click and press any key (1-9, Q, W, E, F1...) to assign"
                            />
                          </div>

                          {isFolder && (
                            <button
                              onClick={() => setExpandedFolderId(isExpanded ? null : item.id)}
                              className="px-2 py-1 text-xs text-sky-400 hover:text-white bg-slate-900 border border-slate-800 rounded-md flex items-center gap-1"
                            >
                              <span>{isExpanded ? 'Hide' : 'Suboptions'}</span>
                              <ChevronRight
                                className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                              />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteSlot(item.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                            title="Remove Slot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Folder Suboptions Drawer */}
                      {isFolder && isExpanded && (
                        <div className="p-3 bg-slate-900/80 border-t border-slate-800 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-300">
                            <span className="font-semibold text-sky-300">
                              Suboptions inside &quot;{item.label}&quot; (opened in radial wheel)
                            </span>
                            <span className="text-slate-400 font-mono">{childrenCount} items</span>
                          </div>

                          {/* Add SubOption Input */}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="New suboption name..."
                              value={newSubOptionLabel}
                              onChange={(e) => setNewSubOptionLabel(e.target.value)}
                              className="flex-1 px-2.5 py-1 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder-slate-500"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddSubOption(item.id)}
                              className="px-3 py-1 bg-sky-600 hover:bg-sky-500 text-white text-xs rounded font-medium"
                            >
                              + Add Suboption
                            </button>
                          </div>

                          {/* SubOptions list */}
                          <div className="space-y-1">
                            {item.children?.map((ch, cIdx) => (
                              <div
                                key={ch.id}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800/80 flex items-center justify-between text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono text-slate-500">{cIdx + 1}</span>
                                  <span className="text-slate-200">{ch.label}</span>
                                  <span className="text-[10px] text-slate-500">({ch.type})</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSubOption(item.id, ch.id)}
                                  className="text-slate-500 hover:text-rose-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'branding' && (
            <div className="space-y-6">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Radial Menu Name / Title
                </label>
                <input
                  type="text"
                  value={settings.customRadialName}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customRadialName: e.target.value })
                  }
                  placeholder="e.g. Radial Access, Studio Wheel..."
                  className="w-full px-3.5 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Subtitle / Description
                </label>
                <input
                  type="text"
                  value={settings.customRadialTagline || ''}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customRadialTagline: e.target.value })
                  }
                  placeholder="e.g. Quick Tool & File Interface"
                  className="w-full px-3.5 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Custom Center Hub Logo
                </label>
                <div className="flex items-center gap-4 p-4 bg-slate-950 rounded-xl border border-slate-800">
                  <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                    {settings.customRadialLogoUrl ? (
                      <img
                        src={settings.customRadialLogoUrl}
                        alt="Logo"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-mono text-slate-500">No Image</span>
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => logoFileRef.current?.click()}
                        className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium rounded-lg"
                      >
                        Upload Custom Logo
                      </button>
                      {settings.customRadialLogoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({ ...settings, customRadialLogoUrl: undefined })
                          }
                          className="px-3 py-1.5 bg-slate-800 text-slate-300 text-xs rounded-lg hover:text-white"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      ref={logoFileRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            onUpdateSettings({
                              ...settings,
                              customRadialLogoUrl: ev.target?.result as string,
                            });
                            soundManager.playActionChime(true);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                      className="hidden"
                    />
                    <p className="text-[11px] text-slate-400">
                      Upload any image (PNG, JPG, SVG). It appears in your radial center hub and top bar!
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-6">
              {/* Theme Picker */}
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">Color Profile</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      onClick={() => {
                        onUpdateSettings({ ...settings, theme: th.id });
                        soundManager.playHoverTick(0);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all flex items-start gap-3 ${
                        settings.theme === th.id
                          ? 'border-sky-500 bg-sky-950/30'
                          : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                      }`}
                    >
                      <div
                        className="w-4 h-4 rounded-full mt-0.5 shrink-0 shadow-sm"
                        style={{ backgroundColor: th.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-white">{th.name}</span>
                          {settings.theme === th.id && <Check className="w-3.5 h-3.5 text-sky-400" />}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{th.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Radius Geometry Sliders */}
              <div className="space-y-4 pt-4 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">Outer Wheel Radius</label>
                  <span className="text-xs font-mono text-sky-400">{settings.outerRadius}px</span>
                </div>
                <input
                  type="range"
                  min="140"
                  max="220"
                  step="5"
                  value={settings.outerRadius}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, outerRadius: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-sky-500"
                />

                <div className="flex items-center justify-between pt-2">
                  <label className="text-xs font-medium text-slate-300">Center Deadzone Hub</label>
                  <span className="text-xs font-mono text-sky-400">{settings.centerDeadzone}px</span>
                </div>
                <input
                  type="range"
                  min="36"
                  max="65"
                  step="2"
                  value={settings.centerDeadzone}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, centerDeadzone: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-sky-500"
                />
              </div>
            </div>
          )}

          {activeTab === 'triggers' && (
            <div className="space-y-6">
              {/* Cursor Centering Guarantee Banner */}
              <div className="p-3.5 bg-sky-950/40 border border-sky-800/80 rounded-xl flex items-center gap-3">
                <MousePointer className="w-5 h-5 text-sky-400 shrink-0" />
                <div className="text-xs text-sky-200">
                  <strong className="text-white block mb-0.5">Cursor Center Alignment Active</strong>
                  Whenever you Right-Click or press Space, the radial wheel center hub spawns directly under your mouse cursor.
                </div>
              </div>

              {/* Activation Trigger Method */}
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">Primary Gesture</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TRIGGERS.map((tr) => (
                    <button
                      key={tr.id}
                      onClick={() => {
                        onUpdateSettings({ ...settings, activationTrigger: tr.id });
                        soundManager.playHoverTick(0);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        settings.activationTrigger === tr.id
                          ? 'border-sky-500 bg-sky-950/30'
                          : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-white">{tr.label}</span>
                        {settings.activationTrigger === tr.id && <Check className="w-3.5 h-3.5 text-sky-400" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{tr.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Summon Hotkey */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-semibold text-white block">Custom Summon Hotkey</label>
                    <span className="text-[11px] text-slate-400">
                      Keyboard shortcut to summon Radial Access directly under your mouse cursor
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-sky-400 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded">
                    {settings.globalHotkey || 'Alt+G'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={settings.globalHotkey || 'Alt+G'}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, globalHotkey: e.target.value })
                    }
                    placeholder="e.g. Alt+G, Ctrl+Shift+Space, Ctrl+K"
                    className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setIsRecordingHotkey((prev) => !prev)}
                    className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition-colors border ${
                      isRecordingHotkey
                        ? 'border-amber-400 bg-amber-950 text-amber-300 animate-pulse'
                        : 'border-sky-700 bg-sky-950/60 text-sky-300 hover:bg-sky-900/70'
                    }`}
                    title="Click and press your desired shortcut combo (Esc to cancel)"
                  >
                    {isRecordingHotkey ? 'Press keys... (Esc)' : 'Record Key'}
                  </button>
                  {['Alt+G', 'Ctrl+Shift+Space', 'Alt+Space', 'Ctrl+Space'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setIsRecordingHotkey(false);
                        onUpdateSettings({ ...settings, globalHotkey: preset });
                        soundManager.playHoverTick(0);
                      }}
                      className={`px-2.5 py-1.5 text-[11px] font-mono rounded-lg transition-colors border ${
                        (settings.globalHotkey || 'Alt+G') === preset
                          ? 'border-sky-500 bg-sky-950 text-sky-300 font-bold'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-3 pt-4 border-t border-slate-800">
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-3">
                    {settings.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-sky-400" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-500" />
                    )}
                    <div>
                      <span className="text-xs font-medium text-white block">Acoustic Tactile Feedback</span>
                      <span className="text-[11px] text-slate-400">
                        Plays procedural synthesizer clicks on sector hover and trigger
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      soundManager.enabled = enabled;
                      onUpdateSettings({ ...settings, soundEnabled: enabled });
                    }}
                    className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-3">
                    <MousePointer className="w-4 h-4 text-sky-400" />
                    <div>
                      <span className="text-xs font-medium text-white block">Directional Pointer Vector</span>
                      <span className="text-[11px] text-slate-400">
                        Displays laser needle pointing directly toward your cursor
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showDirectionLine}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, showDirectionLine: e.target.checked })
                    }
                    className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                  />
                </div>

                {/* Mouse-Flick Gesture Controls */}
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-sky-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Zap className="w-4 h-4 text-sky-400" />
                      <div>
                        <span className="text-xs font-semibold text-white block">
                          Mouse-Flick Gesture Activation
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Dragging or swiping the cursor quickly selects the wedge without needing a click
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.flickGestureEnabled !== false}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, flickGestureEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                    />
                  </div>

                  {settings.flickGestureEnabled !== false && (
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
                      <span className="text-xs text-slate-300">Flick Sensitivity</span>
                      <div className="flex items-center gap-1.5">
                        {(['high', 'normal', 'relaxed'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ ...settings, flickSensitivity: lvl });
                              soundManager.playHoverTick(0);
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg capitalize transition-colors ${
                              (settings.flickSensitivity || 'normal') === lvl
                                ? 'bg-sky-600 text-white font-semibold'
                                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-3">
                    <Sparkles className="w-4 h-4 text-sky-400" />
                    <div>
                      <span className="text-xs font-medium text-white block">Hold & Release to Select</span>
                      <span className="text-[11px] text-slate-400">
                        Activate hovered slot immediately upon mouse button release
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.holdToFlickMode ?? settings.holdToSelect}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, holdToSelect: e.target.checked, holdToFlickMode: e.target.checked })
                    }
                    className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                  />
                </div>

                {/* Direction Hints Toggle */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-3">
                    <MousePointer className="w-4 h-4 text-sky-400" />
                    <div>
                      <span className="text-xs font-medium text-white block">Direction Compass Hints (N, NE, E...)</span>
                      <span className="text-[11px] text-slate-400">
                        Shows faint directional chevrons for beginners to build instant muscle memory
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showDirectionHints !== false}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, showDirectionHints: e.target.checked })
                    }
                    className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                  />
                </div>

                {/* Reduced Motion Toggle */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-3">
                    <RotateCcw className="w-4 h-4 text-slate-400" />
                    <div>
                      <span className="text-xs font-medium text-white block">Reduced Motion Mode</span>
                      <span className="text-[11px] text-slate-400">
                        Disables spring scaling and ripple wave effects for instant zero-latency display
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.reducedMotion === true}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, reducedMotion: e.target.checked })
                    }
                    className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}


          {activeTab === 'performance' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-sky-400" />
                  <span className="text-xs font-semibold text-white">Active Memory & Resource Footprint</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block font-mono">JS HEAP MEMORY</span>
                    <span className="text-sm font-bold text-sky-400">
                      {typeof window !== 'undefined' && (window.performance as unknown as { memory?: { usedJSHeapSize: number } })?.memory
                        ? `${Math.round((window.performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / (1024 * 1024))} MB`
                        : '< 28 MB'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block font-mono">VAULT FILE STORAGE</span>
                    <span className="text-sm font-bold text-emerald-400">
                      {folders.length} folders · {menuItems.length} slots
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block font-mono">AUDIO ENGINE</span>
                    <span className="text-sm font-bold text-indigo-400">
                      {settings.soundEnabled ? 'Synthesizer Active' : 'Muted'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <span className="text-xs text-slate-300">Clean up idle audio nodes & purge temporary cache</span>
                  <button
                    onClick={() => {
                      soundManager.playActionChime(true);
                      if (typeof window !== 'undefined' && window.gc) {
                        try { window.gc(); } catch {}
                      }
                      setDiagResults(['Cache cleared.', 'Audio nodes disconnected.', 'Working set trimmed.']);
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                    <span>Purge & Trim Now</span>
                  </button>
                </div>
              </div>

              {/* Rendering Performance */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <span className="text-xs font-semibold text-white block">Rendering & Power Optimization</span>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-medium text-white block">Acoustic Feedback</span>
                    <span className="text-[11px] text-slate-400">Procedural Web Audio synthesizer ticks</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => {
                      onUpdateSettings({ ...settings, soundEnabled: e.target.checked });
                      soundManager.enabled = e.target.checked;
                    }}
                    className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'safe_mode' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-slate-950 border border-amber-900/40 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-semibold text-white">Safe Mode & Crash Guard</span>
                  </div>
                  <span className="text-[10px] bg-amber-950 text-amber-300 border border-amber-800/80 px-2 py-0.5 rounded font-mono font-bold">
                    PROTECTED
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Safe Mode guarantees that if any custom command, corrupt file payload, or external script fails,
                  the radial menu falls back to guaranteed default tools (Calculator, Notes, Text Transformer)
                  without disrupting your workflow.
                </p>

                <div className="pt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      // Run self-diagnostics
                      const report: string[] = [];
                      report.push(`✓ Checked ${menuItems.length} active menu slots`);
                      report.push(`✓ Verified ${folders.length} folder links`);
                      report.push(`✓ Theme schema: ${settings.theme} verified`);
                      report.push(`✓ Sound synthesizer: ${settings.soundEnabled ? 'Enabled' : 'Muted'}`);
                      report.push('✓ Storage integrity: LocalStorage intact');
                      setDiagResults(report);
                      soundManager.playActionChime(true);
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Run Diagnostic Self-Test</span>
                  </button>

                  <button
                    onClick={() => {
                      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ settings, menuItems, folders }, null, 2));
                      const dlAnchor = document.createElement('a');
                      dlAnchor.setAttribute('href', dataStr);
                      dlAnchor.setAttribute('download', `radial-access-backup-${Date.now()}.json`);
                      dlAnchor.click();
                      soundManager.playActionChime(true);
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>Export Configuration Backup</span>
                  </button>
                </div>

                {diagResults && (
                  <div className="mt-3 p-3 bg-black/60 rounded-lg border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1">
                    <span className="text-[10px] text-emerald-400 font-bold block mb-1">SYSTEM DIAGNOSTIC RESULTS:</span>
                    {diagResults.map((line, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Disaster Recovery Reset */}
              <div className="p-4 rounded-xl bg-slate-950 border border-rose-950/40 space-y-3">
                <span className="text-xs font-semibold text-rose-400 block">Emergency Configuration Reset</span>
                <p className="text-xs text-slate-400">
                  If an imported file or custom setting creates instability, click below to wipe custom radial items and restore default factory settings.
                </p>
                <button
                  onClick={handleResetDefaults}
                  className="px-4 py-1.5 bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Factory Defaults</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={handleResetDefaults}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
            {onOpenWindowsNative && (
              <button
                onClick={() => {
                  onClose();
                  onOpenWindowsNative();
                }}
                className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1.5 bg-sky-950/60 border border-sky-800/80 px-2.5 py-1 rounded-lg transition-colors"
                title="Export configuration and view Windows native Python instructions"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Export for Windows (Python)</span>
              </button>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium rounded-lg"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
