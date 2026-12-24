import { Chess } from 'chess.js'
import { describeMove, type LineStep } from './explainMove'

export interface VariationNode {
  id: string
  anchorPly: number
  parentId: string | null
  /** 1 for root moves directly off `anchorPly`, `parent.plyOffset + 1` for deeper moves. */
  plyOffset: number
  uci: string
  san: string
  from: string
  to: string
  fenBefore: string
  fenAfter: string
  step: LineStep
  childrenIds: readonly string[]
}

export interface VariationTree {
  nodes: Readonly<Record<string, VariationNode>>
  rootsByPly: Readonly<Record<number, readonly string[]>>
  /** Active main-game anchor ply while exploring a variation (`null` when on the main game line). */
  activeAnchorPly: number | null
  /** FEN at `activeAnchorPly` before any variation moves. */
  activeAnchorFen: string | null
  /** Active root branch id at `activeAnchorPly` (kept even when stepped back to cursor 0). */
  activeBranchRootId: string | null
  /** Currently selected node (`null` when on the main game line or stepped back to anchor root). */
  activeNodeId: string | null
  /** Last visited child per node so `stepVariationForward` follows the user's chosen sub-branch. */
  preferredChildByNode: Readonly<Record<string, string>>
  nextId: number
}

export interface ActiveVariationLine {
  anchorPly: number
  anchorFen: string
  rootId: string
  /** Full variation line from the root branch through the preferred forward continuation. */
  nodes: VariationNode[]
  /** `0` when stepped back to `anchorFen`, `1..nodes.length` when positioned at `nodes[cursor - 1]`. */
  cursor: number
}

/** Creates an empty, immutable multi-branch What-If variation tree. */
export function createVariationTree(): VariationTree {
  return {
    nodes: {},
    rootsByPly: {},
    activeAnchorPly: null,
    activeAnchorFen: null,
    activeBranchRootId: null,
    activeNodeId: null,
    preferredChildByNode: {},
    nextId: 1,
  }
}

function parseUciMove(
  fen: string,
  rawUci: string,
): { uci: string; san: string; from: string; to: string; fenAfter: string; step: LineStep } | null {
  const trimmed = rawUci.trim().toLowerCase()
  if (trimmed.length < 4 || trimmed.length > 5) return null
  const from = trimmed.slice(0, 2)
  const to = trimmed.slice(2, 4)
  const promotion = trimmed.length === 5 ? trimmed.slice(4, 5) : undefined
  try {
    const chess = new Chess(fen)
    const move = chess.move({ from, to, promotion })
    const details = describeMove(fen, move.lan)
    if (!details) return null
    return {
      uci: move.lan,
      san: move.san,
      from: move.from,
      to: move.to,
      fenAfter: details.fenAfter,
      step: { fenBefore: fen, fenAfter: details.fenAfter, move: details },
    }
  } catch {
    return null
  }
}

function findRootNode(tree: VariationTree, node: VariationNode): VariationNode {
  let current = node
  while (current.parentId !== null) {
    const parent = tree.nodes[current.parentId]
    if (!parent) break
    current = parent
  }
  return current
}

function buildPreferredUpdates(tree: VariationTree, target: VariationNode): Record<string, string> {
  const next = { ...tree.preferredChildByNode }
  let cur: VariationNode | undefined = target
  while (cur && cur.parentId !== null) {
    next[cur.parentId] = cur.id
    cur = tree.nodes[cur.parentId]
  }
  return next
}

/**
 * Plays a UCI move inside the What-If variation tree:
 * - If `activeNodeId` belongs to `anchorPly` and `activeNode.fenAfter === anchorFen`, extends or
 *   sub-branches under `activeNode`.
 * - Otherwise opens (or selects an existing matching) root sibling branch directly at `anchorPly`
 *   from `anchorFen`.
 * - Returns `tree` unchanged if `uci` is illegal in the resolved position.
 */
export function playVariationMove(
  tree: VariationTree,
  anchorPly: number,
  anchorFen: string,
  uci: string,
): VariationTree {
  const activeNode = tree.activeNodeId ? (tree.nodes[tree.activeNodeId] ?? null) : null
  const continueFromActive =
    activeNode !== null && activeNode.anchorPly === anchorPly && activeNode.fenAfter === anchorFen

  const parentNode = continueFromActive ? activeNode : null
  const baseFen = parentNode ? parentNode.fenAfter : anchorFen

  const parsed = parseUciMove(baseFen, uci)
  if (!parsed) return tree

  const siblingIds = parentNode ? parentNode.childrenIds : (tree.rootsByPly[anchorPly] ?? [])
  for (const siblingId of siblingIds) {
    const existing = tree.nodes[siblingId]
    if (existing && existing.fenBefore === baseFen && existing.uci === parsed.uci) {
      return selectVariationNode(tree, existing.id)
    }
  }

  const newId = `v${tree.nextId}`
  const newNode: VariationNode = {
    id: newId,
    anchorPly,
    parentId: parentNode ? parentNode.id : null,
    plyOffset: parentNode ? parentNode.plyOffset + 1 : 1,
    uci: parsed.uci,
    san: parsed.san,
    from: parsed.from,
    to: parsed.to,
    fenBefore: baseFen,
    fenAfter: parsed.fenAfter,
    step: parsed.step,
    childrenIds: [],
  }

  const nextNodes: Record<string, VariationNode> = {
    ...tree.nodes,
    [newId]: newNode,
  }
  const nextRootsByPly: Record<number, readonly string[]> = { ...tree.rootsByPly }

  if (parentNode) {
    nextNodes[parentNode.id] = {
      ...parentNode,
      childrenIds: [...parentNode.childrenIds, newId],
    }
  } else {
    nextRootsByPly[anchorPly] = [...(tree.rootsByPly[anchorPly] ?? []), newId]
  }

  const rootNode = parentNode ? findRootNode({ ...tree, nodes: nextNodes }, newNode) : newNode
  const nextPreferred = buildPreferredUpdates({ ...tree, nodes: nextNodes }, newNode)

  return {
    nodes: nextNodes,
    rootsByPly: nextRootsByPly,
    activeAnchorPly: anchorPly,
    activeAnchorFen: rootNode.fenBefore,
    activeBranchRootId: rootNode.id,
    activeNodeId: newId,
    preferredChildByNode: nextPreferred,
    nextId: tree.nextId + 1,
  }
}

/** Appends a sequence of UCI moves starting from the current active node or `anchorFen`. */
export function playVariationLine(
  tree: VariationTree,
  anchorPly: number,
  startFen: string,
  ucis: readonly string[],
): VariationTree {
  let next = tree
  let currentFen = startFen
  for (const uci of ucis) {
    const updated = playVariationMove(next, anchorPly, currentFen, uci)
    if (updated === next || !updated.activeNodeId) break
    const node = updated.nodes[updated.activeNodeId]
    if (!node) break
    next = updated
    currentFen = node.fenAfter
  }
  return next
}

/** Selects an existing node in the variation tree as the active board position. */
export function selectVariationNode(tree: VariationTree, nodeId: string): VariationTree {
  const target = tree.nodes[nodeId]
  if (!target) return tree
  const root = findRootNode(tree, target)
  const preferredChildByNode = buildPreferredUpdates(tree, target)
  return {
    ...tree,
    activeAnchorPly: target.anchorPly,
    activeAnchorFen: root.fenBefore,
    activeBranchRootId: root.id,
    activeNodeId: target.id,
    preferredChildByNode,
  }
}

/** Steps one half-move back toward the anchor position without discarding any branches. */
export function stepVariationBack(tree: VariationTree): VariationTree {
  if (!tree.activeNodeId) return tree
  const current = tree.nodes[tree.activeNodeId]
  if (!current) return tree

  if (current.parentId !== null) {
    const parent = tree.nodes[current.parentId]
    if (!parent) return tree
    return {
      ...tree,
      activeNodeId: parent.id,
      preferredChildByNode: {
        ...tree.preferredChildByNode,
        [parent.id]: current.id,
      },
    }
  }

  return {
    ...tree,
    activeAnchorPly: current.anchorPly,
    activeAnchorFen: current.fenBefore,
    activeBranchRootId: current.id,
    activeNodeId: null,
  }
}

/** Steps one half-move forward along the active branch's preferred (or first) continuation. */
export function stepVariationForward(tree: VariationTree): VariationTree {
  if (tree.activeNodeId === null) {
    if (tree.activeAnchorPly === null) return tree
    const roots = tree.rootsByPly[tree.activeAnchorPly] ?? []
    const rootId =
      tree.activeBranchRootId && roots.includes(tree.activeBranchRootId)
        ? tree.activeBranchRootId
        : (roots[0] ?? null)
    return rootId ? selectVariationNode(tree, rootId) : tree
  }

  const current = tree.nodes[tree.activeNodeId]
  if (!current || current.childrenIds.length === 0) return tree
  const preferred = tree.preferredChildByNode[current.id]
  const nextChildId =
    preferred && current.childrenIds.includes(preferred) ? preferred : current.childrenIds[0]!
  return selectVariationNode(tree, nextChildId)
}

/** Resets the cursor inside the active branch back to the anchor position (`cursor = 0`). */
export function resetVariationToAnchor(tree: VariationTree): VariationTree {
  if (tree.activeAnchorPly === null || tree.activeNodeId === null) return tree
  return {
    ...tree,
    activeNodeId: null,
  }
}

/** Moves along the active line; `0` is its anchor. Out-of-range cursors are clamped. */
export function stepVariationTo(tree: VariationTree, cursor: number): VariationTree {
  const line = getActiveVariationLine(tree)
  if (!line) return tree
  const target = Math.max(0, Math.min(line.nodes.length, cursor))
  if (target === line.cursor) return tree
  if (target === 0) return resetVariationToAnchor(tree)
  return selectVariationNode(tree, line.nodes[target - 1]!.id)
}

/**
 * A tree holding one known line as its first branch, open at `cursor` moves into it. For exploring
 * without a game around it, so the anchor is the line's own start.
 */
export function variationFromLine(
  startFen: string,
  ucis: readonly string[],
  cursor: number,
): VariationTree {
  const [, turn, , , , move] = startFen.split(' ')
  const anchorPly = (Math.max(1, Number(move) || 1) - 1) * 2 + (turn === 'b' ? 1 : 0)
  const tree = playVariationLine(createVariationTree(), anchorPly, startFen, ucis)
  return stepVariationTo(tree, cursor)
}

/** Exits sandbox exploration back to the main game while keeping all recorded branches intact. */
export function exitVariation(tree: VariationTree): VariationTree {
  if (
    tree.activeAnchorPly === null &&
    tree.activeAnchorFen === null &&
    tree.activeBranchRootId === null &&
    tree.activeNodeId === null
  ) {
    return tree
  }
  return {
    ...tree,
    activeAnchorPly: null,
    activeAnchorFen: null,
    activeBranchRootId: null,
    activeNodeId: null,
  }
}

/** Deletes `nodeId` and its entire descendant subtree, adjusting active selection cleanly. */
export function deleteVariationBranch(tree: VariationTree, nodeId: string): VariationTree {
  const target = tree.nodes[nodeId]
  if (!target) return tree

  const toDelete = new Set<string>()
  const stack = [nodeId]
  while (stack.length > 0) {
    const id = stack.pop()!
    if (toDelete.has(id)) continue
    toDelete.add(id)
    const node = tree.nodes[id]
    if (node) {
      for (const childId of node.childrenIds) stack.push(childId)
    }
  }

  const nextNodes: Record<string, VariationNode> = {}
  for (const [id, node] of Object.entries(tree.nodes)) {
    if (!toDelete.has(id)) nextNodes[id] = node
  }

  const nextRootsByPly: Record<number, readonly string[]> = { ...tree.rootsByPly }
  if (target.parentId !== null) {
    const parent = nextNodes[target.parentId]
    if (parent) {
      nextNodes[parent.id] = {
        ...parent,
        childrenIds: parent.childrenIds.filter((id) => !toDelete.has(id)),
      }
    }
  } else {
    const remainingRoots = (tree.rootsByPly[target.anchorPly] ?? []).filter(
      (id) => !toDelete.has(id),
    )
    if (remainingRoots.length > 0) {
      nextRootsByPly[target.anchorPly] = remainingRoots
    } else {
      delete nextRootsByPly[target.anchorPly]
    }
  }

  const nextPreferred: Record<string, string> = {}
  for (const [parentId, childId] of Object.entries(tree.preferredChildByNode)) {
    if (!toDelete.has(parentId) && !toDelete.has(childId)) {
      nextPreferred[parentId] = childId
    }
  }

  const baseTree: VariationTree = {
    ...tree,
    nodes: nextNodes,
    rootsByPly: nextRootsByPly,
    preferredChildByNode: nextPreferred,
  }

  const activeDeleted =
    (tree.activeNodeId !== null && toDelete.has(tree.activeNodeId)) ||
    (tree.activeBranchRootId !== null && toDelete.has(tree.activeBranchRootId))

  if (!activeDeleted) return baseTree

  if (target.parentId !== null && nextNodes[target.parentId]) {
    return selectVariationNode(baseTree, target.parentId)
  }

  const remainingAtPly = nextRootsByPly[target.anchorPly] ?? []
  if (tree.activeAnchorPly === target.anchorPly && remainingAtPly.length > 0) {
    return selectVariationNode(baseTree, remainingAtPly[0]!)
  }

  return exitVariation(baseTree)
}

/** Returns all root sibling branches anchored at `ply` in creation order. */
export function getBranchesAtPly(tree: VariationTree, ply: number): VariationNode[] {
  const ids = tree.rootsByPly[ply] ?? []
  const result: VariationNode[] = []
  for (const id of ids) {
    const node = tree.nodes[id]
    if (node) result.push(node)
  }
  return result
}

/** Set of all main-game plies that currently have at least one saved What-If branch. */
export function getBranchedPlies(tree: VariationTree): Set<number> {
  const plies = new Set<number>()
  for (const [plyKey, roots] of Object.entries(tree.rootsByPly)) {
    if (roots.length > 0) plies.add(Number(plyKey))
  }
  return plies
}

/** Path of `VariationNode`s from the active branch's root down to `tree.activeNodeId`. */
export function getActiveVariationPath(tree: VariationTree): VariationNode[] {
  if (!tree.activeNodeId) return []
  const path: VariationNode[] = []
  let current: VariationNode | undefined = tree.nodes[tree.activeNodeId]
  while (current) {
    path.push(current)
    current = current.parentId ? tree.nodes[current.parentId] : undefined
  }
  path.reverse()
  return path
}

/**
 * Full active variation line (path to active node + preferred forward continuation) and cursor,
 * or `null` when not actively exploring a variation.
 */
export function getActiveVariationLine(tree: VariationTree): ActiveVariationLine | null {
  if (tree.activeAnchorPly === null) return null

  const path = getActiveVariationPath(tree)
  const roots = tree.rootsByPly[tree.activeAnchorPly] ?? []
  const rootId =
    path[0]?.id ??
    (tree.activeBranchRootId && roots.includes(tree.activeBranchRootId)
      ? tree.activeBranchRootId
      : (roots[0] ?? null))
  if (!rootId) return null

  const rootNode = tree.nodes[rootId]
  if (!rootNode) return null

  const nodes: VariationNode[] = path.length > 0 ? [...path] : []
  const cursor = path.length

  let tail: VariationNode | undefined = path.length > 0 ? path[path.length - 1] : rootNode
  if (path.length === 0) {
    nodes.push(rootNode)
  }

  while (tail && tail.childrenIds.length > 0) {
    const preferredId: string | undefined = tree.preferredChildByNode[tail.id]
    const nextId: string =
      preferredId && tail.childrenIds.includes(preferredId) ? preferredId : tail.childrenIds[0]!
    const child: VariationNode | undefined = tree.nodes[nextId]
    if (!child) break
    nodes.push(child)
    tail = child
  }

  return {
    anchorPly: tree.activeAnchorPly,
    anchorFen: tree.activeAnchorFen ?? rootNode.fenBefore,
    rootId: rootNode.id,
    nodes,
    cursor,
  }
}
