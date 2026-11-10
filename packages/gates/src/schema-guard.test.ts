import { describe, expect, it } from 'vitest'
import { classifyPlan, refused, widens, type PlannedStatement } from './schema-guard'

// Statements as pg-schema-diff 1.0.9 writes them.
const s = (ddl: string, ...hazards: string[]): PlannedStatement => ({ ddl, timeoutMs: 3000, lockTimeoutMs: 3000, hazards })
const classOf = (ddl: string, types?: Map<string, string>, ...hazards: string[]) =>
  classifyPlan([s(ddl, ...hazards)], types)[0]!.class

describe('classifyPlan', () => {
  it('allows everything done to a table created in the same change', () => {
    const plan = classifyPlan([
      s('CREATE TABLE "public"."bookings" (\n\t"id" uuid DEFAULT gen_random_uuid() NOT NULL,\n\t"customer_id" uuid NOT NULL\n)'),
      s('CREATE UNIQUE INDEX CONCURRENTLY bookings_pkey ON public.bookings USING btree (id)'),
      s('ALTER TABLE "public"."bookings" ADD CONSTRAINT "bookings_pkey" PRIMARY KEY USING INDEX "bookings_pkey"'),
      s('ALTER TABLE "public"."bookings" ADD CONSTRAINT "bookings_customer_id_fk" FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE NOT VALID'),
      s('ALTER TABLE "public"."bookings" VALIDATE CONSTRAINT "bookings_customer_id_fk"'),
      s('CREATE SEQUENCE "public"."junk_id_seq"\n\tAS integer'),
      s('ALTER SEQUENCE "public"."junk_id_seq" OWNED BY "public"."junk"."id"'),
    ])
    expect(plan.map((p) => p.class)).toEqual(['safe', 'safe', 'safe', 'safe', 'safe', 'safe', 'safe'])
    expect(refused(plan)).toEqual([])
  })

  it('allows new nullable columns, columns with a default, and plain indexes', () => {
    expect(classOf('ALTER TABLE "public"."customers" ADD COLUMN "email" text COLLATE "pg_catalog"."default"')).toBe('safe')
    expect(classOf('ALTER TABLE "public"."customers" ADD COLUMN "vip" boolean DEFAULT false NOT NULL')).toBe('safe')
    expect(classOf('CREATE INDEX CONCURRENTLY bookings_code_idx ON public.bookings USING btree (code)', undefined, 'INDEX_BUILD')).toBe('safe')
  })

  it('blocks a new required column without a default', () => {
    expect(classOf('ALTER TABLE "public"."customers" ADD COLUMN "tier" text COLLATE "pg_catalog"."default" NOT NULL')).toBe('blocked')
  })

  it('blocks making an existing column required, including the temporary constraint used for it', () => {
    const plan = classifyPlan([
      s('ALTER TABLE "public"."bookings" ADD CONSTRAINT "pgschemadiff_tmpnn_syTyTMwiTlGOjHJpe672AQ" CHECK("code" IS NOT NULL) NOT VALID'),
      s('ALTER TABLE "public"."bookings" VALIDATE CONSTRAINT "pgschemadiff_tmpnn_syTyTMwiTlGOjHJpe672AQ"'),
      s('ALTER TABLE "public"."bookings" ALTER COLUMN "code" SET NOT NULL'),
      s('ALTER TABLE "public"."bookings" DROP CONSTRAINT "pgschemadiff_tmpnn_syTyTMwiTlGOjHJpe672AQ"'),
    ])
    expect(plan.map((p) => p.class)).toEqual(['blocked', 'blocked', 'blocked', 'blocked'])
  })

  it('marks unique and foreign key constraints on existing tables as risky', () => {
    expect(classOf('CREATE UNIQUE INDEX CONCURRENTLY customers_email_unique ON public.customers USING btree (email)', undefined, 'INDEX_BUILD')).toBe('risky')
    expect(classOf('ALTER TABLE "public"."customers" ADD CONSTRAINT "customers_email_unique" UNIQUE USING INDEX "customers_email_unique"')).toBe('risky')
    expect(classOf('ALTER TABLE "public"."bookings" ADD CONSTRAINT "bookings_ref_fk" FOREIGN KEY (ref) REFERENCES customers(id) NOT VALID')).toBe('risky')
    expect(classOf('ALTER TABLE "public"."bookings" VALIDATE CONSTRAINT "bookings_ref_fk"')).toBe('risky')
    expect(classOf('ALTER TABLE "public"."bookings" ADD CONSTRAINT "positive" CHECK((length(code) > 0)) NOT VALID')).toBe('risky')
  })

  it('allows a type to widen and blocks it narrowing', () => {
    const types = new Map([
      ['customers.name', 'character varying(50)'],
      ['customers.note', 'text'],
      ['customers.visits', 'integer'],
    ])
    expect(classOf('ALTER TABLE "public"."customers" ALTER COLUMN "name" SET DATA TYPE text COLLATE "pg_catalog"."default" using "name"::text', types, 'ACQUIRES_ACCESS_EXCLUSIVE_LOCK')).toBe('safe')
    expect(classOf('ALTER TABLE "public"."customers" ALTER COLUMN "visits" SET DATA TYPE bigint using "visits"::bigint', types, 'ACQUIRES_ACCESS_EXCLUSIVE_LOCK')).toBe('safe')
    expect(classOf('ALTER TABLE "public"."customers" ALTER COLUMN "note" SET DATA TYPE character varying(10) COLLATE "pg_catalog"."default" using "note"::character varying(10)', types, 'ACQUIRES_ACCESS_EXCLUSIVE_LOCK')).toBe('blocked')
    // Without knowing the current type, nothing is assumed.
    expect(classOf('ALTER TABLE "public"."customers" ALTER COLUMN "name" SET DATA TYPE text COLLATE "pg_catalog"."default" using "name"::text')).toBe('blocked')
    expect(classOf('ANALYZE "public"."customers" ("name")', types, 'IMPACTS_DATABASE_PERFORMANCE')).toBe('safe')
  })

  it('marks dropped columns and tables as destructive', () => {
    expect(classOf('ALTER TABLE "public"."customers" DROP COLUMN "old"', undefined, 'DELETES_DATA')).toBe('destructive')
    expect(classOf('DROP TABLE "public"."junk"', undefined, 'DELETES_DATA')).toBe('destructive')
    expect(classOf('DROP INDEX CONCURRENTLY "public"."bookings_starts_idx"', undefined, 'INDEX_DROPPED')).toBe('safe')
  })

  it('blocks anything it does not recognise', () => {
    expect(classOf('CREATE EXTENSION "pg_trgm"')).toBe('blocked')
    expect(classOf('ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY')).toBe('blocked')
    expect(classOf('CREATE FUNCTION public.f() RETURNS int LANGUAGE sql AS $$ select 1 $$')).toBe('blocked')
  })
})

describe('widens', () => {
  it('knows which type changes keep every value', () => {
    expect(widens('character varying(50)', 'text')).toBe(true)
    expect(widens('character varying(50)', 'character varying(80)')).toBe(true)
    expect(widens('character varying(50)', 'character varying')).toBe(true)
    expect(widens('character varying(50)', 'character varying(20)')).toBe(false)
    expect(widens('character varying', 'character varying(20)')).toBe(false)
    expect(widens('smallint', 'bigint')).toBe(true)
    expect(widens('bigint', 'integer')).toBe(false)
    expect(widens('text', 'integer')).toBe(false)
    expect(widens('integer', 'text')).toBe(false)
  })
})
