import { useMemo, useRef, useState } from 'react'
import type { Box, Item } from './models'
import { alphabetical, count, matches } from './models'
import type { StockIntent } from './StockDialog'
import { BoxIcon, Icon, SearchIcon } from './ui'

type InventoryProps = {
  boxes: Box[]
  items: Item[]
  act: (intent: StockIntent) => void
  online: boolean
}

export function StockRows({ items, boxes, act, online, showBox = false }: InventoryProps & { showBox?: boolean }) {
  return (
    <ul className="stock-list">
      {items.map((item) => {
        const box = showBox ? boxes.find((entry) => entry.id === item.box_id) : undefined
        return (
          <li className="stock-row" key={item.id}>
            <div className="stock-name">
              <strong>{item.name}</strong>
              {item.compatible_models.length > 0 && <small>Also fits {item.compatible_models.join(', ')}</small>}
              {box && <a className="box-link" href={`#box-${box.id}`}>Box {box.number} · {box.name}</a>}
            </div>
            <div className="stock-controls">
              <div className={item.quantity === 0 ? 'stock-quantity empty' : 'stock-quantity'}>
                <strong>{count(item.quantity)}</strong><small>{item.quantity === 0 ? 'Out of stock' : 'left'}</small>
              </div>
              <button className="icon-button stock-step" aria-label={`Decrease ${item.name}`} disabled={!online || item.quantity === 0}
                onClick={() => act({ kind: 'decrease', item })}><Icon name="remove" /></button>
              <button className="icon-button stock-step plus" aria-label={`Increase ${item.name}`} disabled={!online}
                onClick={() => act({ kind: 'increase', item })}><Icon name="add" /></button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function Inventory({ boxes, items, act, online }: InventoryProps) {
  const [query, setQuery] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const overview = useMemo(() => {
    const byBox = new Map<number, { models: number; covers: number }>()
    let covers = 0
    for (const item of items) {
      const box = byBox.get(item.box_id) ?? { models: 0, covers: 0 }
      box.models++
      box.covers += item.quantity
      byBox.set(item.box_id, box)
      covers += item.quantity
    }
    return { byBox, covers, sorted: [...items].sort(alphabetical) }
  }, [items])
  const searching = Boolean(query.trim())
  const results = searching ? overview.sorted.filter((item) => matches(item, query)) : []

  return <>
    <div className="page-heading inventory-heading">
      <div className="heading-action">
        <h1>Cover inventory</h1>
        <button className="button primary add-button" onClick={() => act({ kind: 'add' })} disabled={!online}>
          <Icon name="add" /> Add stock
        </button>
      </div>
      <p>Find and update stock across all five boxes.</p>
    </div>
    <section className="search-panel" aria-labelledby="search-heading">
      <div className="search-orbit" aria-hidden="true"><i /><i /></div>
      <div className="search-content">
        <h2 id="search-heading">Find a phone cover</h2>
        <div className="search-field">
          <SearchIcon />
          <input ref={searchInput} type="search" aria-label="Search phone models" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a model, e.g. A15" />
          {searching && <button type="button" className="icon-button clear-search" aria-label="Clear search" onClick={() => { setQuery(''); searchInput.current?.focus() }}><Icon name="close" /></button>}
        </div>
        <p>Search by the main model or any compatible model.</p>
      </div>
    </section>

    {searching ? (
      <section className="section-block" aria-labelledby="results-heading">
        <div className="section-heading">
          <h2 id="results-heading">Search results</h2>
          <span className="section-count" role="status">{count(results.length)} found</span>
        </div>
        {results.length ? <StockRows boxes={boxes} items={results} act={act} online={online} showBox /> :
          <p className="empty-panel">No covers match <strong>{query.trim()}</strong>.</p>}
      </section>
    ) : (
      <section className="section-block" aria-labelledby="boxes-heading">
        <div className="section-heading">
          <h2 id="boxes-heading">Stock boxes</h2>
          <span className="section-count">{count(items.length)} models · {count(overview.covers)} covers</span>
        </div>
        <div className="box-grid">
          {boxes.map((box) => {
            const { models, covers } = overview.byBox.get(box.id) ?? { models: 0, covers: 0 }
            return (
              <a className="box-card" key={box.id} data-box={box.number} href={`#box-${box.id}`}>
                <span className="box-symbol"><BoxIcon /></span>
                <div className="box-card-content">
                  <div className="box-card-title">
                    <span className="box-label">Box {box.number}</span>
                    <h3>{box.name}</h3>
                  </div>
                  <span className="box-card-count">{count(models)} {models === 1 ? 'model' : 'models'} · {count(covers)} left</span>
                </div>
                <span className="box-arrow"><Icon name="chevron_right" /></span>
              </a>
            )
          })}
        </div>
      </section>
    )}
  </>
}

export function BoxScreen({ box, ...inventory }: InventoryProps & { box: Box }) {
  const items = inventory.items.filter((item) => item.box_id === box.id).sort(alphabetical)
  const total = items.reduce((sum, item) => sum + item.quantity, 0)
  return <>
    <a className="back-link" href="#stock"><Icon name="arrow_back" /> Stock boxes</a>
    <div className="page-heading box-heading">
      <div>
        <span className="box-label">Box {box.number}</span>
        <h1>{box.name}</h1>
        <p>{count(items.length)} {items.length === 1 ? 'stock item' : 'stock items'} · {count(total)} covers left</p>
      </div>
      <button className="button primary add-button" onClick={() => inventory.act({ kind: 'add', box: box.id })} disabled={!inventory.online}>
        <Icon name="add" /> Add stock
      </button>
    </div>
    {items.length ? <StockRows {...inventory} items={items} /> : <p className="empty-panel">This box has no models yet.</p>}
  </>
}
