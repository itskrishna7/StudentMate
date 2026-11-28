import { afterEach, describe, expect, it } from 'vitest'
import { db } from './database'
import { loadDashboardData } from './dashboard'
import { saveSubjectMarkingScheme } from './markingSchemes'
import { assignUniversityConfigurationToSubject, saveUniversityGradingConfiguration } from './universityGradingRepository'
import { createInitialUniversityConfiguration } from './universityGrading'

afterEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
  })
})

describe('dashboard aggregation', () => {
  it('handles an empty database gracefully', async () => {
    const dashboard = await loadDashboardData(new Date('2026-11-25T12:00:00'))
    expect(dashboard.currentSemester).toBeNull()
    expect(dashboard.activeSubjectCount).toBe(0)
    expect(dashboard.overallAttendance).toBe(0)
    expect(dashboard.todayLectures).toEqual([])
  })

  it('aggregates current semester subjects and different targets', async () => {
    await db.semesters.add({
      id: 'semester-1',
      name: 'Semester 1',
      startDate: '2026-07-01',
      endDate: '2026-12-31',
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    })
    await db.subjects.bulkAdd([
      {
        id: 'subject-a',
        semesterId: 'semester-1',
        name: 'Data Structures',
        code: 'DS',
        facultyName: '',
        credits: 4,
        kind: 'theory',
        attendanceTarget: 75,
        color: '#4f46e5',
        archived: false,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'subject-b',
        semesterId: 'semester-1',
        name: 'Physics',
        code: 'PHY',
        facultyName: '',
        credits: 3,
        kind: 'theory',
        attendanceTarget: 85,
        color: '#059669',
        archived: false,
        createdAt: '',
        updatedAt: '',
      },
    ])
    await db.classSessions.bulkAdd([
      {
        id: 'session-a',
        date: '2026-11-24',
        timetableRuleId: 'rule-a',
        subjectId: 'subject-a',
        status: 'conducted',
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'session-b',
        date: '2026-11-24',
        timetableRuleId: 'rule-b',
        subjectId: 'subject-b',
        status: 'teacher_absent',
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
    ])
    await db.attendanceRecords.add({
      id: 'record-a',
      sessionId: 'session-a',
      subjectId: 'subject-a',
      status: 'present',
      recordedAt: '2026-11-24T10:00:00.000Z',
      createdAt: '',
      updatedAt: '',
    })

    const dashboard = await loadDashboardData(new Date('2026-11-25T12:00:00'))
    expect(dashboard.currentSemester?.name).toBe('Semester 1')
    expect(dashboard.activeSubjectCount).toBe(2)
    expect(dashboard.overallAttendance).toBe(100)
    expect(dashboard.subjectAttendance.find((item) => item.subjectId === 'subject-b')?.conducted).toBe(0)
  })

  it('finds today lectures, upcoming exams, and missed-target subjects', async () => {
    await db.subjects.add({
      id: 'subject-a',
      semesterId: 'semester-1',
      name: 'Algorithms',
      code: 'ALG',
      facultyName: '',
      credits: 4,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: '',
      updatedAt: '',
    })
    await db.timetableRules.add({
      id: 'rule-a',
      subjectId: 'subject-a',
      weekday: 3,
      startTime: '09:00',
      endTime: '10:00',
      facultyName: '',
      room: 'A101',
      kind: 'lecture',
      recurring: true,
      startDate: '2026-07-01',
      active: true,
      createdAt: '',
      updatedAt: '',
    })
    await db.calendarEvents.add({
      id: 'exam-a',
      title: 'Data Structures Exam',
      type: 'exam',
      startDate: '2026-11-30',
      endDate: '2026-11-30',
      recurring: false,
      notes: '',
      createdAt: '',
      updatedAt: '',
    })
    await db.classSessions.bulkAdd([
      { id: 'present', date: '2026-11-01', timetableRuleId: 'old', subjectId: 'subject-a', status: 'conducted', notes: '', createdAt: '', updatedAt: '' },
      { id: 'absent', date: '2026-11-02', timetableRuleId: 'old', subjectId: 'subject-a', status: 'conducted', notes: '', createdAt: '', updatedAt: '' },
    ])
    await db.attendanceRecords.bulkAdd([
      { id: 'present-record', sessionId: 'present', subjectId: 'subject-a', status: 'present', recordedAt: '2026-11-01T10:00:00.000Z', createdAt: '', updatedAt: '' },
      { id: 'absent-record', sessionId: 'absent', subjectId: 'subject-a', status: 'absent', recordedAt: '2026-11-02T10:00:00.000Z', createdAt: '', updatedAt: '' },
    ])

    const dashboard = await loadDashboardData(new Date('2026-11-25T12:00:00'))
    expect(dashboard.todayLectures).toHaveLength(1)
    expect(dashboard.upcomingExaminations[0]?.title).toBe('Data Structures Exam')
    expect(dashboard.belowTargetSubjects[0]?.subjectId).toBe('subject-a')
  })

  it('uses the subject marking scheme for dashboard percentages and SGPA', async () => {
    await db.semesters.add({
      id: 'semester-current',
      name: 'Current semester',
      startDate: '2026-07-01',
      endDate: '2026-12-31',
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    })
    await db.subjects.add({
      id: 'subject-marking-scheme',
      semesterId: 'semester-current',
      name: 'Configured subject',
      code: 'CFG',
      facultyName: '',
      credits: 4,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: '',
      updatedAt: '',
    })
    await db.assessments.bulkAdd([
      { id: 'internal-assessment', subjectId: 'subject-marking-scheme', name: 'Internal', type: 'other', category: 'internal', maxMarks: 10, weight: 0, createdAt: '', updatedAt: '' },
      { id: 'external-assessment', subjectId: 'subject-marking-scheme', name: 'External', type: 'other', category: 'external', maxMarks: 20, weight: 0, createdAt: '', updatedAt: '' },
    ])
    await db.marks.bulkAdd([
      { id: 'internal-mark', assessmentId: 'internal-assessment', subjectId: 'subject-marking-scheme', marksObtained: 8, enteredAt: '', createdAt: '', updatedAt: '' },
      { id: 'external-mark', assessmentId: 'external-assessment', subjectId: 'subject-marking-scheme', marksObtained: 15, enteredAt: '', createdAt: '', updatedAt: '' },
    ])
    await saveSubjectMarkingScheme('subject-marking-scheme', {
      calculationMethod: 'total',
      internalWeightage: 40,
      externalWeightage: 60,
      passingPercentage: 40,
      decimalPrecision: 2,
      boundaries: [
        { minPercentage: 70, gradePoint: 9, label: 'A', pass: true },
        { minPercentage: 0, gradePoint: 2, label: 'F', pass: false },
      ],
    })

    const dashboard = await loadDashboardData(new Date('2026-11-25T12:00:00'))
    expect(dashboard.marksSummary[0]?.percentage).toBe(77)
    expect(dashboard.currentSGPA).toBe(9)
  })

  it('uses an assigned university profile to calculate dashboard marks and SGPA', async () => {
    await db.semesters.add({
      id: 'semester-profile',
      name: 'Profile semester',
      startDate: '2026-07-01',
      endDate: '2026-12-31',
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    })
    await db.subjects.add({
      id: 'subject-profile',
      semesterId: 'semester-profile',
      name: 'Profile subject',
      code: 'PRO101',
      facultyName: '',
      credits: 3,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: '',
      updatedAt: '',
    })
    const config = createInitialUniversityConfiguration({
      id: 'profile-1',
      name: 'Editable rules',
      universityName: 'Example University',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    config.components = config.components.map((component) =>
      component.id === 'internal' ? { ...component, maximumMarks: 100 } : component,
    )
    config.gradeBoundaries = [
      { minPercentage: 80, gradePoint: 9, label: 'A', pass: true },
      { minPercentage: 0, gradePoint: 0, label: 'F', pass: false },
    ]
    const saved = await saveUniversityGradingConfiguration(config)
    await assignUniversityConfigurationToSubject('subject-profile', saved.id)
    await db.assessments.bulkAdd([
      { id: 'pro-i1', subjectId: 'subject-profile', name: 'I1', type: 'other', category: 'internal', maxMarks: 100, weight: 0, createdAt: '', updatedAt: '' },
      { id: 'pro-i2', subjectId: 'subject-profile', name: 'I2', type: 'other', category: 'internal', maxMarks: 100, weight: 0, createdAt: '', updatedAt: '' },
      { id: 'pro-i3', subjectId: 'subject-profile', name: 'I3', type: 'other', category: 'internal', maxMarks: 100, weight: 0, createdAt: '', updatedAt: '' },
      { id: 'pro-e1', subjectId: 'subject-profile', name: 'E1', type: 'other', category: 'external', maxMarks: 100, weight: 0, createdAt: '', updatedAt: '' },
    ])
    await db.marks.bulkAdd([
      { id: 'pro-m1', assessmentId: 'pro-i1', subjectId: 'subject-profile', marksObtained: 70, enteredAt: '', createdAt: '', updatedAt: '' },
      { id: 'pro-m2', assessmentId: 'pro-i2', subjectId: 'subject-profile', marksObtained: 80, enteredAt: '', createdAt: '', updatedAt: '' },
      { id: 'pro-m3', assessmentId: 'pro-i3', subjectId: 'subject-profile', marksObtained: 90, enteredAt: '', createdAt: '', updatedAt: '' },
      { id: 'pro-m4', assessmentId: 'pro-e1', subjectId: 'subject-profile', marksObtained: 80, enteredAt: '', createdAt: '', updatedAt: '' },
    ])

    const dashboard = await loadDashboardData(new Date('2026-11-25T12:00:00'))
    expect(dashboard.marksSummary[0]?.percentage).toBe(82.5)
    expect(dashboard.currentSGPA).toBe(9)
  })

  it('does not turn incomplete university results into zero marks or grades', async () => {
    await db.semesters.add({
      id: 'semester-incomplete',
      name: 'Incomplete profile semester',
      startDate: '2026-07-01',
      endDate: '2026-12-31',
      isCurrent: true,
      createdAt: '',
      updatedAt: '',
    })
    await db.subjects.add({
      id: 'subject-incomplete',
      semesterId: 'semester-incomplete',
      name: 'Incomplete profile subject',
      code: 'INC101',
      facultyName: '',
      credits: 3,
      kind: 'theory',
      attendanceTarget: 75,
      color: '#4f46e5',
      archived: false,
      createdAt: '',
      updatedAt: '',
    })
    const config = createInitialUniversityConfiguration({
      id: 'profile-incomplete',
      name: 'Incomplete rules',
      universityName: 'Example University',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    config.gradeBoundaries = [{ minPercentage: 0, gradePoint: 0, label: 'F', pass: false }]
    const saved = await saveUniversityGradingConfiguration(config)
    await assignUniversityConfigurationToSubject('subject-incomplete', saved.id)
    await db.assessments.add({
      id: 'incomplete-internal',
      subjectId: 'subject-incomplete',
      name: 'Internal 1',
      type: 'other',
      category: 'internal',
      maxMarks: 100,
      weight: 0,
      createdAt: '',
      updatedAt: '',
    })
    await db.marks.add({
      id: 'incomplete-mark',
      assessmentId: 'incomplete-internal',
      subjectId: 'subject-incomplete',
      marksObtained: 70,
      enteredAt: '',
      createdAt: '',
      updatedAt: '',
    })

    const dashboard = await loadDashboardData(new Date('2026-11-25T12:00:00'))
    expect(dashboard.marksSummary[0]?.percentage).toBeNull()
    expect(dashboard.currentSGPA).toBeNull()
  })
})
