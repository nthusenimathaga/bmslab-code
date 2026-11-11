import { Icon } from '../../../components/Icon'

/** The navy panel beside first setup: a picture of an owner at work, and the two steps ahead. */
export const SetupArt = () => (
  <section className="split-art setup-art">
    <div className="stage">
      <div className="photo">
        <div className="frame" role="img" aria-label="A salon owner at work">
          <svg viewBox="0 0 340 420" width="100%" height="100%" aria-hidden="true">
            <circle cx="170" cy="170" r="56" fill="#134D80" />
            <path d="M50 420c0-86 54-140 120-140s120 54 120 140z" fill="#134D80" />
          </svg>
        </div>
        <span className="badge" aria-hidden="true">
          <Icon name="calendar" size={18} stroke={1.8} />
        </span>
        <div className="pill paid" aria-hidden="true">
          R114 deposit paid
        </div>
        <div className="pill ready" aria-hidden="true">
          Your app is ready to try
        </div>
      </div>
    </div>
    <ol>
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
