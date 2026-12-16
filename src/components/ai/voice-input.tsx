
'use client';
import { Mic, MicOff } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/context/language-context';
import { cn } from '@/lib/utils';

interface VoiceInputProps {
  onTranscript: (transcript: string) => void;
  disabled?: boolean;
}

const VOICE_COPY: Record<
  string,
  {
    errorTitle: string;
    errorPrefix: string;
    startErrorTitle: string;
    startErrorDesc: string;
    stopAria: string;
    startAria: string;
  }
> = {
  'se-lat': {
    errorTitle: 'Greška pri prepoznavanju govora',
    errorPrefix: 'Došlo je do greške:',
    startErrorTitle: 'Greška pri pokretanju',
    startErrorDesc: 'Nije moguće pokrenuti prepoznavanje govora. Proverite dozvole za mikrofon.',
    stopAria: 'Zaustavi glasovni unos',
    startAria: 'Glasovni unos pitanja',
  },
  se: {
    errorTitle: 'Грешка при препознавању говора',
    errorPrefix: 'Дошло је до грешке:',
    startErrorTitle: 'Грешка при покретању',
    startErrorDesc: 'Није могуће покренути препознавање говора. Проверите дозволе за микрофон.',
    stopAria: 'Заустави гласовни унос',
    startAria: 'Гласовни унос питања',
  },
  en: {
    errorTitle: 'Voice recognition error',
    errorPrefix: 'An error occurred:',
    startErrorTitle: 'Unable to start',
    startErrorDesc: 'Could not start voice recognition. Please check your microphone permissions.',
    stopAria: 'Stop voice input',
    startAria: 'Voice input question',
  },
  ru: {
    errorTitle: 'Ошибка распознавания речи',
    errorPrefix: 'Произошла ошибка:',
    startErrorTitle: 'Не удалось запустить',
    startErrorDesc: 'Невозможно запустить распознавание речи. Проверьте доступ к микрофону.',
    stopAria: 'Остановить голосовой ввод',
    startAria: 'Голосовой ввод вопроса',
  },
};

export function VoiceInput({ onTranscript, disabled }: VoiceInputProps) {
  const { language } = useLanguage();
  const { toast } = useToast();
  const [isSupported, setIsSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const copy = VOICE_COPY[language] || VOICE_COPY['se-lat'];

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsSupported(false);
      recognitionRef.current = null;
      return;
    }

    setIsSupported(true);
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.lang =
      language === 'se-lat' || language === 'se'
        ? 'sr-RS'
        : language === 'ru'
        ? 'ru-RU'
        : 'en-US';
    recognition.interimResults = false;

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      onTranscript(transcript);
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        console.error('Speech recognition error', event.error);
        toast({
          variant: 'destructive',
          title: copy.errorTitle,
          description: `${copy.errorPrefix} ${event.error}`,
        });
      }
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    return () => {
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    };
  }, [language, onTranscript, toast, copy.errorTitle, copy.errorPrefix]);

  if (!isSupported) {
    return null;
  }

  const handleToggleListening = () => {
    if (!recognitionRef.current) return;

    if (isListening) {
      recognitionRef.current?.stop();
    } else {
      try {
        recognitionRef.current?.start();
        setIsListening(true);
      } catch (e) {
        console.error('Could not start recognition', e);
        toast({
          variant: 'destructive',
          title: copy.startErrorTitle,
          description: copy.startErrorDesc,
        });
        setIsListening(false);
      }
    }
  };

  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      onClick={handleToggleListening}
      disabled={disabled}
      aria-label={isListening ? copy.stopAria : copy.startAria}
      className={cn(
        'h-10 w-10 shrink-0 rounded-full border-2 border-primary/50 text-primary transition-all duration-300 hover:border-primary',
        isListening && 'border-destructive/80 bg-destructive/20 animate-pulse'
      )}
    >
      {isListening ? (
        <MicOff size={20} className="text-destructive" />
      ) : (
        <Mic size={20} className="text-primary" />
      )}
    </Button>
  );
}
