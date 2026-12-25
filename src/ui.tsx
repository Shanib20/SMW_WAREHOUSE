import { useEffect, useId, useRef, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'

export function Logo() {
  return (
    <a className="brand" href="#stock" aria-label="Selection Mobile World home">
      <span className="brand-icon" aria-hidden="true"><i /><i /></span>
      <span>Selection <strong>Mobile World</strong></span>
    </a>
  )
}

export function Icon({ name }: { name: string }) {
  return <span className="symbol" aria-hidden="true">{name}</span>
}

export function SearchIcon() {
  return <Icon name="search" />
}

export function BoxIcon() {
  return <Icon name="inventory_2" />
}

export function PasswordField(props: Omit<ComponentProps<'input'>, 'id' | 'type'>) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  return (
    <div className="password-field">
      <label htmlFor={id}>Password</label>
      <div className="password-input">
        <input {...props} id={id} type={visible ? 'text' : 'password'} />
        <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'}
          aria-controls={id} disabled={props.disabled} onClick={() => setVisible(!visible)}>
          <Icon name={visible ? 'visibility_off' : 'visibility'} />
        </button>
      </div>
    </div>
  )
}

export function ErrorLine({ message }: { message: string }) {
  return message ? <p className="error" role="alert">{message}</p> : null
}

export function Modal({ title, children, busy, close }: { title: string; children: ReactNode; busy: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog className="modal" ref={dialog} aria-labelledby="dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close() }}>
      <div className="modal-head">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon-button" type="button" aria-label="Close dialog" disabled={busy} onClick={close}><Icon name="close" /></button>
      </div>
      {children}
    </dialog>
  )
}
