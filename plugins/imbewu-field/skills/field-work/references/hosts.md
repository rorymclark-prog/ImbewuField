# Host differences

The remote endpoint is https://imbewufield.vercel.app/api/assistant/mcp and uses
Streamable HTTP with OAuth authorization code + S256 PKCE and dynamic public
client registration. No API key, shared token or customer password is packaged.

ChatGPT/Codex plugin installation and OAuth linking are separate steps. Use the
native connection action exposed by the installed plugin. The server advertises
resource metadata, per-tool OAuth requirements, HTTP challenges and tool-level
`mcp/www_authenticate` errors. Do not send users repeatedly to a settings gear
unless the actual current host shows an applicable connection action there.

In Claude Desktop, open Settings → Customize → Connectors → Add connector →
Add custom connector. Enter the endpoint above, choose Sign in now, then
Register automatically (DCR). Complete consent in ImbewuField.

The standard connection offers `field:read`, `field:create`, `field:write`,
`field:design` and `field:survey`. The owner can approve these together for all
current and future gardens, or choose individual permissions and gardens. A host
asking only for read access still gets only that choice. Existing grants keep their
permissions. A new sign-in is needed to approve additional permissions. Financial,
harvest, learning and organisation scopes are separate. Operator controls require a
separate explicit `field:operator` request and the current platform-owner claim.

Use Assistant connections → Change gardens for a different list or for a project.
Project membership follows edits by the owner. Run `list_sites` again without
disconnecting. The connection reference helps match the right assistant.

For a host with direct MCP configuration, use its documented remote HTTP and
OAuth flow. Claude Code's documented registration is:

    claude mcp add --transport http imbewu-field https://imbewufield.vercel.app/api/assistant/mcp

Then authenticate through Claude Code's supported MCP account flow. This package
does not claim that Claude Desktop, Claude Code, ChatGPT and Codex share identical
file pickers, app views, account-linking controls or extension support.

For a spoken request, distinguish microphone dictation (editable text)
from a live voice conversation. Check this conversation for the connected
tools before promising access. If a voice session does not expose them,
use dictation in a connected text chat. Review names, dates, locations,
units and quantities after transcription. Never infer consent from a
transcript fragment, silence or a pointer. Wait for any on-screen approvals.
Use an actual tool result to confirm a read or a save. Do not claim a
spoken trial from a typed prompt or the presence of a microphone button.

For “open my drawing”, first return a clickable private link from
`get_site` (designUrl). For a specific saved option use its own studioUrl.
Keep private location links out of shared reports. A tool connection,
a local browser and a cloud browser can each have different sign-in state.
If the user requests browser control, use only a browser actually available
and authorised for this task. If you land at sign-in, say the drawing has
not opened there. Continue permitted work via MCP. Never request credentials,
copy sessions or suggest reconnecting a working connector.

For example, “I can read the saved drawing. Open Design Studio on your
signed-in device and we can review it together. If you draw a line with
Pen and save the note, I can check where it crosses the plan.” Verify
the synced note in `get_design` positions before discussing its location.
A mark alone never authorises moving, adding or deleting anything.

For a ChatGPT attachment use import_chat_file when the host supplies the
file input. This one action retrieves and verifies the chat copy without a
local helper. Compare with a separately known hash to verify the original.
Host size limits and support for file inputs vary. When the user specifies
MCP only, report unsupported transfers without switching methods.

The remote server cannot read a desktop file path. A local assistant with explicit
file permission can transfer the selected original using the bundled helper.
A cloud assistant can transfer a supported source download through its own
execution/file tools, if those tools are available and authorised. If the host
provides neither bytes nor a transfer mechanism, report that limitation instead
of importing a text reference and calling it the original attachment.

Official references:
- https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt
- https://help.openai.com/en/articles/12168547-voice-dictation-faq
- https://developers.openai.com/plugins/reference#define-file-inputs
- https://developers.openai.com/plugins/build/auth
- https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- https://code.claude.com/docs/en/mcp

Verification status is recorded in the repository audit, not inferred from these
configuration examples.
