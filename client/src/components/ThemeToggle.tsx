import { useTheme, type ThemePref } from '../theme';

const NEXT: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' };
const LABEL: Record<ThemePref, string> = {
  system: 'Тема: як у системі',
  light: 'Тема: світла',
  dark: 'Тема: темна',
};

function Icon({ pref }: { pref: ThemePref }) {
  const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (pref === 'light')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  if (pref === 'dark')
    return (
      <svg {...common}>
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    );
  return (
    <svg {...common}>
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

/** Cycles: system → light → dark → system. */
export function ThemeToggle({ className = 'btn-ghost px-2' }: { className?: string }) {
  const [pref, setPref] = useTheme();
  return (
    <button type="button" className={className} onClick={() => setPref(NEXT[pref])} title={`${LABEL[pref]} (натисніть, щоб змінити)`} aria-label={LABEL[pref]}>
      <Icon pref={pref} />
    </button>
  );
}
