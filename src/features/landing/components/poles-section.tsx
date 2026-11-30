import { MapPin } from "lucide-react"

import { IconTile } from "./shared/icon-tile"
import { Section } from "./shared/section"
import { SectionHeader } from "./shared/section-header"

const polos = [
  "Belém",
  "Ananindeua",
  "Castanhal",
  "Marituba",
  "Santarém",
  "Marabá",
] as const

export function PolesSection() {
  return (
    <Section id="polos" labelledBy="polos-title">
      <SectionHeader
        id="polos-title"
        eyebrow="Polos no Pará"
        title="Comércio de vizinhança, município por município"
        description="Encontre o que precisa por cidade e converse com quem está por perto."
      />

      <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {polos.map((polo) => (
          <li
            key={polo}
            className="flex min-w-0 items-center gap-4 rounded-xl border border-border bg-card p-5 shadow-card"
          >
            <IconTile icon={MapPin} tone="muted" />
            <h3 className="min-w-0 text-base font-semibold tracking-tight text-foreground">
              {polo}
            </h3>
          </li>
        ))}
      </ul>
    </Section>
  )
}
