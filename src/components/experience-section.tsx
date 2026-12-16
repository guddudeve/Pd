// ExperienceSection — infinite XP progression overview, rolling milestone
// ladder, and repeatable XP earning channels (replaces finite achievement archive).
import { createMemo, For, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import {
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCheck,
  Crown,
  Flame,
  Milestone,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  Zap,
} from '@/components/icons'
import type { LucideIconProps } from '@/components/icons'
import type { Component } from 'solid-js'
import { GlassCard, ProgressRing } from '@/components/ui'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import {
  buildExperienceLadder,
  buildExperienceStreams,
  computePlayerLevel,
} from '@/domain/game-progression'
import { playActionTick } from '@/lib/sound'
import { cn } from '@/lib/utils'

type IconComponent = Component<LucideIconProps>

const STREAM_ICONS: Record<string, IconComponent> = {
  'xp-focus': Timer,
  'xp-lessons': BookOpen,
  'xp-tests': ClipboardCheck,
  'xp-quests': Target,
}

export default function ExperienceSection(): JSX.Element {
  const levelInfo = createMemo(() => computePlayerLevel(app.points, app.streak))
  const ladder = createMemo(() => buildExperienceLadder(app.points, 6))
  const streams = createMemo(() => buildExperienceStreams(levelInfo().streakMultiplier))

  return (
    <section
      id="experience"
      aria-label="Infinite Experience"
      class="flex flex-col gap-4"
    >
      {/* Header Summary */}
      <GlassCard class="p-4 sm:p-5">
        <div class="flex items-center justify-between flex-wrap gap-4">
          <div class="min-w-0">
            <h3 class="text-sm font-semibold flex items-center gap-2 text-foreground">
              <Zap class="size-4 text-primary shrink-0" aria-hidden="true" />
              <span>Infinite Experience</span>
              <span class="font-normal text-muted-foreground">· Level {levelInfo().level} {levelInfo().rankTitle}</span>
            </h3>
            <p class="text-[12.5px] text-muted-foreground mt-1 tabular-nums">
              {levelInfo().totalXp.toLocaleString()} total XP
              <Show when={app.pointsToday > 0}>
                <span> · +{app.pointsToday.toLocaleString()} XP earned today</span>
              </Show>
              <span> · {levelInfo().xpIntoLevel} / {levelInfo().xpForNextLevel} XP to Level {levelInfo().level + 1}</span>
            </p>
          </div>

          <div class="flex items-center gap-4 shrink-0">
            <div class="hidden sm:flex flex-col items-end text-[12px] tabular-nums">
              <span class="flex items-center gap-1 font-medium text-foreground">
                <Flame class="size-3.5 text-primary shrink-0" aria-hidden="true" />
                {levelInfo().streakMultiplier}x XP Multiplier
              </span>
              <span class="text-muted-foreground">
                Next rank: {levelInfo().nextRankTitle} (Lv. {levelInfo().nextRankLevel})
              </span>
            </div>

            <ProgressRing
              value={levelInfo().progressPct / 100}
              size={52}
              stroke={5}
              valueClass="text-primary"
              glow
            >
              <span class="text-[11.5px] font-semibold tabular-nums">Lv.{levelInfo().level}</span>
            </ProgressRing>
          </div>
        </div>
      </GlassCard>

      {/* Rolling Infinite Ladder + Repeatable XP Channels */}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Rolling Infinite XP Ladder */}
        <GlassCard class="lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <Milestone class="size-4 text-primary shrink-0" aria-hidden="true" />
              <h4 class="text-sm font-semibold tracking-tight text-foreground">Endless XP Ladder</h4>
            </div>
            <span class="text-[12px] text-muted-foreground tabular-nums">
              {ladder().xpToNext.toLocaleString()} XP to {ladder().nextMilestone.toLocaleString()}
            </span>
          </div>

          <div class="flex flex-col gap-2">
            <div class="flex items-center justify-between text-[12px] text-muted-foreground tabular-nums">
              <span>{ladder().prevMilestone.toLocaleString()} XP</span>
              <span class="font-medium text-foreground">{ladder().progressPct}%</span>
              <span>{ladder().nextMilestone.toLocaleString()} XP</span>
            </div>
            <div
              class="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ladder().progressPct}
              aria-label="Progress toward next XP milestone"
            >
              <div
                class="h-full rounded-full transition-[width] duration-500"
                style={`width: ${ladder().progressPct}%; background: var(--tint-signal)`}
              ></div>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-1">
            <For each={ladder().rungs}>
              {(rung) => {
                const cleared = () => app.points >= rung
                const isNext = () => ladder().nextMilestone === rung
                return (
                  <div
                    class={cn(
                      'rounded-xl px-3 py-2.5 border transition-colors flex flex-col gap-1 tabular-nums',
                      cleared()
                        ? 'bg-white/[0.1] border-white/25 text-foreground'
                        : isNext()
                          ? 'bg-white/[0.05] border-white/30 text-foreground'
                          : 'bg-white/[0.02] border-border text-muted-foreground',
                    )}
                  >
                    <div class="flex items-center justify-between gap-1 text-[11px]">
                      <span>{cleared() ? 'Cleared' : isNext() ? 'Next' : 'Ahead'}</span>
                      <Show when={cleared()}>
                        <Check class="size-3 text-primary shrink-0" aria-hidden="true" />
                      </Show>
                    </div>
                    <span class="text-[13px] font-semibold">
                      {rung.toLocaleString()} XP
                    </span>
                  </div>
                )
              }}
            </For>
          </div>

          <p class="text-[12px] text-muted-foreground leading-relaxed border-t border-white/[0.06] pt-3">
            No ceiling — every cleared rung shifts the horizon higher so every study minute counts.
          </p>
        </GlassCard>

        {/* Repeatable XP Earn Channels */}
        <GlassCard class="lg:col-span-7 p-4 sm:p-5 flex flex-col gap-3.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <TrendingUp class="size-4 text-primary shrink-0" aria-hidden="true" />
              <h4 class="text-sm font-semibold tracking-tight text-foreground">Infinite XP Sources</h4>
            </div>
            <span class="text-[12px] text-muted-foreground tabular-nums">
              {levelInfo().streakMultiplier}x streak boost active
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <For each={streams()}>
              {(stream) => {
                const Icon = STREAM_ICONS[stream.id] ?? Sparkles
                return (
                  <div class="rounded-xl surface-well p-3.5 flex flex-col justify-between gap-3">
                    <div class="flex items-start justify-between gap-2.5">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <span class="grid place-items-center size-8 rounded-lg bg-white/[0.07] text-primary shrink-0">
                          <Icon class="size-4" aria-hidden="true" />
                        </span>
                        <div class="min-w-0">
                          <p class="text-[13px] font-semibold text-foreground truncate">{stream.title}</p>
                          <p class="text-[12px] font-medium text-primary tabular-nums">{stream.rateLabel}</p>
                        </div>
                      </div>
                    </div>

                    <p class="text-[12px] text-muted-foreground leading-relaxed">
                      {stream.subtitle}
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        playActionTick(app.soundEnabled)
                        if (stream.route === 'home') {
                          appStore.getState().setDashboardView('quest')
                        }
                        appStore.getState().setTab(stream.route)
                      }}
                      class="self-start flex items-center gap-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors whitespace-nowrap"
                    >
                      <span>{stream.actionLabel}</span>
                      <ArrowRight class="size-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                )
              }}
            </For>
          </div>
        </GlassCard>
      </div>
    </section>
  )
}
