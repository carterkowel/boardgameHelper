// Small stroke icons (24×24), drawn to match each other.
import type { JSX } from 'preact';

function Icon({ children, label }: { children: JSX.Element | JSX.Element[]; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
      {children}
    </svg>
  );
}

export const HomeIcon = () => (
  <Icon><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></Icon>
);

export const CardsIcon = () => (
  <Icon><rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-10 8.5 12.5)" /><rect x="10" y="4" width="11" height="15" rx="2" /><path d="M15.5 9.5v4M13.5 11.5h4" /></Icon>
);

export const AssistIcon = () => (
  <Icon><path d="M9 18h6" /><path d="M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2V16h5v-.2c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3Z" /></Icon>
);

export const TrainIcon = () => (
  <Icon><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></Icon>
);

export const TilesIcon = () => (
  <Icon><rect x="2.5" y="7" width="6" height="10" rx="1.5" /><rect x="9" y="7" width="6" height="10" rx="1.5" /><rect x="15.5" y="7" width="6" height="10" rx="1.5" /><path d="M5.5 10.5v3M12 10.5v3M18.5 10.5v3" /></Icon>
);

export const SlowIcon = () => (
  <Icon><path d="M7 3h10M7 21h10" /><path d="M8 3v2.5c0 2.2 4 4.3 4 6.5s-4 4.3-4 6.5V21M16 3v2.5c0 2.2-4 4.3-4 6.5s4 4.3 4 6.5V21" /></Icon>
);

export const RulesIcon = () => (
  <Icon><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5Z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /><path d="M9 7.5h6M9 11h6" /></Icon>
);

export const LearnIcon = () => (
  <Icon><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M21 20H3" /></Icon>
);

export const GearIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Icon>
);

export const BackIcon = () => (
  <Icon label="Back"><path d="M15 18l-6-6 6-6" /></Icon>
);

export const ChevronIcon = () => (
  <Icon><path d="M9 18l6-6-6-6" /></Icon>
);

export const CameraIcon = () => (
  <Icon><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13.5" r="3.5" /></Icon>
);

export const UndoIcon = () => (
  <Icon><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Icon>
);

export const CountIcon = () => (
  <Icon><path d="M5 4h14v16H5z" /><path d="M9 8h6M9 12h6M9 16h3" /></Icon>
);

export const DiscardIcon = () => (
  <Icon><rect x="4" y="3" width="9" height="13" rx="1.5" /><path d="M16 8h4v12h-9v-1" /><path d="M8.5 7.5v4M6.5 9.5h4" /></Icon>
);

export const PegIcon = () => (
  <Icon><circle cx="12" cy="6" r="3" /><path d="M10.5 9 9.5 20h5l-1-11" /></Icon>
);

export const BoardIcon = () => (
  <Icon><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M7 14h.01M10 14h.01M13 14h.01M16 14h.01" /></Icon>
);
