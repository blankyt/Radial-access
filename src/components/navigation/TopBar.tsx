import React from 'react';
import { RadialSettings, ContextProfile } from '../../types/radial';
import {
  Compass,
  Volume2,
  VolumeX,
  Eye,
} from 'lucide-react';
import { soundManager } from '../../utils/audio';

interface TopBarProps {
  filesCount: number;
  settings: RadialSettings;
  onUpdateSettings: (s: RadialSettings) => void;
  onOpenFilesHub: () => void;
  onOpenDrill: () => void;
  onOpenCustomizer: () => void;
  onOpenWindowsNative: () => void;
  onOpenBenchmark: () => void;
  onOpenPacks: () => void;
  onTriggerRadialCenter: () => void;
  onSwitchContext: (context: ContextProfile) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  settings,
  onUpdateSettings,
  onOpenDrill,
  onOpenCustomizer,
  onOpenWindowsNative,
  onOpenBenchmark,
  onOpenPacks,
  onTriggerRadialCenter,
}) => {
  const toggleSound = () => {
    const nextState = !settings.soundEnabled;
    soundManager.enabled = nextState;
    onUpdateSettings({ ...settings, soundEnabled: nextState });
    if (nextState) soundManager.playHoverTick(0);
  };

  const toggleHighContrast = () => {
    const nextMode = !settings.highContrastMode;
    onUpdateSettings({
      ...settings,
      highContrastMode: nextMode,
      theme: nextMode ? 'high_contrast' : 'obsidian',
    });
  };

  return (
    <header className="sticky top-0 z-30 w-full border-b border-white/20 bg-white/[0.06] backdrop-blur-2xl saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] shrink-0">
      <div className="max-w-6xl mx-auto px-6 sm:px-10 h-16 flex md:grid md:grid-cols-[1fr_auto_1fr] items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 min-w-0 justify-self-start">
          <div className="w-8 h-8 rounded-xl bg-white/[0.12] border border-white/30 flex items-center justify-center text-white overflow-hidden shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
            {settings.customRadialLogoUrl ? (
              <img
                src={settings.customRadialLogoUrl}
                alt="Radial Logo"
                className="w-full h-full object-cover"
              />
            ) : (
              <Compass className="w-4 h-4 text-zinc-100" />
            )}
          </div>
          <span className="font-semibold text-sm text-white tracking-tight whitespace-nowrap shrink-0">
            {settings.customRadialName || 'Radial Access'}
          </span>
        </div>

        {/* Zone 2: Centered Navigation Links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center justify-center gap-6 lg:gap-8 text-xs font-medium text-zinc-400"
        >
          <button
            type="button"
            onClick={onOpenPacks}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline cursor-pointer"
          >
            Packs
          </button>
          <button
            type="button"
            onClick={onOpenBenchmark}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline cursor-pointer"
          >
            Speed Proof
          </button>
          <button
            type="button"
            onClick={onOpenDrill}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline cursor-pointer"
          >
            Trainer
          </button>
          <button
            type="button"
            onClick={onOpenWindowsNative}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline cursor-pointer"
          >
            Windows App
          </button>
          <button
            type="button"
            onClick={onOpenCustomizer}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-8 hover:underline cursor-pointer"
          >
            Settings
          </button>
        </nav>

        {/* Zone 3: Right Utility Toggles & Primary Action */}
        <div className="flex items-center gap-2.5 justify-self-end shrink-0">
          <button
            type="button"
            onClick={toggleHighContrast}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              settings.highContrastMode
                ? 'border-white bg-white text-neutral-950'
                : 'border-white/20 bg-white/[0.04] text-zinc-400 hover:text-white hover:border-white/35'
            }`}
            title={settings.highContrastMode ? 'Disable High Contrast' : 'Enable High Contrast Mode'}
            aria-label="Toggle high contrast"
          >
            <Eye className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleSound}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              settings.soundEnabled
                ? 'border-white/40 bg-white/[0.1] text-white'
                : 'border-white/20 bg-white/[0.04] text-zinc-400 hover:text-white hover:border-white/35'
            }`}
            title={settings.soundEnabled ? 'Mute Audio Ticks' : 'Enable Acoustic Feedback'}
            aria-label="Toggle audio feedback"
          >
            {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onTriggerRadialCenter}
            className="px-4 py-2 bg-white hover:bg-neutral-200 text-neutral-950 font-semibold text-xs rounded-xl border border-white/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Summon Radial
          </button>
        </div>
      </div>
    </header>
  );
};
