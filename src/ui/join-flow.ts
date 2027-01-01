// Decisions behind the join, create and lobby screens, kept pure so they can be tested without a DOM.
import { ROOM_CODE_ALPHABET, type ErrorCode, type RoomConfig } from '../net/protocol';
import { DIFFICULTY_LABEL } from './labels';

export const ROOM_NOT_FOUND = 'Room nggak ketemu. Cek lagi kodenya atau minta link baru.';

/** `stop`: the same hello would be refused again. `retry`: it passes on its own. `signin`: the screen behind asks for login first. */
export interface Refusal { kind: 'stop' | 'retry' | 'signin'; message: string }

const RETRY_CODES: readonly ErrorCode[] = ['rate_limited', 'server_busy', 'wrong_phase'];
/** The server closed the socket. Connection already backs off; a UI timer must not call connect(). */
const BACKOFF_REFUSALS: readonly ErrorCode[] = ['rate_limited', 'server_busy'];
const SIGNIN_CODES: readonly ErrorCode[] = ['login_required', 'username_required', 'current_room'];
export const REFUSAL_RETRY_MS = 3000;

/** True once close 1013 (or a stop) has handed the retry to Connection. `wrong_phase` stays open, so this is false. */
export function refusalFollowsBackoff(code: ErrorCode | undefined, status: string): boolean {
  return !!code && BACKOFF_REFUSALS.includes(code) && (status === 'reconnecting' || status === 'stopped');
}

/** `login_required` after welcome, with the socket stopped: leave the table for the sign-in step. */
export function rejoinSignIn(state: { joined: boolean; ended: string | null; status: string; error: { code: ErrorCode } | null } | null): boolean {
  return !!state?.joined && !state.ended && state.status === 'stopped' && state.error?.code === 'login_required';
}

/** A server error that arrived before `welcome`. `staleId` is an error already seen while joined (seat reclaim). */
export function joinRefusal(joined: boolean, error: { id: number; code: ErrorCode; message: string } | null | undefined, staleId = 0): Refusal | null {
  if (joined || !error || error.id === staleId) return null;
  const kind = RETRY_CODES.includes(error.code) ? 'retry' : SIGNIN_CODES.includes(error.code) ? 'signin' : 'stop';
  return { kind, message: error.message };
}

/** After a login or username refusal: is there still a step for the player? If not, the same join would loop. */
export function canResolveSignIn(account: { username?: string | null } | null, loginRequired: boolean): boolean {
  return account ? !account.username : loginRequired;
}

/** A logged-out player heading into a room when login is required: only the Google button helps. */
export function inviteGate({ code, account, loginRequired, authReady }: { code: string | null; account: unknown; loginRequired: boolean; authReady: boolean }): 'checking' | 'sign-in' | null {
  if (!code || account || !loginRequired) return null;
  return authReady ? 'sign-in' : 'checking';
}

/** Explains a typed letter or digit that room codes never use; anything else is dropped without a word. */
export function codeHint(raw: string): string | null {
  const unused = [...raw.toUpperCase()].some(ch => /[A-Z0-9]/.test(ch) && !ROOM_CODE_ALPHABET.includes(ch));
  return unused ? 'Kode room nggak pakai 0, O, 1, I, atau L.' : null;
}

/** A short horizontal shake for a rejected input; still under reduced motion. */
export function shake(element: Element | null): void {
  if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate({ transform: ['translateX(0)', 'translateX(-8px)', 'translateX(7px)', 'translateX(-4px)', 'translateX(0)'] }, 250);
}

/** Radio group keys: the option to move to, or null when the key isn't a move. */
export function choiceKeyTarget(key: string, index: number, count: number): number | null {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

const KIM_TEXT = { natural: 'Kim dari tile', dedicated: 'Kim tambahan', off: 'Tanpa Kim' } as const;

/** The values folded under "Aturan lain", so nobody plays with a hidden surprise. */
export function moreRulesSummary(config: RoomConfig): string[] {
  return [
    `Min Tay ${config.minHuTay}`,
    config.timeLimitMinutes ? `16 game, maks ${config.timeLimitMinutes} menit` : '16 game',
    config.fillWithBots ? `Bot ${DIFFICULTY_LABEL[config.botLevel]}` : 'Tanpa bot',
    config.allowSpectators ? 'Penonton boleh' : 'Tanpa penonton',
  ];
}

/** The lobby's one-line rules. */
export function rulesSummary(config: RoomConfig): string[] {
  return [
    config.public ? 'Meja publik' : 'Lewat kode/link',
    KIM_TEXT[config.kimMode],
    config.turnSeconds === null ? 'Giliran tanpa batas' : `Giliran ${config.turnSeconds} dtk`,
    ...moreRulesSummary(config),
  ];
}

/** Why Mulai is disabled, or null when the host can press it. `blocker` is about the seats. */
export function startReason({ blocker, loginBlocked, remaining }: { blocker: string | null; loginBlocked: boolean; remaining: number }): string | null {
  return blocker ?? (loginBlocked ? 'Host perlu masuk dulu' : remaining === 0 ? 'Jatah host hari ini abis' : null);
}

/** The allowance on the folded account row. */
export function allowanceShort(account: { premium?: boolean; remainingMatches?: number | null; bonusMatches?: number | null }): string {
  if (account.premium) return 'Jatah: tanpa batas';
  const bonus = account.bonusMatches ?? 0;
  return `Jatah sisa ${Math.max(0, (account.remainingMatches ?? 0) - bonus)}${bonus ? ` +${bonus}` : ''}`;
}
