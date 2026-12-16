// Tactile XP celebration overlay: floating +XP bursts and focal Level-Up /
// Milestone banners mounted once at the root Layout.
import { createSignal, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { Portal } from '@solidjs/web'
import { Crown, Milestone, X, Zap } from '@/components/icons'

export interface XpBurstInput {
  amount: number
  source: string
  levelUp?: { level: number; rankTitle: string }
  milestone?: number
}

interface XpBurstItem {
  id: number
  amount: number
  source: string
}

interface CelebrationBanner {
  id: number
  kind: 'level' | 'milestone'
  title: string
  subtitle: string
}

const [bursts, setBursts] = createSignal<XpBurstItem[]>([], { ownedWrite: true })
const [banner, setBanner] = createSignal<CelebrationBanner | null>(null, { ownedWrite: true })

let nextBurstId = 1
let bannerTimer: number | undefined

export function triggerXpBurst(input: XpBurstInput): void {
  if (typeof window === 'undefined') return
  const amount = Math.max(1, Math.round(input.amount))
  const id = nextBurstId++
  setBursts((prev) => [...prev.slice(-2), { id, amount, source: input.source }])
  window.setTimeout(() => {
    setBursts((prev) => prev.filter((item) => item.id !== id))
  }, 1900)

  if (input.levelUp) {
    const bannerId = nextBurstId++
    setBanner({
      id: bannerId,
      kind: 'level',
      title: `Level ${input.levelUp.level} · ${input.levelUp.rankTitle}`,
      subtitle: 'Rank progression unlocked — your infinite XP curve continues.',
    })
    window.clearTimeout(bannerTimer)
    bannerTimer = window.setTimeout(() => {
      setBanner((curr) => (curr?.id === bannerId ? null : curr))
    }, 4200)
  } else if (input.milestone) {
    const bannerId = nextBurstId++
    setBanner({
      id: bannerId,
      kind: 'milestone',
      title: `${input.milestone.toLocaleString()} XP Milestone`,
      subtitle: 'Milestone cleared on your infinite XP ladder.',
    })
    window.clearTimeout(bannerTimer)
    bannerTimer = window.setTimeout(() => {
      setBanner((curr) => (curr?.id === bannerId ? null : curr))
    }, 3800)
  }
}

export function XpCelebrationLayer(): JSX.Element {
  return (
    <Portal mount={document.body}>
      <div
        class="fixed top-14 left-1/2 -translate-x-1/2 z-[9990] flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-md"
        aria-live="polite"
        aria-atomic="false"
      >
        <For each={bursts()} keyed={(b) => b.id}>
          {(b) => (
            <div class="glass-focal rounded-xl px-3.5 py-2 flex items-center gap-2 text-[13px] animate-[xpBurstFloat_1.85s_cubic-bezier(0.16,1,0.3,1)_forwards]">
              <Zap class="size-4 text-primary shrink-0" aria-hidden="true" />
              <span class="font-semibold text-foreground tabular-nums">
                +{b().amount.toLocaleString()} XP
              </span>
              <span aria-hidden="true" class="text-white/25">·</span>
              <span class="text-[12.5px] text-muted-foreground truncate max-w-[220px]">
                {b().source}
              </span>
            </div>
          )}
        </For>

        <Show when={banner()} keyed>
          {(b) => (
            <div class="pointer-events-auto glass-focal rounded-2xl px-4 py-3 flex items-center gap-3 w-full animate-[xpBannerEnter_0.28s_cubic-bezier(0.16,1,0.3,1)_both]">
              <span class="grid place-items-center size-9 rounded-xl bg-white/[0.08] text-primary shrink-0">
                <Show
                  when={b.kind === 'level'}
                  fallback={<Milestone class="size-4.5" aria-hidden="true" />}
                >
                  <Crown class="size-4.5" aria-hidden="true" />
                </Show>
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-[13.5px] font-semibold text-foreground truncate">{b.title}</p>
                <p class="text-[12px] text-muted-foreground truncate">{b.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss celebration"
                class="grid place-items-center size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors shrink-0"
              >
                <X class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </Show>
      </div>
    </Portal>
  )
}
