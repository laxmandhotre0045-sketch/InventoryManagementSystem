import axiosClient from './axiosClient';

/** { code, matchedBy: BARCODE|ITEM_CODE|LINK|NONE, part, locations, suggestions } */
export const lookupScan = (code) => axiosClient.get('/scan', { params: { code } }).then((r) => r.data);

/** Puts a scanned barcode on a part so the next scan finds it. */
export const assignBarcode = (componentId, barcode) =>
  axiosClient.post('/scan/assign', { componentId, barcode }).then((r) => r.data);
