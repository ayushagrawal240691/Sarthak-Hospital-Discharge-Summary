// read-documents: the app sends up to 3 shrunk photos and the staff code; this checks the code
// and today's limit, asks the vision AI to read the papers, and returns what it found per photo.
// The photos are only passed through to the AI: nothing is saved here.
import { handleRead } from './handler.ts'

Deno.serve((req) => handleRead(req, Deno.env))
