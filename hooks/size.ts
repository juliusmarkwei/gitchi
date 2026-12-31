import type { Size } from '../src/pet.ts'

const MODEL_ROWS: Record<Size, number> = { small: 5, medium: 7, large: 11 }

export function measure(size: Size = 'medium') {
  const modelRows = MODEL_ROWS[size]
  return { modelRows, rows: modelRows + 1, columns: modelRows * 2 + 2 }
}
