type Theme = 'dark' | 'light' | 'system'
const storageKey = 'pixel-theme'

function normalizeTheme(value: string | null | undefined): Theme {
  return value === 'light' || value === 'system' ? value : 'dark'
}

export function initializeTheme() {
  let saved: string | null = null
  try {
    saved = localStorage.getItem(storageKey)
  } catch {
    // Restricted WebViews may block access to local storage.
  }
  document.documentElement.dataset.theme = normalizeTheme(saved)
}

export function currentTheme() {
  return normalizeTheme(document.documentElement.dataset.theme)
}

export function applyTheme(theme: Theme) {
  if (theme === currentTheme()) return
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(storageKey, theme)
  } catch {
    // The selection still applies to this session.
  }
}
