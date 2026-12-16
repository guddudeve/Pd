// ExperienceHub — dedicated infinite XP & level progression view inside
// Dashboard, replacing finite achievements with continuous levels, infinite
// Ascendant rank tiers, XP channels, and recent XP activity ledger.
import { createMemo, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import { buildUpcomingRanks, computePlayerLevel } from '@/domain/game-progression'
import ExperienceSection from '@/components/experience-section'
import { GlassCard, ProgressRing } from '@/components/ui'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'
import { CheckCircle2, ChevronRight, Crown, Flame, Sparkles, TrendingUp, Zap } from '@/components/icons'

function formatTimeAgo(minutesAgo: number): string {
  if (minutesAgo <= 0) return 'Just now'
  if (minutesAgo < 60) return `${minutesAgo}m ago`
  return `${Math.floor(minutesAgo / 60)}h ago`
}

export default function ExperienceHub(): JSX.Element {
  const levelInfo = createMemo(() => computePlayerLevel(app.points, app.streak))
  const rankTiers = createMemo(() => buildUpcomingRanks(levelInfo().level, 6))
  const xpRemainingToNextLevel = createMemo(() =>
    Math.max(0, levelInfo().xpForNextLevel - levelInfo().xpIntoLevel),
  )

  return (
    <div class="flex flex-col gap-5">
      {/* Infinite Rank & Level Progression Hero */}
      <GlassCard focal class="p-5 sm:p-6 flex flex-col gap-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-4 min-w-0">
            <ProgressRing
              value={levelInfo().progressPct / 100}
              size={68}
              stroke={6}
              valueClass="text-primary"
              glow
            >
              <div class="text-center leading-tight">
                <span class="block text-sm font-semibold tabular-nums">{levelInfo().level}</span>
                <span class="block text-[10px] uppercase tracking-wider text-muted-foreground">Lvl</span>
              </div>
            </ProgressRing>

            <div class="min-w-0">
              <p class="text-[12px] text-muted-foreground flex items-center gap-1.5">
                <Crown class="size-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>Infinite Progression Standing</span>
              </p>
              <h2 class="font-heading text-xl sm:text-2xl font-semibold tracking-tight text-foreground truncate">
                Level {levelInfo().level} · {levelInfo().rankTitle}
              </h2>
              <p class="text-[12.5px] text-muted-foreground tabular-nums mt-0.5">
                {xpRemainingToNextLevel().toLocaleString()} XP to Level {levelInfo().level + 1} · Next rank: {levelInfo().nextRankTitle} at Lv. {levelInfo().nextRankLevel}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-4 flex-wrap text-[13px] tabular-nums">
            <div class="flex items-center gap-1.5">
              <Zap class="size-4 text-primary shrink-0" aria-hidden="true" />
              <span class="font-semibold text-foreground">{levelInfo().totalXp.toLocaleString()} XP</span>
            </div>
            <span aria-hidden="true" class="text-white/20">·</span>
            <div class="flex items-center gap-1.5">
              <Flame class="size-4 text-primary shrink-0" aria-hidden="true" />
              <span class="font-semibold text-foreground">{levelInfo().streakMultiplier}x Streak Multiplier</span>
            </div>
            <Show when={app.pointsToday > 0}>
              <span aria-hidden="true" class="text-white/20">·</span>
              <div class="flex items-center gap-1.5 text-primary font-medium">
                <TrendingUp class="size-4 shrink-0" aria-hidden="true" />
                <span>+{app.pointsToday.toLocaleString()} XP today</span>
              </div>
            </Show>
          </div>
        </div>

        {/* Dynamic Infinite Rank Horizon */}
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          <For each={rankTiers()}>
            {(tier) => (
              <div
                class={cn(
                  'rounded-xl p-3 flex flex-col gap-1.5 ring-1 transition-colors',
                  tier.isCurrent
                    ? 'bg-white/[0.1] ring-white/30'
                    : tier.unlocked
                      ? 'bg-white/[0.05] ring-white/15'
                      : 'bg-white/[0.02] ring-white/[0.06] opacity-70',
                )}
              >
                <div class="flex items-center justify-between gap-1">
                  <span class="text-[11px] font-medium text-muted-foreground tabular-nums">
                    Lv. {tier.level}+
                  </span>
                  <Show when={tier.unlocked}>
                    <CheckCircle2 class="size-3.5 text-primary shrink-0" aria-hidden="true" />
                  </Show>
                </div>
                <p class="text-[13px] font-semibold text-foreground truncate">{tier.title}</p>
                <p class="text-[11px] text-muted-foreground tabular-nums">
                  {tier.xpRequired.toLocaleString()} XP
                </p>
              </div>
            )}
          </For>
        </div>
      </GlassCard>

      {/* Endless XP Ladder + Repeatable Channels */}
      <ExperienceSection />

      {/* Recent XP Activity Ledger */}
      <GlassCard class="p-4 sm:p-5 flex flex-col gap-3.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Sparkles class="size-4 text-primary shrink-0" aria-hidden="true" />
            <h3 class="text-sm font-semibold tracking-tight text-foreground">Recent XP Log</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              playActionTick(app.soundEnabled)
              appStore.getState().setDashboardView('quest')
            }}
            class="text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 whitespace-nowrap"
          >
            Back to Quest Hub <ChevronRight class="size-3.5" aria-hidden="true" />
          </button>
        </div>

        <Show
          when={app.activity.length > 0}
          fallback={
            <p class="text-[13px] text-muted-foreground py-2">
              Complete a focus sprint, lesson, daily quest, or practice test to earn XP here.
            </p>
          }
        >
          <div class="divide-y divide-white/[0.06]">
            <For each={app.activity.slice(0, 8)} keyed={(item) => item.id}>
              {(item) => (
                <div class="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                  <span class="text-[13px] text-foreground/90 truncate">{item().label}</span>
                  <span class="text-[12px] text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                    {formatTimeAgo(item().minutesAgo)}
                  </span>
                </div>
              )}
            </For>
          </div>
        </Show>
      </GlassCard>
    </div>
  )
}
