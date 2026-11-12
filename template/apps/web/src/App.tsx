import { Route, Routes } from 'react-router'
import Home from './pages/Home'
import Privacy from './pages/Privacy'

/** Every page of the app and the address it lives at. */
export function App() {
  return (
    <Routes>
      <Route path="/privacy" element={<Privacy />} />
      <Route path="*" element={<Home />} />
    </Routes>
  )
}
