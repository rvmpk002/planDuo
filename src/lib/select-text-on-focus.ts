const selectableInputTypes = new Set(['text', 'search', 'url', 'tel', 'password'])

export function selectTextOnFocus(target: EventTarget | null) {
  if (target instanceof HTMLTextAreaElement && !target.readOnly) {
    target.select()
    return
  }
  if (
    target instanceof HTMLInputElement &&
    selectableInputTypes.has(target.type) &&
    !target.readOnly
  ) {
    target.select()
  }
}
