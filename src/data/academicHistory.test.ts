import { afterEach, describe, expect, it } from 'vitest'
import { db } from './database'
import {
  calculateAcademicGoalProgress,
  calculateCurrentBacklogCount,
  deleteAcademicGoal,
  deleteAcademicSimulation,
  listAcademicGoals,
  listSavedAcademicSimulations,
  listStudentExamAttempts,
  recordStudentExamAttempt,
  saveAcademicGoal,
  saveAcademicSimulation,
  validateAcademicHistorySetting,
} from './academicHistory'
import { createId, nowIso } from './settings'

afterEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
  })
})

async function addSubject(id = 'subject-1') {
  await db.subjects.add({
    id,
    semesterId: 'semester-1',
    name: 'Mathematics',
    code: 'MA101',
    facultyName: '',
    credits: 4,
    kind: 'theory',
    attendanceTarget: 75,
    color: '#4f46e5',
    archived: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  })
}

describe('local academic history', () => {
  it('appends immutable attempts with a sequential number per subject', async () => {
    await addSubject()
    const first = await recordStudentExamAttempt({
      subjectId: 'subject-1',
      semesterNumber: 1,
      type: 'regular',
      resultStatus: 'failed',
      marksObtained: 38,
      maximumMarks: 100,
      grade: 'F',
      gradePoint: 0,
      credits: 4,
    })
    const second = await recordStudentExamAttempt({
      subjectId: 'subject-1',
      semesterNumber: 2,
      type: 'supplementary',
      resultStatus: 'passed',
      marksObtained: 68,
      maximumMarks: 100,
      grade: 'B',
      gradePoint: 8,
      credits: 4,
    })

    expect(first.attemptNumber).toBe(1)
    expect(second.attemptNumber).toBe(2)
    expect(await listStudentExamAttempts()).toEqual([first, second])
  })

  it('rejects invalid attempts and unknown subjects without writing data', async () => {
    await expect(recordStudentExamAttempt({
      subjectId: 'missing',
      semesterNumber: 1,
      type: 'regular',
      resultStatus: 'passed',
      marksObtained: 101,
      maximumMarks: 100,
      grade: 'A',
      gradePoint: 9,
      credits: 4,
    })).rejects.toThrow('Attempt subject no longer exists')
    await addSubject()
    await expect(recordStudentExamAttempt({
      subjectId: 'subject-1',
      semesterNumber: 1,
      type: 'regular',
      resultStatus: 'failed',
      marksObtained: 101,
      maximumMarks: 100,
      grade: 'F',
      gradePoint: 0,
      credits: 4,
    })).rejects.toThrow('Attempt marks cannot exceed maximum marks')
    expect(await listStudentExamAttempts()).toEqual([])
  })

  it('stores, updates, and evaluates goals from actual values', async () => {
    const id = createId()
    const goal = await saveAcademicGoal({
      id,
      name: 'Clear all backlogs',
      type: 'clear_backlogs',
      targetValue: 0,
      baselineBacklogs: 4,
    })

    expect(calculateAcademicGoalProgress(goal, 2)).toEqual({
      progressPercent: 50,
      remaining: 2,
      complete: false,
    })
    expect(calculateAcademicGoalProgress(goal, 0).complete).toBe(true)
    await saveAcademicGoal({ ...goal, name: 'Clear remaining backlogs' })
    expect((await listAcademicGoals())[0]?.name).toBe('Clear remaining backlogs')
    await deleteAcademicGoal(id)
    expect(await listAcademicGoals()).toEqual([])
    await expect(saveAcademicGoal({
      id: createId(),
      name: 'Clear more backlogs than recorded',
      type: 'clear_backlogs',
      targetValue: 5,
      baselineBacklogs: 4,
    })).rejects.toThrow('Backlog target cannot exceed the starting backlog count')
    await expect(saveAcademicGoal({
      id: createId(),
      name: 'Unbounded percentage',
      type: 'subject_percentage',
      subjectId: 'subject-1',
      targetValue: 101,
    })).rejects.toThrow('Subject percentage goal must be between 0 and 100')
  })

  it('keeps pending resits from hiding a backlog and treats unknown history as unavailable', () => {
    const attempt = {
      id: 'attempt',
      subjectId: 'subject-1',
      semesterNumber: 1,
      attemptNumber: 1,
      type: 'regular' as const,
      resultStatus: 'failed' as const,
      marksObtained: 35,
      maximumMarks: 100,
      grade: 'F',
      gradePoint: 0,
      credits: 4,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    expect(calculateCurrentBacklogCount([])).toBeNull()
    expect(calculateCurrentBacklogCount([
      attempt,
      { ...attempt, id: 'resit', attemptNumber: 2, resultStatus: 'pending' },
    ])).toBe(1)
    expect(calculateCurrentBacklogCount([
      attempt,
      { ...attempt, id: 'resit', attemptNumber: 2, resultStatus: 'passed' },
    ])).toBe(0)
  })

  it('saves and renames simulations separately from actual academic records', async () => {
    const simulation = await saveAcademicSimulation({
      id: createId(),
      name: 'Improve mathematics',
      subjectGradePoints: { 'subject-1': 9 },
    })
    await saveAcademicSimulation({ ...simulation, name: 'A grade scenario' })
    expect(await listSavedAcademicSimulations()).toMatchObject([
      { id: simulation.id, name: 'A grade scenario', subjectGradePoints: { 'subject-1': 9 } },
    ])
    await deleteAcademicSimulation(simulation.id)
    expect(await listSavedAcademicSimulations()).toEqual([])
  })

  it('validates new academic history values in backup settings', () => {
    const valid = {
      id: 'attempt',
      subjectId: 'subject-1',
      semesterNumber: 1,
      attemptNumber: 1,
      type: 'regular',
      resultStatus: 'passed',
      marksObtained: 85,
      maximumMarks: 100,
      grade: 'A',
      gradePoint: 9,
      credits: 4,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    expect(() => validateAcademicHistorySetting('academicHistory.attempt.attempt', JSON.stringify(valid))).not.toThrow()
    expect(() => validateAcademicHistorySetting('academicHistory.attempt.bad', JSON.stringify({
      ...valid,
      marksObtained: 110,
    }))).toThrow('Attempt marks cannot exceed maximum marks')
  })
})
