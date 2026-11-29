import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { BusinessSettings } from '../types.ts';
import { api } from '../api.ts';
import { useAuth } from './AuthContext.tsx';

const DEFAULT_SETTINGS: BusinessSettings = {
  id: 'cfg_default',
  business_name: 'Hirbit Collection',
  tagline: 'Retail Inventory & Quality Goods',
  phone: '+251 91 123 4567',
  email: 'contact@hirbitcollection.com',
  address: 'Hawassa Piyassa Mall, 1st Floor',
  currency_code: 'ETB',
  currency_symbol: 'ETB',
  tax_rate: 0.15,
  low_stock_threshold: 5,
  receipt_header: '*** HIRBIT COLLECTION · HAWASSA ***\nPiyassa Mall, 1st Floor',
  receipt_footer: 'Thank you for shopping with Hirbit Collection!',
  allow_negative_inventory: 0,
  return_policy_days: 14
};

interface StoreSettingsContextType {
  storeSettings: BusinessSettings;
  refreshStoreSettings: () => Promise<void>;
  updateLocalStoreSettings: (next: BusinessSettings) => void;
}

const StoreSettingsContext = createContext<StoreSettingsContextType>({
  storeSettings: DEFAULT_SETTINGS,
  refreshStoreSettings: async () => {},
  updateLocalStoreSettings: () => {}
});

export function StoreSettingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [storeSettings, setStoreSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS);

  const refreshStoreSettings = useCallback(async () => {
    if (!user) return;
    try {
      const s = await api.getSettings();
      if (s && typeof s === 'object') {
        setStoreSettings(prev => ({
          ...prev,
          ...s,
          business_name: s.business_name || prev.business_name
        }));
      }
    } catch {
      // Retain defaults on transient load failure
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshStoreSettings();
    }
  }, [user, refreshStoreSettings]);

  const updateLocalStoreSettings = useCallback((next: BusinessSettings) => {
    setStoreSettings(prev => ({
      ...prev,
      ...next,
      business_name: next.business_name || prev.business_name
    }));
  }, []);

  return (
    <StoreSettingsContext.Provider
      value={{
        storeSettings,
        refreshStoreSettings,
        updateLocalStoreSettings
      }}
    >
      {children}
    </StoreSettingsContext.Provider>
  );
}

export function useStoreSettings() {
  return useContext(StoreSettingsContext);
}
