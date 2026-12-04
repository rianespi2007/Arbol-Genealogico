import type { GenderOption, Person, StoryCategory, UserRole } from '../types/genealogy';

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function formatFlexibleDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Fecha desconocida';
  const trimmed = dateStr.trim();
  if (/^\d{4}$/.test(trimmed)) return trimmed;

  const ym = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (ym) {
    const monthIdx = Number(ym[2]) - 1;
    const monthName = MONTHS_ES[monthIdx] || ym[2];
    return `${monthName} de ${ym[1]}`;
  }

  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymd) {
    const day = Number(ymd[3]);
    const monthIdx = Number(ymd[2]) - 1;
    const monthName = MONTHS_ES[monthIdx] || ymd[2];
    return `${day} de ${monthName} de ${ymd[1]}`;
  }

  return trimmed;
}

export function extractYear(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const match = /^(\d{4})/.exec(dateStr.trim());
  return match ? match[1] : null;
}

export function formatLifespan(person: Person): string {
  const bYear = extractYear(person.birth_date);
  const dYear = extractYear(person.death_date);

  if (person.is_living) {
    return bYear ? `Nac. ${bYear}` : 'Fecha desconocida';
  }
  if (bYear && dYear) return `${bYear} — ${dYear}`;
  if (bYear) return `${bYear} — Fallecido`;
  if (dYear) return `? — ${dYear}`;
  return 'Fallecido';
}

export function getFullName(person: Pick<Person, 'first_name' | 'last_name'>): string {
  return `${person.first_name} ${person.last_name}`.trim();
}

export function getInitials(person: Pick<Person, 'first_name' | 'last_name'>): string {
  const a = person.first_name.trim().charAt(0).toUpperCase();
  const b = person.last_name.trim().charAt(0).toUpperCase();
  return (a + b) || a || '?';
}

export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Administrador';
    case 'editor':
      return 'Editor';
    case 'viewer':
      return 'Consulta';
  }
}

export function formatGenderLabel(gender: GenderOption | null): string {
  switch (gender) {
    case 'female':
      return 'Femenino';
    case 'male':
      return 'Masculino';
    case 'non_binary':
      return 'No binario';
    case 'unspecified':
    default:
      return 'Sin especificar';
  }
}

export function formatStoryCategory(category: StoryCategory): string {
  switch (category) {
    case 'ancestor_story':
      return 'Historia de antepasados';
    case 'anecdote':
      return 'Anécdota familiar';
    case 'milestone':
      return 'Acontecimiento';
    case 'special_date':
      return 'Fecha especial';
    case 'document':
      return 'Documento histórico';
    case 'history':
    default:
      return 'Crónica familiar';
  }
}

export function formatParentRole(role: string): string {
  switch (role) {
    case 'father':
      return 'Padre';
    case 'mother':
      return 'Madre';
    case 'adoptive_father':
      return 'Padre adoptivo';
    case 'adoptive_mother':
      return 'Madre adoptiva';
    case 'adoptive_parent':
      return 'Progenitor adoptivo';
    default:
      return 'Progenitor';
  }
}
