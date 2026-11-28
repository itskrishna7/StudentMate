import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  calculateAcademicGoalProgress,
  calculateCurrentBacklogCount,
  deleteAcademicGoal,
  listAcademicGoals,
  listStudentExamAttempts,
  recordStudentExamAttempt,
  saveAcademicGoal,
  type AcademicGoal,
  type AcademicGoalType,
  type ExaminationAttemptStatus,
  type ExaminationAttemptType,
  type StudentExamAttempt,
} from '../data/academicHistory'
import { listSubjects } from '../data/academicRepositories'
import { getAcademicPerformanceData } from '../data/academicPerformanceRepository'
import type { Subject } from '../data/models'
import { createId } from '../data/settings'
import AcademicSimulationPanel from './AcademicSimulationPanel'

interface HistoryState {
  attempts: StudentExamAttempt[]
  goals: AcademicGoal[]
  subjects: Subject[]
  currentCGPA: number | null
  latestSGPA: number | null
}

const EMPTY_STATE: HistoryState = {
  attempts: [],
  goals: [],
  subjects: [],
  currentCGPA: null,
  latestSGPA: null,
}

const goalTypes: Array<{ value: AcademicGoalType; label: string }> = [
  { value: 'sgpa', label: 'Semester SGPA' },
  { value: 'cgpa', label: 'Overall CGPA' },
  { value: 'clear_backlogs', label: 'Clear backlogs' },
  { value: 'subject_percentage', label: 'Subject percentage' },
  { value: 'subject_grade_point', label: 'Subject grade point' },
]

function currentValueForGoal(goal: AcademicGoal, state: HistoryState): number | null {
  if (goal.type === 'cgpa') return state.currentCGPA
  if (goal.type === 'sgpa') return state.latestSGPA
  if (goal.type === 'clear_backlogs') return calculateCurrentBacklogCount(state.attempts)
  const latest = state.attempts
    .filter((attempt) => attempt.subjectId === goal.subjectId && attempt.resultStatus !== 'pending')
    .sort((a, b) => b.attemptNumber - a.attemptNumber)[0]
  if (!latest) return null
  if (goal.type === 'subject_percentage') {
    return latest.marksObtained === undefined || !latest.maximumMarks
      ? null
      : (latest.marksObtained / latest.maximumMarks) * 100
  }
  return latest.gradePoint ?? null
}

function isSubjectGoal(type: AcademicGoalType): boolean {
  return type === 'subject_percentage' || type === 'subject_grade_point'
}

export default function AcademicHistoryPanel() {
  const [state, setState] = useState<HistoryState>(EMPTY_STATE)
  const [subjectId, setSubjectId] = useState('')
  const [semesterNumber, setSemesterNumber] = useState('1')
  const [attemptType, setAttemptType] = useState<ExaminationAttemptType>('regular')
  const [attemptStatus, setAttemptStatus] = useState<ExaminationAttemptStatus>('passed')
  const [marksObtained, setMarksObtained] = useState('')
  const [maximumMarks, setMaximumMarks] = useState('')
  const [grade, setGrade] = useState('')
  const [gradePoint, setGradePoint] = useState('')
  const [credits, setCredits] = useState('')
  const [examDate, setExamDate] = useState('')
  const [goalName, setGoalName] = useState('')
  const [goalType, setGoalType] = useState<AcademicGoalType>('cgpa')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalSubjectId, setGoalSubjectId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  const refresh = async () => {
    const [attempts, goals, subjects, performance] = await Promise.all([
      listStudentExamAttempts(),
      listAcademicGoals(),
      listSubjects(),
      getAcademicPerformanceData(),
    ])
    setState({
      attempts,
      goals,
      subjects,
      currentCGPA: performance.cgpa,
      latestSGPA: performance.latestSGPA,
    })
    if (!subjectId && subjects[0]) {
      setSubjectId(subjects[0].id)
      setCredits(String(subjects[0].credits))
    }
  }

  useEffect(() => {
    let active = true
    void Promise.all([
      listStudentExamAttempts(),
      listAcademicGoals(),
      listSubjects(),
      getAcademicPerformanceData(),
    ]).then(([attempts, goals, subjects, performance]) => {
      if (!active) return
      setState({
        attempts,
        goals,
        subjects,
        currentCGPA: performance.cgpa,
        latestSGPA: performance.latestSGPA,
      })
      if (subjects[0]) {
        setSubjectId(subjects[0].id)
        setCredits(String(subjects[0].credits))
      }
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load academic history')
    })
    return () => { active = false }
  }, [])

  const subjectsById = useMemo(() => new Map(state.subjects.map((subject) => [subject.id, subject])), [state.subjects])
  const selectedSubject = subjectsById.get(subjectId)
  const backlogCount = calculateCurrentBacklogCount(state.attempts)

  const run = async (action: () => Promise<void>, successMessage: string) => {
    setError('')
    setNotice('')
    setSaving(true)
    try {
      await action()
      await refresh()
      setNotice(successMessage)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save academic history')
    } finally {
      setSaving(false)
    }
  }

  const submitAttempt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedSubject) {
      setError('Add a subject in Academics before recording an examination attempt.')
      return
    }
    const marks = marksObtained.trim() ? Number(marksObtained) : undefined
    const maximum = maximumMarks.trim() ? Number(maximumMarks) : undefined
    const point = gradePoint.trim() ? Number(gradePoint) : undefined
    const semester = Number(semesterNumber)
    const subjectCredits = credits.trim() ? Number(credits) : selectedSubject.credits
    void run(async () => {
      await recordStudentExamAttempt({
        subjectId,
        semesterNumber: semester,
        type: attemptType,
        resultStatus: attemptStatus,
        credits: subjectCredits,
        ...(examDate ? { examDate } : {}),
        ...(marks !== undefined ? { marksObtained: marks } : {}),
        ...(maximum !== undefined ? { maximumMarks: maximum } : {}),
        ...(grade.trim() ? { grade: grade.trim() } : {}),
        ...(point !== undefined ? { gradePoint: point } : {}),
      })
      setMarksObtained('')
      setMaximumMarks('')
      setGrade('')
      setGradePoint('')
      setExamDate('')
    }, 'Examination attempt recorded.')
  }

  const submitGoal = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const baselineBacklogs = goalType === 'clear_backlogs' ? backlogCount : null
    if (goalType === 'clear_backlogs' && baselineBacklogs === null) {
      setError('Record a completed subject result before setting a backlog goal.')
      return
    }
    const targetValue = Number(goalTarget)
    const goalSubject = isSubjectGoal(goalType) ? goalSubjectId : undefined
    void run(async () => {
      await saveAcademicGoal({
        id: createId(),
        name: goalName.trim(),
        type: goalType,
        targetValue,
        ...(goalSubject ? { subjectId: goalSubject } : {}),
        ...(baselineBacklogs !== null ? { baselineBacklogs } : {}),
      })
      setGoalName('')
      setGoalTarget('')
    }, 'Academic goal saved.')
  }

  const removeGoal = (goal: AcademicGoal) => {
    void run(() => deleteAcademicGoal(goal.id), 'Academic goal deleted.')
  }

  const latestAttempts = useMemo(() => {
    const latestBySubject = new Map<string, StudentExamAttempt>()
    for (const attempt of state.attempts) {
      const previous = latestBySubject.get(attempt.subjectId)
      if (!previous || attempt.attemptNumber > previous.attemptNumber) latestBySubject.set(attempt.subjectId, attempt)
    }
    return [...latestBySubject.values()]
  }, [state.attempts])

  return (
    <section className="editor-card academic-history-panel">
      <div className="section-heading">
        <div><h2>Exam history &amp; goals</h2><p>Keep subject attempts, backlogs and targets on this device.</p></div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      <div className="academic-history-summary">
        <article><span>Current backlogs</span><strong>{backlogCount ?? '—'}</strong><small>{backlogCount === null ? 'Record a completed result to establish a baseline.' : 'Based on the latest completed result for each subject.'}</small></article>
        <article><span>Exam attempts</span><strong>{state.attempts.length}</strong><small>Regular, supplementary and improvement results.</small></article>
      </div>

      <form className="academic-history-form" onSubmit={submitAttempt}>
        <h3>Record an examination attempt</h3>
        {state.subjects.length === 0 ? <p className="academic-performance-empty">Add a subject in Academics before recording results.</p> : (
          <div className="form-grid academic-history-grid">
            <label>Subject
              <select aria-label="Attempt subject" value={subjectId} onChange={(event) => {
                const nextSubject = subjectsById.get(event.target.value)
                setSubjectId(event.target.value)
                if (nextSubject) setCredits(String(nextSubject.credits))
              }}>
                {state.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}{subject.code ? ` (${subject.code})` : ''}</option>)}
              </select>
            </label>
            <label>Semester
              <input aria-label="Attempt semester" type="number" min="1" max="8" step="1" required value={semesterNumber} onChange={(event) => setSemesterNumber(event.target.value)} />
            </label>
            <label>Attempt type
              <select aria-label="Attempt type" value={attemptType} onChange={(event) => setAttemptType(event.target.value as ExaminationAttemptType)}>
                <option value="regular">Regular</option>
                <option value="supplementary">Supplementary</option>
                <option value="revaluation">Revaluation</option>
                <option value="grade_improvement">Grade improvement</option>
              </select>
            </label>
            <label>Result status
              <select aria-label="Attempt result status" value={attemptStatus} onChange={(event) => setAttemptStatus(event.target.value as ExaminationAttemptStatus)}>
                <option value="passed">Passed</option>
                <option value="failed">Failed / backlog</option>
                <option value="pending">Pending</option>
              </select>
            </label>
            <label>Marks obtained
              <input aria-label="Attempt marks obtained" type="number" min="0" step="any" value={marksObtained} onChange={(event) => setMarksObtained(event.target.value)} />
            </label>
            <label>Maximum marks
              <input aria-label="Attempt maximum marks" type="number" min="0.01" step="any" value={maximumMarks} onChange={(event) => setMaximumMarks(event.target.value)} />
            </label>
            <label>Official grade
              <input aria-label="Attempt grade" type="text" value={grade} onChange={(event) => setGrade(event.target.value)} />
            </label>
            <label>Official grade points
              <input aria-label="Attempt grade points" type="number" min="0" step="any" value={gradePoint} onChange={(event) => setGradePoint(event.target.value)} />
            </label>
            <label>Credits
              <input aria-label="Attempt credits" type="number" min="0" max="30" step="any" value={credits} onChange={(event) => setCredits(event.target.value)} />
            </label>
            <label>Exam date
              <input aria-label="Attempt exam date" type="date" value={examDate} onChange={(event) => setExamDate(event.target.value)} />
            </label>
          </div>
        )}
        <p className="academic-performance-note">Enter the grade and grade points shown by your institution. No marking or repeat-attempt rule is assumed.</p>
        <button className="primary-button academic-performance-submit" type="submit" disabled={saving || state.subjects.length === 0}>Record attempt</button>
      </form>

      <div className="academic-history-attempts">
        <h3>Latest result by subject</h3>
        {latestAttempts.length ? (
          <div className="academic-performance-table-wrap">
            <table className="academic-performance-table">
              <thead><tr><th>Subject</th><th>Attempt</th><th>Semester</th><th>Result</th><th>Marks</th><th>Grade</th></tr></thead>
              <tbody>{latestAttempts.map((attempt) => (
                <tr key={attempt.id}>
                  <th scope="row">{subjectsById.get(attempt.subjectId)?.name ?? 'Archived subject'}</th>
                  <td>{attempt.type.replaceAll('_', ' ')} #{attempt.attemptNumber}</td>
                  <td>{attempt.semesterNumber}</td>
                  <td>{attempt.resultStatus}</td>
                  <td>{attempt.marksObtained === undefined || attempt.maximumMarks === undefined ? '—' : `${attempt.marksObtained} / ${attempt.maximumMarks}`}</td>
                  <td>{attempt.grade ?? '—'}{attempt.gradePoint === undefined ? '' : ` · ${attempt.gradePoint} points`}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="academic-performance-empty">No exam attempts recorded yet.</p>}
      </div>

      <form className="academic-history-form" onSubmit={submitGoal}>
        <h3>Set an academic goal</h3>
        <div className="form-grid academic-history-grid">
          <label>Goal name<input aria-label="Goal name" required value={goalName} onChange={(event) => setGoalName(event.target.value)} /></label>
          <label>Goal type
            <select aria-label="Goal type" value={goalType} onChange={(event) => setGoalType(event.target.value as AcademicGoalType)}>
              {goalTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {isSubjectGoal(goalType) && <label>Subject
            <select aria-label="Goal subject" required value={goalSubjectId} onChange={(event) => setGoalSubjectId(event.target.value)}>
              <option value="">Select a subject</option>
              {state.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
            </select>
          </label>}
          <label>{goalType === 'clear_backlogs' ? 'Backlog target' : 'Target value'}
            <input aria-label="Goal target value" required type="number" min="0" step="any" value={goalTarget} onChange={(event) => setGoalTarget(event.target.value)} />
          </label>
        </div>
        <button className="secondary-button" type="submit" disabled={saving}>Save goal</button>
      </form>

      <div className="academic-history-goals">
        <h3>Goal progress</h3>
        {state.goals.length ? state.goals.map((goal) => {
          const currentValue = currentValueForGoal(goal, state)
          const progress = currentValue === null ? null : calculateAcademicGoalProgress(goal, currentValue)
          return (
            <article className="academic-history-goal" key={goal.id}>
              <div>
                <strong>{goal.name}</strong>
                <span>{currentValue === null
                  ? 'Waiting for a completed result'
                  : progress?.complete
                    ? 'Goal reached'
                    : `${currentValue.toFixed(2)} current · ${progress?.remaining.toFixed(2)} to go`}</span>
                {progress && <div className="academic-performance-progress"><span style={{ width: `${progress.progressPercent}%` }} /></div>}
              </div>
              <button className="secondary-button danger" type="button" disabled={saving} onClick={() => removeGoal(goal)}>Delete</button>
            </article>
          )
        }) : <p className="academic-performance-empty">Set a goal to track progress against your recorded academic results.</p>}
      </div>
      <AcademicSimulationPanel attempts={state.attempts} subjects={state.subjects} />
    </section>
  )
}
