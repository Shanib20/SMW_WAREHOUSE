import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { StockApi } from './api'
import { previewCsv, stockCsv } from './csv'
import { alphabetical, count, errorText, matches, passwordIsValid, requestId } from './models'
import type { Box, Item, Profile } from './models'
import { ErrorLine, Modal, SearchIcon } from './ui'

type StaffAction = { type: 'reset' | 'toggle'; person: Profile }
type Preview = ReturnType<typeof previewCsv>

function downloadFile(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Manage({ api, demo, boxes, items, online, edit, updated }: {
  api: StockApi; demo: boolean; boxes: Box[]; items: Item[]; online: boolean
  edit: (item: Item) => void; updated: (message: string) => void
}) {
  const [people, setPeople] = useState<Profile[]>([])
  const [peopleError, setPeopleError] = useState('')
  const [peopleVersion, setPeopleVersion] = useState(0)
  const [staffAction, setStaffAction] = useState<StaffAction>()
  const [password, setPassword] = useState('')
  const [staffError, setStaffError] = useState('')
  const [staffBusy, setStaffBusy] = useState(false)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [itemLimit, setItemLimit] = useState(8)
  const [file, setFile] = useState<{ text: string; request: string; name: string }>()
  const [importError, setImportError] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [attemptedImport, setAttemptedImport] = useState<Preview>()
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    setPeopleError('')
    void api.staff().then((data) => { if (alive) setPeople(data.filter((person) => person.role === 'staff')) })
      .catch((failure: unknown) => { if (alive) setPeopleError(errorText(failure)) })
    return () => { alive = false }
  }, [api, peopleVersion])

  const filtered = items.filter((item) => matches(item, query)).sort(alphabetical)
  const preview = (() => {
    if (attemptedImport) return attemptedImport
    if (!file) return undefined
    try {
      return previewCsv(file.text, boxes, items)
    } catch (failure) {
      return { rows: [], errors: [errorText(failure)] }
    }
  })()

  function showStaffAction(action: StaffAction) {
    setPassword('')
    setStaffError('')
    setStaffAction(action)
  }

  async function updateStaff(event: FormEvent) {
    event.preventDefault()
    if (!staffAction || staffBusy) return
    setStaffError('')
    setStaffBusy(true)
    try {
      if (staffAction.type === 'reset') {
        if (!passwordIsValid(password)) throw new Error('Use at least 8 characters and at most 72 bytes.')
        await api.resetPassword(staffAction.person.id, password)
        updated(`Password reset for ${staffAction.person.name}.`)
      } else {
        await api.setStaffActive(staffAction.person.id, !staffAction.person.active)
        updated(`${staffAction.person.name} was ${staffAction.person.active ? 'disabled' : 'enabled'}.`)
      }
      setStaffAction(undefined)
      setPassword('')
      setPeopleVersion((version) => version + 1)
    } catch (failure) {
      setStaffError(errorText(failure))
    } finally {
      setStaffBusy(false)
    }
  }

  async function updateCode(event: FormEvent) {
    event.preventDefault()
    if (codeBusy) return
    setCodeError('')
    setCodeBusy(true)
    try {
      if (!/^[!-~]{12,64}$/.test(code)) throw new Error('Use 12 to 64 letters, numbers or symbols without spaces.')
      await api.changeCode(code)
      setCode('')
      updated('Staff registration code updated.')
    } catch (failure) {
      setCodeError(errorText(failure))
    } finally {
      setCodeBusy(false)
    }
  }

  async function chooseFile(selected: File | undefined) {
    setFile(undefined)
    setAttemptedImport(undefined)
    setImportError('')
    if (!selected) return
    try {
      if (selected.size > 1_048_576) throw new Error('Choose a CSV file smaller than 1 MB.')
      setFile({ text: await selected.text(), request: requestId(), name: selected.name })
    } catch (failure) {
      setImportError(errorText(failure))
    }
  }

  async function importFile() {
    if (!file || !preview?.rows.length || preview.errors.length || importBusy) return
    setAttemptedImport(preview)
    setImportBusy(true)
    setImportError('')
    try {
      const imported = await api.importStock(preview.rows, file.request)
      updated(`Imported ${count(imported)} ${imported === 1 ? 'item' : 'items'}.`)
      setFile(undefined)
      setAttemptedImport(undefined)
      if (fileInput.current) fileInput.current.value = ''
    } catch (failure) {
      setImportError(errorText(failure))
    } finally {
      setImportBusy(false)
    }
  }

  return <>
    <div className="page-heading"><div><h1>Manage shop</h1><p>Manage staff accounts, model names and stock files.</p></div></div>
    <div className="manage-grid">
      <section className="panel">
        <h2>Staff accounts</h2>
        <ErrorLine message={peopleError} />
        {people.length > 0 ? <ul className="manage-list staff-list">
          {people.map((person) => <li key={person.id}>
            <div className="staff-summary">
              <div className="stock-name"><strong>{person.name}</strong><small>{person.phone}</small></div>
              <span className={person.active ? 'action-tag' : 'action-tag action-undo'}>{person.active ? 'Active' : 'Disabled'}</span>
            </div>
            <div className="staff-actions">
              <button className="button secondary" disabled={!online || demo} onClick={() => showStaffAction({ type: 'reset', person })}>Reset password</button>
              <button className={person.active ? 'button secondary text-danger' : 'button secondary'} disabled={!online} onClick={() => showStaffAction({ type: 'toggle', person })}>
                {person.active ? 'Disable' : 'Enable'}
              </button>
            </div>
          </li>)}
        </ul> : !peopleError && <p className="muted">Staff accounts appear here after registration.</p>}
      </section>
      <section className="panel">
        <h2>Registration code</h2>
        <p className="muted">{demo ? 'Registration codes and password resets are available on the connected website.' : 'Share the code with staff you know. Save a new code to replace the current one.'}</p>
        <form className="form-stack" onSubmit={updateCode}>
          <label>New code
            <input className="registration-code" placeholder="Enter new staff code" value={code} disabled={demo || codeBusy} onChange={(event) => setCode(event.target.value)} minLength={12} maxLength={64} autoComplete="off" required />
          </label>
          <ErrorLine message={codeError} />
          <button className="button primary" disabled={demo || codeBusy || !online}>{codeBusy ? 'Saving…' : 'Save code'}</button>
        </form>
      </section>
      <section className="panel">
        <h2>Edit items</h2>
        <label className="search-field light"><SearchIcon />
          <input type="search" aria-label="Find an item to edit" placeholder="Find a model" value={query}
            onChange={(event) => { setQuery(event.target.value); setItemLimit(8) }} />
        </label>
        <ul className="manage-list">
          {filtered.slice(0, itemLimit).map((item) => <li key={item.id}>
            <div className="stock-name"><strong>{item.name}</strong><small>Box {boxes.find((box) => box.id === item.box_id)?.number ?? item.box_id}</small></div>
            <button className="button secondary compact" disabled={!online} onClick={() => edit(item)} aria-label={`Edit ${item.name}`}>Edit</button>
          </li>)}
        </ul>
        {!filtered.length && <p className="muted">No items found.</p>}
        {filtered.length > itemLimit && <button className="text-button" onClick={() => setItemLimit(itemLimit + 8)}>Show more items</button>}
      </section>
      <section className="panel">
        <h2>Stock CSV</h2>
        <p className="muted">Import new items by box number. Separate compatible model names with semicolons.</p>
        <div className="csv-actions">
          <button className="button secondary compact" onClick={() => downloadFile(stockCsv(boxes, []), 'stock-template.csv')}>Download template</button>
          <button className="button secondary compact" disabled={!online}
            onClick={() => downloadFile(stockCsv(boxes, items), 'selection-mobile-world-stock.csv')}>Export stock</button>
        </div>
        <label className="upload-label">Choose stock CSV
          <input ref={fileInput} type="file" accept=".csv,text/csv" disabled={importBusy}
            onChange={(event) => void chooseFile(event.target.files?.[0])} />
        </label>
        <ErrorLine message={importError} />
        {preview && file && <div className="csv-preview">
          <h3>Preview {file.name}</h3>
          {preview.errors.length > 0 && <div className="error" role="alert">
            <strong>Fix {count(preview.errors.length)} {preview.errors.length === 1 ? 'error' : 'errors'} before importing.</strong>
            <ul>{preview.errors.slice(0, 20).map((message) => <li key={message}>{message}</li>)}</ul>
          </div>}
          {preview.rows.length > 0 && <ul className="manage-list preview-list">
            {preview.rows.map((row) => <li key={`${row.box_id}-${row.name}`}>
              <div className="stock-name"><strong>{row.name}</strong><small>Box {row.box_id}{row.compatible_models.length ? ` · ${row.compatible_models.join(', ')}` : ''}</small></div>
              <span>{count(row.quantity)}</span>
            </li>)}
          </ul>}
          <button className="button primary compact" disabled={!online || importBusy || !!preview.errors.length || !preview.rows.length}
            onClick={() => void importFile()}>{importBusy ? 'Importing…' : `Import ${count(preview.rows.length)} ${preview.rows.length === 1 ? 'item' : 'items'}`}</button>
        </div>}
      </section>
    </div>
    {staffAction && <Modal title={staffAction.type === 'reset' ? 'Reset staff password' : staffAction.person.active ? 'Disable staff account' : 'Enable staff account'}
      busy={staffBusy} close={() => setStaffAction(undefined)}>
      <form className="form-stack" onSubmit={updateStaff}>
        {staffAction.type === 'reset' ? <>
          <p>Set a new password for <strong>{staffAction.person.name}</strong>. Their active sessions will end.</p>
          <label>New password<input type="password" autoComplete="new-password" minLength={8} value={password}
            onChange={(event) => setPassword(event.target.value)} required disabled={staffBusy} /></label>
        </> : <p>{staffAction.person.active ? 'Immediately remove stock access for' : 'Allow a new sign-in for'} <strong>{staffAction.person.name}</strong>?</p>}
        <ErrorLine message={staffError} />
        <div className="actions">
          <button className="button secondary" type="button" disabled={staffBusy} onClick={() => setStaffAction(undefined)}>Cancel</button>
          <button className={staffAction.type === 'toggle' && staffAction.person.active ? 'button danger' : 'button primary'} disabled={staffBusy}>
            {staffBusy ? 'Saving…' : 'Confirm'}
          </button>
        </div>
      </form>
    </Modal>}
  </>
}
