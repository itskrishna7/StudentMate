import { afterEach, describe, expect, it } from 'vitest'
import { db } from './database'
import {
  assignUniversityConfigurationToSubject,
  createUniversityGradingConfiguration,
  deleteUniversityGradingConfiguration,
  exportUniversityConfiguration,
  listSubjectConfigurationAssignments,
  listUniversityGradingConfigurations,
  parseUniversityConfigurationImport,
  saveUniversityGradingConfiguration,
} from './universityGradingRepository'
import { createInitialUniversityConfiguration } from './universityGrading'

afterEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
  })
})

function draft() {
  const config = createInitialUniversityConfiguration({
    id: 'template',
    name: 'Student-editable initial profile',
    universityName: 'Example University',
    createdAt: '',
    updatedAt: '',
  })
  return {
    configurationVersion: config.configurationVersion,
    name: config.name,
    universityName: config.universityName,
    verificationStatus: config.verificationStatus,
    gradingMode: config.gradingMode,
    components: config.components,
    gradeBoundaries: [{ minPercentage: 0, gradePoint: 0, label: 'Fail', pass: false }],
    sgpaMethod: config.sgpaMethod,
    cgpaMethod: config.cgpaMethod,
    decimalPrecision: config.decimalPrecision,
    repeatedSubjectRule: config.repeatedSubjectRule,
  }
}

describe('university grading profile persistence and sharing', () => {
  it('creates, lists, and updates local profiles without adding new stores', async () => {
    const saved = await createUniversityGradingConfiguration(draft())
    expect(await listUniversityGradingConfigurations()).toEqual([saved])
    const updated = { ...saved, name: 'Updated profile' }
    await saveUniversityGradingConfiguration(updated)
    expect(await listUniversityGradingConfigurations()).toMatchObject([{ id: saved.id, name: 'Updated profile' }])
    expect(db.tables.map((table) => table.name)).not.toContain('universityConfigurations')
  })

  it('assigns profiles to existing subjects and prevents deleting an assigned configuration', async () => {
    const configuration = await createUniversityGradingConfiguration(draft())
    await db.subjects.add({
      id: 'subject-1',
      semesterId: 'semester-1',
      name: 'Subject',
      code: 'SUB101',
      facultyName: '',
      credits: 3,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: '',
      updatedAt: '',
    })
    await assignUniversityConfigurationToSubject('subject-1', configuration.id)
    expect(await listSubjectConfigurationAssignments()).toEqual({ 'subject-1': configuration.id })
    await expect(deleteUniversityGradingConfiguration(configuration.id)).rejects.toThrow('assigned')
    await assignUniversityConfigurationToSubject('subject-1', null)
    await deleteUniversityGradingConfiguration(configuration.id)
    expect(await listUniversityGradingConfigurations()).toEqual([])
  })

  it('imports only supported profile JSON and resets imported verification to unverified', async () => {
    const configuration = await createUniversityGradingConfiguration(draft())
    const imported = parseUniversityConfigurationImport(JSON.stringify(exportUniversityConfiguration({
      ...configuration,
      verificationStatus: 'officially_verified',
    })))
    expect(imported.id).not.toBe(configuration.id)
    expect(imported.verificationStatus).toBe('unverified')
    expect(imported.universityName).toBe(configuration.universityName)
  })
})
