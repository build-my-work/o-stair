---
name: stair-drawnix
description: Read, create and edit Drawnix mind maps and their node notes and Anki cards in an Orca workspace using the agent's existing file tools. Use for .drawnix files, mind maps, node notes, and cards attached to map nodes.
---

# Drawnix mind maps

Use the agent's normal workspace file tools to read and edit `.drawnix` JSON. Use Orca's existing `file open` command when the user wants to view the result; load the version-matched `orca-cli` guide before using the CLI. The file explorer opens `.drawnix` in the visual editor. The editor's **Copy mind map link** action produces a link that works in Markdown and Notion.

Read the whole saved document before changing it. If the visual editor has unsaved changes, ask the user to save first rather than overwrite its draft. Keep edits narrow and retain unknown fields, layout, viewport, theme, images, IDs and every unrelated element. Re-read before writing and stop if the source changed while preparing the edit. After writing, parse the saved JSON again and verify the requested node IDs, notes and cards.

## Native format

A minimal document is:

```json
{
  "type": "drawnix",
  "version": 1,
  "source": "web",
  "elements": [
    {
      "id": "root-unique-id",
      "type": "mindmap",
      "isRoot": true,
      "layout": "right",
      "points": [[100, 100]],
      "data": { "topic": { "type": "paragraph", "children": [{ "text": "Root topic" }] } },
      "children": []
    }
  ],
  "viewport": { "zoom": 1 }
}
```

Every mind map has a root `mindmap` element. Child nodes use `type: "mind_child"`, a unique `id`, `data.topic` in the same Slate text format, and `children: []`. `elements` can also hold drawing objects; preserve them. Recursively read `data.topic.children` text to obtain a node's topic. Work by stable node ID, since topic text can repeat.

- Add a node by appending a new child object under the requested parent.
- Rename a node by replacing its topic's text children; preserve its other data.
- Store a node's Markdown note on `node.note`, outside `data`. Delete `note` to remove it.
- Move a node by moving the entire node object to the new parent's `children`. Preserve its ID, note, children and cards. Reject moves into the node's own descendants.
- Before deleting a node, account for its descendants, notes and cards. Delete only the scope the user requested.

## Anki cards

Cards live on `node.ankiCards`, outside `data`. A node can own several cards. Preserve existing card IDs; assign a fresh UUID to each new or copied card. Moving a node keeps its original cards and image IDs.

```json
{
  "id": "6df1a456-023d-4b67-b89a-92365f11ad56",
  "front": "Question",
  "back": "Answer",
  "tags": ["reading"],
  "frontImages": [
    {
      "id": "3d177079-9321-45ed-8395-5c3da6ad2b01",
      "url": "data:image/png;base64,...",
      "mimeType": "image/png",
      "width": 200,
      "height": 100
    }
  ],
  "backImages": []
}
```

`front` and `back` are multiline plain text. `tags` is an optional string array; individual tags have no spaces. Each side has an optional ordered image array. Images must use fresh UUID IDs and inline base64 PNG, JPEG, GIF or WebP data URLs; `mimeType` must match the URL, and dimensions must be positive. Never use an external URL, SVG or filesystem path for card media. Preserve the original bytes and image IDs when moving or changing text on a card.

Use the visual card panel to add, inspect, edit or delete cards when the user wants manual control. Let Anki handle review grades and scheduling. A requested Anki integration or scheduled reminder should use the available Anki tools and Orca automation rather than introducing another review scheduler.
