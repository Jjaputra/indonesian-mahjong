import { PATTERNS, tableTay } from '../../scoring';
import { PRACTICE_SCORING_DEFAULTS } from '../../storage/storage';
import { Modal } from './Modal';
import '../table-guide.css';

export function TableHelp({ kim, timed, minimum, close }: { kim: string | null; timed: boolean; minimum: number; close: () => void }) {
  const { scoringBasis } = PRACTICE_SCORING_DEFAULTS;
  return <Modal title="Cara main" onClose={close}>
    <div className="table-guide">
      {timed && <p>Waktu tetap jalan. Tutup bantuan untuk kembali ke meja.</p>}
      <p>Tile ditarik otomatis. Saat giliranmu, ketuk tile yang mau dibuang lalu pilih <b>Buang</b>.</p>
      <p><b>Hu</b> untuk menang saat susunan lengkap dan sudah dapat minimal <b>{minimum} Tay</b>. Biasanya kamu butuh empat kelompok dan satu pasang.</p>
      <h3>Ada buangan?</h3>
      <p><b>Jia</b> untuk tiga angka berurutan sejenis dari buangan pemain sebelumnya. <b>Pung</b> untuk tiga tile sama, <b>Kong</b> untuk empat tile sama.</p>
      <p>Setelah Jia atau Pung, buang satu tile. Setelah Kong, tile pengganti juga ditarik otomatis. Pilih <b>Lew</b> kalau mau lewat.</p>
      {kim ? <p><b>Kim sekarang: {kim}.</b> Kim bisa menggantikan tile lain di tangan. Kim nggak bisa dipakai buat klaim Jia, Pung atau Kong. Buangan Kim nggak bisa diambil.</p> : <p>Meja ini main tanpa Kim.</p>}
      <table className="tay-table">
        <caption>Daftar Tay</caption>
        <thead><tr><th scope="col">Pola</th><th scope="col">Ada Kim</th><th scope="col">Tanpa Kim</th></tr></thead>
        <tbody>{Array.from(PATTERNS.values(), p => p.id !== 13 && <tr key={p.id}>
          <th scope="row">{p.name}{p.id === 7 && ' (per tile)'}
            {p.seatMatchBonus && <small> +{p.seatMatchBonus} kalau cocok dengan kursi</small>}
          </th>
          <td>{tableTay(p.id, 'K', scoringBasis) ?? '–'}</td>
          <td>{tableTay(p.id, 'NK', scoringBasis) ?? '–'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </Modal>;
}
