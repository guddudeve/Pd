// Onboarding — interactive in-app spotlight tour (no separate modal form).
// First-time visitors stay on Home with a non-blocking welcome card to start
// or dismiss the 4-step tour. Once active, each clue navigates to the live
// workspace target, maps coordinates into the CSS-zoomed overlay space so the
// spotlight hugs the card at any UI scale, and places the coach card without
// clipping or overlapping interactive controls.
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
  untrack,
} from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore, type TabId } from '@/state/store'
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  CircleDot,
  GraduationCap,
  Sparkles,
  Target,
  UserRound,
  X,
} from '@/components/icons'
import type { IconComponent } from '@/lib/icon-type'
import { playActionTick, playQuestClaimChime } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

interface GuideStep {
  id: 'profile' | 'syllabus' | 'goals' | 'skill-tree'
  tab: TabId
  dashboardView?: 'quest'
  selector: string
  icon: IconComponent
  label: string
  title: string
  instruction: string
  hint: string
}

const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'profile',
    tab: 'profile',
    selector: '[data-guide="profile-details"]',
    icon: UserRound,
    label: 'Step 1 of 4',
    title: 'Fill in your profile & exam goal',
    instruction:
      'Enter your display name, exam or learning goal, timeline, and bio right inside this Profile card.',
    hint: 'Changes save live as you type and update your workspace immediately.',
  },
  {
    id: 'syllabus',
    tab: 'syllabus',
    selector: '[data-guide="syllabus-editor"]',
    icon: GraduationCap,
    label: 'Step 2 of 4',
    title: 'Build your own subjects & chapters',
    instruction:
      'Add the subjects you study (and optional comma-separated topics) directly here in Syllabus. Lessons, tests, and your skill tree adapt instantly.',
    hint: 'Type a subject name above and press Enter or click Add subject.',
  },
  {
    id: 'goals',
    tab: 'profile',
    selector: '[data-guide="study-goals"]',
    icon: Target,
    label: 'Step 3 of 4',
    title: 'Set your daily hours & target date',
    instruction:
      'Enter how many hours you aim to study per day, customize your countdown label, and pick your target date in Study Goals.',
    hint: 'Your daily hours power the goal ring, quests, and streak tracker.',
  },
  {
    id: 'skill-tree',
    tab: 'home',
    dashboardView: 'quest',
    selector: '[data-guide="skill-tree"]',
    icon: Sparkles,
    label: 'Step 4 of 4',
    title: 'Explore your live Skill Tree',
    instruction:
      'Everything you entered now powers this branching Skill Tree. Click any chapter node to inspect lessons or jump into study mode.',
    hint: 'You can reopen this guided tour anytime from Quest Hub or Settings.',
  },
]

interface RectBox {
  top: number
  left: number
  width: number
  height: number
  right: number
  bottom: number
}

function activeGuideSelector(): string {
  const s = appStore.getState()
  const idx = Math.max(0, Math.min(GUIDE_STEPS.length - 1, s.onboardingStep))
  return GUIDE_STEPS[idx]!.selector
}

interface OverlayMetrics {
  ov: DOMRect
  cw: number
  ch: number
  scaleX: number
  scaleY: number
  bounds: RectBox
}

function toOverlayRect(r: DOMRect, ov: DOMRect, scaleX: number, scaleY: number): RectBox {
  const left = (r.left - ov.left) * scaleX
  const top = (r.top - ov.top) * scaleY
  const width = r.width * scaleX
  const height = r.height * scaleY
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  }
}

function readOverlayMetrics(overlayEl: HTMLElement | undefined): OverlayMetrics {
  const fallbackW = typeof window !== 'undefined' ? window.innerWidth : 1280
  const fallbackH = typeof window !== 'undefined' ? window.innerHeight : 800
  if (!overlayEl) {
    return {
      ov: new DOMRect(0, 0, fallbackW, fallbackH),
      cw: fallbackW,
      ch: fallbackH,
      scaleX: 1,
      scaleY: 1,
      bounds: { left: 0, top: 0, width: fallbackW, height: fallbackH, right: fallbackW, bottom: fallbackH },
    }
  }

  const ov = overlayEl.getBoundingClientRect()
  const cw = overlayEl.clientWidth || fallbackW
  const ch = overlayEl.clientHeight || fallbackH
  // Dividing overlay's CSS-pixel size by its DOMRect size cancels out any
  // CSS `zoom` (--ui-scale on <html>) regardless of browser zoom spec behavior.
  const scaleX = ov.width > 0 ? cw / ov.width : 1
  const scaleY = ov.height > 0 ? ch / ov.height : 1

  let bounds: RectBox = { left: 0, top: 0, width: cw, height: ch, right: cw, bottom: ch }
  const main = document.getElementById('main')
  if (main) {
    const m = toOverlayRect(main.getBoundingClientRect(), ov, scaleX, scaleY)
    if (m.width > 0 && m.height > 0) {
      const left = Math.max(0, m.left)
      const top = Math.max(0, m.top)
      const right = Math.min(cw, m.right)
      const bottom = Math.min(ch, m.bottom)
      bounds = {
        left,
        top,
        right,
        bottom,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      }
    }
  }

  return { ov, cw, ch, scaleX, scaleY, bounds }
}

function clampRectToBounds(r: RectBox, bounds: RectBox): RectBox | null {
  const top = Math.max(bounds.top + 8, r.top)
  const left = Math.max(bounds.left + 8, r.left)
  const right = Math.min(bounds.right - 8, r.right)
  const bottom = Math.min(bounds.bottom - 8, r.bottom)
  const width = right - left
  const height = bottom - top
  if (width < 24 || height < 24) return null
  return { top, left, width, height, right, bottom }
}

function overlapArea(a: RectBox, b: RectBox): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return x * y
}

export default function Onboarding(): JSX.Element {
  const [targetRect, setTargetRect] = createSignal<RectBox | null>(null)
  const [ovSize, setOvSize] = createSignal<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  })
  const [ovBounds, setOvBounds] = createSignal<RectBox>({
    left: 0,
    top: 0,
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
    right: typeof window !== 'undefined' ? window.innerWidth : 1280,
    bottom: typeof window !== 'undefined' ? window.innerHeight : 800,
  })
  const [cardSize, setCardSize] = createSignal<{ w: number; h: number }>({ w: 360, h: 276 })

  const [goalSnapshot, setGoalSnapshot] = createSignal<{
    hours: number
    label: string
    date: string
  } | null>(null)
  const [goalsTouched, setGoalsTouched] = createSignal(false)

  let overlayEl: HTMLElement | undefined
  let cardEl: HTMLElement | undefined

  const stepIndex = createMemo(() =>
    Math.max(0, Math.min(GUIDE_STEPS.length - 1, app.onboardingStep)),
  )
  const current = createMemo(() => GUIDE_STEPS[stepIndex()]!)

  // Reset per-session snapshots whenever the active tour opens or closes
  createEffect(
    () => ({ done: app.onboardingDone, active: app.onboardingActive }),
    ({ done, active }) => {
      if (done || !active) {
        setTargetRect(null)
        setGoalsTouched(false)
        return
      }
      const s = appStore.getState()
      setGoalsTouched(false)
      setGoalSnapshot({
        hours: s.dailyGoalHours,
        label: s.countdownLabel,
        date: s.customCountdownDate,
      })
    },
  )

  const stepSolved = createMemo(() => {
    const id = current().id
    if (id === 'profile') {
      return app.profile.name.trim().length > 0 && app.profile.examName.trim().length > 0
    }
    if (id === 'syllabus') {
      return app.customCurriculum && app.subjects.length > 0
    }
    if (id === 'goals') {
      if (goalsTouched()) return true
      const snap = goalSnapshot()
      if (!snap) return false
      return (
        app.dailyGoalHours !== snap.hours ||
        app.countdownLabel !== snap.label ||
        app.customCountdownDate !== snap.date
      )
    }
    return true
  })

  function syncOverlayBox(): OverlayMetrics {
    const metrics = readOverlayMetrics(overlayEl)
    setOvSize({ w: metrics.cw, h: metrics.ch })
    setOvBounds(metrics.bounds)
    return metrics
  }

  function measureTarget(selector: string, scrollIntoView = false): boolean {
    const el = document.querySelector(selector) as HTMLElement | null
    if (!el) return false

    const initialRaw = el.getBoundingClientRect()
    if (initialRaw.width === 0 && initialRaw.height === 0) return false

    if (scrollIntoView) {
      const preMetrics = syncOverlayBox()
      const preMapped = toOverlayRect(initialRaw, preMetrics.ov, preMetrics.scaleX, preMetrics.scaleY)
      const isSkillTree = selector === '[data-guide="skill-tree"]'
      const fitsComfortably = preMapped.height <= preMetrics.bounds.height * 0.68
      const isTall = preMapped.height > preMetrics.bounds.height * 0.78

      el.scrollIntoView({
        behavior: appStore.getState().reduceMotion ? 'auto' : 'smooth',
        // Putting Skill Tree near the bottom leaves clear room above it for the coach card
        block: isSkillTree && fitsComfortably ? 'end' : isTall ? 'start' : 'center',
        inline: 'nearest',
      })
    }

    const metrics = syncOverlayBox()
    const updated = toOverlayRect(el.getBoundingClientRect(), metrics.ov, metrics.scaleX, metrics.scaleY)
    const clamped = clampRectToBounds(updated, metrics.bounds)
    setTargetRect(clamped)
    return true
  }

  // Navigate to the step's location only when the active tour opens or step changes
  createEffect(
    () => ({ done: app.onboardingDone, active: app.onboardingActive, idx: stepIndex() }),
    ({ done, active, idx }) => {
      if (done || !active) return
      const step = GUIDE_STEPS[idx]!
      if (appStore.getState().activeTab !== step.tab) {
        appStore.getState().setTab(step.tab)
      }
      if (step.dashboardView && appStore.getState().dashboardView !== step.dashboardView) {
        appStore.getState().setDashboardView(step.dashboardView)
      }
    },
  )

  // Track real rendered dimensions of the coach card so placement never clips
  createEffect(
    () => ({ done: app.onboardingDone, active: app.onboardingActive, idx: stepIndex(), solved: stepSolved() }),
    () => {
      if (!cardEl || typeof ResizeObserver === 'undefined') return
      const updateCardSize = () => {
        if (!cardEl) return
        setCardSize({
          w: cardEl.offsetWidth || 360,
          h: cardEl.offsetHeight || 276,
        })
      }
      queueMicrotask(updateCardSize)
      const ro = new ResizeObserver(updateCardSize)
      ro.observe(cardEl)
      return () => ro.disconnect()
    },
  )

  // Measure and spotlight the real DOM element whenever the matching workspace page or scale changes
  createEffect(
    () => ({
      done: app.onboardingDone,
      active: app.onboardingActive,
      idx: stepIndex(),
      tab: app.activeTab,
      dash: app.dashboardView,
      uiScale: app.uiScale,
      density: app.density,
    }),
    ({ done, active, idx, tab, dash }) => {
      if (done || !active) {
        setTargetRect(null)
        return
      }
      const step = GUIDE_STEPS[idx]!
      if (tab !== step.tab || (step.dashboardView && dash !== step.dashboardView)) {
        setTargetRect(null)
        return
      }

      const selector = step.selector
      let cancelled = false
      let tries = 0
      let scrolledOnce = false
      let rafId = 0
      let pollId = 0
      let ro: ResizeObserver | undefined
      let targetNode: HTMLElement | null = null

      const onTargetInput = () => {
        if (step.id === 'goals') setGoalsTouched(true)
      }

      const onAnimEnd = () => {
        if (!cancelled) measureTarget(selector, false)
      }

      const sync = () => {
        if (cancelled) return
        const found = measureTarget(selector, !scrolledOnce)
        if (found) {
          if (!scrolledOnce) {
            scrolledOnce = true
            targetNode = document.querySelector(selector) as HTMLElement | null
            if (targetNode) {
              if (typeof ResizeObserver !== 'undefined') {
                ro = new ResizeObserver(() => measureTarget(selector, false))
                ro.observe(targetNode)
                const main = document.getElementById('main')
                if (main) ro.observe(main)
              }
              if (step.id === 'goals') {
                targetNode.addEventListener('input', onTargetInput, true)
                targetNode.addEventListener('change', onTargetInput, true)
              }
            }
          }
          return
        }
        if (tries < 30) {
          tries++
          pollId = window.setTimeout(sync, 45)
        }
      }

      // Track through fadeUp enter animations (up to ~600ms) + smooth scroll settlement
      const startTrack = performance.now()
      const trackScrollFrame = () => {
        if (cancelled) return
        measureTarget(selector, false)
        if (performance.now() - startTrack < 1200) {
          rafId = requestAnimationFrame(trackScrollFrame)
        }
      }

      document.addEventListener('animationend', onAnimEnd, true)
      pollId = window.setTimeout(() => {
        sync()
        rafId = requestAnimationFrame(trackScrollFrame)
      }, 50)

      return () => {
        cancelled = true
        window.clearTimeout(pollId)
        cancelAnimationFrame(rafId)
        document.removeEventListener('animationend', onAnimEnd, true)
        ro?.disconnect()
        if (targetNode && step.id === 'goals') {
          targetNode.removeEventListener('input', onTargetInput, true)
          targetNode.removeEventListener('change', onTargetInput, true)
        }
      }
    },
  )

  onSettled(() => {
    let scrollRaf = 0
    const onResize = () => {
      const s = appStore.getState()
      if (!s.onboardingDone && s.onboardingActive) {
        measureTarget(activeGuideSelector(), false)
      }
    }
    const onScroll = () => {
      const s = appStore.getState()
      if (s.onboardingDone || !s.onboardingActive) return
      cancelAnimationFrame(scrollRaf)
      scrollRaf = requestAnimationFrame(() => measureTarget(activeGuideSelector(), false))
    }
    const onKey = (e: KeyboardEvent) => {
      const s = appStore.getState()
      if (e.key === 'Escape' && !s.onboardingDone && s.onboardingActive) {
        finishTour(false)
      }
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(scrollRaf)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('keydown', onKey)
    }
  })

  // Viewport-safe non-overlapping placement in the exact CSS pixel space of overlayEl
  const cardTransformStyle = createMemo(() => {
    const rect = targetRect()
    const { w: width, h: height } = ovSize()
    const bounds = ovBounds()
    const cardW = Math.min(368, width - 24)
    const measuredH = Math.min(cardSize().h, height - 32)
    const pad = 16
    const minTop = Math.max(12, bounds.top + 8)
    const maxBottom = Math.min(height - 12, bounds.bottom - 8)
    const safeBottomTop = Math.max(minTop, maxBottom - measuredH)

    const clampX = (x: number) => Math.max(12, Math.min(width - cardW - 12, x))
    const clampY = (y: number) => Math.max(minTop, Math.min(safeBottomTop, y))

    if (!rect) {
      const x = clampX(width - cardW - 20)
      const y = clampY(safeBottomTop)
      return `width: ${cardW}px; transform: translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0);`
    }

    if (width < 768) {
      const targetCenter = (rect.top + rect.bottom) / 2
      const boundsCenter = (minTop + maxBottom) / 2
      const x = clampX((width - cardW) / 2)
      const y = targetCenter > boundsCenter ? minTop : safeBottomTop
      return `width: ${cardW}px; transform: translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0);`
    }

    const candidates: RectBox[] = []
    const pushCandidate = (x: number, y: number) => {
      const cx = clampX(x)
      const cy = clampY(y)
      candidates.push({
        left: cx,
        top: cy,
        width: cardW,
        height: measuredH,
        right: cx + cardW,
        bottom: cy + measuredH,
      })
    }

    // 1. Right of spotlight
    if (rect.right + pad + cardW <= width - 12) {
      pushCandidate(rect.right + pad, rect.top)
    }
    // 2. Left of spotlight
    if (rect.left - pad - cardW >= Math.max(12, bounds.left)) {
      pushCandidate(rect.left - pad - cardW, rect.top)
    }
    // 3. Below spotlight
    if (rect.bottom + pad + measuredH <= maxBottom) {
      pushCandidate(rect.right - cardW, rect.bottom + pad)
    }
    // 4. Above spotlight
    if (rect.top - pad - measuredH >= minTop) {
      pushCandidate(rect.right - cardW, rect.top - pad - measuredH)
    }

    // Fallback when target fills most of the frame: pick least-overlapping corner
    if (candidates.length === 0) {
      pushCandidate(width - cardW - 20, minTop)
      pushCandidate(width - cardW - 20, safeBottomTop)
      pushCandidate(Math.max(16, bounds.left + 12), minTop)
      pushCandidate(Math.max(16, bounds.left + 12), safeBottomTop)
    }

    let best = candidates[0]!
    let bestScore = overlapArea(best, rect)
    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i]!
      const score = overlapArea(c, rect)
      if (score < bestScore) {
        best = c
        bestScore = score
      }
    }

    return `width: ${cardW}px; transform: translate3d(${Math.round(best.left)}px, ${Math.round(best.top)}px, 0);`
  })

  function goToStep(idx: number) {
    playActionTick(appStore.getState().soundEnabled)
    setTargetRect(null)
    appStore.getState().openOnboarding(Math.max(0, Math.min(GUIDE_STEPS.length - 1, idx)))
  }

  function finishTour(completed: boolean) {
    const sound = appStore.getState().soundEnabled
    if (completed) {
      playQuestClaimChime(sound)
      toast('Workspace ready', {
        description: 'You can update your profile, syllabus, or goals anytime.',
      })
    } else {
      playActionTick(sound)
    }
    appStore.getState().finishOnboarding()
  }

  function handleNext() {
    const idx = untrack(() => stepIndex())
    if (idx < GUIDE_STEPS.length - 1) {
      goToStep(idx + 1)
    } else {
      finishTour(true)
    }
  }

  function focusHighlightedArea() {
    playActionTick(appStore.getState().soundEnabled)
    const step = untrack(() => current())
    if (appStore.getState().activeTab !== step.tab) {
      appStore.getState().setTab(step.tab)
    }
    if (step.dashboardView && appStore.getState().dashboardView !== step.dashboardView) {
      appStore.getState().setDashboardView(step.dashboardView)
    }
    window.setTimeout(() => {
      const el = document.querySelector(step.selector) as HTMLElement | null
      if (!el) return
      measureTarget(step.selector, true)
      const firstInput = (el.querySelector('input, textarea') ??
        el.querySelector('button')) as HTMLElement | null
      firstInput?.focus({ preventScroll: true })
      window.setTimeout(() => measureTarget(step.selector, false), 420)
    }, 60)
  }

  return (
    <Show when={!app.onboardingDone}>
      <Show
        when={app.onboardingActive}
        fallback={
          /* Non-blocking first-launch welcome card anchored on Home — zero forced redirect */
          <aside
            role="region"
            aria-label="Workspace setup guide"
            class="pointer-events-auto fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-[65] w-[min(340px,calc(100vw-2rem))] glass-strong rounded-2xl elev-3 border border-white/15 p-4 animate-[fadeUp_0.22s_ease_both]"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="grid place-items-center size-9 rounded-xl bg-primary text-primary-foreground shrink-0">
                  <Sparkles class="size-4" aria-hidden="true" />
                </div>
                <div class="min-w-0">
                  <p class="text-[11.5px] font-medium text-muted-foreground tabular-nums">
                    Quick setup · 4 steps
                  </p>
                  <h3 class="text-sm font-semibold tracking-tight text-foreground">
                    Personalize your workspace
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => finishTour(false)}
                aria-label="Dismiss setup prompt"
                class="grid place-items-center size-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors shrink-0"
              >
                <X class="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <p class="text-[12.5px] text-foreground/85 leading-relaxed mt-2.5">
              Set your exam goal, subjects, and daily study target right inside the live workspace.
            </p>

            <div class="flex items-center justify-between gap-2 mt-3.5 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => finishTour(false)}
                class="min-h-10 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
              >
                Skip for now
              </button>
              <button
                type="button"
                onClick={() => {
                  playActionTick(appStore.getState().soundEnabled)
                  appStore.getState().openOnboarding(0)
                }}
                class="min-h-10 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <span>Start 4-step tour</span>
                <ArrowRight class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </aside>
        }
      >
        {/* Non-blocking spotlight overlay: dims surroundings while keeping target 100% interactive */}
        <div
          ref={(el) => {
            overlayEl = el
            queueMicrotask(() => syncOverlayBox())
          }}
          class="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
          aria-hidden="true"
        >
          <Show
            when={targetRect()}
            fallback={<div class="absolute inset-0 bg-black/45 transition-opacity duration-200" />}
          >
            {(r) => (
              <div
                class="absolute rounded-[22px]"
                style={`top: ${Math.round(r().top - 6)}px; left: ${Math.round(r().left - 6)}px; width: ${Math.round(r().width + 12)}px; height: ${Math.round(r().height + 12)}px; box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.54), 0 0 28px rgba(255, 255, 255, 0.14); border: 2px solid var(--tint-signal);`}
              />
            )}
          </Show>
        </div>

        {/* Floating interactive coach-mark card (compositor transform positioning) */}
        <aside
          ref={(el) => {
            cardEl = el
            queueMicrotask(() => {
              if (cardEl) {
                setCardSize({ w: cardEl.offsetWidth || 360, h: cardEl.offsetHeight || 276 })
              }
            })
          }}
          role="dialog"
          aria-label={current().title}
          style={cardTransformStyle()}
          class="pointer-events-auto fixed top-0 left-0 z-[65] max-h-[calc(100dvh-24px)] overflow-y-auto glass-strong rounded-2xl elev-3 border border-white/15 p-4 sm:p-5 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2.5 min-w-0">
              <Show when={current().icon} keyed>
                {(StepIcon) => (
                  <div class="grid place-items-center size-9 rounded-xl bg-primary text-primary-foreground shrink-0">
                    <StepIcon class="size-4" aria-hidden="true" />
                  </div>
                )}
              </Show>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap text-[11.5px] font-medium tabular-nums">
                  <span class="text-muted-foreground">{current().label}</span>
                  <span class="text-muted-foreground/60" aria-hidden="true">
                    ·
                  </span>
                  <Show
                    when={stepSolved()}
                    fallback={
                      <span class="inline-flex items-center gap-1 text-muted-foreground">
                        <CircleDot class="size-3" aria-hidden="true" />
                        Try it here
                      </span>
                    }
                  >
                    <span class="inline-flex items-center gap-1 text-primary">
                      <CheckCircle2 class="size-3" aria-hidden="true" />
                      Solved
                    </span>
                  </Show>
                </div>
                <h3 class="text-sm font-semibold tracking-tight text-foreground mt-0.5 text-balance">
                  {current().title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => finishTour(false)}
              aria-label="Close setup guide"
              class="grid place-items-center size-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors shrink-0"
            >
              <X class="size-3.5" aria-hidden="true" />
            </button>
          </div>

          <p class="text-[12.5px] text-foreground/90 leading-relaxed mt-3">
            {current().instruction}
          </p>
          <p class="text-[11.5px] text-muted-foreground mt-1.5 leading-relaxed">
            {current().hint}
          </p>

          <div class="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={focusHighlightedArea}
              class="min-h-9 inline-flex items-center gap-1.5 text-[12px] font-medium text-primary hover:underline whitespace-nowrap"
            >
              <BookOpenCheck class="size-3.5" aria-hidden="true" />
              <span>Focus highlighted area</span>
            </button>

            <div class="flex items-center gap-1.5">
              <For each={GUIDE_STEPS}>
                {(st, idx) => (
                  <button
                    type="button"
                    onClick={() => goToStep(idx())}
                    aria-label={`Jump to ${st.title}`}
                    class={cn(
                      'h-2 rounded-full transition-all',
                      idx() === stepIndex() ? 'w-5 bg-primary' : 'w-2 bg-white/20 hover:bg-white/40',
                    )}
                  />
                )}
              </For>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 mt-3.5 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => finishTour(false)}
              class="min-h-10 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
            >
              Skip tour
            </button>

            <div class="flex items-center gap-1.5">
              <Show when={stepIndex() > 0}>
                <button
                  type="button"
                  onClick={() => goToStep(stepIndex() - 1)}
                  class="min-h-10 rounded-full px-3.5 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  Back
                </button>
              </Show>
              <button
                type="button"
                onClick={handleNext}
                class="min-h-10 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <span>{stepIndex() < GUIDE_STEPS.length - 1 ? 'Next clue' : 'Finish'}</span>
                <ArrowRight class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </aside>
      </Show>
    </Show>
  )
}
