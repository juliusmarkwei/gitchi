import { expect, test } from 'claude-code/testing'

const scene = (position?: string) => ({
  pet: { name: 'Biscuit', hatchedAt: 0, position },
  summary: { lastMeal: null, eaten: 12, streak: 0, unpushed: 0 },
  now: 1,
})

const BESIDE = {
  plugin: 'gitchi',
  component: 'BesidePrompt',
  surface: 'terminal',
  props: { maxColumns: 30, floatRows: 8, floatColumns: 40, isWorking: false, view: {} },
} as const

const UNDERLAY = {
  plugin: 'gitchi',
  component: 'Underlay',
  surface: 'terminal',
  props: { columns: 110, rows: 34, isWorking: false, view: {} },
} as const

const cases = [
  [undefined, 1, 0],
  ['bottom-right', 1, 0],
  ['top-left', 0, 1],
  ['top-right', 0, 1],
  ['bottom-left', 0, 1],
  ['off', 0, 0],
] as const

for (const [position, beside, underlay] of cases) {
  test(`position ${position ?? 'unset'} draws the pet in one place at most`, async ($, on) => {
    on('state.get', () => ({ value: { value: { shape: 'scene-1', value: scene(position) }, version: 1 } }))
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>engine</Text>
    })
    for (const [target, count] of [[BESIDE, beside], [UNDERLAY, underlay]] as const) {
      const ui = await $.ui.mount(target)
      expect((await ui.find({ type: 'Client' })) ? 1 : 0).toBe(count)
      await ui.unmount()
    }
  })
}
