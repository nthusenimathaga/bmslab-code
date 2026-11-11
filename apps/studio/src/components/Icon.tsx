const paths = {
  plus: 'M12 5v14M5 12h14',
  chevronDown: 'm7 10 5 5 5-5',
  chevronUp: 'm7 14 5-5 5 5',
  chevronRight: 'm9 6 6 6-6 6',
  chevronLeft: 'm15 6-6 6 6 6',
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
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  grid: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
  share: 'M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6',
  home: 'M3 12l9-8 9 8M5 10v10h14V10',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  users: 'M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  folder: 'M4 4h6l2 3h8v13H4z',
  payments: 'M3 6h18v12H3zM3 10h18M7 15h4',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  mail: 'M4 5h16v14H4zM4 7l8 6 8-6',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  plug: 'M9 15l6-6M10 6l1-1a4 4 0 0 1 6 6l-1 1M14 18l-1 1a4 4 0 0 1-6-6l1-1',
  logs: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h4',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  upload: 'M12 19V5M6 11l6-6 6 6M5 21h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  image: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  doc: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  key: 'M15 7a4 4 0 1 1-3.9 5H8v3H5v3H2v-3l7.1-7.1A4 4 0 0 1 15 7z',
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
