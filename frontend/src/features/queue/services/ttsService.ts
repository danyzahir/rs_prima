'use client';

export interface TtsSpeakOptions {
  queueCode: string;
  patientName: string;
  polyclinicName: string;
  roomNumber: string;
  rate: number;
  playBell: boolean;
  repeatTwice: boolean;
  includePatientName: boolean;
  voiceName?: string;
}

function spellQueueCode(code: string): string {
  const [prefix, numPart] = code.split('-');
  const spelledLetters = (prefix || '').split('').join('. ') + '.';
  const digits = (numPart || '')
    .split('')
    .map((d) => {
      const map: Record<string, string> = {
        '0': 'nol',
        '1': 'satu',
        '2': 'dua',
        '3': 'tiga',
        '4': 'empat',
        '5': 'lima',
        '6': 'enam',
        '7': 'tujuh',
        '8': 'delapan',
        '9': 'sembilan',
      };
      return map[d] || d;
    })
    .join(' ');
  return `${spelledLetters}, ${digits}`;
}

export function buildAnnouncementText(
  opts: Omit<TtsSpeakOptions, 'rate' | 'playBell' | 'repeatTwice' | 'voiceName'>,
): string {
  const spokenCode = spellQueueCode(opts.queueCode);
  if (opts.includePatientName) {
    return `Nomor antrean, ${spokenCode}, atas nama, ${opts.patientName}, silakan menuju ${opts.polyclinicName}, ${opts.roomNumber}.`;
  }
  return `Nomor antrean, ${spokenCode}, silakan menuju ${opts.polyclinicName}, ${opts.roomNumber}.`;
}

let currentAnnouncement: AbortController | undefined;

function waitForAnnouncement(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

async function playHospitalChime(signal: AbortSignal): Promise<void> {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    // Classic 4-note hospital ding-dong-ding-dong chime (C5 - E5 - G5 - C6)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.2;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    await waitForAnnouncement(900, signal);
    await ctx.close().catch(() => {});
  } catch {
    // Ignore audio context autoplay errors silently
  }
}

export function stopTtsSpeech(): void {
  currentAnnouncement?.abort();
  currentAnnouncement = undefined;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

async function getVoicesReady(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const synth = window.speechSynthesis;
  const initial = synth.getVoices();
  if (initial.length > 0) return initial;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(synth.getVoices());
    }, 350);
    synth.onvoiceschanged = () => {
      clearTimeout(timer);
      resolve(synth.getVoices());
    };
  });
}

function scoreFemaleIndonesianVoice(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase();
  if (!lang.startsWith('id')) return -100;

  let score = 10;
  // Chrome's built-in female Indonesian voice is "Google Bahasa Indonesia"
  if (name.includes('google') && (name.includes('indonesia') || lang.startsWith('id'))) score += 50;
  if (name.includes('gadis')) score += 45;
  if (name.includes('damayanti') || name.includes('putri') || name.includes('female')) score += 40;
  if (name.includes('natural') || name.includes('online')) score += 15;
  // Deprioritize male Indonesian voices when auto-selecting female RS voice
  if (name.includes('ardi') || name.includes('andika') || name.includes('male')) score -= 30;
  return score;
}

export async function listIndonesianVoices(): Promise<SpeechSynthesisVoice[]> {
  const all = await getVoicesReady();
  return all
    .filter((v) => v.lang.toLowerCase().startsWith('id'))
    .sort((a, b) => scoreFemaleIndonesianVoice(b) - scoreFemaleIndonesianVoice(a));
}

export async function speakAnnouncement(
  text: string,
  opts: Pick<TtsSpeakOptions, 'rate' | 'playBell' | 'repeatTwice' | 'voiceName'>,
): Promise<void> {
  if (typeof window === 'undefined') return;
  stopTtsSpeech();
  const controller = new AbortController();
  currentAnnouncement = controller;
  try {
    const { signal } = controller;
    if (opts.playBell) await playHospitalChime(signal);
    if (signal.aborted || !('speechSynthesis' in window)) return;
    const voices = await getVoicesReady();
    if (signal.aborted) return;

    const idVoices = voices
      .filter((v) => v.lang.toLowerCase().startsWith('id'))
      .sort((a, b) => scoreFemaleIndonesianVoice(b) - scoreFemaleIndonesianVoice(a));
    const selectedVoice = voices.find((v) => v.name === opts.voiceName) ?? idVoices[0];

    function speakSingle() {
      return new Promise<void>((resolve) => {
        const finish = () => {
          signal.removeEventListener('abort', finish);
          resolve();
        };
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'id-ID';
        utter.rate = Math.min(1.5, Math.max(0.6, opts.rate));
        const isKnownMaleFallback = selectedVoice && /andika|ardi/i.test(selectedVoice.name);
        utter.pitch = isKnownMaleFallback ? 1.22 : 1.04;
        if (selectedVoice) utter.voice = selectedVoice;
        utter.onend = finish;
        utter.onerror = finish;
        signal.addEventListener('abort', finish, { once: true });
        window.speechSynthesis.speak(utter);
      });
    }

    await speakSingle();
    if (opts.repeatTwice && !signal.aborted) {
      await waitForAnnouncement(350, signal);
      if (!signal.aborted) await speakSingle();
    }
  } finally {
    if (currentAnnouncement === controller) currentAnnouncement = undefined;
  }
}
