/** Display data for return / scrap statuses and reasons. */
export const RETURN_STATUS = {
  SENT: { label: 'Awaiting supplier', color: '#C98A2E' },
  CREDITED: { label: 'Credit received', color: '#3C8C6A' },
  REPLACED: { label: 'Replaced', color: '#3D74C4' },
  REJECTED: { label: 'Rejected', color: '#7B8494' },
  SCRAPPED: { label: 'Scrapped', color: '#C1524A' },
};

export const REASON_COLORS = {
  DEFECTIVE: '#C1524A',
  DAMAGED: '#D9822B',
  EXPIRED: '#B8A13A',
  OBSOLETE: '#7E6CC4',
  WRONG_ITEM: '#3D74C4',
  EXCESS: '#3C9C9C',
  OTHER: '#7B8494',
};

export const KIND_META = {
  SUPPLIER: { label: 'Return to supplier', color: '#3D74C4' },
  SCRAP: { label: 'Scrap', color: '#C1524A' },
};
