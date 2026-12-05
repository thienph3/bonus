/** Shorten user-provided text for display (cells can hold up to 1,000 characters). The full value can go in `title`. */
export function clip(text: string, max = 100): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
