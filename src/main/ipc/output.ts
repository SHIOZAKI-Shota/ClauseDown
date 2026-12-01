import * as wf from '../workflow'
import * as schedule from '../schedule'
import { mainWindow } from '../window'
import { addMadeFolder, assertAllowedDir, keepExported } from '../access'
import type { Handlers } from './types'

const exporter = () => import('../export')

export const outputHandlers = {
	scheduleAll: schedule.scheduleAll,
	exportFile: async (req) => {
		if (req?.dir) await assertAllowedDir(req.dir)
		return keepExported(await (await exporter()).exportFile(mainWindow(), req))
	},
	previewPdf: async (source, style, base) => {
		if (base?.dir) await assertAllowedDir(base.dir)
		return (await exporter()).previewPdf(source, style, base)
	},
	occurrences: schedule.occurrences,
	occurrencesAll: schedule.occurrencesAll,
	exportSchedule: async (dir, today) => {
		if (dir) await assertAllowedDir(dir)
		const r = await (await exporter()).exportScheduleIcs(mainWindow(), dir, today)
		if (r) keepExported(r.path)
		return r
	},
	listEvents: schedule.listEvents,
	saveEvent: schedule.saveEvent,
	deleteEvent: schedule.deleteEvent,
	setEventDone: schedule.setEventDone,
	getEventKinds: schedule.getEventKinds,
	saveEventKinds: schedule.saveEventKinds,
	listDeliveries: async (dir: string, docPath?: string) => {
		const list = await wf.listDeliveries(dir, docPath)
		for (const d of list) if (d.folder) addMadeFolder(d.folder)
		return list
	},
	deliver: async (dir, input) => {
		const rec = await (await exporter()).deliverWithDialog(mainWindow(), dir, input)
		if (rec?.folder) addMadeFolder(rec.folder)
		return rec
	},
} satisfies Partial<Handlers>
