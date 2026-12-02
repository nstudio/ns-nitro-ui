import { useEffect, useMemo, useRef } from 'react'
import {
  GestureRecognizerState,
  PanGestureRecognizer,
  TapGestureRecognizer,
  Text,
  View,
} from 'nitro-ui-renderer'
import { triggerHaptic } from '../native/nativescript'
import { HARDWARE } from '../theme/hardware'

export interface JunoFaderProps {
  label: string
  /** Normalized 0..1 */
  value: number
  onChange: (next: number) => void
  displayValue?: string
  /** Optional subtle Roland silkscreen accent for the cap stripe */
  capAccent?: 'white' | 'vermilion' | 'cobalt'
  height?: number
  width?: number
}

/**
 * Authentic 1982 Roland JUNO-60 precision vertical slide potentiometer.
 * Matte dust-strip slot, bilateral silkscreen calibration ticks, sculpted charcoal
 * slider cap with bone-white index line, and zero neon gimmicks.
 */
export function JunoFader({
  label,
  value,
  onChange,
  displayValue,
  capAccent = 'white',
  height = 98,
  width = 38,
}: JunoFaderProps) {
  const clamped = Math.max(0, Math.min(1, value))
  const valueRef = useRef(clamped)
  const startValRef = useRef(clamped)
  const lastDetentRef = useRef(Math.round(clamped * 10))
  const onChangeRef = useRef(onChange)
  valueRef.current = clamped
  onChangeRef.current = onChange

  const capHeight = 18
  const travel = Math.max(24, height - capHeight)

  const gestures = useMemo(() => {
    const pan = new PanGestureRecognizer()
    pan.onPan = (recognizer, view) => {
      if (recognizer.state === GestureRecognizerState.Began) {
        startValRef.current = valueRef.current
        lastDetentRef.current = Math.round(valueRef.current * 10)
        return
      }
      if (
        recognizer.state === GestureRecognizerState.Changed ||
        recognizer.state === GestureRecognizerState.Ended
      ) {
        const delta = recognizer.translation(view)
        const next = Math.max(0, Math.min(1, startValRef.current - delta.y / travel))
        const detent = Math.round(next * 10)
        if (detent !== lastDetentRef.current) {
          lastDetentRef.current = detent
          triggerHaptic('detent')
        }
        onChangeRef.current(next)
      }
    }

    const tap = new TapGestureRecognizer()
    tap.onTap = () => {
      const steps = [0.1, 0.35, 0.65, 0.9]
      const cur = valueRef.current
      const next = steps.find((s) => s > cur + 0.08) ?? steps[0]!
      triggerHaptic('detent')
      onChangeRef.current(next)
    }

    return [pan, tap]
  }, [travel])

  useEffect(() => {
    return () => {
      for (const g of gestures) g.dispose()
    }
  }, [gestures])

  const capTop = Math.round((1 - clamped) * (height - capHeight))
  const capWidth = Math.min(26, width - 8)
  const stripeColor =
    capAccent === 'vermilion'
      ? HARDWARE.vermilionBright
      : capAccent === 'cobalt'
        ? HARDWARE.cobaltLight
        : '#F4F1E8'

  return (
    <View layout={{ alignItems: 'center', width }}>
      {/* Silkscreen top label */}
      <Text
        fontSize={10}
        fontWeight="bold"
        color={HARDWARE.ink}
        layout={{ marginBottom: 4 }}
      >
        {label}
      </Text>

      {/* Interactive fader travel bay */}
      <View
        layout={{ width, height, alignItems: 'center', justifyContent: 'center' }}
        gestureRecognizers={gestures}
      >
        {/* Bilateral 0–10 calibration graduation ticks (left & right of dust slot) */}
        {[0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0].map((pos, idx) => {
          const isMajor = idx === 0 || idx === 3 || idx === 6
          const tickW = isMajor ? 8 : 5
          const topY = Math.round(6 + pos * (height - 12))
          return (
            <View
              key={idx}
              isUserInteractionEnabled={false}
              layout={{
                position: 'absolute',
                top: topY,
                width: width - 4,
                height: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
              }}
            >
              <View
                layout={{ width: tickW, height: 1 }}
                style={{ background: isMajor ? '#747987' : '#464A56' }}
              />
              <View
                layout={{ width: tickW, height: 1 }}
                style={{ background: isMajor ? '#747987' : '#464A56' }}
              />
            </View>
          )
        })}

        {/* Recessed matte-black dust-seal potentiometer track */}
        <View
          isUserInteractionEnabled={false}
          layout={{ borderWidth: 1, width: 5, height: height - 10 }}
          style={{
            background: '#090A0D',
            cornerRadius: 2,
            borderColor: '#2E323C',
          }}
        />

        {/* Sculpted 1982 Roland matte charcoal slider cap with machined white hairline */}
        <View
          isUserInteractionEnabled={false}
          layout={{
            borderWidth: 1,
            position: 'absolute',
            top: capTop,
            width: capWidth,
            height: capHeight,
            justifyContent: 'center',
            alignItems: 'center',
          }}
          style={{
            background: {
              type: 'linear-gradient',
              colors: ['#3B3F4A', '#242730', '#16181F'],
              start: { x: 0.5, y: 0 },
              end: { x: 0.5, y: 1 },
            },
            cornerRadius: 2,
            borderColor: '#525766',
            boxShadow: [
              { offsetX: 0, offsetY: 2, blurRadius: 3, color: 'rgba(0,0,0,0.68)' },
            ],
          }}
        >
          {/* Concave center grip line */}
          <View
            isUserInteractionEnabled={false}
            layout={{ width: capWidth - 6, height: 2 }}
            style={{ background: stripeColor, cornerRadius: 1 }}
          />
        </View>
      </View>

      {/* Precision numerical readout */}
      {displayValue !== undefined && (
        <Text fontSize={10} fontWeight="semibold" color={HARDWARE.inkMuted} layout={{ marginTop: 4 }}>
          {displayValue}
        </Text>
      )}
    </View>
  )
}
