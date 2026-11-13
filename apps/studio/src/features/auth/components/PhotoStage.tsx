import { Icon, type IconName } from '../../../components/Icon'

/** The photo in the navy panel beside login and first setup, with a badge and two small notes on it. */
export const PhotoStage = (props: { src: string; alt: string; icon: IconName; note: string; done: string }) => (
  <div className="stage">
    <div className="photo">
      <img className="frame" src={props.src} alt={props.alt} />
      <span className="badge" aria-hidden="true">
        <Icon name={props.icon} size={18} stroke={1.8} />
      </span>
      <div className="pill note" aria-hidden="true">
        {props.note}
      </div>
      <div className="pill done" aria-hidden="true">
        {props.done}
      </div>
    </div>
  </div>
)
