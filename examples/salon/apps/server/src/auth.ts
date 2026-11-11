import { createAuth } from '@bmslab/sdk'
import manifest from '../../../manifest.json'
import { db } from './db'

// Customers sign in with a code sent by SMS. Lerato and her staff sign in the same way;
// the platform knows the owner's number and gives it the owner role.
export const auth = createAuth({ db, methods: manifest.signIn })
