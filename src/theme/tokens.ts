/** Design tokens: single source of truth for colour and layout. Blue seed (Material 3-ish). */
export const tokens = {
  light: {
    bg: '#f5f8ff',
    surface: '#ffffff',
    surface2: '#e8f0fe',
    border: '#c5d3f0',
    text: '#0a1929',
    muted: '#4a607d',
    accent: '#1565c0',
    accentStrong: '#0d47a1',
    onAccent: '#ffffff',
  },
  dark: {
    bg: '#070c14',
    surface: '#0d1b2a',
    surface2: '#132234',
    border: '#1e3a5f',
    text: '#e3ecf7',
    muted: '#7a9cbf',
    accent: '#42a5f5',
    accentStrong: '#90caf9',
    onAccent: '#001b30',
  },
  radius: 12,
  font: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const
