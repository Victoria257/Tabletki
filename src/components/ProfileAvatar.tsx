import React, { useEffect, useState } from 'react';
import { getProfileDisplayName, useI18n } from '../i18n';
import { PROFILE_COLOR_STYLES, Profile } from '../types/medication';

export type ProfileAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

interface ProfileAvatarProps {
  profile: Pick<Profile, 'name' | 'color' | 'avatarUrl'> &
    Partial<Pick<Profile, 'id' | 'relation'>>;
  size?: ProfileAvatarSize;
  inverted?: boolean;
  ring?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<ProfileAvatarSize, string> = {
  xs: 'w-6 h-6 text-[11px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-11 h-11 text-base',
  lg: 'w-12 h-12 text-lg',
  xl: 'w-16 h-16 text-2xl',
  '2xl': 'w-20 h-20 text-3xl',
};

const RING_COLORS: Record<Profile['color'], string> = {
  teal: 'ring-[#0D7A72]/50',
  sky: 'ring-sky-500/55',
  amber: 'ring-amber-500/55',
  rose: 'ring-rose-500/55',
  indigo: 'ring-indigo-500/55',
};

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  profile,
  size = 'md',
  inverted = false,
  ring = false,
  className = '',
}) => {
  const { lang } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);
  const style = PROFILE_COLOR_STYLES[profile.color] || PROFILE_COLOR_STYLES.teal;
  const sizeClass = SIZE_CLASSES[size];
  const ringClass = ring ? `ring-2 ring-offset-1 ring-offset-white ${RING_COLORS[profile.color]}` : '';
  const displayName =
    profile.id && profile.relation
      ? getProfileDisplayName(
          { id: profile.id, name: profile.name, relation: profile.relation },
          lang
        )
      : profile.name;

  useEffect(() => {
    setImgFailed(false);
  }, [profile.avatarUrl]);

  if (profile.avatarUrl && !imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden shrink-0 bg-slate-100 ${ringClass} ${className}`}
      >
        <img
          src={profile.avatarUrl}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full font-bold flex items-center justify-center shrink-0 select-none ${
        inverted ? 'bg-white/20 text-white' : `${style.bg} ${style.text}`
      } ${ringClass} ${className}`}
    >
      {(displayName.trim().slice(0, 1) || '?').toUpperCase()}
    </div>
  );
};
