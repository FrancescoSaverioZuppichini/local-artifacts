![local-artifacts](docs/banner.webp)

# local-artifacts

A local board for pages that agents and people write. Drop `page.mdx` (and optionally `page.json`) in a folder next to
your images, videos and text, and local-artifacts renders it with a contents sidebar, foldable sections, a full-screen viewer,
👍/👎, notes and comments on selected text, all saved to `feedback.json` beside the page for the agent to read.

![The studio-renders example: contents on the left, the lighting study open with a section note, a commented phrase and four renders](docs/screenshot.png)

## Quick start

Needs [Bun](https://bun.sh) and `ffmpeg`/`ffprobe` on the PATH.

```sh
bun install
nohup bun server.ts > /tmp/artifacts.log 2>&1 &              # http://127.0.0.1:8800 lists the pages you opened
open "http://127.0.0.1:8800/?path=$PWD/examples/studio-renders"  # the reference example; examples/ascii is a blog post
```

Any `page.mdx` anywhere is a page: open `http://127.0.0.1:8800/?path=/abs/path/to/page.mdx`. The folder's path works
too, and so does `~/…`.

Click **Upload files** at the top of any page and select one or more files. Each file can be up to 256 MiB.
The server saves the original bytes in `uploads/` beside `page.mdx`. Uploading the same name twice keeps both
copies. Open the saved file list to download either one.

Install the agent skill in Claude Code:

```text
/plugin marketplace add FrancescoSaverioZuppichini/local-artifacts
/plugin install local-artifacts@local-artifacts
```

**[AGENTS.md](AGENTS.md)** is the full guide: publishing, components, custom components, contributing, troubleshooting.

**[skills/local-artifacts](skills/local-artifacts/SKILL.md)** is the agent skill for publishing pages and reading feedback.
