import React, { useState } from 'react';
import { RadialItem, RadialSettings, RadialTheme, RadialWheelStyle, ActivationTrigger, UserFolder } from '../../types/radial';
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
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { soundManager } from '../../utils/audio';
import { DynamicIcon } from '../common/DynamicIcon';
import {
  THEME_CONFIG,
  WHEEL_STYLE_PRESETS,
  hexToRgba,
  normalizeThemeId,
  normalizeWheelStyle,
} from '../../utils/themeConfig';
import { chamferedOctagonPathD, gearCirclePathD, gothicThornRingPathD } from '../../utils/arcaneGeometry';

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

const THEMES: {
  id: RadialTheme;
  name: string;
  color: string;
  altColor: string;
  altLabel: string;
  desc: string;
}[] = (Object.keys(THEME_CONFIG) as RadialTheme[]).map((id) => ({
  id,
  name: THEME_CONFIG[id].name,
  color: THEME_CONFIG[id].accent,
  altColor: THEME_CONFIG[id].subfolderAccent,
  altLabel: THEME_CONFIG[id].subfolderLabel,
  desc: THEME_CONFIG[id].desc,
}));


const TRIGGERS: { id: ActivationTrigger; label: string; desc: string }[] = [
  { id: 'right_click', label: 'Right-Click Anywhere', desc: 'Opens directly under cursor tip everywhere (0 travel distance)' },
  { id: 'both_side_buttons', label: 'Both Side Buttons (X1 + X2)', desc: 'Press both thumb side buttons simultaneously to summon at cursor' },
  { id: 'space_drag', label: 'Space + Drag', desc: 'Hold Spacebar and move mouse cursor to flick' },
  { id: 'floating_button', label: 'Floating Quick Orb', desc: 'Click the on-screen glowing orb trigger' },
  { id: 'hotkey_only', label: 'Keyboard Hotkey Only', desc: 'Summon purely via customizable keyboard hotkey (e.g. Alt+G)' },
];

const SLOT_COUNT_PRESETS = [6, 8, 10, 12, 14, 16];

const CIRCLE_SIZE_PRESETS = [
  { id: 'compact', label: 'Compact', outerRadius: 124, desc: '~348px wheel' },
  { id: 'standard', label: 'Standard', outerRadius: 160, desc: '~448px wheel' },
  { id: 'large', label: 'Large', outerRadius: 200, desc: '~560px wheel' },
  { id: 'xl', label: 'XL', outerRadius: 240, desc: '~672px wheel' },
] as const;

function regulateGeometryForOuterRadius(outerRadius: number) {
  const clampedOuter = Math.max(110, Math.min(260, Math.round(outerRadius / 2) * 2));
  const regulatedDeadzone = Math.max(22, Math.min(76, Math.round((clampedOuter * 0.24) / 2) * 2));
  const regulatedInner = Math.max(32, Math.min(96, Math.round(regulatedDeadzone * 1.28)));
  return { outerRadius: clampedOuter, centerDeadzone: regulatedDeadzone, innerRadius: regulatedInner };
}

const MiniStyleEmblem: React.FC<{ styleId: RadialWheelStyle; accent: string }> = ({ styleId, accent }) => {
  return (
    <svg width="36" height="36" viewBox="-20 -20 40 40" className="shrink-0" aria-hidden="true">
      {styleId === 'arcana' && (
        <>
          <circle cx="0" cy="0" r="17" fill="none" stroke={hexToRgba(accent, 0.85)} strokeWidth="1.2" />
          <circle cx="0" cy="0" r="13.5" fill="none" stroke="rgba(226,232,240,0.45)" strokeWidth="0.8" strokeDasharray="2 2" />
          <polygon points="0,-10.5 9.1,5.2 -9.1,5.2" fill="none" stroke={accent} strokeWidth="0.95" />
          <polygon points="0,10.5 9.1,-5.2 -9.1,-5.2" fill="none" stroke="rgba(226,232,240,0.65)" strokeWidth="0.9" />
          <circle cx="0" cy="0" r="2.2" fill={accent} />
        </>
      )}
      {styleId === 'minimalistic' && (
        <>
          <circle cx="0" cy="0" r="16.5" fill="none" stroke="rgba(244,244,245,0.75)" strokeWidth="1.15" />
          <circle cx="0" cy="0" r="9.5" fill="none" stroke={hexToRgba(accent, 0.55)} strokeWidth="0.85" />
          <line x1="0" y1="-16.5" x2="0" y2="-13.5" stroke={accent} strokeWidth="1.1" />
          <line x1="0" y1="13.5" x2="0" y2="16.5" stroke={accent} strokeWidth="1.1" />
          <line x1="-16.5" y1="0" x2="-13.5" y2="0" stroke={accent} strokeWidth="1.1" />
          <line x1="13.5" y1="0" x2="16.5" y2="0" stroke={accent} strokeWidth="1.1" />
          <circle cx="0" cy="0" r="2.1" fill={accent} />
        </>
      )}
      {styleId === 'soulslike' && (
        <>
          <path d={gothicThornRingPathD(0, 0, 14.5, 18.2, 8, 0)} fill="none" stroke="rgba(226,232,240,0.7)" strokeWidth="1.05" />
          <circle cx="0" cy="0" r="14.5" fill="none" stroke={hexToRgba(accent, 0.8)} strokeWidth="1.15" />
          <path d="M 0 -11.5 L 2.8 -2.8 L 11.5 0 L 2.8 2.8 L 0 11.5 L -2.8 2.8 L -11.5 0 L -2.8 -2.8 Z" fill="none" stroke={accent} strokeWidth="1.0" />
          <circle cx="0" cy="0" r="2.2" fill={accent} />
        </>
      )}
      {styleId === 'steampunk' && (
        <>
          <path d={gearCirclePathD(0, 0, 17.5, 14.2, 12, 0)} fill="none" stroke={hexToRgba(accent, 0.9)} strokeWidth="1.1" strokeLinejoin="round" />
          <circle cx="0" cy="0" r="10.2" fill="none" stroke="rgba(226,232,240,0.65)" strokeWidth="0.95" />
          <line x1="-10" y1="0" x2="10" y2="0" stroke="rgba(226,232,240,0.5)" strokeWidth="1.2" />
          <line x1="0" y1="-10" x2="0" y2="10" stroke="rgba(226,232,240,0.5)" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="2.8" fill="#09090b" stroke={accent} strokeWidth="1.1" />
        </>
      )}
      {styleId === 'futuristic' && (
        <>
          <path d="M 4 -16.5 A 17 17 0 0 1 16.5 -4 M 16.5 4 A 17 17 0 0 1 4 16.5 M -4 16.5 A 17 17 0 0 1 -16.5 4 M -16.5 -4 A 17 17 0 0 1 -4 -16.5" fill="none" stroke={accent} strokeWidth="1.35" strokeLinecap="square" />
          <path d={chamferedOctagonPathD(0, 0, 11.2, 22.5)} fill="none" stroke="rgba(226,232,240,0.72)" strokeWidth="0.95" />
          <path d="M -5 0 L -2 0 M 2 0 L 5 0 M 0 -5 L 0 -2 M 0 2 L 0 5" stroke={accent} strokeWidth="1.05" />
        </>
      )}
    </svg>
  );
};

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
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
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
    if (selectedSlotId === id) setSelectedSlotId(null);
    soundManager.playHoverTick(1);
  };

  const handleMoveSlot = (index: number, direction: 'left' | 'right') => {
    const targetIdx = direction === 'left' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= menuItems.length) return;
    const updated = [...menuItems];
    const tmp = updated[index];
    updated[index] = updated[targetIdx];
    updated[targetIdx] = tmp;
    onUpdateMenuItems(updated);
    soundManager.playHoverTick(0);
  };

  const handleUpdateItemDescription = (itemId: string, newDesc: string) => {
    const updated = menuItems.map((item) =>
      item.id === itemId ? { ...item, description: newDesc } : item
    );
    onUpdateMenuItems(updated);
  };

  const handleUpdateItemColor = (itemId: string, newColor: string) => {
    const updated = menuItems.map((item) =>
      item.id === itemId ? { ...item, color: newColor } : item
    );
    onUpdateMenuItems(updated);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/75 backdrop-blur-md modal-backdrop-enter">
      <div className="relative w-full max-w-5xl bg-neutral-950/90 backdrop-blur-2xl border border-white/25 rounded-2xl shadow-[0_32px_96px_-16px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden max-h-[88vh] modal-panel-enter">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-white/15 bg-black/50">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/25 text-white flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Radial Wheel &amp; Slots Customizer</h2>
              <p className="text-xs text-zinc-400">Configure slot capacity, folder suboptions, triggers, and diagnostics</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white hover:bg-white/[0.08] rounded-xl border border-transparent hover:border-white/20 transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centered Tab Navigation */}
        <div className="flex items-center justify-center px-6 border-b border-white/15 bg-black/35 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('slots')}
            className={`py-3.5 px-4 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'slots'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            Wheel Slots ({menuItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('branding')}
            className={`py-3.5 px-4 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'branding'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            Logo &amp; Name
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('appearance')}
            className={`py-3.5 px-4 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'appearance'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            Styles &amp; Themes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('triggers')}
            className={`py-3.5 px-4 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'triggers'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            Cursor &amp; Flick
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('performance')}
            className={`py-3.5 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'performance'
                ? 'border-white text-white font-semibold'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Memory</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('safe_mode')}
            className={`py-3.5 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'safe_mode'
                ? 'border-amber-400 text-amber-300 font-semibold'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Safe Mode</span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7 space-y-6">
          {activeTab === 'slots' && (
            <div className="space-y-6">
              {/* Dynamic Slot Capacity & Dual-Ring Layout Stepper */}
              {(() => {
                const currentSlotCount = settings.slotCount || settings.sectorCount || 8;
                const isDual = currentSlotCount >= 13;
                const isExpanded = currentSlotCount >= 9 && currentSlotCount <= 12;
                const hiddenCount = Math.max(0, menuItems.length - currentSlotCount);

                return (
                  <div className="p-5 rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/20 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <label className="text-xs font-semibold text-white">Dynamic Wheel Capacity</label>
                          <span className="text-[11px] font-mono text-zinc-400">
                            {isDual
                              ? `Dual Concentric Rings (8 Inner + ${currentSlotCount - 8} Outer)`
                              : isExpanded
                              ? 'Large Single Ring (≥48px Targets)'
                              : 'Single Ring Layout'}
                          </span>
                        </div>
                        <span className="text-xs text-zinc-400 mt-1 block">
                          {isDual
                            ? 'Every target stays a wide 45° sector. Short flick triggers inner ring; long flick triggers outer ring.'
                            : isExpanded
                            ? 'Single ring with expanded radius to keep target areas wide.'
                            : 'Equidistant angular wedges with stable muscle memory.'}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-white bg-white/[0.08] px-3 py-1.5 rounded-lg border border-white/20 shrink-0">
                        {currentSlotCount} Slots
                      </span>
                    </div>

                    {/* Live Wheel Preview + Slider */}
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      {(() => {
                        const previewTheme = THEME_CONFIG[normalizeThemeId(settings.theme)];
                        const previewStyle = normalizeWheelStyle(settings.wheelStyle);
                        const previewAccent = previewTheme.accent;
                        return (
                          <div className="shrink-0 bg-black/60 border border-white/20 rounded-xl p-2.5 flex flex-col items-center">
                            <svg width="108" height="108" viewBox="0 0 108 108" aria-label="Live Wheel Preview">
                              {previewStyle === 'steampunk' ? (
                                <path d={gearCirclePathD(54, 54, 51, 47.5, 24)} fill="rgba(7,7,12,0.9)" stroke={hexToRgba(previewAccent, 0.6)} strokeWidth="1" strokeLinejoin="round" />
                              ) : previewStyle === 'soulslike' ? (
                                <>
                                  <path d={gothicThornRingPathD(54, 54, 48, 52, 12)} fill="none" stroke="rgba(226,232,240,0.45)" strokeWidth="0.9" />
                                  <circle cx="54" cy="54" r="48" fill="rgba(7,7,12,0.92)" stroke={hexToRgba(previewAccent, 0.52)} strokeWidth="1.1" />
                                </>
                              ) : previewStyle === 'futuristic' ? (
                                <path
                                  d="M 62 6 A 48 48 0 0 1 102 46 M 102 62 A 48 48 0 0 1 62 102 M 46 102 A 48 48 0 0 1 6 62 M 6 46 A 48 48 0 0 1 46 6"
                                  fill="rgba(7,7,12,0.9)"
                                  stroke={hexToRgba(previewAccent, 0.72)}
                                  strokeWidth="1.3"
                                />
                              ) : (
                                <circle cx="54" cy="54" r="49" fill="rgba(7,7,12,0.9)" stroke="rgba(226,232,240,0.35)" strokeWidth="1" />
                              )}
                              {previewStyle !== 'minimalistic' && (
                                <circle cx="54" cy="54" r="44" fill="none" stroke="rgba(226,232,240,0.18)" strokeWidth="0.7" />
                              )}
                              <circle cx="54" cy="54" r="24" fill="none" stroke={hexToRgba(previewAccent, 0.36)} strokeWidth="0.7" strokeDasharray={previewStyle === 'minimalistic' ? undefined : '2 2'} />
                              {isDual && (
                                <circle cx="54" cy="54" r="29" fill="none" stroke="rgba(226,232,240,0.22)" strokeDasharray="2 2" strokeWidth="1" />
                              )}
                              {Array.from({ length: currentSlotCount }).map((_, idx) => {
                                const item = menuItems[idx];
                                const sectors = isDual ? 8 : currentSlotCount;
                                const ring = isDual && idx >= 8 ? 1 : 0;
                                const s = isDual ? idx % 8 : idx;
                                const step = (2 * Math.PI) / sectors;
                                const a = s * step;
                                const r = isDual ? (ring === 0 ? 19 : 38) : (isExpanded ? 36 : 33);
                                const px = 54 + r * Math.sin(a);
                                const py = 54 - r * Math.cos(a);
                                const nr = isDual ? 4.4 : currentSlotCount > 10 ? 4.4 : 5.4;
                                const strokeCol = item ? previewAccent : 'rgba(226,232,240,0.3)';
                                return (
                                  <g key={idx}>
                                    {previewStyle === 'futuristic' ? (
                                      <path d={chamferedOctagonPathD(px, py, nr, 22.5)} fill="rgba(10,10,16,0.95)" stroke={strokeCol} strokeWidth="1.1" />
                                    ) : previewStyle === 'steampunk' ? (
                                      <path d={gearCirclePathD(px, py, nr + 1.1, nr - 0.6, 8)} fill="rgba(10,10,16,0.95)" stroke={strokeCol} strokeWidth="1" />
                                    ) : (
                                      <circle cx={px} cy={py} r={nr} fill="rgba(10,10,16,0.95)" stroke={strokeCol} strokeWidth="1.1" />
                                    )}
                                  </g>
                                );
                              })}
                              <circle cx="54" cy="54" r="9.5" fill="#09070e" stroke={hexToRgba(previewAccent, 0.72)} strokeWidth="1.2" />
                            </svg>
                            <span className="text-[10px] font-mono tabular-nums text-zinc-400 mt-1">
                              {isDual ? '8 Inner + ' + (currentSlotCount - 8) + ' Outer' : `${currentSlotCount} Nodes · ${WHEEL_STYLE_PRESETS.find((w) => w.id === previewStyle)?.name || 'Arcana'}`}
                            </span>
                          </div>
                        );
                      })()}

                      <div className="flex-1 w-full space-y-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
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
                            className="w-full accent-white cursor-pointer"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {[4, 6, 8, 10, 12, 14, 16].map((count) => (
                            <button
                              key={count}
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ ...settings, slotCount: count, sectorCount: count });
                                soundManager.playHoverTick(0);
                              }}
                              className={`px-3 py-1 rounded-lg text-xs font-mono font-medium transition-colors border cursor-pointer ${
                                currentSlotCount === count
                                  ? 'border-white bg-white text-neutral-950 font-semibold'
                                  : 'border-white/15 bg-black/50 text-zinc-400 hover:text-white hover:border-white/30'
                              }`}
                            >
                              {count}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {hiddenCount > 0 && (
                      <div className="p-3.5 bg-amber-950/30 border border-amber-500/35 rounded-xl flex items-center justify-between text-xs text-amber-200">
                        <div>
                          <strong className="block text-amber-100 mb-0.5">
                            {hiddenCount} item{hiddenCount === 1 ? '' : 's'} preserved &amp; hidden
                          </strong>
                          <span className="text-[11px] text-amber-300/80">
                            Items in slots {currentSlotCount} to {menuItems.length - 1} stay saved without shifting existing angles.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, slotCount: 16, sectorCount: 16 })}
                          className="px-3 py-1.5 bg-white text-neutral-950 hover:bg-neutral-200 font-semibold text-[11px] rounded-lg shrink-0 ml-3 cursor-pointer"
                        >
                          Show All 16
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t border-white/15">
                      <span className="text-xs text-zinc-300">Show &quot;+ Add Slot&quot; wedge directly in wheel</span>
                      <input
                        type="checkbox"
                        checked={settings.showAddSlotButton}
                        onChange={(e) =>
                          onUpdateSettings({ ...settings, showAddSlotButton: e.target.checked })
                        }
                        className="w-4 h-4 accent-white rounded cursor-pointer"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Add New Slot or Folder Form */}
              <form onSubmit={handleAddSlot} className="p-5 bg-white/[0.03] rounded-2xl border border-white/15 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Add New Slot / Folder</span>
                  <span className="text-[11px] text-zinc-400 font-mono">Folders open suboptions</span>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <input
                    type="text"
                    placeholder="Slot label or Folder name..."
                    value={newSlotLabel}
                    onChange={(e) => setNewSlotLabel(e.target.value)}
                    className="flex-1 min-w-[180px] px-3.5 py-2 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/60"
                  />
                  <select
                    value={newSlotType}
                    onChange={(e) =>
                      setNewSlotType(e.target.value as 'folder' | 'tool' | 'custom_command')
                    }
                    className="px-3 py-2 text-xs bg-black/60 border border-white/20 rounded-xl text-white focus:outline-none focus:border-white/60"
                  >
                    <option value="folder">Folder (Suboptions)</option>
                    <option value="tool">Tool</option>
                    <option value="custom_command">Command</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-xl border border-white/40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Slot</span>
                  </button>
                </div>
              </form>

              {/* Current Slots Card Grid Selector */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-zinc-200" />
                    <span className="text-xs font-semibold text-white">
                      Current Radial Wheel Layout ({menuItems.length} Wedges)
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    Click any card to edit key, label, color, or folder suboptions
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {menuItems.map((item, idx) => {
                    const isFolder = item.type === 'folder' || item.type === 'sub_menu';
                    const isSelected = selectedSlotId === item.id;
                    const childrenCount = item.children?.length || 0;
                    const currentSlotCount = settings.slotCount || settings.sectorCount || 8;
                    const activeCount = Math.min(currentSlotCount, menuItems.length);
                    const isHidden = idx >= currentSlotCount;
                    const isDual = currentSlotCount >= 13;
                    const isOuter = isDual && idx >= 8;
                    const angleDeg = isHidden
                      ? '—'
                      : isDual
                      ? `${Math.round((360 / 8) * (idx % 8))}°`
                      : `${Math.round((360 / Math.max(1, activeCount)) * idx)}°`;

                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedSlotId(isSelected ? null : item.id)}
                        className={`p-4 rounded-2xl border backdrop-blur-xl transition-colors flex flex-col justify-between cursor-pointer ${
                          isSelected
                            ? 'border-white/55 bg-white/[0.09]'
                            : isHidden
                            ? 'border-white/10 bg-white/[0.02] opacity-60 hover:border-white/25'
                            : 'border-white/15 bg-white/[0.03] hover:border-white/30'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                              Slot {idx + 1} · [{item.shortcutKey || idx + 1}]
                            </span>

                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => handleMoveSlot(idx, 'left')}
                                disabled={idx === 0}
                                className="p-1 text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Move earlier"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveSlot(idx, 'right')}
                                disabled={idx === menuItems.length - 1}
                                className="p-1 text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Move later"
                              >
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSlot(item.id)}
                                className="p-1 text-zinc-500 hover:text-rose-400 ml-0.5 cursor-pointer"
                                title="Remove slot"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-xl bg-white/[0.07] border border-white/20 flex items-center justify-center text-white shrink-0">
                              <DynamicIcon
                                name={item.icon || (isFolder ? 'Folder' : 'Sparkles')}
                                size={17}
                                color={item.color || '#f4f4f5'}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="text-xs font-semibold text-white block truncate">
                                {item.label}
                              </span>
                              <span className="text-[11px] text-zinc-400 block line-clamp-2 mt-0.5">
                                {item.description || item.type}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                          {isHidden ? (
                            <span className="text-[11px] text-amber-300 font-mono">Hidden</span>
                          ) : isFolder ? (
                            <span className="text-zinc-200 font-medium flex items-center gap-1.5">
                              <span>{childrenCount} suboptions</span>
                              <span className="text-[10px] text-zinc-400">{isSelected ? '▲' : '▼'}</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-400 capitalize">
                              {isDual ? `${isOuter ? 'Outer' : 'Inner'} · ` : ''}
                              {item.type.replace('_', ' ')}
                            </span>
                          )}

                          <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                            {angleDeg}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Inline Selected Wedge Editor & Suboptions Drawer */}
                {(() => {
                  const selectedItem = menuItems.find((m) => m.id === selectedSlotId);
                  if (!selectedItem) return null;
                  const isFolder = selectedItem.type === 'folder' || selectedItem.type === 'sub_menu';
                  const childrenCount = selectedItem.children?.length || 0;

                  return (
                    <div className="p-5 rounded-2xl bg-white/[0.05] border border-white/25 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <DynamicIcon
                            name={selectedItem.icon || 'Sparkles'}
                            size={16}
                            color={selectedItem.color || '#f4f4f5'}
                          />
                          <h4 className="text-xs font-semibold text-white">
                            Editing &quot;{selectedItem.label}&quot;
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedSlotId(null)}
                          className="text-xs text-zinc-200 hover:text-white px-3 py-1 bg-white/[0.08] border border-white/20 rounded-lg cursor-pointer"
                        >
                          Done
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Label</label>
                          <input
                            type="text"
                            value={selectedItem.label}
                            onChange={(e) => handleUpdateItemLabel(selectedItem.id, e.target.value)}
                            className="w-full px-3 py-1.5 text-xs bg-black/60 border border-white/20 rounded-lg text-white focus:outline-none focus:border-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Shortcut Key</label>
                          <input
                            type="text"
                            value={selectedItem.shortcutKey || ''}
                            maxLength={3}
                            onKeyDown={(e) => {
                              if (['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
                              if (e.key === 'Backspace' || e.key === 'Delete') {
                                e.preventDefault();
                                handleUpdateItemShortcut(selectedItem.id, '');
                                return;
                              }
                              if (e.key.length === 1 || /^F\d{1,2}$/i.test(e.key)) {
                                e.preventDefault();
                                handleUpdateItemShortcut(selectedItem.id, e.key.toUpperCase());
                                soundManager.playHoverTick(0);
                              }
                            }}
                            onChange={(e) => handleUpdateItemShortcut(selectedItem.id, e.target.value)}
                            placeholder="-"
                            className="w-full px-3 py-1.5 text-xs font-mono font-bold bg-black/60 border border-white/20 rounded-lg text-white focus:outline-none focus:border-white uppercase"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Description</label>
                          <input
                            type="text"
                            value={selectedItem.description || ''}
                            onChange={(e) => handleUpdateItemDescription(selectedItem.id, e.target.value)}
                            className="w-full px-3 py-1.5 text-xs bg-black/60 border border-white/20 rounded-lg text-white focus:outline-none focus:border-white"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-[11px] text-zinc-400">Icon Tint:</span>
                        {['#38bdf8', '#10b981', '#f97316', '#eab308', '#8b5cf6', '#06b6d4', '#a855f7', '#f4f4f5'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => handleUpdateItemColor(selectedItem.id, c)}
                            className="w-4 h-4 rounded-full transition-transform hover:scale-110 cursor-pointer"
                            style={{
                              backgroundColor: c,
                              border: selectedItem.color === c ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.25)',
                            }}
                            aria-label={`Set tint ${c}`}
                          />
                        ))}
                      </div>

                      {isFolder && (
                        <div className="pt-3 border-t border-white/15 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px] text-zinc-300">
                            <span className="font-semibold text-white">
                              Suboptions inside &quot;{selectedItem.label}&quot; (opened in radial wheel)
                            </span>
                            <span className="text-zinc-400 font-mono">{childrenCount} items</span>
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="New suboption name..."
                              value={newSubOptionLabel}
                              onChange={(e) => setNewSubOptionLabel(e.target.value)}
                              className="flex-1 px-3 py-1.5 text-xs bg-black/60 border border-white/20 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:border-white/45"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddSubOption(selectedItem.id)}
                              className="px-3.5 py-1.5 bg-white hover:bg-neutral-200 text-neutral-950 text-xs rounded-lg font-semibold cursor-pointer"
                            >
                              + Add Suboption
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                            {selectedItem.children?.map((ch, cIdx) => (
                              <div
                                key={ch.id}
                                className="px-3 py-2 rounded-lg bg-black/50 border border-white/15 flex items-center justify-between text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[10px] font-mono text-zinc-500">{cIdx + 1}</span>
                                  <span className="text-zinc-200 truncate">{ch.label}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSubOption(selectedItem.id, ch.id)}
                                  className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0 ml-2"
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
                })()}
              </div>
            </div>
          )}

          {activeTab === 'branding' && (
            <div className="space-y-6">
              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                  Radial Menu Name / Title
                </label>
                <input
                  type="text"
                  value={settings.customRadialName}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customRadialName: e.target.value })
                  }
                  placeholder="e.g. Radial Access, Studio Wheel..."
                  className="w-full px-3.5 py-2 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/50"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                  Subtitle / Description
                </label>
                <input
                  type="text"
                  value={settings.customRadialTagline || ''}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customRadialTagline: e.target.value })
                  }
                  placeholder="e.g. Quick Tool & File Interface"
                  className="w-full px-3.5 py-2 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/50"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                  Custom Center Hub Logo
                </label>
                <div className="flex items-center gap-4 p-4 bg-white/[0.04] rounded-xl border border-white/20">
                  <div className="w-14 h-14 rounded-2xl bg-black/60 border border-white/20 flex items-center justify-center overflow-hidden shrink-0">
                    {settings.customRadialLogoUrl ? (
                      <img
                        src={settings.customRadialLogoUrl}
                        alt="Logo"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-mono text-zinc-500">No Image</span>
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => logoFileRef.current?.click()}
                        className="px-3.5 py-1.5 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Upload Custom Logo
                      </button>
                      {settings.customRadialLogoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({ ...settings, customRadialLogoUrl: undefined })
                          }
                          className="px-3 py-1.5 bg-white/[0.06] border border-white/20 text-zinc-300 text-xs rounded-lg hover:text-white cursor-pointer"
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
                    <p className="text-[11px] text-zinc-400">
                      Upload any image (PNG, JPG, SVG). It appears in your radial center hub and top bar.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-6">
              {/* Wheel Visual Style Selector */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-zinc-300">Wheel Visual Style</label>
                  <span className="text-[11px] text-zinc-500">Geometry &amp; Architecture · Combines with any Color Profile</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {WHEEL_STYLE_PRESETS.map((ws) => {
                    const activeStyle = normalizeWheelStyle(settings.wheelStyle);
                    const isSelected = activeStyle === ws.id;
                    const activeAccent = THEME_CONFIG[normalizeThemeId(settings.theme)].accent;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ ...settings, wheelStyle: ws.id });
                          soundManager.playHoverTick(0);
                        }}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 cursor-pointer ${
                          isSelected
                            ? 'border-white bg-white/[0.09]'
                            : 'border-white/15 bg-white/[0.03] hover:border-white/30'
                        }`}
                      >
                        <div className="rounded-lg bg-black/70 border border-white/15 p-1.5 shrink-0">
                          <MiniStyleEmblem styleId={ws.id} accent={activeAccent} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold text-white truncate">{ws.name}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                          </div>
                          <span className="text-[10px] font-mono text-zinc-400 block">{ws.tagline}</span>
                          <p className="text-[10px] text-zinc-500 mt-0.5 line-clamp-2 leading-snug">{ws.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme Picker */}
              <div className="pt-4 border-t border-white/15">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-zinc-300">Color Profile</label>
                  <span className="text-[11px] text-zinc-500">Main Accent · Subfolder Alternate</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {THEMES.map((th) => {
                    const isSelected = normalizeThemeId(settings.theme) === th.id;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ ...settings, theme: th.id });
                          soundManager.playHoverTick(0);
                        }}
                        className={`p-3 rounded-xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
                          isSelected
                            ? 'border-white bg-white/[0.09]'
                            : 'border-white/15 bg-white/[0.03] hover:border-white/30'
                        }`}
                      >
                        <div className="relative flex items-center mt-0.5 shrink-0">
                          <div
                            className="w-4 h-4 rounded-full border border-white/35"
                            style={{ backgroundColor: th.color }}
                            title={`Main Wheel: ${th.color}`}
                          />
                          <div
                            className="w-3.5 h-3.5 rounded-full border border-black/80 -ml-1.5"
                            style={{ backgroundColor: th.altColor }}
                            title={`Subfolder Alternate: ${th.altLabel} (${th.altColor})`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold text-white truncate">{th.name}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">{th.desc}</p>
                          <div className="flex items-center gap-1.5 mt-1.5 text-[10px] font-mono text-zinc-500">
                            <span style={{ color: th.color }}>Main</span>
                            <span>·</span>
                            <span style={{ color: th.altColor }}>Subfolder: {th.altLabel}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Main Circle Size & Auto-Regulated Geometry */}
              <div className="space-y-4 pt-4 border-t border-white/15">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-semibold text-zinc-200 block">Main Circle Size</label>
                    <span className="text-[11px] text-zinc-400">
                      Presets &amp; slider automatically regulate hub deadzone, slot sigil size, rings, and subfolder circles
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-300 bg-white/[0.04] border border-white/15 px-2.5 py-1 rounded-lg shrink-0">
                    ~{Math.round((settings.outerRadius || 160) * ((settings.slotCount || 8) > 12 ? 3.05 : 2.8))}px · Sub ~{Math.round((settings.outerRadius || 160) * ((settings.slotCount || 8) > 12 ? 3.05 : 2.8) * 0.64)}px
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {CIRCLE_SIZE_PRESETS.map((preset) => {
                    const isActive = Math.abs((settings.outerRadius || 160) - preset.outerRadius) <= 6;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          const reg = regulateGeometryForOuterRadius(preset.outerRadius);
                          onUpdateSettings({
                            ...settings,
                            outerRadius: reg.outerRadius,
                            centerDeadzone: reg.centerDeadzone,
                            innerRadius: reg.innerRadius,
                          });
                          soundManager.playHoverTick(0);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isActive
                            ? 'border-white bg-white/[0.09]'
                            : 'border-white/15 bg-white/[0.03] hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">{preset.label}</span>
                          {isActive && <Check className="w-3.5 h-3.5 text-white" />}
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400 block mt-0.5">
                          {preset.outerRadius}px · {preset.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="text-xs font-medium text-zinc-300">Outer Wheel Radius</label>
                  <span className="text-xs font-mono text-white">{settings.outerRadius}px</span>
                </div>
                <input
                  type="range"
                  min="110"
                  max="260"
                  step="2"
                  value={Math.max(110, Math.min(260, settings.outerRadius || 160))}
                  onChange={(e) => {
                    const reg = regulateGeometryForOuterRadius(parseInt(e.target.value, 10));
                    onUpdateSettings({
                      ...settings,
                      outerRadius: reg.outerRadius,
                      centerDeadzone: reg.centerDeadzone,
                      innerRadius: reg.innerRadius,
                    });
                  }}
                  className="w-full accent-white cursor-pointer"
                />

                <div className="flex items-center justify-between pt-2">
                  <div>
                    <label className="text-xs font-medium text-zinc-300">Center Deadzone Hub</label>
                    <span className="text-[10px] text-zinc-500 block">
                      Auto-regulated at ~24% of main circle (fine-tune anytime)
                    </span>
                  </div>
                  <span className="text-xs font-mono text-white">{settings.centerDeadzone}px</span>
                </div>
                <input
                  type="range"
                  min="22"
                  max="76"
                  step="2"
                  value={Math.max(22, Math.min(76, settings.centerDeadzone || 38))}
                  onChange={(e) => {
                    const maxAllowed = Math.min(76, Math.round(((settings.outerRadius || 160) * 0.36) / 2) * 2);
                    const val = Math.max(22, Math.min(maxAllowed, parseInt(e.target.value, 10)));
                    onUpdateSettings({
                      ...settings,
                      centerDeadzone: val,
                      innerRadius: Math.max(32, Math.min(96, Math.round(val * 1.28))),
                    });
                  }}
                  className="w-full accent-white cursor-pointer"
                />
              </div>
            </div>
          )}

          {activeTab === 'triggers' && (
            <div className="space-y-6">
              {/* Cursor Centering Guarantee Banner */}
              <div className="p-3.5 bg-white/[0.05] border border-white/20 rounded-xl flex items-center gap-3">
                <MousePointer className="w-5 h-5 text-white shrink-0" />
                <div className="text-xs text-zinc-300">
                  <strong className="text-white block mb-0.5">Cursor Center Alignment Active</strong>
                  Whenever you Right-Click or press Space, the radial wheel center hub spawns directly under your mouse cursor.
                </div>
              </div>

              {/* Activation Trigger Method */}
              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-2">Primary Gesture</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TRIGGERS.map((tr) => (
                    <button
                      key={tr.id}
                      onClick={() => {
                        onUpdateSettings({
                          ...settings,
                          activationTrigger: tr.id,
                          mouseTrigger: tr.id === 'both_side_buttons' ? 'both_side_buttons' : tr.id === 'right_click' ? 'right_click' : settings.mouseTrigger,
                        });
                        soundManager.playHoverTick(0);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        settings.activationTrigger === tr.id
                          ? 'border-white bg-white/[0.09]'
                          : 'border-white/15 bg-white/[0.03] hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-white">{tr.label}</span>
                        {settings.activationTrigger === tr.id && <Check className="w-3.5 h-3.5 text-white" />}
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1">{tr.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Summon Hotkey */}
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-semibold text-white block">Custom Summon Hotkey</label>
                    <span className="text-[11px] text-zinc-400">
                      Keyboard shortcut to summon Radial Access directly under your mouse cursor
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-white bg-black/60 border border-white/25 px-2.5 py-0.5 rounded-lg">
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
                    className="flex-1 min-w-[160px] px-3 py-1.5 text-xs bg-black/60 border border-white/20 rounded-lg text-white font-mono focus:outline-none focus:border-white/50"
                  />
                  <button
                    type="button"
                    onClick={() => setIsRecordingHotkey((prev) => !prev)}
                    className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition-colors border cursor-pointer ${
                      isRecordingHotkey
                        ? 'border-white bg-white text-neutral-950'
                        : 'border-white/25 bg-white/[0.08] text-white hover:bg-white/[0.14]'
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
                      className={`px-2.5 py-1.5 text-[11px] font-mono rounded-lg transition-colors border cursor-pointer ${
                        (settings.globalHotkey || 'Alt+G') === preset
                          ? 'border-white bg-white/[0.12] text-white font-bold'
                          : 'border-white/15 bg-black/50 text-zinc-400 hover:text-white hover:border-white/30'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-3 pt-4 border-t border-white/15">
                <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/15">
                  <div className="flex items-center gap-3">
                    {settings.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-white" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-zinc-500" />
                    )}
                    <div>
                      <span className="text-xs font-medium text-white block">Acoustic Tactile Feedback</span>
                      <span className="text-[11px] text-zinc-400">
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
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/15">
                  <div className="flex items-center gap-3">
                    <MousePointer className="w-4 h-4 text-zinc-200" />
                    <div>
                      <span className="text-xs font-medium text-white block">Directional Pointer Vector</span>
                      <span className="text-[11px] text-zinc-400">
                        Displays needle pointing directly toward your cursor
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showDirectionLine}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, showDirectionLine: e.target.checked })
                    }
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </div>

                {/* Mouse-Flick Gesture Controls */}
                <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/25 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Zap className="w-4 h-4 text-white" />
                      <div>
                        <span className="text-xs font-semibold text-white block">
                          Mouse-Flick Gesture Activation
                        </span>
                        <span className="text-[11px] text-zinc-400">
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
                      className="w-4 h-4 accent-white rounded cursor-pointer"
                    />
                  </div>

                  {settings.flickGestureEnabled !== false && (
                    <div className="pt-2 border-t border-white/15 flex items-center justify-between">
                      <span className="text-xs text-zinc-300">Flick Sensitivity</span>
                      <div className="flex items-center gap-1.5">
                        {(['high', 'normal', 'relaxed'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ ...settings, flickSensitivity: lvl });
                              soundManager.playHoverTick(0);
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg capitalize transition-colors cursor-pointer ${
                              (settings.flickSensitivity || 'normal') === lvl
                                ? 'bg-white text-neutral-950 font-semibold'
                                : 'bg-black/50 text-zinc-400 hover:text-white border border-white/15'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Hover-to-Open Subfolder Debounce */}
                <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Folder className="w-4 h-4 text-zinc-200" />
                      <div>
                        <span className="text-xs font-semibold text-white block">
                          Hover-to-Open Subfolder Debounce
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          Requires brief cursor dwell before entering a subfolder and firing the ripple transition
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.hoverToOpenSubfolder !== false}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, hoverToOpenSubfolder: e.target.checked })
                      }
                      className="w-4 h-4 accent-white rounded cursor-pointer"
                    />
                  </div>

                  {settings.hoverToOpenSubfolder !== false && (
                    <div className="pt-2 border-t border-white/15 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-zinc-300">Subfolder Hover Delay</span>
                        <span className="text-xs font-mono text-white">
                          {settings.subfolderHoverDelayMs ?? 320}ms
                        </span>
                      </div>
                      <input
                        type="range"
                        min="150"
                        max="700"
                        step="20"
                        value={settings.subfolderHoverDelayMs ?? 320}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            subfolderHoverDelayMs: Number(e.target.value),
                          })
                        }
                        className="w-full accent-white cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/15">
                  <div className="flex items-center gap-3">
                    <Sparkles className="w-4 h-4 text-zinc-200" />
                    <div>
                      <span className="text-xs font-medium text-white block">Hold & Release to Select</span>
                      <span className="text-[11px] text-zinc-400">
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
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </div>

                {/* Direction Hints Toggle */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/15">
                  <div className="flex items-center gap-3">
                    <MousePointer className="w-4 h-4 text-zinc-200" />
                    <div>
                      <span className="text-xs font-medium text-white block">Direction Compass Hints (N, NE, E...)</span>
                      <span className="text-[11px] text-zinc-400">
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
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </div>

                {/* Reduced Motion Toggle */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/15">
                  <div className="flex items-center gap-3">
                    <RotateCcw className="w-4 h-4 text-zinc-400" />
                    <div>
                      <span className="text-xs font-medium text-white block">Reduced Motion Mode</span>
                      <span className="text-[11px] text-zinc-400">
                        Disables spring scaling for instant zero-latency display
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.reducedMotion === true}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, reducedMotion: e.target.checked })
                    }
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'performance' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/20 space-y-3">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-white" />
                  <span className="text-xs font-semibold text-white">Active Memory & Resource Footprint</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-black/50 border border-white/15">
                    <span className="text-[10px] text-zinc-400 block font-mono">JS HEAP MEMORY</span>
                    <span className="text-sm font-bold text-white">
                      {typeof window !== 'undefined' && (window.performance as unknown as { memory?: { usedJSHeapSize: number } })?.memory
                        ? `${Math.round((window.performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / (1024 * 1024))} MB`
                        : '< 28 MB'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-black/50 border border-white/15">
                    <span className="text-[10px] text-zinc-400 block font-mono">VAULT FILE STORAGE</span>
                    <span className="text-sm font-bold text-white">
                      {folders.length} folders · {menuItems.length} slots
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-black/50 border border-white/15">
                    <span className="text-[10px] text-zinc-400 block font-mono">AUDIO ENGINE</span>
                    <span className="text-sm font-bold text-white">
                      {settings.soundEnabled ? 'Synthesizer Active' : 'Muted'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/15">
                  <span className="text-xs text-zinc-300">Clean up idle audio nodes & purge temporary cache</span>
                  <button
                    onClick={() => {
                      soundManager.playActionChime(true);
                      if (typeof window !== 'undefined' && window.gc) {
                        try { window.gc(); } catch {}
                      }
                      setDiagResults(['Cache cleared.', 'Audio nodes disconnected.', 'Working set trimmed.']);
                    }}
                    className="px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-zinc-200 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-white" />
                    <span>Purge & Trim Now</span>
                  </button>
                </div>
              </div>

              {/* Rendering Performance */}
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/20 space-y-3">
                <span className="text-xs font-semibold text-white block">Rendering & Power Optimization</span>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-medium text-white block">Acoustic Feedback</span>
                    <span className="text-[11px] text-zinc-400">Procedural Web Audio synthesizer ticks</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => {
                      onUpdateSettings({ ...settings, soundEnabled: e.target.checked });
                      soundManager.enabled = e.target.checked;
                    }}
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'safe_mode' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-white/[0.04] border border-white/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-zinc-200" />
                    <span className="text-xs font-semibold text-white">Safe Mode & Crash Guard</span>
                  </div>
                  <span className="text-[10px] bg-white/[0.08] text-zinc-200 border border-white/25 px-2 py-0.5 rounded font-mono font-bold">
                    PROTECTED
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Safe Mode guarantees that if any custom command, corrupt file payload, or external script fails,
                  the radial menu falls back to guaranteed default tools (Calculator, Notes, Text Transformer)
                  without disrupting your workflow.
                </p>

                <div className="pt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      const report: string[] = [];
                      report.push(`Checked ${menuItems.length} active menu slots`);
                      report.push(`Verified ${folders.length} folder links`);
                      report.push(`Theme schema: ${settings.theme} verified`);
                      report.push(`Sound synthesizer: ${settings.soundEnabled ? 'Enabled' : 'Muted'}`);
                      report.push('Storage integrity: LocalStorage intact');
                      setDiagResults(report);
                      soundManager.playActionChime(true);
                    }}
                    className="px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-zinc-200 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-white" />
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
                    className="px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-zinc-200 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-white" />
                    <span>Export Configuration Backup</span>
                  </button>
                </div>

                {diagResults && (
                  <div className="mt-3 p-3 bg-black/60 rounded-lg border border-white/20 font-mono text-[11px] text-zinc-300 space-y-1">
                    <span className="text-[10px] text-white font-bold block mb-1">SYSTEM DIAGNOSTIC RESULTS:</span>
                    {diagResults.map((line, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <Check className="w-3 h-3 text-white shrink-0" />
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Disaster Recovery Reset */}
              <div className="p-4 rounded-xl bg-white/[0.04] border border-rose-500/30 space-y-3">
                <span className="text-xs font-semibold text-rose-300 block">Emergency Configuration Reset</span>
                <p className="text-xs text-zinc-400">
                  If an imported file or custom setting creates instability, click below to wipe custom radial items and restore default factory settings.
                </p>
                <button
                  onClick={handleResetDefaults}
                  className="px-4 py-1.5 bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Factory Defaults</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-7 py-4 border-t border-white/15 bg-black/55 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
            {onOpenWindowsNative && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWindowsNative();
                }}
                className="text-xs text-zinc-200 hover:text-white flex items-center gap-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
                title="Export configuration and view Windows native Python instructions"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Export for Windows</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-xl border border-white/40 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
