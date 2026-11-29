export interface DirectoryPaymentChannel {
  code: string;
  name: string;
  kind: 'mobile_wallet' | 'bank_account';
  provider: string;
}

export const ETHIOPIAN_PAYMENT_DIRECTORY: readonly DirectoryPaymentChannel[] = [
  // Mobile Wallets
  { code: 'telebirr', name: 'Telebirr', kind: 'mobile_wallet', provider: 'Telebirr' },
  { code: 'cbe_birr', name: 'CBE Birr', kind: 'mobile_wallet', provider: 'CBE Birr' },
  { code: 'mpesa_ethiopia', name: 'M-PESA Ethiopia', kind: 'mobile_wallet', provider: 'M-PESA' },

  // Ethiopian Banks
  { code: 'cbe', name: 'Commercial Bank of Ethiopia', kind: 'bank_account', provider: 'CBE' },
  { code: 'awash', name: 'Awash Bank', kind: 'bank_account', provider: 'Awash' },
  { code: 'dashen', name: 'Dashen Bank', kind: 'bank_account', provider: 'Dashen' },
  { code: 'abyssinia', name: 'Bank of Abyssinia', kind: 'bank_account', provider: 'Abyssinia' },
  { code: 'coopbank', name: 'Cooperative Bank of Oromia', kind: 'bank_account', provider: 'Coopbank' },
  { code: 'hibret', name: 'Hibret Bank', kind: 'bank_account', provider: 'Hibret' },
  { code: 'nib', name: 'Nib International Bank', kind: 'bank_account', provider: 'Nib' },
  { code: 'wegagen', name: 'Wegagen Bank', kind: 'bank_account', provider: 'Wegagen' },
  { code: 'oromia', name: 'Oromia Bank', kind: 'bank_account', provider: 'Oromia' },
  { code: 'zemen', name: 'Zemen Bank', kind: 'bank_account', provider: 'Zemen' },
  { code: 'berhan', name: 'Berhan Bank', kind: 'bank_account', provider: 'Berhan' },
  { code: 'bunna', name: 'Bunna Bank', kind: 'bank_account', provider: 'Bunna' },
  { code: 'abay', name: 'Abay Bank', kind: 'bank_account', provider: 'Abay' },
  { code: 'addis', name: 'Addis International Bank', kind: 'bank_account', provider: 'Addis' },
  { code: 'debub_global', name: 'Debub Global Bank', kind: 'bank_account', provider: 'Debub Global' },
  { code: 'enat', name: 'Enat Bank', kind: 'bank_account', provider: 'Enat' },
  { code: 'lion', name: 'Lion International Bank', kind: 'bank_account', provider: 'Lion' },
  { code: 'oib', name: 'Oromia International Bank', kind: 'bank_account', provider: 'OIB' },
  { code: 'zamzam', name: 'ZamZam Bank', kind: 'bank_account', provider: 'ZamZam' },
  { code: 'hijra', name: 'Hijra Bank', kind: 'bank_account', provider: 'Hijra' },
  { code: 'shabelle', name: 'Shabelle Bank', kind: 'bank_account', provider: 'Shabelle' },
  { code: 'siinqee', name: 'Siinqee Bank', kind: 'bank_account', provider: 'Siinqee' },
  { code: 'tsehay', name: 'Tsehay Bank', kind: 'bank_account', provider: 'Tsehay' },
  { code: 'amhara', name: 'Amhara Bank', kind: 'bank_account', provider: 'Amhara' },
  { code: 'ahadu', name: 'Ahadu Bank', kind: 'bank_account', provider: 'Ahadu' },
  { code: 'gadaa', name: 'Gadaa Bank', kind: 'bank_account', provider: 'Gadaa' },
  { code: 'rammis', name: 'Rammis Bank', kind: 'bank_account', provider: 'Rammis' },
  { code: 'sidama', name: 'Sidama Bank', kind: 'bank_account', provider: 'Sidama' },
  { code: 'goh_betoch', name: 'Goh Betoch Bank', kind: 'bank_account', provider: 'Goh Betoch' },
  { code: 'dbe', name: 'Development Bank of Ethiopia', kind: 'bank_account', provider: 'DBE' }
] as const;

export function usesMerchantNumber(code?: string | null): boolean {
  const normalized = (code || '').toLowerCase();
  return normalized === 'telebirr' || normalized === 'mpesa_ethiopia';
}

export function getChannelNumberLabel(code?: string | null): 'Merchant number' | 'Account number' {
  return usesMerchantNumber(code) ? 'Merchant number' : 'Account number';
}

export function formatChannelKindLabel(kind: string): string {
  switch (kind) {
    case 'cash_drawer':
      return 'Cash drawer';
    case 'customer_credit':
      return 'Customer credit';
    case 'mobile_wallet':
      return 'Mobile wallet';
    case 'bank_account':
      return 'Bank account';
    case 'card':
      return 'Card / POS';
    default:
      return 'Other';
  }
}
