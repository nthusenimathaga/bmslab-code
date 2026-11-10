import * as schema from '@app/schema'
import { createDb } from '@platform/sdk'

export const db = createDb(schema)
