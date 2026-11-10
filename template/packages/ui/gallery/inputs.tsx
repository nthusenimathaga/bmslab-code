import { useState } from 'react'
import {
  AddressInput,
  BankDetails,
  BusinessNumbers,
  ChipSelect,
  CurrencyInput,
  DateInput,
  FileDrop,
  IdNumberInput,
  OpeningHours,
  OtpInput,
  PassportInput,
  PercentInput,
  PhoneInput,
  QuantityInput,
  SlotPicker,
  TimeInput,
  VatSwitch,
  type SlotDay,
} from '../src'
import { formatRand } from '../src/formats'
import './inputs.css'
import { Section, Spec } from './parts'

// The week the board draws, Mon 10 to Sun 16 November. Those weekdays fall on these dates in 2025.
const times = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '15:00']
const days: SlotDay[] = [10, 11, 12, 13, 14, 15, 16].map((day) => ({
  date: `2025-11-${day}`,
  times,
  taken: ['08:30', '09:00', '11:30'],
}))

const payments = ['Card', 'Instant EFT', 'SnapScan', 'Zapper', 'Cash', 'Bank transfer']

const upload = new File([''], 'proof-of-address.pdf', { type: 'application/pdf' })

/** The South African inputs board, specimen for specimen. */
export function InputsDemo() {
  const [includesVat, setIncludesVat] = useState(true)
  const [quantity, setQuantity] = useState(2)
  const [pays, setPays] = useState(['Card', 'Instant EFT', 'Zapper'])

  return (
    <>
      <Section title="Identity and contact">
        <Spec label='<PhoneInput defaultCountry="ZA">'>
          <PhoneInput
            label="Mobile number"
            defaultCountry="ZA"
            defaultValue="+27821234567"
            help="We'll send booking reminders here"
          />
        </Spec>
        <Spec label="<IdNumberInput> · checks date and checksum">
          {/* The board's sample number ends in 2, which fails the check digit. This one passes. */}
          <IdNumberInput label="SA ID number" defaultValue="9202204720083" />
          <PassportInput label="Or passport number" placeholder="For non-SA citizens" />
        </Spec>
        <Spec label="<BusinessNumbers>">
          <BusinessNumbers defaultValue={{ vatNumber: '4123456789', cipcNumber: null }} />
        </Spec>
      </Section>

      <Section title="Money and address">
        <Spec label='<CurrencyInput currency="ZAR">'>
          <CurrencyInput label="Price" currency="ZAR" defaultValue={125000} includesVat={includesVat} />
          <div className="gi-row">
            <PercentInput label="Deposit" defaultValue={30} />
            <VatSwitch checked={includesVat} onChange={setIncludesVat} />
          </div>
        </Spec>
        <Spec label='<AddressInput country="ZA">'>
          <AddressInput
            country="ZA"
            defaultValue={{
              street: '14 Mabopane Highway',
              suburb: 'Soshanguve',
              city: 'Pretoria',
              province: 'Gauteng',
              postalCode: '0152',
            }}
          />
        </Spec>
        <Spec label="<BankDetails> · for payouts and EFT">
          <BankDetails defaultValue={{ bank: 'FNB', accountType: 'cheque', branchCode: '250655', accountNumber: '' }} />
        </Spec>
      </Section>

      <Section title="Booking and time">
        <Spec label="<SlotPicker>">
          <SlotPicker
            className="gi-wide"
            label="Appointment"
            hideLabel
            days={days}
            defaultValue={{ date: '2025-11-12', time: '10:00' }}
            duration={90}
          />
        </Spec>
        <Spec label="<DateInput> · <TimeInput>">
          <div className="gi-pair">
            <DateInput label="Date" defaultValue="2026-11-14" />
            <TimeInput label="Time" defaultValue="10:30" />
          </div>
          <span className="k-help">DD/MM/YYYY and 24-hour time</span>
          <QuantityInput
            label="Quantity"
            min={1}
            max={20}
            value={quantity}
            onChange={setQuantity}
            aside={`${formatRand(quantity * 18000, { showCents: false })} total`}
          />
        </Spec>
        <Spec label="<OpeningHours>">
          <OpeningHours label="Opening hours" hideLabel />
        </Spec>
      </Section>

      <Section title="Verification, files and choices">
        <Spec label="<OtpInput length=6>">
          <OtpInput
            label="Enter the code we sent to 082 *** 4567"
            length={6}
            defaultValue="482"
            help="Resend in 0:42"
          />
        </Spec>
        <Spec label='<FileDrop accept="image/*,.pdf" max="10MB">'>
          <FileDrop
            label="Documents"
            hideLabel
            accept="image/*,.pdf"
            max="10MB"
            multiple
            hint="JPG, PNG or PDF up to 10 MB"
            defaultValue={[upload]}
            progress={{ [upload.name]: 64 }}
          />
        </Spec>
        <Spec label="<ChipSelect multiple>">
          <ChipSelect
            label="How can clients pay?"
            multiple
            options={payments}
            value={pays}
            onChange={setPays}
            help={`${pays.length} selected`}
          />
        </Spec>
      </Section>
    </>
  )
}
