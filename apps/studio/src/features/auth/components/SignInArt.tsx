import { PhotoStage } from './PhotoStage'

/** The navy panel beside login: an owner at work, and the same line as the website's hero. */
export const SignInArt = () => (
  <section className="split-art">
    <PhotoStage src="/auth/login.jpg" alt="A smiling business owner at her laptop" icon="payments" note="New order paid" done="Your app is online" />
    <div>
      <p className="claim">Build a custom app for your admin chaos</p>
      <p className="site">bmslab.co.za</p>
    </div>
  </section>
)
