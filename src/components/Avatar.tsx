import { useState } from 'react';
import { getAvatarColor, getInitials } from '../utils/chatHelpers';

interface AvatarProps {
  name: string;
  photoURL?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showOnline?: boolean;
  isOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

const DOT_SIZES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-2.5 w-2.5 border-[1.5px]',
  md: 'h-3 w-3 border-2',
  lg: 'h-3 w-3 border-2',
  xl: 'h-4 w-4 border-2',
};

export function Avatar({
  name,
  photoURL,
  size = 'md',
  showOnline = false,
  isOnline = false,
  className = '',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeSrc =
    photoURL && /^https?:\/\//i.test(photoURL) && !imgFailed ? photoURL : null;

  return (
    <div className={`relative shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}>
      {safeSrc ? (
        <img
          src={safeSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-full object-cover bg-[#E3F0EC] dark:bg-[#1A2924]"
        />
      ) : (
        <div
          aria-hidden="true"
          className={`flex h-full w-full items-center justify-center rounded-full font-semibold tracking-tight ${getAvatarColor(
            name || 'user'
          )}`}
        >
          {getInitials(name)}
        </div>
      )}
      {showOnline && isOnline && (
        <span
          title="Online"
          className={`absolute bottom-0 right-0 rounded-full bg-[#2E9E72] border-white dark:border-[#121C19] ${DOT_SIZES[size]}`}
        />
      )}
    </div>
  );
}
