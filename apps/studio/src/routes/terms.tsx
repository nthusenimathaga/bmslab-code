import { TERMS_VERSION } from "@bms/shared/studio";
import { createFileRoute } from "@tanstack/react-router";

// What everyone agrees to at first setup: the terms, the acceptable use policy and the
// operator agreement. Anyone can read them, signed in or not. The same text as the website's
// terms page (apps/site/terms/index.html): change both together, and change TERMS_VERSION.
export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms · BMS" }] }),
  component: Terms,
});

function Terms() {
  return (
    <main className="doc">
      <header>
        <a href="/" aria-label="BMS">
          <img
            src="/logo.png"
            alt="BMS"
            style={{ height: 24, width: "auto", display: "block" }}
          />
        </a>
        <span className="sub">Version {TERMS_VERSION}</span>
      </header>
      <h1>Terms</h1>
      <p>
        These terms are an agreement between you and BMS Venture Labs (Pty) Ltd
        (“BMS”, “we”). They have three parts: the terms of service, the
        acceptable use policy and the POPIA operator agreement. When you tick
        the box at first setup, you accept all three for yourself and for the
        business you set up.
      </p>
      <p className="note note-ok">
        Please read the parts with a line down the side with care. They limit
        our liability and make you responsible for some things.
      </p>

      <h2 id="service">Terms of Service</h2>
      <h3>About us</h3>
      <p>
        BMS Venture Labs (Pty) Ltd is a private company registered in South
        Africa, registration number 2021/488143/07. Director: Nthuseni Mathaga.
        Address, also for legal notices: 22 On Sloane, 22 Sloane Street,
        Bryanston, Sandton, 2191. Phone +27 68 925 2821. Email{" "}
        <a href="mailto:help@bmslab.co.za">help@bmslab.co.za</a>. Website
        bmslab.co.za.
      </p>
      <h3>What BMS is</h3>
      <p>
        BMS uses AI to build web apps for your business from what you tell it,
        hosts them, and gives you a dashboard to run them. A person at BMS
        checks each app before it first goes online.
      </p>
      <h3>Who may use BMS</h3>
      <p>
        BMS is for running a business. You must be 18 or older. If you sign up
        for a business, you confirm that you may accept these terms for it.
      </p>
      <h3>Your account</h3>
      <p>
        You log in with a code sent to your email address. Keep that mailbox
        safe: whoever can read it can log in as you. You are responsible for
        what the people you add to your team do. Tell us at once if you think
        someone else has got in.
      </p>
      <h3>Your plan &amp; payment</h3>
      <p>
        Every workspace starts with a 14-day free trial, with no card needed.
        After it, the plan is R399 a month, or R299 a month paid as R3&nbsp;588
        once a year, charged to the card you save with PayFast. BMS is not
        registered for VAT, so no VAT is added. The day you first pay becomes
        your renewal day. If you have not paid when the trial ends, building
        pauses and your published apps show a short break page until you do.
      </p>
      <p>
        A yearly plan renews for another year unless you switch to monthly or
        cancel. We email you 8 to 16 weeks before it renews, with the date and
        the price. We may change our prices by telling you by email at least 30
        days ahead. A new price applies from your first renewal after that.
      </p>
      <h3 id="fair-use">Fair use</h3>
      <p>
        The plan includes fair-use build usage, counted per day, per week and
        per month. When a limit is used up, new builds wait until it resets. A
        build under way may go a little over to save its work, then it pauses
        until then. On a paid plan, an app’s first build always finishes. It
        also includes 100 SMS and 2&nbsp;000 emails a month, shared by all your
        apps, and 3 published apps. Each published app after that is R199 a
        month, with the rest of the first month charged when it goes online. You
        can keep up to 50 apps in Test. Nothing unused rolls over.
      </p>
      <p>
        You can top up SMS and emails at any time. Top-ups last 12 months and
        are used once the month’s allowance is gone. If a renewal charge fails
        you have seven days to pay before building is paused. Your published
        apps keep running during that time.
      </p>
      <h3 id="cancel">Cancelling &amp; refunds</h3>
      <p>
        You can cancel at any time from the Help page or by email. A monthly
        plan runs to the end of the month you have paid for and is not charged
        again. We do not refund part of a month. If you cancel a yearly plan, we
        refund what you paid less the months used, counting the month you cancel
        in, at the monthly price of R399. Top-ups and extra published apps
        already paid for are not refunded.
      </p>
      <p>
        The service starts as soon as you sign up, with your agreement, so the
        seven-day cooling-off period in section 44 of the Electronic
        Communications and Transactions Act does not apply. The free trial is
        there for you to try BMS before you pay.
      </p>
      <div className="key">
        <h3>Check your apps</h3>
        <p>
          Your apps are built by AI from what you tell it, and AI makes
          mistakes. Our check before an app goes online is for safety and these
          terms. It does not confirm that the app is right for your business.
          Check every app before you or your customers rely on it, including its
          sums, prices, wording and the messages it sends. You decide what your
          app does and says, and you are responsible for it.
        </p>
      </div>
      <h3>Who owns what</h3>
      <p>
        Your business’s data, files and content are yours, and so are the apps
        made for your business. You may export your data at any time. BMS
        itself, our platform, building blocks and templates stay ours, and your
        apps use them under these terms while you are a client. You allow us to
        host, copy and process your content only to run BMS for you. If you send
        us ideas to improve BMS, we may use them freely.
      </p>
      <h3>Publishing apps</h3>
      <p>
        The first time you publish an app, and when a change adds something that
        needs a closer look, a person at BMS checks it before it goes online. We
        may ask for fixes, or decline to put online an app that breaks these
        terms or the law.
      </p>
      <h3>When we may stop an app</h3>
      <p>
        We may stop an app sending messages, take an app offline, or suspend a
        workspace if it breaks the acceptable use policy, puts other clients at
        risk, or the law requires it. We tell you why, and you can answer us
        from the Help page. We do this as rarely as we can. If a plan stays
        unpaid for 60 days, we may take its apps offline after telling you.
      </p>
      <h3>Leaving</h3>
      <p>
        You may delete an app or stop using BMS at any time. Export your data
        first: a deleted app goes offline at once and its data is removed for
        good after 30 days.
      </p>
      <h3>Changes</h3>
      <p>
        We may change BMS and these terms. We tell you by email at least 20
        business days before a change that affects you, unless the law or a
        security risk needs it sooner. If you do not accept a change, you may
        cancel before it applies, and we refund any time you have paid for and
        not used.
      </p>
      <div className="key">
        <h3>Our liability</h3>
        <p>
          We work to keep your apps running and your data safe, and we keep
          backups. But BMS is provided as it is. We do not promise that it will
          never be interrupted or that an app will be free of mistakes. As far
          as the law allows:
        </p>
        <ul>
          <li>
            we are not liable for indirect or consequential loss, such as lost
            profit, lost business or data a backup could not bring back;
          </li>
          <li>
            our total liability for all claims is limited to what you paid us in
            the 12 months before the event that led to the claim.
          </li>
        </ul>
        <p>
          Nothing in these terms limits our liability for our gross negligence
          or intentional wrongdoing, or takes away a right the Consumer
          Protection Act gives you that cannot be excluded.
        </p>
      </div>
      <div className="key">
        <h3>Your responsibility</h3>
        <p>
          If someone claims against BMS because of your app’s content, the way
          you use your customers’ information, or your breach of these terms or
          the law, you will cover our reasonable costs and losses from that
          claim, except as far as we caused them.
        </p>
      </div>
      <h3>Disputes &amp; law</h3>
      <p>
        Tell us first, from the Help page or by email. We answer within five
        business days and try to settle it within 20. If the Consumer Protection
        Act applies to you, you may also complain to the{" "}
        <a href="https://www.cgso.org.za" rel="noreferrer" target="_blank">
          Consumer Goods and Services Ombud
        </a>
        . These terms are governed by South African law and South African courts
        decide disputes.
      </p>
      <h3>General</h3>
      <p>
        These terms are the whole agreement between us about BMS. If a part is
        found invalid, the rest still applies. If we do not enforce a right at
        once, we have not given it up. Neither of us is liable for delays caused
        by events outside our reasonable control, such as large power or network
        failures or outages at our providers. We send notices to the email
        address of the workspace’s owners. Send yours to help@bmslab.co.za or to
        our address above.
      </p>

      <h2 id="acceptable-use">Acceptable Use Policy</h2>
      <p>
        Our hosting provider holds us responsible for everything our clients’
        apps do, so these rules apply to every app.
      </p>
      <ul>
        <li>
          Follow South African law. An activity that needs a licence or
          registration, such as lending money, insurance, gambling, selling
          alcohol or medicines, needs yours, and we may ask to see it.
        </li>
        <li>
          Message only people who agreed to hear from you, keep a record of how
          they agreed, and stop when they ask. No bought or scraped lists.
        </li>
        <li>
          Do not pass yourself off as a bank, SARS or anyone else, and do not
          collect card numbers, banking passwords or PINs. Payments go through
          PayFast’s own page.
        </li>
        <li>
          Health, religious, biometric, criminal and other special personal
          information, and children’s information, need the extra grounds POPIA
          sets. Tell us before you build an app around them.
        </li>
        <li>
          No content that is illegal, that infringes someone else’s rights, or
          that is meant to deceive or harm.
        </li>
        <li>
          Do not attack, probe or overload other systems, or try to get around
          the limits the platform sets on an app.
        </li>
      </ul>
      <p>
        Anyone can report an app to us with “Report an App”. We look at every
        report.
      </p>

      <h2 id="operator">POPIA Operator Agreement</h2>
      <p>
        Your apps hold personal information about your customers. Under the
        Protection of Personal Information Act (POPIA) you are the responsible
        party for that information, and BMS is your operator: we process it only
        for you. This agreement is the written contract section 21 of POPIA
        requires. Where it differs from the terms of service, it wins for your
        customers’ personal information.
      </p>
      <ul>
        <li>
          We process your customers’ personal information only to run your apps
          as you have set them up, and for nothing else.
        </li>
        <li>
          We treat it as confidential. Our team does not look at your Online
          data. We open your Test version only when you allow it on a help
          request, or to fix a build that failed.
        </li>
        <li>
          We keep it secure: each app has its own database and storage, backups
          are encrypted, secrets are encrypted, and access by our team needs a
          second factor and is recorded.
        </li>
        <li>
          We tell you immediately if we have reason to believe your customers’
          information has been accessed or taken by someone who should not have
          it, and we help you tell the Information Regulator and your customers.
        </li>
        <li>
          Your apps are hosted on Amazon Web Services in Cape Town. We use the{" "}
          <a href="https://bmslab.co.za/privacy/#providers">
            providers listed in our privacy notice
          </a>{" "}
          to keep backups, send messages, take payments and build apps, and you
          allow us to use them. Encrypted backups are kept in the European
          Union, and app emails and the AI that builds apps run in the United
          States. Each provider handles only what its job needs and is bound by
          an agreement that protects the information to a standard substantially
          similar to POPIA, as section 72 requires. We tell you by email 20
          business days before we add or replace one. If you object, you may
          cancel.
        </li>
        <li>
          We help you answer your customers’ requests about their information
          and any question from the Information Regulator.
        </li>
        <li>
          You are responsible for having a lawful reason to hold the
          information, for your app’s privacy notice, and for answering your
          customers’ requests about their information. The dashboard gives you
          the notice and the requests under Settings.
        </li>
        <li>
          When you delete an app we delete its data after 30 days. Backups age
          out 30 days after that.
        </li>
      </ul>
    </main>
  );
}
