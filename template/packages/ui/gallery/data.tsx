import {
  Avatar,
  Badge,
  BarChart,
  Button,
  Card,
  DataTable,
  DescriptionList,
  Invoice,
  ItemList,
  ListItem,
  MonthCalendar,
  ProductCard,
  ServiceCard,
  StatCard,
  Timeline,
  type BadgeTone,
  type DataTableColumn,
  type StatCardProps,
  type TimelineItem,
} from '../src'
import { formatDate, formatPhone, formatRand } from '../src/formats'
import './data.css'
import { Section, Spec } from './parts'

const stats: StatCardProps[] = [
  {
    label: 'Revenue',
    value: formatRand(1420000, { showCents: false }),
    change: '+12%',
    sparkline: [0.3, 0.4, 0.35, 0.5, 0.55, 0.5, 0.7, 0.8],
  },
  { label: 'Bookings', value: '86', change: '+8%', sparkline: [0.4, 0.5, 0.45, 0.6, 0.5, 0.65, 0.7, 0.75] },
  { label: 'New clients', value: '19', change: '−3%', sparkline: [0.6, 0.5, 0.55, 0.45, 0.5, 0.4, 0.45, 0.42] },
  {
    label: 'No-show rate',
    value: '2.3%',
    change: '−1.1 pts',
    // Fewer no-shows is good news, so the fall is green.
    changeTone: 'success',
    sparkline: [0.7, 0.6, 0.55, 0.5, 0.4, 0.35, 0.3, 0.25],
  },
]

type Status = 'Paid' | 'Pending' | 'Overdue' | 'Draft'
type InvoiceRow = { no: string; client: string; issued: string; status: Status; amount: number }

const invoices: InvoiceRow[] = [
  { no: 'INV-0048', client: 'Thandi Mokoena', issued: '2026-11-09', status: 'Pending', amount: 106400 },
  { no: 'INV-0047', client: 'Ayanda Nkosi', issued: '2026-11-07', status: 'Paid', amount: 85000 },
  { no: 'INV-0046', client: 'Grace Fellowship', issued: '2026-11-05', status: 'Paid', amount: 420000 },
  { no: 'INV-0045', client: 'Pieter van Wyk', issued: '2026-11-02', status: 'Overdue', amount: 145000 },
  { no: 'INV-0044', client: 'Zanele Dube', issued: '2026-10-30', status: 'Paid', amount: 62000 },
  { no: 'INV-0043', client: 'Moosa Auto Body', issued: '2026-10-28', status: 'Draft', amount: 1280000 },
]

const statusTone: Record<Status, BadgeTone> = {
  Paid: 'success',
  Pending: 'warning',
  Overdue: 'danger',
  Draft: 'neutral',
}

const invoiceColumns: DataTableColumn<InvoiceRow>[] = [
  {
    key: 'no',
    header: 'Invoice',
    rowHeader: true,
    sortValue: (r) => r.no,
    cell: (r) => <span className="gd-strong">{r.no}</span>,
  },
  { key: 'client', header: 'Client', cell: (r) => <Avatar name={r.client} showName className="gd-client" /> },
  {
    key: 'issued',
    header: 'Issued',
    sortValue: (r) => r.issued,
    cell: (r) => <span className="gd-muted">{formatDate(r.issued)}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (r) => (
      <Badge tone={statusTone[r.status]} dot>
        {r.status}
      </Badge>
    ),
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'end',
    sortValue: (r) => r.amount,
    cell: (r) => <span className="gd-strong">{formatRand(r.amount)}</span>,
  },
]

const months = ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']
const revenueRands = [18400, 12100, 15800, 17200, 16400, 19900, 21300, 20100, 22800, 24600, 26900, 14200]
const revenue = months.map((month, index) => ({
  label: month,
  shortLabel: month.charAt(0),
  value: (revenueRands[index] ?? 0) * 100,
}))

const activity: TimelineItem[] = [
  { title: 'Invoice INV-0048 sent by SMS', when: 'Today, 09:14', tone: 'primary' },
  {
    title: `Deposit of ${formatRand(37500, { showCents: false })} received`,
    when: 'Yesterday, 18:02',
    tone: 'success',
  },
  { title: 'Booking moved to Thu 10:30', when: 'Mon, 11:40' },
  { title: 'Client added from booking page', when: '2 Nov' },
  { title: 'Consent to SMS recorded', when: '2 Nov' },
]

const record = [
  { term: 'Mobile', detail: formatPhone('+27821234567') },
  { term: 'Email', detail: 'thandi.m@mail.co.za' },
  { term: 'Area', detail: 'Soshanguve, Gauteng' },
  { term: 'Visits', detail: '12 · last on 7 Oct' },
  { term: 'Spent', detail: formatRand(984000) },
]

const bookingsByDay: Record<number, string[]> = {
  3: ['Braids · Ayanda'],
  7: ['Silk press'],
  10: ['Thandi 10:30', 'Walk-in'],
  12: ['Grace event'],
  14: ['Braids · Zanele'],
  18: ['Stock count'],
  21: ['Wedding party'],
  26: ['Silk press'],
  28: ['Braids · Lindi'],
}
const bookings = Object.entries(bookingsByDay).flatMap(([day, titles]) =>
  titles.map((title) => ({ date: `2026-11-${day.padStart(2, '0')}`, title })),
)

const people = [
  { name: 'Lerato Mahlangu', role: 'Owner', status: 'Online' },
  { name: 'Nomsa Ndlovu', role: 'Stylist', status: '3 today' },
  { name: 'Kagiso Dlamini', role: 'Reception', status: 'Off' },
]

/** The gallery's menus and buttons have nothing to do. */
const nothing = () => undefined

/** The Data display board, specimen for specimen. */
export function DataDemo() {
  return (
    <>
      <Section title="Stats">
        <div className="gd-wide">
          <Spec label="<StatCard> · <StatCard sparkline>">
            <div className="gd-stats">
              {stats.map((stat) => (
                <StatCard key={stat.label} {...stat} />
              ))}
            </div>
          </Spec>
        </div>
      </Section>

      <Section title="Table">
        <div className="gd-wide">
          <Spec label="<DataTable sortable selectable> · toolbar, bulk actions, row menu">
            <DataTable
              caption="Invoices"
              rows={invoices}
              rowKey={(r) => r.no}
              rowLabel={(r) => r.no}
              columns={invoiceColumns}
              selectable
              defaultSort={{ key: 'issued', direction: 'desc' }}
              search={{ text: (r) => `${r.no} ${r.client}`, placeholder: 'Search invoices' }}
              toolbar={
                <>
                  <Button variant="secondary" size="sm" icon="filter">
                    Status
                  </Button>
                  <Button variant="secondary" size="sm">
                    This month
                  </Button>
                </>
              }
              actions={
                <>
                  <Button variant="secondary" size="sm" icon="download">
                    Export CSV
                  </Button>
                  <Button size="sm" icon="plus">
                    New invoice
                  </Button>
                </>
              }
              bulkActions={() => (
                <>
                  <Button variant="secondary" size="sm">
                    Send reminder
                  </Button>
                  <Button variant="secondary" size="sm">
                    Mark as paid
                  </Button>
                </>
              )}
              rowMenu={() => [
                { label: 'Open', onSelect: nothing },
                { label: 'Send reminder', onSelect: nothing },
                { label: 'Delete', danger: true, onSelect: nothing },
              ]}
              footer={
                <>
                  <span>6 of 48 invoices</span>
                  <span className="gd-pager">
                    <Button variant="secondary" size="sm">
                      Previous
                    </Button>
                    <Button variant="secondary" size="sm">
                      Next
                    </Button>
                  </span>
                </>
              }
            />
          </Spec>
        </div>
      </Section>

      <div className="gd-three">
        <Section title="Chart">
          <Spec label="<BarChart> · single series">
            <BarChart title="Revenue" data={revenue} formatValue={formatRand} max={2800000} defaultSelected={10} />
          </Spec>
        </Section>
        <Section title="Activity">
          <Spec label="<Timeline>">
            <Card padded={false} className="gd-card">
              <Timeline items={activity} />
            </Card>
          </Spec>
        </Section>
        <Section title="Record">
          <Spec label="<DescriptionList>">
            <Card padded={false}>
              <ListItem
                as="div"
                size="lg"
                leading={<Avatar name="Thandi Mokoena" size="lg" />}
                title="Thandi Mokoena"
                subtitle="Client since March 2024"
                trailing={
                  <Button variant="secondary" size="sm">
                    Edit
                  </Button>
                }
              />
              <DescriptionList items={record} />
            </Card>
          </Spec>
        </Section>
      </div>

      <Section title="Calendar">
        <div className="gd-wide">
          <Spec label="<MonthCalendar> · events">
            <MonthCalendar defaultMonth="2026-11-01" today="2026-11-09" events={bookings} />
          </Spec>
        </div>
      </Section>

      <Section title="Commerce">
        <div className="gd-wide gd-commerce">
          <Spec label="<ProductCard>">
            <ProductCard
              name="Shea butter hair mask"
              price={18900}
              meta="250 ml · 14 in stock"
              action={<Button size="sm">Add to cart</Button>}
            />
          </Spec>
          <div className="gd-stack">
            <Spec label="<ServiceCard>">
              <ServiceCard
                name="Knotless braids, medium"
                price={125000}
                description="Shoulder length. Hair included. 30% deposit to book."
                duration={240}
                action={
                  <Button variant="secondary" size="sm">
                    Book
                  </Button>
                }
              />
            </Spec>
            <Spec label="<ListItem>">
              <ItemList aria-label="Staff">
                {people.map((person) => (
                  <ListItem
                    key={person.name}
                    leading={<Avatar name={person.name} />}
                    title={person.name}
                    subtitle={person.role}
                    trailing={person.status}
                  />
                ))}
              </ItemList>
            </Spec>
          </div>
          <div className="gd-span2">
            <Spec label="<Invoice> · VAT invoice, printable">
              <Invoice
                number="INV-0048"
                date="2026-11-09"
                seller={{
                  name: "Lerato's Hair Studio",
                  address: '14 Mabopane Hwy, Soshanguve, 0152',
                  vatNumber: '4123456789',
                }}
                buyer={{ name: 'Thandi Mokoena', phone: '+27821234567' }}
                // The board lists prices before VAT and adds the 15% at the foot.
                pricesIncludeVat={false}
                lines={[
                  { description: 'Knotless braids, medium', quantity: 1, unitPrice: 108696 },
                  { description: 'Shea butter hair mask', quantity: 1, unitPrice: 16434 },
                ]}
                payments={[{ label: 'Deposit paid', amount: 37500 }]}
              />
            </Spec>
          </div>
        </div>
      </Section>

      {/* Not on the board, but every app meets them, so they are here to be checked. */}
      <Section title="States the board leaves out">
        <Spec label="<StatCard> · no sparkline · href">
          <StatCard
            label="Outstanding"
            value={formatRand(145000, { showCents: false })}
            change="1 invoice"
            changeLabel="overdue"
            href="#data"
          />
        </Spec>
        <Spec label="<ListItem href>">
          <ItemList aria-label="Clients">
            <ListItem
              leading={<Avatar name="Ayanda Nkosi" />}
              title="Ayanda Nkosi"
              subtitle={`Last visit ${formatDate('2026-11-07')}`}
              trailing={<Badge tone="success">Paid</Badge>}
              href="#data"
            />
            <ListItem
              leading={<Avatar name="Pieter van Wyk" />}
              title="Pieter van Wyk"
              subtitle={`Last visit ${formatDate('2026-11-02')}`}
              trailing={<Badge tone="danger">Overdue</Badge>}
              href="#data"
            />
          </ItemList>
        </Spec>
        <div className="gd-wide">
          <Spec label="<DataTable loading>">
            <DataTable
              caption="Invoices, loading"
              rows={[]}
              rowKey={(r: InvoiceRow) => r.no}
              columns={invoiceColumns}
              selectable
              loading
            />
          </Spec>
        </div>
        <div className="gd-wide">
          <Spec label="<DataTable empty>">
            <DataTable
              caption="Invoices, none yet"
              rows={[]}
              rowKey={(r: InvoiceRow) => r.no}
              columns={invoiceColumns}
              empty="No invoices yet. Create your first one to get paid."
            />
          </Spec>
        </div>
      </Section>
    </>
  )
}
