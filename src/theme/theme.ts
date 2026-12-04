import { createTheme } from '@mui/material/styles'
import { tokens } from './tokens'

type Scheme = Record<keyof typeof tokens.light, string>

const scheme = (t: Scheme) => ({
  palette: {
    primary: { main: t.accent, dark: t.accentStrong, contrastText: t.onAccent },
    background: { default: t.bg, paper: t.surface },
    text: { primary: t.text, secondary: t.muted },
    divider: t.border,
  },
})

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'data' },
  colorSchemes: { light: scheme(tokens.light), dark: scheme(tokens.dark) },
  shape: { borderRadius: tokens.radius },
  typography: {
    fontFamily: tokens.font,
    button: { textTransform: 'none' },
  },
})
