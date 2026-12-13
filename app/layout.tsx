import type { Metadata } from "next"
import { Fraunces, Outfit } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
})

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
})

export const metadata: Metadata = {
  title: "Hermit Slideshow Studio",
  description: "Local studio for adapting viral slideshows into Hermit posts.",
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${outfit.variable} ${fraunces.variable} dark h-full`}>
      <body className="min-h-full font-sans antialiased">
        {children}
        <Toaster theme="dark" />
      </body>
    </html>
  )
}
