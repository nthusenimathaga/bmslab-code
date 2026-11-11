import { createAuth } from '@bmslab/sdk'
import manifest from '../../../manifest.json'
import { db } from './db'

// Sign-in for the app's own users. A method is off until manifest.json lists it under signIn.
export const auth = createAuth({ db, methods: manifest.signIn })
