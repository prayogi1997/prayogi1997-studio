import festivalImage from '../../contoh/gambar/opener-festival-kopi.png'
import lowerThirdImage from '../../contoh/gambar/lower-third.png'
import speechBubbleImage from '../../contoh/gambar/speech-bubble.png'
import subscribeImage from '../../contoh/gambar/tombol-subscribe.png'
import festival from '../../contoh/opener-festival-kopi.js?raw'
import lowerThird from '../../contoh/lower-third.js?raw'
import speechBubble from '../../contoh/speech-bubble.js?raw'
import subscribe from '../../contoh/tombol-subscribe.js?raw'

export interface Template {
  name: string
  code: string
  duration: number
  image: string
}

/** All of these have a transparent background. */
export const TEMPLATES: Template[] = [
  { name: 'Lower third', code: lowerThird, duration: 6, image: lowerThirdImage },
  { name: 'Subscribe button', code: subscribe, duration: 5, image: subscribeImage },
  { name: 'Festival opener', code: festival, duration: 10, image: festivalImage },
  { name: 'Thought bubble', code: speechBubble, duration: 10, image: speechBubbleImage },
].map((template) => ({ ...template, code: template.code.replaceAll('\r\n', '\n') }))
