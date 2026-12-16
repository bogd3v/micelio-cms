import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { createImage } from './helpers/response-fields-seed-base'
import { waitUntil } from './helpers/wait-until'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt, present } from './helpers/elements'
import { adminUsers, pluginService, rowsOf, type Answer } from './helpers/typed-reads'

// `section.feature-item` gains `link` (`section.link`) and `badges`, a repeatable `shared.badge`
// (`label`, `icon` or `customIcon`, `url`), next to `icon`, which stays an upload (#461, first pull
// request). Nothing moves: no migration, and an item stored before reads no link and no badges.

const PAGE_UID = 'api::page.page'
const REUSABLE_BLOCK_UID = 'plugin::micelio.reusable-block'
const FRONTEND_KEY = 'feature-item-frontend-token-0123456789abcdef'
const SUPER_ADMIN = 'strapi-super-admin'

type Data = Record<string, unknown>
type Item = Data & { badges: Data[] }

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  update(params: Data): Promise<unknown>
  clone(params: Data): Promise<{ documentId: string }>
  findOne(params: Data): Promise<{ sections: (Data & { items: Item[] })[] } | null>
}

describe('the fields of section.feature-item added by #461', () => {
  const documents = (uid: string) => strapi.documents(uid as never) as unknown as Documents
  let count = 0
  /** A grid whose first item is `item`; a published grid needs three. */
  const grid = (item: Data) => ({
    __component: 'section.feature-grid',
    items: [{ title: 'First', ...item }, { title: 'Second' }, { title: 'Third' }],
  })
  const save = async (item: Data, status: 'draft' | 'published' = 'published') => {
    const slug = `feature-item-fields-${++count}`
    const site = await defaultSiteRelation(strapi)
    return documents(PAGE_UID).create({
      status,
      data: { title: slug, slug, site, sections: [grid(item)] },
    })
  }
  const sectionOf = async (documentId: string, status: 'draft' | 'published' = 'published') => {
    const badges = { populate: ['customIcon'] }
    const items = { populate: { icon: true, link: true, badges } }
    const page = await documents(PAGE_UID).findOne({
      documentId,
      status,
      populate: { sections: { on: { 'section.feature-grid': { populate: { items } } } } },
    })
    return elementAt(page!.sections, 0)
  }
  const itemOf = async (documentId: string) => elementAt((await sectionOf(documentId)).items, 0)
  /** What a save with both icons on the badge at `zone.0.items.0.badges.<index>` is refused with. */
  const bothIcons = (index: number, zone = 'sections') => ({
    name: 'ValidationError',
    details: {
      errors: [
        expect.objectContaining({
          path: [zone, '0', 'items', '0', 'badges', String(index), 'customIcon'],
        }),
      ],
    },
  })

  const saved = { ...process.env }

  beforeAll(async () => {
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    // The default limit, whatever the environment of the run sets.
    delete process.env.POPULATE_MAX_DEPTH
    await setupStrapi()
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...saved }
  })

  it('a feature item stores link and badges, and a badge takes icon or customIcon, not both', async () => {
    const icon = await createImage('feature-icon.png')
    const mark = await createImage('badge-mark.png')
    const { documentId } = await save({
      icon,
      link: { label: 'Read more', url: '/docs', icon: 'arrow-right', iconPosition: 'end' },
      badges: [
        { label: 'New', icon: 'rocket', url: 'https://example.com/new' },
        { label: 'PostgreSQL', customIcon: mark },
        { label: 'Plain' },
      ],
    })
    const item = await itemOf(documentId)
    expect(item).toMatchObject({
      icon: { id: icon, name: 'feature-icon.png' },
      link: { label: 'Read more', url: '/docs', icon: 'arrow-right', iconPosition: 'end' },
      badges: [
        { label: 'New', icon: 'rocket', customIcon: null, url: 'https://example.com/new' },
        { label: 'PostgreSQL', icon: null, customIcon: { id: mark, name: 'badge-mark.png' } },
        { label: 'Plain', icon: null, customIcon: null, url: null },
      ],
    })

    const both = { label: 'Both', icon: 'rocket', customIcon: mark }
    for (const status of ['draft', 'published'] as const) {
      await expect(save({ badges: [{ label: 'Plain' }, both] }, status)).rejects.toMatchObject(
        bothIcons(1)
      )
    }
  })

  it('saves a feature item without the new fields: no link, no badges', async () => {
    const icon = await createImage('feature-icon-only.png')
    const item = await itemOf((await save({ icon })).documentId)
    expect(item).toMatchObject({ title: 'First', icon: { id: icon }, badges: [] })
    expect(item.link ?? null).toBeNull()
  })

  it('refuses an update that adds the second icon to a stored badge, and takes one that swaps them', async () => {
    const mark = await createImage('badge-mark-update.png')
    const { documentId } = await save({
      badges: [
        { label: 'Name', icon: 'rocket' },
        { label: 'Mark', customIcon: mark },
      ],
    })
    const stored = await sectionOf(documentId, 'draft')
    const item = elementAt(stored.items, 0)
    const others = stored.items.slice(1)
    const name = elementAt(item.badges, 0)
    const own = elementAt(item.badges, 1)
    const update = (badges: Data[]) =>
      documents(PAGE_UID).update({
        documentId,
        data: {
          sections: [
            {
              __component: 'section.feature-grid',
              id: stored.id,
              items: [{ id: item.id, badges }, ...others.map(({ id }) => ({ id }))],
            },
          ],
        },
      })

    // Only the second icon is sent: Strapi keeps the stored value of the field the save omits.
    await expect(update([{ id: name.id, customIcon: mark }, { id: own.id }])).rejects.toMatchObject(
      bothIcons(0)
    )
    await expect(update([{ id: name.id }, { id: own.id, icon: 'leaf' }])).rejects.toMatchObject(
      bothIcons(1)
    )

    await update([
      { id: name.id, icon: null, customIcon: mark },
      { id: own.id, icon: 'leaf', customIcon: null },
    ])
    expect(elementAt((await sectionOf(documentId, 'draft')).items, 0).badges).toMatchObject([
      { label: 'Name', icon: null, customIcon: { id: mark } },
      { label: 'Mark', icon: 'leaf', customIcon: null },
    ])
  })

  it('a refused save stores nothing and emits no event', async () => {
    const mark = await createImage('badge-mark-rollback.png')
    const both = grid({ badges: [{ label: 'Both', icon: 'rocket', customIcon: mark }] })
    const site = await defaultSiteRelation(strapi)
    const { documentId } = await save({ badges: [{ label: 'Kept', icon: 'leaf' }] })
    const events: string[] = []
    const record = (name: string) => (payload: { entry: { slug: string } }) =>
      void events.push(`${name} ${payload.entry.slug}`)
    const off = ['entry.create', 'entry.update'].map((name) =>
      strapi.eventHub.on(name, record(name) as never)
    )
    const counts = () =>
      Promise.all(
        ['section.feature-grid', 'shared.badge', PAGE_UID].map((uid) =>
          strapi.db.query(uid).count()
        )
      )
    const before = await counts()
    const refused = {
      name: 'ValidationError',
      message: expect.stringContaining('(sections.1.items.0.badges.0.customIcon)') as unknown,
    }
    // The grid is the second block: the path counts every block of the zone.
    const sections = [{ __component: 'section.cta', title: 'Call' }, both]
    try {
      await expect(
        documents(PAGE_UID).create({
          data: { title: 'No', slug: 'refused-create', site, sections },
        })
      ).rejects.toMatchObject(refused)
      await expect(
        documents(PAGE_UID).update({ documentId, data: { slug: 'refused-update', sections } })
      ).rejects.toMatchObject(refused)
      expect(await counts()).toEqual(before)
      expect(elementAt((await sectionOf(documentId, 'draft')).items, 0).badges).toMatchObject([
        { label: 'Kept', icon: 'leaf', customIcon: null },
      ])

      await documents(PAGE_UID).update({ documentId, data: { slug: 'accepted-update' } })
      await waitUntil(() => events.includes('entry.update accepted-update'))
      expect(events.filter((event) => event.includes('refused'))).toEqual([])
    } finally {
      for (const stop of off) stop()
    }
  })

  it('the content API serves the customIcon of the badges of a page and of a reusable block', async () => {
    const customIcon = await createImage('badge-mark-http.png')
    const badges = [
      { label: 'New', icon: 'rocket', url: '/new' },
      { label: 'Mark', customIcon },
    ]
    const page = await save({ badges })
    const site = await defaultSiteRelation(strapi)
    const block = await documents(REUSABLE_BLOCK_UID).create({
      data: { name: `Features ${++count}`, site, blocks: [grid({ badges })] },
    })
    // A reusable block is editorial in the core: it is published through its transitions.
    const role = (await rowsOf<{ id: number }>('admin::role').findOne({
      where: { code: SUPER_ADMIN },
    }))!
    const admin = await adminUsers().create({
      email: 'feature-item-fields@example.test',
      firstname: 'Feature',
      lastname: 'Item',
      isActive: true,
      roles: [role.id],
    })
    for (const to of ['in_review', 'published']) {
      await pluginService<{ perform(params: object): Promise<unknown> }>(
        'micelio',
        'transitions'
      ).perform({
        uid: REUSABLE_BLOCK_UID,
        documentId: block.documentId,
        to,
        actor: { kind: 'user', id: admin.id, roles: [SUPER_ADMIN] },
      })
    }
    const file = (await strapi.db
      .query('plugin::upload.file')
      .findOne({ where: { id: customIcon } })) as { url: string }
    const get = (path: string, zone: string, documentId: string) =>
      request(strapi.server.httpServer)
        .get(path)
        .query({
          filters: { documentId },
          populate: {
            [zone]: {
              on: {
                'section.feature-grid': {
                  populate: { items: { populate: { badges: { populate: { customIcon: true } } } } },
                },
              },
            },
          },
        })
        .set({ Authorization: `Bearer ${FRONTEND_KEY}` })

    for (const [path, zone, documentId] of [
      ['/api/pages', 'sections', page.documentId],
      ['/api/reusable-blocks', 'blocks', block.documentId],
    ] as const) {
      const res: Answer<{ data: Record<string, { items: { badges: unknown }[] }[]>[] }> = await get(
        path,
        zone,
        documentId
      )
      expect([path, res.status]).toEqual([path, 200])
      const entry = elementAt(res.body.data, 0)
      const first = elementAt(present(entry[zone], zone), 0)
      expect(elementAt(first.items, 0).badges).toMatchObject([
        { label: 'New', icon: 'rocket', url: '/new', customIcon: null },
        { label: 'Mark', icon: null, url: null, customIcon: { url: file.url } },
      ])
    }
  })

  it('refuses both icons in the duplicate of a page and in a reusable block', async () => {
    const badges = [
      { label: 'Both', icon: 'rocket', customIcon: await createImage('badge-mark-both.png') },
    ]
    const { documentId } = await save({})
    await expect(
      documents(PAGE_UID).clone({
        documentId,
        data: { slug: 'feature-item-fields-clone', sections: [grid({ badges })] },
      })
    ).rejects.toMatchObject(bothIcons(0))

    const site = await defaultSiteRelation(strapi)
    const block = (item: Data) =>
      documents(REUSABLE_BLOCK_UID).create({
        data: { name: `Features ${++count}`, site, blocks: [grid(item)] },
      })
    await expect(block({ badges })).rejects.toMatchObject(bothIcons(0, 'blocks'))
    await expect(block({ badges: [{ label: 'New', icon: 'rocket' }] })).resolves.toBeTruthy()
  })

  it('refuses a badge icon that is not a name of the catalogue', async () => {
    await expect(
      save({ badges: [{ label: 'New', icon: 'not-an-icon-of-the-catalogue' }] }, 'draft')
    ).rejects.toMatchObject({
      name: 'ValidationError',
      details: { code: 'iconInvalid', field: 'icon', path: 'sections.0.items.0.badges.0.icon' },
    })
  })

  it.each([
    ['no label', { icon: 'rocket' }],
    ['a url that is not a link', { label: 'New', url: 'javascript:alert(1)' }],
  ])('refuses to publish a badge with %s', async (_case, badge) => {
    await expect(save({ badges: [badge] })).rejects.toMatchObject({ name: 'ValidationError' })
  })

  // Every form in which the Document Service takes a media value, against what Strapi ends up
  // storing (`mapRelation` of @strapi/core, `toAssocs`, `attachRelations` and `updateRelations` of
  // @strapi/database, `prepareCloneData` for a clone): a file that stays is refused beside an icon,
  // and a form that leaves none is accepted.
  describe('the forms of a customIcon', () => {
    interface File {
      id: number
      documentId: string
    }
    const REFERENCES: ((file: File) => unknown)[] = [
      ({ id }) => id,
      ({ id }) => String(id),
      ({ id }) => ({ id }),
      ({ documentId }) => documentId,
      ({ documentId }) => ({ documentId }),
    ]
    const SETS: Record<string, (reference: unknown) => unknown> = {
      x: (x) => x,
      '[x]': (x) => [x],
      '{ set: x }': (x) => ({ set: x }),
      '{ set: [x] }': (x) => ({ set: [x] }),
    }
    const CONNECTS: typeof SETS = {
      '{ connect: x }': (x) => ({ connect: x }),
      '{ connect: [x] }': (x) => ({ connect: [x] }),
      '{ connect: [x], disconnect: [x] }': (x) => ({ connect: [x], disconnect: [x] }),
    }
    const DISCONNECTS: typeof SETS = {
      '{ disconnect: x }': (x) => ({ disconnect: x }),
      '{ disconnect: [x] }': (x) => ({ disconnect: [x] }),
      '{ connect: [], disconnect: [x] }': (x) => ({ connect: [], disconnect: [x] }),
    }
    /** The forms that name no file. */
    const EMPTY: Record<string, Data> = {
      omitted: {},
      null: { customIcon: null },
      '[]': { customIcon: [] },
      '{}': { customIcon: {} },
      '{ set: [] }': { customIcon: { set: [] } },
      '{ set: null }': { customIcon: { set: null } },
      '{ connect: [] }': { customIcon: { connect: [] } },
      '{ disconnect: [] }': { customIcon: { disconnect: [] } },
      '{ connect: [], disconnect: [] }': { customIcon: { connect: [], disconnect: [] } },
    }
    type Form = [string, () => Data]
    /** One batch per kind of reference: Strapi counts `5` and `'5'` in one save as two files. */
    const batchesOf = (file: File): Form[][] => [
      ...REFERENCES.map((refer) =>
        Object.entries({ ...SETS, ...CONNECTS, ...DISCONNECTS }).map(([name, wrap]): Form => [
          name,
          () => ({ customIcon: wrap(refer(file)) }),
        ])
      ),
      Object.entries(EMPTY).map(([name, data]): Form => [name, () => structuredClone(data)]),
    ]
    const file = async (name: string): Promise<File> => {
      const id = await createImage(name)
      return (await strapi.db.query('plugin::upload.file').findOne({ where: { id } })) as File
    }

    const sets = Object.keys(SETS)
    const connects = Object.keys(CONNECTS)
    const all = [...sets, ...connects, ...Object.keys(DISCONNECTS)]
    it.each<[string, 'create' | 'update' | 'clone', 'none' | 'same' | 'other', string[]]>([
      // A create attaches what is set and ignores `connect`.
      ['a create', 'create', 'none', sets],
      ['an update of a badge with no file', 'update', 'none', [...sets, ...connects]],
      ['an update that names the stored file', 'update', 'same', [...sets, ...connects, 'omitted']],
      ['an update that names another file', 'update', 'other', [...all, 'omitted']],
      // A clone merges the data into the source's badge, so the source's file stays but for a list or `null`.
      ['a clone of a badge with no file', 'clone', 'none', sets],
      [
        "a clone that names the source's file",
        'clone',
        'same',
        [...all, ...Object.keys(EMPTY).filter((name) => name !== 'null' && name !== '[]')],
      ],
      [
        'a clone that names another file',
        'clone',
        'other',
        [...all, ...Object.keys(EMPTY).filter((name) => name !== 'null' && name !== '[]')],
      ],
    ])(
      '%s is refused beside an icon exactly when a file stays',
      async (_case, action, kind, keeping) => {
        const own = await file(`form-own-${action}-${kind}.png`)
        const target = kind === 'same' ? own : await file(`form-other-${action}-${kind}.png`)
        const badge = (data: Data) => ({ label: 'Badge', ...data })
        const source = (length: number) =>
          save(
            {
              badges: Array.from({ length }, () =>
                badge(kind === 'none' ? {} : { customIcon: own.id })
              ),
            },
            'draft'
          )
        /** Writes the badges with `action`, over a document with as many, and returns what is stored. */
        const write = async (badges: Data[], documentId: string): Promise<Data[]> => {
          let id = documentId
          if (action === 'create') id = (await save({ badges }, 'draft')).documentId
          if (action === 'clone') {
            const slug = `feature-item-form-${++count}`
            const data = { slug, sections: [grid({ badges })] }
            id = (await documents(PAGE_UID).clone({ documentId, data })).documentId
          }
          if (action === 'update') {
            const stored = await sectionOf(documentId, 'draft')
            const item = elementAt(stored.items, 0)
            const withIds = badges.map((data, index) => ({
              ...data,
              id: elementAt(item.badges, index).id,
            }))
            const items = [{ id: item.id, badges: withIds }]
            const sections = [{ __component: 'section.feature-grid', id: stored.id, items }]
            await documents(PAGE_UID).update({ documentId, data: { sections } })
          }
          return elementAt((await sectionOf(id, 'draft')).items, 0).badges
        }

        const one = await source(1)
        /** Writes one badge per form: an update changes its document, so it has one of its own. */
        const writeEach = async (badges: Data[]): Promise<Data[]> => {
          if (action === 'update') return write(badges, (await source(badges.length)).documentId)
          const stored: Data[] = []
          for (const data of badges) stored.push(...(await write([data], one.documentId)))
          return stored
        }
        for (const forms of batchesOf(target)) {
          // What Strapi stores for each form when there is no icon to refuse.
          const stored = await writeEach(forms.map(([, form]) => badge(form())))
          expect(
            forms.map(([name], index) => [name, Boolean(elementAt(stored, index).customIcon)])
          ).toEqual(forms.map(([name]) => [name, keeping.includes(name)]))

          // The forms that leave no file are accepted with an icon.
          const leaving = forms.filter(([name]) => !keeping.includes(name))
          const accepted = await writeEach(
            leaving.map(([, form]) => badge({ icon: 'rocket', ...form() }))
          )
          expect(accepted.map(({ icon, customIcon }) => [icon, customIcon])).toEqual(
            leaving.map(() => ['rocket', null])
          )

          // Each of the others is refused on its own; a refused save leaves the document as it was.
          for (const [name, form] of forms.filter(([name]) => keeping.includes(name))) {
            let outcome = 'accepted'
            try {
              await write([badge({ icon: 'rocket', ...form() })], one.documentId)
            } catch (error) {
              outcome = (error as Error).message
            }
            expect([name, outcome]).toEqual([
              name,
              'A badge takes an icon or a custom icon, not both (sections.0.items.0.badges.0.customIcon)',
            ])
          }
        }
      },
      120_000
    )
  })
})
