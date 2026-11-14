import { TERMS_VERSION } from '@bms/shared/studio'
import { createFileRoute } from '@tanstack/react-router'

// What everyone agrees to at first setup: the terms, the acceptable use policy and the
// operator agreement. Anyone can read them, signed in or not.
export const Route = createFileRoute('/terms')({
  head: () => ({ meta: [{ title: 'Terms · BMS' }] }),
  component: Terms,
})

function Terms() {
  return (
    <main className="doc">
      <header>
        <a href="/" aria-label="BMS">
          <img src="/logo.png" alt="BMS" style={{ height: 24, width: 'auto', display: 'block' }} />
        </a>
        <span className="sub">Version {TERMS_VERSION}</span>
      </header>
      <h1>Terms</h1>
      <p className="note note-ok draft">Draft terms — under final legal review before public launch.</p>
      <p>
        These are the rules for using BMS. There are three parts: the terms of service, the acceptable use policy and the operator agreement. By ticking the box at first setup you agree to all three, for
        yourself and for the business you set up.
      </p>

      <h2 id="service">Terms of Service (Main Rules)</h2>
      <h3>What BMS is</h3>
      <p>BMS builds web apps for your business from what you tell it, hosts them in South Africa, and gives you a dashboard to run them. You own your business’s data. You may export it at any time.</p>
      <h3>Your account</h3>
      <p>You log in with a code sent to your email address. Keep that mailbox safe: whoever can read it can log in as you. You are responsible for what the people you add to your team do.</p>
      <h3>Your plan & payment</h3>
      <p>
        Every workspace starts with a 14-day free trial, with no card needed. After it, the plan is R399 a month, or R299 a month paid as R3&nbsp;588 once a year,
        charged to the card you save with PayFast. The day you first pay becomes your renewal day. If you have not paid when the trial ends, building pauses and
        your published apps show a short break page until you do.
      </p>
      <h3 id="fair-use">Fair use</h3>
      <p>
        The plan includes fair-use build usage, counted per day, per week and per month. When a limit is used up, new builds wait until it resets. A build
        under way may go a little over to save its work, then it pauses until then. On a paid plan, an app’s first build always finishes. It also includes 100 SMS and 2&nbsp;000 emails a month, shared by all your apps, and 3 published apps. Each published app after that is
        R199 a month, with the rest of the first month charged when it goes online. You can keep up to 50 apps in Test. Nothing unused rolls over.
      </p>
      <p>
        You can top up SMS and emails at any time. Top-ups last 12 months and are used once the month’s allowance is gone. If a renewal charge fails you have
        seven days to pay before building is paused. Your published apps keep running during that time.
      </p>
      <h3>Publishing apps</h3>
      <p>
        The first time you publish an app, and when a change adds something that needs a closer look, a person at BMS checks it before it goes online. We may ask for fixes, or decline to put online an app that breaks these terms or the law.
      </p>
      <h3>When we may stop an app</h3>
      <p>
        We may stop an app sending messages, take an app offline, or suspend a workspace if it breaks the acceptable use policy, puts other clients at risk, or the law requires it. We tell you why, and you can
        answer us from the Help page. We do this as rarely as we can.
      </p>
      <h3>Leaving</h3>
      <p>You may delete an app or stop using BMS at any time. A deleted app goes offline at once and its data is removed for good after 30 days.</p>
      <h3>What we promise, and what we do not</h3>
      <p>
        We work to keep your apps running and your data safe, and we keep backups. We do not promise that the service will never be interrupted. To the extent the law allows, we are not liable for losses your
        business suffers because an app was unavailable or because of what an app you asked for does.
      </p>
      <h3>Law</h3>
      <p>These terms are governed by the law of South Africa.</p>

      <h2 id="acceptable-use">Acceptable Use Policy (What You May Build)</h2>
      <p>Our hosting provider holds us responsible for everything our clients’ apps do, so these rules apply to every app.</p>
      <ul>
        <li>Follow South African law. An activity that needs a licence or registration, such as lending money, insurance, gambling, selling alcohol or medicines, needs yours, and we may ask to see it.</li>
        <li>Message only people who agreed to hear from you, keep a record of how they agreed, and stop when they ask. No bought or scraped lists.</li>
        <li>Do not pass yourself off as a bank, SARS or anyone else, and do not collect card numbers, banking passwords or PINs. Payments go through PayFast’s own page.</li>
        <li>No content that is illegal, that infringes someone else’s rights, or that is meant to deceive or harm.</li>
        <li>Do not attack, probe or overload other systems, or try to get around the limits the platform sets on an app.</li>
      </ul>
      <p>Anyone can report an app to us with “Report an App”. We look at every report.</p>

      <h2 id="operator">POPIA Operator Agreement (Privacy Rules)</h2>
      <p>
        Your apps hold personal information about your customers. Under the Protection of Personal Information Act (POPIA) you are the responsible party for that information, and BMS is your operator: we
        process it only for you.
      </p>
      <ul>
        <li>We process your customers’ personal information only to run your apps as you have set them up, and for nothing else.</li>
        <li>We treat it as confidential. Our team does not look at your Online data. We open your Test version only when you allow it on a help request, or to fix a build that failed.</li>
        <li>We keep it secure: each app has its own database and storage, secrets are encrypted, and access by our team needs a second factor and is recorded.</li>
        <li>We tell you as soon as we reasonably can if we believe your customers’ information has been accessed by someone who should not have it.</li>
        <li>We store it in South Africa. The companies that carry your messages and payments for us handle only what each message or payment needs.</li>
        <li>
          You are responsible for having a lawful reason to hold the information, for your app’s privacy notice, and for answering your customers’ requests about their information. The dashboard gives you the
          notice and the requests under Settings.
        </li>
        <li>When you delete an app we delete its data after 30 days. Backups age out 30 days after that.</li>
      </ul>
    </main>
  )
}
