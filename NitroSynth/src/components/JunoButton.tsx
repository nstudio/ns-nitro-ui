import { useEffect, useMemo, useRef } from 'react'
import { TapGestureRecognizer, Text, View } from 'nitro-ui-renderer'
import { triggerHaptic } from '../native/nativescript'
import { HARDWARE } from '../theme/hardware'

export type JunoKeycapVariant = 'cream' | 'cobalt' | 'vermilion' | 'ochre' | 'slate'

export interface JunoButtonProps {
  label: string
  sublabel?: string
  active?: boolean
  variant?: JunoKeycapVariant
  showLed?: boolean
  onPress: () => void
  compact?: boolean
  width?: number
}

const CAP_STYLES: Record<
  JunoKeycapVariant,
  { top: string; bottom: string; border: string; text: string; sub: string }
> = {
  cream: {
    top: HARDWARE.capCreamTop,
    bottom: HARDWARE.capCreamBottom,
    border: '#B8B1A0',
    text: '#1A1C21',
    sub: '#4E5159',
  },
  cobalt: {
    top: HARDWARE.capBlueTop,
    bottom: HARDWARE.capBlueBottom,
    border: '#4D8BD0',
    text: '#F5F7FA',
    sub: '#CFE0F5',
  },
  vermilion: {
    top: HARDWARE.capRedTop,
    bottom: HARDWARE.capRedBottom,
    border: '#ED6A5B',
    text: '#FFF8F6',
    sub: '#FAD4CE',
  },
  ochre: {
    top: HARDWARE.capOchreTop,
    bottom: HARDWARE.capOchreBottom,
    border: '#EBC06B',
    text: '#1D1506',
    sub: '#4C370C',
  },
  slate: {
    top: HARDWARE.capSlateTop,
    bottom: HARDWARE.capSlateBottom,
    border: '#494E5C',
    text: HARDWARE.ink,
    sub: HARDWARE.inkMuted,
  },
}

/**
 * Authentic 1982 Roland JUNO-60 satin-matte rectangular hardware switch
 * with a discrete 3mm recessed red indicator LED jewel above the keycap.
 */
export function JunoButton({
  label,
  sublabel,
  active = false,
  variant = 'slate',
  showLed = true,
  onPress,
  compact = false,
  width,
}: JunoButtonProps) {
  const onPressRef = useRef(onPress)
  onPressRef.current = onPress

  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = () => {
      triggerHaptic('pad')
      onPressRef.current()
    }
    return [tap]
  }, [])

  useEffect(() => {
    return () => {
      for (const g of gestures) g.dispose()
    }
  }, [gestures])

  const cap = CAP_STYLES[variant]

  return (
    <View layout={{ alignItems: 'center', width }} gestureRecognizers={gestures}>
      {/* Discrete recessed 3mm hardware LED jewel above the switch */}
      {showLed && (
        <View
          isUserInteractionEnabled={false}
          layout={{ borderWidth: 1, width: 6, height: 6, marginBottom: 4 }}
          style={{
            background: active ? HARDWARE.ledRed : HARDWARE.ledOff,
            cornerRadius: 3,
            borderColor: active ? '#FF877A' : '#262830',
          }}
        />
      )}

      {/* Satin-matte molded Roland keycap */}
      <View
        layout={{
          borderWidth: 1,
          width: width ?? undefined,
          minWidth: compact ? 42 : 56,
          height: compact ? 30 : 36,
          paddingHorizontal: compact ? 9 : 12,
          justifyContent: 'center',
          alignItems: 'center',
        }}
        style={{
          background: {
            type: 'linear-gradient',
            colors: active ? [cap.bottom, cap.top] : [cap.top, cap.bottom],
            start: { x: 0.5, y: 0 },
            end: { x: 0.5, y: 1 },
          },
          cornerRadius: 3,
          borderColor: active ? HARDWARE.ink : cap.border,
          boxShadow: [
            {
              offsetX: 0,
              offsetY: active ? 1 : 2,
              blurRadius: 2,
              color: 'rgba(0,0,0,0.55)',
            },
          ],
        }}
      >
        <Text fontSize={compact ? 10 : 12} fontWeight="bold" color={cap.text}>
          {label}
        </Text>
        {sublabel !== undefined && (
          <Text fontSize={8} fontWeight="semibold" color={cap.sub}>
            {sublabel}
          </Text>
        )}
      </View>
    </View>
  )
}
