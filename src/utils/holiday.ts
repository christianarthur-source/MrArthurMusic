import { useEffect, useState } from 'react';

/** The seasonal theme from /suite/holiday.js (loaded by index.html before the app). It decides the dates itself. */
interface MraHoliday {
  active: boolean;
  snowAllowed(): boolean;
  snowOn(): boolean;
  setSnow(on: boolean): void;
  onChange(fn: () => void): () => void;
}

declare global {
  interface Window {
    mraHoliday?: MraHoliday;
  }
}

export interface HolidayState {
  active: boolean;
  snowOn: boolean;
  setSnow: (on: boolean) => void;
}

function read(): { active: boolean; snowOn: boolean } {
  const h = typeof window !== 'undefined' ? window.mraHoliday : undefined;
  return { active: !!h?.active, snowOn: !!h?.snowOn() };
}

/** Whether the holiday theme is on, and the "Snow on/off" switch. Updates when the theme ends at New Year. */
export function useHoliday(): HolidayState {
  const [state, setState] = useState(read);
  useEffect(() => {
    const h = window.mraHoliday;
    if (!h) return;
    setState(read());
    return h.onChange(() => setState(read()));
  }, []);
  return {
    ...state,
    setSnow: (on: boolean) => window.mraHoliday?.setSnow(on),
  };
}
