import type React from 'react';

export type AppTab =
  | 'dashboard'
  | 'events'
  | 'marketplace'
  | 'invitations'
  | 'budget'
  | 'profile'
  | 'quotes'
  | 'contracts'
  | 'ai'
  | 'provider'
  | 'admin';

export type ProviderSection = 'business' | 'listings' | 'quotes';

export interface PrimaryNavItem {
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface SecondaryNavItem {
  key: string;
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  providerSection?: ProviderSection;
}

export const TAB_HASH_MAP: Record<AppTab, string> = {
  dashboard: '#inicio',
  events: '#mis-eventos',
  marketplace: '#proveedores',
  invitations: '#invitaciones',
  budget: '#presupuesto',
  profile: '#mi-perfil',
  quotes: '#cotizaciones',
  contracts: '#contratos',
  ai: '#festiva-ia',
  provider: '#soy-proveedor',
  admin: '#admin',
};

export function parseTabFromHash(hash: string): AppTab | null {
  const clean = hash.toLowerCase();
  const entry = (Object.entries(TAB_HASH_MAP) as Array<[AppTab, string]>).find(([, h]) => h === clean);
  return entry ? entry[0] : null;
}
