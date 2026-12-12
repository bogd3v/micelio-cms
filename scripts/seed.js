'use strict'

const fs = require('fs-extra')
const path = require('path')
const mime = require('mime-types')
const {
  categories,
  tags,
  authors,
  articles,
  global,
  about,
  subscribers,
} = require('../data/data.json')

async function seedExampleApp() {
  const shouldImportSeedData = await isFirstRun()

  if (shouldImportSeedData) {
    try {
      console.log('Setting up the template...')
      await importSeedData()
      console.log('Ready to go')
    } catch (error) {
      console.log('Could not import seed data')
      console.error(error)
    }
  } else {
    console.log(
      'Seed data has already been imported. We cannot reimport unless you clear your database first.'
    )
  }
}

async function isFirstRun() {
  const pluginStore = strapi.store({
    environment: strapi.config.environment,
    type: 'type',
    name: 'setup',
  })
  const initHasRun = await pluginStore.get({ key: 'initHasRun' })
  await pluginStore.set({ key: 'initHasRun', value: true })
  return !initHasRun
}

async function setPublicPermissions(newPermissions) {
  const publicRole = await strapi.query('plugin::users-permissions.role').findOne({
    where: {
      type: 'public',
    },
  })

  const allPermissionsToCreate = []
  Object.keys(newPermissions).map((controller) => {
    const actions = newPermissions[controller]
    const permissionsToCreate = actions.map((action) => {
      return strapi.query('plugin::users-permissions.permission').create({
        data: {
          action: `api::${controller}.${controller}.${action}`,
          role: publicRole.id,
        },
      })
    })
    allPermissionsToCreate.push(...permissionsToCreate)
  })
  await Promise.all(allPermissionsToCreate)
}

function getFileSizeInBytes(filePath) {
  const stats = fs.statSync(filePath)
  const fileSizeInBytes = stats['size']
  return fileSizeInBytes
}

function getFileData(fileName) {
  const filePath = path.join('data', 'uploads', fileName)
  const size = getFileSizeInBytes(filePath)
  const ext = fileName.split('.').pop()
  const mimeType = mime.lookup(ext || '') || ''

  return {
    filepath: filePath,
    originalFileName: fileName,
    size,
    mimetype: mimeType,
  }
}

async function uploadFile(file, name) {
  return strapi
    .plugin('upload')
    .service('upload')
    .upload({
      files: file,
      data: {
        fileInfo: {
          alternativeText: `An image uploaded to Strapi called ${name}`,
          caption: name,
          name,
        },
      },
    })
}

async function createEntry({ model, entry, uid = `api::${model}.${model}` }) {
  try {
    return await strapi.documents(uid).create({
      data: entry,
    })
  } catch (error) {
    console.error({ model, entry, error })
  }
}

async function checkFileExistsBeforeUpload(files) {
  const existingFiles = []
  const uploadedFiles = []
  const filesCopy = [...files]

  for (const fileName of filesCopy) {
    const fileWhereName = await strapi.query('plugin::upload.file').findOne({
      where: {
        name: fileName.replace(/\..*$/, ''),
      },
    })

    if (fileWhereName) {
      existingFiles.push(fileWhereName)
    } else {
      const fileData = getFileData(fileName)
      const fileNameNoExtension = fileName.split('.').shift()
      const [file] = await uploadFile(fileData, fileNameNoExtension)
      uploadedFiles.push(file)
    }
  }
  const allFiles = [...existingFiles, ...uploadedFiles]
  return allFiles.length === 1 ? allFiles[0] : allFiles
}

async function updateBlocks(blocks) {
  const updatedBlocks = []
  for (const block of blocks) {
    if (block.__component === 'shared.media') {
      const uploadedFiles = await checkFileExistsBeforeUpload([block.file])
      const blockCopy = { ...block }
      blockCopy.file = uploadedFiles
      updatedBlocks.push(blockCopy)
    } else if (block.__component === 'shared.slider') {
      const existingAndUploadedFiles = await checkFileExistsBeforeUpload(block.files)
      // `shared.slider` is retired: a gallery of variant slider, with one item per image.
      updatedBlocks.push({
        __component: 'section.gallery',
        variant: 'slider',
        items: [existingAndUploadedFiles].flat().map((file) => ({ file })),
      })
    } else {
      updatedBlocks.push(block)
    }
  }

  return updatedBlocks
}

async function importArticles() {
  const allCategories = await strapi.documents('plugin::micelio.category').findMany()
  const allAuthors = await strapi.documents('api::author.author').findMany()
  const allTags = await strapi.documents('plugin::micelio.tag').findMany()

  const categoryMap = {}
  allCategories.forEach((cat) => {
    categoryMap[cat.name] = cat.documentId
  })

  const tagMap = {}
  allTags.forEach((tag) => {
    tagMap[tag.name] = tag.documentId
  })

  const authorMap = {}
  allAuthors.forEach((auth) => {
    authorMap[auth.name] = auth.documentId
  })

  for (const article of articles) {
    const coverFileName = `${article.slug}.jpg`
    const coverFilePath = path.join('data', 'uploads', coverFileName)
    const coverExists = fs.existsSync(coverFilePath)
    const cover = coverExists ? await checkFileExistsBeforeUpload([coverFileName]) : null

    const updatedBlocks = await updateBlocks(article.blocks)

    const categoryDocumentId = categoryMap[article.category] || null
    const authorDocumentId = authorMap[article.author] || null

    const entryData = {
      ...article,
      cover,
      blocks: updatedBlocks,
    }

    if (categoryDocumentId) {
      entryData.category = categoryDocumentId
    } else {
      delete entryData.category
    }

    entryData.tags = (article.tags || []).map((name) => tagMap[name]).filter(Boolean)

    if (authorDocumentId) {
      entryData.author = authorDocumentId
    } else {
      delete entryData.author
    }

    const created = await createEntry({
      model: 'article',
      entry: entryData,
    })

    if (created?.documentId) {
      try {
        await strapi.documents('api::article.article').publish({
          documentId: created.documentId,
        })
      } catch (error) {
        console.error({ article: article.slug, error })
      }
    }
  }
}

async function importGlobal() {
  const favicon = await checkFileExistsBeforeUpload(['favicon.png'])
  const metaImage = await checkFileExistsBeforeUpload(['default-image.png'])
  return createEntry({
    model: 'global',
    entry: {
      ...global,
      favicon,
      defaultSeo: {
        ...global.defaultSeo,
        metaImage,
      },
    },
  })
}

async function importAbout() {
  const updatedBlocks = await updateBlocks(about.blocks)

  await createEntry({
    model: 'about',
    entry: {
      ...about,
      blocks: updatedBlocks,
    },
  })
}

// Category and tag belong to a site, and a script has no request to take it from: they go to the
// default site, which the core plugin creates at boot (src/utils/default-site.ts).
async function defaultSiteRelation() {
  const site = await strapi.db.query('plugin::micelio.site').findOne({
    where: { isDefault: true },
    select: ['id'],
  })
  if (!site) throw new Error('There is no default site: the core plugin creates it at boot')
  return { id: site.id }
}

async function importCategories() {
  const site = await defaultSiteRelation()
  for (const category of categories) {
    await createEntry({
      model: 'category',
      uid: 'plugin::micelio.category',
      entry: { ...category, site },
    })
  }
}

async function importTags() {
  const site = await defaultSiteRelation()
  for (const tag of tags) {
    await createEntry({ model: 'tag', uid: 'plugin::micelio.tag', entry: { ...tag, site } })
  }
}

async function importAuthors() {
  for (const author of authors) {
    const avatar = await checkFileExistsBeforeUpload([author.avatar])

    await createEntry({
      model: 'author',
      entry: {
        ...author,
        avatar,
      },
    })
  }
}

async function importSubscribers() {
  for (const subscriber of subscribers) {
    await createEntry({ model: 'subscriber', entry: subscriber })
  }
}

async function importSeedData() {
  await setPublicPermissions({
    article: ['find', 'findOne'],
    category: ['find', 'findOne'],
    author: ['find', 'findOne'],
    global: ['find', 'findOne'],
    about: ['find', 'findOne'],
  })

  await importCategories()
  await importTags()
  await importAuthors()
  await importArticles()
  await importGlobal()
  await importAbout()
  await importSubscribers()
}

async function main() {
  const { createStrapi, compileStrapi } = require('@strapi/strapi')

  const appContext = await compileStrapi()
  const app = await createStrapi(appContext).load()

  app.log.level = 'error'

  await seedExampleApp()
  await app.destroy()

  process.exit(0)
}

;(async () => {
  try {
    await main()
  } catch (error) {
    console.error(error)
    process.exit(1)
  }
})()
