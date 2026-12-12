// The template says which sections a discharge summary has (see data/template.json).
export type SectionKind = 'fields' | 'text' | 'list' | 'table'

export interface FieldDef {
  id: string
  label: string
  required?: boolean
}

export interface ColumnDef {
  id: string
  label: string
}

export interface SectionDef {
  id: string
  title: string
  kind: SectionKind
  fields?: FieldDef[]
  columns?: ColumnDef[]
  required?: boolean
  /** Printed side by side with the next "half" section. */
  half?: boolean
}

export interface Template {
  title: string
  sections: SectionDef[]
  signatures: string[]
  footer: string
}

/** One piece of text in the summary. */
export interface Item {
  text: string
  /** Why the AI isn't sure. Shown as "Check this". */
  unsure?: string
  /** Photo numbers it came from (1-based). */
  from?: number[]
}

/** One row of a table section (investigations, medicines). */
export interface Row {
  cells: Record<string, string>
  unsure?: string
  from?: number[]
}

export interface SectionData {
  fields?: Record<string, Item>
  items?: Item[]
  rows?: Row[]
  /** Staff changed this section by hand. */
  edited?: boolean
}

/** A whole discharge summary: section id → its content. */
export type Summary = Record<string, SectionData>

export type DraftSource = 'sample' | 'manual' | 'ai'

export interface Draft {
  summary: Summary
  source: DraftSource
}

export interface Hospital {
  name: string
  tagline: string
  city: string
  logoUrl: string
  address: string
  phone: string
  registration: string
}
