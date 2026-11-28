import { describe, expect, it } from 'vitest'
import type { Assessment, Mark } from './models'
import {
  calculateRequiredSubjectGradePoint,
  calculateRequiredUniversityAssessmentMark,
  calculateUniversityCGPA,
  calculateUniversitySGPA,
  calculateUniversitySubjectResult,
  calculateUniversityWhatIfResult,
  createInitialUniversityConfiguration,
  simulateUniversityGradeImprovement,
  validateUniversityConfiguration,
  type UniversityGradingConfiguration,
} from './universityGrading'
import { parseUniversityConfigurationImport } from './universityGradingRepository'

function configuration(): UniversityGradingConfiguration {
  const config = createInitialUniversityConfiguration({
    id: 'cfg',
    name: 'Student-editable initial profile',
    universityName: 'Example University',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  config.gradeBoundaries = [
    { minPercentage: 90, gradePoint: 10, label: 'A+', pass: true },
    { minPercentage: 80, gradePoint: 9, label: 'A', pass: true },
    { minPercentage: 70, gradePoint: 8, label: 'B', pass: true },
    { minPercentage: 0, gradePoint: 0, label: 'F', pass: false },
  ]
  config.components = config.components.map((component) => {
    if (component.id === 'internal') return { ...component, maximumMarks: 100 }
    return component
  })
  return config
}

function assessment(id: string, category: string, maxMarks: number): Assessment {
  return {
    id,
    subjectId: 'subject',
    name: id,
    type: 'other',
    category,
    maxMarks,
    weight: 0,
    createdAt: '',
    updatedAt: '',
  }
}

function mark(id: string, assessmentId: string, marksObtained: number): Mark {
  return {
    id,
    assessmentId,
    subjectId: 'subject',
    marksObtained,
    enteredAt: '',
    createdAt: '',
    updatedAt: '',
  }
}

describe('university grading engine', () => {
  it('creates an editable initial profile without inventing assignment or practical weights', () => {
    const config = createInitialUniversityConfiguration({
      id: 'initial',
      name: 'Editable initial pattern',
      universityName: 'Example University',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(config.verificationStatus).toBe('unverified')
    expect(config.components.find((component) => component.id === 'internal')).toMatchObject({
      examCount: 3,
      selection: 'best_of',
      bestOfCount: 2,
      weightage: 50,
    })
    expect(config.components.find((component) => component.id === 'semester-end')).toMatchObject({
      maximumMarks: 100,
      weightage: 50,
    })
    expect(config.components.find((component) => component.id === 'assignments')?.weightage).toBeUndefined()
    expect(config.components.find((component) => component.id === 'practical')?.weightage).toBeUndefined()
    expect(config.gradeBoundaries).toEqual([])
    expect(() => validateUniversityConfiguration(config)).toThrow('Add at least one grade boundary')
  })

  it('selects and averages the best two of three internal exams and converts external marks', () => {
    const config = configuration()
    const assessments = [
      assessment('i1', 'internal', 100),
      assessment('i2', 'internal', 100),
      assessment('i3', 'internal', 100),
      assessment('e1', 'external', 100),
    ]
    const result = calculateUniversitySubjectResult(config, assessments, [
      mark('m1', 'i1', 60),
      mark('m2', 'i2', 80),
      mark('m3', 'i3', 90),
      mark('m4', 'e1', 70),
    ], 4)

    expect(result).toMatchObject({
      complete: true,
      finalMarks: 77.5,
      percentage: 77.5,
      grade: { label: 'B', gradePoint: 8 },
      creditPoints: 32,
    })
    expect(result.components.find((component) => component.componentId === 'internal')).toMatchObject({
      selectedMarks: 170,
      selectedMaximumMarks: 200,
      contribution: 42.5,
    })
    expect(result.components.find((component) => component.componentId === 'semester-end')).toMatchObject({
      contribution: 35,
    })
  })

  it('averages exam percentages rather than weighting unequal maximum marks', () => {
    const config = configuration()
    config.components = config.components.map((component) => {
      if (component.id !== 'internal') return component
      const averageComponent = { ...component, examCount: 2, selection: 'average' as const }
      delete averageComponent.bestOfCount
      delete averageComponent.maximumMarks
      return averageComponent
    })
    const result = calculateUniversitySubjectResult(config, [
      assessment('i1', 'internal', 10),
      assessment('i2', 'internal', 100),
      assessment('e1', 'external', 100),
    ], [
      mark('m1', 'i1', 10),
      mark('m2', 'i2', 0),
      mark('m3', 'e1', 70),
    ], 4)

    expect(result.percentage).toBe(60)
    expect(result.components.find((component) => component.componentId === 'internal')?.contribution).toBe(25)
  })

  it('does not calculate a final result when required component marks are incomplete', () => {
    const config = configuration()
    const result = calculateUniversitySubjectResult(config, [
      assessment('i1', 'internal', 100),
      assessment('e1', 'external', 100),
    ], [mark('m1', 'i1', 90), mark('m2', 'e1', 75)], 3)

    expect(result.complete).toBe(false)
    expect(result.finalMarks).toBeNull()
    expect(result.errors.join(' ')).toContain('needs 3 entered result(s)')
  })

  it('calculates what-if marks without mutating saved marks', () => {
    const config = configuration()
    const assessments = [
      assessment('i1', 'internal', 100),
      assessment('i2', 'internal', 100),
      assessment('i3', 'internal', 100),
      assessment('e1', 'external', 100),
    ]
    const marks = [
      mark('m1', 'i1', 60),
      mark('m2', 'i2', 80),
      mark('m3', 'i3', 90),
      mark('m4', 'e1', 70),
    ]
    const result = calculateUniversityWhatIfResult(config, assessments, marks, 4, { e1: 100 })
    expect(result.percentage).toBe(92.5)
    expect(marks.find((item) => item.assessmentId === 'e1')?.marksObtained).toBe(70)
  })

  it('finds the minimum examination marks needed for a configured subject target', () => {
    const config = configuration()
    const assessments = [
      assessment('i1', 'internal', 100),
      assessment('i2', 'internal', 100),
      assessment('i3', 'internal', 100),
      assessment('e1', 'external', 100),
    ]
    const marks = [
      mark('m1', 'i1', 60),
      mark('m2', 'i2', 80),
      mark('m3', 'i3', 90),
    ]
    expect(calculateRequiredUniversityAssessmentMark(
      config,
      assessments,
      marks,
      4,
      'e1',
      80,
    )).toMatchObject({ complete: true, possible: true, requiredMarks: 75, assessmentMaximum: 100 })
    expect(marks).toHaveLength(3)
  })

  it('keeps a completed result for a failed subject and assigns its failing grade', () => {
    const config = configuration()
    const internal = config.components.find((component) => component.id === 'internal')!
    const updated = {
      ...config,
      components: config.components.map((component) =>
        component.id === internal.id ? { ...component, minimumPassingMarks: 50 } : component,
      ),
    }
    const result = calculateUniversitySubjectResult(updated, [
      assessment('i1', 'internal', 100),
      assessment('i2', 'internal', 100),
      assessment('i3', 'internal', 100),
      assessment('e1', 'external', 100),
    ], [
      mark('m1', 'i1', 10),
      mark('m2', 'i2', 20),
      mark('m3', 'i3', 25),
      mark('m4', 'e1', 80),
    ], 3)
    expect(result.complete).toBe(true)
    expect(result.grade?.label).toBe('F')
    expect(result.gradePoint).toBe(0)
  })

  it('supports simple and credit-weighted SGPA while excluding audit and non-credit courses', () => {
    const subjects = [
      { credits: 4, gradePoint: 9 },
      { credits: 2, gradePoint: 6 },
      { credits: 5, gradePoint: 10, creditCategory: 'audit' as const },
      { credits: 0, gradePoint: 10, creditCategory: 'mandatory_non_credit' as const },
    ]
    expect(calculateUniversitySGPA(subjects, 'credit_weighted', 2)).toBe(8)
    expect(calculateUniversitySGPA(subjects, 'simple', 2)).toBe(7.5)
    expect(calculateUniversitySGPA([{ credits: 0, gradePoint: 10 }], 'credit_weighted', 2)).toBeNull()
  })

  it('handles repeated subject attempts using configured all, latest, and best rules', () => {
    const attempts = [
      { subjectKey: 'CS101', semesterNumber: 1, credits: 4, gradePoint: 5, passed: false, updatedAt: '2025-01-01' },
      { subjectKey: 'CS101', semesterNumber: 2, credits: 4, gradePoint: 8, passed: true, updatedAt: '2025-08-01' },
      { subjectKey: 'MA101', semesterNumber: 1, credits: 3, gradePoint: 7, passed: true, updatedAt: '2025-02-01' },
    ]
    expect(calculateUniversityCGPA(attempts, { ...configuration(), repeatedSubjectRule: 'all_attempts' })).toBe(6.64)
    expect(calculateUniversityCGPA(attempts, { ...configuration(), repeatedSubjectRule: 'latest_attempt' })).toBe(7.57)
    expect(calculateUniversityCGPA(attempts, { ...configuration(), repeatedSubjectRule: 'best_attempt' })).toBe(7.57)
  })

  it('simulates a multi-subject grade improvement without mutating attempts', () => {
    const config = configuration()
    const attempts = [
      { subjectKey: 'MA101', semesterNumber: 1, credits: 4, gradePoint: 6, passed: true, updatedAt: '2025-01-01T00:00:00.000Z' },
      { subjectKey: 'CS101', semesterNumber: 1, credits: 3, gradePoint: 8, passed: true, updatedAt: '2025-01-01T00:00:00.000Z' },
    ]
    const result = simulateUniversityGradeImprovement(attempts, { MA101: 10, CS101: 9 }, config)
    expect(result).toMatchObject({
      beforeCGPA: 6.86,
      afterCGPA: 9.57,
      cgpaChange: 2.71,
      subjects: [
        { subjectKey: 'MA101', previousGradePoint: 6, simulatedGradePoint: 10, weightedGradePointChange: 16 },
        { subjectKey: 'CS101', previousGradePoint: 8, simulatedGradePoint: 9, weightedGradePointChange: 3 },
      ],
    })
    expect(attempts).toHaveLength(2)
    expect(attempts[0]?.gradePoint).toBe(6)
  })

  it('reports the grade point needed for a target SGPA and marks impossible goals', () => {
    expect(calculateRequiredSubjectGradePoint(
      [{ credits: 4, gradePoint: 8 }],
      4,
      9,
      'credit_weighted',
      10,
      2,
    )).toEqual({ requiredGradePoint: 10, maximumPossibleSGPA: 9, possible: true })
    expect(calculateRequiredSubjectGradePoint(
      [{ credits: 4, gradePoint: 6 }],
      2,
      9,
      'credit_weighted',
      10,
      2,
    ).possible).toBe(false)
    expect(calculateRequiredSubjectGradePoint(
      [{ credits: 4, gradePoint: 10 }],
      1,
      8,
      'simple',
      10,
      2,
    )).toEqual({ requiredGradePoint: 6, maximumPossibleSGPA: 10, possible: true })
    expect(calculateRequiredSubjectGradePoint(
      [{ credits: 4, gradePoint: 10 }],
      1,
      4,
      'simple',
      10,
      2,
    )).toEqual({ requiredGradePoint: 0, maximumPossibleSGPA: 10, possible: true })
  })

  it('rejects invalid marks, weights, and unsupported imported configurations', () => {
    const config = configuration()
    const invalidMarks = calculateUniversitySubjectResult(config, [
      assessment('i1', 'internal', 10),
    ], [mark('m1', 'i1', 11)], 3)
    expect(invalidMarks.complete).toBe(false)
    expect(invalidMarks.errors.join(' ')).toContain('outside its maximum')
    expect(() => validateUniversityConfiguration({
      ...config,
      components: config.components.map((component, index) =>
        index === 0 ? { ...component, weightage: 101 } : component,
      ),
    })).toThrow('weightage must be between 0 and 100')
    expect(() => parseUniversityConfigurationImport(JSON.stringify({
      format: 'studentmate-university-grading',
      version: 99,
      configuration: config,
    }))).toThrow('Unsupported configuration file version')
  })
})
