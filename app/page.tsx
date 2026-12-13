import { ImageLibraryPanel } from "@/components/image-library-panel"
import { StudioShell } from "@/components/studio-shell"

export const dynamic = "force-dynamic"

export default function HomePage() {
  return (
    <StudioShell>
      <ImageLibraryPanel />
    </StudioShell>
  )
}
