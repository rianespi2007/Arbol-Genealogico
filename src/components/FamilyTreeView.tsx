import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
  type OnConnect,
  type OnConnectEnd,
  type OnNodeDrag,
} from '@xyflow/react';
import {
  ChevronDown,
  ChevronRight,
  Heart,
  Link2,
  Maximize2,
  Plus,
  Search,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { formatLifespan, getFullName } from '../lib/formatters';
import { extractBirthYear, type DragRelationChoice } from '../lib/genealogyValidation';
import {
  buildGenealogyGraph,
  type GenealogyFlowNode,
  type PersonNodeData,
  type UnionNodeData,
} from '../lib/treeLayout';
import type { Person, TreeDataset, TreeFocusMode } from '../types/genealogy';
import { PortraitAvatar } from './PortraitAvatar';
import { TreeConnectModal, type PendingDiagramConnection } from './TreeConnectModal';

const CARD_WIDTH = 248;
const CARD_APPROX_HEIGHT = 132;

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
    : '!bg-[#14532D] !w-2 !h-2 !border-white pointer-events-none';

  const sideHandleClass = canEdit
    ? '!bg-[#785E3A] !w-3 !h-3 !border-2 !border-white transition-transform group-hover:scale-125 cursor-crosshair'
    : '!bg-[#785E3A] !w-2 !h-2 !border-white pointer-events-none';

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
        type="target"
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
        type="target"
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
  const { union } = data;
  return (
    <div
      title={
        union.union_type === 'marriage'
          ? 'Matrimonio · Arrastra desde el punto inferior hacia un hijo'
          : 'Unión familiar · Arrastra desde el punto inferior hacia un hijo'
      }
      className="h-7 w-7 rounded-full bg-[#FBF9F5] border border-[#785E3A] flex items-center justify-center text-[#785E3A] shadow-xs"
    >
      <Handle type="target" position={Position.Left} id="left" className="!opacity-0 pointer-events-none" />
      <Handle type="target" position={Position.Right} id="right" className="!opacity-0 pointer-events-none" />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        onClick={(e) => e.stopPropagation()}
        className="!bg-[#14532D] !w-2.5 !h-2.5 !border-white cursor-crosshair"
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
  const lastLayoutKeyRef = useRef<string>('');

  const personsById = useMemo(() => {
    const map = new Map<string, Person>();
    for (const p of dataset?.persons || []) {
      map.set(p.id, p);
    }
    return map;
  }, [dataset]);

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

  const { nodes: layoutNodes, edges } = useMemo(() => {
    if (!dataset) return { nodes: [], edges: [] };
    return buildGenealogyGraph({
      dataset,
      focusMode,
      focusPersonId: focusPersonId || dataset.persons[0]?.id || null,
      collapsedIds,
      searchQuery,
      canEdit,
      onSelectPerson,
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
    onSelectPerson,
    handleToggleCollapse,
    handleQuickAdd,
  ]);

  const [nodes, setNodes, onNodesChange] = useNodesState<GenealogyFlowNode>(layoutNodes);

  useEffect(() => {
    setNodes(layoutNodes);
  }, [layoutNodes, setNodes]);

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

      // Union node + person node -> link child to both parents in the union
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

  const handleNodeDragStop: OnNodeDrag<GenealogyFlowNode> = useCallback(
    (_event, draggedNode) => {
      if (!canEdit || !dataset || draggedNode.type !== 'personNode') return;

      const centerX = draggedNode.position.x + CARD_WIDTH / 2;
      const centerY = draggedNode.position.y + CARD_APPROX_HEIGHT / 2;

      const targetPersonNode = nodes.find(
        (n) =>
          n.id !== draggedNode.id &&
          n.type === 'personNode' &&
          centerX >= n.position.x - 12 &&
          centerX <= n.position.x + CARD_WIDTH + 12 &&
          centerY >= n.position.y - 12 &&
          centerY <= n.position.y + CARD_APPROX_HEIGHT + 12
      );

      const targetUnionNode = !targetPersonNode
        ? nodes.find(
            (n) =>
              n.type === 'unionNode' &&
              centerX >= n.position.x - 24 &&
              centerX <= n.position.x + 52 &&
              centerY >= n.position.y - 24 &&
              centerY <= n.position.y + 52
          )
        : undefined;

      if (!targetPersonNode && !targetUnionNode) {
        return;
      }

      // Restore structured layout positions cleanly after drop overlap
      setNodes(layoutNodes);

      if (targetUnionNode) {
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
        if (!sourcePerson || !targetPerson) return;

        const origDragged = layoutNodes.find((n) => n.id === draggedNode.id);
        const origTarget = layoutNodes.find((n) => n.id === targetPersonNode.id);

        let suggested: DragRelationChoice = 'union';
        const sYear = extractBirthYear(sourcePerson.birth_date);
        const tYear = extractBirthYear(targetPerson.birth_date);
        if (sYear !== null && tYear !== null && Math.abs(sYear - tYear) >= 12) {
          suggested = sYear < tYear ? 'source_parent' : 'target_parent';
        } else if (origDragged && origTarget) {
          if (origDragged.position.y < origTarget.position.y - 20) suggested = 'source_parent';
          else if (origDragged.position.y > origTarget.position.y + 20) suggested = 'target_parent';
        }

        setPendingConnection({
          kind: 'person_to_person',
          sourcePerson,
          targetPerson,
          suggestedChoice: suggested,
          triggerLabel: 'Tarjeta arrastrada sobre integrante',
        });
      }
    },
    [canEdit, dataset, nodes, layoutNodes, setNodes, openConnectionBetweenIds, personsById]
  );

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

        <div className="pointer-events-auto flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-[#E4DDD0] rounded-xl p-1.5 shadow-sm">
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

      {canEdit && dataset.persons.length >= 2 && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-10 hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-white/95 border border-[#E4DDD0] shadow-xs text-[11px] text-[#57534E]">
          <Link2 className="h-3.5 w-3.5 text-[#14532D] shrink-0" />
          <span>
            Arrastra desde los puntos de conexión o suelta una tarjeta sobre otra para vincular familiares
          </span>
        </div>
      )}

      <ReactFlow<GenealogyFlowNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onConnect={canEdit ? handleConnect : undefined}
        onConnectEnd={canEdit ? handleConnectEnd : undefined}
        onNodeDragStop={canEdit ? handleNodeDragStop : undefined}
        connectionMode={ConnectionMode.Loose}
        connectionLineStyle={{ stroke: '#14532D', strokeWidth: 2, strokeDasharray: '5 4' }}
        nodesConnectable={canEdit}
        nodesDraggable={canEdit}
        nodeDragThreshold={6}
        fitView
        minZoom={0.15}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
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
