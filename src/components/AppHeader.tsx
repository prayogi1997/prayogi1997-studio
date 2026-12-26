import { House } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '../lib/i18n'
import { LanguageSwitch } from './LanguageSwitch'

export const headerButton =
  'inline-flex h-10 items-center gap-2 rounded-lg px-4 text-[15px] font-semibold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50 disabled:saturate-50'

/** Top bar of both apps: way back to the main menu, name, and the app's main actions. */
export function AppHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 border-b border-line bg-panel px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3 max-sm:w-full">
          <a
            href="#/"
            aria-label={t('Main menu')}
            title={t('Main menu')}
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line transition-colors hover:bg-raised"
          >
            <House className="size-[18px]" aria-hidden />
          </a>
        <img src="/favicon.svg" alt="" className="h-10 w-auto shrink-0" />
        <h1 className="text-lg leading-tight font-bold">{title}</h1>
        <LanguageSwitch className="max-sm:ml-auto" />
      </div>
      <div className="flex items-center gap-2 sm:ml-auto">{children}</div>
    </header>
  )
}
