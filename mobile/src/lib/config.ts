import Constants from 'expo-constants';

type Extra = { variant: 'customer' | 'sales'; apiUrl: string; portalCompanyId: number | null; eas?: { projectId?: string } };
const extra = (Constants.expoConfig?.extra ?? {}) as Partial<Extra>;

/** which of the two apps this build is */
export const VARIANT: 'customer' | 'sales' = extra.variant === 'sales' ? 'sales' : 'customer';
/** the ERP server */
export const API_URL = (extra.apiUrl || 'http://localhost:4000').replace(/\/+$/, '');
export const PORTAL_COMPANY_ID = extra.portalCompanyId ?? null;
export const EAS_PROJECT_ID = extra.eas?.projectId;
export const COMPANY_NAME = 'Shree Umiya Yarn';
export const COMPANY_LEGAL = 'Shree Umiya Yarn Pvt Ltd';
