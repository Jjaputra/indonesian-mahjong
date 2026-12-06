import { useEffect, useState } from 'react';
import { createUpdateChecker, startUpdateChecks } from '../update-check';
import '../update.css';

export function UpdateBanner({ onReload, onClose, top = 56 }: { onReload: () => void; onClose: () => void; top?: number }) {
  return (
    <aside className="update-banner" style={{ top }} role="status" aria-label="Versi baru">
      <div className="update-banner-copy">
        <strong>Versi baru maciokYU! udah ada.</strong>
        <small>Kursi kamu di room tetap aman.</small>
      </div>
      <button type="button" className="update-banner-reload" onClick={onReload}>Muat ulang</button>
      <button type="button" className="update-banner-close" aria-label="Tutup" onClick={onClose}>×</button>
    </aside>
  );
}

export function UpdateNotice() {
  const [version, setVersion] = useState<string | null>(null);
  const [checker, setChecker] = useState<ReturnType<typeof createUpdateChecker> | null>(null);
  const [top, setTop] = useState(56);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let storage: Storage | undefined;
    try { storage = window.localStorage; } catch { /* Storage may be unavailable. */ }
    const next = createUpdateChecker({ baseURI: document.baseURI, storage, onUpdate: setVersion });
    setChecker(next);
    return startUpdateChecks(next);
  }, []);
  useEffect(() => {
    if (!version) return;
    const header = document.querySelector('.app-header');
    const measure = () => setTop((header?.getBoundingClientRect().bottom ?? 48) + 8);
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (header) observer?.observe(header);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [version]);
  return version ? <UpdateBanner top={top} onReload={() => window.location.reload()} onClose={() => checker?.dismiss(version)} /> : null;
}
