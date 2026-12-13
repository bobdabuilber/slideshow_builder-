import { HermitAssetsPanel } from "@/components/hermit-assets-panel"

export default function HermitAssetsPage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-xs tracking-[0.22em] text-muted-foreground uppercase">Local only</p>
        <h1 className="font-heading mt-2 text-4xl tracking-tight">Hermit assets</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Screenshots and phone photos in assets/hermit-app are the only images used for the Hermit app quadrant. New files are picked up on refresh. Nothing here is sent to Pinterest or redrawn by the image model.
        </p>
      </div>
      <HermitAssetsPanel />
    </div>
  )
}
