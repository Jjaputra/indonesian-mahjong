import { PremiumBadge } from './GameTable';
import { useEffect, useState, type ReactNode } from 'react';
import { Crown, Home, RotateCcw } from 'lucide-react';
import { SEAT_ORDER, keyToTile } from '../../core/tiles';
import type { Seat, Tile, TileFace, Wind } from '../../core/types';
import { standings, isMatchOver, remainingMatchMs, type MatchState } from '../match';
import { PLAYER_NAME, SEAT_LABEL, SEAT_SHORT, matchProgressLabel, tileText } from '../labels';
import { ContactLine } from './ContactLine';
import { Modal } from './Modal';
import { TileView } from './TileView';
import { kongDeltas, kongNote, kongPaymentsOf, koinTone, recordDeltas, signedKoin, tayKoinText, type KongPaymentView } from './points';

/** Keep lower training thresholds visible wherever the match ranking is shown. */
function MatchMinimumNote({ match }: { match: MatchState }) {
  return match.minHuTay < 5 ? <small className="muted">Minimum latihan {match.minHuTay} Tay — aturan turnamen 5 Tay.</small> : null;
}

export function MatchClock({ match }: { match: MatchState }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (match.timeLimitMinutes === null || match.endedBy !== null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [match.startedAt, match.timeLimitMinutes, match.endedBy]);
  const remaining = remainingMatchMs(match, now);
  const seconds = Math.ceil((remaining ?? 0) / 1000);
  return <span aria-label="Waktu match">{remaining === null ? 'Waktu: tanpa batas' : `Waktu: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}{remaining === 0 && match.endedBy === null ? ' — waktu abis, selesaikan game ini' : ''}</span>;
}

/**
 * Table info at the top of the side panel: the prevailing (table) wind and this hand's Kim, each
 * with its real tile, and the match's minimum Tay. `kimFace` is the natural Kim face; with Kim on
 * and no face, the dedicated KIM tile is the Kim. `kimIndicator` is the natural Kim's indicator: one
 * copy of the tile before the Kim, taken out of play and shown face-up (3 copies stay in play).
 */
export function TableInfo({ roundWind, kimEnabled, kimFace, kimIndicator, minHuTay }: { roundWind: Wind; kimEnabled: boolean; kimFace: TileFace | null | undefined; kimIndicator?: TileFace | null; minHuTay: number }) {
  const wind: Tile = { id: 'table-wind', type: 'wind', value: SEAT_ORDER.indexOf(roundWind) + 1, isKim: false };
  const kim: Tile | null = !kimEnabled ? null : kimFace ? { ...kimFace, id: 'table-kim', isKim: false } : keyToTile('KIM');
  const pointer: Tile | null = kim && kimFace && kimIndicator ? { ...kimIndicator, id: 'table-kim-indicator', isKim: false } : null;
  return (
    <dl className="table-info" aria-label="Info meja">
      <div><dt>Angin meja</dt><dd>{SEAT_LABEL[roundWind]} <TileView tile={wind} size="sm" /></dd></div>
      <div><dt>Kim</dt><dd>{kim ? <>{kimFace ? tileText(kim) : 'Tile KIM'} <TileView tile={kim} size="sm" /></> : 'Tanpa Kim'}</dd></div>
      {pointer && <div className="table-info-pointer" title="Satu tile ini dikeluarkan dari game dan dibuka"><dt>Penunjuk</dt><dd><TileView tile={pointer} size="sm" /> {tileText(pointer)} <small>(3 tile tersisa)</small></dd></div>}
      <div><dt>Minimum Tay</dt><dd><b>{minHuTay}</b></dd></div>
    </dl>
  );
}

/** Σ koin over all players; every game is kit-kit, so the match total stays 0. `live` adds this hand's Kong koin. */
function KoinSum({ match, live, columns = 5 }: { columns?: number; match: MatchState; live?: Record<Seat, number> }) {
  const sum = standings(match).reduce((total, row) => total + row.koin + (live?.[row.seat] ?? 0), 0);
  return sum === 0 ? null : <tfoot><tr><td colSpan={columns} className="koin-sum">Σ {signedKoin(sum)} · tidak seimbang</td></tr></tfoot>;
}

/**
 * "Tabel Total Poin": progress, clock, and each player's koin, raw Tay and Hu in match-ranking order.
 * `liveKong` is the hand in progress's Kong payments: already paid, so they count in the koin column,
 * with a "+6 kong" chip beside each owner until the hand is recorded.
 */
export function MatchScoreboard({ match, hand, prevailingWind, dealer, human = 'dong', liveKong = [], names = PLAYER_NAME }: { match: MatchState; hand: number; prevailingWind: Wind; dealer: Seat; human?: Seat; liveKong?: readonly KongPaymentView[]; names?: Record<Seat, string> }) {
  const live = kongDeltas(liveKong);
  return (
    <div className="match-board" aria-label="Skor match">
      <h3 className="match-board-title">Tabel Total Poin{match.dev && <span className="dev-badge is-inline" title="Pertandingan dengan alat developer tidak dicatat ke riwayat">DEV · tidak dicatat</span>}</h3>
      <strong>{matchProgressLabel(hand, prevailingWind)}</strong>
      <MatchMinimumNote match={match} />
      <MatchClock match={match} />
      <table className="match-scores">
        <thead><tr><th scope="col">#</th><th scope="col">Pemain</th><th scope="col" className="num">Koin</th><th scope="col" className="num">Tay</th><th scope="col" className="num">Hu</th></tr></thead>
        <tbody>
          {standings(match).map((row) => { const { seat, rank, hu, tay } = row; const koin = row.koin + live[seat]; const owns = liveKong.some((p) => p.owner === seat); return (
            <tr key={seat} className={`match-score${seat === dealer ? ' is-dealer' : ''}${rank === 1 && koin > 0 ? ' is-leader' : ''}${seat === human ? ' is-human' : ''}`}>
              <td className="rank">#{rank}</td>
              <th scope="row">{names[seat]}{seat === dealer && <Crown size={11} aria-label="Dealer" className="dealer-mark" />}
                {owns && <span className="kong-chip" title="Koin Kong game ini, sudah dibayar">{signedKoin(live[seat])} kong</span>}</th>
              <td className={`num koin ${koinTone(koin)}`}><b>{signedKoin(koin)}</b></td>
              <td className="num">{tay}</td>
              <td className="num">{hu}</td>
            </tr>
          ); })}
        </tbody>
        <KoinSum match={match} live={live} />
      </table>
    </div>
  );
}

/**
 * Compact ranking table for result dialogs, in match-ranking order. `gained` adds this game's koin
 * column; `highlight` marks the winner's row; `dealer` gets the crown.
 */
export function StandingsTable({ match, gained, highlight, dealer, dealerLabel = 'Dealer', human = 'dong', showReached, premium, names = PLAYER_NAME }: {
  match: MatchState; gained?: Partial<Record<Seat, number>>; highlight?: Seat | null; dealer?: Seat | null; dealerLabel?: string; human?: Seat | null;
  /** Final standings: name the game where each Hu winner reached their final total (the last tie-break). */
  showReached?: boolean;
  names?: Record<Seat, string>;
  premium?: Partial<Record<Seat, boolean>>;
}) {
  return (
    <table className={`standings-table${gained ? ' has-gained' : ''}`}>
      <thead>
        <tr>
          <th scope="col" className="rank">#</th>
          <th scope="col">Pemain</th>
          {gained && <th scope="col" className="num">Koin<span className="th-long"> game ini</span></th>}
          <th scope="col" className="num">Total Koin</th>
          <th scope="col" className="num col-tay">Tay</th>
          <th scope="col" className="num">Hu</th>
        </tr>
      </thead>
      <tbody>
        {standings(match).map((row, _i, rows) => { const { seat, rank, hu, tay, koin, reachedAt } = row; const g = gained?.[seat] ?? 0; const tied = rows.some((r) => r.seat !== seat && r.koin === koin && r.hu === hu); return (
          <tr key={seat} className={`${seat === highlight ? 'is-winner' : ''}${seat === human ? ' is-human' : ''}`.trim() || undefined}>
            <td className="rank">{rank}</td>
            <th scope="row">{premium?.[seat] ? <span className="player-with-premium"><span className="player-name">{names[seat]}</span><PremiumBadge /></span> : names[seat]}{seat === dealer && <Crown size={13} aria-label={dealerLabel} className="dealer-mark" />}
              {showReached && tied && hu > 0 && reachedAt > 0 &&<small className="muted reached">Total dicapai di game {reachedAt}</small>}</th>
            {gained && <td className={`num gained ${koinTone(g)}`}>{g ? signedKoin(g) : '–'}</td>}
            <td className={`num total koin ${koinTone(koin)}`}>{signedKoin(koin)}</td>
            <td className="num col-tay">{tay}</td>
            <td className="num">{hu}</td>
          </tr>
        ); })}
      </tbody>
      <KoinSum match={match} columns={gained ? 6 : 5} />
    </table>
  );
}

/** Under a hand's result: a short line on what happened to the match, then the ranked standings. */
export function MatchResultNote({ match }: { match: MatchState }) {
  const last = match.hands[match.hands.length - 1];
  if (!last) return null;
  const over = isMatchOver(match);
  const next = match.seating;
  const wind = `Angin putaran ${SEAT_SHORT[next.prevailingWind]}.`;
  const rotation = last.lewFit ? `Lew Fit: dealer dan angin duduk berputar. Dealer berikutnya: ${PLAYER_NAME[next.dealer]} · ${wind}`
    : last.winner === null ? `Seri. Dealer pindah ke ${PLAYER_NAME[next.dealer]} · ${wind}`
    : `Dealer pindah ke ${PLAYER_NAME[next.dealer]} · ${wind}`;
  return (
    <div className="match-note"><p>
      <strong>{`Game ${last.hand}/16 selesai.`}</strong>{' '}
      {over ? match.endedBy === 'time' ? 'Match berakhir karena batas waktu 90 menit.' : 'Ini game terakhir match.' : rotation}
    </p>
    <StandingsTable match={match} gained={recordDeltas(last)} highlight={last.winner}
      dealer={over ? null : next.dealer} dealerLabel="Dealer berikutnya" />
    </div>
  );
}

/** Final standings when the match ends: total koin, then valid Hu, then first to reach the final total. */
export function MatchStandingsModal({ match, onPlayAgain, onMenu, names = PLAYER_NAME, premium, human = 'dong', footer, onLastHand }: {
  match: MatchState; onPlayAgain?: () => void; onMenu: () => void; names?: Record<Seat, string>; human?: Seat | null;
  premium?: Partial<Record<Seat, boolean>>; footer?: ReactNode; onLastHand?: () => void;
}) {
  const rows = standings(match);
  const champion = rows[0] && rows[0].hu > 0 && rows.filter((r) => r.rank === 1).length === 1 ? rows[0] : null;
  return (
    <Modal
      title="Klasemen akhir"
      onClose={onMenu}
      footer={footer ??
        <>
          <button type="button" className="btn" onClick={onMenu}>
            <Home size={14} /> Ke menu
          </button>
          <button type="button" className="btn btn-primary" onClick={onPlayAgain}>
            <RotateCcw size={14} /> Main lagi
          </button>
        </>
      }
    >
      <MatchMinimumNote match={match} />
      {match.endedBy === 'time' && <p>Match berakhir karena batas waktu 90 menit. Game terakhir udah diselesaikan.</p>}
      <p className={champion ? 'table-champion' : undefined}>{champion ? `Pemenang meja: ${names[champion.seat]} dengan ${signedKoin(champion.koin)} koin · ${champion.hu} Hu.` : 'Nggak ada pemenang tunggal.'}</p>
      <StandingsTable match={match} names={names} premium={premium} human={human} highlight={champion?.seat ?? null} dealer={champion?.seat} dealerLabel="Juara" showReached />
      {onLastHand && <button type="button" className="btn" onClick={onLastHand}>Lihat hasil game terakhir</button>}
      <ol className="match-history" aria-label="Riwayat game">
        {match.hands.map((h) => (
          <li key={h.hand}>
            Game {h.hand} · Dealer {names[h.dealer]} · {h.winner ? `${names[h.winner]} Hu ${tayKoinText(h)}` : h.lewFit ? 'Lew Fit (0 Hu / 0 Tay)' : 'Seri'}
            {!h.winner && !kongPaymentsOf(h).length && ' · 0 koin'}{kongPaymentsOf(h).length > 0 && ` · ${kongNote(kongPaymentsOf(h))}`}
            {(h.winner || kongPaymentsOf(h).length > 0) && <small className="hand-koin">{SEAT_ORDER.map((s) => { const d = recordDeltas(h)[s]; return <span key={s} className={koinTone(d)}>{names[s]} {signedKoin(d)}</span>; })}</small>}
          </li>
        ))}
      </ol>
      <p className="muted">Round Score (koin) per game: Ce Mo, pemenang +6 × Tay dan tiap lawan −2 × Tay; buangan atau Chiong Kong, pemenang +4 × Tay, yang buang/Kong −2 × Tay, dua lainnya −1 × Tay. Kong: tiap pemain langsung bayar pemilik 2 (di dalam) atau 1 (makan dari orang), Kong Zhong 4 atau 2; tetap berlaku saat Seri atau Lew Fit. Hu Seri dan Lew Fit 0. Peringkat: koin tertinggi; jika sama, Hu sah terbanyak, lalu yang lebih dulu mencapai total akhir.</p>
      <ContactLine />
    </Modal>
  );
}
