// Monaco with only what this app uses. The full package adds dozens of languages
// and background workers that would compete with rendering for memory.
import * as monaco from 'monaco-editor/editor/editor.api.js'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import 'monaco-editor/features/register.all.js'
import 'monaco-editor/languages/definitions/css/register.js'
import 'monaco-editor/languages/definitions/html/register.js'
import 'monaco-editor/languages/definitions/javascript/register.js'

self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

// Monaco needs plain hex values. Keep them in step with the theme in index.css.
monaco.editor.defineTheme('studio', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#0a0e18',
    'editor.foreground': '#eef3fb',
    'editorLineNumber.foreground': '#6f809a',
    'editorLineNumber.activeForeground': '#eef3fb',
    'editorCursor.foreground': '#3ad0e6',
    'editor.lineHighlightBackground': '#131b2b',
    'editor.lineHighlightBorder': '#00000000',
    'editor.placeholder.foreground': '#9fb0c8',
    'editorWidget.background': '#131b2b',
    'editorWidget.border': '#2a3852',
    'input.background': '#0a0e18',
    focusBorder: '#00000000',
  },
})

export { monaco }
