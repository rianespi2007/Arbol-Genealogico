import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Check, Heart, Link2, Users, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getFullName } from '../lib/formatters';
import {
  inferParentRoleForPerson,
  validateRelationChoice,
  type DragRelationChoice,
} from '../lib/genealogyValidation';
import type { ParentRole, Person, SiblingType, TreeDataset, UnionType } from '../types/genealogy';

export type PendingDiagramConnection =
  | {
      kind: 'person_to_person';
      sourcePerson: Person;
      targetPerson: Person;
      suggestedChoice: DragRelationChoice;
      triggerLabel: string;
    }
  | {
      kind: 'union_to_child';
      partnerA: Person;
      partnerB: Person;
      childPerson: Person;
    };

interface TreeConnectModalProps {
  pending: PendingDiagramConnection | null;
  dataset: TreeDataset | null;
  onClose: () => void;
  onConnected: () => Promise<void>;
}

export function TreeConnectModal({
  pending,
  dataset,
  onClose,
  onConnected,
}: TreeConnectModalProps) {
  const [choice, setChoice] = useState<DragRelationChoice>('source_parent');
  const [parentRole, setParentRole] = useState<ParentRole>('parent');
  const [unionType, setUnionType] = useState<UnionType>('marriage');
  const [siblingType, setSiblingType] = useState<SiblingType>('full');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validations = useMemo(() => {
    if (!pending || pending.kind !== 'person_to_person' || !dataset) return null;
    return {
      source_parent: validateRelationChoice(
        dataset,
        pending.sourcePerson,
        pending.targetPerson,
        'source_parent'
      ),
      target_parent: validateRelationChoice(
        dataset,
        pending.sourcePerson,
        pending.targetPerson,
        'target_parent'
      ),
      union: validateRelationChoice(dataset, pending.sourcePerson, pending.targetPerson, 'union'),
      sibling: validateRelationChoice(
        dataset,
        pending.sourcePerson,
        pending.targetPerson,
        'sibling'
      ),
    };
  }, [pending, dataset]);

  const unionChildChecks = useMemo(() => {
    if (!pending || pending.kind !== 'union_to_child' || !dataset) return null;
    const checkA = validateRelationChoice(
      dataset,
      pending.partnerA,
      pending.childPerson,
      'source_parent'
    );
    const checkB = validateRelationChoice(
      dataset,
      pending.partnerB,
      pending.childPerson,
      'source_parent'
    );
    return {
      checkA,
      checkB,
      valid: checkA.valid && checkB.valid,
      reason: !checkA.valid ? checkA.reason : !checkB.valid ? checkB.reason : undefined,
    };
  }, [pending, dataset]);

  useEffect(() => {
    if (!pending) return;
    setError(null);
    setUnionType('marriage');
    setSiblingType('full');

    if (pending.kind === 'person_to_person') {
      // Pick suggested choice if valid, otherwise pick first valid choice
      const preferred = pending.suggestedChoice;
      const order: DragRelationChoice[] = [
        preferred,
        'source_parent',
        'target_parent',
        'union',
        'sibling',
      ];
      const best =
        order.find((opt) => validations?.[opt].valid) ?? preferred;
      setChoice(best);

      const actingParent =
        best === 'source_parent' ? pending.sourcePerson : pending.targetPerson;
      setParentRole(inferParentRoleForPerson(actingParent));
    }
  }, [pending, validations]);

  useEffect(() => {
    if (!pending || pending.kind !== 'person_to_person') return;
    if (choice === 'source_parent') {
      setParentRole(inferParentRoleForPerson(pending.sourcePerson));
    } else if (choice === 'target_parent') {
      setParentRole(inferParentRoleForPerson(pending.targetPerson));
    }
  }, [choice, pending]);

  if (!pending || !dataset) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (pending.kind === 'union_to_child') {
      if (unionChildChecks && !unionChildChecks.valid) {
        setError(unionChildChecks.reason || 'Esta conexión no es genealógicamente lógica.');
        return;
      }
      setSubmitting(true);
      try {
        await Promise.all([
          api.createParentChild({
            parent_id: pending.partnerA.id,
            child_id: pending.childPerson.id,
            relation_role: inferParentRoleForPerson(pending.partnerA),
          }),
          api.createParentChild({
            parent_id: pending.partnerB.id,
            child_id: pending.childPerson.id,
            relation_role: inferParentRoleForPerson(pending.partnerB),
          }),
        ]);
        await onConnected();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'No se pudo vincular el hijo a la unión.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const activeValidation = validations?.[choice];
    if (activeValidation && !activeValidation.valid) {
      setError(activeValidation.reason || 'Esta conexión no es genealógicamente lógica.');
      return;
    }

    setSubmitting(true);
    try {
      if (choice === 'source_parent') {
        await api.createParentChild({
          parent_id: pending.sourcePerson.id,
          child_id: pending.targetPerson.id,
          relation_role: parentRole,
        });
      } else if (choice === 'target_parent') {
        await api.createParentChild({
          parent_id: pending.targetPerson.id,
          child_id: pending.sourcePerson.id,
          relation_role: parentRole,
        });
      } else if (choice === 'union') {
        await api.createUnion({
          partner_a_id: pending.sourcePerson.id,
          partner_b_id: pending.targetPerson.id,
          union_type: unionType,
          status: 'active',
        });
      } else {
        await api.createSibling({
          person_a_id: pending.sourcePerson.id,
          person_b_id: pending.targetPerson.id,
          sibling_type: siblingType,
        });
      }
      await onConnected();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear la conexión familiar.');
    } finally {
      setSubmitting(false);
    }
  };

  if (pending.kind === 'union_to_child') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-[2px] p-4"
        role="dialog"
        aria-modal="true"
        onClick={() => !submitting && onClose()}
      >
        <div
          className="w-full max-w-md bg-white border border-[#E4DDD0] rounded-xl shadow-lg p-6"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 border-b border-[#E4DDD0] pb-4">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Conectar hijo/a a la unión
              </h2>
              <p className="mt-1 text-xs text-[#57534E]">
                Se vinculará a ambos integrantes de la pareja como padres.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-[#78716C] hover:text-[#1C1917] p-1 rounded-md"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="p-4 rounded-lg bg-[#FBF9F5] border border-[#E4DDD0] space-y-2 text-sm">
              <div className="flex items-center gap-2 text-[#785E3A] font-medium">
                <Heart className="h-4 w-4 shrink-0" />
                <span>
                  {getFullName(pending.partnerA)} &amp; {getFullName(pending.partnerB)}
                </span>
              </div>
              <div className="text-xs text-[#78716C] pl-6">↓ Padre y madre de</div>
              <div className="font-semibold text-[#1C1917] pl-6">
                {getFullName(pending.childPerson)}
              </div>
            </div>

            {unionChildChecks && !unionChildChecks.valid && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{unionChildChecks.reason}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || Boolean(unionChildChecks && !unionChildChecks.valid)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {submitting ? 'Conectando...' : 'Confirmar conexión'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const options: Array<{
    id: DragRelationChoice;
    title: string;
    subtitle: string;
    icon: typeof Link2;
  }> = [
    {
      id: 'source_parent',
      title: `${getFullName(pending.sourcePerson)} es padre/madre de ${getFullName(pending.targetPerson)}`,
      subtitle: 'Relación descendente (generación superior → inferior)',
      icon: ArrowRight,
    },
    {
      id: 'target_parent',
      title: `${getFullName(pending.targetPerson)} es padre/madre de ${getFullName(pending.sourcePerson)}`,
      subtitle: 'Relación ascendente (hijo/a → padre o madre)',
      icon: ArrowRight,
    },
    {
      id: 'union',
      title: 'Pareja / Matrimonio',
      subtitle: `Unión familiar entre ${pending.sourcePerson.first_name} y ${pending.targetPerson.first_name}`,
      icon: Heart,
    },
    {
      id: 'sibling',
      title: 'Hermanos',
      subtitle: 'Vínculo fraternal en la misma generación',
      icon: Users,
    },
  ];

  const activeCheck = validations?.[choice];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#E4DDD0] rounded-xl shadow-lg p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E4DDD0] pb-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#785E3A] font-medium">
              {pending.triggerLabel}
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-[#1C1917]">
              Confirmar vínculo en el diagrama
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#78716C] hover:text-[#1C1917] p-1 rounded-md"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-2">
            {options.map((opt) => {
              const Icon = opt.icon;
              const check = validations?.[opt.id];
              const isValid = check ? check.valid : true;
              const selected = choice === opt.id;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isValid}
                  onClick={() => setChoice(opt.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    !isValid
                      ? 'bg-[#FBF9F5] border-[#E4DDD0]/70 opacity-55 cursor-not-allowed'
                      : selected
                        ? 'bg-[#14532D]/5 border-[#14532D] ring-1 ring-[#14532D]/25'
                        : 'bg-white border-[#E4DDD0] hover:bg-[#FBF9F5]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <Icon
                      className={`h-4 w-4 mt-0.5 shrink-0 ${
                        selected && isValid ? 'text-[#14532D]' : 'text-[#785E3A]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[#1C1917]">{opt.title}</div>
                      <div className="text-xs text-[#57534E] mt-0.5">
                        {!isValid && check?.reason ? check.reason : opt.subtitle}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {(choice === 'source_parent' || choice === 'target_parent') && activeCheck?.valid && (
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Rol de parentesco
              </label>
              <select
                value={parentRole}
                onChange={(e) => setParentRole(e.target.value as ParentRole)}
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:border-[#14532D]"
              >
                <option value="father">Padre</option>
                <option value="mother">Madre</option>
                <option value="parent">Progenitor / Tutor</option>
                <option value="adoptive_father">Padre adoptivo</option>
                <option value="adoptive_mother">Madre adoptiva</option>
                <option value="adoptive_parent">Progenitor adoptivo</option>
              </select>
            </div>
          )}

          {choice === 'union' && activeCheck?.valid && (
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Tipo de unión
              </label>
              <select
                value={unionType}
                onChange={(e) => setUnionType(e.target.value as UnionType)}
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:border-[#14532D]"
              >
                <option value="marriage">Matrimonio</option>
                <option value="partnership">Pareja / Unión libre</option>
                <option value="other">Otro vínculo</option>
              </select>
            </div>
          )}

          {choice === 'sibling' && activeCheck?.valid && (
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Tipo de hermandad
              </label>
              <select
                value={siblingType}
                onChange={(e) => setSiblingType(e.target.value as SiblingType)}
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:border-[#14532D]"
              >
                <option value="full">Hermanos de padre y madre</option>
                <option value="half">Medio hermanos</option>
                <option value="adoptive">Hermanos adoptivos</option>
                <option value="other">Otro vínculo fraternal</option>
              </select>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4DDD0]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !activeCheck?.valid}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {submitting ? 'Guardando vínculo...' : 'Conectar familiares'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
