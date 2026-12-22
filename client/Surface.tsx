import { useEffect, useState, type ReactNode } from 'react'
import {
  A2uiSurface,
  createComponentImplementation as implement,
  type ReactComponentImplementation,
} from '@a2ui/react'
import { Catalog, MessageProcessor, type ResolvedChildRef, type SurfaceModel } from '@a2ui/web_core'
import {
  basicCatalog,
  ButtonApi,
  CardApi,
  CheckBoxApi,
  ChoicePickerApi,
  ColumnApi,
  DateTimeInputApi,
  DividerApi,
  RowApi,
  TextApi,
  TextFieldApi,
} from '@a2ui/web_core/v0_9/basic_catalog'
import type { SurfaceMessages } from '../shared/a2ui.js'
import './surface.css'

function children(ids: (string | ResolvedChildRef)[], build: (id: string, path?: string) => ReactNode) {
  return ids.map((child) => {
    const { id, basePath } = typeof child === 'string' ? { id: child, basePath: undefined } : child
    return (
      <div className="ui-cell" key={id}>
        {build(id, basePath)}
      </div>
    )
  })
}

// Only the compiled subset is registered. No URL, HTML, Markdown, function
// calls, scripting or external resources, even when replaying an old surface.
const catalog = new Catalog(basicCatalog.id, basicCatalog.protocolVersion, [
  implement(RowApi, ({ props, buildChild }) => (
    <div className="ui-row">{children(props.children, buildChild)}</div>
  )),
  implement(ColumnApi, ({ props, buildChild }) => (
    <div className="ui-column">{children(props.children, buildChild)}</div>
  )),
  implement(CardApi, ({ props, buildChild }) => (
    <div className="ui-card">{buildChild(props.child)}</div>
  )),
  implement(DividerApi, () => <hr />),
  implement(TextApi, ({ props }) => {
    const variant = props.variant ?? 'body'
    const Tag = variant === 'body' || variant === 'caption' ? 'span' : variant
    return <Tag className={`ui-text ui-${variant}`}>{props.text}</Tag>
  }),
  implement(ButtonApi, ({ props, buildChild }) => (
    <button
      className={`ui-action ui-${props.variant}`}
      type="button"
      onClick={() => void props.action()}
    >
      {buildChild(props.child)}
    </button>
  )),
  implement(TextFieldApi, ({ props }) => (
    <label className="ui-field">
      {props.label}
      {props.variant === 'longText' ? (
        <textarea rows={4} value={props.value ?? ''} onChange={(e) => props.setValue(e.target.value)} />
      ) : (
        <input
          type={
            props.variant === 'obscured' ? 'password' : props.variant === 'number' ? 'number' : 'text'
          }
          autoComplete="off"
          value={props.value ?? ''}
          onChange={(e) => props.setValue(e.target.value)}
        />
      )}
    </label>
  )),
  implement(DateTimeInputApi, ({ props }) => (
    <label className="ui-field">
      {props.label}
      <input
        type={props.enableDate ? 'date' : 'time'}
        value={props.value ?? ''}
        onChange={(e) => props.setValue(e.target.value)}
      />
    </label>
  )),
  implement(CheckBoxApi, ({ props }) => (
    <label className="ui-check">
      <input type="checkbox" checked={props.value} onChange={(e) => props.setValue(e.target.checked)} />
      {props.label}
    </label>
  )),
  implement(ChoicePickerApi, ({ props }) => (
    <label className="ui-field">
      {props.label}
      <select
        value={props.value?.[0] ?? ''}
        onChange={(e) => props.setValue(e.target.value ? [e.target.value] : [])}
      >
        <option value="" />
        {props.options.map((option: { value: string; label: string }) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )),
])

export function Surface({ messages }: { messages: SurfaceMessages }) {
  const [surface, setSurface] = useState<SurfaceModel<ReactComponentImplementation>>()
  const [preview, setPreview] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    const processor = new MessageProcessor([catalog], () => {
      setPreview(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setPreview(false), 3200)
    })
    setPreview(false)
    processor.processMessages(messages)
    setSurface(processor.model.surfacesMap.get(messages[0].createSurface.surfaceId))
    return () => {
      window.clearTimeout(timer)
      processor.dispose()
    }
  }, [messages])
  return (
    <div className="ui-surface">
      {surface && <A2uiSurface surface={surface} />}
      {preview && (
        <div role="status" className="ui-preview-note">
          Це попередній перегляд. Дані залишилися на пристрої.
        </div>
      )}
    </div>
  )
}
