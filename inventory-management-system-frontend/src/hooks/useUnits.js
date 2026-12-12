import { useCallback, useEffect, useState } from 'react';
import { getUnits } from '../api/unitApi';

/** The company's units of measure (F12), for pickers. */
export default function useUnits(enabled = true) {
  const [units, setUnits] = useState([]);
  const reload = useCallback(() => getUnits().then(setUnits).catch(() => setUnits([])), []);
  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);
  return { units, reload };
}
