import { useEffect, useState } from 'react'
import { IconSun, IconMoon } from '@/components/svg/Icons'

const STORAGE = 'cinega_theme'

function initialTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem(STORAGE) as 'light' | 'dark' | null
  if (saved === 'light' || saved === 'dark') return saved
  return 'dark'
}

/** Nút chuyển Light/Dark — lưu localStorage, không thư viện. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(STORAGE, theme)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#fbf8f3' : '#0d0d11')
  }, [theme])

  const toggle = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))

  return (
    <button
      className="theme-toggle"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
    >
      {theme === 'dark' ? <IconSun size={20} /> : <IconMoon size={20} />}
    </button>
  )
}