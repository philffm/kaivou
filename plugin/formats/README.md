# Formats

What Kaivou writes for other devices and other tools. Each has an identifier in the file, so a reader can refuse what it does
not know.

| Format | Identifier | For | State |
| --- | --- | --- | --- |
| [Encrypted library place](library-sync-v1.md) | `sync/1`, `rec/1`, `feeds/1` | sync between extension, apps and KOReader | in use |
| [Books](book-v1.md) | files in `b/` | EPUBs and their cards in the library | in use, open points in the file |
| [Voice memos](memo-v1.md) | `audio` on a note, files in `a/` | sound notes | in use, open points in the file |
| [Article JSON](article-json-v1.md) | `article/1` | one article for other tools | in use |
| [Target adapter](target-adapter.md) | – | contract for a new send target | in use |
| [Phone inbox](../inbox-api/README.md) | OpenAPI | links sent from a phone to the browser | in use |

Which app reads and writes what: "Who does what" in [library-sync-v1.md](library-sync-v1.md). How the parts fit together:
[ARCHITECTURE.md](../../ARCHITECTURE.md).
