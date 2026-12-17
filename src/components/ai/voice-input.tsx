'use client';

import { Loader2, Mic, Square } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/context/language-context';
import { useAuth } from '@/hooks/use-auth';
import { transcribeVoiceInput } from '@/app/actions/ai-actions';
import { MAX_VOICE_RECORDING_MS, MIN_VOICE_AUDIO_BYTES } from '@/lib/ai/voice-utils';
import { normalizeActiveLanguage } from '@/lib/i18n/normalize-lang';
import { cn } from '@/lib/utils';

interface VoiceInputProps {
  onTranscript: (transcript: string) => void;
  disabled?: boolean;
}

const PREFERRED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const candidate of PREFERRED_AUDIO_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // ignore unsupported probe
    }
  }
  return '';
}

const VOICE_COPY: Record<
  'se-lat' | 'en' | 'ru',
  {
    startAria: string;
    stopAria: string;
    transcribingAria: string;
    permissionTitle: string;
    permissionDesc: string;
    noSpeechTitle: string;
    noSpeechDesc: string;
    rateLimitDesc: string;
    errorTitle: string;
    errorDesc: string;
  }
> = {
  'se-lat': {
    startAria: 'Glasovni unos pitanja',
    stopAria: 'Zaustavi snimanje i prepoznaj govor',
    transcribingAria: 'Prepoznavanje govora u toku',
    permissionTitle: 'Mikrofon nije dozvoljen',
    permissionDesc:
      'Dozvolite pristup mikrofonu u podešavanjima pregledača ili telefona kako biste koristili glasovni unos.',
    noSpeechTitle: 'Govor nije prepoznat',
    noSpeechDesc: 'Nismo čuli pitanje. Dodirnite mikrofon, izgovorite pitanje i dodirnite ponovo.',
    rateLimitDesc: 'Previše glasovnih upita u kratkom roku. Sačekajte minut ili otkucajte pitanje.',
    errorTitle: 'Greška pri glasovnom unosu',
    errorDesc: 'Prepoznavanje govora trenutno nije uspelo. Pokušajte ponovo ili otkucajte pitanje.',
  },
  en: {
    startAria: 'Voice input question',
    stopAria: 'Stop recording and transcribe',
    transcribingAria: 'Transcribing voice input',
    permissionTitle: 'Microphone access denied',
    permissionDesc:
      'Please allow microphone access in your browser or device settings to use voice input.',
    noSpeechTitle: 'No speech detected',
    noSpeechDesc: 'We could not hear a question. Tap the microphone, speak clearly, and tap again.',
    rateLimitDesc: 'Too many voice requests in a short time. Please wait a minute or type your question.',
    errorTitle: 'Voice input error',
    errorDesc: 'Could not transcribe voice input right now. Please try again or type your question.',
  },
  ru: {
    startAria: 'Голосовой ввод вопроса',
    stopAria: 'Остановить запись и распознать речь',
    transcribingAria: 'Распознавание речи',
    permissionTitle: 'Доступ к микрофону запрещен',
    permissionDesc:
      'Разрешите доступ к микрофону в настройках браузера или телефона для голосового ввода.',
    noSpeechTitle: 'Речь не распознана',
    noSpeechDesc: 'Не удалось расслышать вопрос. Нажмите на микрофон, произнесите вопрос и нажмите снова.',
    rateLimitDesc: 'Слишком много голосовых запросов. Подождите минуту или введите вопрос текстом.',
    errorTitle: 'Ошибка голосового ввода',
    errorDesc: 'Не удалось распознать речь. Попробуйте еще раз или введите вопрос текстом.',
  },
};

export function VoiceInput({ onTranscript, disabled }: VoiceInputProps) {
  const { language } = useLanguage();
  const { user } = useAuth();
  const { toast } = useToast();

  const activeLang = normalizeActiveLanguage(language);
  const copy = VOICE_COPY[activeLang];

  const [isSupported, setIsSupported] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const onTranscriptRef = useRef(onTranscript);
  const mountedRef = useRef(true);
  const isStartingRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordStartedAtRef = useRef<number>(0);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const stopStreamAndTimer = useCallback(() => {
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const supported =
      typeof window !== 'undefined' &&
      typeof window.MediaRecorder !== 'undefined' &&
      Boolean(navigator?.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    setIsSupported(supported);

    return () => {
      mountedRef.current = false;
      isStartingRef.current = false;
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      recorderRef.current = null;
      stopStreamAndTimer();
    };
  }, [stopStreamAndTimer]);

  if (!isSupported) {
    return null;
  }

  const handleStopRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder) {
      stopStreamAndTimer();
      setIsRecording(false);
      return;
    }
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        stopStreamAndTimer();
        setIsRecording(false);
      }
    } catch {
      stopStreamAndTimer();
      setIsRecording(false);
    }
  };

  const stopMediaStreamTracks = (mediaStream: MediaStream | null | undefined) => {
    if (!mediaStream) return;
    for (const track of mediaStream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
  };

  const handleStartRecording = async () => {
    if (disabled || isTranscribing || isRecording || isStartingRef.current) return;

    isStartingRef.current = true;
    setIsStarting(true);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (firstErr: unknown) {
      const errName = firstErr instanceof DOMException ? firstErr.name : (firstErr as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        isStartingRef.current = false;
        if (mountedRef.current) {
          setIsStarting(false);
          toast({
            variant: 'destructive',
            title: copy.permissionTitle,
            description: copy.permissionDesc,
          });
        }
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (fallbackErr: unknown) {
        isStartingRef.current = false;
        if (!mountedRef.current) return;
        setIsStarting(false);
        const fbName =
          fallbackErr instanceof DOMException
            ? fallbackErr.name
            : (fallbackErr as { name?: string })?.name;
        const isPerm =
          fbName === 'NotAllowedError' || fbName === 'PermissionDeniedError' || fbName === 'SecurityError';
        toast({
          variant: 'destructive',
          title: isPerm ? copy.permissionTitle : copy.errorTitle,
          description: isPerm ? copy.permissionDesc : copy.errorDesc,
        });
        return;
      }
    }

    // Guard against component unmount while getUserMedia prompt/hardware was pending
    if (!mountedRef.current) {
      isStartingRef.current = false;
      stopMediaStreamTracks(stream);
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    const pickedMime = pickSupportedAudioMimeType();

    let recorder: MediaRecorder;
    try {
      recorder = pickedMime
        ? new MediaRecorder(stream, { mimeType: pickedMime, audioBitsPerSecond: 48_000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 48_000 });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch (recErr) {
        console.error('[VoiceInput] Could not initialize MediaRecorder:', recErr);
        isStartingRef.current = false;
        setIsStarting(false);
        stopStreamAndTimer();
        toast({
          variant: 'destructive',
          title: copy.errorTitle,
          description: copy.errorDesc,
        });
        return;
      }
    }

    recorderRef.current = recorder;
    recordStartedAtRef.current = Date.now();

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onerror = (event: Event) => {
      console.error('[VoiceInput] MediaRecorder error:', event);
      stopStreamAndTimer();
      recorderRef.current = null;
      if (mountedRef.current) {
        setIsRecording(false);
        toast({
          variant: 'destructive',
          title: copy.errorTitle,
          description: copy.errorDesc,
        });
      }
    };

    recorder.onstop = async () => {
      const recordedMime = recorder.mimeType || chunksRef.current[0]?.type || pickedMime || 'audio/mp4';
      const chunks = chunksRef.current.slice();
      chunksRef.current = [];
      recorderRef.current = null;
      const elapsedMs = Date.now() - recordStartedAtRef.current;

      // Immediately release microphone hardware so iOS orange mic indicator turns off right away
      stopStreamAndTimer();

      if (!mountedRef.current) return;
      setIsRecording(false);

      const audioBlob = new Blob(chunks, { type: recordedMime });
      if (elapsedMs < 350 || audioBlob.size < MIN_VOICE_AUDIO_BYTES) {
        toast({
          title: copy.noSpeechTitle,
          description: copy.noSpeechDesc,
        });
        return;
      }

      setIsTranscribing(true);
      try {
        const formData = new FormData();
        const ext = recordedMime.includes('webm')
          ? 'webm'
          : recordedMime.includes('ogg')
          ? 'ogg'
          : recordedMime.includes('wav')
          ? 'wav'
          : 'm4a';
        formData.append('audio', audioBlob, `voice-question.${ext}`);
        formData.append('mimeType', recordedMime);
        formData.append('language', activeLang);

        if (user) {
          const idToken = await user.getIdToken().catch(() => '');
          if (idToken) {
            formData.append('idToken', idToken);
          }
        }

        const res = await transcribeVoiceInput(formData);
        if (!mountedRef.current) return;

        if (res.success && res.transcript) {
          onTranscriptRef.current(res.transcript);
        } else if (res.errorCode === 'NO_SPEECH' || res.errorCode === 'EMPTY_AUDIO') {
          toast({
            title: copy.noSpeechTitle,
            description: copy.noSpeechDesc,
          });
        } else if (res.errorCode === 'RATE_LIMITED') {
          toast({
            variant: 'destructive',
            title: copy.errorTitle,
            description: copy.rateLimitDesc,
          });
        } else {
          toast({
            variant: 'destructive',
            title: copy.errorTitle,
            description: copy.errorDesc,
          });
        }
      } catch (err) {
        console.error('[VoiceInput] Transcription request failed:', err);
        if (mountedRef.current) {
          toast({
            variant: 'destructive',
            title: copy.errorTitle,
            description: copy.errorDesc,
          });
        }
      } finally {
        if (mountedRef.current) {
          setIsTranscribing(false);
        }
      }
    };

    try {
      // Start without a sub-second timeslice so iOS WebKit (`audio/mp4`) writes a single
      // finalized MP4 container with accurate full-clip `mvhd` duration on `stop()`.
      recorder.start();
      isStartingRef.current = false;
      setIsStarting(false);
      setIsRecording(true);
      maxTimerRef.current = setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          try {
            recorderRef.current.stop();
          } catch {
            stopStreamAndTimer();
            if (mountedRef.current) setIsRecording(false);
          }
        }
      }, MAX_VOICE_RECORDING_MS);
    } catch (startErr) {
      console.error('[VoiceInput] Failed to start MediaRecorder:', startErr);
      isStartingRef.current = false;
      setIsStarting(false);
      stopStreamAndTimer();
      recorderRef.current = null;
      setIsRecording(false);
      toast({
        variant: 'destructive',
        title: copy.errorTitle,
        description: copy.errorDesc,
      });
    }
  };

  const handleToggle = () => {
    if (isRecording) {
      handleStopRecording();
    } else {
      void handleStartRecording();
    }
  };

  const ariaLabel = isTranscribing
    ? copy.transcribingAria
    : isRecording
    ? copy.stopAria
    : copy.startAria;

  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      onClick={handleToggle}
      disabled={disabled || isTranscribing || isStarting}
      aria-label={ariaLabel}
      className={cn(
        'h-11 w-11 shrink-0 rounded-full border-2 border-primary/50 text-primary transition-all duration-300 hover:border-primary touch-manipulation',
        isRecording && 'border-destructive bg-destructive/15 animate-pulse',
        (isTranscribing || isStarting) && 'border-primary/40 bg-primary/5'
      )}
    >
      {isTranscribing || isStarting ? (
        <Loader2 size={18} className="animate-spin text-primary" />
      ) : isRecording ? (
        <Square size={15} className="fill-destructive text-destructive" />
      ) : (
        <Mic size={20} className="text-primary" />
      )}
    </Button>
  );
}
