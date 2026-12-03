import { useState, type ReactNode } from 'react';

/** Меч — атака. */
export function SwordIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M14.5 1.5 15 1l-.5 3.5-7 7-2-2 7-7z" fill="currentColor" />
      <path d="M3 8.5 7.5 13l-1 1L2 9.5z" fill="currentColor" />
      <path d="M3.6 11.6 4.4 12.4 1.8 15 1 14.2z" fill="currentColor" />
    </svg>
  );
}

/** Щит — здоровье. */
export function ShieldIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1 14 3v4.5c0 3.8-2.7 6.2-6 7.5-3.3-1.3-6-3.7-6-7.5V3z" fill="currentColor" />
    </svg>
  );
}

/** Подсказка: на компьютере — при наведении, на телефоне — по нажатию. */
export function Tip({ text, children, className = '' }: { text: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className={`tip ${open ? 'open' : ''} ${className}`}
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((o) => !o);
      }}
      onBlur={() => setOpen(false)}
    >
      {children}
      <span className="tip-pop">{text}</span>
    </span>
  );
}
