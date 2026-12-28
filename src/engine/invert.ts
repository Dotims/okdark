/** The fallback for a site where smart mode fails (docs/RUNTIME.md section 11). */
export const INVERT = `:root{color-scheme:light!important}
html{filter:invert(1) hue-rotate(180deg)!important;background-color:#fff!important}
img,video,canvas,iframe,embed,object,svg image,[style*='background-image']{filter:invert(1) hue-rotate(180deg)!important}`;
