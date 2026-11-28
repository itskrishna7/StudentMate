import { db } from './database'
import { createId, defaultSetting, nowIso } from './settings'

const ATTEMPT_PREFIX = 'academicHistory.attempt.'
const GOAL_PREFIX = 'academicHistory.goal.'
const SIMULATION_PREFIX = 'academicHistory.simulation.'

export type ExaminationAttemptType = 'regular' | 'supplementary' | 'revaluation' | 'grade_improvement'
export type ExaminationAttemptStatus = 'pending' | 'passed' | 'failed'
export type AcademicGoalType = 'sgpa' | 'cgpa' | 'clear_backlogs' | 'subject_percentage' | 'subject_grade_point'

export interface StudentExamAttempt {
  id: string
  subjectId: string
  semesterNumber: number
  attemptNumber: number
  type: ExaminationAttemptType
  examDate?: string
  marksObtained?: number
  maximumMarks?: number
  grade?: string
  gradePoint?: number
  resultStatus: ExaminationAttemptStatus
  credits: number
  createdAt: string
  updatedAt: string
}

export interface AcademicGoal {
  id: string
  name: string
  type: AcademicGoalType
  targetValue: number
  subjectId?: string
  baselineBacklogs?: number
  createdAt: string
  updatedAt: string
}

export interface SavedAcademicSimulation {
  id: string
  name: string
  subjectGradePoints: Record<string, number>
  configurationId?: string
  createdAt: string
  updatedAt: string
}

export interface AcademicGoalProgress {
  progressPercent: number
  remaining: number
  complete: boolean
}

function requireRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object`)
}

function requireText(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required`)
}

function requireNumber(value: unknown, label: string, minimum: number, maximum: number): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`${label} must be between ${minimum} and ${maximum}`)
  }
}

function requireDate(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be a valid YYYY-MM-DD date`)
  }
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${label} must be a valid YYYY-MM-DD date`)
  }
}

function requireTimestamp(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(`${label} is invalid`)
}

export function validateStudentExamAttempt(value: unknown): asserts value is StudentExamAttempt {
  requireRecord(value, 'Examination attempt')
  requireText(value.id, 'Attempt id')
  requireText(value.subjectId, 'Attempt subject')
  requireNumber(value.semesterNumber, 'Attempt semester', 1, 8)
  requireNumber(value.attemptNumber, 'Attempt number', 1, 10000)
  if (!Number.isInteger(value.semesterNumber) || !Number.isInteger(value.attemptNumber)) {
    throw new Error('Attempt semester and number must be whole numbers')
  }
  if (!['regular', 'supplementary', 'revaluation', 'grade_improvement'].includes(String(value.type))) {
    throw new Error('Examination attempt type is invalid')
  }
  if (!['pending', 'passed', 'failed'].includes(String(value.resultStatus))) {
    throw new Error('Examination attempt status is invalid')
  }
  if (value.examDate !== undefined) requireDate(value.examDate, 'Examination date')
  requireNumber(value.credits, 'Attempt credits', 0, 30)
  if (value.marksObtained !== undefined) requireNumber(value.marksObtained, 'Attempt marks', 0, Number.MAX_SAFE_INTEGER)
  if (value.maximumMarks !== undefined) requireNumber(value.maximumMarks, 'Attempt maximum marks', 0.01, Number.MAX_SAFE_INTEGER)
  if (value.grade !== undefined) requireText(value.grade, 'Attempt grade')
  if (value.gradePoint !== undefined) requireNumber(value.gradePoint, 'Attempt grade point', 0, 100)
  if (value.marksObtained !== undefined && value.maximumMarks === undefined) {
    throw new Error('Maximum marks are required when attempt marks are entered')
  }
  if (value.marksObtained !== undefined && value.maximumMarks !== undefined && value.marksObtained > value.maximumMarks) {
    throw new Error('Attempt marks cannot exceed maximum marks')
  }
  if (value.resultStatus !== 'pending' &&
    (value.marksObtained === undefined || value.maximumMarks === undefined ||
      typeof value.grade !== 'string' || value.gradePoint === undefined)) {
    throw new Error('Completed attempts require marks, a grade, and grade points')
  }
  requireTimestamp(value.createdAt, 'Attempt creation date')
  requireTimestamp(value.updatedAt, 'Attempt update date')
}

export function validateAcademicGoal(value: unknown): asserts value is AcademicGoal {
  requireRecord(value, 'Academic goal')
  requireText(value.id, 'Goal id')
  requireText(value.name, 'Goal name')
  if (!['sgpa', 'cgpa', 'clear_backlogs', 'subject_percentage', 'subject_grade_point'].includes(String(value.type))) {
    throw new Error('Academic goal type is invalid')
  }
  const targetValue = value.targetValue
  requireNumber(targetValue, 'Goal target', 0, 10000)
  if (value.type === 'subject_percentage' && targetValue > 100) {
    throw new Error('Subject percentage goal must be between 0 and 100')
  }
  if (value.type === 'clear_backlogs') {
    const baselineBacklogs = value.baselineBacklogs
    requireNumber(baselineBacklogs, 'Starting backlog count', 0, 10000)
    if (targetValue > baselineBacklogs) {
      throw new Error('Backlog target cannot exceed the starting backlog count')
    }
  }
  if ((value.type === 'subject_percentage' || value.type === 'subject_grade_point') &&
    (typeof value.subjectId !== 'string' || !value.subjectId.trim())) {
    throw new Error('Subject-specific goals require a subject')
  }
  if (value.baselineBacklogs !== undefined) requireNumber(value.baselineBacklogs, 'Starting backlog count', 0, 10000)
  requireTimestamp(value.createdAt, 'Goal creation date')
  requireTimestamp(value.updatedAt, 'Goal update date')
}

export function validateSavedAcademicSimulation(value: unknown): asserts value is SavedAcademicSimulation {
  requireRecord(value, 'Academic simulation')
  requireText(value.id, 'Simulation id')
  requireText(value.name, 'Simulation name')
  if (!value.subjectGradePoints || typeof value.subjectGradePoints !== 'object' || Array.isArray(value.subjectGradePoints)) {
    throw new Error('Simulation grade points must be an object')
  }
  for (const [subjectId, gradePoint] of Object.entries(value.subjectGradePoints)) {
    requireText(subjectId, 'Simulation subject')
    requireNumber(gradePoint, 'Simulation grade point', 0, 100)
  }
  if (value.configurationId !== undefined) requireText(value.configurationId, 'Simulation grading configuration')
  requireTimestamp(value.createdAt, 'Simulation creation date')
  requireTimestamp(value.updatedAt, 'Simulation update date')
}

export function validateAcademicHistorySetting(key: string, value: string): void {
  if (![ATTEMPT_PREFIX, GOAL_PREFIX, SIMULATION_PREFIX].some((prefix) => key.startsWith(prefix))) return
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('Academic history setting contains malformed JSON')
  }
  if (key.startsWith(ATTEMPT_PREFIX)) validateStudentExamAttempt(parsed)
  else if (key.startsWith(GOAL_PREFIX)) validateAcademicGoal(parsed)
  else validateSavedAcademicSimulation(parsed)
}

async function listSettingValues<T>(
  prefix: string,
  validate: (value: unknown) => asserts value is T,
): Promise<T[]> {
  const rows = await db.appSettings.where('key').startsWith(prefix).toArray()
  return rows.map((row) => {
    let value: unknown
    try {
      value = JSON.parse(row.value)
    } catch {
      throw new Error(`Stored academic history setting "${row.key}" contains malformed JSON`)
    }
    validate(value)
    return value
  })
}

export async function listStudentExamAttempts(): Promise<StudentExamAttempt[]> {
  return (await listSettingValues(ATTEMPT_PREFIX, validateStudentExamAttempt))
    .sort((a, b) => a.subjectId.localeCompare(b.subjectId) || a.attemptNumber - b.attemptNumber)
}

export async function recordStudentExamAttempt(
  input: Omit<StudentExamAttempt, 'id' | 'attemptNumber' | 'createdAt' | 'updatedAt'>,
): Promise<StudentExamAttempt> {
  const now = nowIso()
  const id = createId()
  return db.transaction('rw', db.appSettings, db.subjects, async () => {
    const subject = await db.subjects.get(input.subjectId)
    if (!subject) throw new Error('Attempt subject no longer exists')
    const rows = await db.appSettings.where('key').startsWith(ATTEMPT_PREFIX).toArray()
    const attempts = rows.map((row) => {
      let value: unknown
      try {
        value = JSON.parse(row.value)
      } catch {
        throw new Error(`Stored academic attempt "${row.key}" contains malformed JSON`)
      }
      validateStudentExamAttempt(value)
      return value
    })
    const attemptNumber = Math.max(0, ...attempts
      .filter((attempt) => attempt.subjectId === input.subjectId)
      .map((attempt) => attempt.attemptNumber)) + 1
    const attempt: StudentExamAttempt = { ...input, id, attemptNumber, createdAt: now, updatedAt: now }
    validateStudentExamAttempt(attempt)
    await db.appSettings.add(defaultSetting(`${ATTEMPT_PREFIX}${id}`, JSON.stringify(attempt)))
    return attempt
  })
}

export async function listAcademicGoals(): Promise<AcademicGoal[]> {
  return (await listSettingValues(GOAL_PREFIX, validateAcademicGoal))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function saveAcademicGoal(
  input: Omit<AcademicGoal, 'createdAt' | 'updatedAt'> & Partial<Pick<AcademicGoal, 'createdAt' | 'updatedAt'>>,
): Promise<AcademicGoal> {
  const now = nowIso()
  const existing = await db.appSettings.where('key').equals(`${GOAL_PREFIX}${input.id}`).first()
  const goal: AcademicGoal = {
    ...input,
    createdAt: input.createdAt ?? existing?.createdAt ?? now,
    updatedAt: now,
  }
  validateAcademicGoal(goal)
  const key = `${GOAL_PREFIX}${goal.id}`
  if (existing) await db.appSettings.update(existing.id, { value: JSON.stringify(goal), updatedAt: now })
  else await db.appSettings.add(defaultSetting(key, JSON.stringify(goal)))
  return goal
}

export async function deleteAcademicGoal(id: string): Promise<void> {
  const row = await db.appSettings.where('key').equals(`${GOAL_PREFIX}${id}`).first()
  if (!row) throw new Error('Academic goal no longer exists')
  await db.appSettings.delete(row.id)
}

export async function listSavedAcademicSimulations(): Promise<SavedAcademicSimulation[]> {
  return (await listSettingValues(SIMULATION_PREFIX, validateSavedAcademicSimulation))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function saveAcademicSimulation(
  input: Omit<SavedAcademicSimulation, 'createdAt' | 'updatedAt'> & Partial<Pick<SavedAcademicSimulation, 'createdAt' | 'updatedAt'>>,
): Promise<SavedAcademicSimulation> {
  const now = nowIso()
  const existing = await db.appSettings.where('key').equals(`${SIMULATION_PREFIX}${input.id}`).first()
  const simulation: SavedAcademicSimulation = {
    ...input,
    createdAt: input.createdAt ?? existing?.createdAt ?? now,
    updatedAt: now,
  }
  validateSavedAcademicSimulation(simulation)
  const key = `${SIMULATION_PREFIX}${simulation.id}`
  if (existing) await db.appSettings.update(existing.id, { value: JSON.stringify(simulation), updatedAt: now })
  else await db.appSettings.add(defaultSetting(key, JSON.stringify(simulation)))
  return simulation
}

export async function deleteAcademicSimulation(id: string): Promise<void> {
  const row = await db.appSettings.where('key').equals(`${SIMULATION_PREFIX}${id}`).first()
  if (!row) throw new Error('Academic simulation no longer exists')
  await db.appSettings.delete(row.id)
}

export function calculateAcademicGoalProgress(
  goal: AcademicGoal,
  currentValue: number,
): AcademicGoalProgress {
  validateAcademicGoal(goal)
  requireNumber(currentValue, 'Current academic value', 0, 10000)
  if (goal.type === 'clear_backlogs') {
    const baseline = goal.baselineBacklogs ?? 0
    return {
      progressPercent: baseline === 0 ? 100 : Math.round(Math.min(1, Math.max(0, (baseline - currentValue) / baseline)) * 100),
      remaining: Math.max(0, currentValue - goal.targetValue),
      complete: currentValue <= goal.targetValue,
    }
  }

  return {
    progressPercent: goal.targetValue === 0
      ? 100
      : Math.round(Math.min(1, Math.max(0, currentValue / goal.targetValue)) * 100),
    remaining: Math.max(0, goal.targetValue - currentValue),
    complete: currentValue >= goal.targetValue,
  }
}

export function calculateCurrentBacklogCount(attempts: StudentExamAttempt[]): number | null {
  const latestCompletedBySubject = new Map<string, StudentExamAttempt>()
  for (const attempt of attempts) {
    if (attempt.resultStatus === 'pending') continue
    const previous = latestCompletedBySubject.get(attempt.subjectId)
    if (!previous || attempt.attemptNumber > previous.attemptNumber) {
      latestCompletedBySubject.set(attempt.subjectId, attempt)
    }
  }
  if (!latestCompletedBySubject.size) return null
  return [...latestCompletedBySubject.values()].filter((attempt) => attempt.resultStatus === 'failed').length
}
