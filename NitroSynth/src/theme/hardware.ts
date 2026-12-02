/**
 * Authentic 1982 Roland JUNO-60 × Braun Technical Spec Palette.
 * Matte anodized charcoal-slate aluminum, cobalt blue & signal vermilion silkscreen rules,
 * warm bone-white legends, oiled walnut side panels, and disciplined zero-glow surfaces.
 */
export const HARDWARE = {
  // Primary anodized chassis & surfaces
  chassisBg: '#1C1E23',
  chassisTop: '#24272E',
  chassisBottom: '#17191E',
  panelSurface: '#21242B',
  panelRecessed: '#13151A',
  keybedWell: '#0E1014',

  // Hairline silkscreen borders & grid rules
  rule: '#353944',
  ruleSubtle: '#2A2D36',
  ruleStrong: '#4A4F5D',

  // Iconic 1982 Roland JUNO-60 graphic accents (flat, satin, zero neon glow)
  cobalt: '#2D6BB3',
  cobaltLight: '#4C8CD6',
  vermilion: '#D94032',
  vermilionBright: '#E85243',
  ochre: '#D69A32',
  phosphor: '#49D684',

  // Warm silkscreen typography
  ink: '#EAE6DC',
  inkMuted: '#9B9FA8',
  inkDim: '#6B707C',

  // Smoked acrylic LED window
  ledBezel: '#100B0B',
  ledRed: '#F24838',
  ledOff: '#381B1A',

  // Oiled walnut / teak side cheeks
  walnutLight: '#6B4229',
  walnutMid: '#4E2E1B',
  walnutDark: '#331D11',

  // Matte molded physical keycaps (Roland Juno-60 style)
  capCreamTop: '#ECE7DA',
  capCreamBottom: '#D6D0C0',
  capBlueTop: '#3374BD',
  capBlueBottom: '#235691',
  capRedTop: '#DF4839',
  capRedBottom: '#B83124',
  capSlateTop: '#343842',
  capSlateBottom: '#252830',
  capOchreTop: '#E0A43B',
  capOchreBottom: '#BC8222',

  // Ivory & Ebony keyboard
  ivoryTop: '#F4EFE4',
  ivoryMid: '#ECE6D8',
  ivoryBottom: '#DDD6C6',
  ivoryPressedTop: '#E4DDD0',
  ivoryPressedBottom: '#CFC6B4',
  ebonyTop: '#2B2D35',
  ebonyMid: '#1A1C22',
  ebonyBottom: '#101217',
  ebonyPressedTop: '#3A3E4A',
  ebonyPressedBottom: '#1C1E26',
} as const
