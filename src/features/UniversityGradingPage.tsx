import { useEffect, useState } from 'react'
import { useConfirmDialog } from '../components/confirmDialogContext'
import { createId, nowIso } from '../data/settings'
import { extractDocument, type ExtractionProgress } from '../data/importProcessing'
import { extractUniversityRuleSuggestions, type UniversityRuleSuggestion } from '../data/universityRuleExtraction'
import {
  createInitialUniversityConfiguration,
  validateUniversityConfiguration,
  type ExaminationComponent,
  type UniversityGradingConfiguration,
} from '../data/universityGrading'
import {
  createUniversityGradingConfiguration,
  deleteUniversityGradingConfiguration,
  exportUniversityConfiguration,
  listUniversityGradingConfigurations,
  parseUniversityConfigurationImport,
  saveUniversityGradingConfiguration,
} from '../data/universityGradingRepository'
import UniversitySubjectPredictor from './UniversitySubjectPredictor'

const STEPS = [
  'University',
  'Structure',
  'Internal',
  'Assignments',
  'Practical',
  'Semester-end',
  'Grades',
  'Credits & calculation',
  'Review',
]

function templateConfiguration(): UniversityGradingConfiguration {
  const now = nowIso()
  return createInitialUniversityConfiguration({
    id: createId(),
    name: 'Editable initial pattern',
    universityName: '',
    createdAt: now,
    updatedAt: now,
  })
}

function downloadConfiguration(configuration: UniversityGradingConfiguration) {
  const content = JSON.stringify(exportUniversityConfiguration(configuration), null, 2)
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${configuration.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'university-grading'}.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function optionalNumberInput(value: string): number | undefined {
  if (!value.trim()) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export default function UniversityGradingPage() {
  const { confirm } = useConfirmDialog()
  const [configurations, setConfigurations] = useState<UniversityGradingConfiguration[]>([])
  const [draft, setDraft] = useState<UniversityGradingConfiguration | null>(null)
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [pdfProgress, setPdfProgress] = useState<ExtractionProgress | null>(null)
  const [pdfText, setPdfText] = useState('')
  const [suggestions, setSuggestions] = useState<UniversityRuleSuggestion[]>([])
  const [pendingImport, setPendingImport] = useState<UniversityGradingConfiguration | null>(null)

  const refresh = async () => setConfigurations(await listUniversityGradingConfigurations())
  useEffect(() => {
    let active = true
    void listUniversityGradingConfigurations().then((rows) => {
      if (active) setConfigurations(rows)
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load grading configurations')
    })
    return () => { active = false }
  }, [])

  const updateDraft = (patch: Partial<UniversityGradingConfiguration>) => {
    setDraft((current) => current ? { ...current, ...patch } : current)
  }
  const updateComponent = (id: string, patch: Partial<ExaminationComponent>) => {
    setDraft((current) => current ? {
      ...current,
      components: current.components.map((component) =>
        component.id === id ? { ...component, ...patch } : component,
      ),
    } : current)
  }
  const updateOptionalComponentNumber = (
    id: string,
    field: 'maximumMarks' | 'weightage' | 'bestOfCount' | 'minimumPassingMarks',
    value: number | undefined,
  ) => {
    setDraft((current) => current ? {
      ...current,
      components: current.components.map((component) => {
        if (component.id !== id) return component
        const updated = { ...component }
        if (value === undefined) delete updated[field]
        else updated[field] = value
        return updated
      }),
    } : current)
  }
  const getComponent = (id: string) => draft?.components.find((component) => component.id === id)

  const startNew = () => {
    setDraft(templateConfiguration())
    setStep(0)
    setError('')
    setNotice('')
  }
  const edit = (configuration: UniversityGradingConfiguration) => {
    setDraft(structuredClone(configuration))
    setStep(0)
    setError('')
    setNotice('')
  }
  const save = async () => {
    if (!draft) return
    setError('')
    setNotice('')
    try {
      validateUniversityConfiguration(draft)
      setBusy(true)
      await saveUniversityGradingConfiguration(draft)
      await refresh()
      setDraft(null)
      setNotice('University grading configuration saved on this device.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save grading configuration')
    } finally {
      setBusy(false)
    }
  }
  const remove = async (configuration: UniversityGradingConfiguration) => {
    if (!(await confirm({
      title: 'Delete this grading configuration?',
      description: `"${configuration.name}" will be removed. This does not delete subjects, marks, or semester results.`,
      confirmLabel: 'Delete configuration',
      variant: 'danger',
    }))) return
    try {
      await deleteUniversityGradingConfiguration(configuration.id)
      await refresh()
      setNotice('Configuration deleted.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete configuration')
    }
  }

  const importJson = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Configuration files must be 2 MB or smaller')
      setPendingImport(parseUniversityConfigurationImport(await file.text()))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read configuration file')
    }
  }
  const importPdf = async (file?: File) => {
    if (!file) return
    setError('')
    setPdfText('')
    setSuggestions([])
    try {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        throw new Error('Choose a PDF document')
      }
      const extraction = await extractDocument(file, setPdfProgress)
      setPdfText(extraction.sourceText)
      setSuggestions(extractUniversityRuleSuggestions(extraction.sourceText))
      setNotice('Document processed locally. Review extracted text and rule suggestions; no values were saved automatically.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not extract PDF rules')
    } finally {
      setPdfProgress(null)
    }
  }

  const stepContent = (() => {
    if (!draft) return null
    const componentInputs = (component: ExaminationComponent | undefined) => component ? (
      <>
        <div className="form-grid">
          <label>Component name<input value={component.name} onChange={(event) => updateComponent(component.id, { name: event.target.value })} /></label>
          <label>Assessment category key<input value={component.category} onChange={(event) => updateComponent(component.id, { category: event.target.value })} /></label>
          <label>Maximum marks per exam (optional)<input type="number" min="0.01" step="any" value={component.maximumMarks ?? ''} onChange={(event) => updateOptionalComponentNumber(component.id, 'maximumMarks', optionalNumberInput(event.target.value))} /></label>
          <label>Contribution toward final 100 (optional)<input type="number" min="0" max="100" step="any" value={component.weightage ?? ''} onChange={(event) => updateOptionalComponentNumber(component.id, 'weightage', optionalNumberInput(event.target.value))} /></label>
          <label>Number of exams<input type="number" min="1" max="100" step="1" value={component.examCount} onChange={(event) => updateComponent(component.id, { examCount: Number(event.target.value) })} /></label>
          <label>Selection rule<select value={component.selection} onChange={(event) => updateComponent(component.id, { selection: event.target.value as ExaminationComponent['selection'] })}><option value="total">Total of entered exams</option><option value="average">Average</option><option value="best_of">Best of N</option></select></label>
          {component.selection === 'best_of' && <label>Best N<input type="number" min="1" max={component.examCount} step="1" value={component.bestOfCount ?? ''} onChange={(event) => updateOptionalComponentNumber(component.id, 'bestOfCount', optionalNumberInput(event.target.value))} /></label>}
          <label>Minimum passing marks (optional)<input type="number" min="0" step="any" value={component.minimumPassingMarks ?? ''} onChange={(event) => updateOptionalComponentNumber(component.id, 'minimumPassingMarks', optionalNumberInput(event.target.value))} /></label>
        </div>
        <label className="checkbox-label"><input type="checkbox" checked={component.mandatory} onChange={(event) => updateComponent(component.id, { mandatory: event.target.checked })} /> Mandatory component</label>
      </>
    ) : <p className="muted-state">This profile does not currently have that component. Add one under Examination structure.</p>

    switch (step) {
      case 0:
        return <>
          <h2>University details</h2>
          <p>Configurations are local to this browser. Imported and student-created profiles are marked unverified.</p>
          <div className="form-grid">
            <label>Configuration name<input required value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} /></label>
            <label>University name<input required value={draft.universityName} onChange={(event) => updateDraft({ universityName: event.target.value })} /></label>
            <label>College (optional)<input value={draft.collegeName ?? ''} onChange={(event) => updateDraft({ collegeName: event.target.value })} /></label>
            <label>University abbreviation<input value={draft.universityAbbreviation ?? ''} onChange={(event) => updateDraft({ universityAbbreviation: event.target.value })} /></label>
            <label>Academic scheme<input value={draft.academicScheme ?? ''} onChange={(event) => updateDraft({ academicScheme: event.target.value })} /></label>
            <label>Regulation year<input value={draft.regulationYear ?? ''} onChange={(event) => updateDraft({ regulationYear: event.target.value })} /></label>
            <label>Course/program<input value={draft.course ?? ''} onChange={(event) => updateDraft({ course: event.target.value })} /></label>
            <label>Department<input value={draft.department ?? ''} onChange={(event) => updateDraft({ department: event.target.value })} /></label>
            <label>Semester / applicability<input value={draft.semester ?? ''} onChange={(event) => updateDraft({ semester: event.target.value })} /></label>
          </div>
        </>
      case 1:
        return <>
          <h2>Examination structure</h2>
          <p>Each assessment’s category should match a component category key. Leave unknown component weights unset rather than estimating them.</p>
          <div className="assessment-list">
            {draft.components.map((component) => (
              <article className="assessment-card" key={component.id}>
                <div><h3>{component.name}</h3><p>Category “{component.category}” · {component.examCount} exam(s) · {component.weightage === undefined ? 'weight unset' : `${component.weightage}%`}</p></div>
                <button className="secondary-button" type="button" onClick={() => updateComponent(component.id, { mandatory: !component.mandatory })}>{component.mandatory ? 'Required' : 'Optional'}</button>
                <button className="secondary-button" type="button" onClick={() => updateDraft({ components: draft.components.filter((item) => item.id !== component.id) })}>Remove</button>
              </article>
            ))}
          </div>
          <button className="secondary-button" type="button" onClick={() => {
            const id = createId()
            updateDraft({ components: [...draft.components, {
              id,
              name: 'New component',
              category: id.slice(0, 8),
              examCount: 1,
              selection: 'total',
              mandatory: false,
            }] })
          }}>Add component</button>
        </>
      case 2:
        return <><h2>Internal examination rules</h2><p>The initial example selects and averages the best two of three. Adjust it to your official scheme.</p>{componentInputs(getComponent('internal'))}</>
      case 3:
        return <><h2>Assignments and projects</h2><p>The initial example has two entries, but intentionally leaves their contribution unset.</p>{componentInputs(getComponent('assignments'))}</>
      case 4:
        return <><h2>Practical examination rules</h2><p>Practical and laboratory marks can use their own maximum and configured contribution.</p>{componentInputs(getComponent('practical'))}</>
      case 5:
        return <><h2>Semester-end examination rules</h2><p>The initial example converts 100 raw marks to a 50-point contribution through a 50% weight.</p>{componentInputs(getComponent('semester-end'))}</>
      case 6:
        return <>
          <h2>Grade boundaries</h2>
          <label>Grading mode<select value={draft.gradingMode} onChange={(event) => updateDraft({ gradingMode: event.target.value as UniversityGradingConfiguration['gradingMode'] })}><option value="absolute">Absolute thresholds</option><option value="relative">Relative (enter cutoffs manually)</option></select></label>
          <p>Relative grading requires student-verified cutoffs; StudentMate does not infer a class rank or cohort distribution.</p>
          <div className="assessment-list">
            {draft.gradeBoundaries.map((boundary, index) => (
              <div className="form-grid" key={`boundary-${index}`}>
                <label>Grade<input value={boundary.label} onChange={(event) => updateDraft({ gradeBoundaries: draft.gradeBoundaries.map((item, row) => row === index ? { ...item, label: event.target.value } : item) })} /></label>
                <label>Minimum percentage<input type="number" min="0" max="100" step="any" value={boundary.minPercentage} onChange={(event) => updateDraft({ gradeBoundaries: draft.gradeBoundaries.map((item, row) => row === index ? { ...item, minPercentage: Number(event.target.value) } : item) })} /></label>
                <label>Maximum percentage (optional)<input type="number" min="0" max="100" step="any" value={boundary.maxPercentage ?? ''} onChange={(event) => updateDraft({ gradeBoundaries: draft.gradeBoundaries.map((item, row) => {
                  if (row !== index) return item
                  const maxPercentage = optionalNumberInput(event.target.value)
                  const updated = { ...item }
                  if (maxPercentage === undefined) delete updated.maxPercentage
                  else updated.maxPercentage = maxPercentage
                  return updated
                }) })} /></label>
                <label>Grade points<input type="number" min="0" step="any" value={boundary.gradePoint} onChange={(event) => updateDraft({ gradeBoundaries: draft.gradeBoundaries.map((item, row) => row === index ? { ...item, gradePoint: Number(event.target.value) } : item) })} /></label>
                <label className="checkbox-label"><input type="checkbox" checked={boundary.pass} onChange={(event) => updateDraft({ gradeBoundaries: draft.gradeBoundaries.map((item, row) => row === index ? { ...item, pass: event.target.checked } : item) })} /> Passing grade</label>
                <button className="secondary-button" type="button" onClick={() => updateDraft({ gradeBoundaries: draft.gradeBoundaries.filter((_, row) => row !== index) })}>Remove grade</button>
              </div>
            ))}
          </div>
          <button className="secondary-button" type="button" onClick={() => updateDraft({ gradeBoundaries: [...draft.gradeBoundaries, { minPercentage: 0, gradePoint: 0, label: '', pass: false }] })}>Add grade</button>
        </>
      case 7:
        return <>
          <h2>Credits and calculation</h2>
          <p>Subject credits are managed with your existing subjects. Mark audit and mandatory non-credit courses there to exclude them from SGPA.</p>
          <div className="form-grid">
            <label>SGPA method<select value={draft.sgpaMethod} onChange={(event) => updateDraft({ sgpaMethod: event.target.value as UniversityGradingConfiguration['sgpaMethod'] })}><option value="credit_weighted">Credit-weighted grade points</option><option value="simple">Simple average of subject grade points</option></select></label>
            <label>CGPA method<select value={draft.cgpaMethod} onChange={(event) => updateDraft({ cgpaMethod: event.target.value as UniversityGradingConfiguration['cgpaMethod'] })}><option value="credit_weighted">Credit-weighted</option><option value="simple">Simple semester average</option></select></label>
            <label>Repeated subject rule<select value={draft.repeatedSubjectRule} onChange={(event) => updateDraft({ repeatedSubjectRule: event.target.value as UniversityGradingConfiguration['repeatedSubjectRule'] })}><option value="latest_attempt">Latest attempt replaces earlier attempts</option><option value="best_attempt">Best grade replaces earlier attempts</option><option value="all_attempts">Include all attempts</option></select></label>
            <label>Rounding precision<input type="number" min="0" max="6" step="1" value={draft.decimalPrecision} onChange={(event) => updateDraft({ decimalPrecision: Number(event.target.value) })} /></label>
          </div>
        </>
      default:
        return <>
          <h2>Review and save</h2>
          <p>This profile is <strong>Unverified</strong>. Verify all values against your university’s current official regulations.</p>
          <ul>
            <li>{draft.universityName} · {draft.name}</li>
            <li>{draft.components.length} component(s); configured weightages: {draft.components.reduce((sum, component) => sum + (component.weightage ?? 0), 0)}%</li>
            <li>{draft.gradeBoundaries.length} grade boundaries</li>
            <li>SGPA: {draft.sgpaMethod}; CGPA: {draft.cgpaMethod}; repeat rule: {draft.repeatedSubjectRule}</li>
            <li>Config version {draft.configurationVersion}</li>
          </ul>
        </>
    }
  })()

  return (
    <div className="page university-grading-page">
      <div className="page-heading">
        <div><p className="eyebrow">Local grading rules</p><h1>University configurations</h1></div>
        <div className="heading-actions">
          <button className="secondary-button" type="button" onClick={startNew}>Create profile</button>
          <label className="secondary-button university-file-button">Import JSON<input type="file" accept="application/json,.json" onChange={(event) => { void importJson(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>
        </div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      <section className="editor-card">
        <h2>PDF rules assist</h2>
        <p>PDF text extraction and OCR run in this browser using existing PDF.js and Tesseract.js support. Suggestions are heuristic only and never update a profile automatically.</p>
        <label className="university-file-button">Select university regulations PDF<input type="file" accept="application/pdf,.pdf" onChange={(event) => { void importPdf(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>
        {pdfProgress && <p role="status">{pdfProgress.message} ({Math.round(pdfProgress.progress * 100)}%)</p>}
        {suggestions.length > 0 && (
          <div className="assessment-list">
            {suggestions.map((item) => <article className="assessment-card" key={item.id}>
              <div><h3>{item.description}</h3><p>{item.value} · low confidence · manual review required</p><small>{item.evidence}</small></div>
            </article>)}
          </div>
        )}
        {pdfText && <details><summary>Review extracted text</summary><pre className="university-extracted-text">{pdfText.slice(0, 30000)}</pre></details>}
      </section>

      {pendingImport && (
        <section className="editor-card">
          <h2>Review configuration import</h2>
          <p>{pendingImport.universityName} · {pendingImport.name}. It will be saved as <strong>Unverified</strong>. Imported data is validated and never executes code.</p>
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={() => setPendingImport(null)}>Cancel</button>
            <button className="primary-button" type="button" onClick={async () => {
              try {
                await createUniversityGradingConfiguration(pendingImport)
                setPendingImport(null)
                await refresh()
                setNotice('Imported configuration saved as unverified.')
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Could not save imported configuration')
              }
            }}>Confirm import</button>
          </div>
        </section>
      )}

      {draft && (
        <section className="editor-card university-wizard">
          <div className="section-heading"><div><p className="eyebrow">Step {step + 1} of {STEPS.length}</p><h2>{STEPS[step]}</h2></div></div>
          <div className="university-wizard-progress" role="progressbar" aria-label="Configuration progress" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={STEPS.length}><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
          {stepContent}
          {error && <div className="error-banner" role="alert">{error}</div>}
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={() => { setDraft(null); setError('') }}>Cancel</button>
            <button className="secondary-button" type="button" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))}>Back</button>
            {step < STEPS.length - 1
              ? <button className="primary-button" type="button" onClick={() => {
                setError('')
                if (step === 0 && (!draft.name.trim() || !draft.universityName.trim())) {
                  setError('Enter the configuration and university names before continuing.')
                  return
                }
                if (step === 6 && draft.gradeBoundaries.length === 0) {
                  setError('Add at least one grade boundary before continuing.')
                  return
                }
                setStep((current) => Math.min(STEPS.length - 1, current + 1))
              }}>Next</button>
              : <button className="primary-button" type="button" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save configuration'}</button>}
          </div>
        </section>
      )}

      <section className="editor-card">
        <div className="section-heading"><div><h2>Saved profiles</h2><p>Stored in this browser’s IndexedDB and included in StudentMate backups.</p></div></div>
        {configurations.length === 0
          ? <p className="muted-state">No university grading profiles saved. Create one to begin.</p>
          : <div className="assessment-list">{configurations.map((configuration) => (
            <article className="assessment-card" key={configuration.id}>
              <div><h3>{configuration.name}</h3><p>{configuration.universityName}{configuration.academicScheme ? ` · ${configuration.academicScheme}` : ''} · {configuration.verificationStatus.replaceAll('_', ' ')}</p></div>
              <div className="heading-actions">
                <button className="secondary-button" type="button" onClick={() => edit(configuration)}>Edit</button>
                <button className="secondary-button" type="button" onClick={() => downloadConfiguration(configuration)}>Export</button>
                <button className="secondary-button danger" type="button" onClick={() => void remove(configuration)}>Delete</button>
              </div>
            </article>
          ))}</div>}
      </section>
      <UniversitySubjectPredictor configurations={configurations} />
      <p className="muted-state">No official university regulations are embedded or implied. Initial example values are student-editable assumptions, not verified rules.</p>
    </div>
  )
}
