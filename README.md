# Akis Studio

A local desktop coding workspace built with Next.js, NestJS, Electron, TypeScript and Monaco Editor, inspired by Zed, Cursor and VS Code.

## Setup

Install Node.js 22 or newer and pnpm 12.23.0 and run these commands from the project root.

~~~powershell
pnpm install
pnpm run dev
~~~

The desktop window opens when the local frontend and API are ready. On Windows x64, if Electron's normal download stalls, run `pnpm run setup:electron` to download and verify the official binary in sections.

For a production-mode local window:

~~~powershell
pnpm run build
pnpm start
~~~

## Using the workspace

- Open a folder from the welcome screen or Explorer. Recent folders are saved locally.
- Use Ctrl+P to find files, Ctrl+Shift+P for the command palette, Ctrl+S to save, Ctrl+G to go to a line, and Ctrl+B / Ctrl+J to toggle the sidebar and bottom panel.
- Monaco provides language services, search, multiple cursors and diagnostics. Breadcrumbs show the file path and current symbol; the Explorer includes a collapsible symbol outline.
- Split the editor with `Ctrl+\\` or the split button, use tab right-click menus (Close Others, Close to the Right, Split Right, Copy Relative Path), and switch focus between groups.
- Sidebar views: **Explorer** (`Ctrl+Shift+E`), **Search** (`Ctrl+Shift+F`), **Source Control** (`Ctrl+Shift+G`) and **Run and Debug** (`Ctrl+Shift+D`).
- **Search** supports workspace-wide regex, case-sensitive and whole-word matching, file glob includes, grouped match previews, click-to-open at line/column, and per-file or global replace.
- **Source Control** runs real Git CLI commands: branch/upstream status, staged and unstaged changes, stage/unstage/discard, commit, commit history, and a Monaco side-by-side diff viewer for working-tree or staged changes.
- **Run and Debug** detects `package.json` scripts and executes them in a new interactive terminal tab.
- The Terminal panel runs a real interactive shell via Windows ConPTY: Git Bash by default (with colored prompt, ANSI colors, tab completion and history), plus PowerShell and Command Prompt profiles. Interactive commands, `cd`, editors and Ctrl+C work in real time.
- Create multiple terminal tabs with the **+** button or `Ctrl+Shift+Backquote`, switch or kill individual tabs, choose a shell profile from the dropdown, clear output, kill all terminals, drag the panel divider to resize, or maximize the panel. Tab titles follow the shell's current directory.
- Configure an OpenAI API key and model in Settings. Keys entered there last for the local service session. `OPENAI_API_KEY` and `OPENAI_MODEL` can also be set in the environment.
- Press Ctrl+Alt+Space for an on-demand AI completion. Accept with Tab or dismiss with Escape.

### Normal mode

- **Ask** streams answers using the active file, added `@` context files, and optional codebase search.
- **Edit** sends the open files and shows a Monaco diff review of proposed edits and new files before applying them. Apply selected changes to the editor, then save each file.
- Press Ctrl+K for an inline edit prompt on the active file.

### Agent mode

Switch with the **Normal / Agent** tabs, `Ctrl+Shift+A`, the View menu, the command palette, or the status bar badge. Agent mode opens a dedicated center canvas with a live plan checklist, streaming responses, tool activity and diff previews, an approval queue, a changed-files strip with **Open** and **Revert**, run history, and an optional editor split for side-by-side code review. The agent can:

- list workspace files, read files, search the codebase and inspect Git status,
- create and edit files with a live tool-activity log and diff previews,
- run non-interactive workspace commands (tests, builds, inspections) with output streamed to the Terminal panel.

Use the **Auto-apply** and **Auto-run** toggles to control approvals. When disabled, the agent pauses and shows a diff or command approval card with Allow, Allow all of this type, or Deny. Destructive commands are blocked by a local policy. Stop a run at any time with the stop button or Escape; switch workspaces to reset the agent's context.

AI requests send the selected context to the configured provider and may incur API charges. Edit mode supports up to 12 open files within the context limit. Agent execution is limited to the active workspace folder.

## Project structure

- `frontend/app` contains Next.js routes and styles.
- `frontend/components` contains the interface and editor components.
- `backend` contains the local NestJS API and agent tool loop.
- `desktop` contains the Electron shell and terminal bridge.
- `demo-workspace` contains starter files.

Monaco assets are copied from the installed package before development and builds. No CDN is required.

## Verification

~~~powershell
pnpm run build
pnpm run smoke:dev
pnpm run smoke:desktop
~~~

The desktop smoke test builds the app and verifies the welcome screen, Monaco, breadcrumbs, workspace search, Git view, Run view, the Agent canvas with plan/diff/revert, edit review, split editor groups, interactive Git Bash output and multiple terminal tabs. The development smoke test checks the local API, page, editor assets, context search, workspace search/replace, Git CLI, path safety, agent validation and live events. Close other Akis instances before testing because ports 3000 and 3001 are shared.
