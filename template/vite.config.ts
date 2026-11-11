import { relative } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import ts from 'typescript'
import { defineConfig, type Plugin } from 'vite'

/**
 * For the Test preview only: mark every element a page writes with the file and line it is
 * written on, so the owner can point at something in the studio's preview and the builder
 * knows exactly what they mean. The published app is built without it.
 */
const sourceTags = (): Plugin => ({
  name: 'bms-source-tags',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0]!
    if (!file.endsWith('.tsx') || file.includes('/node_modules/') || !file.includes('/apps/web/')) return null
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const where = relative(process.cwd(), file)
    const marks: { at: number; text: string }[] = []
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
        marks.push({ at: node.tagName.getEnd(), text: ` data-bms-src="${where}:${line}" data-bms-component="${node.tagName.getText()}"` })
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
    if (!marks.length) return null
    let out = code
    // Last first, so earlier positions stay true.
    for (const mark of marks.sort((a, b) => b.at - a.at)) out = out.slice(0, mark.at) + mark.text + out.slice(mark.at)
    return { code: out, map: null }
  },
})

// The web app lives in apps/web and builds to static files. In development,
// /api goes to the app's server.
export default defineConfig({
  root: 'apps/web',
  plugins: [...(process.env.BMS_SOURCE_TAGS ? [sourceTags()] : []), react(), tailwindcss()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8080' } },
  build: { outDir: '../../.bundle/web', emptyOutDir: true },
})
