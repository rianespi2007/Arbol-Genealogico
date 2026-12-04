import type { Edge, Node } from '@xyflow/react';
import type {
  ParentChildRelation,
  Person,
  SiblingRelation,
  TreeDataset,
  TreeFocusMode,
  UnionRelation,
} from '../types/genealogy';

export interface PersonNodeData extends Record<string, unknown> {
  person: Person;
  generation: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  isFocus: boolean;
  isHighlighted: boolean;
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
  onQuickAddRelative: (
    personId: string,
    kind: 'parent' | 'father' | 'mother' | 'child' | 'partner' | 'sibling'
  ) => void;
}

export interface UnionNodeData extends Record<string, unknown> {
  union: UnionRelation;
}

export type GenealogyFlowNode = Node<PersonNodeData, 'personNode'> | Node<UnionNodeData, 'unionNode'>;

interface LayoutOptions {
  dataset: TreeDataset;
  focusMode: TreeFocusMode;
  focusPersonId: string | null;
  collapsedIds: Set<string>;
  searchQuery: string;
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
  onQuickAddRelative: (
    personId: string,
    kind: 'parent' | 'father' | 'mother' | 'child' | 'partner' | 'sibling'
  ) => void;
}

function collectAncestors(
  startId: string,
  pcr: ParentChildRelation[]
): Set<string> {
  const result = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const rel of pcr) {
      if (rel.child_id === curr && !result.has(rel.parent_id)) {
        result.add(rel.parent_id);
        queue.push(rel.parent_id);
      }
    }
  }
  return result;
}

function collectDescendants(
  startId: string,
  pcr: ParentChildRelation[]
): Set<string> {
  const result = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const rel of pcr) {
      if (rel.parent_id === curr && !result.has(rel.child_id)) {
        result.add(rel.child_id);
        queue.push(rel.child_id);
      }
    }
  }
  return result;
}

export function buildGenealogyGraph(options: LayoutOptions): {
  nodes: GenealogyFlowNode[];
  edges: Edge[];
  visiblePersonCount: number;
} {
  const {
    dataset,
    focusMode,
    focusPersonId,
    collapsedIds,
    searchQuery,
    canEdit,
    onSelectPerson,
    onToggleCollapse,
    onQuickAddRelative,
  } = options;

  const { persons, parentChildRelations, unions, siblingRelations, generationsByPersonId } = dataset;

  if (persons.length === 0) {
    return { nodes: [], edges: [], visiblePersonCount: 0 };
  }

  // 1. Determine focus subset
  let allowedIds = new Set<string>(persons.map((p) => p.id));
  if (focusMode !== 'all' && focusPersonId && allowedIds.has(focusPersonId)) {
    if (focusMode === 'ancestors') {
      allowedIds = collectAncestors(focusPersonId, parentChildRelations);
    } else if (focusMode === 'descendants') {
      allowedIds = collectDescendants(focusPersonId, parentChildRelations);
    } else if (focusMode === 'branch') {
      const anc = collectAncestors(focusPersonId, parentChildRelations);
      const desc = collectDescendants(focusPersonId, parentChildRelations);
      allowedIds = new Set([...anc, ...desc]);
      // Also include partners and siblings of focal person
      for (const u of unions) {
        if (u.partner_a_id === focusPersonId) allowedIds.add(u.partner_b_id);
        if (u.partner_b_id === focusPersonId) allowedIds.add(u.partner_a_id);
      }
      for (const s of siblingRelations) {
        if (s.person_a_id === focusPersonId) allowedIds.add(s.person_b_id);
        if (s.person_b_id === focusPersonId) allowedIds.add(s.person_a_id);
      }
    }
  }

  // 2. Apply branch collapsing (hide descendants of collapsed parents unless reachable via another non-collapsed parent)
  const hiddenByCollapse = new Set<string>();
  const childrenByParent = new Map<string, string[]>();
  const parentsByChild = new Map<string, string[]>();

  for (const rel of parentChildRelations) {
    if (!allowedIds.has(rel.parent_id) || !allowedIds.has(rel.child_id)) continue;
    const cList = childrenByParent.get(rel.parent_id) || [];
    cList.push(rel.child_id);
    childrenByParent.set(rel.parent_id, cList);

    const pList = parentsByChild.get(rel.child_id) || [];
    pList.push(rel.parent_id);
    parentsByChild.set(rel.child_id, pList);
  }

  if (collapsedIds.size > 0) {
    const queue = Array.from(collapsedIds).filter((id) => allowedIds.has(id));
    while (queue.length > 0) {
      const parentId = queue.shift()!;
      for (const childId of childrenByParent.get(parentId) || []) {
        if (hiddenByCollapse.has(childId)) continue;
        const allParents = parentsByChild.get(childId) || [];
        const everyParentCollapsedOrHidden = allParents.every(
          (pId) => collapsedIds.has(pId) || hiddenByCollapse.has(pId)
        );
        if (everyParentCollapsedOrHidden) {
          hiddenByCollapse.add(childId);
          queue.push(childId);
        }
      }
    }
  }

  const visiblePersons = persons.filter(
    (p) => allowedIds.has(p.id) && !hiddenByCollapse.has(p.id)
  );
  const visibleIds = new Set(visiblePersons.map((p) => p.id));

  // 3. Group visible persons by generation and order couples/siblings coherently
  const byGeneration = new Map<number, Person[]>();
  for (const person of visiblePersons) {
    const gen = generationsByPersonId[person.id] ?? 0;
    const list = byGeneration.get(gen) || [];
    list.push(person);
    byGeneration.set(gen, list);
  }

  const sortedGenerations = Array.from(byGeneration.keys()).sort((a, b) => a - b);

  // Pair partners so they sit next to each other
  const visibleUnions = unions.filter(
    (u) => visibleIds.has(u.partner_a_id) && visibleIds.has(u.partner_b_id)
  );
  const unionByPairKey = new Map<string, UnionRelation>();
  for (const u of visibleUnions) {
    const key =
      u.partner_a_id < u.partner_b_id
        ? `${u.partner_a_id}:${u.partner_b_id}`
        : `${u.partner_b_id}:${u.partner_a_id}`;
    if (!unionByPairKey.has(key)) {
      unionByPairKey.set(key, u);
    }
  }

  const CARD_WIDTH = 248;
  const CARD_GAP_X = 56;
  const COUPLE_GAP_X = 44;
  const ROW_HEIGHT = 240;

  const positionById = new Map<string, { x: number; y: number }>();

  // First pass: place generation 0..N keeping couples adjacent and centering rows
  for (const gen of sortedGenerations) {
    const rowPersons = [...(byGeneration.get(gen) || [])];
    // Sort by parent average X if available, else birth date
    rowPersons.sort((a, b) => {
      const aParents = (parentsByChild.get(a.id) || []).filter((pid) => positionById.has(pid));
      const bParents = (parentsByChild.get(b.id) || []).filter((pid) => positionById.has(pid));
      if (aParents.length > 0 && bParents.length > 0) {
        const avgA =
          aParents.reduce((sum, pid) => sum + (positionById.get(pid)?.x ?? 0), 0) / aParents.length;
        const avgB =
          bParents.reduce((sum, pid) => sum + (positionById.get(pid)?.x ?? 0), 0) / bParents.length;
        if (Math.abs(avgA - avgB) > 5) return avgA - avgB;
      }
      return (a.birth_date || '9999').localeCompare(b.birth_date || '9999');
    });

    // Cluster couples together
    const placedInRow = new Set<string>();
    const orderedUnits: Person[][] = [];
    for (const p of rowPersons) {
      if (placedInRow.has(p.id)) continue;
      const unit: Person[] = [p];
      placedInRow.add(p.id);

      const partnerLink = visibleUnions.find(
        (u) => u.partner_a_id === p.id || u.partner_b_id === p.id
      );
      if (partnerLink) {
        const partnerId =
          partnerLink.partner_a_id === p.id ? partnerLink.partner_b_id : partnerLink.partner_a_id;
        const partner = rowPersons.find((cand) => cand.id === partnerId && !placedInRow.has(cand.id));
        if (partner) {
          unit.push(partner);
          placedInRow.add(partner.id);
        }
      }
      orderedUnits.push(unit);
    }

    // Calculate total width of row to center horizontally around x = 0
    let totalRowWidth = 0;
    orderedUnits.forEach((unit, idx) => {
      totalRowWidth += unit.length * CARD_WIDTH + (unit.length === 2 ? COUPLE_GAP_X : 0);
      if (idx < orderedUnits.length - 1) totalRowWidth += CARD_GAP_X;
    });

    let cursorX = -totalRowWidth / 2;
    const y = gen * ROW_HEIGHT;

    orderedUnits.forEach((unit) => {
      unit.forEach((person, uIdx) => {
        positionById.set(person.id, { x: cursorX, y });
        cursorX += CARD_WIDTH + (uIdx < unit.length - 1 ? COUPLE_GAP_X : 0);
      });
      cursorX += CARD_GAP_X;
    });
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const nodes: GenealogyFlowNode[] = visiblePersons.map((person) => {
    const pos = positionById.get(person.id) || { x: 0, y: 0 };
    const fullName = `${person.first_name} ${person.last_name}`.toLowerCase();
    const isHighlighted = Boolean(normalizedQuery && fullName.includes(normalizedQuery));
    const hasChildren = (childrenByParent.get(person.id) || []).length > 0;

    return {
      id: person.id,
      type: 'personNode',
      position: pos,
      data: {
        person,
        generation: (generationsByPersonId[person.id] ?? 0) + 1,
        hasChildren,
        isCollapsed: collapsedIds.has(person.id),
        isFocus: person.id === focusPersonId,
        isHighlighted,
        canEdit,
        onSelectPerson,
        onToggleCollapse,
        onQuickAddRelative,
      },
    };
  });

  const edges: Edge[] = [];
  const handledChildViaUnion = new Set<string>();

  // 4. Create Union nodes & Edges for adjacent couples
  for (const union of unionByPairKey.values()) {
    const posA = positionById.get(union.partner_a_id);
    const posB = positionById.get(union.partner_b_id);
    if (!posA || !posB) continue;

    const unionNodeId = `union:${union.id}`;
    const sameRow = Math.abs(posA.y - posB.y) < 10;

    if (sameRow) {
      const leftPos = posA.x <= posB.x ? posA : posB;
      const rightPos = posA.x <= posB.x ? posB : posA;
      const midX = (leftPos.x + CARD_WIDTH + rightPos.x) / 2 - 14;
      const midY = leftPos.y + 48;

      nodes.push({
        id: unionNodeId,
        type: 'unionNode',
        position: { x: midX, y: midY },
        selectable: false,
        draggable: false,
        data: { union },
      });

      const leftId = posA.x <= posB.x ? union.partner_a_id : union.partner_b_id;
      const rightId = posA.x <= posB.x ? union.partner_b_id : union.partner_a_id;

      edges.push({
        id: `u-left-${union.id}`,
        source: leftId,
        sourceHandle: 'right',
        target: unionNodeId,
        targetHandle: 'left',
        type: 'straight',
        style: { stroke: '#785E3A', strokeWidth: 1.75 },
      });

      edges.push({
        id: `u-right-${union.id}`,
        source: rightId,
        sourceHandle: 'left',
        target: unionNodeId,
        targetHandle: 'right',
        type: 'straight',
        style: { stroke: '#785E3A', strokeWidth: 1.75 },
      });

      // Route children shared by both partners out of the unionNode
      const childrenA = new Set(childrenByParent.get(union.partner_a_id) || []);
      const childrenB = new Set(childrenByParent.get(union.partner_b_id) || []);

      for (const childId of childrenA) {
        if (childrenB.has(childId) && visibleIds.has(childId)) {
          edges.push({
            id: `u-child-${union.id}-${childId}`,
            source: unionNodeId,
            sourceHandle: 'bottom',
            target: childId,
            targetHandle: 'top',
            type: 'smoothstep',
            style: { stroke: '#14532D', strokeWidth: 1.8 },
          });
          handledChildViaUnion.add(`${union.partner_a_id}:${childId}`);
          handledChildViaUnion.add(`${union.partner_b_id}:${childId}`);
        }
      }
    } else {
      // Cross-row union edge fallback
      edges.push({
        id: `u-direct-${union.id}`,
        source: union.partner_a_id,
        sourceHandle: 'right',
        target: union.partner_b_id,
        targetHandle: 'left',
        type: 'smoothstep',
        style: { stroke: '#785E3A', strokeWidth: 1.5, strokeDasharray: '4 3' },
      });
    }
  }

  // 5. Remaining parent-child edges (single known parent or non-united parents)
  for (const rel of parentChildRelations) {
    if (!visibleIds.has(rel.parent_id) || !visibleIds.has(rel.child_id)) continue;
    if (handledChildViaUnion.has(`${rel.parent_id}:${rel.child_id}`)) continue;

    edges.push({
      id: `pc-${rel.id}`,
      source: rel.parent_id,
      sourceHandle: 'bottom',
      target: rel.child_id,
      targetHandle: 'top',
      type: 'smoothstep',
      style: { stroke: '#14532D', strokeWidth: 1.75 },
    });
  }

  // 6. Explicit sibling links (dashed warm line)
  for (const sib of siblingRelations) {
    if (!visibleIds.has(sib.person_a_id) || !visibleIds.has(sib.person_b_id)) continue;
    edges.push({
      id: `sib-${sib.id}`,
      source: sib.person_a_id,
      sourceHandle: 'right',
      target: sib.person_b_id,
      targetHandle: 'left',
      type: 'smoothstep',
      style: { stroke: '#A8A29E', strokeWidth: 1.25, strokeDasharray: '5 4' },
    });
  }

  return {
    nodes,
    edges,
    visiblePersonCount: visiblePersons.length,
  };
}
