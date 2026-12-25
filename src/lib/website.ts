/** The website makes videos on the device itself. The app for computers uses Chrome and FFmpeg. */
export const IS_WEBSITE = import.meta.env.MODE === 'web'
/** The code editor cannot be used well with the keyboard of a phone. */
export const IS_TOUCH = matchMedia('(pointer: coarse)').matches
