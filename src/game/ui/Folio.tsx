import { motion } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';

/** Modal sheet used for settings, controls and calibration. */
export function Folio({
  title,
  intro,
  children,
  footer,
  onClose,
  wide,
  testId,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  testId?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <motion.div className="panel-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} data-testid={testId}>
      <motion.section
        className={`folio${wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ y: 18, opacity: 0, scale: 0.985 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 10, opacity: 0 }}
        transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <header className="folio-head">
          <div>
            <h2>{title}</h2>
            {intro && <p>{intro}</p>}
          </div>
          <button className="btn quiet small" onClick={onClose} aria-label="Close">
            Close
          </button>
        </header>
        <div className="folio-body">{children}</div>
        {footer && <footer className="folio-foot">{footer}</footer>}
      </motion.section>
    </motion.div>
  );
}
