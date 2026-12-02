import { Image, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import nstudioLogo from '../assets/nstudio-logo.png'

/**
 * Subtle embossed nstudio maker's mark aligned vertically with the iPadOS floating
 * top tab bar in the upper-right actionbar area (0.3 opacity).
 */
export function NStudioActionBarMark() {
  const safeArea = useSafeAreaInsets()
  // Only render in the iPad top floating-tab actionbar zone (iPhone tabs live at the bottom)
  if (safeArea.top < 72) return null

  return (
    <View
      isUserInteractionEnabled={false}
      layout={{
        position: 'absolute',
        top: 39,
        right: 26,
        width: 88,
        height: 25,
        justifyContent: 'center',
        alignItems: 'flex-end',
      }}
    >
      <Image
        image={nstudioLogo}
        resizeMode="contain"
        layout={{ width: 88, height: 25 }}
        style={{ opacity: 0.3 }}
      />
    </View>
  )
}
