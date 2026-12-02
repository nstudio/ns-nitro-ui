import type { JunoPatch } from 'app-synthengine'

export interface JunoBankPreset {
  id: string
  ledCode: string
  name: string
  tag: string
  reverbWet: number
  patch: JunoPatch
}

export const JUNO_PRESETS: JunoBankPreset[] = [
  {
    id: 'neon-brass',
    ledCode: '11',
    name: 'NEON BRASS',
    tag: '80s Polysynth',
    reverbWet: 28,
    patch: {
      lfoRate: 4.8,
      lfoDepth: 0.14,
      sawLevel: 0.92,
      pulseLevel: 0.55,
      subLevel: 0.42,
      pwm: 0.44,
      hpf: 0.08,
      vcfFreq: 0.52,
      vcfRes: 0.34,
      vcfEnv: 0.74,
      drive: 0.32,
      attack: 0.018,
      decay: 0.36,
      sustain: 0.62,
      release: 0.42,
      chorusMode: 2,
    },
  },
  {
    id: 'sunset-pad',
    ledCode: '22',
    name: 'SUNSET PAD',
    tag: 'Chorus II Lush',
    reverbWet: 52,
    patch: {
      lfoRate: 1.6,
      lfoDepth: 0.36,
      sawLevel: 0.78,
      pulseLevel: 0.72,
      subLevel: 0.52,
      pwm: 0.34,
      hpf: 0.14,
      vcfFreq: 0.44,
      vcfRes: 0.24,
      vcfEnv: 0.42,
      drive: 0.22,
      attack: 0.22,
      decay: 0.65,
      sustain: 0.82,
      release: 0.95,
      chorusMode: 2,
    },
  },
  {
    id: 'midnight-bass',
    ledCode: '34',
    name: 'MIDNIGHT BASS',
    tag: 'Sub Punch',
    reverbWet: 14,
    patch: {
      lfoRate: 3.1,
      lfoDepth: 0.08,
      sawLevel: 0.85,
      pulseLevel: 0.45,
      subLevel: 0.96,
      pwm: 0.28,
      hpf: 0.0,
      vcfFreq: 0.28,
      vcfRes: 0.52,
      vcfEnv: 0.88,
      drive: 0.58,
      attack: 0.004,
      decay: 0.24,
      sustain: 0.36,
      release: 0.18,
      chorusMode: 1,
    },
  },
  {
    id: 'synthwave-arp',
    ledCode: '46',
    name: 'DRIVE PLUCK',
    tag: 'Arp Lead',
    reverbWet: 38,
    patch: {
      lfoRate: 5.5,
      lfoDepth: 0.18,
      sawLevel: 0.88,
      pulseLevel: 0.80,
      subLevel: 0.28,
      pwm: 0.52,
      hpf: 0.18,
      vcfFreq: 0.38,
      vcfRes: 0.46,
      vcfEnv: 0.92,
      drive: 0.36,
      attack: 0.003,
      decay: 0.19,
      sustain: 0.24,
      release: 0.28,
      chorusMode: 1,
    },
  },
  {
    id: 'velvet-strings',
    ledCode: '58',
    name: 'VELVET STRINGS',
    tag: 'Warm PWM',
    reverbWet: 58,
    patch: {
      lfoRate: 2.3,
      lfoDepth: 0.48,
      sawLevel: 0.65,
      pulseLevel: 0.90,
      subLevel: 0.35,
      pwm: 0.48,
      hpf: 0.22,
      vcfFreq: 0.62,
      vcfRes: 0.18,
      vcfEnv: 0.30,
      drive: 0.16,
      attack: 0.16,
      decay: 0.55,
      sustain: 0.86,
      release: 0.88,
      chorusMode: 2,
    },
  },
]

export interface PianoKeyDef {
  note: string
  midi: number
  isBlack: boolean
  /** Index of the white key to the left (used for exact black-key placement) */
  whiteIndex: number
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const BLACK_OFFSETS = new Set([1, 3, 6, 8, 10])

export function buildKeyboard(startMidi: number, whiteKeyCount: number): PianoKeyDef[] {
  const keys: PianoKeyDef[] = []
  let midi = startMidi
  let whites = 0
  while (whites < whiteKeyCount) {
    const semitone = midi % 12
    const octave = Math.floor(midi / 12) - 1
    const isBlack = BLACK_OFFSETS.has(semitone)
    if (!isBlack) {
      keys.push({
        note: `${NOTE_NAMES[semitone]}${octave}`,
        midi,
        isBlack: false,
        whiteIndex: whites,
      })
      whites++
    } else {
      keys.push({
        note: `${NOTE_NAMES[semitone]}${octave}`,
        midi,
        isBlack: true,
        whiteIndex: Math.max(0, whites - 1),
      })
    }
    midi++
  }
  return keys
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

/** Lush 80s Juno-60 chord voicing built from any root MIDI note (min9 / maj9). */
export function buildJunoChord(rootMidi: number): number[] {
  const semitone = rootMidi % 12
  // Minor 9 for A, D, E, B; Major 9 for C, F, G, etc.
  const isMinor = semitone === 9 || semitone === 2 || semitone === 4 || semitone === 11
  const intervals = isMinor ? [0, 3, 7, 10, 14] : [0, 4, 7, 11, 14]
  return intervals.map((step) => midiToFreq(rootMidi + step))
}

/**
 * Harold Faltermeyer's "Axel F" (1984, F minor, 118 BPM) — 64-step 16th-note sequence.
 * Each entry is [stepIndex, midiNote, durationSec] for exact Roland JUNO-60 playback.
 */
export interface AxelFEvent {
  step: number
  midi: number
  bassMidi?: number
  durationSec: number
}

export const AXEL_F_STEP_MS = 127 // 118 BPM 16th note
export const AXEL_F_STEPS = 64

export const AXEL_F_SEQUENCE: AxelFEvent[] = [
  // Bar 1: F4 . Ab4 . F4 F4 Bb4 F4 Eb4
  { step: 0, midi: 65, bassMidi: 41, durationSec: 0.42 },
  { step: 4, midi: 68, bassMidi: 41, durationSec: 0.28 },
  { step: 7, midi: 65, durationSec: 0.18 },
  { step: 9, midi: 65, bassMidi: 44, durationSec: 0.16 },
  { step: 10, midi: 70, durationSec: 0.24 },
  { step: 12, midi: 65, bassMidi: 41, durationSec: 0.24 },
  { step: 14, midi: 63, durationSec: 0.24 },

  // Bar 2: F4 . C5 . F4 F4 Db5 C5 Ab4
  { step: 16, midi: 65, bassMidi: 37, durationSec: 0.42 },
  { step: 20, midi: 72, bassMidi: 37, durationSec: 0.28 },
  { step: 23, midi: 65, durationSec: 0.18 },
  { step: 25, midi: 65, bassMidi: 39, durationSec: 0.16 },
  { step: 26, midi: 73, durationSec: 0.24 },
  { step: 28, midi: 72, bassMidi: 39, durationSec: 0.24 },
  { step: 30, midi: 68, durationSec: 0.24 },

  // Bar 3: F4 C5 F5 F4 Eb4 Eb4 C4 G4 F4...
  { step: 32, midi: 65, bassMidi: 41, durationSec: 0.24 },
  { step: 34, midi: 72, durationSec: 0.24 },
  { step: 36, midi: 77, bassMidi: 44, durationSec: 0.24 },
  { step: 38, midi: 65, durationSec: 0.16 },
  { step: 39, midi: 63, durationSec: 0.20 },
  { step: 41, midi: 63, bassMidi: 39, durationSec: 0.18 },
  { step: 42, midi: 60, durationSec: 0.24 },
  { step: 44, midi: 67, bassMidi: 43, durationSec: 0.24 },
  { step: 46, midi: 65, bassMidi: 41, durationSec: 0.85 },

  // Bar 4: Driving 80s Fm turnaround bass stabs
  { step: 52, midi: 53, bassMidi: 41, durationSec: 0.22 },
  { step: 55, midi: 56, bassMidi: 44, durationSec: 0.22 },
  { step: 58, midi: 58, bassMidi: 46, durationSec: 0.24 },
  { step: 60, midi: 60, bassMidi: 48, durationSec: 0.24 },
  { step: 62, midi: 63, bassMidi: 51, durationSec: 0.24 },
]

export const SYNTHWAVE_ARP_SEQUENCE: number[] = AXEL_F_SEQUENCE.map((e) => e.midi)
