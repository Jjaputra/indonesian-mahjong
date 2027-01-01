import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { facebookLogin, refreshAccount, renderGoogle, setNewsOptIn, signOut, useAccount } from '../../net/auth';
import { useConfig } from '../../net/config';
import { allowanceShort } from '../join-flow';
import { AllowanceReset } from './AllowanceReset';
import { PremiumBadge } from './GameTable';
import { ReferralShare } from './ReferralShare';
import '../online.css';

function Avatar({ name, picture }: { name: string; picture: string | null }) {
  const [broken, setBroken] = useState(false);
  return <span className="mp-avatar" aria-hidden="true">
    {picture && !broken ? <img src={picture} alt="" width={26} height={26} referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : (Array.from(name.trim())[0] ?? '?').toUpperCase()}
  </span>;
}

export interface AccountPanelProps {
  onError: (message: string) => void;
  onClear?: () => void;
  error?: string | null;
  /** The line beside the login buttons while logged out. */
  note?: string;
  /** One row (name and allowance) that opens to the rest. */
  compact?: boolean;
  /** The front menu already shows the allowance in its energy bar. */
  allowance?: boolean;
}

export function AccountPanel({ onError, onClear, error, note = 'Masuk pakai Google dulu buat main.', compact = false, allowance = true }: AccountPanelProps) {
  const account = useAccount();
  const config = useConfig();
  const button = useRef<HTMLDivElement>(null);
  // A new attempt (login, Keluar) wipes the last error; so does a successful login.
  const attempt = <A extends unknown[]>(run: (...args: A) => void) => (...args: A) => { onClear?.(); run(...args); };
  useEffect(() => { if (account) onClear?.(); }, [account?.id]);
  // A click inside the GIS iframe never reaches the page; the window blur with the iframe focused is the only hint.
  useEffect(() => {
    if (account) return;
    const blur = () => { if (button.current?.contains(document.activeElement)) onClear?.(); };
    window.addEventListener('blur', blur);
    return () => window.removeEventListener('blur', blur);
  }, [account, onClear]);
  useEffect(() => {
    if (!account) return;
    const timer = setInterval(() => { void refreshAccount().catch(() => {}); }, 60000);
    return () => clearInterval(timer);
  }, [account?.id]);
  useEffect(() => {
    if (!account && button.current) void renderGoogle(button.current, onError).catch(error => onError(error.message));
  }, [account, onError]);

  const who = account && <span className="mp-account-who"><Avatar name={account.username ?? 'Pemain'} picture={account.picture} /><span className="mp-account-name" title={account.username ?? undefined}>{account.username ?? 'Pilih nama'}</span>{account.premium && <PremiumBadge />}</span>;
  const details = account && <>
    <span className="mp-account-allowance">{allowance && <><span className="mp-pill">{account.premium ? 'Jatah host: tanpa batas' : `Jatah host hari ini: sisa ${Math.max(0, (account.remainingMatches ?? 0) - (account.bonusMatches ?? 0))}${account.bonusMatches ? ` +${account.bonusMatches} tabungan` : ''}`}</span>
      <AllowanceReset remaining={account.remainingMatches ?? Infinity} /></>}<ReferralShare onError={onError} /></span>
    <p className="mp-referral-note">{account.premium ? 'Ajak temen: bagikan link kamu biar mereka ikut main.' : 'Ajak temen: tiap temen baru yang login lewat link kamu = +3 match (maks. 10 temen).'}</p>
    <label className="mp-account-optin"><input type="checkbox" checked={account.newsOptIn === true} onChange={e => { void setNewsOptIn(e.target.checked).catch(error => onError(error.message)); }} /> Kabari lewat email soal Premium dan update maciokYU!</label>
    <span className="mp-account-actions">
      <button type="button" className="mp-link" onClick={attempt(() => { void signOut().catch(error => onError(error.message)); })}>Keluar</button>
    </span>
  </>;

  return <div className={`mp-account ${account ? compact ? 'is-compact' : 'is-in' : 'is-out'}`} role="group" aria-label="Akun pemain">
    {!account ? <>
      <p className="mp-account-note">{note}</p>
      <div className="mp-google" ref={button} />
      {config.facebookEnabled && <button type="button" className="btn" onClick={attempt(() => { void facebookLogin().catch(error => onError(error.message)); })}>Masuk pakai Facebook</button>}
    </> : compact ? <details>
      <summary>{who}<span className="mp-account-left">{allowanceShort(account)}</span><ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="mp-account-more">{details}</div>
    </details> : <>{who}{details}</>}
    {error && <p className="mp-account-error" role="alert">{error}</p>}
  </div>;
}
