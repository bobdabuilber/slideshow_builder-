import { FinishedSlideshows } from "@/components/finished-slideshows"
import { StudioShell } from "@/components/studio-shell"

export const dynamic = "force-dynamic"

export default function SlideshowsPage() {
  return (
    <StudioShell>
      <FinishedSlideshows />
    </StudioShell>
  )
}