# ReelCraft Workspace Instructions

Follow `.antigravity/rules.md` for all video editing tasks.

- Active MCP server config: `.antigravity/mcp.json` (`engine/editor/src/mcp.mjs`)
- Active task handoff file: `.aive/ACTIVE_TASK.json`
- Always stay in **Hemat Token** mode: never read raw video files; read `transcript.json` + the selected playbook in `playbooks/` and reuse components from `engine/registry/`.
