import type { Metadata } from "next";
import { Inter_Tight, IBM_Plex_Mono, Noto_Sans_Devanagari } from "next/font/google";
import { SmoothScroll } from "@/components/smooth-scroll";
import "./globals.css";

// One sans family for display and body; mono carries every piece of data.
const sans = Inter_Tight({
  variable: "--font-sans-face",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const data = IBM_Plex_Mono({
  variable: "--font-data",
  subsets: ["latin"],
  weight: ["400", "500"],
});

// Hindi text: Inter Tight has no Devanagari, so this family fills in for those characters only.
const deva = Noto_Sans_Devanagari({
  variable: "--font-deva-face",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "ProofPay — Your agents can spend. Only within what you allowed.",
  description:
    "You sign what an AI agent may do. Every payment is checked against it before it moves, and payouts are released only on evidence and your confirmation. Testnet demo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${data.variable} ${deva.variable} h-full antialiased`}
      data-theme="light"
    >
      <body className="min-h-full flex flex-col text-ink">
        <SmoothScroll>{children}</SmoothScroll>
      </body>
    </html>
  );
}
