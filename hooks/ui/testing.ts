/** A plain element table for the board pieces' own tests: each element is its props, typed. */
import type { Ui } from './tokens'

type Node = { type: string; props: Record<string, unknown> & { children?: unknown } }

const element = (type: string) => (props: Record<string, unknown>) => ({ type, props })

export const fakeUi = { Box: element('Box'), Text: element('Text'), Button: element('Button'), Input: element('Input'), Progress: element('Progress') } as unknown as Ui

const childrenOf = (node: unknown): unknown[] => {
  const kids = (node as Node).props?.children
  return (Array.isArray(kids) ? kids.flat(Infinity) : [kids]).filter(k => k !== undefined && k !== null && k !== false)
}

/** Every element of the tree, depth first. */
export function all(node: unknown): Node[] {
  if (typeof node !== 'object' || node === null) return []
  return [node as Node, ...childrenOf(node).flatMap(all)]
}

/** The text an element draws: its string children joined. */
export const textOf = (node: unknown): string =>
  typeof node === 'string' || typeof node === 'number' ? String(node) : childrenOf(node).map(textOf).join('')

/** The first element of `type` whose text matches. */
export const find = (tree: unknown, type: string, text?: string | RegExp): Node | undefined =>
  all(tree).find(n => n.type === type && (text === undefined || (typeof text === 'string' ? textOf(n) === text : text.test(textOf(n)))))

/** The element the key addresses. */
export const byKey = (tree: unknown, key: string): Node | undefined => all(tree).find(n => n.props.key === key)
