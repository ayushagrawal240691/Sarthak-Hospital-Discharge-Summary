import type { StaffInfo } from './api'

// The staff code is remembered on this phone (localStorage) until "Switch staff" is tapped,
// so nurses type it once. Anyone using this phone acts as this staff member until then.
const KEY = 'sarthak-discharge:staff'

export interface StaffSession extends StaffInfo {
  code: string
}

export function saveStaff(staff: StaffSession | null, storage: Storage = localStorage): void {
  try {
    if (staff) storage.setItem(KEY, JSON.stringify(staff))
    else storage.removeItem(KEY)
  } catch {
    // Storage blocked: the code just has to be typed again next time.
  }
}

export function loadStaff(storage: Storage = localStorage): StaffSession | null {
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<StaffSession>
    if (typeof s.code !== 'string' || typeof s.label !== 'string' || typeof s.hint !== 'string') return null
    return { code: s.code, label: s.label, hint: s.hint, isAdmin: s.isAdmin === true }
  } catch {
    return null
  }
}
