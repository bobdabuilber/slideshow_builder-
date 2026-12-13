import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"

export function StudioShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border/80 bg-background/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-baseline gap-3">
            <span className="font-heading text-2xl tracking-tight">Hermit</span>
            <span className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Slideshow studio</span>
          </Link>
          <nav className="flex items-center gap-1">
            <Link href="/" className={buttonVariants({ variant: "ghost" })}>
              Folders
            </Link>
            <Link href="/slideshows" className={buttonVariants({ variant: "ghost" })}>
              Slideshows
            </Link>
            <Link href="/settings" className={buttonVariants({ variant: "ghost" })}>
              Settings
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-6 py-8">{children}</main>
    </div>
  )
}
