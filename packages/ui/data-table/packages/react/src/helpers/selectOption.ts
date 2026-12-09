// selectOption.ts — pure helpers for select editors (built-in and EditorSelect).
//
// G-12: a select whose current value is not among its options SHOWS the first option (a native
// <select> cannot show "nothing" once it has options), so Enter on what the user sees must commit
// that first option — it committed the old value (built-in: no write) or '' (EditorSelect).
// C-11: a <select> reads back a STRING, so an option whose value is a number or boolean was
// written back as its string. The commit maps the DOM string back to the option's own value.

type Option = { value: unknown; label?: unknown }

// The option matching raw: the same value first, else the same string (the DOM's read-back).
const matchOption = (options: any, raw: unknown): Option | null => {
  const list: Option[] = Array.isArray(options) ? options : []
  for (let i = 0; i < list.length; i++) if (list[i] && list[i].value === raw) return list[i]
  if (raw == null) return null
  const s = String(raw)
  for (let i = 0; i < list.length; i++) if (list[i] && String(list[i].value) === s) return list[i]
  return null
}

// The value a select editor commits for raw: the matching option's own value, else the first
// option's (what the control shows). With no options, raw unchanged.
const selectCommitValue = (options: any, raw: unknown): unknown => {
  const list: Option[] = Array.isArray(options) ? options : []
  if (list.length === 0) return raw
  const m = matchOption(list, raw)
  return m ? m.value : list[0].value
}

// The string a <select> binds for raw (the option it shows).
const selectShownValue = (options: any, raw: unknown): string => {
  const v = selectCommitValue(options, raw)
  return v == null ? '' : String(v)
}

export { matchOption, selectCommitValue, selectShownValue }
