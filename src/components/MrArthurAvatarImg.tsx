import React from 'react';
import { useHoliday } from '../utils/holiday';

type AvatarSize = 96 | 192 | 512;

/**
 * Mr. Arthur's picture. While the holiday theme is on (see /suite/holiday.js) it wears a Santa hat;
 * from 1 January the normal picture comes back on its own.
 */
export const MrArthurAvatarImg: React.FC<{ size: AvatarSize } & React.ImgHTMLAttributes<HTMLImageElement>> = ({ size, ...img }) => {
  const { active } = useHoliday();
  return <img src={active ? `/mr-arthur-avatar-holiday-${size}.webp` : `/mr-arthur-avatar-${size}.webp`} {...img} />;
};
