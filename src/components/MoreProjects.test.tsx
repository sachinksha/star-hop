import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { useGameStore } from '../store/gameStore'
import { MoreProjects } from './MoreProjects'
import { BUILT_IN_PROJECTS } from './projects'

const names = () => screen.getAllByRole('listitem').map((li) => li.querySelector('a')!.textContent)
const builtIn = BUILT_IN_PROJECTS.projects.filter((p) => p.show && p.id !== 'star-hop').map((p) => p.name)

afterEach(() => {
  useGameStore.getState().abort()
})

describe('MoreProjects', () => {
  it('shows the built-in list straight away, without this game', () => {
    render(<MoreProjects source="" />)
    expect(names()).toEqual(builtIn)
    expect(names()).not.toContain('Star Hop')
    expect(screen.getByRole('heading', { name: 'More by Sachin' })).toBeInTheDocument()
  })

  it('keeps the built-in list when the collector is blocked or fails', async () => {
    const blocked = vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('Failed to fetch')))
    render(<MoreProjects source="https://collector.example" fetchList={blocked} />)
    await vi.waitFor(() => expect(blocked).toHaveBeenCalledWith('https://collector.example/v1/projects'))
    expect(names()).toEqual(builtIn)
  })

  it('switches to the fetched list, games first, with a ref on links to other sites', async () => {
    const list = {
      author: { name: 'Sachin Kiran Shah', github: 'https://github.com/sachinksha' },
      projects: [
        { id: 'notes', kind: 'writing', name: 'Notes', blurb: 'Writing', url: 'https://github.com/sachinksha/notes', source: '', show: true },
        { id: 'new-game', kind: 'game', name: 'New Game', blurb: 'Just out', url: 'https://new.example/', source: '', show: true },
        { id: 'hidden', kind: 'game', name: 'Hidden', blurb: 'Half done', url: 'https://hidden.example/', source: '', show: false },
      ],
    }
    const fetchList = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(list)))
    render(<MoreProjects source="https://collector.example/" fetchList={fetchList} />)
    await vi.waitFor(() => expect(names()).toEqual(['New Game', 'Notes']))
    expect(screen.getByRole('link', { name: 'New Game' })).toHaveAttribute('href', 'https://new.example/?ref=star-hop')
    expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute('href', 'https://github.com/sachinksha/notes')
  })
})

describe('footer', () => {
  it('opens the project list from any screen, even mid-game', () => {
    useGameStore.getState().start([
      { color: 'red', kind: 'human' },
      { color: 'green', kind: 'bot' },
    ])
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'More by Sachin' }))
    const sheet = screen.getByRole('dialog', { name: 'More by Sachin' })
    expect(sheet).toHaveTextContent('Ludo')
    expect(sheet).toHaveTextContent('Spicy Rummy')
  })
})
