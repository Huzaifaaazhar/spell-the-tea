import { motion } from 'framer-motion';
import { useEffect } from 'react';

/** Starting over replaces the saved game, so ask first. */
export function NewGameConfirm({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return (
    <motion.div className="panel-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="newgame-confirm">
      <motion.section className="folio confirm" role="alertdialog" aria-modal="true" aria-labelledby="ng-title" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <div className="folio-body">
          <h2 id="ng-title">Begin a new story?</h2>
          <p>Your current journey (missions, spells learned, artefacts and mastery) will be replaced. Settings and gesture calibration are kept.</p>
          <div className="confirm-actions">
            <button className="btn quiet" onClick={onCancel} data-testid="newgame-cancel">
              Keep my journey
            </button>
            <button className="btn" onClick={onConfirm} data-testid="newgame-confirm-yes">
              Start anew
            </button>
          </div>
        </div>
      </motion.section>
    </motion.div>
  );
}
