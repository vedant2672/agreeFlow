import {handleMcp} from '../../../lib/mcp.mjs'

export default async function handler(req, res) {
  return handleMcp(req, res, {requireToken: process.env.REQUIRE_MCP_TOKEN === '1'})
}

export const config = {api: {bodyParser: {sizeLimit: '64kb'}}}
