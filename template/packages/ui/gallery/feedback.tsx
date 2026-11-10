import { useState } from 'react'
import {
  Alert,
  Breadcrumbs,
  Button,
  ConfirmDialog,
  ConsentBanner,
  Dialog,
  DropdownMenu,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Pagination,
  SegmentedControl,
  Sheet,
  Stepper,
  Tabs,
  Text,
  Toast,
  ToastProvider,
  useToast,
  type MenuItem,
} from '../src'
import './feedback.css'
import { Section, Spec } from './parts'

const tabs = [
  { id: 'upcoming', label: 'Upcoming', count: 8 },
  { id: 'past', label: 'Past', count: 124 },
  { id: 'cancelled', label: 'Cancelled', count: 3 },
  { id: 'no-shows', label: 'No-shows', count: 2 },
]

const ranges = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

const crumbs = [
  { label: 'Clients', href: '#feedback' },
  { label: 'Thandi Mokoena', href: '#feedback' },
  { label: 'Booking #1042' },
]

const steps = [{ label: 'Service' }, { label: 'Time' }, { label: 'Details' }, { label: 'Pay' }]

type Overlay = 'dialog' | 'confirm' | 'sheet'

/** The Feedback board, specimen for specimen. Overlays open from a button, since they cover the page. */
function FeedbackBoard() {
  const toast = useToast()
  const [undoShown, setUndoShown] = useState(true)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [tab, setTab] = useState('upcoming')
  const [range, setRange] = useState('week')
  const [page, setPage] = useState(2)
  const [step, setStep] = useState(1)

  const close = () => setOverlay(null)
  const selectedTab = tabs.find((t) => t.id === tab) ?? tabs[0]!

  const menuItems: MenuItem[] = [
    { label: 'Edit', icon: 'edit', shortcut: 'E', onSelect: () => toast({ message: 'Edit chosen' }) },
    { label: 'Duplicate', icon: 'copy', onSelect: () => toast({ message: 'Duplicate chosen' }) },
    { label: 'Send WhatsApp', icon: 'chat', onSelect: () => toast({ message: 'Send WhatsApp chosen' }) },
    { label: 'Delete', icon: 'trash', danger: true, separator: true, onSelect: () => setOverlay('confirm') },
  ]

  return (
    <>
      <Section title="Alerts and toasts">
        <Spec label="<Alert tone>">
          <Alert tone="info" title="Load-shedding at 18:00">
            Bookings stay on. Card machines may be slow.
          </Alert>
          <Alert tone="success" title="Payment received">
            R375 deposit from Thandi M.
          </Alert>
          <Alert tone="warning" title="SMS credits low">
            About 40 messages left.
          </Alert>
          <Alert tone="danger" title="Payment failed">
            The card was declined. Try another method.
          </Alert>
        </Spec>
        <Spec label="<Toast> · bottom of screen, 5 seconds">
          <div className="gf-stage gf-stage--toasts">
            {undoShown && (
              <Toast
                tone="success"
                message="Booking cancelled"
                action={{ label: 'Undo', onAction: () => setUndoShown(false) }}
              />
            )}
            <Toast message="Saved. Changes are live." />
            <Button
              variant="secondary"
              size="sm"
              className="gf-stage-button"
              onClick={() => {
                setUndoShown(true)
                toast({
                  message: 'Booking cancelled',
                  tone: 'success',
                  action: { label: 'Undo', onAction: () => toast({ message: 'Booking restored' }) },
                })
              }}
            >
              Show toast
            </Button>
          </div>
        </Spec>
        <Spec label="<ConsentBanner> · POPIA">
          <div className="gf-stage gf-stage--bottom">
            <ConsentBanner
              position="inline"
              privacyHref="#feedback"
              onAccept={() => toast({ message: 'Accepted' })}
              onEssential={() => toast({ message: 'Only essential' })}
            />
          </div>
        </Spec>
      </Section>

      <Section title="Overlays">
        <Spec label="<Dialog>">
          <div className="gf-stage gf-stage--overlay">
            <Button variant="secondary" size="sm" onClick={() => setOverlay('dialog')}>
              Open dialog
            </Button>
          </div>
          <Dialog
            open={overlay === 'dialog'}
            onClose={close}
            title="New client"
            footer={
              <>
                <Button variant="secondary" onClick={close}>
                  Cancel
                </Button>
                <Button onClick={close}>Add client</Button>
              </>
            }
          >
            <Input label="Name" hideLabel placeholder="Name" />
            <Input label="Mobile" hideLabel placeholder="Mobile number" type="tel" />
          </Dialog>
        </Spec>
        <Spec label="<ConfirmDialog destructive>">
          <div className="gf-stage gf-stage--overlay">
            <Button variant="secondary" size="sm" onClick={() => setOverlay('confirm')}>
              Open confirm dialog
            </Button>
          </div>
          <ConfirmDialog
            open={overlay === 'confirm'}
            onClose={close}
            onConfirm={() => {
              close()
              toast({ message: 'Client deleted', tone: 'success' })
            }}
            destructive
            title="Delete Thandi Mokoena?"
            description="Her 12 past bookings stay in your reports. This can't be undone."
            confirmLabel="Delete"
          />
        </Spec>
        <Spec label={'<Sheet side="right">'}>
          <div className="gf-stage gf-stage--overlay">
            <Button variant="secondary" size="sm" onClick={() => setOverlay('sheet')}>
              Open sheet
            </Button>
          </div>
          <Sheet
            open={overlay === 'sheet'}
            onClose={close}
            title="Booking #1042"
            footer={
              <>
                <Button variant="secondary" size="sm" onClick={close}>
                  Reschedule
                </Button>
                <Button size="sm" onClick={() => toast({ message: 'Checked in', tone: 'success' })}>
                  Check in
                </Button>
              </>
            }
          >
            <dl className="gf-dl">
              <dt>Client</dt>
              <dd>Thandi Mokoena</dd>
              <dt>When</dt>
              <dd>Thu 12 Nov, 10:30</dd>
              <dt>Service</dt>
              <dd>Knotless braids</dd>
              <dt>Paid</dt>
              <dd>R375 of R1 250</dd>
            </dl>
          </Sheet>
        </Spec>
        <Spec label="<DropdownMenu>">
          <div className="gf-stage gf-stage--menu">
            <DropdownMenu
              trigger={
                <Button variant="secondary" size="sm">
                  Actions <Icon name="chevron-down" size={14} />
                </Button>
              }
              items={menuItems}
            />
          </div>
        </Spec>
      </Section>

      <Section title="Navigation">
        <Spec label="<Tabs>">
          <Tabs aria-label="Bookings" tabs={tabs} value={tab} onChange={setTab}>
            <Text tone="muted" className="gf-note">
              {selectedTab.count} {selectedTab.label.toLowerCase()} bookings
            </Text>
          </Tabs>
        </Spec>
        <Spec label="<SegmentedControl>">
          <div>
            <SegmentedControl aria-label="Range" options={ranges} value={range} onChange={setRange} />
          </div>
          <p className="g-label gf-label">{'<Breadcrumbs>'}</p>
          <Breadcrumbs items={crumbs} />
        </Spec>
        <Spec label="<Pagination>">
          <Pagination page={page} pageCount={5} total={92} pageSize={20} onPageChange={setPage} />
        </Spec>
        <Spec label="<Stepper>">
          <Stepper steps={steps} current={step} />
          <div className="gf-between">
            <Button variant="secondary" size="sm" onClick={() => setStep(Math.max(0, step - 1))}>
              Back
            </Button>
            <Button size="sm" onClick={() => setStep(Math.min(steps.length - 1, step + 1))}>
              Continue
            </Button>
          </div>
        </Spec>
      </Section>

      <Section title="Empty and error states">
        <Spec label="<EmptyState>">
          <EmptyState
            className="gf-state"
            icon="calendar"
            title="No bookings yet"
            description="Share your booking link and they'll show up here."
            action={{ label: 'Copy booking link', onAction: () => toast({ message: 'Booking link copied' }) }}
          />
        </Spec>
        <Spec label={'<EmptyState variant="search">'}>
          <EmptyState
            className="gf-state"
            variant="search"
            title={'No clients match "Zan"'}
            description="Check the spelling or clear filters."
            action={{ label: 'Clear filters', onAction: () => toast({ message: 'Filters cleared' }) }}
          />
        </Spec>
        <Spec label="<ErrorState> · offline">
          <ErrorState
            className="gf-state"
            variant="offline"
            description="We'll save your changes and send them when you're back."
            onRetry={() => toast({ message: 'Still offline', tone: 'danger' })}
          />
        </Spec>
      </Section>
    </>
  )
}

/** The gallery has no toast region of its own, so this page brings one, as an app does once at its root. */
export function FeedbackDemo() {
  return (
    <ToastProvider>
      <FeedbackBoard />
    </ToastProvider>
  )
}
