import templateJson from '../../../data/template.json'
import hospitalJson from '../../../data/hospital.json'
import samplePatient from '../../../data/sample-patients/urology-stone.json'
import type { Hospital, Template } from './types'

export const template = templateJson as Template
export const hospital = hospitalJson as Hospital
export const sampleSummaryRaw: unknown = samplePatient
