import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Upload } from "./types"

// [Agent] A temp HOME holds the page and the server's recents file, so a run never touches the real ones.
const home = mkdtempSync(join(tmpdir(), "artifacts-test-"))
const dir = join(home, "my run")
const port = 8800 + Math.floor(Math.random() * 1000) + 100
const base = `http://127.0.0.1:${port}`
let server: Bun.Subprocess

function upload(path: string, name: string, body: Blob | string, origin = base) {
	const params = new URLSearchParams({ path, name })
	return fetch(`${base}/api/upload?${params}`, { method: "POST", headers: { origin }, body })
}

describe("server", () => {
	beforeAll(async () => {
		mkdirSync(dir)
		// [Agent] An Apple-encoded JPEG: with a seek in front of it ffmpeg wrote an empty thumbnail and exited 0.
		copyFileSync(join(import.meta.dir, "fixtures/still.jpg"), join(dir, "still.jpg"))
		writeFileSync(
			join(dir, "page.mdx"),
			`<Section id="s1" title="One">\n\n### Row 1\n\n<Gallery id="g1" title="Pair">\n<Media id="a" src="still.jpg" />\n<Media id="b" src="later.png" />\n</Gallery>\n</Section>\n`,
		)
		server = Bun.spawn(["bun", "server.ts"], {
			cwd: import.meta.dir,
			env: { ...process.env, HOME: home, PORT: String(port) },
		})
		for (let i = 0; i < 50 && !(await fetch(base).catch(() => null)); i++) await Bun.sleep(100)
	})

	afterAll(() => {
		server.kill()
		rmSync(home, { recursive: true })
	})

	test("?path= takes the page file, its folder or ~/", async () => {
		for (const path of [join(dir, "page.mdx"), dir, "~/my run"]) {
			const res = await fetch(`${base}/api/page?path=${encodeURIComponent(path)}`)
			expect(res.status).toBe(200)
		}
		expect((await fetch(`${base}/api/page?path=/nope`)).status).toBe(404)
	})

	test("/api/check lists missing media and subsection links", async () => {
		const check = await (await fetch(`${base}/api/check?path=${encodeURIComponent(dir)}`)).json()
		expect(check.ok).toBe(true)
		expect(check.missing).toEqual(["later.png"])
		expect(check.links.s1).toEndWith("#s1")
		expect(check.links.g1).toEndWith("#g1")
		expect(check.links["row-1"]).toEndWith("#row-1")
	})

	test("a JPEG gets a non-empty thumbnail and Range works", async () => {
		const src = `path=${encodeURIComponent(dir)}&src=still.jpg`
		expect((await (await fetch(`${base}/t?${src}`)).arrayBuffer()).byteLength).toBeGreaterThan(100)
		const part = await fetch(`${base}/f?${src}`, { headers: { range: "bytes=0-9" } })
		expect(part.status).toBe(206)
		expect((await part.arrayBuffer()).byteLength).toBe(10)
	})

	test("a foreign Host gets 403", async () => {
		const url = `${base}/api/check?path=${encodeURIComponent(dir)}`
		expect((await fetch(url, { headers: { host: "evil.example" } })).status).toBe(403)
		expect((await fetch(url, { headers: { host: `localhost:${port}` } })).status).toBe(200)
	})

	test("every page accepts mixed files, keeps duplicate names and updates its ETag", async () => {
		const target = join(home, "plain")
		mkdirSync(target)
		writeFileSync(join(target, "page.mdx"), "# Plain page")
		const page = `${base}/api/page?path=${encodeURIComponent(target)}`
		const before = await fetch(page)
		expect((await before.json()).uploads).toEqual([])
		const picture = Bun.file(join(dir, "still.jpg"))
		const batch = await Promise.all([
			upload(target, "first & last.jpg", picture),
			upload(target, "draft.md", "one"),
			upload(target, "draft.md", "two"),
		])
		expect(batch.map((response) => response.status)).toEqual([201, 201, 201])
		const saved: Upload[] = await Promise.all(batch.map((response) => response.json()))
		expect(saved[1].src).not.toBe(saved[2].src)
		expect(await Bun.file(join(target, saved[0].src)).bytes()).toEqual(await picture.bytes())
		expect(await Bun.file(join(target, saved[1].src)).text()).toBe("one")
		expect(await Bun.file(join(target, saved[2].src)).text()).toBe("two")
		const after = await fetch(page, { headers: { "If-None-Match": before.headers.get("etag")! } })
		expect(after.status).toBe(200)
		expect((await after.json()).uploads).toEqual(expect.arrayContaining(saved))
		expect((await (await fetch(`${base}/api/page?path=${encodeURIComponent(dir)}`)).json()).uploads).toEqual(
			[],
		)
		expect(readdirSync(join(target, "uploads"))).toHaveLength(3)
	})

	test("documents are downloads and cannot become artifact pages", async () => {
		for (const name of ["page.mdx", "report.html", "file.upload", "🌐.svg"]) {
			const { src, name: original } = await (await upload(dir, name, "document")).json()
			expect(original).toBe(name)
			expect(src).toEndWith(".upload")
			const params = new URLSearchParams({ path: dir, src })
			const download = await fetch(`${base}/f?${params}`)
			expect(download.headers.get("content-disposition")).toBe("attachment")
			expect(download.headers.get("content-type")).toBe("application/octet-stream")
			expect(await download.text()).toBe("document")
			expect((await fetch(`${base}/api/page?path=${encodeURIComponent(join(dir, src))}`)).status).toBe(404)
		}
	})

	test("uploads need a page, same origin, safe name and real destination folder", async () => {
		expect((await upload("/no-such-page", "x", "text")).status).toBe(404)
		expect((await upload(dir, "x", "text", "https://example.org")).status).toBe(403)
		expect((await upload(dir, "x", "text", "")).status).toBe(403)
		expect((await upload(dir, "empty", "")).status).toBe(413)
		for (const name of ["", "..", "../page.mdx", "folder\\x", "line\nbreak", "a".repeat(240)]) {
			expect((await upload(dir, name, "x")).status).toBe(400)
		}
		const linked = join(home, "linked")
		mkdirSync(linked)
		writeFileSync(join(linked, "page.mdx"), "# Linked")
		symlinkSync(dir, join(linked, "uploads"))
		expect((await upload(linked, "x", "text")).status).toBe(400)
	})

	test("an old /<name> link redirects to its ?path=", async () => {
		const res = await fetch(`${base}/my%20run?section=s1`, { redirect: "manual" })
		expect(res.status).toBe(302)
		expect(res.headers.get("location")).toBe(
			`${base}/?path=${join(dir, "page.mdx").replaceAll(" ", "%20")}&section=s1`,
		)
	})
})
