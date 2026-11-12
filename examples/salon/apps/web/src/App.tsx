import { Route, Routes } from 'react-router'
import Book from './pages/Book'
import Home from './pages/Home'
import MyBookings from './pages/MyBookings'
import NotFoundPage from './pages/NotFoundPage'
import Privacy from './pages/Privacy'
import Services from './pages/owner/Services'
import Today from './pages/owner/Today'
import SignIn from './pages/SignIn'

/** Every page of the app and the address it lives at. */
export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/book" element={<Book />} />
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/my-bookings" element={<MyBookings />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/owner" element={<Today />} />
      <Route path="/owner/services" element={<Services />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
