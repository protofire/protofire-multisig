export const MCP_SERVER_NAME = 'multisig'

export type McpClient = {
  label: string
  hint?: string
  config: (url: string) => string
  installLink?: (url: string) => string
}

const jsonConfig = (url: string) => JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { url } } }, null, 2)

export const MCP_CLIENTS: McpClient[] = [
  {
    label: 'Claude Code',
    config: (url) => `claude mcp add --transport http ${MCP_SERVER_NAME} ${url}`,
  },
  {
    label: 'Claude.ai',
    hint: 'Settings → Connectors → Add custom connector, then paste this URL',
    config: (url) => url,
  },
  {
    label: 'Cursor',
    hint: 'Or add to ~/.cursor/mcp.json',
    config: jsonConfig,
    installLink: (url) =>
      `cursor://anysphere.cursor-deeplink/mcp/install?name=${MCP_SERVER_NAME}&config=${btoa(JSON.stringify({ url }))}`,
  },
  {
    label: 'VS Code',
    hint: 'Or add to .vscode/mcp.json',
    config: (url) => JSON.stringify({ servers: { [MCP_SERVER_NAME]: { type: 'http', url } } }, null, 2),
    installLink: (url) =>
      `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: MCP_SERVER_NAME, type: 'http', url }))}`,
  },
  {
    label: 'Codex',
    config: (url) => `codex mcp add ${MCP_SERVER_NAME} --url ${url}`,
  },
  {
    label: 'Other',
    hint: 'Any client that supports remote MCP servers over HTTP',
    config: jsonConfig,
  },
]
