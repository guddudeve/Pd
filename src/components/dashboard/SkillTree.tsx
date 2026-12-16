// SkillTree — interactive branching mastery graph + live node inspector.
// Uses reactive store reads over subjects, chapters, videos, and videoProgress
// so completing a lesson immediately unlocks downstream nodes and lights up
// dependency paths.
import { createEffect, createMemo, createSignal, For, Show, untrack } from 'solid-js'
import type { Component } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { app, derived } from '@/state/store.solid'
import { appStore } from '@/state/store'
import type { SubjectId } from '@/data/content/content-types'
import {
  buildChapterSkillGraph,
  SKILL_STAGE_LABELS,
  type ChapterSkillNode,
  type SkillNodeStatus,
} from '@/domain/game-progression'
import { ensureCatalog, selectCourse, selectLecture } from '@/services/learning/learning.service.solid'
import { GlassCard } from '@/components/ui'
import { playActionTick } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import {
  ArrowRight,
  Atom,
  BookOpen,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  Cpu,
  Dna,
  FlaskConical,
  ListChecks,
  Lock,
  Play,
  PlayCircle,
  Sigma,
  Zap,
} from '@/components/icons'
import type { LucideIconProps } from '@/components/icons'

type IconComponent = Component<LucideIconProps>
type TreeFilter = 'all' | 'ready' | 'mastered' | 'locked'

const TREE_FILTERS: { id: TreeFilter; label: string }[] = [
  { id: 'all', label: 'All Nodes' },
  { id: 'ready', label: 'Ready & Active' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'locked', label: 'Locked' },
]

const SUBJECT_ICONS: Record<SubjectId, IconComponent> = {
  physics: Atom,
  chemistry: FlaskConical,
  maths: Sigma,
  biology: Dna,
  cs: Cpu,
  english: BookOpen,
}

const STATUS_META: Record<
  SkillNodeStatus,
  { label: string; badgeClass: string; icon: IconComponent }
> = {
  mastered: {
    label: 'Mastered',
    badgeClass: 'text-foreground',
    icon: CheckCircle2,
  },
  active: {
    label: 'In Progress',
    badgeClass: 'text-primary',
    icon: PlayCircle,
  },
  unlocked: {
    label: 'Unlocked',
    badgeClass: 'text-foreground/85',
    icon: CircleDot,
  },
  locked: {
    label: 'Locked',
    badgeClass: 'text-muted-foreground',
    icon: Lock,
  },
}

function edgePath(fromCol: number, fromRow: number, toCol: number, toRow: number): string {
  const x1 = fromCol * 250 + 125
  const y1 = fromRow * 120 + 60
  const x2 = toCol * 250 + 125
  const y2 = toRow * 120 + 60
  const dx = (x2 - x1) * 0.5
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

export default function SkillTree(props?: { horizontal?: boolean }): JSX.Element {
  const [selectedSubject, setSelectedSubject] = createSignal<SubjectId>(
    untrack(() => app.subjects[0]?.id ?? 'physics'),
  )
  const [selectedChapterId, setSelectedChapterId] = createSignal<string | null>(null)
  const [hoveredChapterId, setHoveredChapterId] = createSignal<string | null>(null)
  const [statusFilter, setStatusFilter] = createSignal<TreeFilter>('all')
  const [focusedStage, setFocusedStage] = createSignal<number | null>(null)

  const subjects = createMemo(() => app.subjects)

  createEffect(
    () => app.subjects,
    (list) => {
      const current = untrack(() => selectedSubject())
      if (list.length > 0 && !list.some((s) => s.id === current)) {
        setSelectedSubject(list[0]!.id)
        setSelectedChapterId(null)
      }
    },
  )

  const graph = createMemo(() => {
    const vp = app.videoProgress
    const subId = selectedSubject()
    const chs = app.chapters
    const vids = app.videos
    return buildChapterSkillGraph(subId, chs, vids, vp)
  })

  // Auto-select the active (or first unlocked) node when switching subjects or on load
  createEffect(
    () => ({ sub: selectedSubject(), nodes: graph().nodes }),
    ({ nodes }) => {
      if (!nodes.length) return
      const current = untrack(() => selectedChapterId())
      if (current && nodes.some((n) => n.chapterId === current)) return
      const preferred =
        nodes.find((n) => n.status === 'active') ??
        nodes.find((n) => n.status === 'unlocked') ??
        nodes[0]
      if (preferred) setSelectedChapterId(preferred.chapterId)
    },
  )

  const selectedNode = createMemo<ChapterSkillNode | null>(() => {
    const nodes = graph().nodes
    return nodes.find((n) => n.chapterId === selectedChapterId()) ?? nodes[0] ?? null
  })

  const spotlightId = createMemo(
    () => hoveredChapterId() ?? selectedNode()?.chapterId ?? null,
  )

  const connectedNodeIds = createMemo(() => {
    const targetId = spotlightId()
    const ids = new Set<string>()
    if (!targetId) return ids
    ids.add(targetId)
    for (const edge of graph().edges) {
      if (edge.fromId === targetId) ids.add(edge.toId)
      if (edge.toId === targetId) ids.add(edge.fromId)
    }
    return ids
  })

  const hasActiveFilter = createMemo(
    () => statusFilter() !== 'all' || focusedStage() !== null,
  )

  function nodeMatchesFilter(node: ChapterSkillNode): boolean {
    const stage = focusedStage()
    if (stage !== null && node.stageIndex !== stage) return false
    const filter = statusFilter()
    if (filter === 'ready') return node.status === 'active' || node.status === 'unlocked'
    if (filter === 'mastered') return node.status === 'mastered'
    if (filter === 'locked') return node.status === 'locked'
    return true
  }

  const masteredCount = createMemo(
    () => graph().nodes.filter((n) => n.status === 'mastered').length,
  )
  const readyCount = createMemo(
    () => graph().nodes.filter((n) => n.status === 'active' || n.status === 'unlocked').length,
  )

  const subjectCompletionPct = createMemo(() => {
    const pct = derived.subjectProgress[selectedSubject()] ?? 0
    return Math.round(pct * 100)
  })

  function pickSubject(id: SubjectId): void {
    if (id === selectedSubject()) return
    playActionTick(app.soundEnabled)
    setSelectedSubject(id)
    setSelectedChapterId(null)
    setHoveredChapterId(null)
  }

  function pickNode(node: ChapterSkillNode): void {
    playActionTick(app.soundEnabled)
    setSelectedChapterId(node.chapterId)
  }

  function jumpToChapter(chapterId: string): void {
    playActionTick(app.soundEnabled)
    setStatusFilter('all')
    setFocusedStage(null)
    setSelectedChapterId(chapterId)
  }

  function toggleStageFocus(idx: number): void {
    playActionTick(app.soundEnabled)
    setFocusedStage((prev) => (prev === idx ? null : idx))
  }

  function clearFilters(): void {
    playActionTick(app.soundEnabled)
    setStatusFilter('all')
    setFocusedStage(null)
  }

  async function openInLearning(videoId?: string | null): Promise<void> {
    playActionTick(app.soundEnabled)
    await ensureCatalog('delta-local')
    const targetVideo = videoId ?? selectedNode()?.nextVideoId
    if (targetVideo) {
      selectLecture('delta-local', targetVideo)
    } else {
      selectCourse('delta-local', selectedSubject())
    }
    app.setTab('learning')
  }

  function watchInTheater(videoId: string): void {
    playActionTick(app.soundEnabled)
    appStore.getState().openTheater(videoId)
  }

  function completeLessonQuick(videoId: string, title: string, alreadyCompleted: boolean): void {
    if (alreadyCompleted) {
      watchInTheater(videoId)
      return
    }
    appStore.getState().markVideoComplete(videoId)
    toast('Skill node advanced', {
      description: `Completed "${title}"`,
    })
  }

  return (
    <GlassCard class={cn('flex flex-col', props?.horizontal ? 'p-4 sm:p-5 gap-3.5 h-full max-h-full overflow-hidden' : 'p-5 sm:p-6 gap-5')}>
      {/* Header + Subject Track Tabs */}
      <div class="flex flex-col gap-3.5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold tracking-tight text-foreground">
              Interactive Skill Tree
            </h3>
            <p class="text-[13px] text-muted-foreground mt-0.5 tabular-nums">
              {masteredCount()} of {graph().nodes.length} chapters mastered ·{' '}
              {readyCount()} ready · {subjectCompletionPct()}% track completion
            </p>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            {/* Node Status Spotlight Filter */}
            <div
              class="inline-flex items-center gap-0.5 rounded-lg surface-well p-1"
              role="group"
              aria-label="Filter skill nodes"
            >
              <For each={TREE_FILTERS}>
                {(item) => {
                  const active = () => statusFilter() === item.id
                  return (
                    <button
                      type="button"
                      aria-pressed={active() ? 'true' : 'false'}
                      onClick={() => {
                        playActionTick(app.soundEnabled)
                        setStatusFilter(item.id)
                      }}
                      class={cn(
                        'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0',
                        active()
                          ? 'bg-white/[0.11] text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {item.label}
                    </button>
                  )
                }}
              </For>
            </div>

            <button
              type="button"
              onClick={() => {
                playActionTick(app.soundEnabled)
                app.setTab('syllabus')
              }}
              class="flex items-center gap-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-3.5 py-2 text-[12.5px] font-medium text-foreground transition-colors whitespace-nowrap shrink-0"
            >
              <ListChecks class="size-3.5" aria-hidden="true" />
              <span>Full Syllabus</span>
            </button>
          </div>
        </div>

        {/* Subject Track Segmented Switcher */}
        <div
          class="flex items-center gap-1.5 overflow-x-auto scroll-none pb-0.5"
          role="tablist"
          aria-label="Subject skill tracks"
        >
          <For each={subjects()}>
            {(sub) => {
              const Icon = untrack(() => SUBJECT_ICONS[sub.id] ?? BookOpen)
              const active = () => selectedSubject() === sub.id
              const pct = () => Math.round((derived.subjectProgress[sub.id] ?? 0) * 100)
              return (
                <button
                  type="button"
                  role="tab"
                  aria-selected={active() ? 'true' : 'false'}
                  onClick={() => pickSubject(sub.id)}
                  class={cn(
                    'flex items-center gap-2 rounded-lg px-3.5 py-2 text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0',
                    active()
                      ? 'elev-1 font-semibold'
                      : 'surface-well text-muted-foreground hover:bg-white/[0.08] hover:text-foreground',
                  )}
                  style={
                    active()
                      ? 'background: var(--tint-signal); color: var(--tint-signal-foreground)'
                      : undefined
                  }
                >
                  <Icon class="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{sub.name}</span>
                  <span
                    class={cn(
                      'tabular-nums text-[11.5px]',
                      active() ? 'opacity-80' : 'text-muted-foreground',
                    )}
                  >
                    {pct()}%
                  </span>
                </button>
              )
            }}
          </For>
        </div>
      </div>

      {/* Two-Zone Skill Graph + Live Node Inspector */}
      <div
        class={cn(
          'grid grid-cols-1 gap-4 items-stretch',
          props?.horizontal ? 'lg:grid-cols-12 flex-1 min-h-0' : 'xl:grid-cols-12 gap-5',
        )}
      >
        {/* Left/Main Zone: 4-Stage Branching Tree Canvas */}
        <div
          class={cn(
            'flex flex-col gap-3 rounded-xl surface-well p-3.5 sm:p-4',
            props?.horizontal ? 'lg:col-span-8 min-h-0 overflow-y-auto md:overflow-hidden scroll-thin' : 'xl:col-span-8',
          )}
        >
          {/* Stage Headers (Desktop 4-col — clickable to focus a stage) */}
          <div class="hidden md:flex items-center justify-between gap-2 px-1.5">
            <div class="grid grid-cols-4 flex-1 gap-2 text-[12px] font-medium">
              <For each={SKILL_STAGE_LABELS}>
                {(stage, idx) => {
                  const activeStage = () => focusedStage() === idx()
                  return (
                    <button
                      type="button"
                      onClick={() => toggleStageFocus(idx())}
                      aria-pressed={activeStage() ? 'true' : 'false'}
                      title={activeStage() ? 'Click to show all stages' : `Focus ${stage}`}
                      class={cn(
                        'flex items-center gap-1.5 rounded-md px-2 py-1 text-left transition-colors whitespace-nowrap',
                        activeStage()
                          ? 'bg-white/[0.1] text-foreground'
                          : focusedStage() !== null
                            ? 'text-muted-foreground/55 hover:text-foreground'
                            : 'text-muted-foreground hover:text-foreground hover:bg-white/[0.04]',
                      )}
                    >
                      <span class="font-mono text-[11px] opacity-65 tabular-nums">0{idx() + 1}.</span>
                      <span class="truncate">{stage}</span>
                    </button>
                  )
                }}
              </For>
            </div>
            <Show when={hasActiveFilter()}>
              <button
                type="button"
                onClick={clearFilters}
                class="text-[11.5px] font-medium text-primary hover:underline whitespace-nowrap shrink-0 px-1.5"
              >
                Reset view
              </button>
            </Show>
          </div>

          {/* Desktop Branching Graph (4 columns x 3 rows with exact SVG connectors) */}
          <div class="hidden md:block relative">
            <svg
              viewBox="0 0 1000 360"
              preserveAspectRatio="none"
              aria-hidden="true"
              class="pointer-events-none absolute inset-0 h-full w-full"
            >
              <defs>
                <filter id="skill-path-glow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <For each={graph().edges}>
                {(edge) => {
                  const isConnected = () => {
                    const spot = spotlightId()
                    return spot !== null && (edge.fromId === spot || edge.toId === spot)
                  }
                  const isFlowing = () => edge.unlocked && !edge.mastered
                  return (
                    <path
                      d={edgePath(edge.fromCol, edge.fromRow, edge.toCol, edge.toRow)}
                      fill="none"
                      vector-effect="non-scaling-stroke"
                      stroke-width={isConnected() ? 2.5 : edge.mastered ? 2.1 : edge.unlocked ? 1.75 : 1.25}
                      stroke-dasharray={
                        isFlowing() ? '6 5' : edge.unlocked ? undefined : '4 4'
                      }
                      class={cn(
                        'transition-[opacity,stroke-width] duration-200',
                        isFlowing() && 'skill-edge-flow',
                      )}
                      filter={isConnected() || edge.mastered ? 'url(#skill-path-glow)' : undefined}
                      style={
                        isConnected()
                          ? edge.unlocked
                            ? 'stroke: var(--tint-signal); opacity: 0.92;'
                            : 'stroke: oklch(1 0 0 / 0.42); opacity: 0.9;'
                          : edge.mastered
                            ? 'stroke: var(--tint-signal); opacity: 0.65;'
                            : edge.unlocked
                              ? 'stroke: var(--tint-signal); opacity: 0.34;'
                              : 'stroke: oklch(1 0 0 / 0.12);'
                      }
                    />
                  )
                }}
              </For>
            </svg>

            <div class="relative z-10 grid grid-cols-4 grid-rows-3">
              <For each={graph().nodes} keyed={(n) => n.chapterId}>
                {(node) => {
                  const isSelected = () => selectedNode()?.chapterId === node().chapterId
                  const isHovered = () => hoveredChapterId() === node().chapterId
                  const isNeighbor = () => !isSelected() && connectedNodeIds().has(node().chapterId)
                  const matches = () => nodeMatchesFilter(node())
                  const meta = () => STATUS_META[node().status]
                  return (
                    <div
                      class="p-2 flex items-stretch"
                      style={`grid-column: ${node().stageIndex + 1}; grid-row: ${node().laneIndex + 1};`}
                    >
                      <button
                        type="button"
                        onClick={() => pickNode(node())}
                        onMouseEnter={() => setHoveredChapterId(node().chapterId)}
                        onMouseLeave={() => setHoveredChapterId((prev) => (prev === node().chapterId ? null : prev))}
                        aria-pressed={isSelected() ? 'true' : 'false'}
                        class={cn(
                          'w-full rounded-xl p-3 text-left flex flex-col justify-between gap-2 transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.985]',
                          isSelected()
                            ? 'glass-focal ring-2 elev-2'
                            : isHovered() || isNeighbor()
                              ? 'glass elev-1 ring-1 ring-white/25 bg-white/[0.06]'
                              : node().status === 'locked'
                                ? 'bg-card/85 ring-1 ring-white/[0.05] opacity-70 hover:opacity-95'
                                : 'glass elev-1 hover:bg-white/[0.06]',
                          !matches() && !isSelected() && 'opacity-30 hover:opacity-85',
                        )}
                        style={isSelected() ? '--tw-ring-color: var(--tint-ring);' : undefined}
                      >
                        <div class="flex items-center justify-between gap-1.5 text-[11.5px]">
                          <span class="font-mono text-muted-foreground tabular-nums">
                            {String(node().number).padStart(2, '0')}
                          </span>
                          <span class={cn('flex items-center gap-1 font-medium whitespace-nowrap', meta().badgeClass)}>
                            <Show when={meta().icon} keyed>
                              {(CurrentStatusIcon) => (
                                <CurrentStatusIcon class="size-3.5 shrink-0" aria-hidden="true" />
                              )}
                            </Show>
                            <span>{meta().label}</span>
                          </span>
                        </div>

                        <p class="text-[13px] font-semibold text-foreground leading-snug line-clamp-2">
                          {node().title}
                        </p>

                        <div class="flex flex-col gap-1.5 pt-0.5">
                          <div class="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              class="h-full rounded-full transition-[width] duration-300"
                              style={`width: ${node().completionPct}%; background: var(--tint-signal)`}
                            ></div>
                          </div>
                          <div class="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                            <span>
                              {node().completedVideos}/{node().totalVideos} lessons
                            </span>
                            <span>+{node().xpReward} XP</span>
                          </div>
                        </div>
                      </button>
                    </div>
                  )
                }}
              </For>
            </div>
          </div>

          {/* Mobile / Tablet Responsive Stage List (< md) */}
          <div class="md:hidden flex flex-col gap-3">
            <For each={SKILL_STAGE_LABELS}>
              {(stage, idx) => {
                const stageNodes = () =>
                  graph().nodes.filter(
                    (n) => n.stageIndex === idx() && nodeMatchesFilter(n),
                  )
                return (
                  <Show when={stageNodes().length > 0}>
                    <div class="flex flex-col gap-2">
                      <p class="text-[12px] font-medium text-muted-foreground">
                        0{idx() + 1}. {stage}
                      </p>
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <For each={stageNodes()} keyed={(n) => n.chapterId}>
                          {(node) => {
                            const isSelected = () => selectedNode()?.chapterId === node().chapterId
                            const meta = () => STATUS_META[node().status]
                            return (
                              <button
                                type="button"
                                onClick={() => pickNode(node())}
                                aria-pressed={isSelected() ? 'true' : 'false'}
                                class={cn(
                                  'rounded-xl p-3 text-left flex flex-col gap-2 transition-colors',
                                  isSelected()
                                    ? 'glass-focal ring-2'
                                    : node().status === 'locked'
                                      ? 'bg-card/85 ring-1 ring-white/[0.06] opacity-75'
                                      : 'glass elev-1',
                                )}
                                style={isSelected() ? '--tw-ring-color: var(--tint-ring);' : undefined}
                              >
                                <div class="flex items-center justify-between gap-2 text-[11.5px]">
                                  <span class="font-mono text-muted-foreground tabular-nums">
                                    Ch. {String(node().number).padStart(2, '0')}
                                  </span>
                                  <span class={cn('flex items-center gap-1 font-medium', meta().badgeClass)}>
                                    <Show when={meta().icon} keyed>
                                      {(CurrentStatusIcon) => (
                                        <CurrentStatusIcon class="size-3.5 shrink-0" aria-hidden="true" />
                                      )}
                                    </Show>
                                    <span>{meta().label}</span>
                                  </span>
                                </div>
                                <p class="text-[13px] font-semibold text-foreground">{node().title}</p>
                                <div class="flex items-center justify-between text-[11.5px] text-muted-foreground tabular-nums">
                                  <span>
                                    {node().completedVideos}/{node().totalVideos} lessons
                                  </span>
                                  <span>{node().completionPct}%</span>
                                </div>
                              </button>
                            )
                          }}
                        </For>
                      </div>
                    </div>
                  </Show>
                )
              }}
            </For>
            <Show when={hasActiveFilter() && graph().nodes.every((n) => !nodeMatchesFilter(n))}>
              <div class="rounded-xl p-4 text-center flex flex-col items-center gap-2">
                <p class="text-[13px] text-muted-foreground">No chapters match this filter yet.</p>
                <button
                  type="button"
                  onClick={clearFilters}
                  class="rounded-lg bg-white/[0.08] hover:bg-white/[0.14] px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors"
                >
                  Show all chapters
                </button>
              </div>
            </Show>
          </div>
        </div>

        {/* Right Zone: Live Selected Skill Node Inspector */}
        <div
          class={cn(
            'rounded-xl glass elev-1 p-4 sm:p-5 flex flex-col justify-between gap-4',
            props?.horizontal ? 'lg:col-span-4 min-h-0 overflow-hidden' : 'xl:col-span-4',
          )}
        >
          <Show when={selectedNode()} keyed>
            {(node) => {
              const meta = () => STATUS_META[node.status]
              return (
                <>
                  <div class={cn('flex flex-col gap-3', props?.horizontal && 'min-h-0 flex-1 overflow-hidden')}>
                    <div class="flex items-center justify-between gap-2 text-[12px]">
                      <span class="text-muted-foreground font-medium">
                        {node.stageLabel} · Node {String(node.number).padStart(2, '0')}
                      </span>
                      <span class={cn('flex items-center gap-1 font-medium', meta().badgeClass)}>
                        <Show when={meta().icon} keyed>
                          {(CurrentStatusIcon) => (
                            <CurrentStatusIcon class="size-3.5 shrink-0" aria-hidden="true" />
                          )}
                        </Show>
                        <span>{meta().label}</span>
                      </span>
                    </div>

                    <div>
                      <h4 class="text-lg font-semibold tracking-tight text-foreground">
                        {node.title}
                      </h4>
                      <div class="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground mt-1 tabular-nums">
                        <span class="flex items-center gap-1">
                          <Clock class="size-3.5" aria-hidden="true" />
                          {node.durationMin}m
                        </span>
                        <span aria-hidden="true">·</span>
                        <span class="flex items-center gap-1">
                          <Zap class="size-3.5 text-primary" aria-hidden="true" />
                          +{node.xpReward} XP mastery
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{node.completionPct}% complete</span>
                      </div>

                      <div class="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden mt-2.5">
                        <div
                          class="h-full rounded-full transition-[width] duration-300"
                          style={`width: ${node.completionPct}%; background: var(--tint-signal)`}
                        ></div>
                      </div>
                    </div>

                    <Show when={node.prerequisiteTitles.length > 0}>
                      <div class="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
                        <p class="truncate">
                          Pathway from:{' '}
                          <span class="text-foreground/85">{node.prerequisiteTitles.join(' / ')}</span>
                        </p>
                        <Show when={node.status === 'locked' && node.prerequisiteIds[0]}>
                          {(prereqId) => (
                            <button
                              type="button"
                              onClick={() => jumpToChapter(prereqId())}
                              class="text-primary hover:underline font-medium whitespace-nowrap shrink-0"
                            >
                              Trace prereq
                            </button>
                          )}
                        </Show>
                      </div>
                    </Show>

                    {/* Lesson Checklist inside Selected Skill Node */}
                    <div
                      class={cn(
                        'flex flex-col gap-1.5 pt-2 border-t border-white/[0.07]',
                        props?.horizontal && 'min-h-0 flex-1 overflow-y-auto scroll-thin pr-0.5',
                      )}
                    >
                      <p class="text-[12px] font-medium text-muted-foreground mb-1 shrink-0">
                        Node Lessons ({node.completedVideos}/{node.totalVideos})
                      </p>
                      <For each={node.videos}>
                        {(v) => (
                          <div class="flex items-center gap-2 rounded-lg surface-well hover:bg-white/[0.06] px-2.5 py-2 transition-colors">
                            <button
                              type="button"
                              onClick={() => completeLessonQuick(v.id, v.title, v.completed)}
                              aria-label={
                                v.completed
                                  ? `Watch ${v.title}`
                                  : `Mark ${v.title} complete`
                              }
                              title={v.completed ? 'Completed — click to watch' : 'Mark lesson complete (+XP)'}
                              class={cn(
                                'grid place-items-center size-6 rounded-md shrink-0 transition-transform active:scale-90',
                                v.completed
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-white/[0.08] text-muted-foreground hover:text-foreground hover:bg-white/[0.16]',
                              )}
                            >
                              <Check class="size-3.5" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => watchInTheater(v.id)}
                              class="min-w-0 flex-1 text-left group"
                            >
                              <span
                                class={cn(
                                  'block text-[12.5px] font-medium truncate transition-colors group-hover:text-foreground',
                                  v.completed ? 'text-muted-foreground line-through' : 'text-foreground/90',
                                )}
                              >
                                {v.title}
                              </span>
                              <span class="block text-[11px] text-muted-foreground tabular-nums">
                                {v.instructor} · {Math.round(v.durationSec / 60)}m
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => watchInTheater(v.id)}
                              aria-label={`Play ${v.title}`}
                              class="grid place-items-center size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/[0.08] transition-colors shrink-0"
                            >
                              <Play class="size-3.5 fill-current" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </For>
                    </div>
                  </div>

                  <Show
                    when={node.status === 'locked' && node.prerequisiteIds[0]}
                    fallback={
                      <button
                        type="button"
                        onClick={() => void openInLearning(node.nextVideoId)}
                        class="w-full flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-[13px] font-semibold elev-1 transition-transform hover:scale-[1.01] active:scale-[0.99] whitespace-nowrap"
                        style="background: var(--tint-signal); color: var(--tint-signal-foreground)"
                      >
                        <span>
                          {node.status === 'mastered'
                            ? 'Review in Learning'
                            : node.status === 'active'
                              ? 'Continue Lesson'
                              : 'Start Chapter Node'}
                        </span>
                        <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
                      </button>
                    }
                  >
                    {(prereqId) => (
                      <button
                        type="button"
                        onClick={() => jumpToChapter(prereqId())}
                        class="w-full flex items-center justify-center gap-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] px-4 py-2.5 text-[13px] font-semibold text-foreground transition-colors whitespace-nowrap"
                      >
                        <span>Unlock via {node.prerequisiteTitles[0] ?? 'Prerequisite'}</span>
                        <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </Show>
                </>
              )
            }}
          </Show>
        </div>
      </div>
    </GlassCard>
  )
}
