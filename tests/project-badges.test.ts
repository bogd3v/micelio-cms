import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { createImage } from './helpers/response-fields-seed-base'
import { elementAt } from './helpers/elements'
import { ABOUT_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `about.project` gains `badges`, a repeatable `shared.badge`, next to `stack`, which stays as it is
// (#472, first pull request). Nothing moves: no migration, and a project stored before has no badges.

const ABOUT_UID = 'api::about.about'
const FRONTEND_KEY = 'project-badges-frontend-token-0123456789abcdef'

type Data = Record<string, unknown>
type Project = Data & { stack: Data[]; badges: Data[] }

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  update(params: Data): Promise<unknown>
  findFirst(): Promise<{ documentId: string } | null>
  delete(params: Data): Promise<unknown>
}

/** The query of a frontend that reads the badges; `customIcon` is 3 levels, the default limit. */
const WITH_BADGES = {
  blocks: {
    on: {
      'about.projects': {
        populate: {
          projects: { populate: { stack: true, badges: { populate: { customIcon: true } } } },
        },
      },
    },
  },
}

describe('the badges of about.project added by #472', () => {
  const documents = () => strapi.documents(ABOUT_UID) as unknown as Documents
  const savedEnv = { ...process.env }
  let mark: number

  const blocksOf = (project: Data) => [
    { __component: 'about.statement', statement: 'Before the projects' },
    {
      __component: 'about.projects',
      projects: [{ title: 'First' }, { title: 'Second', ...project }],
    },
  ]
  /** Replaces the About page with one whose second project is `project`. */
  const create = async (project: Data) => {
    const stored = await documents().findFirst()
    if (stored) await documents().delete({ documentId: stored.documentId })
    return documents().create({ data: { title: 'About', blocks: blocksOf(project) } })
  }
  /** The second project, as the content API answers `populate` to the frontend. */
  const served = async (populate: unknown): Promise<Project> => {
    const res: Answer<{ data: { blocks: (Data & { projects?: Project[] })[] } }> = await request(
      strapi.server.httpServer
    )
      .get('/api/about')
      .set('Authorization', `Bearer ${FRONTEND_KEY}`)
      .query({ populate })
      .expect(200)
    const block = res.body.data.blocks.find(({ __component }) => __component === 'about.projects')
    return elementAt(block!.projects!, 1)
  }

  beforeAll(async () => {
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    // The default limit, whatever the environment of the run sets.
    delete process.env.POPULATE_MAX_DEPTH
    await setupStrapi()
    mark = await createImage('project-mark.png')
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...savedEnv }
  })

  it('a project stores badges next to stack', async () => {
    const stack = [{ name: 'Fedify' }, { name: 'Strapi' }]
    await create({
      stack,
      badges: [
        { label: 'New', icon: 'rocket', url: 'https://example.com/new' },
        { label: 'PostgreSQL', customIcon: mark },
        { label: 'Plain' },
      ],
    })
    const project = await served(WITH_BADGES)
    expect(project.stack).toMatchObject(stack)
    expect(project.badges).toMatchObject([
      { label: 'New', icon: 'rocket', customIcon: null, url: 'https://example.com/new' },
      { label: 'PostgreSQL', icon: null, customIcon: { url: '/uploads/project-mark.png' } },
      { label: 'Plain', icon: null, customIcon: null, url: null },
    ])

    // The query the frontend sends today does not ask for the badges: the same keys as before.
    const today = await served(ABOUT_POPULATE)
    expect(today.stack).toMatchObject(stack)
    expect(Object.keys(today).sort()).toEqual([
      'description',
      'eyebrow',
      'facts',
      'featured',
      'id',
      'links',
      'meta',
      'stack',
      'title',
      'visual',
      'visualCaption',
    ])
  })

  it('a project saved with only stack has no badges', async () => {
    await create({ stack: [{ name: 'Fedify' }] })
    expect(await served(WITH_BADGES)).toMatchObject({ stack: [{ name: 'Fedify' }], badges: [] })
  })

  it('refuses a badge with both an icon and a custom icon, and stores nothing', async () => {
    const badges = [{ label: 'Plain' }, { label: 'Both', icon: 'rocket', customIcon: mark }]
    const refused = {
      name: 'ValidationError',
      details: {
        errors: [
          expect.objectContaining({
            path: ['blocks', '1', 'projects', '1', 'badges', '1', 'customIcon'],
          }),
        ],
      },
    }
    await expect(create({ badges })).rejects.toMatchObject(refused)
    expect(await documents().findFirst()).toBeNull()

    const { documentId } = await create({ badges: [{ label: 'Kept', icon: 'leaf' }] })
    await expect(
      documents().update({ documentId, data: { blocks: blocksOf({ badges }) } })
    ).rejects.toMatchObject(refused)
    expect((await served(WITH_BADGES)).badges).toMatchObject([
      { label: 'Kept', icon: 'leaf', customIcon: null },
    ])
  })

  it('refuses a badge icon that is not a name of the catalogue', async () => {
    await expect(
      create({ badges: [{ label: 'New', icon: 'not-an-icon-of-the-catalogue' }] })
    ).rejects.toMatchObject({ name: 'ValidationError', details: { code: 'iconInvalid' } })
  })
})
