import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, it } from 'vitest'
import { kit } from './index.js'

RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
})
const rule = (name: string) => kit.rules![name] as Parameters<typeof tester.run>[1]

tester.run('no-raw-elements', rule('no-raw-elements'), {
  valid: ['<Button>Save</Button>', '<div><Input label="Name" /></div>', '<form onSubmit={save}><Button type="submit">Save</Button></form>'],
  invalid: [
    { code: '<button>Save</button>', errors: [{ messageId: 'raw' }] },
    { code: '<div><input /><select><option /></select></div>', errors: 3 },
    { code: '<table />', errors: 1 },
  ],
})

tester.run('no-inline-style', rule('no-inline-style'), {
  valid: ['<Card className="p-4" />'],
  invalid: [
    { code: '<div style={{ color: "red" }} />', errors: [{ messageId: 'style' }] },
    { code: '<Card style={s} />', errors: 1 },
  ],
})

tester.run('no-arbitrary-values', rule('no-arbitrary-values'), {
  valid: [
    '<div className="mt-4 grid gap-2 text-muted" />',
    '<div className={cn("p-4", active && "bg-surface")} />',
    'const first = rows[0]; const label = `Row ${rows[1]}`',
  ],
  invalid: [
    { code: '<div className="w-[13px]" />', errors: [{ messageId: 'arbitrary' }] },
    { code: '<div className={cn("p-4", on && "bg-[#ff0000]")} />', errors: 1 },
    { code: 'const cls = `grid-cols-[1fr_2fr] ${x}`', errors: 1 },
    { code: '<div className="[&>p]:mt-2" />', errors: 1 },
    { code: '<div className="bg-(--brand)" />', errors: 1 },
  ],
})

tester.run('style-lines', rule('style-lines'), {
  valid: [
    '<div className="border rounded-lg border-border" />',
    '<div className="border-2 border-t-0 divide-y" />',
    '<p>The border-4 rule</p>',
  ],
  invalid: [
    { code: '<div className="p-4 border-4" />', errors: [{ messageId: 'fixed' }] },
    { code: '<div className={cn("border-t-8", x)} />', errors: 1 },
    { code: '<ul className="md:divide-y-3" />', errors: 1 },
  ],
})

tester.run('page-layout', rule('page-layout'), {
  valid: [
    'export default function Home() { return <AppShell brand="x" nav={nav}><p>Hi</p></AppShell> }',
    'const SignIn = () => <AuthLayout><SignInForm /></AuthLayout>; export default SignIn',
    'export default function Page() { if (!user) return <Navigate to="/sign-in" />; return loading ? null : <AppShell>{rows.map((r) => { return <Row key={r.id} /> })}</AppShell> }',
    'function Book() { return <PublicShell brand="x"><Steps /></PublicShell> } export default Book',
  ],
  invalid: [
    { code: 'export default function Home() { return <div>Hi</div> }', errors: [{ messageId: 'root' }] },
    { code: 'export default function Home() { return <><AppShell /></> }', errors: 1 },
    { code: 'export default function Home() { return ok ? <AppShell /> : <p>No</p> }', errors: 1 },
    { code: 'export function Home() { return <AppShell /> }', errors: [{ messageId: 'noDefault' }] },
    { code: 'export default function Home() { return render() }', errors: 1 },
  ],
})
