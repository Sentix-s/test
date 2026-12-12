/** Original vector sticker library (hand-written SVG). */

export interface StickerDef {
  id: string
  name: string
  category: 'Emoji' | 'Shapes' | 'Social' | 'Arrows' | 'Decor'
  svg: string
}

const svg = (body: string, vb = '0 0 200 200') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="512" height="512">${body}</svg>`

const face = (inner: string, fill = '#FFD23F') =>
  svg(`<defs><radialGradient id="g" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#FFF3A3"/><stop offset="1" stop-color="${fill}"/></radialGradient></defs><circle cx="100" cy="100" r="88" fill="url(#g)" stroke="#E0A100" stroke-width="6"/>${inner}`)

export const STICKERS: StickerDef[] = [
  { id: 'smile', name: 'Smile', category: 'Emoji', svg: face('<circle cx="70" cy="80" r="11" fill="#3A2A00"/><circle cx="130" cy="80" r="11" fill="#3A2A00"/><path d="M58 118 Q100 160 142 118" stroke="#3A2A00" stroke-width="10" fill="none" stroke-linecap="round"/>') },
  { id: 'laugh', name: 'Laugh', category: 'Emoji', svg: face('<path d="M55 85 Q70 68 85 85" stroke="#3A2A00" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M115 85 Q130 68 145 85" stroke="#3A2A00" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M52 112 H148 Q140 168 100 168 Q60 168 52 112Z" fill="#7A1F1F"/><path d="M70 150 Q100 135 130 150 Q115 166 100 166 Q85 166 70 150Z" fill="#FF6B6B"/>') },
  { id: 'wow', name: 'Wow', category: 'Emoji', svg: face('<ellipse cx="70" cy="80" rx="12" ry="16" fill="#3A2A00"/><ellipse cx="130" cy="80" rx="12" ry="16" fill="#3A2A00"/><ellipse cx="100" cy="138" rx="18" ry="24" fill="#5A1A1A"/>') },
  { id: 'love', name: 'Love Eyes', category: 'Emoji', svg: face('<path d="M70 95 C40 75 50 50 70 65 C90 50 100 75 70 95Z" fill="#FF2E63"/><path d="M130 95 C100 75 110 50 130 65 C150 50 160 75 130 95Z" fill="#FF2E63"/><path d="M62 122 Q100 158 138 122" stroke="#3A2A00" stroke-width="10" fill="none" stroke-linecap="round"/>') },
  { id: 'cool', name: 'Cool', category: 'Emoji', svg: face('<path d="M38 72 H162 L156 82 Q150 108 120 104 Q106 102 100 86 Q94 102 80 104 Q50 108 44 82Z" fill="#111"/><path d="M68 132 Q100 150 132 128" stroke="#3A2A00" stroke-width="9" fill="none" stroke-linecap="round"/>') },
  { id: 'cry', name: 'Cry', category: 'Emoji', svg: face('<path d="M56 86 Q70 76 84 86" stroke="#3A2A00" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M116 86 Q130 76 144 86" stroke="#3A2A00" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M66 148 Q100 118 134 148" stroke="#3A2A00" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M62 94 Q52 130 66 134 Q80 130 70 94Z" fill="#4FC3F7"/>') },
  { id: 'thinking', name: 'Hmm', category: 'Emoji', svg: face('<circle cx="72" cy="80" r="10" fill="#3A2A00"/><circle cx="128" cy="78" r="10" fill="#3A2A00"/><path d="M60 60 L84 54" stroke="#3A2A00" stroke-width="7" stroke-linecap="round"/><path d="M80 135 H130" stroke="#3A2A00" stroke-width="9" stroke-linecap="round"/><path d="M40 160 Q60 130 85 150 Q95 160 80 172 Q55 185 40 160Z" fill="#FFC21A" stroke="#E0A100" stroke-width="5"/>') },
  { id: 'heart', name: 'Heart', category: 'Shapes', svg: svg('<defs><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF5C8A"/><stop offset="1" stop-color="#E0003C"/></linearGradient></defs><path d="M100 176 C30 128 12 90 30 58 C48 28 88 32 100 62 C112 32 152 28 170 58 C188 90 170 128 100 176Z" fill="url(#h)" stroke="#fff" stroke-width="8"/><ellipse cx="62" cy="70" rx="16" ry="10" fill="#fff" opacity=".45" transform="rotate(-30 62 70)"/>') },
  { id: 'star', name: 'Star', category: 'Shapes', svg: svg('<path d="M100 12 L126 72 L190 76 L141 118 L156 182 L100 148 L44 182 L59 118 L10 76 L74 72Z" fill="#FFD23F" stroke="#FF9F1C" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'burst', name: 'Burst', category: 'Shapes', svg: svg('<path d="M100 6 L116 52 L160 26 L146 74 L196 80 L154 108 L186 146 L136 142 L140 192 L104 158 L72 196 L66 146 L16 152 L48 114 L6 86 L56 74 L38 28 L84 50Z" fill="#FF3D7F" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>') },
  { id: 'circle-ring', name: 'Ring', category: 'Shapes', svg: svg('<circle cx="100" cy="100" r="80" fill="none" stroke="#FF2E2E" stroke-width="14"/>') },
  { id: 'lightning', name: 'Lightning', category: 'Shapes', svg: svg('<path d="M118 6 L40 112 H92 L76 194 L160 82 H106Z" fill="#FFE14D" stroke="#F5A300" stroke-width="7" stroke-linejoin="round"/>') },
  { id: 'fire', name: 'Fire', category: 'Decor', svg: svg('<path d="M100 190 C52 190 32 150 44 112 C52 86 72 76 70 46 C96 62 104 86 100 104 C112 92 116 74 112 56 C150 82 168 120 160 150 C152 176 128 190 100 190Z" fill="#FF5A1F"/><path d="M100 188 C74 188 64 164 72 144 C78 128 92 122 92 104 C110 118 116 132 112 146 C122 140 126 130 126 120 C140 138 142 156 134 170 C126 182 114 188 100 188Z" fill="#FFC21A"/>') },
  { id: 'sparkle', name: 'Sparkle', category: 'Decor', svg: svg('<path d="M100 10 C108 70 130 92 190 100 C130 108 108 130 100 190 C92 130 70 108 10 100 C70 92 92 70 100 10Z" fill="#FFFFFF"/><path d="M160 20 C163 40 170 47 190 50 C170 53 163 60 160 80 C157 60 150 53 130 50 C150 47 157 40 160 20Z" fill="#FFE97A"/>') },
  { id: 'crown', name: 'Crown', category: 'Decor', svg: svg('<path d="M24 150 L14 58 L62 98 L100 38 L138 98 L186 58 L176 150Z" fill="#FFC929" stroke="#C98A00" stroke-width="7" stroke-linejoin="round"/><rect x="24" y="150" width="152" height="22" rx="6" fill="#F0A500"/><circle cx="100" cy="110" r="12" fill="#E8175D"/><circle cx="58" cy="124" r="8" fill="#2EC4B6"/><circle cx="142" cy="124" r="8" fill="#2EC4B6"/>') },
  { id: 'sun', name: 'Sun', category: 'Decor', svg: svg(`<g stroke="#FFB000" stroke-width="10" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="${100 + Math.cos(a) * 62}" y1="${100 + Math.sin(a) * 62}" x2="${100 + Math.cos(a) * 88}" y2="${100 + Math.sin(a) * 88}"/>` }).join('')}</g><circle cx="100" cy="100" r="48" fill="#FFD23F"/>`) },
  { id: 'cloud', name: 'Cloud', category: 'Decor', svg: svg('<path d="M50 150 C20 150 14 112 42 104 C40 72 78 60 96 82 C108 52 160 58 158 98 C188 98 192 150 156 150Z" fill="#fff" stroke="#BFD7EA" stroke-width="6"/>') },
  { id: 'rainbow', name: 'Rainbow', category: 'Decor', svg: svg('<g fill="none" stroke-width="14"><path d="M20 160 A80 80 0 0 1 180 160" stroke="#FF4D4D"/><path d="M34 160 A66 66 0 0 1 166 160" stroke="#FFA94D"/><path d="M48 160 A52 52 0 0 1 152 160" stroke="#FFE14D"/><path d="M62 160 A38 38 0 0 1 138 160" stroke="#4DD97A"/><path d="M76 160 A24 24 0 0 1 124 160" stroke="#4DA6FF"/></g>') },
  { id: 'music', name: 'Music', category: 'Decor', svg: svg('<path d="M76 40 L160 22 V136" stroke="#7B2FF7" stroke-width="12" fill="none" stroke-linejoin="round"/><path d="M76 40 V154" stroke="#7B2FF7" stroke-width="12"/><ellipse cx="58" cy="156" rx="26" ry="20" fill="#7B2FF7"/><ellipse cx="142" cy="138" rx="26" ry="20" fill="#7B2FF7"/>') },
  { id: 'pin', name: 'Location', category: 'Decor', svg: svg('<path d="M100 192 C100 192 36 120 36 78 A64 64 0 0 1 164 78 C164 120 100 192 100 192Z" fill="#FF3B3B" stroke="#fff" stroke-width="6"/><circle cx="100" cy="78" r="24" fill="#fff"/>') },
  { id: 'arrow-right', name: 'Arrow', category: 'Arrows', svg: svg('<path d="M14 80 H120 V40 L190 100 L120 160 V120 H14Z" fill="#FFE14D" stroke="#111" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'arrow-curve', name: 'Curved Arrow', category: 'Arrows', svg: svg('<path d="M30 160 Q40 50 150 56" stroke="#FF2E63" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M130 26 L176 58 L132 92" stroke="#FF2E63" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'arrow-down', name: 'Point Down', category: 'Arrows', svg: svg('<path d="M72 14 H128 V110 H170 L100 188 L30 110 H72Z" fill="#fff" stroke="#111" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'check', name: 'Check', category: 'Shapes', svg: svg('<circle cx="100" cy="100" r="86" fill="#22C55E"/><path d="M58 102 L88 132 L146 72" stroke="#fff" stroke-width="18" fill="none" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'cross', name: 'Cross', category: 'Shapes', svg: svg('<circle cx="100" cy="100" r="86" fill="#EF4444"/><path d="M66 66 L134 134 M134 66 L66 134" stroke="#fff" stroke-width="18" stroke-linecap="round"/>') },
  { id: 'bubble', name: 'Speech Bubble', category: 'Social', svg: svg('<path d="M30 30 H170 Q186 30 186 46 V120 Q186 136 170 136 H90 L50 176 L58 136 H30 Q14 136 14 120 V46 Q14 30 30 30Z" fill="#fff" stroke="#111" stroke-width="7" stroke-linejoin="round"/>') },
  { id: 'subscribe', name: 'Subscribe', category: 'Social', svg: svg('<rect x="6" y="20" width="388" height="80" rx="16" fill="#E62117"/><text x="200" y="74" font-family="Arial, sans-serif" font-weight="900" font-size="42" fill="#fff" text-anchor="middle">SUBSCRIBE</text>', '0 0 400 120') },
  { id: 'like', name: 'Thumbs Up', category: 'Social', svg: svg('<circle cx="100" cy="100" r="90" fill="#1877F2"/><path d="M58 96 H78 V152 H58Z M86 152 V98 L108 54 Q124 54 120 78 L116 92 H146 Q158 94 154 108 L144 144 Q140 152 130 152Z" fill="#fff"/>') },
  { id: 'bell', name: 'Bell', category: 'Social', svg: svg('<path d="M100 24 Q146 24 150 76 L154 124 L172 146 H28 L46 124 L50 76 Q54 24 100 24Z" fill="#FFC21A" stroke="#C98A00" stroke-width="7" stroke-linejoin="round"/><circle cx="100" cy="164" r="16" fill="#C98A00"/>') },
  { id: 'play', name: 'Play', category: 'Social', svg: svg('<rect x="14" y="40" width="172" height="120" rx="32" fill="#FF0033"/><path d="M84 70 L134 100 L84 130Z" fill="#fff"/>') },
  { id: 'new', name: 'NEW Badge', category: 'Social', svg: svg('<path d="M100 8 L118 30 L146 22 L150 50 L178 58 L166 84 L188 104 L164 120 L170 148 L142 150 L132 178 L106 164 L80 184 L68 156 L40 156 L44 128 L18 114 L38 92 L24 66 L52 60 L56 32 L84 38Z" fill="#7B2FF7"/><text x="100" y="114" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="44" fill="#fff" text-anchor="middle">NEW</text>') },
  { id: 'sale', name: 'SALE Tag', category: 'Social', svg: svg('<path d="M20 60 L80 14 H180 V106 H80Z" fill="#FFE14D" stroke="#111" stroke-width="6" stroke-linejoin="round" transform="translate(0 40)"/><circle cx="62" cy="100" r="10" fill="#111"/><text x="128" y="114" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="40" fill="#111" text-anchor="middle">SALE</text>') },
  { id: 'confetti', name: 'Confetti', category: 'Decor', svg: svg(Array.from({ length: 26 }, (_, i) => { const x = (i * 53) % 190 + 5; const y = (i * 97) % 190 + 5; const c = ['#FF3D7F', '#FFD23F', '#2EC4B6', '#7B2FF7', '#22C55E'][i % 5]; return `<rect x="${x}" y="${y}" width="12" height="6" rx="2" fill="${c}" transform="rotate(${(i * 37) % 180} ${x} ${y})"/>` }).join('')) }
]

export const STICKER_MAP: Record<string, StickerDef> = Object.fromEntries(STICKERS.map((s) => [s.id, s]))

const images = new Map<string, Promise<ImageBitmap>>()

/** Rasterised sticker (512 px) as an ImageBitmap. */
export function stickerBitmap(id: string): Promise<ImageBitmap> | null {
  const def = STICKER_MAP[id]
  if (!def) return null
  let p = images.get(id)
  if (!p) {
    p = (async () => {
      const blob = new Blob([def.svg], { type: 'image/svg+xml' })
      const url = URL.createObjectURL(blob)
      try {
        const img = new Image()
        img.decoding = 'async'
        img.src = url
        await img.decode()
        return await createImageBitmap(img, { premultiplyAlpha: 'none' })
      } finally {
        URL.revokeObjectURL(url)
      }
    })()
    images.set(id, p)
  }
  return p
}

export function stickerDataUrl(id: string): string {
  const def = STICKER_MAP[id]
  return def ? `data:image/svg+xml;utf8,${encodeURIComponent(def.svg)}` : ''
}
