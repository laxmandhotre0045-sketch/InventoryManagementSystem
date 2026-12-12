import { useCallback, useEffect, useState } from 'react';
import { getCustomFields } from '../api/customFieldApi';

/** The company's custom field definitions for ITEM or SUPPLIER (F8). */
const useCustomFields = (entity) => {
  const [fields, setFields] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(() => getCustomFields(entity)
    .then(setFields)
    .catch(() => setFields([]))
    .finally(() => setLoaded(true)), [entity]);
  useEffect(() => { reload(); }, [reload]);
  return { fields, loaded, reload };
};

export default useCustomFields;
