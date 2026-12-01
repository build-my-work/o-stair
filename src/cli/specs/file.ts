import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const FILE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['file', 'mindmap-read'],
    summary: 'Read a Drawnix outline, node notes, IDs and disk revision',
    usage: 'orca file mindmap-read <path.drawnix> [--worktree <selector>] [--json]',
    positionalArgs: ['path'],
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'worktree']
  },
  {
    path: ['file', 'mindmap-create'],
    summary: 'Create a new Drawnix board, optionally populated from Markdown',
    usage:
      'orca file mindmap-create <path.drawnix> [--markdown-file <path>|--markdown <text>] [--worktree <selector>] [--json]',
    positionalArgs: ['path'],
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'worktree', 'markdown', 'markdown-file']
  },
  {
    path: ['file', 'mindmap-update'],
    summary: 'Apply a batch of edits to the revision returned by mindmap-read',
    usage:
      'orca file mindmap-update <path.drawnix> --revision <revision> --operations-file <json-file> [--worktree <selector>] [--json]',
    positionalArgs: ['path'],
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'path',
      'worktree',
      'revision',
      'operations',
      'operations-file'
    ],
    notes: [
      'Pass an array of populate_empty {markdown}, insert_child {parentId,topic}, insert_sibling {nodeId,topic}, set_topic {nodeId,topic}, or set_note {nodeId,note} operations.'
    ]
  },
  {
    path: ['file', 'open'],
    summary:
      'Open a file as a tab in its worktree without changing your view; --focus brings you to it',
    usage:
      'orca file open <path> [--line <n> [--column <n>]] [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'line', 'column', 'worktree', 'focus'],
    positionalArgs: ['path'],
    notes: [
      '--line and --column use 1-based positions; --column requires --line. Without --focus, the position is applied when you select the file. Markdown opens in source view for positioning. Older hosts open the file without positioning.',
      'The file opens as a tab in that worktree without changing what you are looking at, even in the worktree on screen. --focus brings you to it; agents should pass --focus only when the user asked to see the file.',
      'The path may be relative to the selected worktree or an absolute path inside that worktree. A leading ./ resolves from the current directory locally. When --worktree is omitted, local CLI calls infer the current Orca worktree from cwd.',
      'A server with no app window (`orca serve`, orcad) cannot open tabs, so this fails with renderer_unavailable and opens nothing.'
    ],
    examples: [
      'orca file open src/App.tsx',
      'orca file open src/App.tsx --line 42 --column 7 --focus',
      'orca file open --path docs/readme.md --worktree active --focus'
    ]
  },
  {
    path: ['file', 'diff'],
    summary:
      'Open a file diff as a tab in its worktree without changing your view; --focus brings you to it',
    usage: 'orca file diff <path> [--staged] [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'staged', 'worktree', 'focus'],
    positionalArgs: ['path'],
    notes: [
      'The file opens as a tab in that worktree without changing what you are looking at, even in the worktree on screen. --focus brings you to it; agents should pass --focus only when the user asked to see the file.',
      'Diffs default to unstaged changes. Pass --staged to open the staged source-control diff.',
      'The path may be relative to the selected worktree or an absolute path inside that worktree. A leading ./ resolves from the current directory locally.'
    ],
    examples: [
      'orca file diff src/App.tsx',
      'orca file diff --path package.json --staged --worktree branch:feature'
    ]
  },
  {
    path: ['file', 'open-changed'],
    summary:
      'Open all git-changed files as tabs without changing your view; --focus brings you to them',
    usage:
      'orca file open-changed [--mode edit|diff|both] [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'mode', 'worktree', 'focus'],
    notes: [
      'The files open as tabs in that worktree without changing what you are looking at, even in the worktree on screen. --focus brings you to them; agents should pass --focus only when the user asked to see the files.',
      'For v1, changed files come from git status for the selected worktree.',
      'The default mode is diff. Edit mode skips deleted files because there is no file to open.'
    ],
    examples: [
      'orca file open-changed',
      'orca file open-changed --mode both',
      'orca file open-changed --mode diff --worktree active'
    ]
  }
]
