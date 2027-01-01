import { enableHints, hintsEnabled, useHints } from '../table-hints';
import { useRef, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  getPreset,
  type GameSettings,
  type SettingsPresetName,
} from '../../storage';
import { soundEffects } from '../../audio';
import { usePwaInstall } from '../pwa-install';
import { signOut, useAccount } from '../../net/auth';
import { ContactLine } from './ContactLine';
import { Modal } from './Modal';
import '../qol.css';
import '../table-guide.css';

interface SettingsModalProps {
  settings: GameSettings;
  onSave: (settings: GameSettings) => void;
  onClose: () => void;
  onAudioChange?: (patch: Partial<Pick<GameSettings, 'soundEnabled' | 'musicEnabled' | 'musicVolume' | 'masterVolume' | 'effectsVolume'>>) => void;
}

/** Applies a preset's rules while keeping presentation preferences (same as storage.applyPreset). */
export function withPreset(current: GameSettings, name: SettingsPresetName): GameSettings {
  return {
    ...getPreset(name),
    aiDifficulty: current.aiDifficulty,
    animationSpeed: current.animationSpeed,
    soundEnabled: current.soundEnabled,
    musicEnabled: current.musicEnabled,
    musicVolume: current.musicVolume,
    masterVolume: current.masterVolume,
    effectsVolume: current.effectsVolume,
    keepScreenOn: current.keepScreenOn,
    roundWind: current.roundWind,
    startingSeatWind: current.startingSeatWind,
  };
}

function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`toggle${disabled ? ' is-disabled' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small className="muted"> — {hint}</small>}
      </span>
    </label>
  );
}

export function SettingsModal({ settings, onSave, onClose, onAudioChange }: SettingsModalProps) {
  const [initialAudio] = useState(() => ({
    soundEnabled: settings.soundEnabled, musicEnabled: settings.musicEnabled,
    musicVolume: settings.musicVolume, masterVolume: settings.masterVolume, effectsVolume: settings.effectsVolume,
  }));
  const lastSample = useRef(-Infinity);
  const hints = useHints();
  const [hintChoice, setHintChoice] = useState<boolean>();
  const [draft, setDraft] = useState<GameSettings>({ ...settings });
  const pwa = usePwaInstall();
  const set = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const setAudio = <K extends 'soundEnabled' | 'musicEnabled' | 'musicVolume' | 'masterVolume' | 'effectsVolume'>(key: K, value: GameSettings[K]) => {
    set(key, value);
    onAudioChange?.({ [key]: value });
    if (key === 'effectsVolume' && onAudioChange && performance.now() - lastSample.current >= 150) {
      lastSample.current = performance.now();
      soundEffects.playTileDiscard();
    }
  };

  return (
    <Modal
      title="Pengaturan"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={() => { setHintChoice(undefined); setDraft({ ...settings, ...initialAudio }); onAudioChange?.(initialAudio); }}>
            <RotateCcw size={14} /> Batalkan perubahan
          </button>
          <button type="button" className="btn btn-primary" onClick={() => { if (hintChoice !== undefined) enableHints(hintChoice); onSave(draft); }}>
            <Save size={14} /> Simpan
          </button>
        </>
      }
    >
      <div className="settings">
        <section className="table-preferences">
          <h3>Tampilan meja</h3>
          <Toggle label="Petunjuk giliran dan klaim" checked={hintChoice ?? hintsEnabled(hints)} onChange={setHintChoice} />
          <Toggle label="Layar tetap nyala saat main" checked={draft.keepScreenOn} onChange={v => set('keepScreenOn', v)} />
        </section>
        <section className="install-app">
          <h3>Pasang maciokYU!</h3>
          {pwa.state === 'installed' && <p className="field-note">maciokYU! udah terpasang sebagai aplikasi.</p>}
          {pwa.state === 'prompt' && <button type="button" className="btn" onClick={pwa.install}>Pasang aplikasi</button>}
          {pwa.state === 'ios' && <p className="field-note">Safari → Bagikan → Tambah ke Layar Utama</p>}
          {pwa.state === 'none' && <p className="field-note">Di Chrome Android: menu ⋮ → Pasang aplikasi. Di iPhone: Safari → Bagikan → Tambah ke Layar Utama.</p>}
        </section>
        <section>
          <h3>Suara</h3>
          <label className="field">
            <span>Volume utama: {Math.round(draft.masterVolume * 100)}%</span>
            <input type="range" aria-label="Volume utama" min="0" max="100" step="1" value={Math.round(draft.masterVolume * 100)} onChange={(e) => setAudio('masterVolume', Number(e.target.value) / 100)} />
          </label>
          <Toggle label="Musik latar" checked={draft.musicEnabled} onChange={(v) => setAudio('musicEnabled', v)} />
          <label className="field">
            <span>Volume musik: {Math.round(draft.musicVolume * 100)}%</span>
            <input type="range" aria-label="Volume musik" min="0" max="100" step="1" value={Math.round(draft.musicVolume * 100)} onChange={(e) => setAudio('musicVolume', Number(e.target.value) / 100)} />
          </label>
          <Toggle label="Efek suara" checked={draft.soundEnabled} onChange={(v) => setAudio('soundEnabled', v)} />
          <label className="field">
            <span>Volume efek: {Math.round(draft.effectsVolume * 100)}%</span>
            <input type="range" aria-label="Volume efek" min="0" max="100" step="1" value={Math.round(draft.effectsVolume * 100)} onChange={(e) => setAudio('effectsVolume', Number(e.target.value) / 100)} />
          </label>
          <p className="field-note">Audio langsung berlaku dan tersimpan.</p>
        </section>
        <DeleteAccount />
        <ContactLine />
      </div>
    </Modal>
  );
}

/** Kept out of the account panel so it is not tapped by accident; the privacy policy promises an in-game delete. */
function DeleteAccount() {
  const account = useAccount();
  const [error, setError] = useState<string | null>(null);
  if (!account) return null;
  return (
    <section>
      <h3>Akun</h3>
      <button type="button" className="btn btn-danger" onClick={() => {
        setError(null);
        if (window.confirm('Hapus akun, semua sesi, dan hitungan match?')) void signOut(true).catch(e => setError(e.message));
      }}>Hapus akun</button>
      <p className="field-note">Menghapus akun, semua sesi masuk, dan hitungan match dari server.</p>
      {error && <p className="settings-error" role="alert">{error}</p>}
    </section>
  );
}
