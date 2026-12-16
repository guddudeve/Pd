// ============================================================================
// /profile — the account page (Phase E, rebuild #5 per the user's order):
// identity + editable details + stats + growth journey + mastery + activity
// + badges (LEFT pane), and the full merged settings surface (RIGHT pane,
// src/lib/pages/profile/SettingsPanel.svelte). Legacy reference:
// src/lib/_legacy/pages/profile.svelte + _legacy/settings.svelte. Spec:
// src/lib/pages/profile/CONTRACT.md + UI-BRIEF.md.
// ============================================================================
// KEPT FROM LEGACY: identity card (avatar initials, Zap points badge, chips,
// bio), blur-to-commit details editor with Saved flash, 4-card stat strip,
// Growth Journey (PERSONAL_MILESTONES ladder + progress ring + rung chips in
// done/next-pulsing/future states), Subject Mastery rings, Recent Activity
// with per-type icons, Recent Badges strip, and the settingsNonce deep-link
// flash (ring + smooth scroll — survives landing on /profile AFTER the bump).
//
// REBUILD UPGRADES (documented deviations, all monochrome-safe):
// 1. Shimmer skeletons while the content catalog hydrates (mastery rings,
//    activity rows, badge chips) + designed empty states once hydrated (§A7).
// 2. Staggered fadeUp entrance per card (reuses the app's fadeUp keyframes;
//    suppressed globally by the layout-owned motion-reduced class).
// 3. Copy-profile-link affordance on the identity card (clipboard + toast).
// 4. Badge hover micro-interactions: icon tile scales, card lifts; a badge
//    unlocked THIS SESSION gets the ring + the app's live-dot pulse.
// ============================================================================
import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
// PORT-NOTE: svelte-sonner's toast.success/toast.error collapse to
// `toast(msg, opts)` in '@/lib/toast' (same call shape, see module note).
import { toast } from '@/lib/toast'
import { resolve } from '@/lib/navigation'
import {
        Flame, Clock, Target, Award, MapPin, Calendar, Pencil,
        TrendingUp, BookOpen, Check, Zap, Milestone, Link2, Activity as ActivityIcon,
        Crown, ChevronRight,
} from '@/components/icons'
import { GlassCard, Avatar, ProgressRing } from '@/components/ui'
import { app, useSubjectProgress, useTotalHours } from '@/state/store.solid'
import { appStore, type UserProfile } from '@/state/store'
import { buildExperienceLadder, computePlayerLevel } from '@/domain/game-progression'
import SettingsPanel from '@/features/profile/SettingsPanel'
import { cn } from '@/lib/utils'
import type { IconComponent } from '@/lib/icon-type'

const ACT_ICON: Record<string, IconComponent> = {
        video: BookOpen, test: Target, note: Pencil, live: Flame, streak: TrendingUp, badge: Award,
}

// Editable text field — updates live on input without fighting the typing cursor,
// and normalizes/flashes Saved on blur.
function Field(props: {
        label: string
        value: string
        placeholder?: string
        oninput?: (v: string) => void
        onblur: (v: string) => void
}): JSX.Element {
        let inputEl: HTMLInputElement | undefined
        createEffect(
                () => props.value,
                (v) => {
                        if (inputEl && document.activeElement !== inputEl && inputEl.value !== v) {
                                inputEl.value = v
                        }
                },
        )
        return (
                <label class="block">
                        <span class="text-[12px] text-muted-foreground">{props.label}</span>
                        <input
                                ref={(el) => {
                                        inputEl = el
                                        el.value = untrack(() => props.value)
                                }}
                                placeholder={props.placeholder}
                                onInput={(e) => props.oninput?.(e.currentTarget.value)}
                                onBlur={(e) => props.onblur(e.currentTarget.value)}
                                class="mt-1 w-full rounded-lg bg-white/5 border border-border px-3 py-2 text-sm outline-none focus:border-white/25 placeholder:text-muted-foreground/50"
                        />
                </label>
        )
}

export default function ProfilePage(): JSX.Element {
        // ---- settings-pane flash (armed by the notification panel's jump) --------
        // jumpToSettings() bumps app.settingsNonce; the gear in the top nav and the
        // bell's "notification settings" row call setTab('profile') + jumpToSettings
        // — so the bump can land BEFORE this page mounts. prevNonce is a plain
        // marker only read inside the effect: on mount with nonce > 0 the flash
        // still arms (and the pane scrolls into view), exactly like legacy.
        let settingsRef: HTMLElement | undefined
        const [settingsFlash, setSettingsFlash] = createSignal(false)
        let prevNonce = 0
        createEffect(
                () => app.settingsNonce,
                (nonce) => {
                        if (nonce !== prevNonce) {
                                prevNonce = nonce
                                if (nonce > 0) setSettingsFlash(true)
                        }
                },
        )
        createEffect(
                () => settingsFlash(),
                (flash) => {
                        if (!flash) return
                        const scrollT = window.setTimeout(() => {
                                // block:'start' + inline:'nearest' — vertical only, never shifts the
                                // page sideways (main is overflow-x-hidden but programmatically scrollable).
                                settingsRef?.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' })
                        }, 80)
                        const fadeT = window.setTimeout(() => setSettingsFlash(false), 1800)
                        return () => {
                                window.clearTimeout(scrollT)
                                window.clearTimeout(fadeT)
                        }
                },
        )

        // ---- left-pane derived data ---------------------------------------------
        const points = createMemo(() => app.points)
        const totalHours = createMemo(() => useTotalHours())
        const subjectProgress = createMemo(() => useSubjectProgress())
        const levelInfo = createMemo(() => computePlayerLevel(points(), app.streak))

        const avg = createMemo(() =>
                app.history.length
                        ? Math.round(app.history.reduce((a, h) => a + (h.score / h.total) * 100, 0) / app.history.length)
                        : 0
        )

        const statRows = createMemo((): { icon: IconComponent; iconCls: string; value: string; label: string }[] => [
                { icon: Flame, iconCls: 'text-white', value: `${app.streak}`, label: 'Day Streak' },
                { icon: Clock, iconCls: 'text-primary', value: `${totalHours()}h`, label: 'Study Time' },
                { icon: Target, iconCls: 'text-white/80', value: `${avg()}%`, label: 'Avg Score' },
                { icon: Zap, iconCls: 'text-primary', value: `Lv. ${levelInfo().level}`, label: levelInfo().rankTitle },
        ])

        // ---- details card (compressed read-only by default, pencil toggles edit) --
        const [editingDetails, setEditingDetails] = createSignal(false)
        const isDetailsEditing = createMemo(
                () => editingDetails() || (!app.onboardingDone && app.onboardingActive && app.onboardingStep === 0),
        )
        const [saved, setSaved] = createSignal(false)
        let savedTimer: number | undefined = undefined

        function flashSaved() {
                setSaved(true)
                window.clearTimeout(savedTimer)
                savedTimer = window.setTimeout(() => setSaved(false), 1200)
        }
        onSettled(() => () => window.clearTimeout(savedTimer))

        function setProfile(patch: Partial<UserProfile>) {
                appStore.getState().setProfile(patch)
        }

        let bioEl: HTMLTextAreaElement | undefined
        createEffect(
                () => app.profile.bio,
                (v) => {
                        if (bioEl && document.activeElement !== bioEl && bioEl.value !== v) {
                                bioEl.value = v
                        }
                },
        )

        // ---- infinite experience ladder (never hits a cap) -----------------------
        const ladder = createMemo(() => buildExperienceLadder(points(), 6))
        const nextRung = createMemo(() => ladder().nextMilestone)
        const journeyProgress = createMemo(() => ladder().progressPct / 100)
        const ptsToNext = createMemo(() => ladder().xpToNext)

        // ---- upgrade: shareable profile link --------------------------------------
        async function copyProfileLink() {
                const url = `${window.location.origin}${resolve('/profile')}`
                try {
                        await navigator.clipboard.writeText(url)
                        toast('Profile link copied', { description: url })
                } catch {
                        toast('Could not copy the link', { description: url })
                }
        }

        // Staggered entrance (upgrade #2) — one shared rhythm, per-card delay via
        // inline style (Tailwind can't statically extract runtime-built class names).
        const ANIM = 'animate-[fadeUp_0.45s_ease_both]'

        // <svelte:head> equivalent — the route owns the document title.
        onSettled(() => {
                document.title = 'Profile — Project Delta'
        })

        return (
                <>
                        <h1 class="sr-only">Profile &amp; Settings</h1>

                        <div class="h-full overflow-y-auto scroll-area lg:overflow-hidden">
                                <div class="flex flex-col lg:flex-row gap-6 lg:gap-5 lg:h-full pb-2">
                                        {/* LEFT — user profile */}
                                        <aside class="w-full lg:w-[400px] xl:w-[430px] shrink-0 lg:h-full lg:overflow-y-auto scroll-area flex flex-col gap-4 lg:pr-1.5">
                                                {/* Identity + inline editable profile details */}
                                                <GlassCard data-guide="profile-details" strong class={cn('relative p-5', ANIM)}>
                                                        <div class="absolute top-3 right-3 flex items-center gap-1">
                                                                <Show when={saved()}>
                                                                        <span class="flex items-center gap-1 text-[11.5px] text-white mr-1">
                                                                                <Check class="size-3" /> Saved
                                                                        </span>
                                                                </Show>
                                                                <Show
                                                                        when={isDetailsEditing()}
                                                                        fallback={
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => setEditingDetails(true)}
                                                                                        aria-label="Edit profile details"
                                                                                        title="Edit profile details"
                                                                                        class="grid place-items-center size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
                                                                                >
                                                                                        <Pencil class="size-3.5" aria-hidden="true" />
                                                                                </button>
                                                                        }
                                                                >
                                                                        <button
                                                                                type="button"
                                                                                onClick={() => setEditingDetails(false)}
                                                                                class="inline-flex items-center gap-1 rounded-full bg-white/[0.1] hover:bg-white/[0.18] px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors"
                                                                        >
                                                                                <Check class="size-3" aria-hidden="true" />
                                                                                <span>Done</span>
                                                                        </button>
                                                                </Show>
                                                                <button
                                                                        type="button"
                                                                        onClick={copyProfileLink}
                                                                        aria-label="Copy profile link"
                                                                        title="Copy profile link"
                                                                        class="grid place-items-center size-7 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
                                                                >
                                                                        <Link2 class="size-3.5" />
                                                                </button>
                                                        </div>

                                                        <div class="flex items-center gap-4 pr-16">
                                                                <div class="relative shrink-0">
                                                                        <Avatar name={app.profile.name} size={72} />
                                                                        <span
                                                                                title={`${points().toLocaleString()} points earned — your personal XP`}
                                                                                class="absolute -bottom-1.5 -right-1.5 grid place-items-center size-7 rounded-full bg-white text-black text-[12px] font-bold tabular"
                                                                        >
                                                                                <Zap class="size-3.5 fill-current" />
                                                                        </span>
                                                                </div>
                                                                <div class="min-w-0">
                                                                        <h3 class="text-xl font-light truncate">{app.profile.name || 'Your Name'}</h3>
                                                                        <p class="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                                                                <span class="flex items-center gap-1"><MapPin class="size-3" /> {app.profile.location || 'Add location'}</span>
                                                                                <span class="flex items-center gap-1"><Calendar class="size-3" /> Joined Jan 2026</span>
                                                                        </p>
                                                                        <div class="flex flex-wrap gap-1.5 mt-2">
                                                                                <span class="rounded-full bg-primary/15 text-primary px-2 py-0.5 text-[12px] tabular">⚡ {points().toLocaleString()} pts</span>
                                                                                <Show when={app.profile.batch.trim()}>
                                                                                        <span class="rounded-full bg-white/5 border border-border text-muted-foreground px-2 py-0.5 text-[12px]">{app.profile.batch}</span>
                                                                                </Show>
                                                                                <span class="rounded-full bg-white/5 border border-border text-muted-foreground px-2 py-0.5 text-[12px]">
                                                                                        {app.profile.examName || 'Set exam / goal'}
                                                                                        {app.profile.targetYear ? ` · ${app.profile.targetYear}` : ''}
                                                                                </span>
                                                                        </div>
                                                                </div>
                                                        </div>

                                                        <Show
                                                                when={isDetailsEditing()}
                                                                fallback={
                                                                        <p class="text-sm text-muted-foreground mt-3 leading-relaxed">
                                                                                {app.profile.bio || 'Click the pencil icon to add your bio and personalize your workspace.'}
                                                                        </p>
                                                                }
                                                        >
                                                                <div class="mt-4 pt-4 border-t border-border">
                                                                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                                                <Field
                                                                                        label="Display name"
                                                                                        value={app.profile.name}
                                                                                        placeholder="Type your full name"
                                                                                        oninput={(v) => setProfile({ name: v })}
                                                                                        onblur={(v) => { setProfile({ name: v.trim() }); flashSaved() }}
                                                                                />
                                                                                <Field
                                                                                        label="Exam / goal"
                                                                                        value={app.profile.examName}
                                                                                        placeholder="e.g. Bar Exam, MCAT, Finals"
                                                                                        oninput={(v) => setProfile({ examName: v })}
                                                                                        onblur={(v) => {
                                                                                                const clean = v.trim()
                                                                                                setProfile({ examName: clean })
                                                                                                if (clean && app.subjects.length > 0) {
                                                                                                        appStore.getState().applyCurriculum(clean, app.subjects)
                                                                                                }
                                                                                                flashSaved()
                                                                                        }}
                                                                                />
                                                                                <Field
                                                                                        label="Batch / track"
                                                                                        value={app.profile.batch}
                                                                                        placeholder="e.g. Cohort A, Year 2"
                                                                                        oninput={(v) => setProfile({ batch: v })}
                                                                                        onblur={(v) => { setProfile({ batch: v.trim() }); flashSaved() }}
                                                                                />
                                                                                <Field
                                                                                        label="Location"
                                                                                        value={app.profile.location}
                                                                                        placeholder="City, country, or school"
                                                                                        oninput={(v) => setProfile({ location: v })}
                                                                                        onblur={(v) => { setProfile({ location: v.trim() }); flashSaved() }}
                                                                                />
                                                                                <Field
                                                                                        label="Target year / timeline"
                                                                                        value={app.profile.targetYear}
                                                                                        placeholder="e.g. 2027, Fall 2026"
                                                                                        oninput={(v) => setProfile({ targetYear: v })}
                                                                                        onblur={(v) => { setProfile({ targetYear: v.trim() }); flashSaved() }}
                                                                                />
                                                                        </div>
                                                                        <label class="block mt-3">
                                                                                <span class="text-[12px] text-muted-foreground">Bio</span>
                                                                                <textarea
                                                                                        ref={(el) => {
                                                                                                bioEl = el
                                                                                                el.value = untrack(() => app.profile.bio)
                                                                                        }}
                                                                                        rows={2}
                                                                                        maxlength={200}
                                                                                        placeholder="Write a note about what you are studying toward…"
                                                                                        onInput={(e) => setProfile({ bio: e.currentTarget.value })}
                                                                                        onBlur={(e) => { setProfile({ bio: e.currentTarget.value.trim() }); flashSaved() }}
                                                                                        class="mt-1 w-full resize-none rounded-lg bg-white/5 border border-border px-3 py-2 text-sm outline-none focus:border-white/25 leading-relaxed placeholder:text-muted-foreground/50"
                                                                                ></textarea>
                                                                        </label>
                                                                </div>
                                                        </Show>
                                                </GlassCard>

                                                {/* Stat strip */}
                                                <div class="grid grid-cols-2 gap-3">
                                                        <For each={statRows()}>
                                                                {(row, i) => {
                                                                        const Icon = row.icon
                                                                        return (
                                                                                <GlassCard class={cn('p-4 flex items-center gap-3', ANIM)} style={`animation-delay: ${90 + i() * 30}ms`}>
                                                                                        <span class="grid place-items-center size-11 rounded-xl bg-white/5 shrink-0">
                                                                                                <Icon class={`size-5 ${row.iconCls}`} />
                                                                                        </span>
                                                                                        <div class="min-w-0">
                                                                                                <p class="text-2xl font-light tabular leading-none">{row.value}</p>
                                                                                                <p class="text-[12px] text-muted-foreground mt-1 truncate">{row.label}</p>
                                                                                        </div>
                                                                                </GlassCard>
                                                                        )
                                                                }}
                                                        </For>
                                                </div>

                                                {/* Infinite Experience Ladder */}
                                                <GlassCard class={cn('p-5 relative overflow-hidden', ANIM)} style="animation-delay: 210ms">
                                                        <div class="flex items-center gap-5 flex-wrap">
                                                                <div class="relative shrink-0 mx-auto lg:mx-0">
                                                                        <ProgressRing value={journeyProgress()} size={104} stroke={9} glow>
                                                                                <div class="text-center">
                                                                                        <span class="text-lg font-light tabular leading-none">{points().toLocaleString()}</span>
                                                                                        <p class="text-[12px] uppercase tracking-widest text-muted-foreground mt-1">total XP</p>
                                                                                </div>
                                                                        </ProgressRing>
                                                                        <span class="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-white text-black text-[12px] font-bold px-2 py-0.5 tabular whitespace-nowrap">
                                                                                {Math.round(journeyProgress() * 100)}% to {(nextRung() / 1000).toFixed(nextRung() % 1000 ? 1 : 0)}k
                                                                        </span>
                                                                </div>

                                                                <div class="flex-1 min-w-[200px]">
                                                                        <div class="flex items-center gap-2">
                                                                                <Milestone class="size-4 text-primary" />
                                                                                <p class="text-sm font-medium">Infinite XP Ladder</p>
                                                                                <span class="rounded-full bg-white/5 border border-border text-[12px] text-muted-foreground px-2 py-0.5">endless</span>
                                                                                <button onClick={() => { appStore.getState().setDashboardView('experience'); appStore.getState().setTab('home') }} class="ml-auto text-xs text-primary hover:underline">Experience</button>
                                                                        </div>
                                                                        <p class="text-sm text-muted-foreground mt-1.5">
                                                                                <span class="text-foreground font-medium tabular">+{ptsToNext().toLocaleString()} XP</span> to the <span class="text-foreground font-medium">{nextRung().toLocaleString()} XP</span> milestone — no level cap.
                                                                        </p>
                                                                        <div class="flex items-center gap-1.5 flex-wrap mt-3">
                                                                                <For each={ladder().rungs}>
                                                                                        {(m) => (
                                                                                                <span
                                                                                                        class={cn(
                                                                                                                'flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium border transition-all tabular',
                                                                                                                points() >= m
                                                                                                                        ? 'bg-white text-black border-transparent'
                                                                                                                        : nextRung() === m
                                                                                                                                ? 'bg-white/10 border-white/40 text-foreground animate-pulse'
                                                                                                                                : 'bg-white/[0.03] border-border text-muted-foreground'
                                                                                                        )}
                                                                                                >
                                                                                                        <Show when={points() >= m}><Check class="size-3" /></Show>
                                                                                                        {m.toLocaleString()}
                                                                                                </span>
                                                                                        )}
                                                                                </For>
                                                                        </div>
                                                                </div>
                                                        </div>
                                                </GlassCard>

                                                {/* Subject Mastery — cached/hydrated rings win (offline-with-cache must
                                                                         render the persisted catalog, brief trap 12); shimmer only before
                                                                         the FIRST ever hydration, i.e. catalog still empty (upgrade #1). */}
                                                <GlassCard class={cn('p-4', ANIM)} style="animation-delay: 255ms">
                                                        <p class="text-sm font-medium mb-4">Subject Mastery</p>
                                                        <Show
                                                                when={app.subjects.length > 0}
                                                                fallback={
                                                                        <Show when={!app.contentHydrated}>
                                                                                <div class="grid grid-cols-2 sm:grid-cols-3 gap-4" aria-hidden="true">
                                                                                        <For each={Array.from({ length: 6 })}>
                                                                                                {() => (
                                                                                                        <div class="flex flex-col items-center gap-2 animate-pulse">
                                                                                                                <div class="size-[72px] rounded-full bg-white/[0.04] border border-border"></div>
                                                                                                                <div class="h-3 w-14 rounded bg-white/[0.04]"></div>
                                                                                                        </div>
                                                                                                )}
                                                                                        </For>
                                                                                </div>
                                                                        </Show>
                                                                }
                                                        >
                                                                <div class="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                                                        <For each={app.subjects.slice(0, 6)}>
                                                                                {(s) => {
                                                                                        const v = () => subjectProgress()[s.id] ?? 0
                                                                                        return (
                                                                                                <div class="flex flex-col items-center gap-2">
                                                                                                        <ProgressRing value={v()} size={72} stroke={6} valueClass="text-primary">
                                                                                                                <span class="text-sm tabular">{Math.round(v() * 100)}%</span>
                                                                                                        </ProgressRing>
                                                                                                        <span class="text-xs text-muted-foreground text-center">{s.name}</span>
                                                                                                </div>
                                                                                        )
                                                                                }}
                                                                        </For>
                                                                </div>
                                                        </Show>
                                                </GlassCard>

                                                {/* Recent Activity */}
                                                <GlassCard class={cn('p-4', ANIM)} style="animation-delay: 300ms">
                                                        <p class="text-sm font-medium mb-3">Recent Activity</p>
                                                        <Show
                                                                when={app.activity.length > 0}
                                                                fallback={
                                                                        <Show
                                                                                when={!app.contentHydrated}
                                                                                fallback={
                                                                                        <div class="flex items-center gap-3 py-2 text-muted-foreground">
                                                                                                <span class="grid place-items-center size-8 rounded-lg bg-white/5 shrink-0"><ActivityIcon class="size-4" /></span>
                                                                                                <p class="text-xs">No activity yet — study events will show up here.</p>
                                                                                        </div>
                                                                                }
                                                                        >
                                                                                <div class="space-y-3 max-h-72 pr-1" aria-hidden="true">
                                                                                        <For each={Array.from({ length: 5 })}>
                                                                                                {() => (
                                                                                                        <div class="flex items-start gap-3 animate-pulse">
                                                                                                                <div class="size-8 rounded-lg bg-white/[0.04] border border-border shrink-0"></div>
                                                                                                                <div class="flex-1 space-y-1.5 pt-0.5">
                                                                                                                        <div class="h-3 w-3/4 rounded bg-white/[0.04]"></div>
                                                                                                                        <div class="h-2.5 w-16 rounded bg-white/[0.03]"></div>
                                                                                                                </div>
                                                                                                        </div>
                                                                                                )}
                                                                                        </For>
                                                                                </div>
                                                                        </Show>
                                                                }
                                                        >
                                                                <div class="space-y-3 overflow-y-auto scroll-area max-h-72 pr-1">
                                                                        <For each={app.activity.slice(0, 10)}>
                                                                                {(a) => {
                                                                                        // activity rows are append-only — icon mapping is a one-time
                                                                                        // snapshot per row (untrack marks intent).
                                                                                        const Icon = untrack(() => ACT_ICON[a.type] ?? BookOpen)
                                                                                        return (
                                                                                                <div class="flex items-start gap-3">
                                                                                                        <span class="grid place-items-center size-8 rounded-lg bg-white/5 shrink-0"><Icon class="size-4 text-primary" /></span>
                                                                                                        <div class="min-w-0">
                                                                                                                <p class="text-xs leading-snug">{a.label}</p>
                                                                                                                <p class="text-[12px] text-muted-foreground mt-0.5">
                                                                                                                        {a.minutesAgo < 60 ? `${a.minutesAgo}m ago` : `${Math.round(a.minutesAgo / 60)}h ago`}
                                                                                                                </p>
                                                                                                        </div>
                                                                                                </div>
                                                                                        )
                                                                                }}
                                                                        </For>
                                                                </div>
                                                        </Show>
                                                </GlassCard>

                                                {/* Experience Standing — Level, Rank & Infinite XP Rate */}
                                                <GlassCard class={cn('p-4', ANIM)} style="animation-delay: 345ms">
                                                        <div class="flex items-center justify-between mb-3">
                                                                <p class="text-sm font-medium flex items-center gap-2">
                                                                        <Crown class="size-4 text-primary" aria-hidden="true" />
                                                                        Experience Standing
                                                                </p>
                                                                <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                                appStore.getState().setDashboardView('experience')
                                                                                appStore.getState().setTab('home')
                                                                        }}
                                                                        class="text-xs text-primary hover:underline flex items-center gap-0.5"
                                                                >
                                                                        Open Hub <ChevronRight class="size-3.5" aria-hidden="true" />
                                                                </button>
                                                        </div>

                                                        <div class="rounded-xl surface-well p-3.5 flex flex-col gap-3">
                                                                <div class="flex items-center justify-between gap-3">
                                                                        <div>
                                                                                <p class="text-sm font-semibold text-foreground tabular-nums">
                                                                                        Level {levelInfo().level} · {levelInfo().rankTitle}
                                                                                </p>
                                                                                <p class="text-[12px] text-muted-foreground tabular-nums mt-0.5">
                                                                                        {levelInfo().xpIntoLevel} / {levelInfo().xpForNextLevel} XP to Level {levelInfo().level + 1}
                                                                                </p>
                                                                        </div>
                                                                        <span class="text-xs font-semibold text-primary tabular-nums">
                                                                                {levelInfo().streakMultiplier}x streak
                                                                        </span>
                                                                </div>

                                                                <div class="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                                                                        <div
                                                                                class="h-full rounded-full transition-[width] duration-500"
                                                                                style={`width: ${levelInfo().progressPct}%; background: var(--tint-signal)`}
                                                                        ></div>
                                                                </div>

                                                                <div class="flex items-center justify-between text-[12px] text-muted-foreground tabular-nums">
                                                                        <span>Today: +{app.pointsToday.toLocaleString()} XP</span>
                                                                        <span>Next rank: {levelInfo().nextRankTitle} (Lv. {levelInfo().nextRankLevel})</span>
                                                                </div>
                                                        </div>
                                                </GlassCard>
                                        </aside>

                                        {/* RIGHT — settings (merged surface; the nonce deep-link flash + scroll
                                                                         lives on this wrapper, the group cards live in SettingsPanel) */}
                                        <section
                                                ref={(e) => (settingsRef = e)}
                                                aria-label="Settings"
                                                class={cn(
                                                        'flex-1 min-w-0 lg:h-full lg:overflow-y-auto scroll-area flex flex-col gap-4 lg:pl-1.5 rounded-2xl transition-all duration-500',
                                                        ANIM,
                                                        settingsFlash() && 'ring-1 ring-inset ring-white/30 bg-white/[0.03]'
                                                )}
                                                style="animation-delay: 120ms"
                                        >
                                                <SettingsPanel />
                                        </section>
                                </div>
                        </div>
                </>
        )
}
