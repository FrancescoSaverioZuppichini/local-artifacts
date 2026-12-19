import { Download, Upload as UploadIcon } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { type Upload, uploadLimit } from "@/types"
import { fileUrl, path } from "./state"

type Props = { files: Upload[]; onSave: (upload: Upload) => void }

export function Uploads({ files, onSave }: Props) {
	const picker = useRef<HTMLInputElement>(null)
	const [progress, setProgress] = useState("")
	const [errors, setErrors] = useState<string[]>([])
	const max = `${uploadLimit / 1024 / 1024} MiB per file`

	async function upload(batch: File[]) {
		setErrors([])
		for (const [i, file] of batch.entries()) {
			setProgress(`Uploading ${i + 1} of ${batch.length}…`)
			try {
				if (!file.size) throw Error("File is empty.")
				if (file.size > uploadLimit) throw Error(max)
				const query = new URLSearchParams({ path, name: file.name })
				const response = await fetch(`/api/upload?${query}`, { method: "POST", body: file })
				const result = await response.json()
				if (!response.ok) throw Error(result.error)
				onSave(result)
			} catch (error) {
				const message = error instanceof Error ? error.message : "Upload failed."
				setErrors((previous) => [...previous, `${file.name} — ${message}`])
			}
		}
		setProgress("")
	}

	return (
		<div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
			<input
				hidden
				multiple
				type="file"
				ref={picker}
				onChange={(event) => {
					const batch = Array.from(event.target.files ?? [])
					event.target.value = ""
					if (batch.length) void upload(batch)
				}}
			/>
			<Button type="button" disabled={!!progress} onClick={() => picker.current?.click()} title={max}>
				<UploadIcon /> <span aria-live="polite">{progress || "Upload files"}</span>
			</Button>
			{files.length > 0 && (
				<details className="min-w-0 flex-1 self-start rounded-md border px-3 py-1.5">
					<summary className="cursor-pointer">
						{files.length} {files.length === 1 ? "file" : "files"} saved
					</summary>
					<ul className="mt-1 max-h-52 overflow-auto">
						{files.map((file) => (
							<li key={file.src}>
								<a
									className="flex items-center gap-2 py-1 hover:underline"
									href={fileUrl(file.src)}
									download={file.name}
								>
									<Download className="size-4 shrink-0" />
									<span className="break-all">{file.name}</span>
								</a>
							</li>
						))}
					</ul>
				</details>
			)}
			{errors.length > 0 && (
				<div role="alert" className="w-full break-words text-destructive">
					{errors.join(" · ")}
				</div>
			)}
		</div>
	)
}
