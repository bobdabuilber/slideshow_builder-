import { ProjectWorkspace } from "@/components/project-workspace"
import { StudioShell } from "@/components/studio-shell"

export const dynamic = "force-dynamic"

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <StudioShell>
      <ProjectWorkspace id={id} />
    </StudioShell>
  )
}
