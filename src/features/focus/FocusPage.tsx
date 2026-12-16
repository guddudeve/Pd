// ============================================================================
// Focus Studio — /focus (§11F). Timer hero with distraction-free Zen Mode,
// today strip, 7-day chart, and session history.
// ============================================================================
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { Portal } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { streakMultiplierFor } from '@/domain/game-progression'
import { GlassCard, ProgressRing } from '@/components/ui'
import { isEnabled } from '@/services/packages.service.solid'
import {
  focusStudio,
  selectMode,
  setCustomBreakMin,
  setCustomFocusMin,
  pauseBreak,
  resumeBreak,
  skipBreak,
  tickBreak,
  presetFor,
  deriveFocusStats,
} from '@/services/focus.service.solid'
import SessionHistory from './SessionHistory'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'
import type { IconComponent } from '@/lib/icon-type'
import type { FocusModeId } from '@/api/contracts/entities'
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Puzzle,
  Clock,
  Target,
  ListChecks,
  Flame,
  Activity,
  Maximize2,
  Minimize2,
  Zap,
} from '@/components/icons'

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'
const ANIM = 'animate-[fadeUp_0.45s_ease_both]'

const primaryBtn =
  'flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold elev-1 transition-transform hover:scale-[1.02] active:scale-95 whitespace-nowrap'
const ghostBtn =
  'flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-4 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/[0.12] hover:text-foreground whitespace-nowrap'
const iconBtn =
  'grid place-items-center size-8 rounded-lg bg-white/[0.07] text-muted-foreground transition-colors hover:bg-white/[0.12] hover:text-foreground'
const inputCls =
  'w-14 rounded-lg border border-white/[0.08] bg-white/[0.05] px-2 py-1 text-center text-xs tabular text-foreground outline-none focus:border-white/25'

const MODES: { id: FocusModeId; label: string }[] = [
  { id: 'deep', label: 'Deep Work' },
  { id: 'standard', label: 'Standard' },
  { id: 'quick', label: 'Quick' },
  { id: 'custom', label: 'Custom' },
]

function StatTile(props: {
  icon: IconComponent
  label: string
  value: string
  suffix: string
  barPct: number | null
}): JSX.Element {
  const Ic = props.icon
  const barPct = () => props.barPct ?? 0
  return (
    <GlassCard class="p-4">
      <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Ic class="size-4 text-primary/90" aria-hidden="true" /> {props.label}
      </span>
      <div class="mt-2 flex flex-wrap items-end gap-1.5">
        <span class="text-3xl font-light tabular leading-none">{props.value}</span>
        <Show when={props.suffix}>
          <span class="mb-0.5 text-sm text-muted-foreground">{props.suffix}</span>
        </Show>
      </div>
      <Show when={props.barPct !== null}>
        <div
          class="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.max(0, barPct()))}
          aria-label={`${props.label} progress`}
        >
          <div
            class="h-full rounded-full transition-all"
            style={`width: ${Math.min(100, Math.max(0, barPct()))}%; background: var(--tint-signal)`}
          ></div>
        </div>
      </Show>
    </GlassCard>
  )
}

export default function FocusStudioPage(props?: { embedded?: boolean; horizontal?: boolean }): JSX.Element {
  const [zenMode, setZenMode] = createSignal(false)
  const [intention, setIntention] = createSignal('')

  // --- tab wake & Escape key for Zen Mode -----------------------------------
  onSettled(() => {
    const onWake = () => {
      if (document.visibilityState === 'visible') tickBreak()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && zenMode()) {
        setZenMode(false)
      }
    }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
      window.removeEventListener('keydown', onKey)
    }
  })

  // --- document.title mirror ------------------------------------------------
  createEffect(
    () => ({ running: app.focusRunning, left: app.focusLeft }),
    (v) => {
      if (!v.running) return
      const left = Math.max(0, v.left)
      const mmss = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`
      const prev = document.title
      document.title = `▸ ${mmss} · Focus — Project Delta`
      return () => {
        document.title = prev
      }
    },
  )

  // --- presentation state ---------------------------------------------------
  const preset = createMemo(() => presetFor(focusStudio.mode, app.focusLenMin, focusStudio.customBreakMin))
  const focusTotalSec = createMemo(() => Math.max(1, app.focusLenMin * 60))
  const inBreak = createMemo(() => focusStudio.break.lenMs > 0)

  const expectedXp = createMemo(() => {
    const mult = streakMultiplierFor(app.streak)
    return Math.max(10, Math.round(app.focusLenMin * 1.5 * mult))
  })

  const breakElapsedMs = createMemo(() => {
    const b = focusStudio.break
    if (b.lenMs <= 0) return 0
    const live = b.running && b.lastAt !== null ? Date.now() - b.lastAt : 0
    return Math.min(b.accumMs + live, b.lenMs)
  })
  const breakLeftSec = createMemo(() => Math.max(0, Math.ceil((focusStudio.break.lenMs - breakElapsedMs()) / 1000)))

  const ringPct = createMemo(() => {
    if (inBreak()) {
      const len = focusStudio.break.lenMs
      return len > 0 ? Math.min(1, breakElapsedMs() / len) : 0
    }
    return Math.max(0, 1 - app.focusLeft / focusTotalSec())
  })

  const displaySec = createMemo(() => (inBreak() ? breakLeftSec() : Math.max(0, app.focusLeft)))
  const clock = createMemo(
    () => `${String(Math.floor(displaySec() / 60)).padStart(2, '0')}:${String(displaySec() % 60).padStart(2, '0')}`,
  )

  const phaseLabel = createMemo(() => {
    if (inBreak()) {
      const mins = Math.round(focusStudio.break.lenMs / 60000)
      return focusStudio.break.running ? `Break · ${mins} min` : `Break paused · ${mins} min`
    }
    const tag = `${preset().label} ${preset().focusMin}/${preset().breakMin}`
    if (app.focusRunning) return `Focus · ${tag}`
    if (app.focusLeft < focusTotalSec()) return `Paused · ${tag}`
    return `Ready · ${tag}`
  })

  const stats = createMemo(() => deriveFocusStats(focusStudio.history))
  const goalMin = createMemo(() => Math.max(0, Math.round(app.dailyGoalHours * 60)))
  const goalPct = createMemo(() => (goalMin() > 0 ? Math.min(100, Math.round((stats().todayMin / goalMin()) * 100)) : 0))

  const weekMax = createMemo(() => Math.max(1, ...stats().series.map((p) => p.minutes)))
  const chartSummary = createMemo(
    () => `Focus minutes per day, last 7 days: ${stats().series.map((p) => `${p.label} ${p.minutes}m`).join(', ')}`,
  )

  function barHeight(minutes: number): number {
    if (minutes <= 0) return 0
    return Math.max(4, Math.round((minutes / weekMax()) * 100))
  }

  function toggleFocus(): void {
    playActionTick(app.soundEnabled)
    if (app.focusRunning) appStore.getState().pauseFocus()
    else appStore.getState().startFocus()
  }

  function toggleBreak(): void {
    playActionTick(app.soundEnabled)
    if (focusStudio.break.running) pauseBreak()
    else resumeBreak()
  }

  function toggleZen(): void {
    playActionTick(app.soundEnabled)
    setZenMode((prev) => !prev)
  }

  return (
    <Show
      when={isEnabled('delta.focus')}
      fallback={
        <div class="grid place-items-center py-24">
          <GlassCard class="flex w-[92vw] max-w-md flex-col items-center gap-3 p-8 text-center">
            <span class="grid place-items-center size-12 rounded-2xl border border-border bg-white/5 text-muted-foreground">
              <Puzzle class="size-6" aria-hidden="true" />
            </span>
            <h2 class="text-lg font-light">Focus Studio is disabled</h2>
            <p class="text-balance text-sm text-muted-foreground">
              The Focus package is turned off. Enable it in Settings to use the timer, breaks and session history.
            </p>
            <button
              onClick={() => {
                appStore.getState().jumpToSettings()
                appStore.getState().setTab('profile')
              }}
              class={cn(primaryBtn, focusRing, 'mt-1')}
              style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
            >
              Enable in Settings
            </button>
          </GlassCard>
        </div>
      }
    >
      {/* Full-viewport distraction-free Zen Mode Overlay */}
      <Show when={zenMode()}>
        <Portal mount={document.body}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Focus Zen Mode"
            class="fixed inset-0 z-[120] ambient flex flex-col justify-between p-6 sm:p-10 animate-[fadeUp_0.22s_ease]"
          >
            {/* Top subtle bar */}
            <div class="flex items-center justify-between gap-4 max-w-4xl w-full mx-auto">
              <div class="flex items-center gap-2 text-[13px] text-muted-foreground">
                <Timer class="size-4 text-primary" aria-hidden="true" />
                <span class="font-medium text-foreground/90">Focus Sanctuary</span>
                <span aria-hidden="true">·</span>
                <span class="tabular-nums">{phaseLabel()}</span>
              </div>

              <button
                type="button"
                onClick={toggleZen}
                class={cn(ghostBtn, focusRing)}
              >
                <Minimize2 class="size-3.5" aria-hidden="true" />
                <span>Exit Zen</span>
              </button>
            </div>

            {/* Centerpiece Timer & Intention */}
            <div class="my-auto flex flex-col items-center gap-7 max-w-xl w-full mx-auto text-center">
              <Show
                when={intention().trim() || !app.focusRunning}
                fallback={null}
              >
                <input
                  type="text"
                  value={intention()}
                  onInput={(e) => setIntention(e.currentTarget.value)}
                  placeholder="Set your single focus intention for this sprint…"
                  maxlength={80}
                  aria-label="Session intention"
                  class="w-full max-w-md bg-transparent text-center text-base sm:text-lg font-medium text-foreground placeholder:text-muted-foreground/55 border-b border-white/[0.08] focus:border-white/30 pb-2 outline-none transition-colors"
                />
              </Show>

              <ProgressRing
                value={ringPct()}
                size={296}
                stroke={12}
                trackClass={inBreak() ? 'text-white/35' : 'text-white/10'}
                valueClass={inBreak() ? 'text-white/75' : undefined}
                glow={!inBreak()}
              >
                <div class="px-8 text-center">
                  <p class="text-6xl sm:text-[68px] font-light tabular leading-none tracking-tight text-foreground">
                    {clock()}
                  </p>
                  <p class="mt-3 text-[12px] uppercase tracking-[0.14em] text-muted-foreground" aria-live="polite">
                    {inBreak() ? 'Recovery' : app.focusRunning ? 'Deep Focus' : 'Ready'}
                  </p>
                </div>
              </ProgressRing>

              <div class="flex items-center justify-center gap-2.5">
                <Show
                  when={inBreak()}
                  fallback={
                    <>
                      <button
                        type="button"
                        onClick={toggleFocus}
                        class={cn(primaryBtn, focusRing, 'px-6 py-2.5 text-[13px]')}
                        style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                      >
                        <Show when={app.focusRunning} fallback={<Play class="size-4 fill-current" aria-hidden="true" />}>
                          <Pause class="size-4 fill-current" aria-hidden="true" />
                        </Show>
                        <span>
                          {app.focusRunning ? 'Pause' : app.focusLeft < focusTotalSec() ? 'Resume' : 'Start Sprint'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playActionTick(app.soundEnabled)
                          appStore.getState().resetFocus()
                        }}
                        class={cn(iconBtn, focusRing, 'size-10')}
                        aria-label="Reset timer"
                      >
                        <RotateCcw class="size-4" aria-hidden="true" />
                      </button>
                    </>
                  }
                >
                  <button
                    type="button"
                    onClick={toggleBreak}
                    class={cn(primaryBtn, focusRing, 'px-6 py-2.5 text-[13px]')}
                    style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                  >
                    <Show when={focusStudio.break.running} fallback={<Play class="size-4 fill-current" aria-hidden="true" />}>
                      <Pause class="size-4 fill-current" aria-hidden="true" />
                    </Show>
                    <span>{focusStudio.break.running ? 'Pause break' : 'Resume break'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      skipBreak()
                    }}
                    class={cn(ghostBtn, focusRing, 'py-2.5')}
                  >
                    <SkipForward class="size-4" aria-hidden="true" />
                    <span>Skip break</span>
                  </button>
                </Show>
              </div>
            </div>

            {/* Bottom calm XP & keyboard hint */}
            <div class="flex items-center justify-center gap-3 text-[12px] text-muted-foreground tabular-nums">
              <span class="flex items-center gap-1.5">
                <Zap class="size-3.5 text-primary" aria-hidden="true" />
                +{expectedXp()} XP on completion
              </span>
              <span aria-hidden="true">·</span>
              <span>Press Esc to exit Zen Mode</span>
            </div>
          </div>
        </Portal>
      </Show>

      <div
        class={cn(
          props?.horizontal
            ? 'flex flex-nowrap items-stretch gap-5 h-full'
            : 'mx-auto flex w-full max-w-4xl flex-col gap-4',
          !props?.horizontal && (props?.embedded ? 'py-1' : 'py-5'),
        )}
      >
        {/* ================= 1 · Timer hero ================= */}
        <GlassCard
          focal
          class={cn(
            'p-5 sm:p-6',
            ANIM,
            props?.horizontal && 'shrink-0 w-[min(90vw,460px)] snap-start flex flex-col justify-center',
          )}
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span class="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-foreground">
              <Timer class="size-4 text-primary" aria-hidden="true" /> Focus Studio
            </span>
            <div class="flex items-center gap-3">
              <span class="flex items-center gap-1.5 text-[12px] text-muted-foreground tabular-nums">
                <Show when={app.focusRunning || focusStudio.break.running}>
                  <span class="live-dot size-2 rounded-full bg-primary" aria-hidden="true"></span>
                </Show>
                <span>{app.focusSessionsToday} done today</span>
                <span aria-hidden="true">·</span>
                <span class="text-primary font-medium">+{expectedXp()} XP</span>
              </span>

              <button
                type="button"
                onClick={toggleZen}
                class={cn(
                  'flex items-center gap-1.5 rounded-lg surface-well hover:bg-white/[0.08] px-2.5 py-1.5 text-[12px] font-medium text-foreground/90 transition-colors whitespace-nowrap',
                  focusRing,
                )}
                title="Open distraction-free Zen Mode"
              >
                <Maximize2 class="size-3.5 text-primary" aria-hidden="true" />
                <span>Zen Mode</span>
              </button>
            </div>
          </div>

          <div class="mt-4 flex justify-center">
            <input
              type="text"
              value={intention()}
              onInput={(e) => setIntention(e.currentTarget.value)}
              placeholder="Optional session intention (e.g., Electrostatics Ch. 4)…"
              maxlength={80}
              aria-label="Session intention"
              class="w-full max-w-md rounded-lg surface-well px-3.5 py-2 text-center text-[13px] text-foreground placeholder:text-muted-foreground/60 outline-none focus:ring-1 focus:ring-white/25 transition-shadow"
            />
          </div>

          <div class="relative my-5 grid place-items-center">
            <ProgressRing
              value={ringPct()}
              size={224}
              stroke={12}
              trackClass={inBreak() ? 'text-white/40' : 'text-white/10'}
              valueClass={inBreak() ? 'text-white/70' : undefined}
              glow={!inBreak()}
            >
              <div class="px-8 text-center">
                <p class="text-5xl font-light tabular leading-none tracking-tight">{clock()}</p>
                <p class="mt-3 text-[12px] uppercase tracking-[0.14em] text-muted-foreground" aria-live="polite">
                  {phaseLabel()}
                </p>
              </div>
            </ProgressRing>
          </div>

          <div class="flex flex-wrap items-center justify-center gap-2">
            <Show
              when={inBreak()}
              fallback={
                <>
                  <button
                    onClick={toggleFocus}
                    class={cn(primaryBtn, focusRing)}
                    style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                  >
                    <Show when={app.focusRunning} fallback={<Play class="size-3.5 fill-current" aria-hidden="true" />}>
                      <Pause class="size-3.5 fill-current" aria-hidden="true" />
                    </Show>
                    {app.focusRunning ? 'Pause' : app.focusLeft < focusTotalSec() ? 'Resume' : 'Start'}
                  </button>
                  <button
                    onClick={() => {
                      playActionTick(app.soundEnabled)
                      appStore.getState().resetFocus()
                    }}
                    class={cn(iconBtn, focusRing)}
                    aria-label="Reset timer"
                  >
                    <RotateCcw class="size-3.5" aria-hidden="true" />
                  </button>
                </>
              }
            >
              <button
                onClick={toggleBreak}
                class={cn(primaryBtn, focusRing)}
                style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
              >
                <Show when={focusStudio.break.running} fallback={<Play class="size-3.5 fill-current" aria-hidden="true" />}>
                  <Pause class="size-3.5 fill-current" aria-hidden="true" />
                </Show>
                {focusStudio.break.running ? 'Pause break' : 'Resume break'}
              </button>
              <button
                onClick={() => {
                  playActionTick(app.soundEnabled)
                  skipBreak()
                }}
                class={cn(ghostBtn, focusRing)}
              >
                <SkipForward class="size-3.5" aria-hidden="true" /> Skip break
              </button>
            </Show>
          </div>

          <div class="mt-4 flex flex-col items-center gap-3">
            <div class="inline-flex flex-wrap items-center justify-center gap-1 rounded-xl surface-well p-1" role="group" aria-label="Focus mode">
              <For each={MODES}>
                {(m) => {
                  const active = () => focusStudio.mode === m.id
                  return (
                    <button
                      onClick={() => {
                        playActionTick(app.soundEnabled)
                        selectMode(m.id)
                      }}
                      disabled={app.focusRunning}
                      aria-pressed={active() ? 'true' : 'false'}
                      class={cn(
                        'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                        active()
                          ? 'elev-1 font-semibold'
                          : 'text-muted-foreground hover:text-foreground',
                        app.focusRunning && 'cursor-not-allowed opacity-40',
                        focusRing,
                      )}
                      style={
                        active()
                          ? 'background: var(--tint-signal); color: var(--tint-signal-foreground)'
                          : undefined
                      }
                    >
                      {m.label}
                    </button>
                  )
                }}
              </For>
            </div>
            <Show when={focusStudio.mode === 'custom'}>
              <div class="flex flex-wrap items-center justify-center gap-2.5 text-[12px] text-muted-foreground">
                <label for="custom-focus-min" class="uppercase tracking-[0.1em]">Focus</label>
                <input
                  id="custom-focus-min"
                  type="number"
                  min={5}
                  max={120}
                  step={5}
                  value={app.focusLenMin}
                  disabled={app.focusRunning}
                  class={cn(inputCls, focusRing)}
                  onChange={(e) => {
                    const v = e.currentTarget.valueAsNumber
                    if (!Number.isFinite(v)) {
                      e.currentTarget.value = String(app.focusLenMin)
                      return
                    }
                    setCustomFocusMin(v)
                    e.currentTarget.value = String(appStore.getState().focusLenMin)
                  }}
                />
                <span>min</span>
                <span class="text-muted-foreground/50" aria-hidden="true">·</span>
                <label for="custom-break-min" class="uppercase tracking-[0.1em]">Break</label>
                <input
                  id="custom-break-min"
                  type="number"
                  min={1}
                  max={15}
                  step={1}
                  value={focusStudio.customBreakMin}
                  disabled={app.focusRunning}
                  class={cn(inputCls, focusRing)}
                  onChange={(e) => {
                    const v = e.currentTarget.valueAsNumber
                    if (!Number.isFinite(v)) {
                      e.currentTarget.value = String(focusStudio.customBreakMin)
                      return
                    }
                    setCustomBreakMin(v)
                  }}
                />
                <span>min</span>
              </div>
            </Show>
          </div>
          <p class="mt-4 text-center text-[12px] text-muted-foreground">
            Completed blocks credit Daily Energy and award streak-multiplied XP automatically.
          </p>
        </GlassCard>

        <div
          class={cn(
            'flex flex-col gap-4',
            props?.horizontal && 'shrink-0 w-[min(90vw,540px)] snap-start justify-center',
          )}
        >
          {/* ================= 2 · Today strip ================= */}
          <div class={cn('grid grid-cols-2 gap-4', !props?.horizontal && 'lg:grid-cols-4', ANIM)} style="animation-delay: 60ms">
            <StatTile icon={Clock} label="Focus today" value={String(stats().todayMin)} suffix="min" barPct={null} />
            <StatTile icon={Target} label="Daily goal" value={`${stats().todayMin} / ${goalMin()}`} suffix="min" barPct={goalPct()} />
            <StatTile icon={ListChecks} label="Sessions today" value={String(app.focusSessionsToday)} suffix="" barPct={null} />
            <StatTile icon={Flame} label="Focus streak" value={String(stats().streakDays)} suffix="d" barPct={null} />
          </div>

          {/* ================= 3 · 7-day chart ================= */}
          <GlassCard class={cn('p-5', ANIM)} style="animation-delay: 100ms">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p class="flex items-center gap-2 text-sm font-medium">
                <Activity class="size-4 text-primary" aria-hidden="true" /> Focus minutes
              </p>
              <span class="tabular text-[12px] text-muted-foreground">{stats().weekMin} min · last 7 days</span>
            </div>
            <div class="flex items-end gap-2 sm:gap-3 rounded-xl surface-well px-3 pt-4 pb-3" role="img" aria-label={chartSummary()}>
              <For each={stats().series}>
                {(p) => {
                  const h = () => barHeight(p.minutes)
                  return (
                    <div class="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                      <div
                        class="flex h-24 w-full items-end justify-center"
                        title={`${p.label}${p.isToday ? ' (today)' : ''} · ${p.minutes} min`}
                      >
                        <div
                          class={cn('w-full max-w-[26px] rounded-full transition-all', !p.isToday && 'bg-white/25')}
                          style={p.isToday ? `height: ${h()}%; background: var(--tint-signal)` : `height: ${h()}%`}
                        ></div>
                      </div>
                      <span class={cn('text-[12px]', p.isToday ? 'text-foreground font-medium' : 'text-muted-foreground')}>{p.label}</span>
                    </div>
                  )
                }}
              </For>
            </div>
            <Show when={stats().weekMin === 0}>
              <p class="mt-3 text-center text-[12px] text-muted-foreground">
                No focus time this week yet — bars fill in as blocks complete.
              </p>
            </Show>
            <div class="mt-3 flex flex-wrap items-center justify-between gap-3 pt-1 text-[12px] text-muted-foreground">
              <span>
                Avg block <span class="tabular text-foreground">{stats().avgMin}m</span> · completed only
              </span>
              <span>
                <Show when={stats().bestDay} keyed fallback={<>Best day —</>}>
                  {(best) => (
                    <>
                      Best day <span class="tabular text-foreground">{best.minutes}m</span> · {best.label}
                    </>
                  )}
                </Show>
              </span>
            </div>
          </GlassCard>
        </div>

        {/* ================= 4 · Session history ================= */}
        <div
          class={cn(
            ANIM,
            props?.horizontal && 'shrink-0 w-[min(90vw,460px)] snap-start flex flex-col justify-center',
          )}
          style="animation-delay: 140ms"
        >
          <SessionHistory records={focusStudio.history} />
        </div>
      </div>
    </Show>
  )
}
