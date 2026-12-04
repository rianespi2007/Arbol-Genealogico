import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Node,
  type NodeProps,
  type NodeTypes,
  type OnConnect,
  type OnConnectEnd,
  type OnNodeDrag,
} from '@xyflow/react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Heart,
  Link2,
  Maximize2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatLifespan, getFullName } from '../lib/formatters';
import { extractBirthYear, type DragRelationChoice } from '../lib/genealogyValidation';
import {
  buildGenealogyGraph,
  type CustomTreeLayoutState,
  type EdgeCurveStyle,
  type GenealogyFlowEdge,
  type GenealogyFlowNode,
  type PersonNodeData,
  type UnionNodeData,
} from '../lib/treeLayout';
import type {
  ParentChildRelation,
  Person,
  SiblingRelation,
  TreeDataset,
  TreeFocusMode,
  UnionRelation,
} from '../types/genealogy';
import { PortraitAvatar } from './PortraitAvatar';
import { TreeConnectModal, type PendingDiagramConnection } from './TreeConnectModal';

const CARD_WIDTH = 248;
const CARD_APPROX_HEIGHT = 132;

const EMPTY_CUSTOM_LAYOUT: CustomTreeLayoutState = {
  positions: {},
  edgePrefs: {},
};

const TREE_LAYOUT_MIGRATION_SQL = `alter table public.family_settings
  add column if not exists tree_layout jsonb not null default '{"positions":{},"edgePrefs":{}}'::jsonb;`;

function PersonTreeNode({ data }: NodeProps<Node<PersonNodeData, 'personNode'>>) {
  const nodeData = data;
  const {
    person,
    generation,
    hasChildren,
    isCollapsed,
    isFocus,
    isHighlighted,
    canEdit,
    onSelectPerson,
    onToggleCollapse,
    onQuickAddRelative,
  } = nodeData;

  const [menuOpen, setMenuOpen] = useState(false);

  const verticalHandleClass = canEdit
    ? '!bg-[#14532D] !w-3 !h-3 !border-2 !border-white transition-transform group-hover:scale-125 cursor-crosshair'
    : '!w-2 !h-2 !opacity-0 pointer-events-none';

  const sideHandleClass = canEdit
    ? '!bg-[#785E3A] !w-3 !h-3 !border-2 !border-white transition-transform group-hover:scale-125 cursor-crosshair'
    : '!w-2 !h-2 !opacity-0 pointer-events-none';

  return (
    <div
      onClick={() => onSelectPerson(person.id)}
      className={`group relative w-[248px] bg-white rounded-xl border transition-all text-left select-none ${
        isFocus
          ? 'border-[#14532D] ring-2 ring-[#14532D]/20 shadow-md'
          : isHighlighted
            ? 'border-[#785E3A] ring-2 ring-[#785E3A]/25 shadow-sm'
            : 'border-[#E4DDD0] hover:border-[#14532D]/60 shadow-xs'
      }`}
    >
      <Handle
        type="source"
        position={Position.Top}
        id="top"
        title={canEdit ? 'Arrastra hacia o desde aquí para conectar padre/madre' : undefined}
        onClick={(e) => e.stopPropagation()}
        className={verticalHandleClass}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        title={canEdit ? 'Arrastra hacia un hijo/a para conectarlo' : undefined}
        onClick={(e) => e.stopPropagation()}
        className={verticalHandleClass}
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left"
        title={canEdit ? 'Arrastra para conectar pareja o hermano/a' : undefined}
        onClick={(e) => e.stopPropagation()}
        className={sideHandleClass}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        title={canEdit ? 'Arrastra para conectar pareja o hermano/a' : undefined}
        onClick={(e) => e.stopPropagation()}
        className={sideHandleClass}
      />

      <div className="p-3.5 flex items-start gap-3">
        <PortraitAvatar person={person} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#78716C]">
            <span>Gen. {generation}</span>
            {person.is_sample && <span className="text-[#785E3A]">Ejemplo</span>}
          </div>
          <div className="mt-0.5 font-serif text-lg font-semibold text-[#1C1917] leading-snug truncate">
            {getFullName(person)}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-[#57534E]">
            {formatLifespan(person)}
          </div>
          {person.birth_place && (
            <div className="mt-0.5 text-[11px] text-[#78716C] truncate">
              {person.birth_place}
            </div>
          )}
        </div>
      </div>

      <div className="px-3 py-2 border-t border-[#F3EFE6] bg-[#FBF9F5]/70 rounded-b-xl flex items-center justify-between gap-2">
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(person.id);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#57534E] hover:text-[#14532D] py-0.5 px-1.5 rounded hover:bg-[#F3EFE6]"
          >
            {isCollapsed ? (
              <>
                <ChevronRight className="h-3.5 w-3.5" />
                <span>Expandir rama</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Contraer rama</span>
              </>
            )}
          </button>
        ) : (
          <span className="text-[11px] text-[#A8A29E]">Ver expediente</span>
        )}

        {canEdit && (
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
              }}
              title="Agregar familiar conectado"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14532D] hover:bg-[#14532D]/10 px-2 py-0.5 rounded transition-colors"
            >
              <Plus className="h-3 w-3" />
              <span>Añadir</span>
            </button>

            {menuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 bottom-full mb-1.5 w-44 bg-white border border-[#E4DDD0] rounded-lg shadow-lg py-1 z-30"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onQuickAddRelative(person.id, 'father');
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-[#1C1917] hover:bg-[#F3EFE6]"
                >
                  + Agregar padre
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onQuickAddRelative(person.id, 'mother');
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-[#1C1917] hover:bg-[#F3EFE6]"
                >
                  + Agregar madre
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onQuickAddRelative(person.id, 'partner');
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-[#1C1917] hover:bg-[#F3EFE6]"
                >
                  + Agregar pareja / cónyuge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onQuickAddRelative(person.id, 'child');
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-[#1C1917] hover:bg-[#F3EFE6]"
                >
                  + Agregar hijo / hija
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function UnionTreeNode({ data }: NodeProps<Node<UnionNodeData, 'unionNode'>>) {
  const { union, canEdit } = data;
  return (
    <div
      title={
        canEdit
          ? union.union_type === 'marriage'
            ? 'Matrimonio · Puedes mover este nodo o arrastrar desde el punto inferior hacia un hijo'
            : 'Unión familiar · Puedes mover este nodo o arrastrar desde el punto inferior hacia un hijo'
          : union.union_type === 'marriage'
            ? 'Matrimonio'
            : 'Unión familiar'
      }
      className={`h-7 w-7 rounded-full bg-[#FBF9F5] border border-[#785E3A] flex items-center justify-center text-[#785E3A] shadow-xs ${
        canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      }`}
    >
      <Handle type="target" position={Position.Left} id="left" className="!opacity-0 pointer-events-none" />
      <Handle type="source" position={Position.Right} id="right" className="!opacity-0 pointer-events-none" />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        onClick={(e) => e.stopPropagation()}
        className={
          canEdit
            ? '!bg-[#14532D] !w-2.5 !h-2.5 !border-white cursor-crosshair'
            : '!w-2 !h-2 !opacity-0 pointer-events-none'
        }
      />
      <Heart className="h-3.5 w-3.5 fill-[#785E3A]/15" />
    </div>
  );
}

const nodeTypes: NodeTypes = {
  personNode: PersonTreeNode,
  unionNode: UnionTreeNode,
};

interface FamilyTreeViewProps {
  dataset: TreeDataset | null;
  loading: boolean;
  canEdit: boolean;
  isAuthenticated: boolean;
  onOpenAuth: () => void;
  focusMode: TreeFocusMode;
  focusPersonId: string | null;
  onChangeFocusMode: (mode: TreeFocusMode) => void;
  onChangeFocusPersonId: (personId: string | null) => void;
  onSelectPerson: (personId: string) => void;
  onQuickAddRelative: (
    person: Person,
    kind: 'parent' | 'father' | 'mother' | 'child' | 'partner' | 'sibling'
  ) => void;
  onCreateFirstPerson: () => void;
  onLoadSample: () => void;
  loadingSample: boolean;
  onDataChanged: () => Promise<void>;
}

function inferSuggestedChoiceFromHandles(
  sourceHandle: string | null | undefined,
  targetHandle: string | null | undefined,
  sourcePerson: Person,
  targetPerson: Person
): DragRelationChoice {
  if (sourceHandle === 'bottom' && targetHandle === 'top') return 'source_parent';
  if (sourceHandle === 'top' && targetHandle === 'bottom') return 'target_parent';
  if (sourceHandle === 'bottom') return 'source_parent';
  if (sourceHandle === 'top') return 'target_parent';
  if (targetHandle === 'top') return 'source_parent';
  if (targetHandle === 'bottom') return 'target_parent';

  if (
    (sourceHandle === 'left' || sourceHandle === 'right') &&
    (targetHandle === 'left' || targetHandle === 'right')
  ) {
    return 'union';
  }

  const sYear = extractBirthYear(sourcePerson.birth_date);
  const tYear = extractBirthYear(targetPerson.birth_date);
  if (sYear !== null && tYear !== null && Math.abs(sYear - tYear) >= 12) {
    return sYear < tYear ? 'source_parent' : 'target_parent';
  }
  return 'union';
}

const EDGE_CURVE_OPTIONS: Array<{ value: EdgeCurveStyle; label: string }> = [
  { value: 'smoothstep', label: 'Escalonada' },
  { value: 'default', label: 'Curva' },
  { value: 'straight', label: 'Recta' },
];

function FamilyTreeCanvasInner({
  dataset,
  loading,
  canEdit,
  isAuthenticated,
  onOpenAuth,
  focusMode,
  focusPersonId,
  onChangeFocusMode,
  onChangeFocusPersonId,
  onSelectPerson,
  onQuickAddRelative,
  onCreateFirstPerson,
  onLoadSample,
  loadingSample,
  onDataChanged,
}: FamilyTreeViewProps) {
  const { fitView } = useReactFlow();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingConnection, setPendingConnection] = useState<PendingDiagramConnection | null>(null);
  const [customLayout, setCustomLayout] = useState<CustomTreeLayoutState>(
    () => dataset?.treeLayout || EMPTY_CUSTOM_LAYOUT
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [edgeActionBusy, setEdgeActionBusy] = useState(false);
  const [edgeFeedback, setEdgeFeedback] = useState<{ type: 'error' | 'info'; text: string } | null>(
    null
  );
  const [layoutNotice, setLayoutNotice] = useState<{
    type: 'missing_column' | 'error';
    text: string;
  } | null>(null);
  const [copiedMigrationSql, setCopiedMigrationSql] = useState(false);
  const lastLayoutKeyRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const saveSeqRef = useRef<number>(0);
  const customLayoutRef = useRef<CustomTreeLayoutState>(customLayout);
  customLayoutRef.current = customLayout;

  useEffect(() => {
    if (dataset?.treeLayout && saveTimerRef.current === null) {
      setCustomLayout(dataset.treeLayout);
    }
  }, [dataset?.treeLayout]);

  useEffect(() => {
    if (!canEdit) {
      setSelectedEdgeId(null);
      setEdgeFeedback(null);
      setLayoutNotice(null);
    }
  }, [canEdit]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistTreeLayout = useCallback(
    (nextLayout: CustomTreeLayoutState, immediate = false) => {
      if (!canEdit) return;
      customLayoutRef.current = nextLayout;
      setCustomLayout(nextLayout);
      setLayoutNotice(null);

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const seq = ++saveSeqRef.current;

      const executeSave = async () => {
        try {
          await api.saveTreeLayout(nextLayout);
          if (seq === saveSeqRef.current) {
            await onDataChanged();
          }
        } catch (err) {
          if (seq !== saveSeqRef.current) return;
          if (err instanceof ApiError && err.code === 'MISSING_TREE_LAYOUT_COLUMN') {
            setLayoutNotice({
              type: 'missing_column',
              text: 'Ejecuta esta migración SQL en Supabase para guardar y publicar esta organización del árbol en el modo público:',
            });
          } else {
            setLayoutNotice({
              type: 'error',
              text:
                err instanceof ApiError
                  ? err.message
                  : 'No se pudo guardar la organización del árbol en Supabase.',
            });
          }
        }
      };

      if (immediate) {
        void executeSave();
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          void executeSave();
        }, 320);
      }
    },
    [canEdit, onDataChanged]
  );

  const personsById = useMemo(() => {
    const map = new Map<string, Person>();
    for (const p of dataset?.persons || []) {
      map.set(p.id, p);
    }
    return map;
  }, [dataset]);

  const hasDirectRelation = useCallback(
    (personAId: string, personBId: string): boolean => {
      if (!dataset) return false;
      return (
        dataset.parentChildRelations.some(
          (r) =>
            (r.parent_id === personAId && r.child_id === personBId) ||
            (r.parent_id === personBId && r.child_id === personAId)
        ) ||
        dataset.unions.some(
          (u) =>
            (u.partner_a_id === personAId && u.partner_b_id === personBId) ||
            (u.partner_a_id === personBId && u.partner_b_id === personAId)
        ) ||
        dataset.siblingRelations.some(
          (s) =>
            (s.person_a_id === personAId && s.person_b_id === personBId) ||
            (s.person_a_id === personBId && s.person_b_id === personAId)
        )
      );
    },
    [dataset]
  );

  const handleToggleCollapse = useCallback((personId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  }, []);

  const handleQuickAdd = useCallback(
    (personId: string, kind: 'parent' | 'father' | 'mother' | 'child' | 'partner' | 'sibling') => {
      const p = personsById.get(personId);
      if (p) onQuickAddRelative(p, kind);
    },
    [personsById, onQuickAddRelative]
  );

  const handleCardSelect = useCallback(
    (personId: string) => {
      setSelectedEdgeId(null);
      setEdgeFeedback(null);
      onSelectPerson(personId);
    },
    [onSelectPerson]
  );

  const { nodes: layoutNodes, edges: baseEdges } = useMemo(() => {
    if (!dataset) return { nodes: [], edges: [] };
    return buildGenealogyGraph({
      dataset,
      focusMode,
      focusPersonId: focusPersonId || dataset.persons[0]?.id || null,
      collapsedIds,
      searchQuery,
      canEdit,
      customLayout,
      onSelectPerson: handleCardSelect,
      onToggleCollapse: handleToggleCollapse,
      onQuickAddRelative: handleQuickAdd,
    });
  }, [
    dataset,
    focusMode,
    focusPersonId,
    collapsedIds,
    searchQuery,
    canEdit,
    customLayout,
    handleCardSelect,
    handleToggleCollapse,
    handleQuickAdd,
  ]);

  const selectedEdge = useMemo(
    () => baseEdges.find((e) => e.id === selectedEdgeId) || null,
    [baseEdges, selectedEdgeId]
  );

  useEffect(() => {
    if (selectedEdgeId && !selectedEdge) {
      setSelectedEdgeId(null);
    }
  }, [selectedEdgeId, selectedEdge]);

  const styledEdges = useMemo(() => {
    const activeUnionGroup = selectedEdge?.data?.unionGroupId;
    return baseEdges.map((edge) => {
      const isSelected =
        edge.id === selectedEdgeId ||
        Boolean(activeUnionGroup && edge.data?.unionGroupId === activeUnionGroup);

      if (!isSelected) {
        return {
          ...edge,
          selected: false,
          animated: false,
          zIndex: 0,
        };
      }

      const isDirectional =
        edge.data?.kind === 'parent_child' || edge.data?.kind === 'union_child';
      const highlightColor = isDirectional ? '#14532D' : '#9A3412';

      return {
        ...edge,
        selected: true,
        animated: true,
        zIndex: 25,
        markerEnd: isDirectional
          ? { type: MarkerType.ArrowClosed, color: highlightColor, width: 16, height: 16 }
          : undefined,
        style: {
          ...edge.style,
          stroke: highlightColor,
          strokeWidth: 3.25,
        },
      };
    });
  }, [baseEdges, selectedEdgeId, selectedEdge?.data?.unionGroupId]);

  const [nodes, setNodes, onNodesChange] = useNodesState<GenealogyFlowNode>(layoutNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<GenealogyFlowEdge>(styledEdges);

  useEffect(() => {
    setNodes(layoutNodes);
  }, [layoutNodes, setNodes]);

  useEffect(() => {
    setEdges(styledEdges);
  }, [styledEdges, setEdges]);

  useEffect(() => {
    const layoutKey = `${focusMode}:${focusPersonId || ''}:${dataset?.persons.length || 0}:${dataset?.parentChildRelations.length || 0}:${dataset?.unions.length || 0}`;
    if (layoutNodes.length > 0 && layoutKey !== lastLayoutKeyRef.current) {
      lastLayoutKeyRef.current = layoutKey;
      const timer = setTimeout(() => {
        fitView({ padding: 0.22, duration: 280 });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [
    focusMode,
    focusPersonId,
    dataset?.persons.length,
    dataset?.parentChildRelations.length,
    dataset?.unions.length,
    fitView,
    layoutNodes.length,
  ]);

  const openConnectionBetweenIds = useCallback(
    (
      sourceId: string,
      targetId: string,
      sourceHandle: string | null | undefined,
      targetHandle: string | null | undefined,
      triggerLabel: string
    ) => {
      if (!dataset || !canEdit || sourceId === targetId) return;

      if (sourceId.startsWith('union:') || targetId.startsWith('union:')) {
        const unionIdRaw = sourceId.startsWith('union:') ? sourceId : targetId;
        const personId = sourceId.startsWith('union:') ? targetId : sourceId;
        if (personId.startsWith('union:')) return;

        const unionId = unionIdRaw.slice('union:'.length);
        const union = dataset.unions.find((u) => u.id === unionId);
        const childPerson = personsById.get(personId);
        if (!union || !childPerson) return;

        const partnerA = personsById.get(union.partner_a_id);
        const partnerB = personsById.get(union.partner_b_id);
        if (!partnerA || !partnerB) return;

        setPendingConnection({
          kind: 'union_to_child',
          partnerA,
          partnerB,
          childPerson,
        });
        return;
      }

      const sourcePerson = personsById.get(sourceId);
      const targetPerson = personsById.get(targetId);
      if (!sourcePerson || !targetPerson) return;

      const suggestedChoice = inferSuggestedChoiceFromHandles(
        sourceHandle,
        targetHandle,
        sourcePerson,
        targetPerson
      );

      setPendingConnection({
        kind: 'person_to_person',
        sourcePerson,
        targetPerson,
        suggestedChoice,
        triggerLabel,
      });
    },
    [dataset, canEdit, personsById]
  );

  const handleConnect: OnConnect = useCallback(
    (connection) => {
      if (!connection.source || !connection.target) return;
      openConnectionBetweenIds(
        connection.source,
        connection.target,
        connection.sourceHandle,
        connection.targetHandle,
        'Conexión trazada entre integrantes'
      );
    },
    [openConnectionBetweenIds]
  );

  const handleConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      if (!canEdit || connectionState.isValid || !connectionState.fromNode) return;

      let clientX = 0;
      let clientY = 0;
      if ('changedTouches' in event && event.changedTouches.length > 0) {
        clientX = event.changedTouches[0].clientX;
        clientY = event.changedTouches[0].clientY;
      } else if ('clientX' in event) {
        clientX = event.clientX;
        clientY = event.clientY;
      } else {
        return;
      }

      const elements = document.elementsFromPoint(clientX, clientY);
      const targetNodeEl = elements.find((el) =>
        el.classList.contains('react-flow__node')
      ) as HTMLElement | undefined;
      const targetId = targetNodeEl?.dataset?.id;
      const sourceId = connectionState.fromNode.id;

      if (!targetId || targetId === sourceId) return;

      openConnectionBetweenIds(
        sourceId,
        targetId,
        connectionState.fromHandle?.id,
        null,
        'Línea soltada sobre tarjeta familiar'
      );
    },
    [canEdit, openConnectionBetweenIds]
  );

  // Live coupled union tracking while dragging a partner card
  const handleNodeDrag: OnNodeDrag<GenealogyFlowNode> = useCallback(
    (_event, draggedNode) => {
      if (draggedNode.type !== 'personNode') return;
      setNodes((currNodes) => {
        let changed = false;
        const posById = new Map(currNodes.map((n) => [n.id, n.position]));
        posById.set(draggedNode.id, draggedNode.position);

        const updated = currNodes.map((node) => {
          if (node.type !== 'unionNode') return node;
          const uData = node.data as UnionNodeData;
          if (
            uData.leftPartnerId !== draggedNode.id &&
            uData.rightPartnerId !== draggedNode.id
          ) {
            return node;
          }
          if (customLayoutRef.current.positions[node.id]) {
            return node;
          }
          const leftPos = posById.get(uData.leftPartnerId);
          const rightPos = posById.get(uData.rightPartnerId);
          if (!leftPos || !rightPos) return node;
          changed = true;
          return {
            ...node,
            position: {
              x: (leftPos.x + CARD_WIDTH + rightPos.x) / 2 - 14,
              y: (leftPos.y + rightPos.y) / 2 + 48,
            },
          };
        });

        return changed ? updated : currNodes;
      });
    },
    [setNodes]
  );

  const handleNodeDragStop: OnNodeDrag<GenealogyFlowNode> = useCallback(
    (_event, draggedNode) => {
      if (!canEdit) return;
      if (draggedNode.type === 'unionNode') {
        const current = customLayoutRef.current;
        persistTreeLayout({
          ...current,
          positions: {
            ...current.positions,
            [draggedNode.id]: {
              x: Math.round(draggedNode.position.x),
              y: Math.round(draggedNode.position.y),
            },
          },
        });
        return;
      }

      if (draggedNode.type !== 'personNode') return;

      if (canEdit && dataset) {
        const centerX = draggedNode.position.x + CARD_WIDTH / 2;
        const centerY = draggedNode.position.y + CARD_APPROX_HEIGHT / 2;

        const targetPersonNode = nodes.find(
          (n) =>
            n.id !== draggedNode.id &&
            n.type === 'personNode' &&
            !hasDirectRelation(draggedNode.id, n.id) &&
            centerX >= n.position.x + 24 &&
            centerX <= n.position.x + CARD_WIDTH - 24 &&
            centerY >= n.position.y + 18 &&
            centerY <= n.position.y + CARD_APPROX_HEIGHT - 18
        );

        const targetUnionNode = !targetPersonNode
          ? nodes.find((n) => {
              if (n.type !== 'unionNode') return false;
              const uData = n.data as UnionNodeData;
              if (
                uData.leftPartnerId === draggedNode.id ||
                uData.rightPartnerId === draggedNode.id
              ) {
                return false;
              }
              return (
                centerX >= n.position.x - 16 &&
                centerX <= n.position.x + 44 &&
                centerY >= n.position.y - 16 &&
                centerY <= n.position.y + 44
              );
            })
          : undefined;

        if (targetUnionNode) {
          setNodes(layoutNodes);
          openConnectionBetweenIds(
            targetUnionNode.id,
            draggedNode.id,
            'bottom',
            'top',
            'Tarjeta soltada sobre unión familiar'
          );
          return;
        }

        if (targetPersonNode) {
          const sourcePerson = personsById.get(draggedNode.id);
          const targetPerson = personsById.get(targetPersonNode.id);
          if (sourcePerson && targetPerson) {
            setNodes(layoutNodes);
            const origDragged = layoutNodes.find((n) => n.id === draggedNode.id);
            const origTarget = layoutNodes.find((n) => n.id === targetPersonNode.id);

            let suggested: DragRelationChoice = 'union';
            const sYear = extractBirthYear(sourcePerson.birth_date);
            const tYear = extractBirthYear(targetPerson.birth_date);
            if (sYear !== null && tYear !== null && Math.abs(sYear - tYear) >= 12) {
              suggested = sYear < tYear ? 'source_parent' : 'target_parent';
            } else if (origDragged && origTarget) {
              if (origDragged.position.y < origTarget.position.y - 20) suggested = 'source_parent';
              else if (origDragged.position.y > origTarget.position.y + 20)
                suggested = 'target_parent';
            }

            setPendingConnection({
              kind: 'person_to_person',
              sourcePerson,
              targetPerson,
              suggestedChoice: suggested,
              triggerLabel: 'Tarjeta arrastrada sobre integrante',
            });
            return;
          }
        }
      }

      // Persist admin's custom card position in Supabase
      const current = customLayoutRef.current;
      persistTreeLayout({
        ...current,
        positions: {
          ...current.positions,
          [draggedNode.id]: {
            x: Math.round(draggedNode.position.x),
            y: Math.round(draggedNode.position.y),
          },
        },
      });
    },
    [
      canEdit,
      dataset,
      nodes,
      layoutNodes,
      setNodes,
      hasDirectRelation,
      openConnectionBetweenIds,
      personsById,
      persistTreeLayout,
    ]
  );

  // Move / reconnect an existing edge in real time (either to another handle or another person)
  const handleReconnect = useCallback(
    async (oldEdge: GenealogyFlowEdge, newConnection: Connection) => {
      if (!canEdit || !newConnection.source || !newConnection.target) return;
      if (newConnection.source === newConnection.target) return;

      setEdgeFeedback(null);

      // Case 1: Same two nodes, user moved the anchor to a different side/handle of the card
      if (oldEdge.source === newConnection.source && oldEdge.target === newConnection.target) {
        setEdges((eds) => reconnectEdge(oldEdge, newConnection, eds));
        const current = customLayoutRef.current;
        persistTreeLayout(
          {
            ...current,
            edgePrefs: {
              ...current.edgePrefs,
              [oldEdge.id]: {
                ...(current.edgePrefs[oldEdge.id] || {}),
                sourceHandle: newConnection.sourceHandle || undefined,
                targetHandle: newConnection.targetHandle || undefined,
              },
            },
          },
          true
        );
        return;
      }

      // Case 2: Endpoint moved to a different person card -> update relation safely
      const meta = oldEdge.data;
      if (!meta) return;

      setEdgeActionBusy(true);
      try {
        if (meta.kind === 'parent_child') {
          if (newConnection.source.startsWith('union:') || newConnection.target.startsWith('union:')) {
            setEdgeFeedback({
              type: 'error',
              text: 'Mueve el extremo sobre la tarjeta de una persona para reasignar el vínculo.',
            });
            return;
          }
          await api.createParentChild({
            parent_id: newConnection.source,
            child_id: newConnection.target,
            relation_role: meta.parentChildRole || 'parent',
          });
          await api.deleteParentChild(meta.relationId);
          setSelectedEdgeId(null);
          await onDataChanged();
        } else if (meta.kind === 'union') {
          if (oldEdge.id.startsWith('u-left-')) {
            if (newConnection.target !== oldEdge.target || newConnection.source.startsWith('union:')) {
              return;
            }
            const keptPartnerId = meta.targetPersonId;
            if (!keptPartnerId || newConnection.source === keptPartnerId) return;
            await api.createUnion({
              partner_a_id: newConnection.source,
              partner_b_id: keptPartnerId,
              union_type: meta.unionType || 'marriage',
              status: meta.unionStatus || 'active',
            });
            await api.deleteUnion(meta.relationId);
          } else if (oldEdge.id.startsWith('u-right-')) {
            if (newConnection.source !== oldEdge.source || newConnection.target.startsWith('union:')) {
              return;
            }
            const keptPartnerId = meta.sourcePersonId;
            if (!keptPartnerId || newConnection.target === keptPartnerId) return;
            await api.createUnion({
              partner_a_id: keptPartnerId,
              partner_b_id: newConnection.target,
              union_type: meta.unionType || 'marriage',
              status: meta.unionStatus || 'active',
            });
            await api.deleteUnion(meta.relationId);
          } else {
            if (newConnection.source.startsWith('union:') || newConnection.target.startsWith('union:')) {
              return;
            }
            await api.createUnion({
              partner_a_id: newConnection.source,
              partner_b_id: newConnection.target,
              union_type: meta.unionType || 'marriage',
              status: meta.unionStatus || 'active',
            });
            await api.deleteUnion(meta.relationId);
          }
          setSelectedEdgeId(null);
          await onDataChanged();
        } else if (meta.kind === 'sibling') {
          if (newConnection.source.startsWith('union:') || newConnection.target.startsWith('union:')) {
            return;
          }
          await api.createSibling({
            person_a_id: newConnection.source,
            person_b_id: newConnection.target,
            sibling_type: meta.siblingType || 'full',
          });
          await api.deleteSibling(meta.relationId);
          setSelectedEdgeId(null);
          await onDataChanged();
        } else if (meta.kind === 'union_child') {
          if (
            newConnection.source !== oldEdge.source ||
            newConnection.target.startsWith('union:') ||
            !meta.partnerAId ||
            !meta.partnerBId
          ) {
            return;
          }
          if (
            newConnection.target === meta.partnerAId ||
            newConnection.target === meta.partnerBId
          ) {
            return;
          }
          await api.createParentChild({
            parent_id: meta.partnerAId,
            child_id: newConnection.target,
            relation_role: 'parent',
          });
          await api.createParentChild({
            parent_id: meta.partnerBId,
            child_id: newConnection.target,
            relation_role: 'parent',
          });
          await api.deleteParentChild(meta.relationId);
          if (meta.secondaryRelationId) {
            await api.deleteParentChild(meta.secondaryRelationId);
          }
          setSelectedEdgeId(null);
          await onDataChanged();
        }
      } catch (err) {
        setEdgeFeedback({
          type: 'error',
          text:
            err instanceof ApiError
              ? err.message
              : 'No se pudo mover la conexión hacia ese integrante.',
        });
      } finally {
        setEdgeActionBusy(false);
      }
    },
    [canEdit, setEdges, onDataChanged, persistTreeLayout]
  );

  const handleChangeSelectedEdgeStyle = useCallback(
    (curveStyle: EdgeCurveStyle) => {
      if (!canEdit || !selectedEdge) return;
      const targetIds =
        selectedEdge.data?.unionGroupId
          ? baseEdges
              .filter((e) => e.data?.unionGroupId === selectedEdge.data?.unionGroupId)
              .map((e) => e.id)
          : [selectedEdge.id];

      const current = customLayoutRef.current;
      const nextPrefs = { ...current.edgePrefs };
      for (const id of targetIds) {
        nextPrefs[id] = { ...(nextPrefs[id] || {}), edgeType: curveStyle };
      }
      persistTreeLayout({ ...current, edgePrefs: nextPrefs }, true);
    },
    [canEdit, selectedEdge, baseEdges, persistTreeLayout]
  );

  const handleUpdateParentRole = useCallback(
    async (role: ParentChildRelation['relation_role']) => {
      if (!canEdit || !selectedEdge?.data || selectedEdge.data.kind !== 'parent_child') return;
      setEdgeActionBusy(true);
      setEdgeFeedback(null);
      try {
        await api.updateParentChild(selectedEdge.data.relationId, { relation_role: role });
        await onDataChanged();
      } catch (err) {
        setEdgeFeedback({
          type: 'error',
          text: err instanceof ApiError ? err.message : 'No se pudo actualizar el rol.',
        });
      } finally {
        setEdgeActionBusy(false);
      }
    },
    [canEdit, selectedEdge, onDataChanged]
  );

  const handleInvertParentChild = useCallback(async () => {
    if (
      !canEdit ||
      !selectedEdge?.data ||
      selectedEdge.data.kind !== 'parent_child' ||
      !selectedEdge.data.sourcePersonId ||
      !selectedEdge.data.targetPersonId
    ) {
      return;
    }
    setEdgeActionBusy(true);
    setEdgeFeedback(null);
    try {
      await api.createParentChild({
        parent_id: selectedEdge.data.targetPersonId,
        child_id: selectedEdge.data.sourcePersonId,
        relation_role: selectedEdge.data.parentChildRole || 'parent',
      });
      await api.deleteParentChild(selectedEdge.data.relationId);
      setSelectedEdgeId(null);
      await onDataChanged();
    } catch (err) {
      setEdgeFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudo invertir la dirección.',
      });
    } finally {
      setEdgeActionBusy(false);
    }
  }, [canEdit, selectedEdge, onDataChanged]);

  const handleUpdateUnion = useCallback(
    async (patch: {
      union_type?: UnionRelation['union_type'];
      status?: UnionRelation['status'];
    }) => {
      if (!canEdit || !selectedEdge?.data || selectedEdge.data.kind !== 'union') return;
      setEdgeActionBusy(true);
      setEdgeFeedback(null);
      try {
        await api.updateUnion(selectedEdge.data.relationId, patch);
        await onDataChanged();
      } catch (err) {
        setEdgeFeedback({
          type: 'error',
          text: err instanceof ApiError ? err.message : 'No se pudo actualizar la unión.',
        });
      } finally {
        setEdgeActionBusy(false);
      }
    },
    [canEdit, selectedEdge, onDataChanged]
  );

  const handleUpdateSiblingType = useCallback(
    async (siblingType: SiblingRelation['sibling_type']) => {
      if (!canEdit || !selectedEdge?.data || selectedEdge.data.kind !== 'sibling') return;
      setEdgeActionBusy(true);
      setEdgeFeedback(null);
      try {
        await api.updateSibling(selectedEdge.data.relationId, { sibling_type: siblingType });
        await onDataChanged();
      } catch (err) {
        setEdgeFeedback({
          type: 'error',
          text: err instanceof ApiError ? err.message : 'No se pudo actualizar la hermandad.',
        });
      } finally {
        setEdgeActionBusy(false);
      }
    },
    [canEdit, selectedEdge, onDataChanged]
  );

  const handleDeleteSelectedEdge = useCallback(async () => {
    if (!canEdit || !selectedEdge?.data || edgeActionBusy) return;
    const meta = selectedEdge.data;
    setEdgeActionBusy(true);
    setEdgeFeedback(null);
    try {
      if (meta.kind === 'parent_child') {
        await api.deleteParentChild(meta.relationId);
      } else if (meta.kind === 'union_child') {
        await api.deleteParentChild(meta.relationId);
        if (meta.secondaryRelationId) {
          await api.deleteParentChild(meta.secondaryRelationId);
        }
      } else if (meta.kind === 'union') {
        await api.deleteUnion(meta.relationId);
      } else if (meta.kind === 'sibling') {
        await api.deleteSibling(meta.relationId);
      }
      setSelectedEdgeId(null);
      await onDataChanged();
    } catch (err) {
      setEdgeFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudo eliminar la conexión.',
      });
    } finally {
      setEdgeActionBusy(false);
    }
  }, [canEdit, selectedEdge, edgeActionBusy, onDataChanged]);

  // Keyboard shortcuts: Escape deselects edge; Delete/Backspace deletes selected edge (admin only)
  useEffect(() => {
    if (!selectedEdgeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setSelectedEdgeId(null);
        setEdgeFeedback(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit && !edgeActionBusy) {
        e.preventDefault();
        handleDeleteSelectedEdge();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEdgeId, canEdit, edgeActionBusy, handleDeleteSelectedEdge]);

  const hasCustomArrangement =
    Object.keys(customLayout.positions).length > 0 ||
    Object.keys(customLayout.edgePrefs).length > 0;

  const handleResetArrangement = useCallback(() => {
    if (!canEdit) return;
    persistTreeLayout(EMPTY_CUSTOM_LAYOUT, true);
    setTimeout(() => {
      fitView({ padding: 0.22, duration: 280 });
    }, 60);
  }, [canEdit, persistTreeLayout, fitView]);

  const selectedEdgeSummary = useMemo(() => {
    if (!selectedEdge?.data) return null;
    const meta = selectedEdge.data;
    const nameOf = (id?: string) => {
      const p = id ? personsById.get(id) : undefined;
      return p ? getFullName(p) : 'Integrante';
    };

    if (meta.kind === 'parent_child') {
      return {
        title: 'Vínculo padre / madre → hijo/a',
        subtitle: `${nameOf(meta.sourcePersonId)} → ${nameOf(meta.targetPersonId)}`,
      };
    }
    if (meta.kind === 'union_child') {
      return {
        title: 'Filiación de pareja hacia hijo/a',
        subtitle: `${nameOf(meta.partnerAId)} y ${nameOf(meta.partnerBId)} → ${nameOf(meta.targetPersonId)}`,
      };
    }
    if (meta.kind === 'union') {
      return {
        title: 'Unión de pareja',
        subtitle: `${nameOf(meta.partnerAId)} ↔ ${nameOf(meta.partnerBId)}`,
      };
    }
    return {
      title: 'Vínculo de hermandad',
      subtitle: `${nameOf(meta.sourcePersonId)} ↔ ${nameOf(meta.targetPersonId)}`,
    };
  }, [selectedEdge, personsById]);

  if (loading && !dataset) {
    return (
      <div className="h-[calc(100vh-8rem)] rounded-xl border border-[#E4DDD0] bg-white flex items-center justify-center">
        <p className="text-sm text-[#57534E]">Construyendo visualización del árbol genealógico...</p>
      </div>
    );
  }

  if (!dataset || dataset.persons.length === 0) {
    return (
      <div className="rounded-xl border border-[#E4DDD0] bg-white p-8 md:p-12 flex flex-col items-center text-center">
        <img
          src="/src/assets/images/botanical_tree_etching_1795891152759.jpg"
          alt="Ilustración botánica de árbol genealógico"
          referrerPolicy="no-referrer"
          className="w-64 h-48 object-cover rounded-lg border border-[#E4DDD0] mb-6"
        />
        <h2 className="font-serif text-3xl font-semibold text-[#1C1917]">
          El árbol familiar está listo para su primer integrante
        </h2>
        <p className="mt-2 max-w-lg text-sm text-[#57534E] leading-relaxed">
          Comienza registrando a un fundador, abuelo o a ti mismo. Desde cada tarjeta podrás conectar padres, madres, parejas e hijos a través de generaciones ilimitadas.
        </p>

        {canEdit ? (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onCreateFirstPerson}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              Registrar primer integrante
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4 text-[#785E3A]" />
              {loadingSample ? 'Cargando ejemplo...' : 'Cargar familia de ejemplo eliminable'}
            </button>
          </div>
        ) : !isAuthenticated ? (
          <div className="mt-6">
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#14532D] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap"
            >
              Acceso Admin para registrar integrantes
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  const effectiveFocusId = focusPersonId || dataset.persons[0]?.id || '';
  const activeCurveType = (selectedEdge?.type as EdgeCurveStyle) || 'smoothstep';

  return (
    <div className="relative h-[calc(100vh-8.5rem)] min-h-[540px] w-full rounded-xl border border-[#E4DDD0] bg-[#FBF9F5] overflow-hidden">
      {/* Barra flotante de controles de navegación genealógica */}
      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-white/95 backdrop-blur-sm border border-[#E4DDD0] rounded-xl p-1.5 shadow-sm">
          {(
            [
              { id: 'all', label: 'Toda la familia' },
              { id: 'branch', label: 'Rama enfocada' },
              { id: 'ancestors', label: 'Antepasados' },
              { id: 'descendants', label: 'Descendientes' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id !== 'all' && !focusPersonId && dataset.persons[0]) {
                  onChangeFocusPersonId(dataset.persons[0].id);
                }
                onChangeFocusMode(tab.id);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                focusMode === tab.id
                  ? 'bg-[#14532D] text-white'
                  : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE6]'
              }`}
            >
              {tab.label}
            </button>
          ))}

          {focusMode !== 'all' && (
            <select
              aria-label="Persona de enfoque"
              value={effectiveFocusId}
              onChange={(e) => onChangeFocusPersonId(e.target.value)}
              className="ml-1 px-2.5 py-1.5 text-xs bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917] max-w-[200px]"
            >
              {dataset.persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {getFullName(p)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-white/95 backdrop-blur-sm border border-[#E4DDD0] rounded-xl p-1.5 shadow-sm">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Resaltar en árbol..."
              className="pl-8 pr-3 py-1.5 text-xs bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg w-44 focus:outline-none focus:border-[#14532D]"
            />
          </div>
          {collapsedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setCollapsedIds(new Set())}
              className="px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE6] rounded-lg whitespace-nowrap"
            >
              Expandir todo
            </button>
          )}
          {canEdit && hasCustomArrangement && (
            <button
              type="button"
              onClick={handleResetArrangement}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#785E3A] hover:bg-[#F3EFE6] rounded-lg whitespace-nowrap"
              title="Volver al orden automático por generaciones"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Orden automático</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fitView({ padding: 0.22, duration: 300 })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F3EFE6] rounded-lg whitespace-nowrap"
            title="Centrar árbol"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Ajustar vista</span>
          </button>
        </div>
      </div>

      {canEdit && layoutNotice && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-2rem)] max-w-2xl bg-amber-50/95 backdrop-blur-sm border border-amber-300 rounded-xl shadow-md p-3 text-xs text-amber-950">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <p className="font-medium">{layoutNotice.text}</p>
              {layoutNotice.type === 'missing_column' && (
                <div className="flex items-center gap-2">
                  <code className="block flex-1 truncate rounded bg-white/90 border border-amber-200 px-2 py-1 font-mono text-[11px] text-[#1C1917]">
                    {TREE_LAYOUT_MIGRATION_SQL}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(TREE_LAYOUT_MIGRATION_SQL);
                      setCopiedMigrationSql(true);
                      setTimeout(() => setCopiedMigrationSql(false), 2000);
                    }}
                    className="px-2.5 py-1 rounded bg-[#14532D] text-white font-medium whitespace-nowrap hover:bg-[#0F3D22]"
                  >
                    {copiedMigrationSql ? 'SQL copiado' : 'Copiar SQL'}
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLayoutNotice(null)}
              aria-label="Cerrar aviso"
              className="p-1 rounded hover:bg-amber-200/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Inspector dinámico de línea seleccionada (solo administrador) */}
      {canEdit && selectedEdge && selectedEdgeSummary ? (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-2rem)] max-w-3xl bg-white/95 backdrop-blur-sm border border-[#E4DDD0] rounded-xl shadow-lg p-3.5 sm:px-4 sm:py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F3EFE6]">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider font-medium text-[#785E3A]">
                {selectedEdgeSummary.title}
              </div>
              <div className="text-sm font-serif font-semibold text-[#1C1917] truncate">
                {selectedEdgeSummary.subtitle}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 p-0.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg">
                {EDGE_CURVE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleChangeSelectedEdgeStyle(opt.value)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      activeCurveType === opt.value
                        ? 'bg-[#14532D] text-white'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedEdgeId(null);
                  setEdgeFeedback(null);
                }}
                aria-label="Cerrar inspector de conexión"
                className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F3EFE6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {edgeFeedback && (
            <div
              role="alert"
              className="mt-2.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {edgeFeedback.text}
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            {canEdit ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedEdge.data?.kind === 'parent_child' && (
                    <>
                      <select
                        aria-label="Rol de parentesco"
                        disabled={edgeActionBusy}
                        value={selectedEdge.data.parentChildRole || 'parent'}
                        onChange={(e) =>
                          handleUpdateParentRole(
                            e.target.value as ParentChildRelation['relation_role']
                          )
                        }
                        className="px-2.5 py-1.5 text-xs bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917]"
                      >
                        <option value="father">Padre</option>
                        <option value="mother">Madre</option>
                        <option value="parent">Padre / Madre</option>
                        <option value="adoptive_father">Padre adoptivo</option>
                        <option value="adoptive_mother">Madre adoptiva</option>
                        <option value="adoptive_parent">Progenitor adoptivo</option>
                      </select>

                      <button
                        type="button"
                        disabled={edgeActionBusy}
                        onClick={handleInvertParentChild}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Invertir dirección
                      </button>
                    </>
                  )}

                  {selectedEdge.data?.kind === 'union' && (
                    <>
                      <select
                        aria-label="Tipo de unión"
                        disabled={edgeActionBusy}
                        value={selectedEdge.data.unionType || 'marriage'}
                        onChange={(e) =>
                          handleUpdateUnion({
                            union_type: e.target.value as UnionRelation['union_type'],
                          })
                        }
                        className="px-2.5 py-1.5 text-xs bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917]"
                      >
                        <option value="marriage">Matrimonio</option>
                        <option value="partnership">Pareja / Unión libre</option>
                        <option value="other">Otra unión</option>
                      </select>

                      <select
                        aria-label="Estado de la unión"
                        disabled={edgeActionBusy}
                        value={selectedEdge.data.unionStatus || 'active'}
                        onChange={(e) =>
                          handleUpdateUnion({
                            status: e.target.value as UnionRelation['status'],
                          })
                        }
                        className="px-2.5 py-1.5 text-xs bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917]"
                      >
                        <option value="active">Activa</option>
                        <option value="ended">Finalizada / Separación</option>
                        <option value="widowed">Viudez</option>
                      </select>
                    </>
                  )}

                  {selectedEdge.data?.kind === 'sibling' && (
                    <select
                      aria-label="Tipo de hermandad"
                      disabled={edgeActionBusy}
                      value={selectedEdge.data.siblingType || 'full'}
                      onChange={(e) =>
                        handleUpdateSiblingType(
                          e.target.value as SiblingRelation['sibling_type']
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917]"
                    >
                      <option value="full">Hermanos de padre y madre</option>
                      <option value="half">Medios hermanos</option>
                      <option value="adoptive">Hermanos adoptivos</option>
                      <option value="other">Otro vínculo fraternal</option>
                    </select>
                  )}

                  <span className="hidden md:inline text-[11px] text-[#78716C]">
                    Arrastra los extremos de la línea para moverla de lado o de persona
                  </span>
                </div>

                <button
                  type="button"
                  disabled={edgeActionBusy}
                  onClick={handleDeleteSelectedEdge}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {edgeActionBusy ? 'Actualizando...' : 'Eliminar línea'}
                </button>
              </>
            ) : (
              <div className="text-xs text-[#57534E]">
                Modo lectura · Puedes mover las tarjetas y cambiar el estilo visual de las líneas para explorar el árbol.
              </div>
            )}
          </div>
        </div>
      ) : canEdit ? (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-10 hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-white/95 border border-[#E4DDD0] shadow-xs text-[11px] text-[#57534E]">
          <Link2 className="h-3.5 w-3.5 text-[#14532D] shrink-0" />
          <span>
            Haz clic en cualquier línea para cambiarla, mover sus extremos o borrarla · Arrastra tarjetas para organizar el árbol
          </span>
        </div>
      ) : null}

      <ReactFlow<GenealogyFlowNode, GenealogyFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onEdgeClick={
          canEdit
            ? (_event, edge) => {
                setEdgeFeedback(null);
                setSelectedEdgeId(edge.id);
              }
            : undefined
        }
        onPaneClick={() => {
          setSelectedEdgeId(null);
          setEdgeFeedback(null);
        }}
        onConnect={canEdit ? handleConnect : undefined}
        onConnectEnd={canEdit ? handleConnectEnd : undefined}
        onReconnect={canEdit ? handleReconnect : undefined}
        onNodeDrag={canEdit ? handleNodeDrag : undefined}
        onNodeDragStop={canEdit ? handleNodeDragStop : undefined}
        edgesReconnectable={canEdit}
        elementsSelectable={canEdit}
        reconnectRadius={24}
        deleteKeyCode={null}
        connectionMode={ConnectionMode.Loose}
        connectionLineStyle={{ stroke: '#14532D', strokeWidth: 2, strokeDasharray: '5 4' }}
        nodesConnectable={canEdit}
        nodesDraggable={canEdit}
        nodeDragThreshold={6}
        fitView
        minZoom={0.15}
        maxZoom={1.75}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.25} color="#D6CEBE" />
        <Controls showInteractive={false} />
        <MiniMap
          nodeColor={(node) => (node.type === 'unionNode' ? '#785E3A' : '#14532D')}
          maskColor="rgba(251, 249, 245, 0.72)"
        />
      </ReactFlow>

      <TreeConnectModal
        pending={pendingConnection}
        dataset={dataset}
        onClose={() => {
          setPendingConnection(null);
          setNodes(layoutNodes);
        }}
        onConnected={async () => {
          setPendingConnection(null);
          await onDataChanged();
        }}
      />
    </div>
  );
}

export function FamilyTreeView(props: FamilyTreeViewProps) {
  return (
    <ReactFlowProvider>
      <FamilyTreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
