
"use client";

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Settings } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import type { ReminderSettings as ReminderSettingsType } from '@/types/user';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useToast } from '@/hooks/use-toast';
import { Label } from '../ui/label';

const defaultSettings: ReminderSettingsType = {
  nextPeriod: { enabled: true, daysBefore: 3 },
  fertileWindow: { enabled: true, daysBefore: 1 },
  ovulation: { enabled: true, daysBefore: 1 },
};

const TOAST_COPY: Record<string, { saved: string; errorTitle: string; errorDesc: string }> = {
  'se-lat': {
    saved: 'Podešavanja sačuvana!',
    errorTitle: 'Greška',
    errorDesc: 'Nije moguće sačuvati podešavanja.',
  },
  se: {
    saved: 'Подешавања сачувана!',
    errorTitle: 'Грешка',
    errorDesc: 'Није могуће сачувати подешавања.',
  },
  en: {
    saved: 'Reminder settings saved!',
    errorTitle: 'Error',
    errorDesc: 'Unable to save reminder settings.',
  },
  ru: {
    saved: 'Настройки сохранены!',
    errorTitle: 'Ошибка',
    errorDesc: 'Не удалось сохранить настройки.',
  },
};

function mergeReminderSettings(raw?: Partial<ReminderSettingsType> | null): ReminderSettingsType {
  return {
    nextPeriod: {
      enabled: raw?.nextPeriod?.enabled ?? defaultSettings.nextPeriod.enabled,
      daysBefore: raw?.nextPeriod?.daysBefore ?? defaultSettings.nextPeriod.daysBefore,
    },
    fertileWindow: {
      enabled: raw?.fertileWindow?.enabled ?? defaultSettings.fertileWindow.enabled,
      daysBefore: raw?.fertileWindow?.daysBefore ?? defaultSettings.fertileWindow.daysBefore,
    },
    ovulation: {
      enabled: raw?.ovulation?.enabled ?? defaultSettings.ovulation.enabled,
      daysBefore: raw?.ovulation?.daysBefore ?? defaultSettings.ovulation.daysBefore,
    },
  };
}

interface ReminderRowProps {
  label: string;
  settingKey: keyof ReminderSettingsType;
  setting: { enabled: boolean; daysBefore?: number };
  t: (key: string) => string;
  onChange: (key: keyof ReminderSettingsType, field: 'enabled' | 'daysBefore', value: boolean | number) => void;
}

function ReminderRow({ label, settingKey, setting, t, onChange }: ReminderRowProps) {
  const hasDaysSelector = typeof setting.daysBefore === 'number';

  return (
    <div className="flex flex-col space-y-2 border-b pb-4 last:border-b-0 last:pb-0">
      <div className="flex items-center justify-between">
        <Label className="font-semibold text-base">{label}</Label>
        <Switch
          checked={Boolean(setting.enabled)}
          onCheckedChange={(checked) => onChange(settingKey, 'enabled', checked)}
        />
      </div>
      {hasDaysSelector && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <p>{t('reminders_notify_me')}</p>
          <div className="flex items-center gap-2">
            <Select
              value={String(setting.daysBefore ?? 1)}
              onValueChange={(value) => onChange(settingKey, 'daysBefore', Number(value))}
              disabled={!setting.enabled}
            >
              <SelectTrigger className="w-[70px] h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2, 3, 5, 7].map((day) => (
                  <SelectItem key={day} value={String(day)}>
                    {day}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span>{t('reminders_days_before')}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function ReminderSettings({ t }: { t: (key: string) => string }) {
  const { user, userProfile, setUserProfile } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();
  const copy = TOAST_COPY[language] || TOAST_COPY['se-lat'];

  const [settings, setSettings] = useState<ReminderSettingsType>(() =>
    mergeReminderSettings(userProfile?.reminderSettings)
  );

  useEffect(() => {
    setSettings(mergeReminderSettings(userProfile?.reminderSettings));
  }, [userProfile?.reminderSettings]);

  const handleSettingChange = useCallback(
    async (
      key: keyof ReminderSettingsType,
      field: 'enabled' | 'daysBefore',
      value: boolean | number
    ) => {
      if (!user || !userProfile) return;

      const currentMerged = mergeReminderSettings(settings);
      const newSettings: ReminderSettingsType = {
        ...currentMerged,
        [key]: {
          ...currentMerged[key],
          [field]: value,
        },
      };

      setSettings(newSettings);

      try {
        const userDocRef = doc(db, 'users', user.uid);
        await updateDoc(userDocRef, {
          reminderSettings: newSettings,
        });

        setUserProfile((currentProfile) =>
          currentProfile ? { ...currentProfile, reminderSettings: newSettings } : null
        );

        toast({ title: copy.saved });
      } catch (error) {
        console.error('Failed to save reminder settings:', error);
        toast({
          variant: 'destructive',
          title: copy.errorTitle,
          description: copy.errorDesc,
        });
        const revertedSettings = mergeReminderSettings(userProfile.reminderSettings);
        setSettings(revertedSettings);
        setUserProfile((currentProfile) =>
          currentProfile ? { ...currentProfile, reminderSettings: revertedSettings } : null
        );
      }
    },
    [user, userProfile, settings, toast, setUserProfile, copy.saved, copy.errorTitle, copy.errorDesc]
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Settings className="h-5 w-5" />
          {t('reminders_title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <ReminderRow
          label={t('reminders_period_label')}
          settingKey="nextPeriod"
          setting={settings.nextPeriod}
          t={t}
          onChange={handleSettingChange}
        />
        <ReminderRow
          label={t('reminders_fertile_label')}
          settingKey="fertileWindow"
          setting={settings.fertileWindow}
          t={t}
          onChange={handleSettingChange}
        />
        <ReminderRow
          label={t('reminders_ovulation_label')}
          settingKey="ovulation"
          setting={settings.ovulation}
          t={t}
          onChange={handleSettingChange}
        />
      </CardContent>
    </Card>
  );
}
