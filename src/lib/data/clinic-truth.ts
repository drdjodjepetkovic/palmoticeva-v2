// Single Source of Truth za ordinaciju Palmotićeva (usklađeno sa palmoticeva.com / clinic-truth.json).

export const CLINIC_TRUTH = {
  siteUrl: 'https://ginekologija.palmoticeva.com',
  mainSiteUrl: 'https://www.palmoticeva.com',
  foundedYear: 1998,
  name: {
    'se-lat': 'Ginekološka ordinacija Palmotićeva',
    se: 'Гинеколошка ординација Палмотићева',
    en: 'Palmotićeva Gynecology Clinic',
    ru: 'Гинекологическая клиника Палмотичева',
  },
  address: {
    street: 'Palmotićeva 33',
    postalCode: '11000',
    city: 'Beograd',
    country: 'RS',
    geo: {
      lat: 44.815046,
      lng: 20.469989,
    },
  },
  phones: {
    primaryRaw: '+381113226040',
    primaryDisplay: '+381 11 322 60 40',
    altRaw: '+381113226945',
    altDisplay: '+381 11 322 69 45',
    whatsappRaw: '+381693226040',
  },
  email: 'ordinacija@palmoticeva.com',
  hours: {
    monFri: '08:00–20:00',
    sat: '08:00–15:00',
    sun: 'Zatvoreno',
    timezone: 'Europe/Belgrade',
  },
  paymentPolicy: 'Isključivo gotovina u dinarima (Cash only, RSD)',
  paymentAccepted: ['Cash'] as const,
  currenciesAccepted: 'RSD',
  doctors: [
    {
      id: 'slobodanka',
      fullName: 'Mr sci. med. Slobodanka Petković',
      shortName: 'Dr Slobodanka Petković',
      licenseNumber: '105010',
    },
    {
      id: 'djordje',
      fullName: 'Spec. dr med. Đorđe Petković',
      shortName: 'Dr Đorđe Petković',
      licenseNumber: '110693',
    },
  ],
} as const;

export function getYearsOfExperience(referenceYear: number = new Date().getFullYear()): number {
  return Math.max(27, referenceYear - CLINIC_TRUTH.foundedYear);
}
