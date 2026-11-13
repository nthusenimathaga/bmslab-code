import { PhotoStage } from '../../auth/components/PhotoStage'

/** The navy panel beside first setup: an owner at work, and the two steps ahead. */
export const SetupArt = () => (
  <section className="split-art">
    <PhotoStage src="/auth/setup.jpg" alt="A baker holding a bag of fresh bread rolls" icon="calendar" note="R114 deposit paid" done="Your app is ready to try" />
    <ol className="setup-steps">
      <li>
        <span className="n">01</span>
        <span>
          <b>Your business</b>
          <small>About a minute</small>
        </span>
      </li>
      <li className="next">
        <span className="n">02</span>
        <span>
          <b>Your first app</b>
          <small>Describe it, or let us guide you</small>
        </span>
      </li>
    </ol>
  </section>
)
