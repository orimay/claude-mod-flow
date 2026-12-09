import type { Elements, RenderSurface } from 'claude-code'

/** The element table a board piece draws with: what `$.ui.resolve(e)` hands the pane or the band. */
export type Ui = Elements[RenderSurface]

/** Spacing by the engine's named steps, so each surface applies its own scale. A group stands
 * apart about twice as far as the rows inside it. */
export const SPACE = { row: 'xs', group: 'md', inline: 'sm' } as const

/** The three text tiers, by theme key: what is read first, what explains it, what is past. */
export const TONE = { primary: 'text', secondary: 'subtle', tertiary: 'inactive' } as const

/** The cells of the column a row's mark sits in, so every row's text starts in one column. */
export const MARK_CELLS = 2

/** Whether a piece shows its details: its default, flipped when the person toggled it. */
export const isShown = (toggled: ReadonlySet<string>, key: string, isDefault: boolean): boolean => isDefault !== toggled.has(key)

/** What a piece calls to flip its details, by its key. */
export type Toggle = (key: string) => void
