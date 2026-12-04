import type {
  ParentChildRelation,
  ParentRole,
  Person,
  SiblingRelation,
  TreeDataset,
  UnionRelation,
} from '../types/genealogy';

export type DragRelationChoice = 'source_parent' | 'target_parent' | 'union' | 'sibling';

export function extractBirthYear(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const match = dateStr.trim().match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

export function inferParentRoleForPerson(person: Person | undefined): ParentRole {
  if (person?.gender === 'male') return 'father';
  if (person?.gender === 'female') return 'mother';
  return 'parent';
}

function isAncestorOf(
  candidateAncestorId: string,
  personId: string,
  pcr: ParentChildRelation[]
): boolean {
  const visited = new Set<string>();
  const queue = [personId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const rel of pcr) {
      if (rel.child_id === curr) {
        if (rel.parent_id === candidateAncestorId) return true;
        if (!visited.has(rel.parent_id)) {
          visited.add(rel.parent_id);
          queue.push(rel.parent_id);
        }
      }
    }
  }
  return false;
}

export function hasUnionBetween(aId: string, bId: string, unions: UnionRelation[]): boolean {
  return unions.some(
    (u) =>
      (u.partner_a_id === aId && u.partner_b_id === bId) ||
      (u.partner_a_id === bId && u.partner_b_id === aId)
  );
}

export function hasDirectSiblingBetween(
  aId: string,
  bId: string,
  siblings: SiblingRelation[],
  pcr: ParentChildRelation[]
): boolean {
  const explicit = siblings.some(
    (s) =>
      (s.person_a_id === aId && s.person_b_id === bId) ||
      (s.person_a_id === bId && s.person_b_id === aId)
  );
  if (explicit) return true;

  const parentsA = new Set(pcr.filter((r) => r.child_id === aId).map((r) => r.parent_id));
  for (const rel of pcr) {
    if (rel.child_id === bId && parentsA.has(rel.parent_id)) {
      return true;
    }
  }
  return false;
}

export interface RelationCheckResult {
  valid: boolean;
  reason?: string;
}

export function validateRelationChoice(
  dataset: TreeDataset,
  sourcePerson: Person,
  targetPerson: Person,
  choice: DragRelationChoice
): RelationCheckResult {
  if (sourcePerson.id === targetPerson.id) {
    return { valid: false, reason: 'No puedes vincular a una persona consigo misma.' };
  }

  const { parentChildRelations: pcr, unions, siblingRelations } = dataset;

  const isAlreadyUnion = hasUnionBetween(sourcePerson.id, targetPerson.id, unions);
  const isAlreadySibling = hasDirectSiblingBetween(
    sourcePerson.id,
    targetPerson.id,
    siblingRelations,
    pcr
  );
  const sourceIsAncestor = isAncestorOf(sourcePerson.id, targetPerson.id, pcr);
  const targetIsAncestor = isAncestorOf(targetPerson.id, sourcePerson.id, pcr);

  if (choice === 'source_parent' || choice === 'target_parent') {
    const parent = choice === 'source_parent' ? sourcePerson : targetPerson;
    const child = choice === 'source_parent' ? targetPerson : sourcePerson;

    const alreadyDirectParent = pcr.some(
      (r) => r.parent_id === parent.id && r.child_id === child.id
    );
    if (alreadyDirectParent) {
      return {
        valid: false,
        reason: `${parent.first_name} ya figura como padre o madre de ${child.first_name}.`,
      };
    }

    if (isAncestorOf(child.id, parent.id, pcr)) {
      return {
        valid: false,
        reason: `Crearía un ciclo genealógico: ${child.first_name} ya es antepasado de ${parent.first_name}.`,
      };
    }

    if (isAlreadyUnion) {
      return {
        valid: false,
        reason: 'Ambos integrantes están registrados como pareja; no pueden vincularse como padre e hijo.',
      };
    }

    if (isAlreadySibling) {
      return {
        valid: false,
        reason: 'Ambos integrantes figuran como hermanos; no pueden vincularse como padre e hijo.',
      };
    }

    const parentYear = extractBirthYear(parent.birth_date);
    const childYear = extractBirthYear(child.birth_date);
    if (parentYear !== null && childYear !== null && parentYear >= childYear) {
      return {
        valid: false,
        reason: `Inconsistencia cronológica: ${parent.first_name} (${parentYear}) no pudo nacer después o el mismo año que ${child.first_name} (${childYear}).`,
      };
    }

    return { valid: true };
  }

  if (choice === 'union') {
    if (isAlreadyUnion) {
      return {
        valid: false,
        reason: 'Ya existe una unión o matrimonio registrado entre ambos integrantes.',
      };
    }

    if (sourceIsAncestor || targetIsAncestor) {
      return {
        valid: false,
        reason: 'No es lógico registrar una unión de pareja entre ascendientes y descendientes directos.',
      };
    }

    if (isAlreadySibling) {
      return {
        valid: false,
        reason: 'Ambos integrantes están vinculados como hermanos.',
      };
    }

    return { valid: true };
  }

  // choice === 'sibling'
  if (isAlreadySibling) {
    return {
      valid: false,
      reason: 'Ambos integrantes ya constan como hermanos en el árbol.',
    };
  }

  if (sourceIsAncestor || targetIsAncestor) {
    return {
      valid: false,
      reason: 'Un padre, madre o abuelo no puede vincularse como hermano de su descendiente.',
    };
  }

  if (isAlreadyUnion) {
    return {
      valid: false,
      reason: 'Ambos integrantes están registrados como pareja o cónyuges.',
    };
  }

  return { valid: true };
}
