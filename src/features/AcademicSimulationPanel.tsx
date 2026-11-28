import { useEffect, useMemo, useState } from 'react'
import {
  deleteAcademicSimulation,
  listSavedAcademicSimulations,
  saveAcademicSimulation,
  type SavedAcademicSimulation,
  type StudentExamAttempt,
} from '../data/academicHistory'
import { listUniversityGradingConfigurations } from '../data/universityGradingRepository'
import {
  simulateUniversityGradeImprovement,
  type SubjectAttempt,
  type UniversityGradeImprovementSimulation,
  type UniversityGradingConfiguration,
} from '../data/universityGrading'
import type { Subject } from '../data/models'
import { createId } from '../data/settings'

interface AcademicSimulationPanelProps {
  attempts: StudentExamAttempt[]
  subjects: Subject[]
}

function toSubjectAttempts(attempts: StudentExamAttempt[]): SubjectAttempt[] {
  return attempts.flatMap((attempt) =>
    attempt.resultStatus !== 'pending' && attempt.gradePoint !== undefined
      ? [{
        subjectKey: attempt.subjectId,
        semesterNumber: attempt.semesterNumber,
        credits: attempt.credits,
        gradePoint: attempt.gradePoint,
        passed: attempt.resultStatus === 'passed',
        updatedAt: attempt.updatedAt,
      }]
      : [],
  )
}

export default function AcademicSimulationPanel({ attempts, subjects }: AcademicSimulationPanelProps) {
  const [configurations, setConfigurations] = useState<UniversityGradingConfiguration[]>([])
  const [saved, setSaved] = useState<SavedAcademicSimulation[]>([])
  const [configurationId, setConfigurationId] = useState('')
  const [name, setName] = useState('')
  const [gradePoints, setGradePoints] = useState<Record<string, string>>({})
  const [result, setResult] = useState<UniversityGradeImprovementSimulation | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    void Promise.all([listUniversityGradingConfigurations(), listSavedAcademicSimulations()])
      .then(([profiles, scenarios]) => {
        if (!active) return
        setConfigurations(profiles)
        setSaved(scenarios)
        setConfigurationId(profiles[0]?.id ?? '')
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load grade simulations')
      })
    return () => { active = false }
  }, [])

  const configuration = configurations.find((profile) => profile.id === configurationId)
  const recordedSubjects = useMemo(() => {
    const completedSubjectIds = new Set(attempts
      .filter((attempt) => attempt.resultStatus !== 'pending' && attempt.gradePoint !== undefined)
      .map((attempt) => attempt.subjectId))
    return subjects.filter((subject) => completedSubjectIds.has(subject.id))
  }, [attempts, subjects])

  const calculate = (points = gradePoints, profile = configuration) => {
    setError('')
    setNotice('')
    setResult(null)
    if (!profile) {
      setError('Create or select a university grading profile first.')
      return null
    }
    const simulated = Object.fromEntries(Object.entries(points)
      .filter(([, value]) => value.trim() !== '')
      .map(([subjectId, value]) => [subjectId, Number(value)]))
    if (!Object.keys(simulated).length) {
      setError('Enter at least one simulated grade point.')
      return null
    }
    try {
      const next = simulateUniversityGradeImprovement(toSubjectAttempts(attempts), simulated, profile)
      setResult(next)
      return next
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not calculate grade improvement')
      return null
    }
  }

  const save = async () => {
    if (!configuration) {
      setError('Select a university grading profile before saving this simulation.')
      return
    }
    if (!name.trim()) {
      setError('Give this simulation a name before saving it.')
      return
    }
    const calculated = result ?? calculate()
    if (!calculated) return
    const subjectGradePoints = Object.fromEntries(Object.entries(gradePoints)
      .filter(([, value]) => value.trim() !== '')
      .map(([subjectId, value]) => [subjectId, Number(value)]))
    const existing = saved.find((scenario) => scenario.name === name.trim() &&
      scenario.configurationId === configuration.id &&
      JSON.stringify(scenario.subjectGradePoints) === JSON.stringify(subjectGradePoints))
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const scenario = await saveAcademicSimulation({
        id: existing?.id ?? createId(),
        name: name.trim(),
        subjectGradePoints,
        configurationId: configuration.id,
      })
      const nextSaved = await listSavedAcademicSimulations()
      setSaved(nextSaved)
      setNotice(`Saved simulation "${scenario.name}".`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save simulation')
    } finally {
      setSaving(false)
    }
  }

  const load = (scenario: SavedAcademicSimulation) => {
    setName(scenario.name)
    setGradePoints(Object.fromEntries(Object.entries(scenario.subjectGradePoints)
      .map(([subjectId, gradePoint]) => [subjectId, String(gradePoint)])))
    if (scenario.configurationId) setConfigurationId(scenario.configurationId)
    const profile = configurations.find((item) => item.id === scenario.configurationId)
    if (!profile) {
      setResult(null)
      setError('This saved simulation has no available grading profile. Select a profile to recalculate it.')
      return
    }
    calculate(Object.fromEntries(Object.entries(scenario.subjectGradePoints)
      .map(([subjectId, gradePoint]) => [subjectId, String(gradePoint)])), profile)
  }

  const remove = async (scenario: SavedAcademicSimulation) => {
    setSaving(true)
    setError('')
    try {
      await deleteAcademicSimulation(scenario.id)
      setSaved(await listSavedAcademicSimulations())
      setNotice(`Deleted simulation "${scenario.name}".`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete simulation')
    } finally {
      setSaving(false)
    }
  }

  const maximumGradePoint = configuration
    ? Math.max(...configuration.gradeBoundaries.map((boundary) => boundary.gradePoint))
    : undefined

  return (
    <section className="editor-card academic-simulation-panel">
      <div className="section-heading">
        <div><h2>Grade improvement scenarios</h2><p>Compare a what-if result with the repeat-attempt rule in your chosen profile.</p></div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      {configurations.length === 0 ? (
        <p className="academic-performance-empty">Create a university grading profile before simulating grade improvements.</p>
      ) : recordedSubjects.length === 0 ? (
        <p className="academic-performance-empty">Record completed subject attempts with grade points to create a simulation.</p>
      ) : (
        <>
          <div className="form-grid academic-history-grid">
            <label>Grading profile
              <select aria-label="Simulation grading profile" value={configurationId} onChange={(event) => {
                setConfigurationId(event.target.value)
                setResult(null)
              }}>
                {configurations.map((profile) => <option key={profile.id} value={profile.id}>{profile.universityName} · {profile.name}</option>)}
              </select>
            </label>
            <label>Scenario name
              <input aria-label="Simulation name" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
          </div>
          {configuration && <div className="academic-performance-table-wrap">
            <table className="academic-performance-table">
              <thead><tr><th>Subject</th><th>Latest recorded grade point</th><th>Simulated grade point</th></tr></thead>
              <tbody>{recordedSubjects.map((subject) => {
                const latest = attempts
                  .filter((attempt) => attempt.subjectId === subject.id &&
                    attempt.resultStatus !== 'pending' && attempt.gradePoint !== undefined)
                  .sort((a, b) => b.attemptNumber - a.attemptNumber)[0]
                return (
                  <tr key={subject.id}>
                    <th scope="row">{subject.name}</th>
                    <td>{latest?.gradePoint ?? '—'}</td>
                    <td><input
                      aria-label={`${subject.name} simulated grade point`}
                      type="number"
                      min="0"
                      max={maximumGradePoint}
                      step="any"
                      value={gradePoints[subject.id] ?? ''}
                      onChange={(event) => {
                        setGradePoints((current) => ({ ...current, [subject.id]: event.target.value }))
                        setResult(null)
                      }}
                    /></td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>}
          <div className="academic-history-actions">
            <button className="primary-button" type="button" disabled={saving} onClick={() => { calculate() }}>Calculate scenario</button>
            <button className="secondary-button" type="button" disabled={saving || !result} onClick={() => { void save() }}>Save scenario</button>
          </div>
        </>
      )}
      {result && <div className="academic-simulation-result" role="status">
        <strong>Projected CGPA: {result.beforeCGPA === null ? '—' : result.beforeCGPA.toFixed(configuration?.decimalPrecision ?? 2)} → {result.afterCGPA === null ? '—' : result.afterCGPA.toFixed(configuration?.decimalPrecision ?? 2)}</strong>
        {result.cgpaChange !== null && <span>Change: {result.cgpaChange > 0 ? '+' : ''}{result.cgpaChange.toFixed(configuration?.decimalPrecision ?? 2)}</span>}
        <ul>{result.subjects.map((subject) => (
          <li key={subject.subjectKey}>{subjects.find((item) => item.id === subject.subjectKey)?.name ?? 'Subject'}: {subject.previousGradePoint} → {subject.simulatedGradePoint}</li>
        ))}</ul>
      </div>}
      {saved.length > 0 && <div className="academic-history-goals">
        <h3>Saved scenarios</h3>
        {saved.map((scenario) => (
          <article className="academic-history-goal" key={scenario.id}>
            <div><strong>{scenario.name}</strong><span>{Object.keys(scenario.subjectGradePoints).length} subject change(s)</span></div>
            <div className="academic-history-actions">
              <button className="secondary-button" type="button" disabled={saving} onClick={() => load(scenario)}>Load</button>
              <button className="secondary-button danger" type="button" disabled={saving} onClick={() => { void remove(scenario) }}>Delete</button>
            </div>
          </article>
        ))}
      </div>}
    </section>
  )
}
