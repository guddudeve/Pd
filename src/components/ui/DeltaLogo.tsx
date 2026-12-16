import type { JSX } from '@solidjs/web'
import { cn } from '@/lib/utils'

interface DeltaLogoProps {
  class?: string
}

/**
 * Project Delta emblem — a continuous equilateral triangular spiral ribbon
 * rendered as a translucent tinted channel with a crisp vector outline.
 */
export default function DeltaLogo(props: DeltaLogoProps): JSX.Element {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      class={cn('size-7', props.class)}
      style="filter: drop-shadow(0 0 6px color-mix(in oklch, var(--tint-signal) 26%, transparent))"
      aria-hidden="true"
    >
      <path
        d="M 2.5 35 L 18.9 6.6 Q 20 4.7 21.1 6.6 L 36.4 33.1 Q 37.5 35 35.3 35 L 10.94 35 Q 8.74 35 9.84 33.1 L 20 15.5 L 28.15 29.6 L 18.09 29.6 L 19.82 26.6 L 22.95 26.6 L 20 21.5 L 13.93 32 L 32.3 32 L 20 10.7 L 5.96 35 Z"
        fill="var(--tint-signal)"
        fill-opacity="0.16"
        stroke="var(--tint-signal)"
        stroke-width="1.4"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
    </svg>
  )
}
