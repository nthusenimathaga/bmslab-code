import { services, stylists } from '@app/schema'
import { db } from './db'

/** The salon's services and stylists, added the first time the app starts on an empty database. */
export async function seed() {
  await db
    .insert(services)
    .values([
      { name: 'Wash and blow-dry', description: 'Wash, condition and a smooth blow-dry.', minutes: 60, priceCents: 28000, sortOrder: 1 },
      { name: 'Cut and style', description: 'Consultation, cut and finish.', minutes: 60, priceCents: 35000, sortOrder: 2 },
      { name: 'Box braids', description: 'Medium box braids, hair included.', minutes: 180, priceCents: 95000, sortOrder: 3 },
      { name: 'Relaxer and treatment', description: 'Relaxer, deep treatment and set.', minutes: 120, priceCents: 55000, sortOrder: 4 },
    ])
    .onConflictDoNothing()
  await db
    .insert(stylists)
    .values([{ name: 'Lerato' }, { name: 'Zanele' }, { name: 'Thandi' }])
    .onConflictDoNothing()
}
