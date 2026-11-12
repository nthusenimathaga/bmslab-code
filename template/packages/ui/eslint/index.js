/**
 * The UI rules. They keep an app's pages built from the kit alone:
 * no hand-made form controls, no hand-written styling, every page inside a kit layout.
 */

const rawElements = new Set(['button', 'input', 'select', 'textarea', 'option', 'dialog', 'table'])

const noRawElements = {
  meta: {
    type: 'problem',
    docs: { description: 'Form controls, dialogs and tables come from @app/ui' },
    messages: { raw: 'Use the @app/ui component instead of a raw <{{name}}>.' },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type === 'JSXIdentifier' && rawElements.has(node.name.name)) {
          context.report({ node, messageId: 'raw', data: { name: node.name.name } })
        }
      },
    }
  },
}

const noInlineStyle = {
  meta: {
    type: 'problem',
    docs: { description: 'Styling comes from the kit and the theme, never from a style attribute' },
    messages: { style: 'Do not set style. Use @app/ui components and the theme tokens.' },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.name === 'style') context.report({ node, messageId: 'style' })
      },
    }
  },
}

// w-[13px], bg-[#fff], [&>p]:mt-2, bg-(--my-colour)
const arbitrary = /-\[[^\]\s]+\]|\[[^\]\s]+\]:|-\(--[^)\s]+\)/

const noArbitraryValues = {
  meta: {
    type: 'problem',
    docs: { description: 'Class names use the theme scale, never one-off values' },
    messages: { arbitrary: 'Do not use arbitrary values such as "{{found}}". Use the spacing scale and theme tokens.' },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      const found = typeof text === 'string' && arbitrary.exec(text)
      if (found) context.report({ node, messageId: 'arbitrary', data: { found: found[0] } })
    }
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    }
  },
}

// border-4, border-t-8, divide-y-3: fixed widths. border, border-2 and border-0 follow the style.
const fixedLine = /(?:^|[\s:])((?:border|divide)(?:-[xytrblse])?-(?:[13-9]|\d{2,}))(?=$|\s)/

const styleLines = {
  meta: {
    type: 'problem',
    docs: { description: 'Border widths follow the style the owner chose' },
    messages: { fixed: 'Do not use "{{found}}". Use "border" or "border-2", which follow the app\'s style.' },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      const found = typeof text === 'string' && fixedLine.exec(text)
      if (found) context.report({ node, messageId: 'fixed', data: { found: found[1] } })
    }
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    }
  },
}

const isFunction = (node) =>
  node && ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type)

/** The expressions a function can return, not counting functions nested inside it. */
function returnedExpressions(fn) {
  if (fn.body.type !== 'BlockStatement') return [fn.body]
  const found = []
  const walk = (node) => {
    if (!node || typeof node.type !== 'string' || isFunction(node)) return
    if (node.type === 'ReturnStatement') found.push(node.argument)
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent') continue
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === 'object') walk(child)
      }
    }
  }
  walk(fn.body)
  return found
}

const pageLayout = {
  meta: {
    type: 'problem',
    docs: { description: 'Every page renders inside one of the kit layouts' },
    messages: {
      noDefault: 'A page file must default-export its page component.',
      root: 'A page must return <{{allowed}}> at its top level, so it sits inside a kit layout.',
    },
    schema: [{ type: 'array', items: { type: 'string' } }],
  },
  create(context) {
    const allowed = context.options[0] ?? ['AppShell', 'AuthLayout', 'PublicShell', 'Navigate']
    const functions = new Map()
    let page = null

    const checkReturn = (node) => {
      if (!node || (node.type === 'Literal' && node.value === null)) return
      if (node.type === 'ConditionalExpression') return [node.consequent, node.alternate].forEach(checkReturn)
      if (node.type === 'LogicalExpression') return checkReturn(node.right)
      const name = node.type === 'JSXElement' && node.openingElement.name.name
      if (!allowed.includes(name)) {
        context.report({ node, messageId: 'root', data: { allowed: allowed.join('>, <') } })
      }
    }

    return {
      FunctionDeclaration(node) {
        if (node.id && node.parent.type === 'Program') functions.set(node.id.name, node)
      },
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && isFunction(node.init)) functions.set(node.id.name, node.init)
      },
      ExportDefaultDeclaration(node) {
        page = node.declaration
      },
      'Program:exit'(program) {
        const fn = page?.type === 'Identifier' ? functions.get(page.name) : page
        if (!isFunction(fn)) return context.report({ node: page ?? program, messageId: 'noDefault' })
        returnedExpressions(fn).forEach(checkReturn)
      },
    }
  },
}

export const kit = {
  rules: {
    'no-raw-elements': noRawElements,
    'no-inline-style': noInlineStyle,
    'no-arbitrary-values': noArbitraryValues,
    'style-lines': styleLines,
    'page-layout': pageLayout,
  },
}

/**
 * The ESLint configuration for an app. appRoot is the app's folder relative to the ESLint
 * config that uses it: empty inside an app, "template/" in the platform's own repo.
 */
export function kitConfig(appRoot = '') {
  return [
    {
      files: [`${appRoot}apps/web/**/*.{ts,tsx}`],
      plugins: { kit },
      rules: {
        'kit/no-raw-elements': 'error',
        'kit/no-inline-style': 'error',
        'kit/no-arbitrary-values': 'error',
        'kit/style-lines': 'error',
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              { group: ['@bmslab/sdk', '@bmslab/sdk/*'], message: 'The SDK is for the server. The web app calls its own /api routes.' },
              { group: ['*.css', '!@app/ui/app.css'], message: 'Apps add no stylesheets. Styling comes from @app/ui.' },
              { group: ['@app/server', '@app/server/*', '@app/schema', '@app/schema/*'], message: 'The web app shares code with the server only through @app/shared.' },
            ],
          },
        ],
      },
    },
    {
      files: [`${appRoot}apps/web/src/pages/**/*.tsx`],
      rules: { 'kit/page-layout': 'error' },
    },
    {
      files: [`${appRoot}apps/server/**/*.ts`],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [{ name: '@app/ui', message: 'The server may use @app/ui/formats only.' }],
            patterns: [{ group: ['@app/web', '@app/web/*'], message: 'The server does not import from the web app.' }],
          },
        ],
        'no-restricted-syntax': [
          'error',
          {
            selector: "MemberExpression[object.name='process'][property.name='env']",
            message: 'Settings reach the app through @bmslab/sdk, not process.env.',
          },
        ],
      },
    },
  ]
}
