import { For } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'

interface SegmentedProps<T extends string> {
	options: { value: T; label: string }[]
	value: T
	onchange: (v: T) => void
	compact?: boolean
	blend?: boolean
}

export default function Segmented<T extends string>(props: SegmentedProps<T>): JSX.Element {
	return (
		<div
			class={cn(
				'inline-flex items-center',
				props.blend
					? 'gap-0.5 rounded-lg bg-transparent border-0 p-0'
					: cn('rounded-full bg-white/5 border border-border', props.compact ? 'gap-0.5 p-0.5' : 'gap-1 p-1'),
			)}
		>
			<For each={props.options}>
				{(o) => (
					<button
						type="button"
						aria-pressed={props.value === o.value ? 'true' : 'false'}
						onClick={() => props.onchange(o.value)}
						class={cn(
							'transition-colors whitespace-nowrap shrink-0',
							props.blend
								? cn(
										'px-2 py-1 text-[12px] bg-transparent',
										props.value === o.value
											? 'text-white font-semibold'
											: 'text-white/50 font-medium hover:text-white/85',
									)
								: cn(
										'rounded-full font-medium',
										props.compact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-xs',
										props.value === o.value ? 'bg-cream text-cream-foreground' : 'text-muted-foreground hover:text-foreground',
									),
						)}
					>
						{o.label}
					</button>
				)}
			</For>
		</div>
	)
}
