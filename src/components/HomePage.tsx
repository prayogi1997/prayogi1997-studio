import { BookOpen, FolderDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { IS_WEBSITE } from '../lib/website'
import { t } from '../lib/i18n'
import { LanguageSwitch } from './LanguageSwitch'

function MotionPicture() {
  return (
    <svg viewBox="0 0 480 240" className="block w-full" aria-hidden>
      <rect width="480" height="240" fill="#0a0e18" />
      {/* One ball at six moments, above the timeline that moves it. */}
      <path d="M50 150C120 20 180 20 240 150S370 60 430 150" fill="none" stroke="#2a3852" strokeWidth="2" strokeDasharray="5 7" />
      {[
        [50, 150, 0.15],
        [107, 72, 0.28],
        [176, 60, 0.42],
        [240, 150, 0.58],
        [335, 150, 0.76],
      ].map(([x, y, opacity]) => (
        <circle key={x} cx={x} cy={y} r="19" fill="#3ad0e6" opacity={opacity} />
      ))}
      <circle cx="430" cy="150" r="22" fill="#a18bff" />
      <rect x="40" y="200" width="400" height="14" rx="3" fill="#22304a" />
      <rect x="40" y="200" width="390" height="14" rx="3" fill="#3ad0e6" opacity=".45" />
      <rect x="428" y="188" width="4" height="34" fill="#ff5a5f" />
    </svg>
  )
}

function VectorPicture() {
  // The same leaf twice: as large pixels, and as a curve with its handles.
  const cell = 20
  const pixels: ReactNode[] = []
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const [px, py] = [(x + 0.5) * cell, (y + 0.5) * cell]
      const edge = 88 * Math.sin((Math.PI * (px - 40)) / 400) ** 0.8
      if (px > 40 && Math.abs(py - 120) < edge) {
        const fill = py < 120 ? '#3ad0e6' : '#2a9fd0'
        pixels.push(<rect key={`${x}-${y}`} x={x * cell} y={y * cell} width={cell} height={cell} fill={fill} />)
      }
    }
  }
  return (
    <svg viewBox="0 0 480 240" className="block w-full" aria-hidden>
      <rect width="480" height="240" fill="#0a0e18" />
      {pixels}
      <path d="M240 34C330 34 400 74 440 120H240Z" fill="#a18bff" />
      <path d="M240 206C330 206 400 166 440 120H240Z" fill="#7a5ff0" />
      <path d="M240 34C330 34 400 74 440 120C400 166 330 206 240 206" fill="none" stroke="#eef3fb" strokeWidth="2" />
      <path d="M240 34H330M440 120L400 74M240 206H330M440 120L400 166" stroke="#ff5a5f" strokeWidth="1.5" />
      {[[330, 34], [400, 74], [330, 206], [400, 166]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="4.5" fill="#ff5a5f" />
      ))}
      {[[240, 34], [440, 120], [240, 206]].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x - 5} y={y - 5} width="10" height="10" fill="#0a0e18" stroke="#eef3fb" strokeWidth="2" />
      ))}
      <path d="M240 0V240" stroke="#eef3fb" strokeWidth="2" />
    </svg>
  )
}

function AppCard({
  href,
  name,
  description,
  output,
  children,
}: {
  href: string
  name: string
  description: string
  output: string
  children: ReactNode
}) {
  return (
    <li>
      <a
        href={href}
        className="block overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-cyan"
      >
        {children}
        <span className="block border-t border-line p-5">
          <span className="block text-xl font-bold">{name}</span>
          <span className="mt-1.5 block text-muted">{description}</span>
          <span className="mt-4 block text-sm font-semibold text-cyan">{output}</span>
        </span>
      </a>
    </li>
  )
}

export function HomePage() {
  return (
    <main className="mx-auto flex min-h-full max-w-5xl flex-col justify-center px-5 py-10">
      <div className="flex items-center gap-4 max-sm:gap-3">
        <img src="/favicon.svg" alt="" className="h-16 w-auto max-sm:h-12" />
        <div>
          <h1 className="text-3xl leading-tight font-bold max-sm:text-2xl">Prayogi1997</h1>
          <p className="text-muted">{t('Choose what you want to make.')}</p>
        </div>
        <div className="ml-auto flex items-center gap-3 self-start max-sm:flex-col-reverse max-sm:items-end">
          {/* In a new tab, because finished videos and pictures would be gone after leaving the app. */}
          <a
            href="/tutorial/index.html"
            target="_blank"
            rel="noopener"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold transition-colors hover:border-cyan pointer-coarse:h-11"
          >
            <BookOpen className="size-4 text-cyan" aria-hidden />
            Tutorial
          </a>
          <LanguageSwitch />
        </div>
      </div>
      <ul className="mt-8 grid gap-5 md:grid-cols-2">
        <AppCard
          href="#/motion"
          name="Html to Video Motion"
          description={t('Turn HTML or a draw() script into a video.')}
          output={t('MP4 and MOV, also with a transparent background')}
        >
          <MotionPicture />
        </AppCard>
        <AppCard
          href="#/vector"
          name="Image to Vector"
          description={t('Turn logos and illustrations into clean vector shapes.')}
          output={t('EPS, SVG, PNG and JPG, many pictures at once')}
        >
          <VectorPicture />
        </AppCard>
        <li className="md:col-span-2">
          <a
            href="#/upload"
            className="flex items-center gap-5 rounded-xl border border-line bg-panel p-5 transition-colors hover:border-cyan"
          >
            <FolderDown className="size-9 shrink-0 text-emerald-300" strokeWidth={1.5} aria-hidden />
            <span>
              <span className="block text-xl font-bold">{t('Upload package')}</span>
              <span className="mt-1 block text-muted">
                {t('Add titles and keywords to finished videos and vectors, and get one ZIP for stock sites.')}
              </span>
            </span>
          </a>
        </li>
      </ul>
      <p className="mt-6 text-sm text-muted">
        {IS_WEBSITE
          ? t('Everything runs on this device. Your files are not uploaded anywhere.')
          : t('Everything runs on this computer. Your files are not uploaded anywhere.')}
      </p>
    </main>
  )
}
