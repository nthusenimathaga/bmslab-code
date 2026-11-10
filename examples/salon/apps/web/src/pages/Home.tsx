import type { Service } from '@app/shared'
import { BusinessHome, Button, PublicShell, ServiceCard, openingStatus } from '@app/ui'
import { useApi } from '../lib/api'
import { HeaderActions } from '../lib/HeaderActions'
import { salon, weekHours } from '../lib/salon'

export default function Home() {
  const services = useApi<{ services: Service[] }>('/api/services')
  return (
    <PublicShell brand={salon.name} actions={<HeaderActions />} width="wide">
      <BusinessHome
        name={salon.name}
        eyebrow={openingStatus(weekHours)}
        headline="Braids, cuts and natural hair care in Soshanguve."
        tagline="Book online in a minute. Pick your stylist and a time that suits you."
        primaryHref="/book"
        primaryLabel="Book now"
        hours={weekHours}
        phone={salon.phone}
        address={salon.address}
      >
        {services.data?.services.map((service) => (
          <ServiceCard
            key={service.id}
            name={service.name}
            price={service.priceCents}
            description={service.description}
            duration={service.minutes}
            action={
              <Button variant="secondary" size="sm" href={`/book?service=${service.id}&step=time`}>
                Book
              </Button>
            }
          />
        ))}
      </BusinessHome>
    </PublicShell>
  )
}
