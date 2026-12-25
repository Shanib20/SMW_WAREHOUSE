import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { StockApi } from './api'
import { alphabetical, count, errorText, findInBox, matches, modelsOf, requestId, splitModels, validateModels, wholeNumber } from './models'
import type { Box, Item, StockEntry } from './models'
import { ErrorLine, Modal } from './ui'

export type StockIntent =
  | { kind: 'add'; box?: number }
  | { kind: 'increase' | 'decrease' | 'edit'; item: Item }
  | { kind: 'undo'; entry: StockEntry }

export function StockDialog({ intent, api, boxes, items, close, complete }: {
  intent: StockIntent; api: StockApi; boxes: Box[]; items: Item[]; close: () => void; complete: (entry: StockEntry) => void
}) {
  const item = 'item' in intent ? intent.item : undefined
  const editing = intent.kind === 'edit'
  const adding = intent.kind === 'add'
  const undo = intent.kind === 'undo'
  const decreasing = intent.kind === 'decrease'
  const [box, setBox] = useState(intent.kind === 'add' ? intent.box ?? 0 : item?.box_id ?? 0)
  const [model, setModel] = useState(editing ? item?.name ?? '' : '')
  const [compatibility, setCompatibility] = useState(editing ? item?.compatible_models.join('; ') ?? '' : '')
  const [quantity, setQuantity] = useState('1')
  const [review, setReview] = useState(decreasing || undo)
  const [attempted, setAttempted] = useState(false)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const [error, setError] = useState('')
  const [id] = useState(requestId)

  const existing = adding && model ? findInBox(items, box, model) : undefined
  const suggestions = adding && box && model.trim() && !existing
    ? items.filter((candidate) => candidate.box_id === box && matches(candidate, model)).sort(alphabetical).slice(0, 5) : []
  const name = model.trim()
  const models = splitModels(compatibility)
  const amount = wholeNumber(quantity, 1)
  const selectedBox = boxes.find((candidate) => candidate.id === box)
  const affected = item ?? existing
  const old = affected?.quantity ?? 0
  const next = decreasing ? Math.max(0, old - 1) : old + (amount ?? 0)
  const title = undo ? 'Undo change' : editing ? 'Edit item' : adding ? 'Add stock' : decreasing ? 'Decrease stock' : 'Increase stock'

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (running.current) return
    setError('')
    if ((adding || editing) && validateModels(name, models)) {
      setError(validateModels(name, models))
      return
    }
    if (adding && !selectedBox) { setError('Choose a box.'); return }
    if ((adding || intent.kind === 'increase') && amount === null) { setError('Enter a positive whole number.'); return }
    if (!review && !editing) { setReview(true); return }

    running.current = true
    setAttempted(true)
    setBusy(true)
    try {
      let entry: StockEntry
      if (intent.kind === 'undo') entry = await api.undo(intent.entry.id, id)
      else if (intent.kind === 'add') entry = await api.add({ box_id: box, name, compatible_models: models, quantity: amount! }, id)
      else if (intent.kind === 'edit') entry = await api.edit(intent.item.id, { name, compatible_models: models }, id)
      else entry = await api.change(intent.item.id, decreasing ? -1 : amount!, id)
      complete(entry)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return (
    <Modal title={title} busy={busy} close={close}>
      <form className="form-stack" onSubmit={submit}>
        {review ? (
          undo ? <p>Undo the {intent.entry.action === 'edit' ? 'model edit' : 'stock change'} for <strong>{intent.entry.model_name}</strong>? A reversal will appear in history.</p> :
            <div className="confirm-summary">
              <p>{decreasing ? 'Decrease' : 'Add to'} <strong>{affected?.name ?? name}</strong> by {count(decreasing ? 1 : amount ?? 0)}?</p>
              <div className="quantity-preview"><strong>{count(old)}</strong><span aria-hidden="true">→</span><strong>{count(next)}</strong></div>
            </div>
        ) : (
          <>
            {adding && <label><span id="stock-box-label">Box</span>
              <select aria-labelledby="stock-box-label" value={box || ''} disabled={busy} required
                onChange={(event) => { setBox(Number(event.target.value)); setModel(''); setCompatibility('') }}>
                <option value="">Choose a box</option>
                {boxes.map((candidate) => <option key={candidate.id} value={candidate.id}>Box {candidate.number} · {candidate.name}</option>)}
              </select>
            </label>}
            {(adding || editing) && (
              <>
                <label>Model name
                  <input disabled={busy || (adding && !box)} value={model} onChange={(event) => {
                    setModel(event.target.value)
                    if (adding && findInBox(items, box, event.target.value)) setCompatibility('')
                  }} placeholder="e.g. Galaxy A15" maxLength={100} required />
                </label>
                {suggestions.length > 0 && <ul className="suggestions" aria-label="Matching items">
                  {suggestions.map((candidate) => <li key={candidate.id}>
                    <button type="button" onClick={() => { setModel(candidate.name); setCompatibility('') }}>
                      <span>{candidate.name}{modelsOf(candidate).length > 1 && <small>{candidate.compatible_models.join(', ')}</small>}</span>
                      <span>{count(candidate.quantity)} left</span>
                    </button>
                  </li>)}
                </ul>}
                {existing ? <p className="field-note">This adds to <strong>{existing.name}</strong>, which has {count(existing.quantity)} left.</p> :
                  <label><span>Compatible models <small className="muted">optional</small></span>
                    <textarea disabled={busy || (adding && !box)} value={compatibility} onChange={(event) => setCompatibility(event.target.value)}
                      placeholder="Separate model names with a semicolon" rows={2} maxLength={2040} />
                  </label>}
              </>
            )}
            {!editing && <label>Quantity to add
              <input value={quantity} disabled={busy} onChange={(event) => setQuantity(event.target.value)} inputMode="numeric" pattern="[0-9]+" required />
            </label>}
          </>
        )}
        <ErrorLine message={error} />
        <div className="actions">
          {review && !undo && !decreasing && !attempted ?
            <button type="button" className="button secondary" onClick={() => setReview(false)}>Back</button> :
            <button type="button" className="button secondary" onClick={close} disabled={busy}>Cancel</button>}
          <button className={decreasing ? 'button danger' : 'button primary'} disabled={busy}>
            {busy ? 'Saving…' : review ? (undo ? 'Confirm undo' : decreasing ? 'Confirm decrease' : 'Confirm add') : editing ? 'Save item' : 'Review change'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
