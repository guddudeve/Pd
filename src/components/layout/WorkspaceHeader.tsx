// WorkspaceHeader — top shell chrome bar spanning above the sidebar rail and
// main viewport. Features quick tab navigation, a URL-bar-style address &
// command omnibar capsule, and live study telemetry.
import { createMemo, createSignal, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { goto, resolve } from '@/lib/navigation'
import { pathForTab } from '@/lib/routes'
import { computePlayerLevel } from '@/domain/game-progression'
import { playActionTick } from '@/lib/sound'
import { DeltaLogo, Segmented } from '@/components/ui'
import { TAB_LABELS } from './SideRail'
import {
  Calendar,
  Clock,
  Flame,
  Timer,
  Zap,
} from '@/components/icons'

type HomeMode = 'quest' | 'focus' | 'analytics' | 'experience'

const HOME_MODES: { value: HomeMode; label: string }[] = [
  { value: 'quest', label: 'Quest Hub' },
  { value: 'focus', label: 'Focus' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'experience', label: 'Experience' },
]

export default function WorkspaceHeader(): JSX.Element {
  const title = createMemo(() => TAB_LABELS[app.activeTab] ?? 'Project Delta')
  const [now, setNow] = createSignal(new Date())

  onSettled(() => {
    const iv = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(iv)
  })

  const dateLabel = createMemo(() =>
    now().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
  )
  const timeLabel = createMemo(() =>
    now().toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  )

  const levelInfo = createMemo(() => computePlayerLevel(app.points, app.streak))
  const daysLeft = createMemo(() => {
    const ts = new Date(app.customCountdownDate).getTime()
    return Number.isFinite(ts) ? Math.max(0, Math.ceil((ts - Date.now()) / 86_400_000)) : 0
  })
  const focusClock = createMemo(() => {
    const m = Math.floor(app.focusLeft / 60)
    const s = app.focusLeft % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  })

  const currentHomeMode = createMemo<HomeMode>(() => {
    const v = app.dashboardView
    if (!v || v === 'bento') return 'quest'
    if (v === 'trophies') return 'experience'
    return v
  })

  function changeHomeMode(v: HomeMode) {
    if (v === currentHomeMode()) return
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setDashboardView(v)
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'auto' })
  }

  function openExperienceHub() {
    playActionTick(appStore.getState().soundEnabled)
    appStore.getState().setDashboardView('experience')
    if (appStore.getState().activeTab !== 'home') {
      appStore.getState().syncActiveTab('home')
      goto(resolve('/'))
    }
  }

  return (
    <header class="hidden lg:flex items-center justify-between gap-4 h-12 pr-3.5 pl-0 shrink-0 select-none">
      {/* Left: Project Delta logo in top-left corner (76px aligned with rail) + active page title / Home mode switcher */}
      <div class="flex items-center min-w-0 shrink-0">
        <div class="w-[76px] shrink-0 flex items-center justify-center">
          <a
            href={resolve(pathForTab('home'))}
            aria-label="Project Delta — go to Quest Hub"
            title="Project Delta"
            class="grid place-items-center size-9 rounded-xl transition-transform hover:scale-105 active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <DeltaLogo class="size-7" />
          </a>
        </div>

        <Show
          when={app.activeTab === 'home'}
          fallback={
            <h1 class="font-heading text-[13.5px] font-semibold tracking-tight text-foreground/90 truncate">
              {title()}
            </h1>
          }
        >
          <Segmented
            compact
            blend
            options={HOME_MODES}
            value={currentHomeMode()}
            onchange={changeHomeMode}
          />
        </Show>
      </div>

      {/* Center: live date and time (blended with shell) */}
      <div
        aria-label="Current date and time"
        class="h-8 px-2 flex items-center gap-2.5 text-[12px] tabular-nums whitespace-nowrap shrink-0 bg-transparent"
      >
        <span class="flex items-center gap-1.5 text-muted-foreground">
          <Calendar class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="text-foreground/85 font-medium">{dateLabel()}</span>
        </span>
        <span aria-hidden="true" class="text-white/20">·</span>
        <span class="flex items-center gap-1.5 text-muted-foreground font-mono">
          <Clock class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="text-foreground/95 font-medium">{timeLabel()}</span>
        </span>
      </div>

      {/* Right: live study HUD telemetry */}
      <div class="flex items-center gap-3 text-[12px] text-muted-foreground tabular-nums shrink-0">
        <Show when={app.focusRunning}>
          <a
            href={resolve(pathForTab('focus'))}
            class="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-primary font-medium hover:bg-white/[0.1] transition-colors whitespace-nowrap"
            title="Focus sprint running — click to open Focus Studio"
          >
            <Timer class="size-3.5 shrink-0" aria-hidden="true" />
            <span>{focusClock()}</span>
          </a>
        </Show>

        <span class="flex items-center gap-1.5 whitespace-nowrap" title="Daily study streak">
          <Flame class="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span class="text-foreground/90 font-medium">{app.streak}d streak</span>
        </span>

        <span aria-hidden="true" class="text-white/15">·</span>

        <span class="whitespace-nowrap hidden xl:inline" title="Today's study progress">
          <span class="text-foreground/90 font-medium">{app.hoursToday.toFixed(1)}</span> / {app.dailyGoalHours}h
        </span>

        <span aria-hidden="true" class="text-white/15 hidden xl:inline">·</span>

        <span class="whitespace-nowrap hidden xl:inline">
          {daysLeft()}d to {app.countdownLabel || app.profile.examName || 'Exam Day'}
        </span>

        <button
          type="button"
          onClick={openExperienceHub}
          title={`${levelInfo().rankTitle} · ${levelInfo().xpIntoLevel}/${levelInfo().xpForNextLevel} XP to next level`}
          class="flex items-center gap-1.5 rounded-lg bg-transparent hover:bg-white/[0.07] px-2 py-1 text-[12px] font-semibold text-foreground transition-colors whitespace-nowrap shrink-0"
        >
          <Zap class="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>Lv. {levelInfo().level}</span>
          <span class="text-white/30">·</span>
          <span class="text-foreground/75 font-medium">{levelInfo().totalXp.toLocaleString()} XP</span>
        </button>
      </div>
    </header>
  )
}
