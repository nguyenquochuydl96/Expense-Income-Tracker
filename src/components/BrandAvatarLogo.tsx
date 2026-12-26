import React from 'react';
import { PigIcon, SiameseCatIcon } from '../utils/categoryIcons';

type BrandAvatarLogoSize = 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<BrandAvatarLogoSize, { avatar: string; icon: string; overlap: string }> = {
  sm: {
    avatar: 'w-8.5 h-8.5 sm:w-9 sm:h-9',
    icon: 'w-5 h-5 sm:w-5.5 sm:h-5.5',
    overlap: '-space-x-2',
  },
  md: {
    avatar: 'w-10 h-10',
    icon: 'w-6 h-6',
    overlap: '-space-x-2.5',
  },
  lg: {
    avatar: 'w-12 h-12',
    icon: 'w-7 h-7',
    overlap: '-space-x-3',
  },
};

interface BrandAvatarLogoProps {
  size?: BrandAvatarLogoSize;
  className?: string;
  ringClassName?: string;
}

export const BrandAvatarLogo: React.FC<BrandAvatarLogoProps> = ({
  size = 'sm',
  className = '',
  ringClassName = 'ring-white dark:ring-[#1a2229]',
}) => {
  const classes = SIZE_CLASSES[size];
  return (
    <div className={`flex items-center ${classes.overlap} ${className}`.trim()} aria-label="Heo và Mèo">
      <div className={`relative z-10 heomeo-avatar-heo ${classes.avatar} rounded-full border ring-2 ${ringClassName} flex items-center justify-center shadow-xs`} title="Heo 🐷">
        <PigIcon className={classes.icon} />
      </div>
      <div className={`relative z-0 heomeo-avatar-meo ${classes.avatar} rounded-full border ring-2 ${ringClassName} flex items-center justify-center shadow-xs`} title="Mèo Xiêm 🐱">
        <SiameseCatIcon className={`${classes.icon} dark:brightness-115 dark:drop-shadow-[0_0_2px_rgba(254,243,199,0.55)]`} />
      </div>
    </div>
  );
};
