export const MAX_VOICE_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB
export const MIN_VOICE_AUDIO_BYTES = 200;
export const MAX_VOICE_RECORDING_MS = 25_000; // 25 seconds
export const MAX_VOICE_QUESTION_CHARS = 1000;

const ALLOWED_GEMINI_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/aac',
  'audio/mpeg',
  'audio/flac',
]);

const MIME_ALIASES: Record<string, string> = {
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/mp4a-latm': 'audio/mp4',
  'video/mp4': 'audio/mp4',
  'video/webm': 'audio/webm',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/mp3': 'audio/mpeg',
  'audio/x-aac': 'audio/aac',
};

/**
 * Strips codec parameters (e.g. `audio/webm;codecs=opus` -> `audio/webm`) and normalizes
 * browser/iOS MediaRecorder MIME strings into a base MIME type accepted by Gemini `inlineData`.
 */
export function normalizeGeminiAudioMimeType(rawMime: unknown): string | null {
  if (typeof rawMime !== 'string') return null;
  const base = rawMime.split(';')[0]?.trim().toLowerCase() || '';
  if (!base) return null;
  const mapped = MIME_ALIASES[base] || base;
  return ALLOWED_GEMINI_AUDIO_MIMES.has(mapped) ? mapped : null;
}

/**
 * Resolves a Gemini-compatible audio MIME type from declared MIME and/or container magic bytes
 * (WebM EBML, MP4/M4A ftyp, OggS, RIFF/WAVE, ID3/MP3, FLAC).
 */
export function resolveAudioMimeType(
  bytes: Uint8Array,
  declaredMime?: unknown
): string | null {
  const fromDeclared = normalizeGeminiAudioMimeType(declaredMime);
  if (fromDeclared) return fromDeclared;

  if (bytes.length >= 12) {
    // WebM / Matroska EBML header: 1A 45 DF A3
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return 'audio/webm';
    }
    // MP4 / M4A ISO BMFF box: .... 'f' 't' 'y' 'p'
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      return 'audio/mp4';
    }
    // Ogg container: 'O' 'g' 'g' 'S'
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      return 'audio/ogg';
    }
    // WAV container: 'R' 'I' 'F' 'F' .... 'W' 'A' 'V' 'E'
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x41 &&
      bytes[10] === 0x56 &&
      bytes[11] === 0x45
    ) {
      return 'audio/wav';
    }
    // FLAC: 'f' 'L' 'a' 'C'
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      return 'audio/flac';
    }
    // MP3 ID3 tag ('I' 'D' '3') or MPEG ADTS sync word
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      return 'audio/mpeg';
    }
  }

  return null;
}

const NOISE_ONLY_MARKERS = new Set([
  '[silence]',
  '[tišina]',
  '[tisina]',
  '[тишина]',
  '[noise]',
  '[šum]',
  '[inaudible]',
  '[unintelligible]',
]);

/**
 * Extracts clean plain-text speech transcription from Gemini JSON (`{"transcript":"..."}`)
 * or fallback plain text without conversational wrapper noise.
 */
export function parseGeminiTranscriptionOutput(rawText: unknown): string {
  if (typeof rawText !== 'string') return '';
  let candidate = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  if (!candidate) return '';

  if (candidate.startsWith('{')) {
    try {
      const jsonMatch = candidate.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0].replace(/,(\s*[}\]])/g, '$1')) as {
          transcript?: unknown;
          text?: unknown;
        };
        if (typeof parsed.transcript === 'string') {
          candidate = parsed.transcript;
        } else if (typeof parsed.text === 'string') {
          candidate = parsed.text;
        }
      }
    } catch {
      const match = candidate.match(/"transcript"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (match?.[1] !== undefined) {
        candidate = match[1]
          .replace(/\\n/g, ' ')
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\');
      }
    }
  }

  const cleaned = candidate
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || NOISE_ONLY_MARKERS.has(cleaned.toLowerCase())) {
    return '';
  }

  return cleaned.slice(0, MAX_VOICE_QUESTION_CHARS);
}

/**
 * Appends a recognized voice transcript into the chat input box for user review before sending.
 */
export function appendTranscriptToInput(existingInput: string, transcript: string): string {
  const cleanTranscript = transcript.replace(/\s+/g, ' ').trim();
  if (!cleanTranscript) return existingInput;

  const trimmedExisting = existingInput.trimEnd();
  const combined = trimmedExisting ? `${trimmedExisting} ${cleanTranscript}` : cleanTranscript;
  return combined.slice(0, MAX_VOICE_QUESTION_CHARS);
}
