import { Bricolage_Grotesque, Josefin_Sans, Lora, Roboto_Mono } from "next/font/google";

// The app's font definitions, shared by the root layout and global-error so each font is loaded once. Self-hosted at
// build time by next/font; globals.css maps the sans, serif and mono tokens onto these variables.
const josefinSans = Josefin_Sans({ subsets: ["latin"], variable: "--font-josefin-sans" });
const lora = Lora({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-lora" });
const robotoMono = Roboto_Mono({ subsets: ["latin"], variable: "--font-roboto-mono" });
// Bold & playful's heading face. Not preloaded: only that Theme references it, so other Themes never download it.
const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage-grotesque",
  preload: false,
});

// Classes that define every font variable; put them on <html> so the tokens in globals.css resolve.
export const fontVariables = [josefinSans, lora, robotoMono, bricolageGrotesque].map((font) => font.variable).join(" ");
