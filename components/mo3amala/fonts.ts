// The display serif: case titles and Barry's verdict only, for a quiet "legal paper" voice.
// Latin only; Arabic text in the same element falls back to IBM Plex Sans Arabic (globals.css).

import { Newsreader } from "next/font/google"

export const displaySerif = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  display: "swap",
})
