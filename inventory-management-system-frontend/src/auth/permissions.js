/**
 * Permission names — mirror of the backend's entity/Permission.java. The server enforces
 * them on every request; the UI uses them only to hide what the user cannot use.
 */
export const P = {
  COMPONENTS_VIEW: 'COMPONENTS_VIEW',
  COMPONENTS_EDIT: 'COMPONENTS_EDIT',
  STOCK_ADJUST: 'STOCK_ADJUST',
  EQUIPMENT_VIEW: 'EQUIPMENT_VIEW',
  EQUIPMENT_EDIT: 'EQUIPMENT_EDIT',
  STORAGE_VIEW: 'STORAGE_VIEW',
  STORAGE_EDIT: 'STORAGE_EDIT',
  PROJECTS_VIEW: 'PROJECTS_VIEW',
  PROJECTS_EDIT: 'PROJECTS_EDIT',
  PURCHASES_VIEW: 'PURCHASES_VIEW',
  PURCHASES_EDIT: 'PURCHASES_EDIT',
  PURCHASES_APPROVE: 'PURCHASES_APPROVE',
  SUPPLIERS_VIEW: 'SUPPLIERS_VIEW',
  SUPPLIERS_EDIT: 'SUPPLIERS_EDIT',
  SALES_VIEW: 'SALES_VIEW',
  SALES_EDIT: 'SALES_EDIT',
  REPORTS_VIEW: 'REPORTS_VIEW',
  LIBRARY_ACCESS: 'LIBRARY_ACCESS',
  AUDIT_VIEW: 'AUDIT_VIEW',
  SETTINGS_MANAGE: 'SETTINGS_MANAGE',
  USERS_MANAGE: 'USERS_MANAGE',
};

const ALL = Object.values(P);
const VIEWER = [P.COMPONENTS_VIEW, P.EQUIPMENT_VIEW, P.STORAGE_VIEW, P.PROJECTS_VIEW];

/**
 * Permissions for a session saved before roles existed (no list stored yet). Replaced by the
 * real list as soon as /auth/me answers.
 */
export const legacyPermissions = (role) => {
  if (role === 'MASTER_ADMIN') return ALL;
  if (role === 'ADMIN') return ALL.filter((p) => p !== P.USERS_MANAGE);
  return VIEWER;
};

/** Settings is reachable by anyone who can change settings or manage users. */
export const SETTINGS_ACCESS = [P.SETTINGS_MANAGE, P.USERS_MANAGE];
