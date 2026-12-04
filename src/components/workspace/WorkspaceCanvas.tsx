import React, { useState, useRef } from 'react';
import { UserFile, UserFolder, RadialItem, RadialSettings, ContextProfile } from '../../types/radial';
import {
  FileText,
  UploadCloud,
  Sparkles,
  Zap,
  Folder,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Image as ImageIcon,
  Layers,
  Wrench,
  Terminal,
  Clock,
  Palette,
  Check,
  Copy,
  Target,
  Monitor,
} from 'lucide-react';
import { DynamicIcon } from '../common/DynamicIcon';
import { RadialBrandLogo } from '../common/RadialBrandLogo';
import { soundManager } from '../../utils/audio';

interface WorkspaceCanvasProps {
  files: UserFile[];
  folders: UserFolder[];
  menuItems: RadialItem[];
  settings: RadialSettings;
  onUpdateSettings: (settings: RadialSettings) => void;
  onUpdateMenuItems: (items: RadialItem[]) => void;
  onAddFolder: (folder: UserFolder) => void;
  onOpenRadialAt: (x: number, y: number) => void;
  onOpenFile: (file: UserFile) => void;
  onOpenFilesHub: () => void;
  onOpenDrill: () => void;
  onOpenCustomizer: () => void;
  onOpenBenchmark?: () => void;
  onOpenPacks?: () => void;
  onOpenWindowsNative?: () => void;
  onSwitchContext?: (context: ContextProfile) => void;
  onDropFiles: (files: FileList) => void;
  lastActionMessage: string | null;
  bufferText: string;
  setBufferText: (text: string) => void;
}

const PRESET_ICONS = ['Compass', 'Zap', 'Flame', 'Cpu', 'Terminal', 'Sparkles', 'Layers', 'Code'];
const PRESET_COLORS = ['#f4f4f5', '#a1a1aa', '#38bdf8', '#10b981', '#fbbf24', '#f43f5e', '#a855f7', '#6366f1'];

export const WorkspaceCanvas: React.FC<WorkspaceCanvasProps> = ({
  files,
  menuItems,
  settings,
  onUpdateSettings,
  onUpdateMenuItems,
  onAddFolder,
  onOpenRadialAt,
  onOpenDrill,
  onOpenBenchmark,
  onOpenWindowsNative,
  onSwitchContext,
  onDropFiles,
  lastActionMessage,
  bufferText,
  setBufferText,
}) => {
  const [activeTab, setActiveTab] = useState<'slots_builder' | 'sandbox' | 'branding'>('slots_builder');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Background Creator State
  const [newSlotType, setNewSlotType] = useState<'folder' | 'tool' | 'file' | 'custom_command'>('folder');
  const [newSlotLabel, setNewSlotLabel] = useState('');
  const [newSlotColor, setNewSlotColor] = useState('#f4f4f5');
  const [selectedFileForSlot, setSelectedFileForSlot] = useState<string>('');
  const [selectedToolForSlot, setSelectedToolForSlot] = useState<string>('calculator');
  const [selectedFolderForSuboptions, setSelectedFolderForSuboptions] = useState<RadialItem | null>(null);
  const [newSuboptionLabel, setNewSuboptionLabel] = useState('');

  const contexts: { id: ContextProfile; label: string }[] = [
    { id: 'global', label: 'Global' },
    { id: 'vscode', label: 'VS Code' },
    { id: 'figma', label: 'Figma' },
    { id: 'premiere', label: 'Premiere' },
  ];

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      onUpdateSettings({
        ...settings,
        customRadialLogoUrl: dataUrl,
      });
      soundManager.playActionChime(true);
    };
    reader.readAsDataURL(file);
  };

  const handleClearLogo = () => {
    onUpdateSettings({
      ...settings,
      customRadialLogoUrl: undefined,
    });
    soundManager.playHoverTick(0);
  };

  const handleAddSlotFromBackground = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSlotLabel.trim()) return;

    if (newSlotType === 'folder') {
      const folderId = `folder-${Date.now()}`;
      const newFolder: UserFolder = {
        id: folderId,
        name: newSlotLabel.trim(),
        color: newSlotColor,
        icon: 'Folder',
        isPinnedToRadial: true,
        description: 'Folder with custom suboptions',
      };
      onAddFolder(newFolder);

      const newSlot: RadialItem = {
        id: `slot-folder-${folderId}`,
        label: newSlotLabel.trim(),
        shortLabel: newSlotLabel.trim().slice(0, 9),
        icon: 'Folder',
        color: newSlotColor,
        type: 'folder',
        folderId,
        shortcutKey: String((menuItems.length % 9) + 1),
        description: 'Folder: Click or flick to open suboptions',
        children: [
          {
            id: `sub-init-${Date.now()}`,
            label: 'Quick Note',
            icon: 'PenTool',
            color: '#f4f4f5',
            type: 'tool',
            toolId: 'notes',
            shortcutKey: '1',
            description: 'Note inside folder',
          },
        ],
      };
      onUpdateMenuItems([...menuItems, newSlot]);
    } else if (newSlotType === 'file') {
      const targetFile = files.find((f) => f.id === selectedFileForSlot) || files[0];
      const newSlot: RadialItem = {
        id: `slot-file-${Date.now()}`,
        label: targetFile ? targetFile.name : newSlotLabel.trim(),
        shortLabel: targetFile ? targetFile.name.slice(0, 8) : newSlotLabel.trim().slice(0, 8),
        icon: 'FileText',
        color: newSlotColor,
        type: 'file',
        fileId: targetFile?.id,
        shortcutKey: String((menuItems.length % 9) + 1),
        description: targetFile ? `Custom File: ${targetFile.name}` : 'Custom file slot',
      };
      onUpdateMenuItems([...menuItems, newSlot]);
    } else if (newSlotType === 'tool') {
      const toolIcons: Record<string, string> = {
        calculator: 'Calculator',
        notes: 'PenTool',
        palette: 'Palette',
        timer: 'Clock',
      };
      const newSlot: RadialItem = {
        id: `slot-tool-${Date.now()}`,
        label: newSlotLabel.trim(),
        shortLabel: newSlotLabel.trim().slice(0, 8),
        icon: toolIcons[selectedToolForSlot] || 'Wrench',
        color: newSlotColor,
        type: 'tool',
        toolId: selectedToolForSlot,
        shortcutKey: String((menuItems.length % 9) + 1),
        description: `Tool: ${newSlotLabel.trim()}`,
      };
      onUpdateMenuItems([...menuItems, newSlot]);
    } else {
      const newSlot: RadialItem = {
        id: `slot-cmd-${Date.now()}`,
        label: newSlotLabel.trim(),
        shortLabel: newSlotLabel.trim().slice(0, 8),
        icon: 'Sparkles',
        color: newSlotColor,
        type: 'custom_command',
        shortcutKey: String((menuItems.length % 9) + 1),
        description: 'Custom command slot',
      };
      onUpdateMenuItems([...menuItems, newSlot]);
    }

    setNewSlotLabel('');
    soundManager.playActionChime(true);
  };

  const handleMoveSlot = (index: number, direction: 'left' | 'right') => {
    const targetIdx = direction === 'left' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= menuItems.length) return;

    const updated = [...menuItems];
    const temp = updated[index];
    updated[index] = updated[targetIdx];
    updated[targetIdx] = temp;

    updated.forEach((item, idx) => {
      item.shortcutKey = String((idx % 9) + 1);
    });

    onUpdateMenuItems(updated);
    soundManager.playHoverTick(0);
  };

  const handleDeleteSlot = (id: string) => {
    const updated = menuItems.filter((item) => item.id !== id);
    updated.forEach((item, idx) => {
      item.shortcutKey = String((idx % 9) + 1);
    });
    onUpdateMenuItems(updated);
    soundManager.playHoverTick(1);
    if (selectedFolderForSuboptions?.id === id) {
      setSelectedFolderForSuboptions(null);
    }
  };

  const handleAddSuboptionFromBackground = (folderSlotId: string) => {
    if (!newSuboptionLabel.trim()) return;

    const updated = menuItems.map((item) => {
      if (item.id === folderSlotId) {
        const children = item.children || [];
        const newChild: RadialItem = {
          id: `child-${Date.now()}`,
          label: newSuboptionLabel.trim(),
          icon: 'Sparkles',
          color: item.color || '#f4f4f5',
          type: 'custom_command',
          shortcutKey: String((children.length % 9) + 1),
          description: `Suboption inside ${item.label}`,
        };
        const updatedItem = {
          ...item,
          children: [...children, newChild],
        };
        setSelectedFolderForSuboptions(updatedItem);
        return updatedItem;
      }
      return item;
    });

    onUpdateMenuItems(updated);
    setNewSuboptionLabel('');
    soundManager.playActionChime(true);
  };

  const handleCopyBuffer = () => {
    navigator.clipboard.writeText(bufferText);
    setCopied(true);
    soundManager.playActionChime(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="flex-1 flex flex-col px-6 sm:px-10 py-10 max-w-6xl mx-auto w-full gap-8 select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer.files) {
          onDropFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hero Playground */}
      <section className="relative z-10 rounded-2xl p-7 sm:p-9 glass-surface overflow-hidden">
        <div className="absolute -top-24 right-0 w-96 h-96 bg-sky-300/[0.08] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-4 max-w-2xl">
            <div className="flex items-center gap-2.5 text-xs text-zinc-400 font-medium">
              <span>Interactive Web Playground</span>
              <span aria-hidden="true">·</span>
              <span>Zero-Install Sandbox</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-zinc-300">{menuItems.length} Active Slots</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight text-balance">
              The Ergonomic Marking Menu &amp; Quick Launcher
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed max-w-xl">
              Zero-travel motor memory grounded in Kurtenbach &amp; Buxton’s marking menu geometry. Every target is an equidistant angular wedge with effortless flick activation.
            </p>

            {/* 3-Step Interaction Row */}
            <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
              <div className="p-3.5 rounded-xl glass-card flex items-start gap-3">
                <span className="w-6 h-6 rounded-lg bg-white/[0.14] text-white border border-white/30 flex items-center justify-center font-mono font-semibold text-[11px] shrink-0">
                  1
                </span>
                <div>
                  <strong className="text-white block font-semibold">Summon at Cursor</strong>
                  <span className="text-zinc-300/85 text-[11px]">Zero travel distance</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl glass-card flex items-start gap-3">
                <span className="w-6 h-6 rounded-lg bg-white/[0.14] text-white border border-white/30 flex items-center justify-center font-mono font-semibold text-[11px] shrink-0">
                  2
                </span>
                <div>
                  <strong className="text-white block font-semibold">Directional Flick</strong>
                  <span className="text-zinc-300/85 text-[11px]">Equidistant wedge targets</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl glass-card flex items-start gap-3">
                <span className="w-6 h-6 rounded-lg bg-white/[0.14] text-white border border-white/30 flex items-center justify-center font-mono font-semibold text-[11px] shrink-0">
                  3
                </span>
                <div>
                  <strong className="text-white block font-semibold">Release to Fire</strong>
                  <span className="text-zinc-300/85 text-[11px] font-mono tabular-nums">Executed in ~0.22s</span>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Action Column */}
          <div className="flex flex-col gap-3 shrink-0 sm:min-w-[235px]">
            <button
              type="button"
              onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                onOpenRadialAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
              }}
              className="w-full py-3 px-5 bg-white hover:bg-neutral-200 text-neutral-950 font-semibold text-xs rounded-xl border border-white/40 flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Test Radial Wheel Now</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onOpenDrill}
                className="py-2.5 px-3 bg-white/[0.05] hover:bg-white/[0.11] text-zinc-100 font-medium text-xs rounded-xl border border-white/20 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Practice sub-200ms flick reflex"
              >
                <Target className="w-3.5 h-3.5 text-zinc-300" />
                <span>Trainer</span>
              </button>

              <button
                type="button"
                onClick={onOpenBenchmark}
                className="py-2.5 px-3 bg-white/[0.05] hover:bg-white/[0.11] text-zinc-100 font-medium text-xs rounded-xl border border-white/20 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="View speed proof & competitor matrix"
              >
                <Clock className="w-3.5 h-3.5 text-zinc-300" />
                <span>Speed Proof</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenWindowsNative}
              className="w-full py-2 px-3 bg-black/50 hover:bg-white/[0.08] text-zinc-300 hover:text-white text-xs rounded-xl border border-white/15 flex items-center justify-center gap-2 transition-colors font-mono cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 text-zinc-400" />
              <span>Launch Windows .exe</span>
            </button>
          </div>
        </div>
      </section>

      {/* Centered Navigation & Workspace Toolbar */}
      <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-5 p-5 rounded-2xl glass-surface">
        {/* Left: Radial Identity */}
        <div className="flex items-center gap-3.5">
          <div className="relative">
            <div className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/25 flex items-center justify-center overflow-hidden">
              {settings.customRadialLogoUrl ? (
                <img
                  src={settings.customRadialLogoUrl}
                  alt="Custom Logo"
                  className="w-full h-full object-cover"
                />
              ) : (
                <DynamicIcon
                  name={settings.customRadialLogoIcon || 'Compass'}
                  className="w-5 h-5 text-white"
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="absolute -bottom-1.5 -right-1.5 p-1 bg-white text-neutral-950 hover:bg-neutral-200 rounded-full border border-black/30 cursor-pointer"
              title="Upload custom logo"
            >
              <ImageIcon className="w-3 h-3" />
            </button>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              onChange={handleLogoUpload}
              className="hidden"
            />
          </div>

          <div>
            <div className="flex items-center gap-2.5">
              <input
                type="text"
                value={settings.customRadialName}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    customRadialName: e.target.value || 'Radial Access',
                  })
                }
                placeholder="Name your Radial..."
                className="text-sm font-semibold text-white bg-transparent hover:bg-white/[0.05] focus:bg-black/60 px-2 py-1 rounded-lg border border-transparent focus:border-white/40 focus:outline-none transition-colors w-40 sm:w-48"
                title="Click to rename your radial menu"
              />
              <span className="text-xs text-zinc-400 font-mono tabular-nums">
                {menuItems.length} wedges
              </span>
            </div>
            <p className="text-xs text-zinc-400 px-2">
              {settings.customRadialTagline || 'Right-click anywhere to summon at cursor'}
            </p>
          </div>
        </div>

        {/* Center: Workspace Mode Tabs */}
        <div className="flex items-center p-1 bg-black/50 rounded-xl border border-white/15">
          <button
            type="button"
            onClick={() => setActiveTab('slots_builder')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'slots_builder'
                ? 'bg-white text-neutral-950 font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Slots Deck</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('branding')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'branding'
                ? 'bg-white text-neutral-950 font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Logo &amp; Style</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sandbox')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'sandbox'
                ? 'bg-white text-neutral-950 font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Text Sandbox</span>
          </button>
        </div>

        {/* Right: Context Switcher */}
        {onSwitchContext && (
          <div className="flex items-center p-1 bg-black/50 rounded-xl border border-white/15">
            {contexts.map((ctx) => {
              const isActive = settings.activeContext === ctx.id;
              return (
                <button
                  key={ctx.id}
                  type="button"
                  onClick={() => onSwitchContext(ctx.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white/15 text-white border border-white/25'
                      : 'text-zinc-400 hover:text-white border border-transparent'
                  }`}
                >
                  {ctx.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* TAB 1: SLOTS BUILDER & MANAGEMENT */}
      {activeTab === 'slots_builder' && (
        <div className="relative z-10 flex flex-col gap-8">
          {/* Add Slot Panel */}
          <div className="p-6 rounded-2xl glass-surface flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Plus className="w-4 h-4 text-zinc-200" />
                <h2 className="text-sm font-semibold text-white">Add New Wedge to Wheel</h2>
              </div>
              <span className="text-xs text-zinc-400">
                Choose a slot type below to append directly to your active wheel
              </span>
            </div>

            {/* Type selector cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => {
                  setNewSlotType('folder');
                  setNewSlotLabel('My New Folder');
                  setNewSlotColor('#f4f4f5');
                }}
                className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  newSlotType === 'folder'
                    ? 'border-white/50 bg-white/[0.1] text-white'
                    : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white hover:border-white/30'
                }`}
              >
                <Folder className="w-4 h-4 text-zinc-200 shrink-0" />
                <div>
                  <span className="text-xs font-semibold block">Folder</span>
                  <span className="text-[11px] text-zinc-400">Opens suboptions</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewSlotType('file');
                  if (files.length > 0) {
                    setSelectedFileForSlot(files[0].id);
                    setNewSlotLabel(files[0].name);
                  }
                  setNewSlotColor('#f4f4f5');
                }}
                className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  newSlotType === 'file'
                    ? 'border-white/50 bg-white/[0.1] text-white'
                    : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white hover:border-white/30'
                }`}
              >
                <FileText className="w-4 h-4 text-zinc-200 shrink-0" />
                <div>
                  <span className="text-xs font-semibold block">Custom File</span>
                  <span className="text-[11px] text-zinc-400">Instant viewer</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewSlotType('tool');
                  setNewSlotLabel('Quick Tool');
                  setNewSlotColor('#f4f4f5');
                }}
                className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  newSlotType === 'tool'
                    ? 'border-white/50 bg-white/[0.1] text-white'
                    : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white hover:border-white/30'
                }`}
              >
                <Wrench className="w-4 h-4 text-zinc-200 shrink-0" />
                <div>
                  <span className="text-xs font-semibold block">Tool</span>
                  <span className="text-[11px] text-zinc-400">Calc, Notes, Timer</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewSlotType('custom_command');
                  setNewSlotLabel('Custom Action');
                  setNewSlotColor('#f4f4f5');
                }}
                className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  newSlotType === 'custom_command'
                    ? 'border-white/50 bg-white/[0.1] text-white'
                    : 'border-white/15 bg-black/40 text-zinc-400 hover:text-white hover:border-white/30'
                }`}
              >
                <Terminal className="w-4 h-4 text-zinc-200 shrink-0" />
                <div>
                  <span className="text-xs font-semibold block">Action</span>
                  <span className="text-[11px] text-zinc-400">Command trigger</span>
                </div>
              </button>
            </div>

            {/* Input Form */}
            <form onSubmit={handleAddSlotFromBackground} className="flex flex-wrap gap-3 items-center">
              {newSlotType === 'file' ? (
                <div className="flex-1 min-w-[220px] flex gap-2">
                  <select
                    value={selectedFileForSlot}
                    onChange={(e) => {
                      setSelectedFileForSlot(e.target.value);
                      const f = files.find((file) => file.id === e.target.value);
                      if (f) setNewSlotLabel(f.name);
                    }}
                    className="flex-1 px-3.5 py-2.5 text-xs bg-black/60 border border-white/20 rounded-xl text-white focus:outline-none focus:border-white/60"
                  >
                    {files.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({(f.size / 1024).toFixed(1)} KB)
                      </option>
                    ))}
                  </select>
                </div>
              ) : newSlotType === 'tool' ? (
                <div className="flex-1 min-w-[220px] flex gap-2">
                  <select
                    value={selectedToolForSlot}
                    onChange={(e) => {
                      setSelectedToolForSlot(e.target.value);
                      const names: Record<string, string> = {
                        calculator: 'Calculator',
                        notes: 'Quick Notes',
                        palette: 'Color Lab',
                        timer: 'Focus Timer',
                      };
                      setNewSlotLabel(names[e.target.value] || 'Tool');
                    }}
                    className="flex-1 px-3.5 py-2.5 text-xs bg-black/60 border border-white/20 rounded-xl text-white focus:outline-none focus:border-white/60"
                  >
                    <option value="calculator">Calculator</option>
                    <option value="notes">Quick Scratchpad</option>
                    <option value="palette">Color Lab &amp; Eyedropper</option>
                    <option value="timer">Focus Timer</option>
                  </select>
                </div>
              ) : (
                <input
                  type="text"
                  placeholder={newSlotType === 'folder' ? 'Folder Name (opens suboptions)' : 'Slot Label...'}
                  value={newSlotLabel}
                  onChange={(e) => setNewSlotLabel(e.target.value)}
                  className="flex-1 min-w-[220px] px-4 py-2.5 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/60"
                />
              )}

              {/* Accent swatches */}
              <div className="flex items-center gap-2 px-3.5 py-2 bg-black/50 rounded-xl border border-white/15">
                <span className="text-[11px] text-zinc-400">Tint</span>
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewSlotColor(c)}
                    className="w-4 h-4 rounded-full transition-transform hover:scale-110 cursor-pointer"
                    style={{
                      backgroundColor: c,
                      border: newSlotColor === c ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                    }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-xl border border-white/40 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Wedge Slot</span>
              </button>
            </form>
          </div>

          {/* Current Slots Grid */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-zinc-200" />
                <h3 className="text-sm font-semibold text-white">
                  Current Radial Wheel Layout ({menuItems.length} Wedges)
                </h3>
              </div>
              <span className="text-xs text-zinc-400">
                Reorder wedges or inspect folder suboptions
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {menuItems.map((item, idx) => {
                const isFolder = item.type === 'folder' || item.type === 'sub_menu';
                const childrenCount = item.children?.length || 0;
                const isSelected = selectedFolderForSuboptions?.id === item.id;

                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-2xl transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'glass-card-selected'
                        : 'glass-card hover:border-white/35'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                          Slot {idx + 1} · [{item.shortcutKey || idx + 1}]
                        </span>

                        <div className="flex items-center gap-1">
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
                            name={item.icon || (isFolder ? 'Folder' : 'Circle')}
                            size={17}
                            color={item.color || '#f4f4f5'}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-semibold text-white block truncate">
                            {item.label}
                          </span>
                          <span className="text-[11px] text-zinc-400 block line-clamp-1 mt-0.5">
                            {item.description || item.type}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                      {isFolder ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedFolderForSuboptions(isSelected ? null : item)
                          }
                          className="text-zinc-200 hover:text-white font-medium flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>{childrenCount} suboptions</span>
                          <span className="text-[10px] text-zinc-400">{isSelected ? '▲' : '▼'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-400 capitalize">{item.type.replace('_', ' ')}</span>
                      )}

                      <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                        {((360 / menuItems.length) * idx).toFixed(0)}°
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Suboptions Manager Drawer */}
          {selectedFolderForSuboptions && (
            <div className="p-6 rounded-2xl glass-surface space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Folder className="w-4 h-4 text-white" />
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Suboptions inside &quot;{selectedFolderForSuboptions.label}&quot;
                    </h4>
                    <p className="text-xs text-zinc-400">
                      Clicking or flicking this folder reveals these nested actions
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedFolderForSuboptions(null)}
                  className="text-xs text-zinc-200 hover:text-white px-3 py-1.5 bg-white/[0.08] border border-white/20 rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>

              <div className="flex gap-2.5">
                <input
                  type="text"
                  placeholder="New suboption name..."
                  value={newSuboptionLabel}
                  onChange={(e) => setNewSuboptionLabel(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/60"
                />
                <button
                  type="button"
                  onClick={() => handleAddSuboptionFromBackground(selectedFolderForSuboptions.id)}
                  className="px-4 py-2 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Add to Folder
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {selectedFolderForSuboptions.children?.map((child, cIdx) => (
                  <div
                    key={child.id}
                    className="p-3 rounded-xl bg-black/50 border border-white/15 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-mono tabular-nums text-zinc-500">{cIdx + 1}</span>
                      <DynamicIcon name={child.icon || 'Sparkles'} size={14} color={child.color || '#f4f4f5'} />
                      <span className="text-white font-medium truncate">{child.label}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const updated = menuItems.map((item) => {
                          if (item.id === selectedFolderForSuboptions.id) {
                            const remaining = (item.children || []).filter((c) => c.id !== child.id);
                            const updatedParent = { ...item, children: remaining };
                            setSelectedFolderForSuboptions(updatedParent);
                            return updatedParent;
                          }
                          return item;
                        });
                        onUpdateMenuItems(updated);
                        soundManager.playHoverTick(0);
                      }}
                      className="text-zinc-500 hover:text-rose-400 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BRANDING & LOGO CUSTOMIZER */}
      {activeTab === 'branding' && (
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          <div className="p-6 rounded-2xl glass-surface flex flex-col gap-5">
            <div>
              <h3 className="text-sm font-semibold text-white mb-1">Radial Menu Identity &amp; Logo</h3>
              <p className="text-xs text-zinc-400">
                Customize the title, center hub icon, and tagline displayed across your wheel
              </p>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Radial Menu Title
              </label>
              <input
                type="text"
                value={settings.customRadialName}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, customRadialName: e.target.value })
                }
                placeholder="e.g. Radial Access, Studio Wheel..."
                className="w-full px-3.5 py-2.5 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/60"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Subtitle / Tagline
              </label>
              <input
                type="text"
                value={settings.customRadialTagline || ''}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, customRadialTagline: e.target.value })
                }
                placeholder="e.g. Quick Tool & File Interface"
                className="w-full px-3.5 py-2.5 text-xs bg-black/60 border border-white/20 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-white/60"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Center Hub Logo
              </label>
              <div className="flex items-center gap-4 p-3.5 bg-black/50 rounded-xl border border-white/15">
                <div className="w-12 h-12 rounded-full bg-[#06060b] border border-white/25 flex items-center justify-center overflow-hidden shrink-0">
                  {settings.customRadialLogoUrl ? (
                    <img
                      src={settings.customRadialLogoUrl}
                      alt="Logo Preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : !settings.customRadialLogoIcon || settings.customRadialLogoIcon === 'Compass' ? (
                    <RadialBrandLogo size={46} alt="Radial Access Official Logo" />
                  ) : (
                    <DynamicIcon
                      name={settings.customRadialLogoIcon}
                      className="w-6 h-6 text-white"
                    />
                  )}
                </div>

                <div className="flex-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="px-3.5 py-2 bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>

                  {(settings.customRadialLogoUrl || (settings.customRadialLogoIcon && settings.customRadialLogoIcon !== 'Compass')) && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSettings({
                          ...settings,
                          customRadialLogoUrl: undefined,
                          customRadialLogoIcon: 'Compass',
                        });
                        soundManager.playHoverTick(0);
                      }}
                      className="px-3.5 py-2 bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 text-xs rounded-xl border border-white/20 transition-colors cursor-pointer"
                    >
                      Use Official Logo
                    </button>
                  )}

                  {settings.customRadialLogoUrl && (
                    <button
                      type="button"
                      onClick={handleClearLogo}
                      className="px-3.5 py-2 bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 text-xs rounded-xl border border-white/20 transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Select Vector Icon
              </label>
              <div className="grid grid-cols-4 gap-2.5">
                {PRESET_ICONS.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({
                        ...settings,
                        customRadialLogoIcon: iconName,
                        customRadialLogoUrl: undefined,
                      });
                      soundManager.playHoverTick(0);
                    }}
                    className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      settings.customRadialLogoIcon === iconName && !settings.customRadialLogoUrl
                        ? 'border-white/60 bg-white/[0.12] text-white'
                        : 'border-white/15 bg-black/50 text-zinc-400 hover:text-white hover:border-white/30'
                    }`}
                  >
                    <DynamicIcon name={iconName} size={17} />
                    <span className="text-[11px]">{iconName}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-8 rounded-2xl glass-surface flex flex-col items-center justify-center text-center">
            <span className="text-xs font-medium text-zinc-300 mb-6">
              Center Hub Live Preview
            </span>

            <div className="w-44 h-44 rounded-full glass-surface flex flex-col items-center justify-center p-4">
              <div className="w-14 h-14 rounded-full overflow-hidden flex items-center justify-center mb-2 border border-white/25 bg-[#06060b]">
                {settings.customRadialLogoUrl ? (
                  <img
                    src={settings.customRadialLogoUrl}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : !settings.customRadialLogoIcon || settings.customRadialLogoIcon === 'Compass' ? (
                  <RadialBrandLogo size={54} alt="Radial Access Official Logo" />
                ) : (
                  <DynamicIcon
                    name={settings.customRadialLogoIcon}
                    className="w-6 h-6 text-white"
                  />
                )}
              </div>
              <span className="text-xs font-semibold text-white tracking-tight line-clamp-1 max-w-[120px]">
                {settings.customRadialName || 'Radial Access'}
              </span>
              <span className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                {menuItems.length} slots
              </span>
            </div>

            <p className="text-xs text-zinc-400 mt-6 max-w-xs leading-relaxed">
              This hub badge appears centered beneath your cursor whenever the wheel is summoned.
            </p>
          </div>
        </div>
      )}

      {/* TAB 3: TEXT SANDBOX */}
      {activeTab === 'sandbox' && (
        <div
          className={`relative z-10 flex-1 min-h-[420px] rounded-2xl transition-colors flex flex-col overflow-hidden ${
            isDraggingOver
              ? 'glass-card-selected'
              : 'glass-surface'
          }`}
          onContextMenu={(e) => {
            e.preventDefault();
            onOpenRadialAt(e.clientX, e.clientY);
          }}
        >
          <div className="px-6 py-4 border-b border-white/15 bg-black/40 flex items-center justify-between">
            <span className="text-xs font-semibold text-white tracking-tight">
              Interactive Text Sandbox &amp; Action Tester
            </span>

            <div className="flex items-center gap-3">
              {lastActionMessage && (
                <span className="text-xs text-zinc-200 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-white" />
                  <span>{lastActionMessage}</span>
                </span>
              )}

              <button
                type="button"
                onClick={handleCopyBuffer}
                className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.08] border border-transparent hover:border-white/20 transition-colors cursor-pointer"
                title="Copy text buffer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="px-6 py-3 bg-black/25 border-b border-white/10 flex items-center gap-2.5 text-xs text-zinc-300">
            <Zap className="w-4 h-4 text-white shrink-0" />
            <span>
              <strong className="text-white">Mouse-Flick Active:</strong> Right-click anywhere or press your hotkey, then flick in any direction to execute.
            </span>
          </div>

          <div className="flex-1 flex flex-col p-6 bg-black/35 relative">
            <textarea
              value={bufferText}
              onChange={(e) => setBufferText(e.target.value)}
              onContextMenu={(e) => {
                e.preventDefault();
                onOpenRadialAt(e.clientX, e.clientY);
              }}
              placeholder="Highlight any words here and right-click to apply transforms or inspect your files..."
              className="flex-1 w-full bg-transparent font-mono text-xs text-zinc-200 resize-none focus:outline-none leading-relaxed select-text"
              spellCheck={false}
            />

            {isDraggingOver && (
              <div className="absolute inset-0 bg-black/80 backdrop-blur-xl border-2 border-dashed border-white/60 rounded-2xl flex flex-col items-center justify-center text-white gap-2">
                <UploadCloud className="w-10 h-10" />
                <p className="text-sm font-semibold">Drop files here to import into your Vault</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
