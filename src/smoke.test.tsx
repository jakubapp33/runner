// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { db, setSetting } from './db/db'
import { loadDemo } from './lib/demo'

let router: typeof import('./App').router
let ids: number[] = []

beforeAll(async () => {
  // brak sieci w testach
  globalThis.fetch = (async () => new Response('{}', { status: 404 })) as typeof fetch
  window.scrollTo = () => {}
  await setSetting('hr', { max: 194, rest: 50 })
  await loadDemo()
  await setSetting('goals', [
    { id: '1', kind: 'time', dist: '5k', seconds: 19 * 60 },
    { id: '2', kind: 'weekKm', km: 35 },
  ])
  ids = (await db.runs.orderBy('start').reverse().primaryKeys()) as number[]
  router = (await import('./App')).router
}, 30000)

afterEach(cleanup)

async function show(path: string, wait = 400) {
  window.location.hash = '#' + path
  await act(async () => { await router.navigate(path) })
  const r = render(<RouterProvider router={router} />)
  await act(async () => { await new Promise((res) => setTimeout(res, wait)) })
  return r
}

const routes = () => [
  '/', `/bieg/${ids[0]}`, `/bieg/${ids.find((_, i) => i > 0)}`, '/rekordy', `/porownaj?a=${ids[4]}&b=${ids[8]}`, '/porownaj', '/postep', '/trener', '/slownik', '/ustawienia', '/polacz'
]

describe('każdy ekran renderuje się bez błędów', () => {
  it('wszystkie trasy', async () => {
    for (const path of routes()) {
      const errors: unknown[] = []
      const orig = console.error
      console.error = (...a: unknown[]) => { errors.push(a) }
      const { container, unmount } = await show(path)
      console.error = orig
      const text = container.textContent ?? ''
      expect(text, path).not.toMatch(/Unexpected Application Error|Error:|undefined|NaN/)
      expect(text.length, path).toBeGreaterThan(40)
      const real = errors.filter((e) => !String((e as unknown[])[0]).includes('not wrapped in act'))
      expect(real.map((e) => String((e as unknown[])[0]).slice(0, 300)), path).toEqual([])
      unmount()
    }
  }, 60000)
})

describe('treść ekranów', () => {
  it('lista biegów: kilometry tygodnia, typy, filtr', async () => {
    const { container, getAllByText } = await show('/')
    expect(container.textContent).toContain('km w tym tygodniu')
    expect(container.textContent).toContain('Interwały')
    await act(async () => { getAllByText('Zawody')[0].click() })
    expect(container.textContent).toContain('Parkrun')
    expect(container.textContent).not.toContain('Bieg poranny')
  })
  it('szczegóły biegu: splity, momenty, strefy, rekordy', async () => {
    const race = (await db.runs.filter((r) => r.name === 'Parkrun').first())!
    const { container } = await show(`/bieg/${race.id}`)
    const t = container.textContent!
    expect(t).toContain('Kilometr po kilometrze')
    expect(t).toContain('Najtrudniejsze momenty')
    expect(t).toContain('Najwyższe tętno')
    expect(t).toContain('Strefy tętna')
    expect(t).toMatch(/Rekord 5 km: \d+:\d\d/)
    expect(t).toMatch(/szybciej niż/)
  })
  it('zmiana typu biegu ręcznie zapisuje się', async () => {
    const { getByLabelText, getByText } = await show(`/bieg/${ids[0]}`)
    await act(async () => { getByLabelText(/Typ biegu:/).click() })
    await act(async () => { getByText('Fartlek').closest('button')!.click() })
    await act(async () => { await new Promise((r) => setTimeout(r, 100)) })
    expect((await db.runs.get(ids[0]))!.type).toBe('fartlek')
  })
  it('rekordy: historia z poprzednim wynikiem', async () => {
    const { container, getAllByText } = await show('/rekordy')
    expect(container.textContent).toContain('5 km')
    expect(container.textContent).toContain('Najdłuższy bieg')
    await act(async () => { getAllByText(/Historia rekordów/)[0].click() })
    expect(container.textContent).toMatch(/−\d+( s|:\d\d)/)
  })
  it('porównanie: podsumowanie zysku czasu', async () => {
    const { container } = await show(`/porownaj?a=${ids[4]}&b=${ids[8]}`)
    expect(container.textContent).toContain('Gdzie był zysk czasu')
    expect(container.textContent).toMatch(/szybszy o|ten sam czas/)
  })
  it('postęp: cele, forma, prognozy', async () => {
    const { container } = await show('/postep')
    const t = container.textContent!
    expect(t).toContain('5 km poniżej 19:00')
    expect(t).toContain('35 km w tygodniu')
    expect(t).toContain('Prognoza wyników')
    expect(t).toContain('Półmaraton')
  })
  it('trener: następny trening i 80/20', async () => {
    const { container } = await show('/trener')
    expect(container.textContent).toMatch(/Następny|Jutro/)
    expect(container.textContent).toContain('Spokojnie')
    expect(container.textContent).toMatch(/\d:\d\d–\d:\d\d/)
  })
  it('słownik: wyszukiwanie', async () => {
    const { container, getByLabelText } = await show('/slownik')
    fireEvent.change(getByLabelText('Szukaj w słowniku'), { target: { value: 'kadencja' } })
    expect(container.textContent).toContain('kroków na minutę')
    expect(container.textContent).not.toContain('Fartlek')
  })
  it('łączenie z Garminem: kreator z adresem strony klucza', async () => {
    const { container, getByText } = await show('/polacz')
    expect(container.textContent).toMatch(/Krok 1 z 3/)
    await act(async () => { getByText('Mam ikonę, dalej').click() })
    expect(container.textContent).toContain('connect.garmin.com/app/settings/personalApiToken')
    await act(async () => { getByText('Mam skopiowany klucz, dalej').click() })
    expect(container.textContent).toContain('Wklej klucz')
  })
})
