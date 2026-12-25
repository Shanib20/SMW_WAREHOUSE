import { useEffect, useState } from 'react'
import { historyPageSize } from './api'
import type { StockApi } from './api'
import { count, errorText } from './models'
import type { Action, Box, HistoryFilter, Profile, StockEntry } from './models'
import { ErrorLine } from './ui'

const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
})
const actionLabels: Record<Action, string> = {
  create: 'New item', increase: 'Stock added', decrease: 'Stock decreased',
  undo: 'Undo', edit: 'Item edited', import: 'CSV import',
}

export function History({ api, boxes, owner, refresh, online, undo }: {
  api: StockApi; boxes: Box[]; owner: boolean; refresh: number; online: boolean; undo: (entry: StockEntry) => void
}) {
  const [filter, setFilter] = useState<HistoryFilter>({ user: '', date: '' })
  const [page, setPage] = useState(0)
  const [entries, setEntries] = useState<StockEntry[]>([])
  const [people, setPeople] = useState<Profile[]>([])
  const [error, setError] = useState('')
  const [peopleError, setPeopleError] = useState('')
  const [working, setWorking] = useState(true)

  useEffect(() => {
    if (!owner) return
    let alive = true
    void api.staff().then((list) => { if (alive) setPeople(list) })
      .catch((failure: unknown) => { if (alive) setPeopleError(errorText(failure)) })
    return () => { alive = false }
  }, [api, owner])

  useEffect(() => {
    let alive = true
    setWorking(true)
    setError('')
    void api.history(filter, page, owner ? 'all' : 'own').then((data) => {
      if (alive) setEntries(data)
    }).catch((failure: unknown) => {
      if (alive) { setEntries([]); setError(errorText(failure)) }
    }).finally(() => {
      if (alive) setWorking(false)
    })
    return () => { alive = false }
  }, [api, filter, page, owner, refresh])

  return <>
    <div className="page-heading">
      <div><h1>{owner ? 'Stock history' : 'My changes'}</h1>
        <p>{owner ? 'Review inventory updates and reverse a change when needed.' : 'Review or undo your own stock updates.'}</p></div>
    </div>
    <div className={owner ? 'filter-bar' : 'filter-bar staff-filter'}>
      {owner && <label>Person
        <select value={filter.user} onChange={(event) => { setPage(0); setFilter({ ...filter, user: event.target.value }) }}>
          <option value="">Everyone</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.phone}</option>)}
        </select>
      </label>}
      <label>Date (India time)
        <input type="date" value={filter.date} onChange={(event) => { setPage(0); setFilter({ ...filter, date: event.target.value }) }} />
      </label>
      {(filter.user || filter.date) && <button className="text-button" onClick={() => { setPage(0); setFilter({ user: '', date: '' }) }}>Clear filters</button>}
    </div>
    <ErrorLine message={error || peopleError} />
    {entries.length > 0 && <ul className="stock-list history-list">
      {entries.map((entry) => (
        <li className="history-row" key={entry.id}>
          <div className="history-row-top">
            <div className="stock-name">
              <strong>{entry.model_name}</strong>
              <small>{entry.actor_name} · Box {boxes.find((box) => box.id === entry.box_id)?.number ?? entry.box_id}</small>
              <time dateTime={entry.created_at}>{dateTime.format(new Date(entry.created_at))} IST</time>
            </div>
            <span className={`action-tag action-${entry.action}`}>{actionLabels[entry.action]}</span>
          </div>
          <div className="history-row-footer">
            <span className="history-quantity">{count(entry.old_qty)} → {count(entry.new_qty)}</span>
            {entry.undone ? <span className="history-status">Undone</span> : entry.action === 'undo' ?
              <span className="history-status">Reversal logged</span> :
              <button className="button secondary compact" onClick={() => undo(entry)} disabled={!online}>Undo</button>}
          </div>
        </li>
      ))}
    </ul>}
    {!entries.length && !error && <p className="empty-panel" role="status">{working ? 'Loading history…' : 'No changes for this selection.'}</p>}
    {(page > 0 || entries.length === historyPageSize) && <div className="pager">
      <button className="button secondary compact" disabled={page === 0 || working} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button className="button secondary compact" disabled={entries.length < historyPageSize || working} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </>
}
