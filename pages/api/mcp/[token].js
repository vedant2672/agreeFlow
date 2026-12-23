import {handleMcp} from '../../../lib/mcp.mjs'

export default async function handler(req, res) {
  return handleMcp(req, res, {requireToken: true})
}

export const config = {api: {bodyParser: {sizeLimit: '64kb'}}}
