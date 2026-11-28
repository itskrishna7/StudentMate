import { db } from './database'
import { createId, defaultSetting, nowIso } from './settings'
import {
  UNIVERSITY_CONFIGURATION_VERSION,
  validateUniversityConfiguration,
  type UniversityGradingConfiguration,
} from './universityGrading'

const PROFILE_PREFIX = 'universityGrading.profile.'
const SUBJECT_PREFIX = 'universityGrading.subject.'
const EXPORT_FORMAT = 'studentmate-university-grading'

function parseConfiguration(value: string): UniversityGradingConfiguration {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('Stored university configuration contains invalid JSON')
  }
  validateUniversityConfiguration(parsed)
  return parsed
}

export async function listUniversityGradingConfigurations(): Promise<UniversityGradingConfiguration[]> {
  const rows = await db.appSettings.where('key').startsWith(PROFILE_PREFIX).toArray()
  return rows.map((row) => parseConfiguration(row.value))
    .sort((a, b) => a.universityName.localeCompare(b.universityName) || a.name.localeCompare(b.name))
}

export async function saveUniversityGradingConfiguration(
  input: UniversityGradingConfiguration,
): Promise<UniversityGradingConfiguration> {
  const configuration: UniversityGradingConfiguration = {
    ...input,
    configurationVersion: UNIVERSITY_CONFIGURATION_VERSION,
    updatedAt: nowIso(),
  }
  validateUniversityConfiguration(configuration)
  const key = `${PROFILE_PREFIX}${configuration.id}`
  const existing = await db.appSettings.where('key').equals(key).first()
  const row = existing
    ? { ...existing, value: JSON.stringify(configuration), updatedAt: configuration.updatedAt }
    : { ...defaultSetting(key, JSON.stringify(configuration)), updatedAt: configuration.updatedAt }
  await db.appSettings.put(row)
  return configuration
}

export async function createUniversityGradingConfiguration(
  input: Omit<UniversityGradingConfiguration, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<UniversityGradingConfiguration> {
  const now = nowIso()
  const configuration: UniversityGradingConfiguration = {
    ...input,
    id: createId(),
    createdAt: now,
    updatedAt: now,
  }
  validateUniversityConfiguration(configuration)
  await db.appSettings.add(defaultSetting(
    `${PROFILE_PREFIX}${configuration.id}`,
    JSON.stringify(configuration),
  ))
  return configuration
}

export async function deleteUniversityGradingConfiguration(id: string): Promise<void> {
  await db.transaction('rw', db.appSettings, async () => {
    const assigned = await db.appSettings.where('key').startsWith(SUBJECT_PREFIX).toArray()
    if (assigned.some((row) => row.value === id)) {
      throw new Error('This configuration is assigned to one or more subjects. Reassign them before deleting it.')
    }
    const row = await db.appSettings.where('key').equals(`${PROFILE_PREFIX}${id}`).first()
    if (!row) throw new Error('University configuration no longer exists')
    await db.appSettings.delete(row.id)
  })
}

export async function listSubjectConfigurationAssignments(): Promise<Record<string, string>> {
  const rows = await db.appSettings.where('key').startsWith(SUBJECT_PREFIX).toArray()
  return Object.fromEntries(rows.map((row) => [row.key.slice(SUBJECT_PREFIX.length), row.value]))
}

export async function assignUniversityConfigurationToSubject(
  subjectId: string,
  configurationId: string | null,
): Promise<void> {
  if (!subjectId.trim()) throw new Error('Subject is required')
  await db.transaction('rw', db.appSettings, db.subjects, async () => {
    if (!(await db.subjects.get(subjectId))) throw new Error('Subject no longer exists')
    if (configurationId !== null) {
      if (!(await db.appSettings.where('key').equals(`${PROFILE_PREFIX}${configurationId}`).first())) {
        throw new Error('University configuration no longer exists')
      }
    }
    const key = `${SUBJECT_PREFIX}${subjectId}`
    const existing = await db.appSettings.where('key').equals(key).first()
    if (configurationId === null) {
      if (existing) await db.appSettings.delete(existing.id)
      return
    }
    if (existing) {
      await db.appSettings.update(existing.id, { value: configurationId, updatedAt: nowIso() })
    } else {
      await db.appSettings.add(defaultSetting(key, configurationId))
    }
  })
}

export interface UniversityConfigurationExport {
  format: typeof EXPORT_FORMAT
  version: typeof UNIVERSITY_CONFIGURATION_VERSION
  configuration: UniversityGradingConfiguration
}

export function exportUniversityConfiguration(
  configuration: UniversityGradingConfiguration,
): UniversityConfigurationExport {
  validateUniversityConfiguration(configuration)
  return { format: EXPORT_FORMAT, version: UNIVERSITY_CONFIGURATION_VERSION, configuration }
}

export function parseUniversityConfigurationImport(text: string): UniversityGradingConfiguration {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Configuration file contains malformed JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Configuration file must contain an object')
  }
  const value = parsed as Partial<UniversityConfigurationExport>
  if (value.format !== EXPORT_FORMAT) throw new Error('Unrecognized university configuration file')
  if (value.version !== UNIVERSITY_CONFIGURATION_VERSION) throw new Error('Unsupported configuration file version')
  validateUniversityConfiguration(value.configuration)
  const now = nowIso()
  return {
    ...value.configuration,
    id: createId(),
    verificationStatus: 'unverified',
    createdAt: now,
    updatedAt: now,
  }
}
