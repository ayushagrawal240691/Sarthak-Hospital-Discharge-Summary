// write-summary: the app sends what the AI read from the photos (text only, no photos), the
// template's sections and the staff code; this checks the code and today's limit, asks the AI to
// write the draft discharge summary, and returns it tidied. Nothing is saved here.
import { handleWrite } from './handler.ts'

Deno.serve((req) => handleWrite(req, Deno.env))
