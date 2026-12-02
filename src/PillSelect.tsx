import { useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

function PillArrow() {
  return <span className="pet-select-arrow" aria-hidden="true" />;
}

// Navigation variant of the SAME game selector, without select/dropdown behavior.
export function PillNavigate({ children, className = '', disabled, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return <button {...props} type="button" disabled={disabled}
    className={`pet-select-shell pet-select-nav ${disabled ? 'is-disabled' : ''} ${className}`}>
    <span className="pet-select pet-select-nav-content">{children}</span>
    <PillArrow />
  </button>;
}

// Keep native selection, keyboard navigation and accessibility inside the pill shell.
export function PillSelect({ className = '', disabled, children, ...props }:
  SelectHTMLAttributes<HTMLSelectElement>) {
  const selectRef = useRef<HTMLSelectElement>(null);
  return <span className={`pet-select-shell ${disabled ? 'is-disabled' : ''} ${className}`}
    onClick={event => {
      if (disabled || event.button !== 0 || event.target === selectRef.current) return;
      event.preventDefault();
      selectRef.current?.focus();
      const select = selectRef.current as (HTMLSelectElement & { showPicker?: () => void }) | null;
      select?.showPicker?.();
    }}>
    <select {...props} ref={selectRef} disabled={disabled} className="pet-select">{children}</select>
    <PillArrow />
  </span>;
}
