import { expect, test } from 'claude-code/testing'

const scene = (position?: string, size?: string, isElsewhere = false) => ({
  pet: { name: 'Biscuit', hatchedAt: 0, position, size },
  summary: { lastMeal: null, eaten: 12, streak: 0, unpushed: 0 },
  now: 1,
  isElsewhere,
  order: null,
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
  [undefined, undefined, 1, 0],
  [undefined, undefined, 0, 0, true],
  ['top-left', 'large', 0, 0, true],
  ['bottom-right', 'small', 1, 0],
  ['bottom-right', 'large', 0, 1],
  ['top-left', 'large', 0, 1],
  ['top-right', undefined, 0, 1],
  ['bottom-left', 'small', 0, 1],
  ['off', 'large', 0, 0],
] as const

for (const [position, size, beside, underlay, isElsewhere] of cases) {
  test(`${size ?? 'default'} pet at ${position ?? 'default'} is drawn in the right layer${isElsewhere ? ', which is none when it floats over the window' : ''}`, async ($, on) => {
    on('state.get', () => ({ value: { value: { shape: 'scene-3', value: scene(position, size, isElsewhere) }, version: 1 } }))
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
