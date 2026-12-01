import type CodeEditor from '~/components/CodeEditor.vue'

export type EditorRef = { readonly value?: InstanceType<typeof CodeEditor> }
