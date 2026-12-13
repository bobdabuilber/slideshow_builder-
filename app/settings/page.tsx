import { SettingsForm } from "@/components/settings-form"
import { StudioShell } from "@/components/studio-shell"

export const dynamic = "force-dynamic"

export default function SettingsPage() {
  return (
    <StudioShell>
      <SettingsForm />
    </StudioShell>
  )
}
