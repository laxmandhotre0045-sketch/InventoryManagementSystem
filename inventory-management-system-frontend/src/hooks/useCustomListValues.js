import { useEffect, useState } from 'react';
import useCustomFields from './useCustomFields';
import { getCustomValues } from '../api/customFieldApi';

/**
 * For a list page (F8): the custom fields marked "show in list" and their values for the
 * rows on screen, as { listFields, values: { rowId: { key: value } } }.
 */
const useCustomListValues = (entity, rows) => {
  const { fields } = useCustomFields(entity);
  const listFields = fields.filter((f) => f.showInList);
  const [values, setValues] = useState({});
  const ids = (rows || []).map((r) => r.id).filter(Boolean).join(',');
  const wanted = listFields.length > 0;
  useEffect(() => {
    let live = true;
    (wanted && ids ? getCustomValues(entity, ids.split(',')) : Promise.resolve({}))
      .then((v) => { if (live) setValues(v); })
      .catch(() => { if (live) setValues({}); });
    return () => { live = false; };
  }, [entity, ids, wanted]);
  return { listFields, values };
};

export default useCustomListValues;
