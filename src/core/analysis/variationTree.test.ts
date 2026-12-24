import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import {
  createVariationTree,
  deleteVariationBranch,
  exitVariation,
  getActiveVariationLine,
  getActiveVariationPath,
  getBranchedPlies,
  getBranchesAtPly,
  playVariationLine,
  playVariationMove,
  resetVariationToAnchor,
  selectVariationNode,
  stepVariationBack,
  stepVariationForward,
  stepVariationTo,
  variationFromLine,
} from './variationTree'

describe('VariationTree multi-branch What-If sandbox', () => {
  const startFen = new Chess().fen()
  const afterE4E5 = (() => {
    const c = new Chess()
    c.move('e4')
    c.move('e5')
    return c.fen()
  })()

  it('opens multiple sibling branches at the same anchorPly and preserves immutability', () => {
    const empty = createVariationTree()
    const t1 = playVariationMove(empty, 2, afterE4E5, 'g1f3')
    expect(empty.nodes).toEqual({})
    expect(getBranchesAtPly(t1, 2).map((n) => n.san)).toEqual(['Nf3'])

    // Open a second sibling branch directly from the same anchor FEN (ply 2).
    const t2 = playVariationMove(t1, 2, afterE4E5, 'f1c4')
    const branches = getBranchesAtPly(t2, 2)
    expect(branches.map((n) => n.san)).toEqual(['Nf3', 'Bc4'])
    expect(getBranchedPlies(t2)).toEqual(new Set([2]))

    // Playing an already-existing sibling move selects that node instead of duplicating.
    const t3 = playVariationMove(t2, 2, afterE4E5, 'g1f3')
    expect(getBranchesAtPly(t3, 2)).toHaveLength(2)
    expect(t3.activeNodeId).toBe(branches[0]!.id)

    // Illegal move leaves the tree reference untouched.
    const unchanged = playVariationMove(t3, 2, afterE4E5, 'e1e5')
    expect(unchanged).toBe(t3)
  })

  it('supports sub-branching inside a branch, stepping back/forward, and preferred child memory', () => {
    let tree = createVariationTree()
    tree = playVariationMove(tree, 2, afterE4E5, 'g1f3')
    const rootId = tree.activeNodeId!
    const afterNf3 = tree.nodes[rootId]!.fenAfter

    // Main continuation 2...Nc6 3.Bb5
    tree = playVariationMove(tree, 2, afterNf3, 'b8c6')
    const nc6Id = tree.activeNodeId!
    tree = playVariationMove(tree, 2, tree.nodes[nc6Id]!.fenAfter, 'f1b5')
    expect(getActiveVariationPath(tree).map((n) => n.san)).toEqual(['Nf3', 'Nc6', 'Bb5'])

    // Step back to after 2.Nf3 and try sub-branch 2...Nf6 (Petrov)
    tree = selectVariationNode(tree, rootId)
    tree = playVariationMove(tree, 2, afterNf3, 'g8f6')
    const nf6Id = tree.activeNodeId!
    expect(tree.nodes[rootId]!.childrenIds).toEqual([nc6Id, nf6Id])
    expect(getActiveVariationPath(tree).map((n) => n.san)).toEqual(['Nf3', 'Nf6'])

    // Step all the way back to anchor root (cursor = 0), then step forward -> follows preferred Nf6
    tree = stepVariationBack(tree)
    expect(tree.activeNodeId).toBe(rootId)
    tree = stepVariationBack(tree)
    expect(tree.activeNodeId).toBeNull()
    expect(getActiveVariationLine(tree)?.cursor).toBe(0)

    tree = stepVariationForward(tree)
    expect(tree.activeNodeId).toBe(rootId)
    tree = stepVariationForward(tree)
    expect(tree.activeNodeId).toBe(nf6Id)

    // Switch back to Nc6 line -> preferred child updates to Nc6
    tree = selectVariationNode(tree, nc6Id)
    const line = getActiveVariationLine(tree)!
    expect(line.nodes.map((n) => n.san)).toEqual(['Nf3', 'Nc6', 'Bb5'])
    expect(line.cursor).toBe(2)
  })

  it('deletes sub-branches and root branches cleanly and updates branchedPlies', () => {
    let tree = createVariationTree()
    tree = playVariationLine(tree, 0, startFen, ['e2e4', 'c7c5'])
    const e4Branch = getBranchesAtPly(tree, 0)[0]!
    tree = playVariationMove(tree, 0, startFen, 'd2d4')
    const d4Branch = getBranchesAtPly(tree, 0)[1]!
    tree = playVariationMove(tree, 2, afterE4E5, 'g1f3')

    expect(getBranchedPlies(tree)).toEqual(new Set([0, 2]))

    // Delete active branch at ply 2 -> ply 2 is removed from branchedPlies
    const nf3Branch = getBranchesAtPly(tree, 2)[0]!
    tree = deleteVariationBranch(tree, nf3Branch.id)
    expect(getBranchedPlies(tree)).toEqual(new Set([0]))
    expect(tree.activeNodeId).toBeNull()

    // Select e4->c5 branch, reset to anchor, then delete e4 branch -> switches to sibling d4
    tree = selectVariationNode(tree, e4Branch.id)
    tree = resetVariationToAnchor(tree)
    expect(tree.activeNodeId).toBeNull()
    tree = deleteVariationBranch(tree, e4Branch.id)
    expect(getBranchesAtPly(tree, 0).map((n) => n.id)).toEqual([d4Branch.id])
    expect(tree.activeNodeId).toBe(d4Branch.id)

    // Exit variation keeps branches intact
    tree = exitVariation(tree)
    expect(tree.activeAnchorPly).toBeNull()
    expect(getBranchedPlies(tree)).toEqual(new Set([0]))
  })
})

describe('stepVariationTo and variationFromLine', () => {
  const start = new Chess().fen()
  const line = ['e2e4', 'e7e5', 'g1f3', 'b8c6']
  const cursorOf = (tree: ReturnType<typeof variationFromLine>) =>
    getActiveVariationLine(tree)!.cursor

  it('opens a line at any move and keeps the rest ahead', () => {
    const tree = variationFromLine(start, line, 2)
    const active = getActiveVariationLine(tree)!
    expect(active.cursor).toBe(2)
    expect(active.anchorPly).toBe(0)
    expect(active.nodes.map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  })

  it('steps anywhere in the line, clamping the ends', () => {
    const tree = variationFromLine(start, line, 4)
    expect(cursorOf(stepVariationTo(tree, 1))).toBe(1)
    expect(cursorOf(stepVariationTo(tree, -3))).toBe(0)
    expect(cursorOf(stepVariationTo(stepVariationTo(tree, 0), 99))).toBe(4)
    expect(stepVariationTo(tree, 4)).toBe(tree)
    expect(stepVariationTo(createVariationTree(), 1)).toEqual(createVariationTree())
  })

  it('keeps the original line when a new move branches off inside it', () => {
    const tree = variationFromLine(start, line, 2)
    const fen = getActiveVariationLine(tree)!.nodes[1]!.fenAfter
    const branched = playVariationMove(tree, 0, fen, 'f1c4')
    expect(getActiveVariationLine(branched)!.nodes.map((n) => n.san)).toEqual(['e4', 'e5', 'Bc4'])
    const parent = getActiveVariationLine(branched)!.nodes[1]!
    expect(parent.childrenIds).toHaveLength(2)
  })

  it('numbers moves from the start position', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3'
    expect(getActiveVariationLine(variationFromLine(fen, ['c6d4'], 1))!.anchorPly).toBe(5)
  })
})
