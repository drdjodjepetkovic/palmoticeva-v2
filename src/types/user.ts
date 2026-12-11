
export type UserRole = 'unauthenticated' | 'authenticated' | 'verified' | 'admin';
export type LanguageCode = 'en' | 'se' | 'ru' | 'se-lat';
export type TrackingMode = 'cycling' | 'menopause' | 'pregnancy';

export interface ReminderSettings {
  nextPeriod: {
    enabled: boolean;
    daysBefore: number;
  };
  fertileWindow: {
    enabled: boolean;
    daysBefore: number;
  };
  ovulation: {
    enabled: boolean;
    daysBefore: number;
  };
}

export interface MedicalProfile {
  bloodType?: string;
  allergies?: string[];
  allergyNotes?: string;
  chronicTherapy?: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string | null;
  linkedEmails?: string[];
  displayName: string | null;
  photoURL: string | null;
  phone?: string | null;
  role: UserRole;
  createdAt: any; 
  hasCompletedOnboarding?: boolean;
  preferredTheme?: string;
  preferredLanguage?: LanguageCode;
  trackingMode?: TrackingMode;
  lastPeriodDate?: any;
  fcmToken?: string | null;
  fcmTokens?: string[];
  unreadNotifications?: number;
  unreadResultsCount?: number;
  reminderSettings?: ReminderSettings;
  verificationRequested?: boolean;
  unlockedBadges?: string[];
  lastPapaDate?: any;
  lastResultUploadedAt?: any;
  clinicChartId?: number | string | null;
  seenResults?: string[];
  prepChecklists?: Record<string, string[]>;
  medicalProfile?: MedicalProfile | null;
}

export interface ResultNoteMedication {
  name: string;
  dosage?: string;
}

export interface ResultNote {
  id: string;
  fileNames: string[];
  approvedSummary: string;
  recommendations: string[];
  medications: ResultNoteMedication[];
  doctorNote?: string | null;
  followUpDate?: string | null;
  doctorName: string;
  approvedAt: string; // ISO string
  source: 'medicinski-analizator' | 'admin-send-result';
}

export type Cycle = {
  id: string;
  startDate: Date;
  endDate: Date | null;
  type: 'regular' | 'irregular';
};

export type DailyEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  intercourse?: boolean;
  pain?: boolean;
  spotting?: boolean;
  mood?: boolean;
  hotFlashes?: boolean;
  insomnia?: boolean;
  routineCheckup?: boolean;
  problemCheckup?: boolean;
};

export type NotificationType = 'new_result' | 'cycle_late' | 'welcome' | 'appointment_reminder';

export type Notification = {
    id: string;
    userId: string;
    type: NotificationType;
    text: string;
    link: string;
    createdAt: string; // ISO string
    read: boolean;
};
