import { useState } from 'react';
import { getInitials } from '../lib/formatters';
import type { Person } from '../types/genealogy';

interface PortraitAvatarProps {
  person: Pick<Person, 'first_name' | 'last_name' | 'avatar_url'>;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PortraitAvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-12 w-12 text-sm',
  lg: 'h-16 w-16 text-base',
  xl: 'h-24 w-24 text-2xl',
};

export function PortraitAvatar({ person, size = 'md', className = '' }: PortraitAvatarProps) {
  const [errored, setErrored] = useState(false);
  const fullName = `${person.first_name} ${person.last_name}`.trim();

  if (person.avatar_url && !errored) {
    return (
      <img
        src={person.avatar_url}
        alt={`Retrato de ${fullName}`}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-[#E4DDD0] bg-[#F3EFE6] shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={fullName}
      className={`${SIZE_CLASSES[size]} rounded-full border border-[#D6CEBE] bg-[#F3EFE6] text-[#14532D] font-serif font-semibold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(person)}
    </div>
  );
}
