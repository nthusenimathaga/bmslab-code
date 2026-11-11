import * as schema from '@app/schema'
import { createDb } from '@bmslab/sdk'

export const db = createDb(schema)
