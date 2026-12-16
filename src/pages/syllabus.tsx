// ============================================================================
// /syllabus — the Syllabus Tracker (Phase D, rebuild #3 per the user's order).
// Ported faithfully from src/lib/_legacy/pages/syllabus.svelte. Spec:
// CONTRACT.md + UI-BRIEF.md.
// ============================================================================
// KEPT FROM LEGACY: per-subject pills with icons, chapter accordion with
// per-chapter ProgressRing, lecture rows (done / in-progress % / todo
// states) that open the theater, Task 43 search (chapter-title hits stay
// collapsed; lecture/instructor hits force the chapter open and filter its
// lectures), overall ProgressRing + done/total, CSV export.
// PORT-NOTE: svelte-sonner's toast.success → toast(msg, { description }).
import { toast } from '@/lib/toast'
import { playActionTick } from '@/lib/sound'
import { Atom, FlaskConical, Sigma, Dna, Cpu, BookOpen, ChevronDown, Check, Play, PlayCircle, Clock, Download, Plus, X } from '@/components/icons'
import { For, Show, createEffect, createMemo, createSignal, untrack } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { GlassCard, ProgressRing, SearchInput } from '@/components/ui'
import { app } from '@/state/store.solid'
import { appStore } from '@/state/store'
import type { Chapter, SubjectId } from '@/data/content/content-types'
import { cn } from '@/lib/utils'
import type { IconComponent } from '@/lib/icon-type'

export default function SyllabusPage(): JSX.Element {
        const ICONS: Record<string, IconComponent> = { Atom, FlaskConical, Sigma, Dna, Cpu, BookOpen }

        const [subject, setSubject] = createSignal<SubjectId>(untrack(() => app.subjects[0]?.id ?? 'physics'))
        const [openChapter, setOpenChapter] = createSignal<string | null>(null)

        createEffect(
                () => app.subjects,
                (list) => {
                        const current = untrack(() => subject())
                        if (list.length > 0 && !list.some((s) => s.id === current)) {
                                setSubject(list[0]!.id)
                                setOpenChapter(null)
                        }
                },
        )
        // Inline curriculum builder (add subjects, custom topics, and chapters right on /syllabus)
        const [editorOpen, setEditorOpen] = createSignal(false)
        const [inlineChapterOpen, setInlineChapterOpen] = createSignal(false)
        const [newSubjectName, setNewSubjectName] = createSignal('')
        const [newSubjectTopics, setNewSubjectTopics] = createSignal('')
        const [newChapterTitle, setNewChapterTitle] = createSignal('')

        let subjectInputRef: HTMLInputElement | undefined
        let inlineChapterInputRef: HTMLInputElement | undefined

        const showEditor = createMemo(
                () => editorOpen() || (!app.onboardingDone && app.onboardingActive && app.onboardingStep === 1),
        )

        function openSubjectAdder() {
                setEditorOpen(true)
                queueMicrotask(() => {
                        subjectInputRef?.focus()
                        subjectInputRef?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                })
        }

        function openInlineChapterAdder() {
                setInlineChapterOpen(true)
                queueMicrotask(() => {
                        inlineChapterInputRef?.focus()
                        inlineChapterInputRef?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                })
        }

        function handleAddSubject() {
                const name = newSubjectName().trim()
                if (!name) return
                const topics = newSubjectTopics()
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean)
                const created = appStore.getState().addCustomSubjectToCatalog(name, topics)
                if (created) {
                        setSubject(created.id)
                        setOpenChapter(null)
                        setNewSubjectName('')
                        setNewSubjectTopics('')
                        toast('Subject added', { description: `${created.name} added to your syllabus and skill tree.` })
                }
        }

        function handleAddChapter() {
                const title = newChapterTitle().trim()
                if (!title) return
                const activeSub = subject()
                const alreadyExists = appStore
                        .getState()
                        .chapters.some((c) => c.subjectId === activeSub && c.title.toLowerCase() === title.toLowerCase())
                if (alreadyExists) {
                        toast('Chapter already exists', {
                                description: `"${title}" is already in ${app.subjects.find((s) => s.id === activeSub)?.name ?? 'this subject'}.`,
                        })
                        return
                }
                appStore.getState().addChapterToSubject(activeSub, title)
                setNewChapterTitle('')
                setInlineChapterOpen(false)
                toast('Chapter added', { description: `"${title}" added to ${app.subjects.find((s) => s.id === activeSub)?.name ?? 'subject'}.` })
        }

        function handleRemoveSubject(id: SubjectId, name: string) {
                if (app.subjects.length <= 1) return
                appStore.getState().removeSubjectFromCatalog(id)
                toast('Subject removed', { description: `${name} removed from active syllabus.` })
        }

        // Syllabus search (Task 43): filters the chapter accordion of the active
        // subject; chapters that matched only via lecture titles auto-expand and
        // show just the matching lectures. Chapter-title matches stay collapsed.
        const [query, setQuery] = createSignal('')

        const subjectChapters = createMemo(() => app.chapters.filter((c) => c.subjectId === subject()))

        const lectureHit = (videoTitle: string, instructor: string, q: string) =>
                videoTitle.toLowerCase().includes(q) || instructor.toLowerCase().includes(q)

        const searching = createMemo(() => query().trim().length > 0)
        const q = createMemo(() => query().trim().toLowerCase())

        // Visible chapters while searching: chapter-title hits OR any lecture hit
        const visibleChapters = createMemo(() => {
                if (!searching()) return subjectChapters()
                return subjectChapters().filter(
                        (c) =>
                                c.title.toLowerCase().includes(q()) ||
                                app.videos.some((v) => v.chapterId === c.id && lectureHit(v.title, v.instructor, q()))
                )
        })

        // Lectures to render inside a chapter row while searching
        function lecturesFor(chapterId: string, chapterTitle: string) {
                const vids = app.videos.filter((v) => v.chapterId === chapterId)
                if (!searching()) return vids
                if (chapterTitle.toLowerCase().includes(q())) return vids // chapter-level hit → keep the full list
                return vids.filter((v) => lectureHit(v.title, v.instructor, q()))
        }

        // A chapter row is force-opened while searching when the hit came from
        // its lectures (the user needs to SEE them); pure title hits stay closed.
        function autoOpen(chapterId: string, chapterTitle: string) {
                if (!searching()) return openChapter() === chapterId
                if (chapterTitle.toLowerCase().includes(q())) return openChapter() === chapterId
                return app.videos.some((v) => v.chapterId === chapterId && lectureHit(v.title, v.instructor, q()))
        }

        function chapterStats(cid: string) {
                const vids = app.videos.filter((v) => v.chapterId === cid)
                const done = vids.filter((v) => app.videoProgress[v.id]?.completed).length
                return { total: vids.length, done, pct: vids.length ? done / vids.length : 0 }
        }

        const overall = createMemo(() => {
                const vids = app.videos.filter((v) => v.subjectId === subject())
                const done = vids.filter((v) => app.videoProgress[v.id]?.completed).length
                return { total: vids.length, done, pct: vids.length ? done / vids.length : 0 }
        })

        // Export the active subject's chapter-by-chapter progress as CSV
        function exportCsv() {
                const sub = app.subjects.find((s) => s.id === subject())
                const rows = [
                        ['Chapter', 'Title', 'Topics Done', 'Topics Total', 'Completion %', 'Duration (min)'],
                        ...subjectChapters().map((c) => {
                                const st = chapterStats(c.id)
                                return [String(c.number), c.title, String(st.done), String(st.total), `${Math.round(st.pct * 100)}%`, String(c.durationMin)]
                        }),
                        [],
                        ['TOTAL', sub?.name ?? subject(), String(overall().done), String(overall().total), `${Math.round(overall().pct * 100)}%`, ''],
                ]
                const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `${subject()}-syllabus-progress.csv`
                a.click()
                URL.revokeObjectURL(url)
                toast('Syllabus exported', { description: `${sub?.name} progress saved as CSV.` })
        }

        function checkOffVideo(videoId: string, title: string, e: MouseEvent) {
                e.stopPropagation()
                const already = Boolean(appStore.getState().videoProgress[videoId]?.completed)
                if (already) {
                        playActionTick(app.soundEnabled)
                        appStore.getState().openTheater(videoId)
                        return
                }
                appStore.getState().markVideoComplete(videoId)
                toast('Lesson checked off', { description: `Completed "${title}"` })
        }

        function checkOffChapter(chapterId: string, title: string, e: MouseEvent) {
                e.stopPropagation()
                const pending = app.videos.filter(
                        (v) => v.chapterId === chapterId && !app.videoProgress[v.id]?.completed,
                )
                if (pending.length === 0) return
                for (const v of pending) {
                        appStore.getState().markVideoComplete(v.id)
                }
                toast('Chapter completed', {
                        description: `${pending.length} lesson${pending.length === 1 ? '' : 's'} checked off in "${title}"`,
                })
        }

        // PORT-NOTE: the {#each} row's {@const st / open / vids} deriveds become a
        // local component with thunks so they stay reactive (search + accordion).
        function ChapterRow(props: { c: Chapter }): JSX.Element {
                const st = () => chapterStats(props.c.id)
                const open = () => autoOpen(props.c.id, props.c.title)
                const vids = () => lecturesFor(props.c.id, props.c.title)

                return (
                        <div class="rounded-xl surface-well overflow-hidden">
                                <div class="flex items-center gap-2 pr-3">
                                        <button
                                                type="button"
                                                onClick={() => {
                                                        playActionTick(app.soundEnabled)
                                                        setOpenChapter((oc) => (oc === props.c.id ? null : props.c.id))
                                                }}
                                                class="flex-1 min-w-0 flex items-center gap-3 p-3 hover:bg-white/[0.04] text-left transition-colors"
                                                aria-expanded={open() ? 'true' : 'false'}
                                        >
                                                <ProgressRing value={st().pct} size={40} stroke={4} glow={st().pct === 1} valueClass={st().pct === 1 ? 'text-primary' : undefined}>
                                                        <Show when={st().pct === 1} fallback={<span class="text-[11.5px] tabular">{Math.round(st().pct * 100)}</span>}>
                                                                <Check class="size-4 text-primary" />
                                                        </Show>
                                                </ProgressRing>
                                                <div class="min-w-0 flex-1">
                                                        <p class="text-sm font-medium truncate">{props.c.number}. {props.c.title}</p>
                                                        <p class="text-[12px] text-muted-foreground flex items-center gap-2 tabular-nums">
                                                                <span>{searching() ? `${vids().length} matching` : `${st().done}/${st().total} topics`}</span>
                                                                <span aria-hidden="true">·</span>
                                                                <span class="flex items-center gap-1"><Clock class="size-3" /> {props.c.durationMin}m</span>
                                                        </p>
                                                </div>
                                                <ChevronDown class={cn('size-4 text-muted-foreground transition-transform shrink-0', open() && 'rotate-180')} />
                                        </button>

                                        <Show when={st().total > 0 && st().done < st().total}>
                                                <button
                                                        type="button"
                                                        onClick={(e) => checkOffChapter(props.c.id, props.c.title, e)}
                                                        title={`Mark all remaining lessons in ${props.c.title} complete`}
                                                        class="hidden sm:inline-flex items-center gap-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors whitespace-nowrap shrink-0"
                                                >
                                                        <Check class="size-3 text-primary" aria-hidden="true" />
                                                        <span>Check chapter</span>
                                                </button>
                                        </Show>
                                </div>
                                <Show when={open()}>
                                        <div class="border-t border-white/[0.06] divide-y divide-white/[0.05]">
                                                <For each={vids()}>
                                                        {(v) => {
                                                                const p = () => app.videoProgress[v.id]
                                                                return (
                                                                        <div class="flex items-center gap-2.5 px-4 py-2.5 pl-4 hover:bg-white/[0.04] transition-colors">
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={(e) => checkOffVideo(v.id, v.title, e)}
                                                                                        aria-label={p()?.completed ? `Watch ${v.title}` : `Mark ${v.title} complete (+XP)`}
                                                                                        title={p()?.completed ? 'Completed — click to watch' : 'Check off lesson (+XP)'}
                                                                                        class={cn(
                                                                                                'grid place-items-center size-6 rounded-md shrink-0 transition-transform active:scale-90',
                                                                                                p()?.completed
                                                                                                        ? 'bg-primary text-primary-foreground'
                                                                                                        : 'bg-white/[0.08] text-muted-foreground hover:bg-white/[0.16] hover:text-foreground',
                                                                                        )}
                                                                                >
                                                                                        <Check class="size-3.5" aria-hidden="true" />
                                                                                </button>

                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => appStore.getState().openTheater(v.id)}
                                                                                        class="flex-1 min-w-0 flex items-center gap-2.5 text-left group"
                                                                                >
                                                                                        <span class={cn('text-sm flex-1 min-w-0 truncate transition-colors', p()?.completed ? 'text-muted-foreground line-through' : 'text-foreground group-hover:text-white')}>
                                                                                                {v.title}
                                                                                        </span>
                                                                                        <Show when={p() && p()!.fraction > 0 && !p()?.completed}>
                                                                                                <span class="flex items-center gap-1 text-[12px] text-primary tabular-nums shrink-0">
                                                                                                        <PlayCircle class="size-3.5" aria-hidden="true" />
                                                                                                        {Math.round(p()!.fraction * 100)}%
                                                                                                </span>
                                                                                        </Show>
                                                                                        <span class="hidden sm:inline text-[12px] text-muted-foreground shrink-0">{v.instructor}</span>
                                                                                        <Play class="size-3.5 text-muted-foreground/70 group-hover:text-foreground shrink-0" aria-hidden="true" />
                                                                                </button>
                                                                        </div>
                                                                )
                                                        }}
                                                </For>
                                        </div>
                                </Show>
                        </div>
                )
        }

        return (
                <>
                        <h1 class="sr-only">Syllabus Tracker</h1>

                        <div class="h-full flex flex-col gap-4">
                                {/* No page header (Task 23) — controls right-aligned */}
                                <div class="flex items-center justify-between flex-wrap gap-3">
                                        <button
                                                type="button"
                                                onClick={() => setEditorOpen(!editorOpen())}
                                                class={cn(
                                                        'flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors',
                                                        showEditor()
                                                                ? 'elev-1 font-semibold'
                                                                : 'surface-well hover:bg-white/[0.08]',
                                                )}
                                                style={showEditor() ? 'background: var(--tint-signal); color: var(--tint-signal-foreground)' : undefined}
                                        >
                                                <Plus class="size-3.5" aria-hidden="true" />
                                                <span>{showEditor() ? 'Hide subject builder' : 'Add subjects & chapters'}</span>
                                        </button>

                                        <div class="flex items-center gap-3 ml-auto">
                                                <button
                                                        onClick={exportCsv}
                                                        class="flex items-center gap-2 rounded-lg surface-well hover:bg-white/[0.08] px-3.5 py-2 text-xs font-medium transition-colors"
                                                        aria-label={`Export ${subject()} progress as CSV`}
                                                >
                                                        <Download class="size-3.5" /> Export CSV
                                                </button>
                                                <ProgressRing value={overall().pct} size={48} stroke={5} glow>
                                                        <span class="text-[12px] tabular">{Math.round(overall().pct * 100)}%</span>
                                                </ProgressRing>
                                                <div class="text-sm">
                                                        <p class="tabular font-medium">{overall().done}/{overall().total}</p>
                                                        <p class="text-[12px] text-muted-foreground">topics done</p>
                                                </div>
                                        </div>
                                </div>

                                <Show when={showEditor()}>
                                        <GlassCard data-guide="syllabus-editor" class="p-4 flex flex-col gap-3">
                                                <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                                                        <label class="md:col-span-4 block">
                                                                <span class="block text-[11.5px] uppercase tracking-wide text-muted-foreground mb-1">
                                                                        New subject name
                                                                </span>
                                                                <input
                                                                        ref={(el) => { subjectInputRef = el }}
                                                                        value={newSubjectName()}
                                                                        onInput={(e) => setNewSubjectName(e.currentTarget.value)}
                                                                        onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') {
                                                                                        e.preventDefault()
                                                                                        handleAddSubject()
                                                                                }
                                                                        }}
                                                                        placeholder="e.g. Organic Chemistry, Macroeconomics"
                                                                        class="w-full rounded-xl border border-border bg-white/5 px-3 py-2 text-sm outline-none focus:border-primary/60 placeholder:text-muted-foreground/50"
                                                                />
                                                        </label>
                                                        <label class="md:col-span-6 block">
                                                                <span class="block text-[11.5px] uppercase tracking-wide text-muted-foreground mb-1">
                                                                        Chapters / topics (optional, comma-separated)
                                                                </span>
                                                                <input
                                                                        value={newSubjectTopics()}
                                                                        onInput={(e) => setNewSubjectTopics(e.currentTarget.value)}
                                                                        onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') {
                                                                                        e.preventDefault()
                                                                                        handleAddSubject()
                                                                                }
                                                                        }}
                                                                        placeholder="Leave blank or list topics separated by commas"
                                                                        class="w-full rounded-xl border border-border bg-white/5 px-3 py-2 text-sm outline-none focus:border-primary/60 placeholder:text-muted-foreground/50"
                                                                />
                                                        </label>
                                                        <div class="md:col-span-2 flex justify-end">
                                                                <button
                                                                        type="button"
                                                                        onClick={handleAddSubject}
                                                                        disabled={!newSubjectName().trim()}
                                                                        class="w-full flex items-center justify-center gap-1.5 rounded-xl bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-opacity"
                                                                >
                                                                        <Plus class="size-3.5" aria-hidden="true" />
                                                                        <span>Add subject</span>
                                                                </button>
                                                        </div>
                                                </div>

                                                <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                                                        <input
                                                                value={newChapterTitle()}
                                                                onInput={(e) => setNewChapterTitle(e.currentTarget.value)}
                                                                onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') {
                                                                                e.preventDefault()
                                                                                handleAddChapter()
                                                                        }
                                                                }}
                                                                placeholder={`Add another chapter to ${app.subjects.find((s) => s.id === subject())?.name ?? 'this subject'}…`}
                                                                class="flex-1 min-w-[200px] rounded-xl border border-border bg-white/5 px-3 py-1.5 text-xs sm:text-sm outline-none focus:border-primary/60 placeholder:text-muted-foreground/50"
                                                        />
                                                        <button
                                                                type="button"
                                                                onClick={handleAddChapter}
                                                                disabled={!newChapterTitle().trim()}
                                                                class="rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-40 transition-colors"
                                                        >
                                                                Add chapter
                                                        </button>
                                                </div>
                                        </GlassCard>
                                </Show>

                                <div class="flex items-center gap-3 flex-wrap justify-between">
                                        <div class="flex items-center gap-2 flex-wrap">
                                                <For each={app.subjects}>
                                                        {(s) => {
                                                                // subject rows are static catalog entries — one-time snapshot
                                                                // (untrack marks intent for STRICT_READ_UNTRACKED).
                                                                const Icon = untrack(() => ICONS[s.icon] ?? BookOpen)
                                                                const active = () => subject() === s.id
                                                                return (
                                                                        <div
                                                                                class={cn(
                                                                                        'inline-flex items-center rounded-lg transition-all',
                                                                                        active() ? 'elev-1 font-semibold' : 'surface-well text-muted-foreground hover:text-foreground hover:bg-white/[0.08]'
                                                                                )}
                                                                                style={active() ? 'background: var(--tint-signal); color: var(--tint-signal-foreground)' : undefined}
                                                                        >
                                                                                <button
                                                                                        onClick={() => { playActionTick(app.soundEnabled); setSubject(s.id); setOpenChapter(null) }}
                                                                                        class="flex items-center gap-2 px-3.5 py-2 text-xs font-medium"
                                                                                        aria-pressed={active() ? 'true' : 'false'}
                                                                                >
                                                                                        {Icon && <Icon class="size-3.5" />} {s.name}
                                                                                </button>
                                                                                <Show when={showEditor() && app.subjects.length > 1}>
                                                                                        <button
                                                                                                type="button"
                                                                                                onClick={() => handleRemoveSubject(s.id, s.name)}
                                                                                                aria-label={`Remove ${s.name}`}
                                                                                                title={`Remove ${s.name}`}
                                                                                                class={cn(
                                                                                                        'pr-2.5 pl-0.5 py-2 transition-opacity hover:opacity-100 opacity-75',
                                                                                                        active() ? 'opacity-90' : 'text-muted-foreground hover:text-foreground',
                                                                                                )}
                                                                                        >
                                                                                                <X class="size-3" aria-hidden="true" />
                                                                                        </button>
                                                                                </Show>
                                                                        </div>
                                                                )
                                                        }}
                                                                </For>
                                                                <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                                if (showEditor()) {
                                                                                        setEditorOpen(false)
                                                                                } else {
                                                                                        openSubjectAdder()
                                                                                }
                                                                        }}
                                                                        class={cn(
                                                                                'inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                                                                                showEditor()
                                                                                        ? 'border-transparent'
                                                                                        : 'border-white/20 bg-white/[0.03] text-foreground/85 hover:bg-white/[0.08] hover:border-white/35',
                                                                        )}
                                                                        style={showEditor() ? 'background: var(--tint-signal); color: var(--tint-signal-foreground)' : undefined}
                                                                >
                                                                        <Plus class="size-3.5" aria-hidden="true" />
                                                                        <span>Add subject</span>
                                                                </button>
                                                        </div>
                                                        <SearchInput value={query()} onInput={setQuery} placeholder={`Search ${app.subjects.find((s) => s.id === subject())?.name ?? ''} syllabus…`} class="w-full sm:w-60" />
                                                </div>

                                                <GlassCard class="flex-1 overflow-y-auto scroll-area p-2.5 flex flex-col gap-2">
                                                        <div class="flex items-center justify-between gap-2 px-1.5 pt-0.5 pb-1 border-b border-border/50">
                                                                <p class="text-[12px] text-muted-foreground tabular-nums">
                                                                        {app.subjects.find((s) => s.id === subject())?.name ?? 'Subject'} · {subjectChapters().length} {subjectChapters().length === 1 ? 'chapter' : 'chapters'}
                                                                </p>
                                                                <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                                if (inlineChapterOpen()) {
                                                                                        setInlineChapterOpen(false)
                                                                                } else {
                                                                                        openInlineChapterAdder()
                                                                                }
                                                                        }}
                                                                        class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white/[0.05] hover:bg-white/[0.12] px-3 py-1.5 text-xs font-medium text-foreground transition-colors whitespace-nowrap shrink-0"
                                                                >
                                                                        <Plus class="size-3.5 text-primary" aria-hidden="true" />
                                                                        <span>{inlineChapterOpen() ? 'Cancel' : 'Add chapter'}</span>
                                                                </button>
                                                        </div>

                                                        <Show when={inlineChapterOpen()}>
                                                                <div class="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] p-2.5">
                                                                        <input
                                                                                ref={(el) => { inlineChapterInputRef = el }}
                                                                                value={newChapterTitle()}
                                                                                onInput={(e) => setNewChapterTitle(e.currentTarget.value)}
                                                                                onKeyDown={(e) => {
                                                                                        if (e.key === 'Enter') {
                                                                                                e.preventDefault()
                                                                                                handleAddChapter()
                                                                                        } else if (e.key === 'Escape') {
                                                                                                setInlineChapterOpen(false)
                                                                                        }
                                                                                }}
                                                                                placeholder={`New chapter title for ${app.subjects.find((s) => s.id === subject())?.name ?? 'this subject'}…`}
                                                                                class="flex-1 min-w-[200px] rounded-lg border border-border bg-white/5 px-3 py-2 text-xs sm:text-sm outline-none focus:border-primary/60 placeholder:text-muted-foreground/50"
                                                                        />
                                                                        <button
                                                                                type="button"
                                                                                onClick={handleAddChapter}
                                                                                disabled={!newChapterTitle().trim()}
                                                                                class="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                                                                        >
                                                                                <Plus class="size-3.5" aria-hidden="true" />
                                                                                <span>Save chapter</span>
                                                                        </button>
                                                                </div>
                                                        </Show>

                                                        <div class="space-y-1.5">
                                                                <Show
                                                                        when={searching() && visibleChapters().length === 0}
                                                                        fallback={
                                                                                <>
                                                                                        <Show when={searching()}>
                                                                                                <p class="text-[12px] text-muted-foreground px-1 pb-1 tabular">
                                                                                                        {visibleChapters().length} of {subjectChapters().length} chapters
                                                                                                </p>
                                                                                        </Show>
                                                                                        <For each={visibleChapters()}>
                                                                                                {(c) => <ChapterRow c={c} />}
                                                                                        </For>
                                                                                </>
                                                                        }
                                                                >
                                                                        <div class="py-10 text-center">
                                                                                <p class="text-sm text-muted-foreground">No chapters match “{query().trim()}” in this subject.</p>
                                                                                <p class="text-[12px] text-muted-foreground/70 mt-1">Try another subject, or a lecture / instructor name.</p>
                                                                        </div>
                                                                </Show>
                                                        </div>
                                                </GlassCard>
                                        </div>
                                </>
                        )
                }
