import type { Edge, Node } from '@xyflow/react';
import type {
  EdgeCurveStyle,
  ParentChildRelation,
  Person,
  SiblingRelation,
  TreeDataset,
  TreeEdgePref,
  TreeFocusMode,
  TreeLayoutState,
  UnionRelation,
} from '../types/genealogy';

export type GenealogyEdgeKind = 'parent_child' | 'union' | 'union_child' | 'sibling';
export type { EdgeCurveStyle };
export type CustomEdgePref = TreeEdgePref;
export type CustomTreeLayoutState = TreeLayoutState;

export interface GenealogyEdgePayload {
  kind: GenealogyEdgeKind;
  relationId: string;
  secondaryRelationId?: string;
  unionGroupId?: string;
  parentChildRole?: ParentChildRelation['relation_role'];
  unionType?: UnionRelation['union_type'];
  unionStatus?: UnionRelation['status'];
  siblingType?: SiblingRelation['sibling_type'];
  sourcePersonId?: string;
  targetPersonId?: string;
  partnerAId?: string;
  partnerBId?: string;
  unionId?: string;
}

export type GenealogyEdgeData = GenealogyEdgePayload & {
  defaultType: EdgeCurveStyle;
  defaultSourceHandle: string;
  defaultTargetHandle: string;
} & Record<string, unknown>;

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
  leftPartnerId: string;
  rightPartnerId: string;
  canEdit: boolean;
}

export type GenealogyFlowNode = Node<PersonNodeData, 'personNode'> | Node<UnionNodeData, 'unionNode'>;
export type GenealogyFlowEdge = Edge<GenealogyEdgeData>;

interface LayoutOptions {
  dataset: TreeDataset;
  focusMode: TreeFocusMode;
  focusPersonId: string | null;
  collapsedIds: Set<string>;
  searchQuery: string;
  canEdit: boolean;
  customLayout?: CustomTreeLayoutState;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
  onQuickAddRelative: (
    personId: string,
    kind: 'parent' | 'father' | 'mother' | 'child' | 'partner' | 'sibling'
  ) => void;
}

function collectAncestors(startId: string, pcr: ParentChildRelation[]): Set<string> {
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

function collectDescendants(startId: string, pcr: ParentChildRelation[]): Set<string> {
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
  edges: GenealogyFlowEdge[];
  visiblePersonCount: number;
} {
  const {
    dataset,
    focusMode,
    focusPersonId,
    collapsedIds,
    searchQuery,
    canEdit,
    customLayout,
    onSelectPerson,
    onToggleCollapse,
    onQuickAddRelative,
  } = options;
  const activeCustomLayout = customLayout;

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

  // 2. Apply branch collapsing
  const hiddenByCollapse = new Set<string>();
  const childrenByParent = new Map<string, string[]>();
  const parentsByChild = new Map<string, string[]>();
  const pcrByPairKey = new Map<string, ParentChildRelation>();

  for (const rel of parentChildRelations) {
    pcrByPairKey.set(`${rel.parent_id}:${rel.child_id}`, rel);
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

  for (const gen of sortedGenerations) {
    const rowPersons = [...(byGeneration.get(gen) || [])];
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

    let totalRowWidth = 0;
    orderedUnits.forEach((unit, idx) => {
      totalRowWidth += unit.length * CARD_WIDTH + (unit.length === 2 ? COUPLE_GAP_X : 0);
      if (idx < orderedUnits.length - 1) totalRowWidth += CARD_GAP_X;
    });

    let cursorX = -totalRowWidth / 2;
    const y = gen * ROW_HEIGHT;

    orderedUnits.forEach((unit) => {
      unit.forEach((person, uIdx) => {
        const customPos = activeCustomLayout?.positions?.[person.id];
        positionById.set(person.id, customPos ? { ...customPos } : { x: cursorX, y });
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
      draggable: canEdit,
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

  const edges: GenealogyFlowEdge[] = [];
  const handledChildViaUnion = new Set<string>();
  const edgePrefs = activeCustomLayout?.edgePrefs || {};

  const VALID_EDGE_HANDLES = new Set(['top', 'bottom', 'left', 'right']);
  const VALID_EDGE_CURVES = new Set<EdgeCurveStyle>(['smoothstep', 'default', 'straight', 'step']);

  const makeEdge = (
    id: string,
    source: string,
    target: string,
    defaultSourceHandle: string,
    defaultTargetHandle: string,
    defaultType: EdgeCurveStyle,
    baseStyle: { stroke: string; strokeWidth: number; strokeDasharray?: string },
    data: GenealogyEdgePayload,
    reconnectable: boolean | 'source' | 'target'
  ): GenealogyFlowEdge => {
    const pref = edgePrefs[id];
    const resolvedSourceHandle =
      pref?.sourceHandle && VALID_EDGE_HANDLES.has(pref.sourceHandle)
        ? pref.sourceHandle
        : defaultSourceHandle;
    const resolvedTargetHandle =
      pref?.targetHandle && VALID_EDGE_HANDLES.has(pref.targetHandle)
        ? pref.targetHandle
        : defaultTargetHandle;
    const resolvedType =
      pref?.edgeType && VALID_EDGE_CURVES.has(pref.edgeType) ? pref.edgeType : defaultType;
    return {
      id,
      source,
      target,
      sourceHandle: resolvedSourceHandle,
      targetHandle: resolvedTargetHandle,
      type: resolvedType,
      selectable: canEdit,
      focusable: canEdit,
      reconnectable: canEdit ? reconnectable : false,
      interactionWidth: canEdit ? 24 : 0,
      style: baseStyle,
      data: {
        ...data,
        defaultType,
        defaultSourceHandle,
        defaultTargetHandle,
      },
    };
  };

  // 4. Create Union nodes & Edges
  for (const union of unionByPairKey.values()) {
    const posA = positionById.get(union.partner_a_id);
    const posB = positionById.get(union.partner_b_id);
    if (!posA || !posB) continue;

    const unionNodeId = `union:${union.id}`;
    const hasCustomPosA = Boolean(activeCustomLayout?.positions?.[union.partner_a_id]);
    const hasCustomPosB = Boolean(activeCustomLayout?.positions?.[union.partner_b_id]);
    const sameRow = Math.abs(posA.y - posB.y) < 10 || hasCustomPosA || hasCustomPosB;

    if (sameRow) {
      const leftId = posA.x <= posB.x ? union.partner_a_id : union.partner_b_id;
      const rightId = posA.x <= posB.x ? union.partner_b_id : union.partner_a_id;
      const leftPos = posA.x <= posB.x ? posA : posB;
      const rightPos = posA.x <= posB.x ? posB : posA;

      const midX = (leftPos.x + CARD_WIDTH + rightPos.x) / 2 - 14;
      const midY = (leftPos.y + rightPos.y) / 2 + 48;
      const customUnionPos = activeCustomLayout?.positions?.[unionNodeId];

      nodes.push({
        id: unionNodeId,
        type: 'unionNode',
        position: customUnionPos ? { ...customUnionPos } : { x: midX, y: midY },
        selectable: false,
        draggable: canEdit,
        data: { union, leftPartnerId: leftId, rightPartnerId: rightId, canEdit },
      });

      const strokeDasharray = union.union_type === 'partnership' ? '5 3' : undefined;

      edges.push(
        makeEdge(
          `u-left-${union.id}`,
          leftId,
          unionNodeId,
          'right',
          'left',
          'straight',
          { stroke: '#785E3A', strokeWidth: 1.75, strokeDasharray },
          {
            kind: 'union',
            relationId: union.id,
            unionGroupId: union.id,
            unionId: union.id,
            unionType: union.union_type,
            unionStatus: union.status,
            partnerAId: union.partner_a_id,
            partnerBId: union.partner_b_id,
            sourcePersonId: leftId,
            targetPersonId: rightId,
          },
          canEdit ? 'source' : false
        )
      );

      edges.push(
        makeEdge(
          `u-right-${union.id}`,
          unionNodeId,
          rightId,
          'right',
          'left',
          'straight',
          { stroke: '#785E3A', strokeWidth: 1.75, strokeDasharray },
          {
            kind: 'union',
            relationId: union.id,
            unionGroupId: union.id,
            unionId: union.id,
            unionType: union.union_type,
            unionStatus: union.status,
            partnerAId: union.partner_a_id,
            partnerBId: union.partner_b_id,
            sourcePersonId: leftId,
            targetPersonId: rightId,
          },
          canEdit ? 'target' : false
        )
      );

      const childrenA = new Set(childrenByParent.get(union.partner_a_id) || []);
      const childrenB = new Set(childrenByParent.get(union.partner_b_id) || []);

      for (const childId of childrenA) {
        if (childrenB.has(childId) && visibleIds.has(childId)) {
          const relA = pcrByPairKey.get(`${union.partner_a_id}:${childId}`);
          const relB = pcrByPairKey.get(`${union.partner_b_id}:${childId}`);
          edges.push(
            makeEdge(
              `u-child-${union.id}-${childId}`,
              unionNodeId,
              childId,
              'bottom',
              'top',
              'smoothstep',
              { stroke: '#14532D', strokeWidth: 1.8 },
              {
                kind: 'union_child',
                relationId: relA?.id || union.id,
                secondaryRelationId: relB?.id,
                unionId: union.id,
                partnerAId: union.partner_a_id,
                partnerBId: union.partner_b_id,
                targetPersonId: childId,
              },
              canEdit ? 'target' : false
            )
          );
          handledChildViaUnion.add(`${union.partner_a_id}:${childId}`);
          handledChildViaUnion.add(`${union.partner_b_id}:${childId}`);
        }
      }
    } else {
      edges.push(
        makeEdge(
          `u-direct-${union.id}`,
          union.partner_a_id,
          union.partner_b_id,
          'right',
          'left',
          'smoothstep',
          { stroke: '#785E3A', strokeWidth: 1.6, strokeDasharray: '4 3' },
          {
            kind: 'union',
            relationId: union.id,
            unionGroupId: union.id,
            unionId: union.id,
            unionType: union.union_type,
            unionStatus: union.status,
            partnerAId: union.partner_a_id,
            partnerBId: union.partner_b_id,
            sourcePersonId: union.partner_a_id,
            targetPersonId: union.partner_b_id,
          },
          canEdit
        )
      );
    }
  }

  // 5. Remaining parent-child edges
  for (const rel of parentChildRelations) {
    if (!visibleIds.has(rel.parent_id) || !visibleIds.has(rel.child_id)) continue;
    if (handledChildViaUnion.has(`${rel.parent_id}:${rel.child_id}`)) continue;

    const isAdoptive = rel.relation_role.startsWith('adoptive');
    edges.push(
      makeEdge(
        `pc-${rel.id}`,
        rel.parent_id,
        rel.child_id,
        'bottom',
        'top',
        'smoothstep',
        {
          stroke: '#14532D',
          strokeWidth: 1.75,
          strokeDasharray: isAdoptive ? '6 3' : undefined,
        },
        {
          kind: 'parent_child',
          relationId: rel.id,
          parentChildRole: rel.relation_role,
          sourcePersonId: rel.parent_id,
          targetPersonId: rel.child_id,
        },
        canEdit
      )
    );
  }

  // 6. Explicit sibling links
  for (const sib of siblingRelations) {
    if (!visibleIds.has(sib.person_a_id) || !visibleIds.has(sib.person_b_id)) continue;
    edges.push(
      makeEdge(
        `sib-${sib.id}`,
        sib.person_a_id,
        sib.person_b_id,
        'right',
        'left',
        'smoothstep',
        { stroke: '#A8A29E', strokeWidth: 1.5, strokeDasharray: '5 4' },
        {
          kind: 'sibling',
          relationId: sib.id,
          siblingType: sib.sibling_type,
          sourcePersonId: sib.person_a_id,
          targetPersonId: sib.person_b_id,
        },
        canEdit
      )
    );
  }

  return {
    nodes,
    edges,
    visiblePersonCount: visiblePersons.length,
  };
}
