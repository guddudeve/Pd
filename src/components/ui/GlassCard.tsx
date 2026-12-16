import { omit } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'

// PORT-NOTE: the Svelte source typed the `...rest` bucket as
// `Record<string, unknown>`; it maps to Solid's div attribute types so the
// spread stays strictly typed (same call-site surface). The rest is a
// reactive `omit()` view — Solid 2.0's replacement for splitProps.
type GlassCardProps = {
	class?: string
	strong?: boolean
	focal?: boolean
	children?: JSX.Element
} & JSX.HTMLAttributes<HTMLDivElement>

export default function GlassCard(props: GlassCardProps): JSX.Element {
	const rest = omit(props, 'class', 'strong', 'focal', 'children')

	return (
		<div
			class={cn(
				props.focal ? 'glass-focal' : props.strong ? 'glass-strong elev-1' : 'glass elev-1',
				'rounded-2xl',
				props.class,
			)}
			{...rest}
		>
			{props.children}
		</div>
	)
}
