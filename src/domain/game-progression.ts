import type {
  Chapter,
  NoteItem,
  Subject,
  SubjectId,
  Video,
} from '../data/content/content-types'
import type { HistoryRow, TabId, VideoProgress } from '../state/store'

export interface PlayerLevelInfo {
  level: number
  rankTitle: string
  nextRankTitle: string
  nextRankLevel: number
  totalXp: number
  xpIntoLevel: number
  xpForNextLevel: number
  progressPct: number
  streakMultiplier: number
}

export interface ExperienceLadder {
  rungs: number[]
  prevMilestone: number
  nextMilestone: number
  xpToNext: number
  progressPct: number
}

export interface ExperienceStream {
  id: string
  title: string
  rateLabel: string
  subtitle: string
  route: TabId
  actionLabel: string
}

export interface DailyQuest {
  id: string
  title: string
  subtitle: string
  current: number
  target: number
  unit: string
  progressPct: number
  rewardXp: number
  completed: boolean
  claimed: boolean
  route: TabId
  actionLabel: string
}

export interface SkillNode {
  subjectId: SubjectId
  name: string
  tier: string
  completionPct: number
  completedVideos: number
  totalVideos: number
  completedChapters: number
  totalChapters: number
  nextChapterTitle: string
  nextVideoId: string | null
  nextVideoTitle: string | null
}

export interface RecommendedAction {
  title: string
  subtitle: string
  ctaLabel: string
  route: TabId
  videoId?: string | null
  subjectId?: SubjectId
  claimQuestId?: string
  claimQuestTitle?: string
  claimRewardXp?: number
}

export const BASE_RANK_THRESHOLDS: { minLevel: number; title: string }[] = [
  { minLevel: 1, title: 'Initiate' },
  { minLevel: 3, title: 'Apprentice' },
  { minLevel: 5, title: 'Pathfinder' },
  { minLevel: 8, title: 'Tactician' },
  { minLevel: 12, title: 'Adept' },
  { minLevel: 16, title: 'Master' },
  { minLevel: 21, title: 'Grandmaster' },
]

function toRoman(num: number): string {
  const map: [number, string][] = [
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let n = Math.max(1, Math.floor(num))
  let out = ''
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym
      n -= val
    }
  }
  return out
}

export function xpForLevelStep(level: number): number {
  const safe = Math.max(1, Math.floor(level))
  return 150 + safe * 50
}

export function totalXpForLevel(level: number): number {
  const safe = Math.max(1, Math.floor(level))
  let sum = 0
  for (let l = 1; l < safe; l++) {
    sum += xpForLevelStep(l)
  }
  return sum
}

export function rankTitleForLevel(level: number): string {
  const safe = Math.max(1, Math.floor(level))
  if (safe >= 26) {
    const tier = Math.floor((safe - 26) / 5) + 1
    return `Ascendant ${toRoman(tier)}`
  }
  let title = BASE_RANK_THRESHOLDS[0]!.title
  for (const entry of BASE_RANK_THRESHOLDS) {
    if (safe >= entry.minLevel) title = entry.title
  }
  return title
}

export function rankForLevel(level: number): {
  current: string
  next: string
  nextMinLevel: number
} {
  const safe = Math.max(1, Math.floor(level))
  if (safe >= 26) {
    const tier = Math.floor((safe - 26) / 5) + 1
    const nextMinLevel = 26 + tier * 5
    return {
      current: `Ascendant ${toRoman(tier)}`,
      next: `Ascendant ${toRoman(tier + 1)}`,
      nextMinLevel,
    }
  }
  let idx = 0
  for (let i = 0; i < BASE_RANK_THRESHOLDS.length; i++) {
    if (safe >= BASE_RANK_THRESHOLDS[i]!.minLevel) idx = i
  }
  const nextBase = BASE_RANK_THRESHOLDS[idx + 1]
  if (nextBase) {
    return {
      current: BASE_RANK_THRESHOLDS[idx]!.title,
      next: nextBase.title,
      nextMinLevel: nextBase.minLevel,
    }
  }
  return {
    current: 'Grandmaster',
    next: 'Ascendant I',
    nextMinLevel: 26,
  }
}

export function buildUpcomingRanks(
  currentLevel: number,
  count = 6,
): { level: number; title: string; xpRequired: number; unlocked: boolean; isCurrent: boolean }[] {
  const safe = Math.max(1, Math.floor(currentLevel))
  const currentRank = rankForLevel(safe)
  const tiers: { level: number; title: string }[] = []

  for (const entry of BASE_RANK_THRESHOLDS) {
    tiers.push({ level: entry.minLevel, title: entry.title })
  }

  const maxTierNeeded = Math.max(3, Math.floor((safe - 26) / 5) + 1 + count)
  for (let t = 1; t <= maxTierNeeded; t++) {
    tiers.push({ level: 26 + (t - 1) * 5, title: `Ascendant ${toRoman(t)}` })
  }

  const currentIdx = Math.max(
    0,
    tiers.findIndex((t) => t.title === currentRank.current),
  )
  const start = Math.max(0, currentIdx - 2)
  const slice = tiers.slice(start, start + count)

  return slice.map((t) => ({
    level: t.level,
    title: t.title,
    xpRequired: totalXpForLevel(t.level),
    unlocked: safe >= t.level,
    isCurrent: t.title === currentRank.current,
  }))
}

export function streakMultiplierFor(streak: number): number {
  if (streak >= 14) return 1.5
  if (streak >= 7) return 1.25
  if (streak >= 3) return 1.1
  return 1.0
}

export function computePlayerLevel(points: number, streak: number): PlayerLevelInfo {
  const totalXp = Math.max(0, Math.round(Number.isFinite(points) ? points : 0))
  let level = 1
  let remaining = totalXp
  while (remaining >= xpForLevelStep(level)) {
    remaining -= xpForLevelStep(level)
    level++
  }
  const xpForNextLevel = xpForLevelStep(level)
  const progressPct = Math.min(100, Math.round((remaining / xpForNextLevel) * 100))
  const rank = rankForLevel(level)

  return {
    level,
    rankTitle: rank.current,
    nextRankTitle: rank.next,
    nextRankLevel: rank.nextMinLevel,
    totalXp,
    xpIntoLevel: remaining,
    xpForNextLevel,
    progressPct,
    streakMultiplier: streakMultiplierFor(streak),
  }
}

const CORE_MILESTONES = [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 7500, 10000]

function nthExperienceMilestone(index: number): number {
  if (index < CORE_MILESTONES.length) return CORE_MILESTONES[index]!
  let val = 10000
  for (let i = CORE_MILESTONES.length; i <= index; i++) {
    if (val < 25000) val += 2500
    else if (val < 100000) val += 5000
    else val += 10000
  }
  return val
}

export function buildExperienceLadder(points: number, windowSize = 6): ExperienceLadder {
  const totalXp = Math.max(0, Math.round(Number.isFinite(points) ? points : 0))
  let nextIdx = 0
  while (nthExperienceMilestone(nextIdx) <= totalXp) {
    nextIdx++
  }
  const prevMilestone = nextIdx > 0 ? nthExperienceMilestone(nextIdx - 1) : 0
  const nextMilestone = nthExperienceMilestone(nextIdx)
  const xpToNext = Math.max(0, nextMilestone - totalXp)
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((totalXp - prevMilestone) / Math.max(1, nextMilestone - prevMilestone)) * 100)),
  )

  const startIdx = Math.max(0, nextIdx - 2)
  const rungs = Array.from({ length: windowSize }, (_, offset) => nthExperienceMilestone(startIdx + offset))

  return {
    rungs,
    prevMilestone,
    nextMilestone,
    xpToNext,
    progressPct,
  }
}

export function crossedExperienceMilestones(prevXp: number, nextXp: number): number[] {
  const crossed: number[] = []
  let idx = 0
  while (idx < 500) {
    const m = nthExperienceMilestone(idx)
    if (m > nextXp) break
    if (m > prevXp && m <= nextXp) crossed.push(m)
    idx++
  }
  return crossed
}

export function buildExperienceStreams(streakMultiplier: number): ExperienceStream[] {
  const lessonXp = Math.round(15 * streakMultiplier)
  const sprintXp = Math.round(35 * streakMultiplier)
  return [
    {
      id: 'xp-focus',
      title: 'Focus Sprints',
      rateLabel: `+${sprintXp} XP / sprint`,
      subtitle: 'Complete any timed sprint — streak multiplier applies automatically.',
      route: 'focus',
      actionLabel: 'Open Focus',
    },
    {
      id: 'xp-lessons',
      title: 'Lesson Mastery',
      rateLabel: `+${lessonXp} XP / lesson`,
      subtitle: 'Finish chapters and lectures across your active syllabus.',
      route: 'learning',
      actionLabel: 'Study Lessons',
    },
    {
      id: 'xp-tests',
      title: 'Practice Tests',
      rateLabel: 'Up to +20 XP / test',
      subtitle: 'Score-scaled XP rewards every timed drill and mock paper.',
      route: 'tests',
      actionLabel: 'Enter Arena',
    },
    {
      id: 'xp-quests',
      title: 'Daily Quests',
      rateLabel: '+325 XP / day',
      subtitle: 'Four repeatable daily XP bounties that refresh every midnight.',
      route: 'home',
      actionLabel: 'View Quests',
    },
  ]
}

export interface QuestInput {
  hoursToday: number
  dailyGoalHours: number
  focusSessionsToday: number
  history: readonly HistoryRow[]
  notes: readonly NoteItem[]
  claimedTodayIds: readonly string[]
}

export function buildDailyQuests(input: QuestInput): DailyQuest[] {
  const claimedSet = new Set(input.claimedTodayIds)
  const goalTarget = Math.max(1, Number(input.dailyGoalHours) || 1)
  const hoursRounded = Math.round(Math.max(0, input.hoursToday) * 10) / 10
  const testsToday = input.history.filter((h) => h.daysAgo === 0).length
  const notesCount = input.notes.length

  const raw: Omit<DailyQuest, 'progressPct' | 'claimed'>[] = [
    {
      id: 'quest-focus',
      title: 'Deep Focus Sprint',
      subtitle: 'Complete a timed focus session without distractions',
      current: Math.min(1, input.focusSessionsToday),
      target: 1,
      unit: 'session',
      rewardXp: 60,
      completed: input.focusSessionsToday >= 1,
      route: 'focus',
      actionLabel: 'Start Focus',
    },
    {
      id: 'quest-goal',
      title: 'Daily Energy Target',
      subtitle: `Log ${goalTarget}h of focused study across lessons or practice`,
      current: Math.min(goalTarget, hoursRounded),
      target: goalTarget,
      unit: 'hrs',
      rewardXp: 100,
      completed: input.hoursToday >= goalTarget,
      route: 'learning',
      actionLabel: 'Study Lessons',
    },
    {
      id: 'quest-arena',
      title: 'Arena Trial',
      subtitle: 'Complete a timed practice test to sharpen accuracy',
      current: Math.min(1, testsToday),
      target: 1,
      unit: 'test',
      rewardXp: 120,
      completed: testsToday >= 1,
      route: 'tests',
      actionLabel: 'Enter Tests',
    },
    {
      id: 'quest-notes',
      title: 'Knowledge Archive',
      subtitle: 'Keep at least 3 active revision notes in your notebook',
      current: Math.min(3, notesCount),
      target: 3,
      unit: 'notes',
      rewardXp: 45,
      completed: notesCount >= 3,
      route: 'notes',
      actionLabel: 'Open Notes',
    },
  ]

  return raw.map((q) => ({
    ...q,
    progressPct: Math.min(100, Math.round((q.current / Math.max(1, q.target)) * 100)),
    claimed: claimedSet.has(q.id),
  }))
}

export function masteryTierFor(pct: number): string {
  if (pct >= 90) return 'Master'
  if (pct >= 70) return 'Specialist'
  if (pct >= 45) return 'Adept'
  if (pct >= 20) return 'Apprentice'
  return 'Initiate'
}

export function buildSkillTree(
  subjects: readonly Subject[],
  chapters: readonly Chapter[],
  videos: readonly Video[],
  videoProgress: Record<string, VideoProgress>,
  subjectProgress: Record<SubjectId, number>,
): SkillNode[] {
  return subjects.map((sub) => {
    const subChapters = chapters
      .filter((c) => c.subjectId === sub.id)
      .sort((a, b) => a.number - b.number)
    const subVideos = videos
      .filter((v) => v.subjectId === sub.id)
      .sort((a, b) => {
        const ca = subChapters.find((c) => c.id === a.chapterId)?.number ?? 0
        const cb = subChapters.find((c) => c.id === b.chapterId)?.number ?? 0
        return ca - cb || a.number - b.number
      })

    const completedVideos = subVideos.filter((v) => videoProgress[v.id]?.completed).length
    const completedChapters = subChapters.filter((ch) => {
      const chVideos = subVideos.filter((v) => v.chapterId === ch.id)
      return chVideos.length > 0 && chVideos.every((v) => videoProgress[v.id]?.completed)
    }).length

    const nextVideo =
      subVideos.find((v) => !videoProgress[v.id]?.completed) ?? subVideos[0] ?? null
    const nextChapter = nextVideo
      ? subChapters.find((c) => c.id === nextVideo.chapterId)
      : subChapters[0]

    const rawPct = subjectProgress[sub.id] ?? (subVideos.length ? completedVideos / subVideos.length : 0)
    const completionPct = Math.round(Math.max(0, Math.min(1, rawPct)) * 100)

    return {
      subjectId: sub.id,
      name: sub.name,
      tier: masteryTierFor(completionPct),
      completionPct,
      completedVideos,
      totalVideos: subVideos.length,
      completedChapters,
      totalChapters: subChapters.length,
      nextChapterTitle: nextChapter?.title ?? 'All chapters complete',
      nextVideoId: nextVideo?.id ?? null,
      nextVideoTitle: nextVideo?.title ?? null,
    }
  })
}

export function pickRecommendedAction(
  quests: readonly DailyQuest[],
  skills: readonly SkillNode[],
): RecommendedAction {
  const claimable = quests.find((q) => q.completed && !q.claimed)
  if (claimable) {
    return {
      title: `Claim +${claimable.rewardXp} XP — ${claimable.title}`,
      subtitle: `${claimable.subtitle} — reward ready to collect.`,
      ctaLabel: `Claim +${claimable.rewardXp} XP`,
      route: claimable.route,
      claimQuestId: claimable.id,
      claimQuestTitle: claimable.title,
      claimRewardXp: claimable.rewardXp,
    }
  }

  const topSkill = [...skills]
    .filter((s) => s.totalVideos > 0 && s.completionPct < 100)
    .sort((a, b) => b.completionPct - a.completionPct)[0]

  if (topSkill && topSkill.nextVideoTitle) {
    return {
      title: `Continue ${topSkill.name}: ${topSkill.nextVideoTitle}`,
      subtitle: `${topSkill.nextChapterTitle} · ${topSkill.completionPct}% skill mastery`,
      ctaLabel: 'Resume Skill Node',
      route: 'learning',
      videoId: topSkill.nextVideoId,
      subjectId: topSkill.subjectId,
    }
  }

  const pendingQuest = quests.find((q) => !q.completed)
  if (pendingQuest) {
    return {
      title: pendingQuest.title,
      subtitle: `${pendingQuest.subtitle} (+${pendingQuest.rewardXp} XP)`,
      ctaLabel: pendingQuest.actionLabel,
      route: pendingQuest.route,
    }
  }

  return {
    title: 'All daily quests cleared',
    subtitle: 'Jump into Analytics or take a timed mock test to push your personal best.',
    ctaLabel: 'Enter Tests',
    route: 'tests',
  }
}

export type SkillNodeStatus = 'mastered' | 'active' | 'unlocked' | 'locked'

export interface ChapterSkillVideo {
  id: string
  number: number
  title: string
  instructor: string
  durationSec: number
  fraction: number
  completed: boolean
}

export interface ChapterSkillNode {
  chapterId: string
  subjectId: SubjectId
  number: number
  title: string
  stageIndex: number
  stageLabel: string
  laneIndex: number
  status: SkillNodeStatus
  completionPct: number
  completedVideos: number
  totalVideos: number
  durationMin: number
  xpReward: number
  prerequisiteIds: string[]
  prerequisiteTitles: string[]
  nextVideoId: string | null
  videos: ChapterSkillVideo[]
}

export interface SkillTreeEdge {
  fromId: string
  toId: string
  fromCol: number
  fromRow: number
  toCol: number
  toRow: number
  unlocked: boolean
  mastered: boolean
}

export const SKILL_STAGE_LABELS = [
  'Foundations',
  'Core Systems',
  'Applied Synthesis',
  'Capstone Mastery',
] as const

const PREREQ_INDEX_MAP: Record<number, number[]> = {
  0: [],
  1: [],
  2: [],
  3: [0],
  4: [0, 1],
  5: [2],
  6: [3],
  7: [4],
  8: [5],
  9: [6],
  10: [7],
  11: [8, 9, 10],
}

export function buildChapterSkillGraph(
  subjectId: SubjectId,
  chapters: readonly Chapter[],
  videos: readonly Video[],
  videoProgress: Record<string, VideoProgress>,
): { nodes: ChapterSkillNode[]; edges: SkillTreeEdge[] } {
  const subChapters = chapters
    .filter((c) => c.subjectId === subjectId)
    .sort((a, b) => a.number - b.number)

  const preliminary = subChapters.map((ch, idx) => {
    const chVideos = videos
      .filter((v) => v.chapterId === ch.id)
      .sort((a, b) => a.number - b.number)
      .map((v): ChapterSkillVideo => {
        const vp = videoProgress[v.id]
        return {
          id: v.id,
          number: v.number,
          title: v.title,
          instructor: v.instructor,
          durationSec: v.durationSec,
          fraction: vp?.fraction ?? 0,
          completed: Boolean(vp?.completed),
        }
      })

    const completedVideos = chVideos.filter((v) => v.completed).length
    const totalVideos = chVideos.length
    const hasStarted = chVideos.some((v) => v.fraction > 0 || v.completed)
    const mastered = totalVideos > 0 && completedVideos === totalVideos
    const completionPct = totalVideos > 0 ? Math.round((completedVideos / totalVideos) * 100) : 0
    const nextVideo = chVideos.find((v) => !v.completed) ?? chVideos[0] ?? null
    const stageIndex = Math.min(3, Math.floor(idx / 3))
    const laneIndex = idx % 3

    return {
      ch,
      idx,
      chVideos,
      completedVideos,
      totalVideos,
      hasStarted,
      mastered,
      completionPct,
      nextVideoId: nextVideo?.id ?? null,
      stageIndex,
      laneIndex,
    }
  })

  const nodes: ChapterSkillNode[] = preliminary.map((item) => {
    const prereqIndices = PREREQ_INDEX_MAP[item.idx] ?? (item.idx > 0 ? [item.idx - 1] : [])
    const prereqNodes = prereqIndices
      .map((pi) => preliminary[pi])
      .filter((p): p is NonNullable<typeof p> => Boolean(p))

    const prereqMet =
      prereqNodes.length === 0 || prereqNodes.some((p) => p.mastered)

    let status: SkillNodeStatus
    if (item.mastered) {
      status = 'mastered'
    } else if (item.hasStarted) {
      status = 'active'
    } else if (prereqMet) {
      status = 'unlocked'
    } else {
      status = 'locked'
    }

    return {
      chapterId: item.ch.id,
      subjectId,
      number: item.ch.number,
      title: item.ch.title,
      stageIndex: item.stageIndex,
      stageLabel: SKILL_STAGE_LABELS[item.stageIndex] ?? 'Mastery',
      laneIndex: item.laneIndex,
      status,
      completionPct: item.completionPct,
      completedVideos: item.completedVideos,
      totalVideos: item.totalVideos,
      durationMin: item.ch.durationMin,
      xpReward: 75 + item.stageIndex * 25,
      prerequisiteIds: prereqNodes.map((p) => p.ch.id),
      prerequisiteTitles: prereqNodes.map((p) => p.ch.title),
      nextVideoId: item.nextVideoId,
      videos: item.chVideos,
    }
  })

  const byId = new Map(nodes.map((n) => [n.chapterId, n]))
  const edges: SkillTreeEdge[] = []
  nodes.forEach((node) => {
    node.prerequisiteIds.forEach((pid) => {
      const parent = byId.get(pid)
      if (!parent) return
      edges.push({
        fromId: parent.chapterId,
        toId: node.chapterId,
        fromCol: parent.stageIndex,
        fromRow: parent.laneIndex,
        toCol: node.stageIndex,
        toRow: node.laneIndex,
        unlocked: parent.status === 'mastered' || node.status !== 'locked',
        mastered: parent.status === 'mastered' && node.status === 'mastered',
      })
    })
  })

  return { nodes, edges }
}

