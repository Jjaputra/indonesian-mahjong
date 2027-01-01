import { useState } from 'react';
import { PATTERNS } from '../../scoring';

// Rulebook keterangan in scoring/patterns.ts with the clarifications in RULES.md.
export const meanings: Partial<Record<number, string>> = {
  1: 'Bunga hitam dapat 1 Tay kalau nomornya cocok dengan kursi.',
  2: 'Tiap Musim merah dapat 1 Tay, tambah 1 lagi kalau nomornya cocok dengan kursi.',
  3: 'Tanpa Bunga, Musim, angin atau naga.',
  4: 'Keempat tile Bunga terkumpul.',
  5: 'Keempat tile Musim terkumpul.',
  6: 'Terkumpul tujuh tile Bunga dan Musim.',
  7: 'Kim bisa menggantikan tile lain di tangan.',
  8: 'Tanpa Kim, atau semua Kim dipakai sesuai gambar aslinya.',
  9: 'Susunan Hu lengkap dengan empat Kim, setidaknya satu dipakai sebagai joker.',
  10: 'Sejak pembagian awal sudah kurang satu tile untuk Hu dan sudah bilang Pao Chin.',
  11: 'Dealer Hu dari tile pembagian awal.',
  12: 'Setelah Pao Chin, Hu dari tarikan pertama atau buangan putaran pertama sebelum ada klaim.',
  14: 'Empat urutan dan satu pasang selain naga, angin duduk atau angin putaran.',
  15: 'Semua kelompok berupa tiga atau empat tile sama, dengan satu pasang bebas.',
  16: 'Tangan terdiri dari tujuh pasang.',
  17: 'Satu jenis tile angka ditambah angin atau naga.',
  18: 'Semua tile dari satu jenis saja, Tong, Sok atau Ban.',
  19: 'Hanya tile angka 1 dan 9.',
  20: 'Angka 1 dan 9 dari Tong, Sok dan Ban, semua angin dan naga, plus satu duplikat.',
  21: 'Dua jenis naga masing-masing tiga tile, naga ketiga sepasang.',
  22: 'Ketiga jenis naga masing-masing tiga tile.',
  23: 'Tiga jenis angin masing-masing tiga tile, angin keempat sepasang.',
  24: 'Keempat jenis angin masing-masing tiga tile.',
  25: 'Tiga tile angin yang cocok dengan kursi.',
  26: 'Tiga tile angin yang cocok dengan angin putaran.',
  27: 'Tiga tile Zhong (naga merah).',
  28: 'Tiga tile Fat (naga hijau).',
  29: 'Tiga tile Pat (naga putih).',
  30: 'Tiga Kim jadi satu kelompok.',
  31: 'Sepasang tile angka 2 atau angka 8.',
  32: 'Dua Kim jadi pasangan.',
  33: 'Tiga kelompok tertutup, masing-masing berisi tiga tile sama.',
  34: 'Susunan Hu lengkap dengan empat kelompok tertutup berisi tiga tile sama dan satu pasang.',
  35: 'Hu dari tile yang mau ditambahkan lawan ke Pung terbuka.',
  36: 'Tarik sendiri tile keempat dari Pung terbuka untuk melengkapi urutan tertutup.',
  37: 'Hu dari tile pengganti setelah Kong.',
  38: 'Dua kali Kong berturut-turut, lalu Hu dari tile pengganti kedua.',
  39: 'Angka sejenis berselisih minimal tiga, tanpa pasangan, Bunga, Musim atau Kim sebagai joker.',
  40: 'Tile yang ditarik untuk Hu berpasangan dengan Kim.',
  41: 'Empat kali klaim Jia, Pung atau Kong sampai tersisa satu tile di tangan.',
  42: 'Hu dari tarikan sendiri dengan tangan terbuka.',
  43: 'Hu dari buangan lawan dengan tangan tertutup.',
  44: 'Hu dari tarikan sendiri dengan tangan tertutup.',
};

export function TayLabel({ id, name, initial = false }: { id?: number; name: string; initial?: boolean }) {
  const [open, setOpen] = useState(initial);
  const key = id ?? Array.from(PATTERNS.values()).find(p => p.name === name)?.id;
  const meaning = key && meanings[key];
  if (!meaning) return <>{name}</>;
  return <button type="button" className="tay-label" aria-expanded={open} onClick={() => setOpen(!open)}>
    {name}{open && <small>{meaning}</small>}
  </button>;
}
