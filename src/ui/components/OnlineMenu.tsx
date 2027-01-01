import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, HelpCircle } from 'lucide-react';
import { DEFAULT_ROOM_CONFIG, NAME_MAX_LENGTH, ROOM_CODE_LENGTH, isRoomCode, type RoomConfig } from '../../net/protocol';
import { cleanName, loadPlayerName, normalizeRoomCode, savePlayerName } from '../../net/room-store';
import { RoomConfigFields } from './RoomConfigFields';
import { PublicChoice } from './PublicTables';
import { InviteHelp } from './InviteHelp';
import { codeHint, shake } from '../join-flow';

export type OnlineStep = 'create' | 'join' | 'public';

export interface OnlineMenuProps {
  /** From a `?room=CODE` invite: opens the join form with the code filled in. */
  inviteCode: string | null;
  initialStep?: OnlineStep;
  initialPublic?: boolean;
  busy: boolean;
  error: string | null;
  /** The account row, shown inside the card under the Kembali bar. */
  account?: ReactNode;
  username?: string | null;
  /** Logged out on the way into a room: show only the login (`account` carries the sentence). */
  signIn?: boolean;
  /** The last code tried, kept in the field when the invite link didn't set one. */
  initialCode?: string;
  /** `error` is about the room code: show it under the field and shake it. */
  wrongCode?: boolean;
  onCreate: (config: RoomConfig, name: string) => void;
  onJoin: (code: string, name: string) => void;
  onBack: () => void;
}

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="mp-field">
      <span className="menu-option-label">Nama</span>
      <input type="text" value={value} maxLength={NAME_MAX_LENGTH} autoComplete="nickname" placeholder="Misal: A Liong" onChange={e => onChange(e.target.value)} />
    </label>
  );
}

export function OnlineMenu({ inviteCode, initialStep = 'create', initialPublic = false, busy, error, account, username, signIn = false, initialCode = '', wrongCode = false, onCreate, onJoin, onBack }: OnlineMenuProps) {
  const signedIn = username !== undefined;
  const screen = inviteCode ? 'join' : initialStep;
  const [name, setName] = useState(loadPlayerName);
  const [code, setCode] = useState(inviteCode ?? initialCode);
  const [hint, setHint] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const [config, setConfig] = useState<RoomConfig>({ ...DEFAULT_ROOM_CONFIG, public: initialPublic });
  const [help, setHelp] = useState(false);
  const patch = (next: Partial<RoomConfig>) => setConfig(c => ({ ...c, ...next }));
  const playerName = username ?? name;
  const nameOk = cleanName(playerName).length > 0;
  const codeProblem = hint ?? (wrongCode && !edited ? error : null);
  const typeCode = (input: HTMLInputElement) => {
    const next = codeHint(input.value);
    if (next) shake(input);
    setHint(next); setEdited(true); setCode(normalizeRoomCode(input.value));
  };

  const submitCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!nameOk || busy) return;
    savePlayerName(cleanName(playerName));
    onCreate(config, cleanName(playerName));
  };
  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!nameOk || !isRoomCode(code) || busy) return;
    savePlayerName(cleanName(playerName));
    onJoin(code, cleanName(playerName));
  };

  return (
    <main className="main-menu">
      <section className={`menu-card mp-card${signIn ? ' is-signin' : ''}`} aria-label={screen === 'create' ? 'Buat room' : 'Gabung room'}>
        <div className="mp-bar">
          <button type="button" className="mp-link" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Kembali</button>
          <button type="button" className="mp-link" onClick={() => setHelp(true)}><HelpCircle size={16} aria-hidden="true" /> Cara undang teman</button>
        </div>
        {account}
        {error && !(wrongCode && screen === 'join' && !signIn) && <p className="mp-error" role="alert">{error}</p>}

        {!signIn && screen === 'create' && (
          <form onSubmit={submitCreate}>
            <h2>Buat room</h2>
            {signedIn ? <p className="mp-playing-as">Main sebagai <strong>{username}</strong></p> : <NameField value={name} onChange={setName} />}
            <PublicChoice config={config} onChange={patch} />
            <RoomConfigFields config={config} onChange={patch} />
            <div className="menu-choices">
              <button type="submit" className="btn btn-primary menu-choice" disabled={!nameOk || busy}>
                <strong>{busy ? 'Buat room…' : 'Buat room'}</strong><span>{nameOk ? 'Kode room dibuat otomatis' : 'Isi nama dulu'}</span>
              </button>
            </div>
          </form>
        )}

        {!signIn && screen === 'join' && (
          <form onSubmit={submitJoin}>
            <h2>Gabung room</h2>
            <label className="mp-field">
              <span className="menu-option-label">Kode room</span>
              <input className="mp-code-input" type="text" value={code} inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                maxLength={ROOM_CODE_LENGTH} placeholder="ABC234" aria-label="Kode room" aria-invalid={codeProblem !== null} ref={wrongCode ? shake : undefined} onChange={e => typeCode(e.target)} />
            </label>
            {codeProblem && <p className="mp-error" role="alert">{codeProblem}</p>}
            {signedIn ? <p className="mp-playing-as">Main sebagai <strong>{username}</strong></p> : <NameField value={name} onChange={setName} />}
            <div className="menu-choices">
              <button type="submit" className="btn btn-primary menu-choice" disabled={!nameOk || !isRoomCode(code) || busy}>
                <strong>{busy ? 'Menyambung…' : 'Gabung'}</strong>
                <span>{!isRoomCode(code) ? `Kode room ${ROOM_CODE_LENGTH} karakter` : nameOk ? 'Lalu pilih kursi di lobi' : 'Isi nama dulu'}</span>
              </button>
            </div>
          </form>
        )}
      </section>
      {help && <InviteHelp onClose={() => setHelp(false)} />}
    </main>
  );
}
