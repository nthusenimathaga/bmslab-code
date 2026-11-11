const paths = {
  plus: 'M12 5v14M5 12h14',
  chevronDown: 'm7 10 5 5 5-5',
  chevronUp: 'm7 14 5-5 5 5',
  chevronRight: 'm9 6 6 6-6 6',
  up: 'M12 19V5M6 11l6-6 6 6',
  clip: 'm21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7',
  check: 'M20 6 9 17l-5-5',
  close: 'M6 6l12 12M18 6 6 18',
  restore: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  laptop: 'M4 5h16v11H4zM2 19h20',
  calendar: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  search: 'm20 20-3.5-3.5M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  chats: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 8h8M8 12h5',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  reload: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  desktop: 'M3 4h18v12H3zM8 20h8M12 16v4',
  tablet: 'M5 2h14v20H5zM11 18h2',
  phone: 'M7 2h10v20H7zM11 18h2',
  pointer: 'm4 4 7 17 2.5-7.5L21 11z',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  warning: 'M12 9v4M12 16.5v.5M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
}

type IconProps = { name: keyof typeof paths; size?: number; stroke?: number }

/** One of the studio's line icons, 16px unless a size is given. */
export function Icon({ name, size = 16, stroke }: IconProps) {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size, strokeWidth: stroke }}>
      <path d={paths[name]} />
    </svg>
  )
}
