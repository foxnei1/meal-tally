export function Field({
  label,
  value,
  onChange,
  text = false,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  text?: boolean
  placeholder?: string
}) {
  return (
    <label className="field">
      {label}
      <input
        type="text"
        inputMode={text ? 'text' : 'decimal'}
        autoComplete="off"
        maxLength={text ? 32 : 16}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Record<T, string>
  onChange: (value: T) => void
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(options) as T[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Record<T, string>
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="segmented">
      {(Object.keys(options) as T[]).map((key) => (
        <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>
          {options[key]}
        </button>
      ))}
    </div>
  )
}
