import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { t } from '../i18n'

/** A turning ring and what the app is doing, while something takes longer than a blink (D88). */
export function Waiting({ children }: { children: string }) {
  return (
    <span className="ui-waiting">
      <span className="ui-ring" aria-hidden="true" />
      {children}
    </span>
  )
}

type ButtonProps = ComponentProps<'button'> & { variant?: 'solid' | 'outline' | 'quiet'; busy?: string | false }

/** `busy` says what the tap has started. It takes the place of the label until that is done, and the button takes no other tap. */
export function Button({ variant = 'solid', className = '', busy, disabled, children, ...props }: ButtonProps) {
  return (
    <>
      <button
        type="button"
        className={`ui-button ui-button--${variant} ${busy ? 'ui-button--busy' : ''} ${className}`}
        disabled={disabled || !!busy}
        {...props}
      >
        {busy ? <Waiting>{busy}</Waiting> : children}
      </button>
      {/* Screen readers do not speak up when the text inside a button changes. */}
      {busy && (
        <span className="ui-sr" role="status">
          {busy}
        </span>
      )}
    </>
  )
}

interface GroupProps {
  legend: string
  hideLegend?: boolean
}

function Group({ legend, hideLegend, className, children }: GroupProps & { className: string; children: ReactNode }) {
  return (
    <fieldset className="ui-group">
      <legend className={hideLegend ? 'ui-sr' : 'ui-legend'}>{legend}</legend>
      <div className={className}>{children}</div>
    </fieldset>
  )
}

export function ChoiceGroup({ children, ...group }: GroupProps & { children: ReactNode }) {
  return (
    <Group {...group} className="ui-stackv">
      {children}
    </Group>
  )
}

type ChoiceRowProps = Omit<ComponentProps<'input'>, 'type'> & { label: string; hint?: string; cost?: string }

/** The whole row is the radio button. */
export function ChoiceRow({ label, hint, cost, ...input }: ChoiceRowProps) {
  const id = useId()
  return (
    <label className="ui-choice">
      <input type="radio" aria-labelledby={`${id}l`} aria-describedby={`${id}h ${id}c`} {...input} />
      <span className="ui-dot" aria-hidden="true" />
      <span className="ui-choice-text">
        <b id={`${id}l`}>{label}</b>
        {hint && <small id={`${id}h`}>{hint}</small>}
      </span>
      {cost && (
        <em id={`${id}c`} className="ui-cost">
          {cost}
        </em>
      )}
    </label>
  )
}

/** A tick box with its sentence, for consent and yes or no settings. */
export function CheckRow({ label, hint, ...input }: Omit<ComponentProps<'input'>, 'type'> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <label className="ui-tick">
      <input type="checkbox" aria-labelledby={`${id}l`} aria-describedby={hint ? `${id}h` : undefined} {...input} />
      <span className="ui-choice-text">
        <b id={`${id}l`}>{label}</b>
        {hint && <small id={`${id}h`}>{hint}</small>}
      </span>
    </label>
  )
}

export function ToggleRow({ label, included, onChange }: { label: string; included: boolean; onChange: (included: boolean) => void }) {
  const id = useId()
  return (
    <label className="ui-toggle">
      <input type="checkbox" checked={included} onChange={(e) => onChange(e.target.checked)} aria-labelledby={`${id}l`} aria-describedby={`${id}s`} />
      <span id={`${id}l`}>{label}</span>
      <span id={`${id}s`} className="ui-toggle-state">
        {included ? t('Included') : t('Left out')}
      </span>
    </label>
  )
}

function Radios<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value?: T; onChange: (value: T) => void }) {
  const name = useId()
  return options.map((o) => (
    <label key={o.value} className="ui-chip">
      <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
      <span>{o.label}</span>
    </label>
  ))
}

type ChipGroupProps<T> = GroupProps & { options: { value: T; label: string }[]; value?: T; onChange: (value: T) => void }

export function ChipGroup<T extends string | number>({ legend, hideLegend, ...radios }: ChipGroupProps<T>) {
  return (
    <Group legend={legend} hideLegend={hideLegend} className="ui-chips">
      <Radios {...radios} />
    </Group>
  )
}

type ScaleProps = GroupProps & { max: 4 | 5 | 7; value?: number; onChange: (value: number) => void; lowLabel?: string; highLabel?: string }

export function ScalePicker({ max, value, onChange, lowLabel, highLabel, ...group }: ScaleProps) {
  const options = Array.from({ length: max }, (_, i) => ({ value: i + 1, label: String(i + 1) }))
  return (
    <Group {...group} className="ui-scale">
      <Radios options={options} value={value} onChange={onChange} />
      {(lowLabel || highLabel) && (
        <div className="ui-scale-ends">
          <span>{lowLabel}</span>
          <span>{highLabel}</span>
        </div>
      )}
    </Group>
  )
}

interface StepperProps {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
}

export function NumberStepper({ label, value, onChange, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1, unit }: StepperProps) {
  const id = useId()
  // What is being typed, which may not be a valid number yet.
  const [draft, setDraft] = useState<string>()
  const set = (n: number) => {
    setDraft(undefined)
    onChange(Math.min(max, Math.max(min, n)))
  }
  return (
    <div className="ui-stepper" role="group" aria-labelledby={id}>
      <span id={id} className="ui-legend">
        {unit ? `${label} (${unit})` : label}
      </span>
      <button type="button" aria-label={t('Less, {label}', { label })} disabled={value <= min} onClick={() => set(value - step)}>
        −
      </button>
      <input
        type="number"
        inputMode="decimal"
        aria-labelledby={id}
        min={min}
        max={max}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = e.target.valueAsNumber
          if (n >= min && n <= max) onChange(n)
        }}
        onBlur={() => setDraft(undefined)}
      />
      <button type="button" aria-label={t('More, {label}', { label })} disabled={value >= max} onClick={() => set(value + step)}>
        +
      </button>
    </div>
  )
}

interface Labelled {
  label: string
  hint?: string
}

function Box({ id, label, hint, children }: Labelled & { id: string; children: ReactNode }) {
  return (
    <div className="ui-field">
      <div className="ui-field-box">
        <label htmlFor={id}>{label}</label>
        {children}
      </div>
      {hint && (
        <p id={`${id}h`} className="ui-hint">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Field({ label, hint, ...input }: ComponentProps<'input'> & Labelled) {
  const id = useId()
  return (
    <Box id={id} label={label} hint={hint}>
      <input id={id} aria-describedby={hint ? `${id}h` : undefined} {...input} />
    </Box>
  )
}

export function TextArea({ label, hint, ...area }: ComponentProps<'textarea'> & Labelled) {
  const id = useId()
  return (
    <Box id={id} label={label} hint={hint}>
      <textarea id={id} rows={4} aria-describedby={hint ? `${id}h` : undefined} {...area} />
    </Box>
  )
}
