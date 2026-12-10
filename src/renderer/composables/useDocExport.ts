import type { Ref } from 'vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import type { LegalDoc } from '@shared/legal-parser'
import { useApp } from '~/stores/app'
import { toPlain } from '~/utils/ipc'
import { usePdfSign } from './usePdfSign'
import { useT } from './useT'

type ExportFormat = 'pdf' | 'docx' | 'html' | 'md' | 'lean'

export function useDocExport(o: { doc: Ref<LegalDoc>; text: Ref<string>; path: string; cdsign: Ref<boolean>; writeNow: () => Promise<unknown> }) {
	const app = useApp()
	const t = useT()
	const pdfSign = usePdfSign()
	const cdsignOpen = ref(false)

	async function exportAs(format: ExportFormat) {
		await o.writeNow()
		const name = o.doc.value.title || o.path.replace(/\.md$/, '')
		const signing = format === 'pdf' ? await pdfSign.plan('export', `${name}.pdf`, undefined, { dir: app.repoDir ?? undefined }) : { sign: false }
		if (!signing) return
		const out = await app.run(() =>
			window.api.exportFile({
				kind: 'doc',
				format,
				source: o.text.value,
				name,
				style: toPlain(app.style),
				dir: app.repoDir!,
				docPath: o.path,
				...signing,
			}),
		)
		if (out) app.notifyExported(t.value.editor.exported, out)
	}

	const exportMenu = computed<DropdownMenuItem[]>(() => {
		const m = t.value.editor.toolbar
		return [
			{ label: m.exportPdf, icon: 'i-lucide-file-text', onSelect: () => exportAs('pdf') },
			{ label: m.exportWord, icon: 'i-lucide-file-type', onSelect: () => exportAs('docx') },
			{ label: m.exportHtml, icon: 'i-lucide-file-code', onSelect: () => exportAs('html') },
			...(app.experiment('houritsuExport') ? [{ label: m.exportMd, icon: 'i-lucide-file-code-2', onSelect: () => exportAs('md') }] : []),
			...(app.experiment('leanExport') ? [{ label: m.exportLean, icon: 'i-lucide-sigma', onSelect: () => exportAs('lean') }] : []),
			...(o.cdsign.value ? [{ label: t.value.mdsig.export.menu, icon: 'i-lucide-signature', onSelect: () => (cdsignOpen.value = true) }] : []),
		]
	})
	return { exportMenu, cdsignOpen }
}
