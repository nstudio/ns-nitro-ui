import { useEffect, useMemo, useRef, useState } from 'react'
import { NativeCanvasView } from 'app-nativescript'
import { Text, View } from 'nitro-ui-renderer'
import { NativeGlissandoController, type KeyHitBox } from '../native/glissandoSurface'
import { buildKeyboard, type PianoKeyDef } from '../synth/presets'
import { HARDWARE } from '../theme/hardware'

export interface JunoKeyboardProps {
  startMidi: number
  whiteKeyCount: number
  keyboardWidth: number
  height: number
  activeMidis: Set<number>
  onPlayNote: (midi: number, noteName: string) => void
  onReleaseNote?: (midi: number) => void
}

function PianoKeyVisual({
  keyDef,
  pressed,
  width,
  height,
  left,
  isBlack,
}: {
  keyDef: PianoKeyDef
  pressed: boolean
  width: number
  height: number
  left?: number
  isBlack: boolean
}) {
  if (isBlack) {
    return (
      <View
        isUserInteractionEnabled={false}
        layout={{
          borderWidth: 1,
          position: 'absolute',
          top: 3,
          left: left ?? 0,
          width,
          height,
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingBottom: 6,
        }}
        style={{
          background: {
            type: 'linear-gradient',
            colors: pressed
              ? [HARDWARE.ebonyPressedTop, HARDWARE.ebonyPressedBottom]
              : [HARDWARE.ebonyTop, HARDWARE.ebonyMid, HARDWARE.ebonyBottom],
            start: { x: 0.5, y: 0 },
            end: { x: 0.5, y: 1 },
          },
          cornerRadius: 3,
          borderColor: pressed ? HARDWARE.vermilion : '#393D48',
          boxShadow: [
            {
              offsetX: 0,
              offsetY: pressed ? 1 : 4,
              blurRadius: 3,
              color: 'rgba(0,0,0,0.75)',
            },
          ],
        }}
      >
        <View
          isUserInteractionEnabled={false}
          layout={{ width: Math.max(8, width - 10), height: 2 }}
          style={{
            background: pressed ? HARDWARE.vermilionBright : 'rgba(255,255,255,0.10)',
            cornerRadius: 1,
          }}
        />
      </View>
    )
  }

  const isC = keyDef.note.startsWith('C')

  return (
    <View
      isUserInteractionEnabled={false}
      layout={{
        borderWidth: 1,
        width,
        height,
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 7,
      }}
      style={{
        background: {
          type: 'linear-gradient',
          colors: pressed
            ? [HARDWARE.ivoryPressedTop, HARDWARE.ivoryPressedBottom]
            : [HARDWARE.ivoryTop, HARDWARE.ivoryMid, HARDWARE.ivoryBottom],
          start: { x: 0.5, y: 0 },
          end: { x: 0.5, y: 1 },
        },
        cornerRadius: 3,
        borderColor: pressed ? HARDWARE.vermilion : '#2A2C34',
        boxShadow: [
          {
            offsetX: 0,
            offsetY: pressed ? 0 : 2,
            blurRadius: 2,
            color: 'rgba(0,0,0,0.45)',
          },
        ],
      }}
    >
      {pressed && (
        <View
          isUserInteractionEnabled={false}
          layout={{ width: 5, height: 5, marginBottom: 4 }}
          style={{ background: HARDWARE.vermilion, cornerRadius: 3 }}
        />
      )}
      <Text
        fontSize={11}
        fontWeight={isC ? 'bold' : 'semibold'}
        color={pressed ? '#1A1C21' : isC ? '#3A3D47' : '#6A6E7A'}
      >
        {keyDef.note}
      </Text>
    </View>
  )
}

/**
 * Recessed 1982 Roland JUNO-60 multi-touch glissando keybed.
 * Powered by a transparent NativeScript UIView subclass (UIView.extend) that tracks
 * simultaneous touches and continuous finger drags across every white & black key.
 */
export function JunoKeyboard({
  startMidi,
  whiteKeyCount,
  keyboardWidth,
  height,
  activeMidis,
  onPlayNote,
  onReleaseNote,
}: JunoKeyboardProps) {
  const keys = useMemo(() => buildKeyboard(startMidi, whiteKeyCount), [startMidi, whiteKeyCount])
  const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys])
  const blackKeys = useMemo(() => keys.filter((k) => k.isBlack), [keys])

  const gap = 2
  const innerPad = 3
  const safeWidth = Math.max(220, keyboardWidth)
  const keysAreaWidth = safeWidth - innerPad * 2
  const whiteWidth = (keysAreaWidth - gap * (whiteKeys.length - 1)) / whiteKeys.length
  const blackWidth = Math.max(18, whiteWidth * 0.60)
  const blackHeight = Math.round((height - 6) * 0.58)

  const hitBoxes = useMemo<KeyHitBox[]>(() => {
    const boxes: KeyHitBox[] = []
    for (let i = 0; i < blackKeys.length; i++) {
      const k = blackKeys[i]!
      const seamX = innerPad + (k.whiteIndex + 1) * (whiteWidth + gap) - gap * 0.5
      boxes.push({
        midi: k.midi,
        note: k.note,
        isBlack: true,
        x: seamX - blackWidth * 0.5,
        y: 3,
        w: blackWidth,
        h: blackHeight,
      })
    }
    for (let i = 0; i < whiteKeys.length; i++) {
      const k = whiteKeys[i]!
      boxes.push({
        midi: k.midi,
        note: k.note,
        isBlack: false,
        x: innerPad + i * (whiteWidth + gap),
        y: 3,
        w: whiteWidth,
        h: height - 6,
      })
    }
    return boxes
  }, [blackKeys, whiteKeys, whiteWidth, blackWidth, blackHeight, height])

  const hitBoxesRef = useRef(hitBoxes)
  const onPlayRef = useRef(onPlayNote)
  const onReleaseRef = useRef(onReleaseNote)
  hitBoxesRef.current = hitBoxes
  onPlayRef.current = onPlayNote
  onReleaseRef.current = onReleaseNote

  const glissRef = useRef<NativeGlissandoController | null>(null)
  const [glissHandle, setGlissHandle] = useState(0)

  useEffect(() => {
    const ctrl = new NativeGlissandoController({
      getHitBoxes: () => hitBoxesRef.current,
      onNoteOn: (midi, note) => onPlayRef.current(midi, note),
      onNoteOff: (midi) => onReleaseRef.current?.(midi),
    })
    glissRef.current = ctrl
    setGlissHandle(ctrl.getViewHandle())
    return () => {
      ctrl.dispose()
      glissRef.current = null
    }
  }, [])

  return (
    <View
      layout={{
        borderWidth: 1,
        width: safeWidth,
        height,
        paddingHorizontal: innerPad,
        paddingTop: 3,
        paddingBottom: 3,
        overflow: 'hidden',
      }}
      style={{
        background: HARDWARE.keybedWell,
        cornerRadius: 5,
        borderColor: '#363A45',
      }}
    >
      {/* Vintage crimson felt dust strip */}
      <View
        isUserInteractionEnabled={false}
        layout={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
        }}
        style={{ background: '#7A231E' }}
      />

      {/* White satin ivory keys */}
      <View
        isUserInteractionEnabled={false}
        layout={{ flexDirection: 'row', gap, width: keysAreaWidth, height: height - 6 }}
      >
        {whiteKeys.map((k) => (
          <PianoKeyVisual
            key={k.midi}
            keyDef={k}
            pressed={activeMidis.has(k.midi)}
            width={whiteWidth}
            height={height - 6}
            isBlack={false}
          />
        ))}
      </View>

      {/* Beveled matte ebony black keys */}
      {blackKeys.map((k) => {
        const seamX = innerPad + (k.whiteIndex + 1) * (whiteWidth + gap) - gap * 0.5
        const left = Math.round(seamX - blackWidth * 0.5)
        return (
          <PianoKeyVisual
            key={k.midi}
            keyDef={k}
            pressed={activeMidis.has(k.midi)}
            width={blackWidth}
            height={blackHeight}
            left={left}
            isBlack
          />
        )
      })}

      {/* Transparent NativeScript multi-touch glissando capture overlay */}
      <View
        layout={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: safeWidth,
          height,
        }}
      >
        <NativeCanvasView
          nativeViewAddress={glissHandle}
          layout={{ width: safeWidth, height }}
        />
      </View>
    </View>
  )
}
