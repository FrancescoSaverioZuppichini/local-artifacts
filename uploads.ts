import { lstatSync, readdirSync } from "node:fs"
import { mkdir, open, rename, unlink } from "node:fs/promises"
import { join } from "node:path"
import { type Upload, uploadLimit } from "./types"

const prefix = /^\d{13}-[a-f0-9]{8}-/
const inline = /\.(?:png|jpe?g|gif|webp|avif|bmp|tiff?|mp4|mov|m4v|webm|mkv|mp3|wav|flac|ogg|m4a)$/i
const fail = (error: string, status = 400) => Response.json({ error }, { status })

function item(filename: string): Upload {
	return { name: filename.replace(prefix, "").replace(/\.upload$/, ""), src: `uploads/${filename}` }
}

export function listUploads(dir: string): Upload[] {
	const folder = join(dir, "uploads")
	if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return []
	return readdirSync(folder, { withFileTypes: true })
		.filter((f) => f.isFile() && prefix.test(f.name))
		.map((f) => f.name)
		.sort()
		.reverse()
		.map(item)
}

export async function saveUpload(request: Request, dir: string) {
	const host = request.headers.get("host")
	const origin = request.headers.get("origin")
	if (origin !== `http://${host}` && origin !== `https://${host}`)
		return fail("Open the page to upload.", 403)
	const name = new URL(request.url).searchParams.get("name") ?? ""
	if (
		!name.trim() ||
		name === "." ||
		name === ".." ||
		/[/\\\x00-\x1f\x7f]/.test(name) ||
		Buffer.byteLength(name) > 220
	)
		return fail("Choose a shorter file name without path separators.")
	const size = Number(request.headers.get("content-length"))
	if (!request.body || !Number.isSafeInteger(size) || size <= 0 || size > uploadLimit)
		return fail(`Choose a nonempty file up to ${uploadLimit / 1024 / 1024} MiB.`, 413)

	const folder = join(dir, "uploads")
	await mkdir(folder, { recursive: true, mode: 0o700 })
	if (!lstatSync(folder).isDirectory()) return fail("Invalid uploads folder.")
	const id = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
	// [Agent] Only passive media keeps its extension. Never compile an uploaded MDX page or serve active HTML.
	const filename = `${id}-${name}${inline.test(name) ? "" : ".upload"}`
	const temp = join(folder, `.${id}.part`)
	const file = await open(temp, "wx", 0o600)
	try {
		try {
			await file.writeFile(request.body)
			if ((await file.stat()).size !== size) return fail("Incomplete upload.")
		} finally {
			await file.close()
		}
		await rename(temp, join(folder, filename))
		return Response.json(item(filename), { status: 201 })
	} finally {
		await unlink(temp).catch(() => {})
	}
}
