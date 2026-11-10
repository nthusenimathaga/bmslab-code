import { useState } from 'react'
import {
  Avatar,
  AvatarGroup,
  Badge,
  Button,
  ButtonGroup,
  Checkbox,
  Divider,
  Field,
  Input,
  Progress,
  RadioGroup,
  SearchInput,
  Select,
  Skeleton,
  Spinner,
  Switch,
  Tag,
  Textarea,
  Tooltip,
} from '../src'
import './atoms.css'
import { Section, Spec } from './parts'

const ranges = ['Day', 'Week', 'Month']

const switches = [
  { label: 'Accept online bookings', description: 'Clients can book from your website', on: true },
  { label: 'Holiday mode', description: 'Pause bookings until you switch back', on: false },
]

/** The Atoms board, specimen for specimen. */
export function AtomsDemo() {
  const [range, setRange] = useState('Week')
  const [tags, setTags] = useState(['Braids', 'Walk-ins welcome', 'Soshanguve'])

  return (
    <>
      <Section title="Buttons">
        <Spec label="<Button variant>">
          <div className="ga-row">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Delete</Button>
            <Button variant="link">Link</Button>
          </div>
        </Spec>
        <Spec label="<Button size>">
          <div className="ga-row">
            <Button size="sm">Small</Button>
            <Button>Medium</Button>
            <Button size="lg">Large</Button>
          </div>
        </Spec>
        <Spec label="<Button icon · loading · disabled>">
          <div className="ga-row">
            <Button icon="plus">Add booking</Button>
            <Button variant="secondary" icon="settings" iconOnly aria-label="Settings" />
            <Button loading>Saving</Button>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
          </div>
        </Spec>
        <Spec label="<ButtonGroup>">
          <div>
            <ButtonGroup aria-label="Range">
              {ranges.map((r) => (
                <Button key={r} variant="secondary" aria-pressed={r === range} onClick={() => setRange(r)}>
                  {r}
                </Button>
              ))}
            </ButtonGroup>
          </div>
        </Spec>
      </Section>

      <Section title="Text fields">
        <Spec label="<Input> default · focus">
          <Input label="Full name" placeholder="e.g. Naledi Khumalo" help="As it appears on your ID" />
          {/* The board draws the focus state without focus, so this one is built by hand on Field. */}
          <Field label="Email" htmlFor="atoms-focus">
            <input id="atoms-focus" className="k-input k-input--focus" defaultValue="naledi@mail.co.za" />
          </Field>
        </Spec>
        <Spec label="<Input> error · disabled">
          <Input label="Email" defaultValue="naledi@mail" error="Enter a full email address" />
          <Input label="Account number" defaultValue="Set by admin" disabled />
        </Spec>
        <Spec label="<Textarea> · <Select>">
          <Textarea label="Notes" placeholder="Anything we should know?" />
          <Select
            label="Service"
            options={[
              { value: 'wash', label: 'Wash and blow-dry' },
              { value: 'silk', label: 'Silk press' },
            ]}
          />
        </Spec>
        <Spec label="<SearchInput> · with suffix">
          <SearchInput placeholder="Search clients" />
          <Input label="Discount" hideLabel defaultValue="15" suffix="%" />
        </Spec>
      </Section>

      <Section title="Choices">
        <Spec label="<Checkbox>">
          <Checkbox label="SMS reminders" defaultChecked />
          <Checkbox label="Email receipts" defaultChecked />
          <Checkbox label="WhatsApp updates" />
        </Spec>
        <Spec label="<RadioGroup>">
          <RadioGroup
            label="Payment"
            hideLabel
            name="pay"
            defaultValue="deposit"
            options={[
              { value: 'deposit', label: 'Pay deposit now' },
              { value: 'full', label: 'Pay in full now' },
              { value: 'salon', label: 'Pay at the salon' },
            ]}
          />
        </Spec>
        <Spec label="<Switch>">
          {switches.map((s) => (
            <Switch key={s.label} label={s.label} description={s.description} defaultChecked={s.on} />
          ))}
        </Spec>
      </Section>

      <Section title="Status and labels">
        <Spec label="<Badge tone>">
          <div className="ga-row">
            <Badge>Draft</Badge>
            <Badge tone="success">Paid</Badge>
            <Badge tone="warning">Pending</Badge>
            <Badge tone="danger">Overdue</Badge>
            <Badge tone="info">New</Badge>
            <Badge tone="solid">Pro</Badge>
          </div>
        </Spec>
        <Spec label="<Tag removable>">
          <div className="ga-row">
            {tags.map((t) => (
              <Tag key={t} onRemove={() => setTags(tags.filter((x) => x !== t))}>
                {t}
              </Tag>
            ))}
          </div>
        </Spec>
        <Spec label="<Avatar> · <AvatarGroup>">
          <div className="ga-row ga-row--loose">
            <Avatar name="Naledi Khumalo" size="sm" />
            <Avatar name="Naledi Khumalo" />
            <Avatar name="Naledi Khumalo" size="lg" />
            <AvatarGroup
              aria-label="Staff"
              people={[{ name: 'Thabo Mokoena' }, { name: 'Ayanda Nkosi' }, { name: 'Musa Radebe' }]}
              total={6}
            />
          </div>
          <div>
            <Avatar name="Naledi Khumalo" detail="naledi@mail.co.za" />
          </div>
        </Spec>
      </Section>

      <Section title="Loading, progress and the rest">
        <Spec label="<Progress> · <Spinner>">
          <Progress label="Profile complete" value={60} showValue />
          <div>
            <Spinner label="Loading bookings…" />
          </div>
        </Spec>
        <Spec label="<Skeleton>">
          <div className="ga-row ga-row--top">
            <Skeleton circle width={40} height={40} />
            <span className="ga-lines">
              <Skeleton width="70%" />
              <Skeleton width="45%" />
              <Skeleton width="85%" />
            </span>
          </div>
        </Spec>
        <Spec label="<Tooltip> · <Divider>">
          <Tooltip label="Copy booking link" open className="ga-tip">
            <Button variant="secondary" icon="copy" iconOnly aria-label="Copy booking link" />
          </Tooltip>
          <Divider>or</Divider>
        </Spec>
      </Section>
    </>
  )
}
