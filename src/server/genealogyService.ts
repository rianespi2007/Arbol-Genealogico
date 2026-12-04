import type {
  ParentChildRelation,
  Person,
  SiblingRelation,
  Story,
  UnionRelation,
} from '../types/genealogy.ts';

/**
 * Checks whether adding `parentId -> childId` would create a cycle in the ancestry graph.
 * Returns true if `childId === parentId` or if `childId` is already an ancestor of `parentId`.
 */
export function wouldCreateCycle(
  relations: Array<{ parent_id: string; child_id: string }>,
  parentId: string,
  childId: string
): boolean {
  if (parentId === childId) return true;

  const parentsOf = new Map<string, string[]>();
  for (const rel of relations) {
    const list = parentsOf.get(rel.child_id) || [];
    list.push(rel.parent_id);
    parentsOf.set(rel.child_id, list);
  }

  // BFS upward from parentId to verify childId is not an ancestor of parentId
  const visited = new Set<string>();
  const queue: string[] = [parentId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === childId) return true;
    if (visited.has(current)) continue;
    visited.add(current);

    const parents = parentsOf.get(current) || [];
    for (const p of parents) {
      if (!visited.has(p)) {
        queue.push(p);
      }
    }
  }

  return false;
}

/**
 * Computes consistent generation levels (0-based from oldest ancestors) across unlimited generations,
 * aligning partners at the same generation level whenever possible.
 */
export function computeGenerations(
  persons: Person[],
  parentChild: ParentChildRelation[],
  unions: UnionRelation[]
): { generationsByPersonId: Record<string, number>; generationsCount: number } {
  const activeIds = new Set(persons.map((p) => p.id));
  const level = new Map<string, number>();

  for (const id of activeIds) {
    level.set(id, 0);
  }

  const activeParentChild = parentChild.filter(
    (r) => activeIds.has(r.parent_id) && activeIds.has(r.child_id)
  );
  const activeUnions = unions.filter(
    (u) => activeIds.has(u.partner_a_id) && activeIds.has(u.partner_b_id)
  );

  // Relax constraints iteratively (Bellman-Ford style, bounded by person count + 2)
  const maxIterations = Math.max(persons.length + 2, 10);
  for (let i = 0; i < maxIterations; i++) {
    let changed = false;

    for (const rel of activeParentChild) {
      const parentLevel = level.get(rel.parent_id) ?? 0;
      const childLevel = level.get(rel.child_id) ?? 0;
      if (childLevel < parentLevel + 1) {
        level.set(rel.child_id, parentLevel + 1);
        changed = true;
      }
    }

    // Align partners to the higher generation depth among them so couples sit on the same row
    for (const u of activeUnions) {
      const a = level.get(u.partner_a_id) ?? 0;
      const b = level.get(u.partner_b_id) ?? 0;
      if (a !== b) {
        const synced = Math.max(a, b);
        level.set(u.partner_a_id, synced);
        level.set(u.partner_b_id, synced);
        changed = true;
      }
    }

    if (!changed) break;
  }

  // Normalize minimum generation to 0
  let minLevel = Infinity;
  let maxLevel = 0;
  for (const val of level.values()) {
    if (val < minLevel) minLevel = val;
    if (val > maxLevel) maxLevel = val;
  }
  if (!Number.isFinite(minLevel)) {
    return { generationsByPersonId: {}, generationsCount: 0 };
  }

  const generationsByPersonId: Record<string, number> = {};
  for (const [id, val] of level.entries()) {
    generationsByPersonId[id] = val - minLevel;
  }

  return {
    generationsByPersonId,
    generationsCount: persons.length === 0 ? 0 : maxLevel - minLevel + 1,
  };
}

/**
 * Computes upcoming birthdays in the next 60 days for living members with month/day in birth_date.
 */
export function computeUpcomingBirthdays(persons: Person[], now = new Date()) {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const results: Array<{
    person: Person;
    daysUntil: number;
    turningAge: number | null;
    nextBirthdayLabel: string;
  }> = [];

  for (const person of persons) {
    if (!person.is_living || !person.birth_date) continue;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(person.birth_date.trim());
    if (!match) continue;

    const birthYear = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);

    let nextBday = new Date(todayStart.getFullYear(), month, day);
    if (nextBday < todayStart) {
      nextBday = new Date(todayStart.getFullYear() + 1, month, day);
    }

    const diffMs = nextBday.getTime() - todayStart.getTime();
    const daysUntil = Math.round(diffMs / (1000 * 60 * 60 * 24));
    if (daysUntil >= 0 && daysUntil <= 60) {
      const turningAge =
        birthYear > 1800 && nextBday.getFullYear() >= birthYear
          ? nextBday.getFullYear() - birthYear
          : null;
      const nextBirthdayLabel = nextBday.toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'long',
      });
      results.push({ person, daysUntil, turningAge, nextBirthdayLabel });
    }
  }

  results.sort((a, b) => a.daysUntil - b.daysUntil);
  return results.slice(0, 6);
}

/**
 * Extracts derived siblings (people sharing at least one parent) merged with explicit sibling links.
 */
export function getSiblingsForPerson(
  personId: string,
  personsById: Map<string, Person>,
  parentChild: ParentChildRelation[],
  explicitSiblings: SiblingRelation[]
): Array<{ person: Person; source: 'derived' | 'explicit'; relationId?: string; siblingType?: string }> {
  const myParentIds = new Set(
    parentChild.filter((r) => r.child_id === personId).map((r) => r.parent_id)
  );

  const resultMap = new Map<
    string,
    { person: Person; source: 'derived' | 'explicit'; relationId?: string; siblingType?: string }
  >();

  if (myParentIds.size > 0) {
    for (const rel of parentChild) {
      if (myParentIds.has(rel.parent_id) && rel.child_id !== personId) {
        const sibling = personsById.get(rel.child_id);
        if (sibling && !resultMap.has(sibling.id)) {
          resultMap.set(sibling.id, { person: sibling, source: 'derived' });
        }
      }
    }
  }

  for (const link of explicitSiblings) {
    const otherId =
      link.person_a_id === personId
        ? link.person_b_id
        : link.person_b_id === personId
          ? link.person_a_id
          : null;
    if (!otherId) continue;
    const sibling = personsById.get(otherId);
    if (sibling) {
      resultMap.set(sibling.id, {
        person: sibling,
        source: 'explicit',
        relationId: link.id,
        siblingType: link.sibling_type,
      });
    }
  }

  return Array.from(resultMap.values());
}

export function sortStoriesChronologically(stories: Story[]): Story[] {
  return [...stories].sort((a, b) => {
    const dateA = a.event_date || a.created_at;
    const dateB = b.event_date || b.created_at;
    return dateB.localeCompare(dateA);
  });
}
